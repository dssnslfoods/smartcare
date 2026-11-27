import { useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Loader2, Lock, Search, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useGrievanceLang } from "@/lib/grievanceI18n";
import {
  GRV_LIMITS,
  grvErrorMessage,
  grvFailed,
  grvFormatDate,
  grvIsFinalStatus,
  grvReply,
  grvStatusLabel,
  grvTrack,
  grvValidateReply,
  type GrvErrorCode,
  type GrvTrackOk,
} from "@/lib/grievancePublicApi";
import { GrievanceShell, GrvCard } from "@/pages/GrievancePublic";

const STATUS_STYLE: Record<string, string> = {
  submitted: "border-[hsl(var(--kpi-cyan)/0.5)] bg-[hsl(var(--kpi-cyan)/0.15)] text-[hsl(var(--kpi-cyan))]",
  acknowledged: "border-[hsl(var(--kpi-purple)/0.5)] bg-[hsl(var(--kpi-purple)/0.15)] text-[hsl(var(--kpi-purple))]",
  investigating: "border-[hsl(var(--kpi-yellow)/0.5)] bg-[hsl(var(--kpi-yellow)/0.15)] text-[hsl(var(--kpi-yellow))]",
  resolved: "border-[hsl(var(--kpi-green)/0.5)] bg-[hsl(var(--kpi-green)/0.15)] text-[hsl(var(--kpi-green))]",
  closed: "border-border bg-muted text-muted-foreground",
  rejected: "border-[hsl(var(--kpi-red)/0.5)] bg-[hsl(var(--kpi-red)/0.15)] text-[hsl(var(--kpi-red))]",
};

export default function GrievanceTrack() {
  const { lang, toggle, t } = useGrievanceLang();
  const [params] = useSearchParams();
  const location = useLocation();
  const stateRef = (location.state as { ref?: unknown } | null)?.ref;
  const initialRef = (typeof stateRef === "string" ? stateRef : params.get("ref")) ?? "";

  const [refNo, setRefNo] = useState(initialRef.slice(0, 40));
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<GrvErrorCode | "fields" | null>(null);
  // เก็บรหัสติดตามไว้ในหน่วยความจำของหน้าเท่านั้น (ไม่ใส่ URL / localStorage)
  const [session, setSession] = useState<{ ref: string; code: string } | null>(null);
  const [data, setData] = useState<GrvTrackOk | null>(null);

  const [reply, setReply] = useState("");
  const [replyErr, setReplyErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function lookup(ref: string, c: string): Promise<boolean> {
    const res = await grvTrack(ref, c);
    if (!grvFailed(res)) {
      setData(res);
      setSession({ ref, code: c });
      return true;
    }
    setError(res.error);
    return false;
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const r = refNo.trim();
    const c = code.trim();
    if (!r || !c) {
      setError("fields");
      return;
    }
    setError(null);
    setLoading(true);
    const ok = await lookup(r, c);
    setLoading(false);
    if (ok) setCode("");
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!session || sending) return;
    if (!grvValidateReply(reply)) {
      setReplyErr(t("track.err.reply"));
      return;
    }
    setReplyErr(null);
    setSending(true);
    const res = await grvReply(session.ref, session.code, reply.trim());
    if (!grvFailed(res)) {
      setReply("");
      toast.success(t("track.replySent"));
      await lookup(session.ref, session.code);
    } else {
      setReplyErr(grvErrorMessage(lang, res.error));
      if (res.error === "closed") await lookup(session.ref, session.code);
    }
    setSending(false);
  }

  function reset() {
    setData(null);
    setSession(null);
    setReply("");
    setReplyErr(null);
    setError(null);
    setCode("");
  }

  /* ---------- กรอกเลขที่เรื่อง + รหัส ---------- */
  if (!data) {
    return (
      <GrievanceShell lang={lang} onToggleLang={toggle} title={t("track.title")}>
        <GrvCard className="space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">{t("track.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("track.subtitle")}</p>
          </div>
          <form onSubmit={handleLookup} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="grv-ref">{t("track.refNo")}</Label>
              <Input
                id="grv-ref"
                value={refNo}
                maxLength={40}
                onChange={(e) => setRefNo(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grv-code">{t("track.code")}</Label>
              <Input
                id="grv-code"
                type="password"
                value={code}
                maxLength={40}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="font-mono"
              />
            </div>
            {error ? (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error === "fields" ? t("track.err.fields") : grvErrorMessage(lang, error)}</span>
              </div>
            ) : null}
            <Button type="submit" className="h-12 w-full text-base" disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <Search />}
              {loading ? t("track.searching") : t("track.submit")}
            </Button>
          </form>
        </GrvCard>
      </GrievanceShell>
    );
  }

  /* ---------- แสดงเรื่อง ---------- */
  const final = grvIsFinalStatus(data.status);
  const channelName = data.channel ? (lang === "en" ? data.channel.name_en || data.channel.name_th : data.channel.name_th || data.channel.name_en) : null;

  return (
    <GrievanceShell lang={lang} onToggleLang={toggle} title={t("track.title")}>
      <div className="space-y-4">
        <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={reset}>
          <ArrowLeft />
          {t("track.another")}
        </Button>

        <GrvCard className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{t("track.refNo")}</p>
              <p className="font-mono text-lg font-bold tracking-wider">{data.ref_no}</p>
            </div>
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold",
                STATUS_STYLE[data.status] ?? "border-border bg-muted text-muted-foreground",
              )}
            >
              {grvStatusLabel(lang, data.status)}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{t("track.submittedOn")}</dt>
              <dd>{grvFormatDate(lang, data.submitted_on)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("track.updatedOn")}</dt>
              <dd>{grvFormatDate(lang, data.updated_on)}</dd>
            </div>
            {channelName ? (
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">{t("track.channel")}</dt>
                <dd>{channelName}</dd>
              </div>
            ) : null}
          </dl>

          <div className="space-y-1 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">{t("track.subject")}</p>
            <p className="font-semibold">{data.subject}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">{t("track.original")}</p>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{data.body}</p>
          </div>
        </GrvCard>

        <GrvCard className="space-y-3">
          <h2 className="text-base font-semibold">{t("track.thread")}</h2>
          {data.messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("track.noMessages")}</p>
          ) : (
            <ul className="space-y-3">
              {data.messages.map((m, i) => {
                const mine = m.side === "reporter";
                return (
                  <li key={i} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[85%] space-y-1 rounded-2xl px-4 py-2.5",
                        mine ? "rounded-br-sm bg-primary/20 text-foreground" : "rounded-bl-sm bg-muted text-foreground",
                      )}
                    >
                      <p className="text-[11px] font-semibold text-muted-foreground">
                        {mine ? t("track.you") : t("track.recipient")} · {grvFormatDate(lang, m.created_on)}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </GrvCard>

        {final ? (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            {t("track.closedNote")}
          </div>
        ) : (
          <GrvCard>
            <form onSubmit={handleReply} noValidate className="space-y-3">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="grv-reply">{t("track.reply")}</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {reply.length.toLocaleString(lang === "th" ? "th-TH" : "en-US")} /{" "}
                  {GRV_LIMITS.replyMax.toLocaleString(lang === "th" ? "th-TH" : "en-US")}
                </span>
              </div>
              <Textarea
                id="grv-reply"
                rows={4}
                value={reply}
                maxLength={GRV_LIMITS.replyMax}
                placeholder={t("track.replyPlaceholder")}
                onChange={(e) => {
                  setReply(e.target.value);
                  if (replyErr) setReplyErr(null);
                }}
              />
              {replyErr ? <p className="text-xs text-destructive">{replyErr}</p> : null}
              <Button type="submit" className="w-full" disabled={sending}>
                {sending ? <Loader2 className="animate-spin" /> : <Send />}
                {sending ? t("track.sending") : t("track.send")}
              </Button>
            </form>
          </GrvCard>
        )}

        <p className="text-center text-xs text-muted-foreground">{t("track.newReportHint")}</p>
      </div>
    </GrievanceShell>
  );
}
