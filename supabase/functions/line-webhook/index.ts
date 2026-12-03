// Supabase Edge Function: line-webhook
// รับ webhook จาก LINE OA เพื่อผูกบัญชี LINE ของผู้รับเรื่องร้องเรียน
//   1) ผู้รับกด "เชื่อมต่อ LINE" ในระบบ ได้รหัส 6 ตัว (อายุ 15 นาที)
//   2) เพิ่มเพื่อน OA แล้วพิมพ์รหัสนั้นในแชต
//   3) function นี้ตรวจลายเซ็น LINE แล้วผูก LINE userId กับบัญชีผู้ใช้
//   ยกเลิก: พิมพ์ "ยกเลิกการเชื่อมต่อ" / "unlink" ในแชต หรือบล็อก OA → ลบการผูก
//
// deploy ด้วย verify_jwt = false (LINE ไม่ส่ง Supabase JWT) — ความปลอดภัยมาจากการตรวจ X-Line-Signature

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

async function validSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

async function reply(replyToken: string, text: string) {
  const token = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN");
  if (!token || !replyToken) return;
  try {
    await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
    });
  } catch (err) {
    console.error("LINE reply error:", err);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");

  const secret = Deno.env.get("LINE_CHANNEL_SECRET");
  if (!secret) return new Response("not configured", { status: 503 });

  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get("x-line-signature"), secret))) {
    return new Response("invalid signature", { status: 401 });
  }

  let payload: { events?: any[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const UNLINK_WORDS = new Set(["ยกเลิกการเชื่อมต่อ", "ยกเลิกเชื่อมต่อ", "ยกเลิก", "unlink"]);
  const HELP =
    "พิมพ์รหัสเชื่อมต่อ 6 ตัวจากระบบ SmartCare เพื่อรับแจ้งเตือน\n" +
    "หรือพิมพ์ \"ยกเลิกการเชื่อมต่อ\" เพื่อหยุดรับแจ้งเตือน";

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  for (const ev of payload.events ?? []) {
    const lineUserId: string | undefined = ev?.source?.userId;
    if (!lineUserId || ev?.source?.type !== "user") continue;

    if (ev.type === "unfollow") {
      // ผู้ใช้บล็อก OA → ส่งแจ้งเตือนไม่ได้อยู่แล้ว ลบการผูกทิ้ง
      const { error } = await db.rpc("grv_line_unlink_by_line", { p_line_user_id: lineUserId });
      if (error) console.error("grv_line_unlink_by_line error:", error.message);
      continue;
    }

    if (ev.type === "follow") {
      await reply(ev.replyToken,
        "สวัสดีครับ บัญชีนี้ใช้แจ้งเตือนเรื่องร้องเรียนภายในสำหรับผู้รับเรื่องเท่านั้น\n" +
        "หากท่านเป็นผู้รับเรื่อง กรุณากด \"เชื่อมต่อ LINE\" ในระบบ SmartCare แล้วพิมพ์รหัส 6 ตัวที่ได้รับในแชตนี้");
      continue;
    }

    if (ev.type === "message" && ev.message?.type === "text") {
      const rawText = String(ev.message.text ?? "").trim();
      if (UNLINK_WORDS.has(rawText.replace(/\s+/g, "").toLowerCase())) {
        const { data: removed, error } = await db.rpc("grv_line_unlink_by_line", { p_line_user_id: lineUserId });
        if (error) console.error("grv_line_unlink_by_line error:", error.message);
        await reply(ev.replyToken, error
          ? "ยกเลิกไม่สำเร็จ กรุณาลองใหม่ หรือกด \"ยกเลิกการเชื่อมต่อ\" ในระบบ SmartCare"
          : removed === true
            ? "ยกเลิกการเชื่อมต่อแล้ว ท่านจะไม่ได้รับแจ้งเตือนเรื่องร้องเรียนทาง LINE อีก\nหากต้องการรับใหม่ ให้สร้างรหัสเชื่อมต่อในระบบ SmartCare"
            : "บัญชี LINE นี้ไม่ได้เชื่อมต่อกับระบบอยู่แล้ว");
        continue;
      }
      const text = rawText.toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(text)) {
        await reply(ev.replyToken, HELP);
        continue;
      }
      const { data: linked, error } = await db.rpc("grv_line_link", { p_code: text, p_line_user_id: lineUserId });
      if (error) console.error("grv_line_link error:", error.message);
      await reply(ev.replyToken, linked === true
        ? "✅ เชื่อมต่อสำเร็จ ท่านจะได้รับแจ้งเตือนเมื่อมีเรื่องร้องเรียนใหม่ (ข้อความแจ้งเตือนจะไม่มีเนื้อหาเรื่อง)\n" +
          "หากต้องการหยุดรับแจ้งเตือน พิมพ์ \"ยกเลิกการเชื่อมต่อ\""
        : "รหัสไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอรหัสใหม่ในระบบ SmartCare");
    }
  }

  return new Response("ok");
});
