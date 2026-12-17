import { Hono } from "hono"; 
import { bearerAuth } from "hono/bearer-auth"; 
import { validator } from "hono/validator"; 
import { object, string, number, boolean, coerce } from "zod"; 

const PAGE_SIZE = 8; 
const MAX_AGE = 120; 


const Spot = object({
  code: string(),
  level: number(), 
  kind: string(), 
  price_hour: number(),
  covered: boolean(),
  occupied: boolean(),
});

const Session = object({
  plate: string(),
  entered_at: string(), 
  minutes: number(),
  paid: number(),
});


const ListQuery = object({
  kind: string(),
  level: coerce.number().int(), 
  limit: coerce.number().int().min(1).max(100).default(PAGE_SIZE),
  offset: coerce.number().int().min(0).default(0),
});

const StatsQuery = object({ day: string().regex(/^\d{4}-\d{2}-\d{2}$/) });

const SessionsQuery = object({ min_minutes: coerce.number().default(0) });


const valid = (target, schema) => validator(target, (value, c) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    return c.json({ error: `${issue.path.join(".")}: ${issue.message}` }, 400);
  }
  return result.data;
});

const app = new Hono();


app.use("*", async (c, next) => {
  await next();
  if (c.req.method === "GET" && c.res.status === 200) c.res.headers.set("cache-control", `max-age=${MAX_AGE}`);
});


app.post("/api/*", bearerAuth({ verifyToken: (token, c) => !!c.env.ADMIN_TOKEN && token === c.env.ADMIN_TOKEN }));


app.get("/api/spots", valid("query", ListQuery), async (c) => {
  const q = c.req.valid("query");
  const r = await c.env.DB.prepare(
    `SELECT * FROM spots WHERE occupied = 0 AND kind = ? AND level = ?
     ORDER BY price_hour ASC, id ASC LIMIT ? OFFSET ?`
  ).bind(q.kind, q.level, q.limit, q.offset).all();
  c.header("x-read-count", String(r.meta.rows_read));
  return c.json({ items: r.results, next_offset: r.results.length === q.limit ? q.offset + q.limit : null });
});


app.get("/api/spots/stats", valid("query", StatsQuery), async (c) => {
  const q = c.req.valid("query");
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS sessions, COALESCE(SUM(paid), 0) AS revenue
     FROM sessions WHERE entered_at >= ? AND entered_at < date(?, '+1 day')`
  ).bind(q.day, q.day).first();
  return c.json(row);
});


const getSpot = (c) => c.env.DB.prepare("SELECT * FROM spots WHERE id = ?").bind(c.req.param("id")).first();

app.get("/api/spots/:id", async (c) => {
  const spot = await getSpot(c);
  return spot ? c.json(spot) : c.json({ error: "місця немає" }, 404); 
});


app.get("/api/spots/:id/sessions", valid("query", SessionsQuery), async (c) => {
  if (!(await getSpot(c))) return c.json({ error: "місця немає" }, 404);
  const r = await c.env.DB.prepare(
    "SELECT * FROM sessions WHERE spot_id = ? AND minutes > ? ORDER BY entered_at DESC"
  ).bind(c.req.param("id"), c.req.valid("query").min_minutes).all();
  return c.json({ items: r.results });
});


app.post("/api/spots", valid("json", Spot), async (c) => {
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    `INSERT INTO spots (code, level, kind, price_hour, covered, occupied)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(b.code, b.level, b.kind, b.price_hour, b.covered, b.occupied).first();
  return c.json(row, 201);
});


app.post("/api/spots/:id/sessions", valid("json", Session), async (c) => {
  if (!(await getSpot(c))) return c.json({ error: "місця немає" }, 404);
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    "INSERT INTO sessions (spot_id, plate, entered_at, minutes, paid) VALUES (?, ?, ?, ?, ?) RETURNING *"
  ).bind(c.req.param("id"), b.plate, b.entered_at, b.minutes, b.paid).first();
  return c.json(row, 201);
});


app.on(["PUT", "PATCH", "DELETE"], "/api/*", (c) => c.json({ error: "метод не підтримується" }, 405));

export default app;