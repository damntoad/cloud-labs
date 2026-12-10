// Cloudflare викликає fetch на кожен HTTP-запит; env.DB є прив’язкою до бази даних D1.
export default {
async fetch(request, env) {
// Кількість таблиць у базі даних: запит доводить, що прив’язка DB працює.
const row = await env.DB.prepare("SELECT COUNT(*) AS tables FROM sqlite_master WHERE type ='table'").first();
return Response.json({ ok: true, tables: row.tables });
},
};