// Supabase Edge Function: grievance-admin
// งานฝั่ง admin ที่ต้องส่งแจ้งเตือน LINE ร่วมด้วย
//
// actions:
//   set_recipients { channel_id, primary: uuid[], backup: uuid[] }
//     → ยืนยันตัวผู้เรียก แล้วเรียก RPC grv_admin_set_recipients_as (service role เท่านั้น; DB ตรวจสิทธิ์ admin เอง)
//       แล้วแจ้งเตือน LINE ถึงผู้รับเดิมและผู้รับใหม่ของช่องทางนั้น

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { APP_URL, corsHeaders, json, linePush } from "../_shared/grievance.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(req, { error: "Unauthorized" }, 401);

  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json(req, { error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "bad_request" }, 400);
  }

  if (body.action === "set_recipients") {
    const primary = Array.isArray(body.primary) ? body.primary.map(String) : [];
    const backup = Array.isArray(body.backup) ? body.backup.map(String) : [];
    // RPC นี้เรียกได้เฉพาะ service role เพื่อบังคับให้ทุกการเปลี่ยนผู้รับผ่าน function นี้
    // (ซึ่งส่งแจ้งเตือน LINE เสมอ) — DB ยังตรวจสิทธิ์ admin ของ p_actor เอง
    const serviceClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { data, error } = await serviceClient.rpc("grv_admin_set_recipients_as", {
      p_actor: user.id,
      p_channel_id: String(body.channel_id ?? ""),
      p_primary: primary,
      p_backup: backup,
    });
    if (error) {
      const status = error.code === "42501" ? 403 : 400;
      return json(req, { error: error.message }, status);
    }
    if (data?.changed) {
      await linePush(data.notify ?? [],
        `⚙️ มีการเปลี่ยนผู้รับเรื่องร้องเรียนภายใน\nช่องทาง: ${data.channel_name}\nโดย: ${data.actor_name ?? "admin"}\n` +
        `ตรวจสอบได้ที่ ${APP_URL}/grievances`);
    }
    return json(req, { ok: true, changed: data?.changed === true });
  }

  return json(req, { error: "bad_request" }, 400);
});
