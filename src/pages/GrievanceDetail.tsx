import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, Loader2, ShieldAlert, EyeOff, UserRound, Send, History, Users, CheckCircle2, Circle, Info,
} from "lucide-react";
import TopNavBar from "@/components/TopNavBar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  GRV_STATUSES, GRV_STATUS_LABELS, GrvDetail, GrvStatus, errMessage, fmtDay, fmtDateTime, grvRpc, isNoAccess,
  statusLabel, statusStyle,
} from "@/components/grievance/shared";

const REPLY_MAX = 5000;

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-sm break-words">{value || "-"}</div>
    </div>
  );
}

export default function GrievanceDetail() {
  const { id } = useParams<{ id: string }>();
  const [g, setG] = useState<GrvDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [noAccess, setNoAccess] = useState(false);

  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const [nextStatus, setNextStatus] = useState<GrvStatus | "">("");
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);

  const load = useCallback(async (showSpinner = true) => {
    if (!id) return;
    if (showSpinner) setLoading(true);
    try {
      const data = await grvRpc<GrvDetail>("grv_get", { p_id: id });
      setG(data);
      setNoAccess(false);
    } catch (err) {
      if (isNoAccess(err)) setNoAccess(true);
      else toast.error("โหลดเรื่องไม่สำเร็จ: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function sendReply() {
    if (!id || !reply.trim()) return;
    setSending(true);
    try {
      await grvRpc("grv_reply", { p_id: id, p_body: reply.trim() });
      setReply("");
      toast.success("ส่งข้อความถึงผู้ร้องแล้ว");
      await load(false);
    } catch (err) {
      toast.error("ส่งข้อความไม่สำเร็จ: " + errMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function saveStatus() {
    if (!id || !nextStatus) return;
    const note = statusNote.trim();
    if (nextStatus === "rejected" && !note) {
      toast.error("กรุณาระบุเหตุผลที่ปฏิเสธเรื่อง");
      return;
    }
    setSavingStatus(true);
    try {
      await grvRpc("grv_set_status", { p_id: id, p_status: nextStatus, p_note: note || null });
      toast.success(`เปลี่ยนสถานะเป็น "${GRV_STATUS_LABELS[nextStatus]}" แล้ว`);
      setStatusDialogOpen(false);
      setStatusNote("");
      setNextStatus("");
      await load(false);
    } catch (err) {
      toast.error("เปลี่ยนสถานะไม่สำเร็จ: " + errMessage(err));
    } finally {
      setSavingStatus(false);
    }
  }

  const backLink = (
    <Link to="/grievances" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary mb-4">
      <ArrowLeft className="h-4 w-4" />กลับไปรายการ
    </Link>
  );

  let content: React.ReactNode;
  if (loading) {
    content = (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  } else if (noAccess || !g) {
    content = (
      <Card className="glass-card border-white/5">
        <CardContent className="py-16 text-center space-y-2">
          <ShieldAlert className="h-8 w-8 mx-auto text-destructive" />
          <p className="font-semibold">{noAccess ? "คุณไม่มีสิทธิ์เข้าถึงเรื่องนี้" : "ไม่พบเรื่องร้องเรียน"}</p>
          <p className="text-sm text-muted-foreground">เฉพาะผู้รับที่ได้รับมอบหมายเท่านั้นที่เห็นเนื้อหาเรื่อง</p>
        </CardContent>
      </Card>
    );
  } else {
    content = (
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="font-mono text-sm text-muted-foreground">{g.ref_no}</span>
              <Badge variant="outline" className={cn("text-[10px] font-semibold", statusStyle(g.status))}>{statusLabel(g.status)}</Badge>
              {g.language && <Badge variant="outline" className="text-[10px] uppercase">{g.language === "en" ? "EN" : g.language === "th" ? "TH" : g.language}</Badge>}
              {g.is_anonymous && <Badge variant="outline" className="text-[10px] gap-1"><EyeOff className="h-3 w-3" />ไม่เปิดเผยตัวตน</Badge>}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight break-words">{g.subject || "-"}</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {g.company_name || "-"} · {g.channel_name || "-"} · ส่งเมื่อ {fmtDay(g.submitted_on)} · อัปเดต {fmtDay(g.updated_on)}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-white/5 bg-secondary/30 p-3 text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>วันที่ของกิจกรรมฝั่งผู้ร้อง (วันที่ส่ง วันที่ตอบกลับ) แสดงเป็นรายวันโดยไม่มีเวลา โดยตั้งใจ เพื่อลดโอกาสระบุตัวผู้ร้องจากเวลาที่ส่ง</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start">
          {/* Main column */}
          <div className="space-y-4 min-w-0">
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3"><CardTitle className="text-base font-semibold">รายละเอียด</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="text-sm whitespace-pre-wrap break-words leading-relaxed">{g.body || "-"}</div>
                <div className="border-t border-white/5 pt-3">
                  <div className="text-[11px] text-muted-foreground mb-1">ผู้ถูกร้องเรียน / ผู้เกี่ยวข้อง</div>
                  <div className="text-sm whitespace-pre-wrap break-words">{g.accused || "-"}</div>
                </div>
              </CardContent>
            </Card>

            {/* Thread */}
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3"><CardTitle className="text-base font-semibold">ข้อความโต้ตอบกับผู้ร้อง</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {g.messages.length === 0 ? (
                  <p className="text-sm text-muted-foreground">ยังไม่มีข้อความ</p>
                ) : (
                  <div className="space-y-2">
                    {g.messages.map((m, i) => {
                      const mine = m.side === "recipient";
                      return (
                        <div key={i} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                          <div className={cn(
                            "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
                            mine ? "bg-primary/15 border border-primary/20" : "bg-secondary/60 border border-white/5",
                          )}>
                            <div className="text-[11px] text-muted-foreground mb-1">
                              {mine ? (m.sender_name || "ผู้รับเรื่อง") : "ผู้ร้อง"} · {fmtDay(m.created_on)}
                            </div>
                            <div className="whitespace-pre-wrap break-words">{m.body}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-2 border-t border-white/5 pt-3">
                  <Label htmlFor="grv-reply" className="text-xs">ตอบกลับผู้ร้อง</Label>
                  <Textarea
                    id="grv-reply"
                    value={reply}
                    onChange={e => setReply(e.target.value.slice(0, REPLY_MAX))}
                    rows={4}
                    placeholder="พิมพ์ข้อความถึงผู้ร้อง (ผู้ร้องจะเห็นข้อความนี้ในหน้าติดตามเรื่อง)"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-muted-foreground">{reply.length.toLocaleString("th-TH")}/{REPLY_MAX.toLocaleString("th-TH")}</span>
                    <Button size="sm" className="gap-1.5" onClick={sendReply} disabled={sending || !reply.trim()}>
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      ส่งข้อความ
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Side column */}
          <div className="space-y-4">
            {/* Status */}
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3"><CardTitle className="text-base font-semibold">สถานะ</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm">ปัจจุบัน: <Badge variant="outline" className={cn("text-[10px] font-semibold ml-1", statusStyle(g.status))}>{statusLabel(g.status)}</Badge></div>
                <Select value={nextStatus} onValueChange={v => setNextStatus(v as GrvStatus)}>
                  <SelectTrigger><SelectValue placeholder="เลือกสถานะใหม่" /></SelectTrigger>
                  <SelectContent>
                    {GRV_STATUSES.filter(s => s !== g.status).map(s => (
                      <SelectItem key={s} value={s}>{GRV_STATUS_LABELS[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" className="w-full" disabled={!nextStatus} onClick={() => { setStatusNote(""); setStatusDialogOpen(true); }}>
                  เปลี่ยนสถานะ
                </Button>
              </CardContent>
            </Card>

            {/* Reporter */}
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold flex items-center gap-2"><UserRound className="h-4 w-4 text-primary" />ผู้ร้อง</CardTitle>
              </CardHeader>
              <CardContent>
                {g.is_anonymous || !g.reporter ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <EyeOff className="h-4 w-4" />ไม่เปิดเผยตัวตน
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-500">
                      ข้อมูลที่ผู้ร้องกรอกเอง — ยังไม่ได้ยืนยันตัวตน
                    </div>
                    <Field label="ชื่อ" value={g.reporter.name} />
                    <Field label="รหัสพนักงาน" value={g.reporter.employee_code} />
                    <Field label="แผนก" value={g.reporter.department} />
                    <Field label="เบอร์โทร" value={g.reporter.phone} />
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recipients */}
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold flex items-center gap-2"><Users className="h-4 w-4 text-primary" />ผู้รับเรื่อง</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {g.recipients.length === 0 ? (
                  <p className="text-sm text-muted-foreground">-</p>
                ) : g.recipients.map((r, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate">{r.name || "-"}</span>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">{r.reason === "backup" ? "สำรอง" : "หลัก"}</Badge>
                    </div>
                    {r.opened ? (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-500 shrink-0"><CheckCircle2 className="h-3.5 w-3.5" />เปิดอ่านแล้ว</span>
                    ) : (
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground shrink-0"><Circle className="h-3.5 w-3.5" />ยังไม่เปิด</span>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* History */}
            <Card className="glass-card border-white/5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold flex items-center gap-2"><History className="h-4 w-4 text-primary" />ประวัติ</CardTitle>
              </CardHeader>
              <CardContent>
                {g.history.length === 0 ? (
                  <p className="text-sm text-muted-foreground">ยังไม่มีประวัติ</p>
                ) : (
                  <ol className="space-y-2.5">
                    {g.history.map((h, i) => (
                      <li key={i} className="text-xs border-l-2 border-primary/30 pl-2.5">
                        <div className="text-foreground">
                          {h.action === "status_changed"
                            ? <>เปลี่ยนสถานะ {statusLabel(h.detail?.from)} → <span className="font-semibold">{statusLabel(h.detail?.to)}</span></>
                            : h.action === "recipient_reply" ? "ตอบกลับผู้ร้อง" : h.action}
                        </div>
                        <div className="text-muted-foreground">{h.actor_name || "-"} · {fmtDateTime(h.created_at)}</div>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopNavBar />
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6">
        {backLink}
        {content}
      </div>
      <Footer />

      <Dialog open={statusDialogOpen} onOpenChange={o => { if (!savingStatus) setStatusDialogOpen(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              เปลี่ยนสถานะเป็น "{nextStatus ? GRV_STATUS_LABELS[nextStatus] : ""}"
            </DialogTitle>
            <DialogDescription>
              {nextStatus === "rejected"
                ? "ต้องระบุเหตุผลที่ปฏิเสธ เหตุผลนี้จะถูกส่งถึงผู้ร้องเป็นข้อความในเรื่อง"
                : "หมายเหตุ (ไม่บังคับ) จะถูกส่งถึงผู้ร้องเป็นข้อความในเรื่อง"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="grv-status-note" className="text-xs">
              {nextStatus === "rejected" ? "เหตุผลที่ปฏิเสธ *" : "หมายเหตุถึงผู้ร้อง"}
            </Label>
            <Textarea
              id="grv-status-note"
              rows={4}
              value={statusNote}
              onChange={e => setStatusNote(e.target.value.slice(0, REPLY_MAX))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusDialogOpen(false)} disabled={savingStatus}>ยกเลิก</Button>
            <Button
              onClick={saveStatus}
              disabled={savingStatus || (nextStatus === "rejected" && !statusNote.trim())}
              variant={nextStatus === "rejected" ? "destructive" : "default"}
            >
              {savingStatus && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              ยืนยัน
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
