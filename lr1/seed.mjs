// Заповнює базу даних через API: node --env-file=.dev.vars seed.mjs <адреса API> <кількість записів>
const base = process.argv[2]; // перший аргумент після назви скрипту
const count = Number(process.argv[3] ?? 12); // ЗМІНЕНО: без аргументу 12 (було 20), «Записів» для В05
const KINDS = ["regular", "disabled", "charging"]; // ЗМІНЕНО: перелік kind (було LEVELS); значення з CHECK у schema.sql
const two = (n) => String(n).padStart(2, "0"); // 3 → "03"

// POST з токеном з .dev.vars; будь-яка відповідь, крім 201, зупиняє скрипт з текстом помилки.
async function post(path, body) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.ADMIN_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status !== 201) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json(); // створений запис разом з id
}

// Значення обчислюються з номера запису i (% дає остачу від ділення), тож дані щоразу однакові.
for (let i = 1; i <= count; i++) {
  const price_hour = 10 + ((i * 37) % 91); // ЗМІНЕНО: 10…100 грн/год (діапазон 0…500)
  const spot = await post("/api/spots", { // ЗМІНЕНО: ресурс spots і поля паркомісця
    code: `P${two(i)}`, // P01, P02, …
    level: (i % 2) - 1, // -1 і 0: від’ємний рівень перевіряє діапазон -3…6; разом з kind дає 6 комбінацій
    kind: KINDS[i % 3], // типи по колу (i % 2 і i % 3 разом дають кожну комбінацію kind + level)
    price_hour, // різні ціни, щоб порядок за price_hour було видно
    covered: i % 4 < 2, // частина місць під дахом
    occupied: i % 5 === 0, // кожне п’яте місце зайняте, тож запит 1 його не повертає
  });
  for (let k = 0; k < 3; k++) { // три паркування на місце
    const minutes = 15 + ((i * 47 + k * 131) % 600); // ЗМІНЕНО: 15…614 хв (діапазон 1…10 080)
    await post(`/api/spots/${spot.id}/sessions`, { // ЗМІНЕНО: підресурс sessions
      plate: `AA${1000 + i * 3 + k}BB`, // номерний знак
      entered_at: `2026-${two(1 + ((i + k) % 12))}-15T10:00:00Z`, // 15-те число різних місяців, UTC
      minutes,
      paid: Math.round((minutes / 60) * price_hour * 100) / 100, // сума за тривалістю й ціною години
    });
  }
}
console.log(`створено ${count} місць і ${count * 3} паркувань`); // ЗМІНЕНО: текст