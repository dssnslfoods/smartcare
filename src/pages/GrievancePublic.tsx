import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Globe,
  ImageDown,
  Loader2,
  QrCode,
  ShieldCheck,
  UserCheck,
  UserX,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useGrievanceLang, type GKey, type GLang } from "@/lib/grievanceI18n";
import {
  GRV_LIMITS,
  grvErrorMessage,
  grvFailed,
  grvIntake,
  grvSubmit,
  grvValidateForm,
  type GrvChannel,
  type GrvErrorCode,
  type GrvFormField,
  type GrvFormValues,
} from "@/lib/grievancePublicApi";
import { buildCodeImage, isInAppBrowser, saveImage } from "@/lib/grievanceCodeImage";

/* ------------------------------------------------------------------ */
/* โครงหน้าร่วมของหน้าสาธารณะ (ไม่มี TopNavBar / ไม่ต้องล็อกอิน)          */
/* ------------------------------------------------------------------ */

export function GrievanceShell({
  lang,
  onToggleLang,
  showToggle = true,
  companyName,
  title,
  children,
}: {
  lang: GLang;
  onToggleLang: () => void;
  showToggle?: boolean;
  companyName?: string | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 glass-navbar border-b border-border">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            {companyName ? <p className="truncate text-xs text-muted-foreground">{companyName}</p> : null}
            <h1 className="truncate text-base font-semibold">{title}</h1>
          </div>
          {showToggle ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onToggleLang}
              aria-label={lang === "th" ? "เปลี่ยนภาษา" : "Change language"}
              className="shrink-0"
            >
              <Globe />
              {lang === "th" ? "English" : "ไทย"}
            </Button>
          ) : null}
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 pb-16 pt-5">{children}</main>
    </div>
  );
}

export function GrvCard({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("relative rounded-2xl border border-border bg-card p-5 shadow-sm", className)}>{children}</section>;
}

/* ------------------------------------------------------------------ */
/* Cloudflare Turnstile (ใช้เฉพาะเมื่อกำหนด VITE_TURNSTILE_SITE_KEY)    */
/* ------------------------------------------------------------------ */

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || "";
const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

let turnstileLoader: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  if (!turnstileLoader) {
    turnstileLoader = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = TURNSTILE_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error("turnstile")));
      s.onerror = () => {
        turnstileLoader = null;
        reject(new Error("turnstile"));
      };
      document.head.appendChild(s);
    });
  }
  return turnstileLoader;
}

function TurnstileWidget({ lang, onToken }: { lang: GLang; onToken: (token: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;

  useEffect(() => {
    let widgetId: string | null = null;
    let api: TurnstileApi | null = null;
    let cancelled = false;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !ref.current) return;
        api = ts;
        widgetId = ts.render(ref.current, {
          sitekey: TURNSTILE_SITE_KEY,
          language: lang,
          theme: "dark",
          callback: (tok: string) => cb.current(tok),
          "expired-callback": () => cb.current(null),
          "error-callback": () => cb.current(null),
        });
      })
      .catch(() => cb.current(null));
    return () => {
      cancelled = true;
      if (api && widgetId) api.remove(widgetId);
    };
  }, [lang]);

  return <div ref={ref} className="min-h-[65px]" />;
}

/* ------------------------------------------------------------------ */
/* หน้าหลัก /g/:token                                                   */
/* ------------------------------------------------------------------ */

type Step = "consent" | "declined" | "mode" | "form" | "success";
type IntakeState =
  | { kind: "loading" }
  | { kind: "ok"; company: string; channels: GrvChannel[] }
  | { kind: "error"; error: GrvErrorCode };

const EMPTY_FORM: GrvFormValues = {
  channel_id: "",
  subject: "",
  body: "",
  accused: "",
  name: "",
  employee_code: "",
  department: "",
  phone: "",
};

const ACKS = ["ack1", "ack2", "ack3", "ack4"] as const;

export default function GrievancePublic() {
  const { token = "" } = useParams<{ token: string }>();
  const { lang, chosen, setLang, toggle, t } = useGrievanceLang();

  const [intake, setIntake] = useState<IntakeState>({ kind: "loading" });
  const [step, setStep] = useState<Step>("consent");
  const [acks, setAcks] = useState<Record<(typeof ACKS)[number], boolean>>({
    ack1: false,
    ack2: false,
    ack3: false,
    ack4: false,
  });
  const [anonymous, setAnonymous] = useState<boolean>(true);
  const [form, setForm] = useState<GrvFormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<GrvFormField, GKey>>>({});
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<GrvErrorCode | null>(null);
  const [result, setResult] = useState<{ ref_no: string; tracking_code: string; anonymous: boolean } | null>(null);

  const loadIntake = useCallback(async () => {
    setIntake({ kind: "loading" });
    const res = await grvIntake(token);
    if (!grvFailed(res)) setIntake({ kind: "ok", company: res.company_name, channels: res.channels ?? [] });
    else setIntake({ kind: "error", error: res.error });
  }, [token]);

  useEffect(() => {
    void loadIntake();
  }, [loadIntake]);

  // เลื่อนขึ้นบนสุดเมื่อเปลี่ยนขั้นตอน
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const company = intake.kind === "ok" ? intake.company : null;
  const channels = intake.kind === "ok" ? intake.channels : [];

  const setField = (k: keyof GrvFormValues, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (fieldErrors[k as GrvFormField]) setFieldErrors((e) => ({ ...e, [k]: undefined }));
  };

  const resetAll = () => {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setAcks({ ack1: false, ack2: false, ack3: false, ack4: false });
    setAnonymous(true);
    setCaptcha(null);
    setCaptchaKey((k) => k + 1);
    setSubmitError(null);
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    const errs = grvValidateForm(form, anonymous);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (TURNSTILE_SITE_KEY && !captcha) {
      setSubmitError("captcha_failed");
      return;
    }
    setSubmitting(true);
    const res = await grvSubmit({
      token,
      channel_id: form.channel_id,
      language: lang,
      is_anonymous: anonymous,
      subject: form.subject.trim(),
      body: form.body.trim(),
      accused: form.accused.trim() || undefined,
      name: anonymous ? undefined : form.name.trim(),
      employee_code: anonymous ? undefined : form.employee_code.trim() || undefined,
      department: anonymous ? undefined : form.department.trim() || undefined,
      phone: anonymous ? undefined : form.phone.trim() || undefined,
      turnstile_token: captcha ?? undefined,
    });
    setSubmitting(false);
    if (!grvFailed(res)) {
      setResult({ ref_no: res.ref_no, tracking_code: res.tracking_code, anonymous });
      resetAll();
      setStep("success");
      return;
    }
    // โทเคน Turnstile ใช้ได้ครั้งเดียว ต้องสร้างใหม่ทุกครั้งที่ส่งไม่สำเร็จ
    setCaptcha(null);
    setCaptchaKey((k) => k + 1);
    if (res.error === "name_required") setFieldErrors((f) => ({ ...f, name: "form.err.name" }));
    if (res.error === "invalid_channel") setField("channel_id", "");
    setSubmitError(res.error);
  }

  /* ---------- ① เลือกภาษา ---------- */
  if (!chosen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
        <div className="w-full max-w-sm space-y-6 text-center">
          <Globe className="mx-auto h-10 w-10 text-primary" />
          <h1 className="text-lg font-semibold leading-relaxed">{t("lang.select")}</h1>
          <div className="grid gap-3">
            <Button type="button" className="h-16 text-xl" onClick={() => setLang("th")}>
              ไทย
            </Button>
            <Button type="button" variant="secondary" className="h-16 text-xl" onClick={() => setLang("en")}>
              English
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const shell = (children: ReactNode) => (
    <GrievanceShell lang={lang} onToggleLang={toggle} companyName={company} title={t("app.title")}>
      {children}
    </GrievanceShell>
  );

  /* ---------- ⑤ สำเร็จ (แสดงได้แม้ intake จะเปลี่ยน) ---------- */
  if (step === "success" && result) {
    return shell(<SuccessView t={t} result={result} onNew={() => { setResult(null); setStep("consent"); }} />);
  }

  /* ---------- โหลด / QR ไม่ถูกต้อง ---------- */
  if (intake.kind === "loading") {
    return shell(
      <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t("common.loading")}
      </div>,
    );
  }
  if (intake.kind === "error") {
    const invalid = intake.error === "invalid_qr";
    return shell(
      <GrvCard className="mt-6 space-y-4 text-center">
        <QrCode className="mx-auto h-12 w-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">{invalid ? t("invalidQr.title") : t("error.unknown")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {invalid ? t("invalidQr.body") : grvErrorMessage(lang, intake.error)}
        </p>
        {!invalid ? (
          <Button type="button" variant="outline" onClick={() => void loadIntake()}>
            {t("common.retry")}
          </Button>
        ) : null}
      </GrvCard>,
    );
  }

  /* ---------- ② ความยินยอม ---------- */
  if (step === "consent" || step === "declined") {
    if (step === "declined") {
      return shell(
        <GrvCard className="mt-6 space-y-4 text-center">
          <ShieldCheck className="mx-auto h-12 w-12 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{t("consent.declinedTitle")}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{t("consent.declinedBody")}</p>
          <Button type="button" variant="outline" onClick={() => setStep("consent")}>
            {t("consent.reviewAgain")}
          </Button>
        </GrvCard>,
      );
    }
    const allChecked = ACKS.every((k) => acks[k]);
    const companyLabel = company || t("consent.companyFallback");
    return shell(
      <GrvCard className="space-y-5">
        <h2 className="text-lg font-bold leading-snug">{t("consent.title")}</h2>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-primary">{t("consent.aboutHeading")}</h3>
          <p className="text-sm leading-relaxed text-foreground/90">{t("consent.about", { company: companyLabel })}</p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-primary">{t("consent.protectHeading")}</h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground/90">
            <li>{t("consent.protect1")}</li>
            <li>{t("consent.protect2")}</li>
            <li>{t("consent.protect3")}</li>
            <li>{t("consent.protect4")}</li>
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-primary">{t("consent.ackHeading")}</h3>
          {ACKS.map((k) => {
            const id = `grv-${k}`;
            return (
              <label
                key={k}
                htmlFor={id}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors",
                  acks[k] ? "border-primary/60 bg-primary/10" : "border-border bg-muted/30",
                )}
              >
                <Checkbox
                  id={id}
                  checked={acks[k]}
                  onCheckedChange={(v) => setAcks((a) => ({ ...a, [k]: v === true }))}
                  className="mt-0.5 h-5 w-5"
                />
                <span className="text-sm leading-relaxed">
                  <span className="font-semibold">{t(`consent.${k}.title` as GKey)}</span>
                  {" — "}
                  <span className="text-foreground/90">{t(`consent.${k}.body` as GKey)}</span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <Button type="button" variant="outline" className="h-12" onClick={() => setStep("declined")}>
            {t("consent.decline")}
          </Button>
          <Button type="button" className="h-12 whitespace-normal leading-tight" disabled={!allChecked} onClick={() => setStep("mode")}>
            {t("consent.accept")}
          </Button>
        </div>
      </GrvCard>,
    );
  }

  /* ---------- ③ เลือกแบบไม่เปิดเผย / เปิดเผยตัวตน ---------- */
  if (step === "mode") {
    const pick = (anon: boolean) => {
      setAnonymous(anon);
      setStep("form");
    };
    return shell(
      <div className="space-y-4">
        <BackButton label={t("common.back")} onClick={() => setStep("consent")} />
        <h2 className="text-lg font-semibold">{t("mode.title")}</h2>
        <ModeOption
          icon={<UserX className="h-7 w-7" />}
          title={t("mode.anonymous")}
          desc={t("mode.anonymousDesc")}
          onClick={() => pick(true)}
        />
        <ModeOption
          icon={<UserCheck className="h-7 w-7" />}
          title={t("mode.identified")}
          desc={t("mode.identifiedDesc")}
          onClick={() => pick(false)}
        />
      </div>,
    );
  }

  /* ---------- ④ แบบฟอร์ม ---------- */
  const noChannels = channels.length === 0;
  const fe = (k: GrvFormField) => (fieldErrors[k] ? <p className="text-xs text-destructive">{t(fieldErrors[k] as GKey)}</p> : null);

  return shell(
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <BackButton label={t("common.back")} onClick={() => setStep("mode")} />

      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-2 text-sm">
          {anonymous ? <UserX className="h-4 w-4 text-primary" /> : <UserCheck className="h-4 w-4 text-primary" />}
          <span className="font-medium">{anonymous ? t("form.modeAnonymous") : t("form.modeIdentified")}</span>
        </div>
        <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setStep("mode")}>
          {t("form.changeMode")}
        </Button>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
        <Wifi className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>{t("form.privacyTip")}</span>
      </div>

      <GrvCard className="space-y-4">
        <h2 className="text-base font-semibold">{t("form.title")}</h2>

        <div className="space-y-1.5">
          <Label htmlFor="grv-channel">{t("form.channel")}</Label>
          {noChannels ? (
            <p id="grv-channel" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              {t("form.noChannels")}
            </p>
          ) : (
            <Select value={form.channel_id} onValueChange={(v) => setField("channel_id", v)}>
              <SelectTrigger id="grv-channel" aria-invalid={!!fieldErrors.channel_id}>
                <SelectValue placeholder={t("form.channelPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {channels.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {lang === "en" ? c.name_en || c.name_th : c.name_th || c.name_en}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {fe("channel_id")}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="grv-subject">{t("form.subject")}</Label>
          <Input
            id="grv-subject"
            value={form.subject}
            maxLength={GRV_LIMITS.subjectMax}
            placeholder={t("form.subjectPlaceholder")}
            onChange={(e) => setField("subject", e.target.value)}
            autoComplete="off"
            aria-invalid={!!fieldErrors.subject}
          />
          {fe("subject")}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="grv-body">{t("form.body")}</Label>
            <span
              className={cn(
                "text-xs tabular-nums",
                form.body.length > GRV_LIMITS.bodyMax ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {form.body.length.toLocaleString(lang === "th" ? "th-TH" : "en-US")} /{" "}
              {GRV_LIMITS.bodyMax.toLocaleString(lang === "th" ? "th-TH" : "en-US")}
            </span>
          </div>
          <Textarea
            id="grv-body"
            value={form.body}
            rows={8}
            maxLength={GRV_LIMITS.bodyMax}
            placeholder={t("form.bodyPlaceholder")}
            onChange={(e) => setField("body", e.target.value)}
            aria-invalid={!!fieldErrors.body}
          />
          {fe("body")}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="grv-accused">
            {t("form.accused")}
          </Label>
          <Input
            id="grv-accused"
            value={form.accused}
            maxLength={GRV_LIMITS.accusedMax}
            placeholder={t("form.accusedPlaceholder")}
            onChange={(e) => setField("accused", e.target.value)}
            autoComplete="off"
            aria-invalid={!!fieldErrors.accused}
          />
          {fe("accused")}
        </div>
      </GrvCard>

      {!anonymous ? (
        <GrvCard className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{t("form.identityHeading")}</h2>
            <p className="text-xs text-muted-foreground">{t("form.identityNote")}</p>
          </div>
          <IdField
            id="grv-name"
            label={t("form.name")}
            tag={t("form.required")}
            value={form.name}
            maxLength={GRV_LIMITS.nameMax}
            autoComplete="name"
            onChange={(v) => setField("name", v)}
            error={fieldErrors.name ? t(fieldErrors.name) : null}
          />
          <IdField
            id="grv-empcode"
            label={t("form.employeeCode")}
            tag={t("form.optional")}
            value={form.employee_code}
            maxLength={GRV_LIMITS.employeeCodeMax}
            onChange={(v) => setField("employee_code", v)}
          />
          <IdField
            id="grv-dept"
            label={t("form.department")}
            tag={t("form.optional")}
            value={form.department}
            maxLength={GRV_LIMITS.departmentMax}
            onChange={(v) => setField("department", v)}
          />
          <IdField
            id="grv-phone"
            label={t("form.phone")}
            tag={t("form.optional")}
            value={form.phone}
            maxLength={GRV_LIMITS.phoneMax}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            onChange={(v) => setField("phone", v)}
          />
        </GrvCard>
      ) : null}

      {TURNSTILE_SITE_KEY ? <TurnstileWidget key={`${captchaKey}-${lang}`} lang={lang} onToken={setCaptcha} /> : null}

      {submitError ? (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{grvErrorMessage(lang, submitError)}</span>
        </div>
      ) : null}

      <Button type="submit" className="h-12 w-full text-base" disabled={submitting || noChannels}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" />
            {t("form.submitting")}
          </>
        ) : (
          t("form.submit")
        )}
      </Button>
    </form>,
  );
}

/* ------------------------------------------------------------------ */
/* คอมโพเนนต์ย่อย                                                       */
/* ------------------------------------------------------------------ */

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={onClick}>
      <ArrowLeft />
      {label}
    </Button>
  );
}

function ModeOption({ icon, title, desc, onClick }: { icon: ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-4 rounded-2xl border border-border bg-card p-5 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="mt-0.5 text-primary">{icon}</span>
      <span className="space-y-1">
        <span className="block text-base font-semibold">{title}</span>
        <span className="block text-sm leading-relaxed text-muted-foreground">{desc}</span>
      </span>
    </button>
  );
}

function IdField({
  id,
  label,
  tag,
  value,
  onChange,
  error,
  ...rest
}: {
  id: string;
  label: string;
  tag: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id">) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="flex items-baseline gap-2">
        {label}
        <span className="text-xs font-normal text-muted-foreground">({tag})</span>
      </Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} {...rest} />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function SuccessView({
  t,
  result,
  onNew,
}: {
  t: (k: GKey) => string;
  result: { ref_no: string; tracking_code: string; anonymous: boolean };
  onNew: () => void;
}) {
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.copyFailed"));
    }
  };

  // สร้างรูปการ์ดรหัสทันทีและแสดงบนหน้า เพื่อให้เห็น QR และบันทึกได้ด้วยการกดค้าง
  // แม้เปิดจากเบราว์เซอร์ในแอป (เช่น LINE) ที่ดาวน์โหลดไฟล์ไม่ได้
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let url = "";
    let cancelled = false;
    buildCodeImage(result.ref_no, result.tracking_code, `${window.location.origin}/g/track`, {
      title: t("image.title"),
      refLabel: t("success.refNo"),
      codeLabel: t("success.trackingCode"),
      trackAt: t("image.trackAt"),
      secret: t("image.secret"),
    })
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => { if (!cancelled) setImageFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [result.ref_no, result.tracking_code, t]);

  const saveAsImage = async () => {
    if (!image) return;
    if (isInAppBrowser()) {
      imageRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.info(t("success.inAppHint"), { duration: 8000 });
      return;
    }
    try {
      const outcome = await saveImage(image.blob, `${result.ref_no}.png`);
      if (outcome === "saved") toast.success(t("success.saveImageDone"));
    } catch {
      toast.error(t("success.saveImageFailed"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2 pt-2 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-[hsl(var(--kpi-green))]" />
        <h2 className="text-xl font-bold">{t("success.title")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("success.body")}</p>
      </div>

      <GrvCard className="space-y-4">
        <CodeRow label={t("success.refNo")} value={result.ref_no} copyLabel={t("common.copy")} onCopy={copy} />
        <CodeRow label={t("success.trackingCode")} value={result.tracking_code} copyLabel={t("common.copy")} onCopy={copy} />
        <div className="space-y-2">
          {image ? (
            <figure className="space-y-1.5">
              <img
                ref={imageRef}
                src={image.url}
                alt={`${t("success.refNo")} ${result.ref_no} · ${t("success.trackingCode")}`}
                className="mx-auto w-full max-w-[320px] rounded-lg border border-border bg-white"
              />
              <figcaption className="text-center text-xs text-muted-foreground">{t("success.imageHold")}</figcaption>
            </figure>
          ) : !imageFailed ? (
            <div className="flex h-24 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t("success.saveImageSaving")}
            </div>
          ) : null}
          {!imageFailed && (
            <Button type="button" variant="secondary" className="h-12 w-full gap-2" onClick={saveAsImage} disabled={!image}>
              <ImageDown />
              {t("success.saveImage")}
            </Button>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">{t("success.saveImageHint")}</p>
        </div>
      </GrvCard>

      <div role="alert" className="space-y-1.5 rounded-xl border-2 border-[hsl(var(--kpi-yellow))] bg-[hsl(var(--kpi-yellow)/0.12)] px-4 py-3">
        <p className="flex items-center gap-2 font-semibold text-[hsl(var(--kpi-yellow))]">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          {t("success.warningTitle")}
        </p>
        <p className="text-sm leading-relaxed">{t("success.warning")}</p>
        {result.anonymous ? <p className="text-sm font-medium leading-relaxed">{t("success.warningAnon")}</p> : null}
      </div>

      <div className="grid gap-3">
        <Button asChild className="h-12">
          {/* ส่งเลขที่เรื่องผ่าน router state แทน query string เพื่อไม่ให้ค้างใน URL/ประวัติ */}
          <Link to="/g/track" state={{ ref: result.ref_no }}>
            {t("success.track")}
          </Link>
        </Button>
        <Button type="button" variant="outline" className="h-12" onClick={onNew}>
          {t("success.newReport")}
        </Button>
      </div>
    </div>
  );
}

function CodeRow({
  label,
  value,
  copyLabel,
  onCopy,
}: {
  label: string;
  value: string;
  copyLabel: string;
  onCopy: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 select-all break-all rounded-lg bg-muted/50 px-3 py-2 font-mono text-2xl font-bold tracking-wider">
          {value}
        </p>
        <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0" onClick={() => onCopy(value)} aria-label={`${copyLabel} ${label}`}>
          <Copy />
        </Button>
      </div>
    </div>
  );
}
