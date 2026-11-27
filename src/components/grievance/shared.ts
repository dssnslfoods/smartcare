// Shared types / labels / helpers for the back-office grievance pages.
// NOTE: never console.log any grievance content (subject, body, messages, reporter).
import { format, parseISO } from "date-fns";
import { th } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";

export type GrvStatus = "submitted" | "acknowledged" | "investigating" | "resolved" | "closed" | "rejected";

export const GRV_STATUSES: GrvStatus[] = ["submitted", "acknowledged", "investigating", "resolved", "closed", "rejected"];

export const GRV_STATUS_LABELS: Record<GrvStatus, string> = {
  submitted: "ส่งแล้ว",
  acknowledged: "รับเรื่องแล้ว",
  investigating: "กำลังตรวจสอบ",
  resolved: "แก้ไขแล้ว",
  closed: "ปิดเรื่อง",
  rejected: "ปฏิเสธ",
};

export const GRV_STATUS_STYLES: Record<GrvStatus, string> = {
  submitted: "bg-primary/10 text-primary border-primary/20",
  acknowledged: "bg-sky-500/10 text-sky-400 border-sky-500/20",
  investigating: "bg-amber-500/10 text-amber-500 border-amber-500/20",
  resolved: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  closed: "bg-muted text-muted-foreground border-border",
  rejected: "bg-destructive/10 text-destructive border-destructive/20",
};

export function statusLabel(s: string | null | undefined): string {
  return (s && GRV_STATUS_LABELS[s as GrvStatus]) || s || "-";
}

export function statusStyle(s: string | null | undefined): string {
  return (s && GRV_STATUS_STYLES[s as GrvStatus]) || "bg-muted text-muted-foreground border-border";
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GrvInboxRow {
  id: string;
  ref_no: string;
  company_name: string | null;
  channel_name: string | null;
  status: GrvStatus;
  language: string | null;
  is_anonymous: boolean;
  submitted_on: string | null;
  updated_on: string | null;
  subject: string | null;
  opened: boolean;
  last_side: "reporter" | "recipient" | null;
}

export interface GrvDetail extends Omit<GrvInboxRow, "opened" | "last_side"> {
  body: string | null;
  accused: string | null;
  reporter: { name: string | null; employee_code: string | null; department: string | null; phone: string | null } | null;
  messages: { side: "reporter" | "recipient"; sender_name: string | null; body: string; created_on: string | null }[];
  recipients: { name: string | null; reason: "primary" | "backup" | string; opened: boolean }[];
  history: {
    action: "status_changed" | "recipient_reply" | string;
    detail: { from?: string; to?: string } | null;
    created_at: string;
    actor_name: string | null;
  }[];
}

export interface GrvRecipient {
  user_id: string;
  is_backup: boolean;
  full_name: string | null;
  is_active: boolean;
  line_linked: boolean;
}

export interface GrvChannel {
  id: string;
  /** null = ทุกบริษัทในเครือ (รวมบริษัทที่เพิ่มภายหลัง); array = เฉพาะบริษัทที่เลือก */
  company_ids: string[] | null;
  name_th: string;
  name_en: string;
  sort_order: number;
  is_active: boolean;
  recipients: GrvRecipient[];
  unopened_count: number;
}

export interface GrvIntakePoint {
  id: string;
  company_id: string;
  token: string;
  is_active: boolean;
  created_at: string;
  revoked_at: string | null;
}

export interface GrvUser {
  user_id: string;
  full_name: string | null;
  role: string | null;
  department: string | null;
  company_id: string | null;
}

export interface GrvOverview {
  companies: { id: string; name: string }[];
  channels: GrvChannel[];
  intake_points: GrvIntakePoint[];
  users: GrvUser[];
}

export interface GrvAuditRow {
  id: number;
  action: "channel_created" | "channel_updated" | "recipients_changed" | "intake_created" | "intake_revoked" | string;
  detail: Record<string, unknown> | null;
  created_at: string;
  channel_name: string | null;
  actor_name: string | null;
}

// ─── RPC helper ──────────────────────────────────────────────────────────────

export interface RpcError { message: string; code?: string }

/** Thin wrapper so pages don't repeat casts; throws { message, code } on error. */
export async function grvRpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args ?? {});
  if (error) {
    const e: RpcError = { message: error.message, code: error.code };
    throw e;
  }
  return data as T;
}

export function errMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return String(err);
}

export function isNoAccess(err: unknown): boolean {
  return !!err && typeof err === "object" && (err as RpcError).code === "42501";
}

/** Calls the grievance-admin edge function and extracts a readable error message. */
export async function grvSetRecipients(channelId: string, primary: string[], backup: string[]) {
  const { data, error } = await supabase.functions.invoke("grievance-admin", {
    body: { action: "set_recipients", channel_id: channelId, primary, backup },
  });
  if (error) {
    let msg = error.message;
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const j = await ctx.clone().json();
        if (j?.error) msg = String(j.error);
      } catch { /* ignore */ }
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(String(data.error));
  return data as { ok: boolean; changed: boolean };
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Day-precision date (YYYY-MM-DD) — reporter activity is deliberately stored without time. */
export function fmtDay(d: string | null | undefined): string {
  if (!d) return "-";
  try { return format(parseISO(d), "d MMM yyyy", { locale: th }); } catch { return d; }
}

/** Timestamp with time (admin/recipient actions). */
export function fmtDateTime(d: string | null | undefined): string {
  if (!d) return "-";
  try { return format(parseISO(d), "d MMM yyyy HH:mm", { locale: th }); } catch { return d; }
}

export function intakeUrl(token: string): string {
  return `${window.location.origin}/g/${token}`;
}
