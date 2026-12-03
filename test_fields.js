const URL = "https://adynnacxcnzlcrcqrqge.supabase.co/rest/v1";
// ต้องตั้ง env SUPABASE_SERVICE_ROLE_KEY ก่อนรัน (ห้ามใส่ key ลงในไฟล์)
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!KEY) { console.error("Missing SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }

async function main() {
  const res = await fetch(`${URL}/statuses?select=id,is_default,sort_order&limit=1`, {
    headers: { "apikey": KEY, "Authorization": `Bearer ${KEY}` }
  });
  console.log("Statuses result:", await res.text());
}
main();
