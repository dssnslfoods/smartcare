import { createEphemeralSupabaseClient } from "@/integrations/supabase/client";

// ใช้ client แยกที่ไม่มี session: แม้ผู้ร้องจะ login SmartCare ค้างไว้ในเบราว์เซอร์เดียวกัน
// ก็จะไม่ส่ง JWT ของตัวเองไปกับคำขอ (ส่งแค่ anon key) เพื่อไม่ให้ตัวตนไปปรากฏใน log ของ platform
const publicClient = createEphemeralSupabaseClient();
import { t, type GKey, type GLang } from "@/lib/grievanceI18n";

/** เวอร์ชันข้อความความยินยอมที่แสดงในหน้า (ต้องตรงกับฝั่ง server) */
export const GRV_CONSENT_VERSION = "v1";

export const GRV_LIMITS = {
  subjectMin: 3,
  subjectMax: 200,
  bodyMin: 10,
  bodyMax: 10000,
  accusedMax: 500,
  nameMin: 2,
  nameMax: 200,
  employeeCodeMax: 50,
  departmentMax: 200,
  phoneMax: 30,
  replyMin: 1,
  replyMax: 5000,
} as const;

export type GrvStatus = "submitted" | "acknowledged" | "investigating" | "resolved" | "closed" | "rejected";

export const GRV_STATUSES: GrvStatus[] = ["submitted", "acknowledged", "investigating", "resolved", "closed", "rejected"];

/** สถานะที่ผู้ร้องตอบกลับไม่ได้แล้ว */
export const GRV_FINAL_STATUSES: GrvStatus[] = ["closed", "rejected"];

export interface GrvChannel {
  id: string;
  name_th: string;
  name_en: string;
}

export interface GrvIntakeOk {
  ok: true;
  company_name: string;
  channels: GrvChannel[];
}

export interface GrvSubmitInput {
  token: string;
  channel_id: string;
  language: GLang;
  is_anonymous: boolean;
  subject: string;
  body: string;
  accused?: string;
  name?: string;
  employee_code?: string;
  department?: string;
  phone?: string;
  turnstile_token?: string;
}

export interface GrvSubmitOk {
  ok: true;
  ref_no: string;
  tracking_code: string;
}

export interface GrvMessage {
  side: "reporter" | "recipient";
  body: string;
  created_on: string;
}

export interface GrvTrackOk {
  ok: true;
  ref_no: string;
  status: GrvStatus | string;
  language: GLang;
  submitted_on: string;
  updated_on: string;
  subject: string;
  body: string;
  channel: { name_th: string; name_en: string } | null;
  messages: GrvMessage[];
}

export type GrvErrorCode =
  | "invalid_qr"
  | "invalid_channel"
  | "invalid_input"
  | "name_required"
  | "consent_required"
  | "captcha_failed"
  | "no_recipient"
  | "rate_limited"
  | "server_error"
  | "not_found"
  | "closed"
  | "bad_request"
  | "network"
  | "unknown";

export interface GrvFail {
  ok: false;
  error: GrvErrorCode;
}

export type GrvResult<T> = T | GrvFail;

/** type guard (โปรเจกต์ไม่ได้เปิด strict จึงใช้ res.ok แยก union ไม่ได้) */
export function grvFailed<T>(res: GrvResult<T>): res is GrvFail {
  return (res as { ok?: unknown }).ok !== true;
}

const KNOWN_ERRORS = new Set<GrvErrorCode>([
  "invalid_qr",
  "invalid_channel",
  "invalid_input",
  "name_required",
  "consent_required",
  "captcha_failed",
  "no_recipient",
  "rate_limited",
  "server_error",
  "not_found",
  "closed",
  "bad_request",
  "network",
  "unknown",
]);

function normalizeError(code: unknown): GrvErrorCode {
  return typeof code === "string" && KNOWN_ERRORS.has(code as GrvErrorCode) ? (code as GrvErrorCode) : "unknown";
}

/**
 * เรียก edge function grievance-public
 * invoke() คืน error เมื่อสถานะไม่ใช่ 2xx — อ่าน JSON จาก error.context (Response) เพื่อดึงรหัส error
 * ห้าม log เนื้อหา request/response เพราะอาจมีข้อมูลเรื่องร้องเรียน
 */
async function call<T extends { ok: true }>(body: Record<string, unknown>): Promise<GrvResult<T>> {
  try {
    const { data, error } = await publicClient.functions.invoke("grievance-public", { body });
    if (error) {
      const ctx = (error as { context?: unknown }).context;
      if (ctx instanceof Response) {
        try {
          const parsed = await ctx.clone().json();
          if (parsed && typeof parsed === "object" && "error" in parsed) {
            return { ok: false, error: normalizeError((parsed as { error: unknown }).error) };
          }
        } catch {
          /* body ไม่ใช่ JSON */
        }
        return { ok: false, error: ctx.status >= 500 ? "server_error" : "unknown" };
      }
      const name = (error as { name?: string }).name;
      return { ok: false, error: name === "FunctionsFetchError" ? "network" : "unknown" };
    }
    if (data && typeof data === "object" && (data as { ok?: unknown }).ok === true) return data as T;
    return { ok: false, error: normalizeError((data as { error?: unknown } | null)?.error) };
  } catch {
    return { ok: false, error: "network" };
  }
}

export function grvIntake(token: string) {
  return call<GrvIntakeOk>({ action: "intake", token });
}

export function grvSubmit(input: GrvSubmitInput) {
  const payload: Record<string, unknown> = {
    action: "submit",
    token: input.token,
    channel_id: input.channel_id,
    language: input.language,
    consent_version: GRV_CONSENT_VERSION,
    is_anonymous: input.is_anonymous,
    subject: input.subject,
    body: input.body,
  };
  if (input.accused) payload.accused = input.accused;
  // แบบไม่เปิดเผยตัวตน: ไม่ส่งข้อมูลระบุตัวตนออกจากเครื่องเลย
  if (!input.is_anonymous) {
    payload.name = input.name;
    if (input.employee_code) payload.employee_code = input.employee_code;
    if (input.department) payload.department = input.department;
    if (input.phone) payload.phone = input.phone;
  }
  if (input.turnstile_token) payload.turnstile_token = input.turnstile_token;
  return call<GrvSubmitOk>(payload);
}

export function grvTrack(ref_no: string, code: string) {
  return call<GrvTrackOk>({ action: "track", ref_no, code });
}

export function grvReply(ref_no: string, code: string, body: string) {
  return call<{ ok: true }>({ action: "reply", ref_no, code, body });
}

/** ข้อความผิดพลาดที่เป็นมิตรตามภาษา */
export function grvErrorMessage(lang: GLang, code: GrvErrorCode): string {
  return t(lang, `error.${code}` as GKey);
}

export function grvStatusLabel(lang: GLang, status: string): string {
  return GRV_STATUSES.includes(status as GrvStatus) ? t(lang, `status.${status}` as GKey) : t(lang, "status.unknown");
}

export function grvIsFinalStatus(status: string): boolean {
  return GRV_FINAL_STATUSES.includes(status as GrvStatus);
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** แปลงวันที่ YYYY-MM-DD เป็นวันที่อย่างเดียว (ไทยใช้ พ.ศ.) โดยไม่ผ่าน timezone */
export function grvFormatDate(lang: GLang, ymd: string | null | undefined): string {
  if (!ymd) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (mo < 0 || mo > 11) return ymd;
  return lang === "th" ? `${d} ${TH_MONTHS[mo]} ${y + 543}` : `${d} ${EN_MONTHS[mo]} ${y}`;
}

export interface GrvFormValues {
  channel_id: string;
  subject: string;
  body: string;
  accused: string;
  name: string;
  employee_code: string;
  department: string;
  phone: string;
}

export type GrvFormField = "channel_id" | "subject" | "body" | "accused" | "name";

/** ตรวจความถูกต้องฝั่ง client ให้ตรงกับข้อกำหนดของ server; คืน key ข้อความผิดพลาดต่อช่อง */
export function grvValidateForm(v: GrvFormValues, isAnonymous: boolean): Partial<Record<GrvFormField, GKey>> {
  const errs: Partial<Record<GrvFormField, GKey>> = {};
  const L = GRV_LIMITS;
  if (!v.channel_id) errs.channel_id = "form.err.channel";
  const s = v.subject.trim().length;
  if (s < L.subjectMin || s > L.subjectMax) errs.subject = "form.err.subject";
  const b = v.body.trim().length;
  if (b < L.bodyMin || b > L.bodyMax) errs.body = "form.err.body";
  if (v.accused.trim().length > L.accusedMax) errs.accused = "form.err.accused";
  if (!isAnonymous) {
    const n = v.name.trim().length;
    if (n < L.nameMin || n > L.nameMax) errs.name = "form.err.name";
  }
  return errs;
}

export function grvValidateReply(body: string): boolean {
  const n = body.trim().length;
  return n >= GRV_LIMITS.replyMin && n <= GRV_LIMITS.replyMax;
}
