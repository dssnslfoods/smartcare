// Shared helpers for the internal grievance edge functions.

const DEFAULT_ORIGINS =
  "https://smartcare-2026.web.app,https://smartcare-2026.firebaseapp.com,http://localhost:8080,http://localhost:5173";

const ALLOWED_ORIGINS = new Set(
  (Deno.env.get("ALLOWED_ORIGINS") ?? DEFAULT_ORIGINS)
    .split(",").map((o) => o.trim()).filter(Boolean),
);

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  // origin อื่นไม่ได้รับ header นี้เลย (ไม่ใช้ค่า "null" ซึ่ง sandboxed iframe ใช้ได้)
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

export function json(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

export const APP_URL = (Deno.env.get("APP_URL") ?? "https://smartcare-2026.web.app").replace(/\/$/, "");

/** ส่งข้อความ LINE ถึงผู้รับหลายคน (ไม่ใส่เนื้อหาเรื่องหรือชื่อผู้ร้อง) — ถ้าไม่ได้ตั้ง token จะข้ามไปเงียบๆ */
export async function linePush(to: string[], text: string): Promise<void> {
  const token = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN");
  const ids = [...new Set((to ?? []).filter(Boolean))];
  if (!token || ids.length === 0) return;
  for (let i = 0; i < ids.length; i += 500) {
    try {
      const resp = await fetch("https://api.line.me/v2/bot/message/multicast", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ to: ids.slice(i, i + 500), messages: [{ type: "text", text }] }),
      });
      if (!resp.ok) console.error("LINE push failed:", resp.status, await resp.text());
    } catch (err) {
      console.error("LINE push error:", err);
    }
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
