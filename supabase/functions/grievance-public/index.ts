// Supabase Edge Function: grievance-public
// ช่องทางสาธารณะของฟอร์มร้องเรียนภายใน (พนักงานสแกน QR ไม่ต้อง login)
//
// actions:
//   intake  { token }                                  → ชื่อบริษัท + ช่องทาง "ส่งถึง"
//   submit  { token, channel_id, language, consent_version, is_anonymous,
//             subject, body, accused?, name?, employee_code?, department?, phone?,
//             turnstile_token? }                       → { ref_no, tracking_code }
//   track   { ref_no, code }                           → สถานะ + ข้อความโต้ตอบ
//   reply   { ref_no, code, body }                     → ผู้ร้องตอบกลับ
//
// ความเป็นส่วนตัว: ไม่เก็บ IP ไว้กับเรื่อง ใช้แค่ hash ของ IP + salt รายวัน เพื่อจำกัดจำนวนครั้ง
// และไม่ log เนื้อหาใดๆ

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { APP_URL, corsHeaders, json, linePush, sha256Hex } from "../_shared/grievance.ts";

const LIMITS: Record<string, number> = { intake: 200, submit: 5, track: 60, reply: 30 };
const CONSENT_VERSIONS = new Set(["v1"]);

// IP ที่ใช้จำกัดจำนวนครั้ง: ห้ามเชื่อค่าซ้ายสุดของ x-forwarded-for เพราะ client ปลอมได้
// ใช้ cf-connecting-ip (ตั้งโดย Cloudflare หน้า Supabase) ถ้ามี ไม่งั้นใช้ค่าขวาสุดที่เป็น IP สาธารณะ
// ซึ่ง proxy ของ platform เป็นผู้ต่อท้าย
function isPrivateIp(ip: string): boolean {
  return /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip);
}

function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const chain = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  for (let i = chain.length - 1; i >= 0; i--) {
    if (!isPrivateIp(chain[i])) return chain[i];
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

// salt สำหรับ hash IP เก็บใน Supabase Vault (secret "grievance_rate_salt")
// อ่านครั้งเดียวต่อ instance แล้ว cache ไว้ — IP จริงไม่ถูกส่งเข้าฐานข้อมูล
let cachedSalt: string | null = null;
async function rateSalt(db: ReturnType<typeof createClient>): Promise<string | null> {
  if (cachedSalt) return cachedSalt;
  const { data, error } = await db.rpc("grv_rate_salt");
  if (error || typeof data !== "string" || data.length < 16) {
    console.error("rate salt unavailable:", error?.message ?? "empty");
    return null;
  }
  cachedSalt = data;
  return cachedSalt;
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length === 0 ? null : s.slice(0, max);
}

async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return true; // ยังไม่ได้เปิดใช้ CAPTCHA
  if (typeof token !== "string" || token.length === 0) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  form.append("remoteip", ip);
  try {
    const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const data = await resp.json();
    return data?.success === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { ok: false, error: "method_not_allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { ok: false, error: "bad_request" }, 400);
  }
  const action = String(body.action ?? "");
  if (!(action in LIMITS)) return json(req, { ok: false, error: "bad_request" }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // rate limit: hash(IP + วันที่ + salt) ไม่เก็บ IP จริง
  const ip = clientIp(req);
  const day = new Date().toISOString().slice(0, 10);
  const salt = await rateSalt(db);
  if (!salt) return json(req, { ok: false, error: "server_error" }, 500);
  const keyHash = await sha256Hex(`${action}|${ip}|${day}|${salt}`);
  const { data: allowed, error: rateErr } = await db.rpc("grv_public_rate_hit", {
    p_key_hash: keyHash, p_max: LIMITS[action],
  });
  if (rateErr) {
    console.error("rate limit error:", rateErr.message);
    return json(req, { ok: false, error: "server_error" }, 500);
  }
  if (allowed !== true) return json(req, { ok: false, error: "rate_limited" }, 429);

  try {
    if (action === "intake") {
      const { data, error } = await db.rpc("grv_public_intake", { p_token: str(body.token, 100) ?? "" });
      if (error) throw error;
      return json(req, data);
    }

    if (action === "submit") {
      if (!(await verifyTurnstile(body.turnstile_token, ip))) {
        return json(req, { ok: false, error: "captcha_failed" }, 400);
      }
      const consent = str(body.consent_version, 20);
      if (!consent || !CONSENT_VERSIONS.has(consent)) {
        return json(req, { ok: false, error: "consent_required" }, 400);
      }
      const isAnonymous = body.is_anonymous !== false;
      const { data, error } = await db.rpc("grv_public_submit", {
        p_token: str(body.token, 100) ?? "",
        p_channel_id: str(body.channel_id, 64),
        p_language: body.language === "en" ? "en" : "th",
        p_consent_version: consent,
        p_is_anonymous: isAnonymous,
        p_subject: str(body.subject, 200),
        p_body: str(body.body, 10000),
        p_accused: str(body.accused, 500),
        // เรื่องไม่เปิดเผยตัวตน: ทิ้งข้อมูลระบุตัวตนตั้งแต่ตรงนี้ แม้ client จะส่งมา
        p_name: isAnonymous ? null : str(body.name, 200),
        p_employee_code: isAnonymous ? null : str(body.employee_code, 50),
        p_department: isAnonymous ? null : str(body.department, 200),
        p_phone: isAnonymous ? null : str(body.phone, 30),
      });
      if (error) {
        if (String(error.message).includes("no_active_recipient")) {
          return json(req, { ok: false, error: "no_recipient" }, 409);
        }
        if (String(error.message).includes("invalid input syntax for type uuid")) {
          return json(req, { ok: false, error: "invalid_channel" }, 400);
        }
        throw error;
      }
      if (!data?.ok) return json(req, data, 400);
      await linePush(data.notify ?? [],
        `📩 มีเรื่องร้องเรียนภายในใหม่\nเลขที่ ${data.ref_no}\nเปิดดูได้ที่ ${APP_URL}/grievances`);
      return json(req, { ok: true, ref_no: data.ref_no, tracking_code: data.tracking_code });
    }

    if (action === "track") {
      const { data, error } = await db.rpc("grv_public_track", {
        p_ref: str(body.ref_no, 40) ?? "", p_code: str(body.code, 40) ?? "",
      });
      if (error) throw error;
      return json(req, data, data?.ok ? 200 : 404);
    }

    if (action === "reply") {
      const { data, error } = await db.rpc("grv_public_reply", {
        p_ref: str(body.ref_no, 40) ?? "", p_code: str(body.code, 40) ?? "", p_body: str(body.body, 5000),
      });
      if (error) throw error;
      if (!data?.ok) return json(req, data, data?.error === "not_found" ? 404 : 400);
      await linePush(data.notify ?? [],
        `💬 ผู้ร้องตอบกลับในเรื่องเลขที่ ${data.ref_no}\nเปิดดูได้ที่ ${APP_URL}/grievances`);
      return json(req, { ok: true });
    }

    return json(req, { ok: false, error: "bad_request" }, 400);
  } catch (err) {
    console.error(`grievance-public ${action} failed:`, (err as Error)?.message ?? err);
    return json(req, { ok: false, error: "server_error" }, 500);
  }
});
