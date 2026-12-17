import { Hono } from "hono"; // маршрути
import { bearerAuth } from "hono/bearer-auth"; // перевірка заголовка Authorization: Bearer
import { validator } from "hono/validator"; // перевірка параметрів і тіла
import { object, string, number, boolean, coerce } from "zod"; // опис схем

const PAGE_SIZE = 8; // ЗМІНЕНО: «На сторінці» для В05 (було 10)
const MAX_AGE = 120; // ЗМІНЕНО: «max-age» для В05 (було 60)

// ЗМІНЕНО: схема тіла POST для паркомісця (було Game)
const Spot = object({
  code: string(),
  level: number(), // ціле -3…6 (діапазон можна жорсткіше: number().int().min(-3).max(6))
  kind: string(), // "regular" | "disabled" | "charging" (збігається з CHECK у schema.sql)
  price_hour: number(),
  covered: boolean(),
  occupied: boolean(),
});
// ЗМІНЕНО: схема тіла POST для паркування (було Checkout)
const Session = object({
  plate: string(),
  entered_at: string(), // дата й час у UTC: 2026-10-01T10:00:00Z
  minutes: number(),
  paid: number(),
});

// ЗМІНЕНО: параметри запиту 1: тип місця і рівень (було complexity, released_after)
const ListQuery = object({
  kind: string(),
  level: coerce.number().int(), // coerce: рядок з адреси → число; від’ємні рівні дозволені
  limit: coerce.number().int().min(1).max(100).default(PAGE_SIZE),
  offset: coerce.number().int().min(0).default(0),
});
// ЗМІНЕНО: запит 2 рахує по всій парковці за день, тому параметр лише day (було game_id, month)
const StatsQuery = object({ day: string().regex(/^\d{4}-\d{2}-\d{2}$/) });
// ЗМІНЕНО: параметр запиту 3 (було min_days)
const SessionsQuery = object({ min_minutes: coerce.number().default(0) });

// Перевірка за схемою; на помилку відповідь 400 з назвою першого неправильного поля.
const valid = (target, schema) => validator(target, (value, c) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    return c.json({ error: `${issue.path.join(".")}: ${issue.message}` }, 400);
  }
  return result.data;
});

const app = new Hono();

// Відповіді GET з кодом 200 браузер може кешувати MAX_AGE секунд.
app.use("*", async (c, next) => {
  await next();
  if (c.req.method === "GET" && c.res.status === 200) c.res.headers.set("cache-control", `max-age=${MAX_AGE}`);
});

// Кожен POST лише з токеном; без секрету ADMIN_TOKEN запис вимкнено (401).
app.post("/api/*", bearerAuth({ verifyToken: (token, c) => !!c.env.ADMIN_TOKEN && token === c.env.ADMIN_TOKEN }));

// ЗМІНЕНО: запит 1: вільні місця заданого типу на заданому рівні, за price_hour за зростанням.
// «вільні» без слова «заданий» → стала умова occupied = 0 (не параметр).
app.get("/api/spots", valid("query", ListQuery), async (c) => {
  const q = c.req.valid("query");
  const r = await c.env.DB.prepare(
    `SELECT * FROM spots WHERE occupied = 0 AND kind = ? AND level = ?
     ORDER BY price_hour ASC, id ASC LIMIT ? OFFSET ?`
  ).bind(q.kind, q.level, q.limit, q.offset).all();
  c.header("x-read-count", String(r.meta.rows_read));
  return c.json({ items: r.results, next_offset: r.results.length === q.limit ? q.offset + q.limit : null });
});

// ЗМІНЕНО: запит 2: виручка паркінгу за заданий день (сума paid) і кількість паркувань.
// День береться за entered_at (дата в’їзду, UTC): від початку дня включно до початку наступного невключно.
// COALESCE дає 0 замість NULL, коли паркувань за день немає.
app.get("/api/spots/stats", valid("query", StatsQuery), async (c) => {
  const q = c.req.valid("query");
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS sessions, COALESCE(SUM(paid), 0) AS revenue
     FROM sessions WHERE entered_at >= ? AND entered_at < date(?, '+1 day')`
  ).bind(q.day, q.day).first();
  return c.json(row);
});

// ЗМІНЕНО: getGame → getSpot, таблиця games → spots
const getSpot = (c) => c.env.DB.prepare("SELECT * FROM spots WHERE id = ?").bind(c.req.param("id")).first();

app.get("/api/spots/:id", async (c) => {
  const spot = await getSpot(c);
  return spot ? c.json(spot) : c.json({ error: "місця немає" }, 404); // ЗМІНЕНО: текст
});

// ЗМІНЕНО: запит 3: паркування на місці довші за min_minutes хвилин (без параметра всі), від найновішого.
app.get("/api/spots/:id/sessions", valid("query", SessionsQuery), async (c) => {
  if (!(await getSpot(c))) return c.json({ error: "місця немає" }, 404);
  const r = await c.env.DB.prepare(
    "SELECT * FROM sessions WHERE spot_id = ? AND minutes > ? ORDER BY entered_at DESC"
  ).bind(c.req.param("id"), c.req.valid("query").min_minutes).all();
  return c.json({ items: r.results });
});

// ЗМІНЕНО: створення паркомісця (поля й порядок bind збігаються зі стовпцями schema.sql)
app.post("/api/spots", valid("json", Spot), async (c) => {
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    `INSERT INTO spots (code, level, kind, price_hour, covered, occupied)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(b.code, b.level, b.kind, b.price_hour, b.covered, b.occupied).first();
  return c.json(row, 201);
});

// ЗМІНЕНО: створення паркування для місця :id
app.post("/api/spots/:id/sessions", valid("json", Session), async (c) => {
  if (!(await getSpot(c))) return c.json({ error: "місця немає" }, 404);
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    "INSERT INTO sessions (spot_id, plate, entered_at, minutes, paid) VALUES (?, ?, ?, ?, ?) RETURNING *"
  ).bind(c.req.param("id"), b.plate, b.entered_at, b.minutes, b.paid).first();
  return c.json(row, 201);
});

// Методи, яких в API немає: 405. Невідома адреса: 404 (так відповідає Hono).
app.on(["PUT", "PATCH", "DELETE"], "/api/*", (c) => c.json({ error: "метод не підтримується" }, 405));

export default app; // Hono сам є обробником fetch для Cloudflare