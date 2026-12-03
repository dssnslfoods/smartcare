import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Inbox, Loader2, MessageSquareReply, EyeOff, Link2, Unlink, RefreshCw, CheckCircle2, BellRing } from "lucide-react";
import TopNavBar from "@/components/TopNavBar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  GRV_STATUSES, GRV_STATUS_LABELS, GrvInboxRow, errMessage, fmtDay, fmtDateTime, grvRpc, statusLabel, statusStyle,
} from "@/components/grievance/shared";

const LINE_OA_ID = (import.meta.env.VITE_LINE_OA_ID as string | undefined)?.trim() || "";

function LineNotifyCard() {
  const [status, setStatus] = useState<{ linked: boolean; linked_at: string | null } | null>(null);
  const [code, setCode] = useState<{ code: string; expires_in_minutes: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await grvRpc<{ linked: boolean; linked_at: string | null }>("grv_line_status"));
    } catch (err) {
      toast.error("โหลดสถานะ LINE ไม่สำเร็จ: " + errMessage(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createCode() {
    setBusy(true);
    try {
      setCode(await grvRpc<{ code: string; expires_in_minutes: number }>("grv_line_create_code"));
    } catch (err) {
      toast.error("สร้างรหัสไม่สำเร็จ: " + errMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function unlink() {
    setBusy(true);
    try {
      await grvRpc("grv_line_unlink");
      toast.success("ยกเลิกการเชื่อมต่อ LINE แล้ว");
      setCode(null);
      await load();
    } catch (err) {
      toast.error("ยกเลิกไม่สำเร็จ: " + errMessage(err));
    } finally {
      setBusy(false);
      setConfirmUnlink(false);
    }
  }

  return (
    <Card className="glass-card border-white/5">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <BellRing className="h-4 w-4 text-primary" />
          แจ้งเตือนทาง LINE
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status === null ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : status.linked ? (
          <div className="flex items-center gap-2 text-emerald-500">
            <CheckCircle2 className="h-4 w-4" />
            <span>เชื่อมต่อแล้ว{status.linked_at ? ` เมื่อ ${fmtDateTime(status.linked_at)}` : ""}</span>
          </div>
        ) : (
          <p className="text-muted-foreground">ยังไม่ได้เชื่อมต่อ — เชื่อมต่อเพื่อรับแจ้งเตือนเมื่อมีเรื่องใหม่หรือผู้ร้องตอบกลับ (ข้อความแจ้งเตือนไม่มีเนื้อหาเรื่อง)</p>
        )}

        {code && (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-2">
            <p>
              เพิ่มเพื่อน LINE OA ของบริษัท แล้วพิมพ์รหัส{" "}
              <span className="font-mono text-lg font-bold tracking-widest text-primary">{code.code}</span>{" "}
              ในแชตภายใน {code.expires_in_minutes ?? 15} นาที
            </p>
            {LINE_OA_ID && (
              <a
                href={`https://line.me/R/ti/p/${encodeURIComponent(LINE_OA_ID)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-primary underline underline-offset-2"
              >
                <Link2 className="h-3.5 w-3.5" />
                เพิ่มเพื่อน LINE OA ({LINE_OA_ID})
              </a>
            )}
            <p className="text-xs text-muted-foreground">เชื่อมต่อแล้วกด "ตรวจสอบสถานะ" เพื่ออัปเดต</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={status?.linked ? "outline" : "default"} className="gap-1.5" onClick={createCode} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            {status?.linked ? "เชื่อมต่อบัญชี LINE ใหม่" : "สร้างรหัสเชื่อมต่อ"}
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={load} disabled={busy}>
            <RefreshCw className="h-4 w-4" />
            ตรวจสอบสถานะ
          </Button>
          {status?.linked && (
            <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setConfirmUnlink(true)} disabled={busy}>
              <Unlink className="h-4 w-4" />
              ยกเลิกการเชื่อมต่อ
            </Button>
          )}
        </div>
      </CardContent>

      <AlertDialog open={confirmUnlink} onOpenChange={setConfirmUnlink}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ยกเลิกการเชื่อมต่อ LINE?</AlertDialogTitle>
            <AlertDialogDescription>คุณจะไม่ได้รับแจ้งเตือนเรื่องร้องเรียนทาง LINE จนกว่าจะเชื่อมต่อใหม่</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={unlink}>ยืนยัน</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default function GrievanceInbox() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<GrvInboxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [companyFilter, setCompanyFilter] = useState("ALL");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await grvRpc<GrvInboxRow[]>("grv_inbox");
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error("โหลดรายการไม่สำเร็จ: " + errMessage(err));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const companies = useMemo(
    () => Array.from(new Set(rows.map(r => r.company_name).filter((c): c is string => !!c))).sort(),
    [rows],
  );

  const filtered = useMemo(() => rows.filter(r =>
    (statusFilter === "ALL" || r.status === statusFilter) &&
    (companyFilter === "ALL" || r.company_name === companyFilter),
  ), [rows, statusFilter, companyFilter]);

  const unopenedCount = rows.filter(r => !r.opened).length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopNavBar />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">ร้องเรียนภายใน</h1>
            <p className="text-sm text-muted-foreground mt-1">
              ทั้งหมด <span className="text-primary font-semibold">{rows.length}</span> เรื่อง
              {unopenedCount > 0 && <> · ยังไม่เปิดอ่าน <span className="text-amber-500 font-semibold">{unopenedCount}</span> เรื่อง</>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={load} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              รีเฟรช
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4 items-start">
          <div className="space-y-4 min-w-0">
            {/* Filters */}
            <div className="glass rounded-2xl p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger><SelectValue placeholder="สถานะ" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">ทุกสถานะ</SelectItem>
                    {GRV_STATUSES.map(s => <SelectItem key={s} value={s}>{GRV_STATUS_LABELS[s]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={companyFilter} onValueChange={setCompanyFilter}>
                  <SelectTrigger><SelectValue placeholder="บริษัท" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">ทุกบริษัท</SelectItem>
                    {companies.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Table */}
            <div className="glass rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <Table className="min-w-[480px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[130px]">เลขที่</TableHead>
                      <TableHead>เรื่อง</TableHead>
                      <TableHead className="hidden md:table-cell">บริษัท / ช่องทาง</TableHead>
                      <TableHead className="w-[120px]">สถานะ</TableHead>
                      <TableHead className="w-[110px] hidden sm:table-cell">วันที่ส่ง</TableHead>
                      <TableHead className="w-[110px] hidden lg:table-cell">อัปเดตล่าสุด</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-12">
                          <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                          <Inbox className="h-6 w-6 mx-auto mb-2 opacity-60" />
                          ไม่มีเรื่องร้องเรียน
                        </TableCell>
                      </TableRow>
                    ) : filtered.map(r => (
                      <TableRow
                        key={r.id}
                        className={cn("cursor-pointer", !r.opened && "bg-primary/5 font-semibold")}
                        onClick={() => navigate(`/grievances/${r.id}`)}
                      >
                        <TableCell className="font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            {!r.opened && <span className="h-2 w-2 rounded-full bg-primary shrink-0" title="ยังไม่เปิดอ่าน" />}
                            <Link to={`/grievances/${r.id}`} onClick={e => e.stopPropagation()} className="hover:text-primary">
                              {r.ref_no}
                            </Link>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="line-clamp-1 break-all">{r.subject || "-"}</span>
                            {r.last_side === "reporter" && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1 bg-amber-500/10 text-amber-500 border-amber-500/20">
                                <MessageSquareReply className="h-3 w-3" />ผู้ร้องตอบกลับ
                              </Badge>
                            )}
                            {r.is_anonymous && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1">
                                <EyeOff className="h-3 w-3" />ไม่เปิดเผยตัวตน
                              </Badge>
                            )}
                            {r.language && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 uppercase">{r.language}</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-muted-foreground font-normal">
                          <div>{r.company_name || "-"}</div>
                          <div>{r.channel_name || "-"}</div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={cn("text-[10px] font-semibold", statusStyle(r.status))}>
                            {statusLabel(r.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-xs font-normal">{fmtDay(r.submitted_on)}</TableCell>
                        <TableCell className="hidden lg:table-cell text-xs font-normal">{fmtDay(r.updated_on)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              วันที่ของผู้ร้องแสดงเป็นรายวัน (ไม่มีเวลา) โดยตั้งใจ เพื่อลดโอกาสระบุตัวผู้ร้องจากเวลาที่ส่ง
            </p>
          </div>

          <LineNotifyCard />
        </div>
      </div>

      <Footer />
    </div>
  );
}
