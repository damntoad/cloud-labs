
const base = process.argv[2]; 
const count = Number(process.argv[3] ?? 12); 
const KINDS = ["regular", "disabled", "charging"]; 
const two = (n) => String(n).padStart(2, "0"); 


async function post(path, body) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.ADMIN_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status !== 201) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json(); // створений запис разом з id
}


for (let i = 1; i <= count; i++) {
  const price_hour = 10 + ((i * 37) % 91); 
  const spot = await post("/api/spots", { 
    code: `P${two(i)}`, 
    level: (i % 2) - 1, 
    kind: KINDS[i % 3], 
    price_hour, 
    covered: i % 4 < 2, 
    occupied: i % 5 === 0, 
  });
  for (let k = 0; k < 3; k++) { 
    const minutes = 15 + ((i * 47 + k * 131) % 600); 
    await post(`/api/spots/${spot.id}/sessions`, { 
      plate: `AA${1000 + i * 3 + k}BB`, 
      entered_at: `2026-${two(1 + ((i + k) % 12))}-15T10:00:00Z`, 
      minutes,
      paid: Math.round((minutes / 60) * price_hour * 100) / 100, 
    });
  }
}
console.log(`створено ${count} місць і ${count * 3} паркувань`); 