import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2, ShieldAlert, Plus, Pencil, Users, AlertTriangle, QrCode, History, Copy, Printer, RefreshCw, Ban, Info, Layers,
} from "lucide-react";
import TopNavBar from "@/components/TopNavBar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import QrImage from "@/components/grievance/QrImage";
import { useGrievanceFlag } from "@/components/grievance/access";
import PosterPrint from "@/components/grievance/PosterPrint";
import RecipientPicker, { LineIcon, PickerSelected, PickerUser } from "@/components/grievance/RecipientPicker";
import {
  GrvAuditRow, GrvChannel, GrvOverview, errMessage, fmtDateTime, grvRpc, grvSetRecipients, intakeUrl,
} from "@/components/grievance/shared";

const GROUP_SCOPE = "__group__"; // channel.company_ids = null → ทุกบริษัทในเครือ
const ALL = "ALL";

// ─── Channels tab ────────────────────────────────────────────────────────────

interface ChannelForm {
  id: string | null;
  allCompanies: boolean; // true → ทุกบริษัทในเครือ (company_ids = null)
  companyIds: string[]; // บริษัทที่เลือก เมื่อ allCompanies = false
  name_th: string;
  name_en: string;
  sort_order: string;
  is_active: boolean;
}

function ChannelsTab({ overview, reload }: { overview: GrvOverview; reload: () => Promise<void> }) {
  const [companyFilter, setCompanyFilter] = useState(ALL);
  const [form, setForm] = useState<ChannelForm | null>(null);
  const [savingChannel, setSavingChannel] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [recChannel, setRecChannel] = useState<GrvChannel | null>(null);
  const [primary, setPrimary] = useState<PickerSelected[]>([]);
  const [backup, setBackup] = useState<PickerSelected[]>([]);
  const [savingRec, setSavingRec] = useState(false);

  const companyName = useMemo(() => {
    const m = new Map<string, string>();
    overview.companies.forEach(c => m.set(c.id, c.name));
    return m;
  }, [overview.companies]);

  const scopeLabel = (ids: string[] | null) =>
    ids === null ? "ทุกบริษัทในเครือ" : ids.map(id => companyName.get(id) ?? "-").join(", ");

  const channels = useMemo(() => overview.channels.filter(ch => {
    if (companyFilter === ALL) return true;
    if (companyFilter === GROUP_SCOPE) return ch.company_ids === null;
    return ch.company_ids === null || ch.company_ids.includes(companyFilter);
  }), [overview.channels, companyFilter]);

  const pickerUsers: PickerUser[] = useMemo(() => overview.users.map(u => ({
    user_id: u.user_id,
    full_name: u.full_name,
    department: u.department,
    company_name: u.company_id ? companyName.get(u.company_id) ?? null : null,
  })), [overview.users, companyName]);

  function openNewChannel() {
    setForm({
      id: null,
      allCompanies: companyFilter === ALL || companyFilter === GROUP_SCOPE,
      companyIds: companyFilter !== ALL && companyFilter !== GROUP_SCOPE ? [companyFilter] : [],
      name_th: "",
      name_en: "",
      sort_order: String((overview.channels.reduce((m, c) => Math.max(m, c.sort_order ?? 0), 0) || 0) + 10),
      is_active: true,
    });
  }

  function openEditChannel(ch: GrvChannel) {
    setForm({
      id: ch.id,
      allCompanies: ch.company_ids === null,
      companyIds: ch.company_ids ?? [],
      name_th: ch.name_th,
      name_en: ch.name_en,
      sort_order: String(ch.sort_order ?? 0),
      is_active: ch.is_active,
    });
  }

  async function saveChannel(f: ChannelForm) {
    return grvRpc<string>("grv_admin_save_channel", {
      p_id: f.id,
      p_company_ids: f.allCompanies ? null : f.companyIds,
      p_name_th: f.name_th.trim(),
      p_name_en: f.name_en.trim(),
      p_sort_order: Number.parseInt(f.sort_order, 10) || 0,
      p_is_active: f.is_active,
    });
  }

  async function submitChannel() {
    if (!form) return;
    if (!form.name_th.trim() || !form.name_en.trim()) {
      toast.error("กรุณากรอกชื่อช่องทางทั้งภาษาไทยและภาษาอังกฤษ");
      return;
    }
    if (!form.allCompanies && form.companyIds.length === 0) {
      toast.error("กรุณาเลือกบริษัทอย่างน้อย 1 บริษัท");
      return;
    }
    setSavingChannel(true);
    try {
      await saveChannel(form);
      toast.success(form.id ? "บันทึกช่องทางแล้ว" : "สร้างช่องทางแล้ว");
      setForm(null);
      await reload();
    } catch (err) {
      toast.error("บันทึกไม่สำเร็จ: " + errMessage(err));
    } finally {
      setSavingChannel(false);
    }
  }

  async function toggleActive(ch: GrvChannel, val: boolean) {
    setTogglingId(ch.id);
    try {
      await saveChannel({
        id: ch.id, allCompanies: ch.company_ids === null, companyIds: ch.company_ids ?? [],
        name_th: ch.name_th, name_en: ch.name_en,
        sort_order: String(ch.sort_order ?? 0), is_active: val,
      });
      toast.success(val ? "เปิดใช้งานช่องทางแล้ว" : "ปิดใช้งานช่องทางแล้ว");
      await reload();
    } catch (err) {
      toast.error("บันทึกไม่สำเร็จ: " + errMessage(err));
    } finally {
      setTogglingId(null);
    }
  }

  function openRecipients(ch: GrvChannel) {
    const toSel = (r: GrvChannel["recipients"][number]): PickerSelected => ({
      user_id: r.user_id, full_name: r.full_name, is_active: r.is_active, line_linked: r.line_linked,
    });
    setPrimary(ch.recipients.filter(r => !r.is_backup).map(toSel));
    setBackup(ch.recipients.filter(r => r.is_backup).map(toSel));
    setRecChannel(ch);
  }

  function lineOf(userId: string): boolean | undefined {
    for (const ch of overview.channels) {
      const r = ch.recipients.find(x => x.user_id === userId);
      if (r) return r.line_linked;
    }
    return undefined;
  }

  function toggleIn(list: PickerSelected[], u: PickerUser): PickerSelected[] {
    if (list.some(s => s.user_id === u.user_id)) return list.filter(s => s.user_id !== u.user_id);
    return [...list, { user_id: u.user_id, full_name: u.full_name, is_active: true, line_linked: lineOf(u.user_id) }];
  }

  const primaryIds = useMemo(() => new Set(primary.map(p => p.user_id)), [primary]);
  const backupIds = useMemo(() => new Set(backup.map(p => p.user_id)), [backup]);
  const hasInactive = [...primary, ...backup].some(s => !s.is_active);

  async function submitRecipients() {
    if (!recChannel) return;
    if (primary.length === 0) { toast.error("ต้องมีผู้รับหลักอย่างน้อย 1 คน"); return; }
    if (hasInactive) { toast.error("กรุณานำผู้ใช้ที่ไม่ได้ใช้งานออกก่อนบันทึก"); return; }
    setSavingRec(true);
    try {
      const res = await grvSetRecipients(recChannel.id, primary.map(p => p.user_id), backup.map(b => b.user_id));
      toast.success(res.changed ? "บันทึกผู้รับแล้ว และแจ้งเตือนผู้เกี่ยวข้องแล้ว" : "ไม่มีการเปลี่ยนแปลง");
      setRecChannel(null);
      await reload();
    } catch (err) {
      toast.error("บันทึกผู้รับไม่สำเร็จ: " + errMessage(err));
    } finally {
      setSavingRec(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 flex flex-wrap items-center gap-3 justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">บริษัท:</span>
          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="w-[240px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>ทั้งหมด</SelectItem>
              <SelectItem value={GROUP_SCOPE}>เฉพาะช่องทางทุกบริษัทในเครือ</SelectItem>
              {overview.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button size="sm" className="gap-1.5" onClick={openNewChannel}><Plus className="h-4 w-4" />เพิ่มช่องทาง</Button>
      </div>

      {channels.length === 0 ? (
        <div className="glass rounded-2xl p-10 text-center text-sm text-muted-foreground">ยังไม่มีช่องทาง</div>
      ) : (
        <div className="space-y-3">
          {channels.map(ch => {
            const prim = ch.recipients.filter(r => !r.is_backup);
            const back = ch.recipients.filter(r => r.is_backup);
            const inactive = ch.recipients.filter(r => !r.is_active);
            return (
              <div key={ch.id} className={cn("glass rounded-2xl p-4 space-y-3", !ch.is_active && "opacity-70")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{ch.name_th}</span>
                      <span className="text-sm text-muted-foreground">/ {ch.name_en}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <Badge variant="outline" className="text-[10px] gap-1">
                        {ch.company_ids === null && <Layers className="h-3 w-3" />}
                        {scopeLabel(ch.company_ids)}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">ลำดับ {ch.sort_order}</span>
                      <span className="text-[11px] text-muted-foreground">· ยังไม่มีผู้เปิดอ่าน {Number(ch.unopened_count ?? 0).toLocaleString("th-TH")} เรื่อง</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <Switch
                        checked={ch.is_active}
                        disabled={togglingId === ch.id}
                        onCheckedChange={v => toggleActive(ch, v)}
                        aria-label="เปิดใช้งาน"
                      />
                      <span className="text-xs text-muted-foreground w-[52px]">{ch.is_active ? "เปิดใช้งาน" : "ปิดอยู่"}</span>
                    </div>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openEditChannel(ch)}>
                      <Pencil className="h-3.5 w-3.5" />แก้ไข
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openRecipients(ch)}>
                      <Users className="h-3.5 w-3.5" />ผู้รับ
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  {[{ label: "ผู้รับหลัก", list: prim }, { label: "ผู้รับสำรอง", list: back }].map(group => (
                    <div key={group.label}>
                      <div className="text-[11px] text-muted-foreground mb-1">{group.label}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.list.length === 0 && <span className="text-xs text-muted-foreground">-</span>}
                        {group.list.map(r => (
                          <span
                            key={r.user_id}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
                              r.is_active ? "border-white/10 bg-secondary/60" : "border-destructive/30 bg-destructive/10 text-destructive",
                            )}
                          >
                            {!r.is_active && <AlertTriangle className="h-3 w-3" />}
                            {r.full_name || "(ไม่มีชื่อ)"}
                            {!r.is_active && <span className="text-[10px]">(ไม่ใช้งาน)</span>}
                            <LineIcon linked={r.line_linked} />
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {!prim.some(r => r.is_active) && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-500">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {back.some(r => r.is_active)
                      ? "ไม่มีผู้รับหลักที่ใช้งานได้ — เรื่องใหม่จะส่งถึงผู้รับสำรอง"
                      : "ไม่มีผู้รับที่ใช้งานได้ — ช่องทางนี้จะไม่แสดงในแบบฟอร์มของพนักงาน"}
                  </div>
                )}
                {inactive.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" />มีผู้รับที่บัญชีไม่ได้ใช้งาน {inactive.length} คน — ควรเปลี่ยนผู้รับ
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <LineIcon linked={true} /> เชื่อมต่อ LINE แล้ว ·
        <LineIcon linked={false} /> ยังไม่เชื่อมต่อ LINE (จะไม่ได้รับแจ้งเตือน)
      </p>

      {/* Channel create/edit dialog */}
      <Dialog open={!!form} onOpenChange={o => { if (!o && !savingChannel) setForm(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "แก้ไขช่องทาง" : "เพิ่มช่องทาง"}</DialogTitle>
            <DialogDescription>ชื่อช่องทางจะแสดงให้พนักงานเลือกในแบบฟอร์มร้องเรียน</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">ชื่อที่แสดง (ไทย) *</Label>
                <Input value={form.name_th} onChange={e => setForm({ ...form, name_th: e.target.value })} placeholder="เช่น ถึงกรรมการผู้จัดการ" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">ชื่อที่แสดง (อังกฤษ) *</Label>
                <Input value={form.name_en} onChange={e => setForm({ ...form, name_en: e.target.value })} placeholder="e.g. To Managing Director" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">ขอบเขต (บริษัทที่เห็นช่องทางนี้ในแบบฟอร์ม)</Label>
                  {!form.allCompanies && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button type="button" className="text-primary hover:underline"
                        onClick={() => setForm({ ...form, companyIds: overview.companies.map(c => c.id) })}>
                        เลือกทั้งหมด
                      </button>
                      <span className="text-muted-foreground">·</span>
                      <button type="button" className="text-primary hover:underline"
                        onClick={() => setForm({ ...form, companyIds: [] })}>
                        ล้าง
                      </button>
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-white/10 p-3 space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <Checkbox
                      className="mt-0.5"
                      checked={form.allCompanies}
                      onCheckedChange={v => setForm({ ...form, allCompanies: v === true })}
                    />
                    <span className="text-sm leading-tight">
                      ทุกบริษัทในเครือ
                      <span className="block text-[11px] text-muted-foreground">รวมบริษัทที่จะเพิ่มเข้ามาในอนาคตด้วย</span>
                    </span>
                  </label>
                  {!form.allCompanies && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-white/10 pt-2">
                      {overview.companies.map(c => {
                        const checked = form.companyIds.includes(c.id);
                        return (
                          <label key={c.id} className="flex items-center gap-2.5 cursor-pointer text-sm">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={v => setForm({
                                ...form,
                                companyIds: v === true
                                  ? [...form.companyIds, c.id]
                                  : form.companyIds.filter(id => id !== c.id),
                              })}
                            />
                            {c.name}
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {!form.allCompanies && form.companyIds.length === 0 && (
                    <p className="text-[11px] text-amber-500">เลือกอย่างน้อย 1 บริษัท</p>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">ลำดับการแสดง</Label>
                  <Input type="number" value={form.sort_order} onChange={e => setForm({ ...form, sort_order: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">สถานะ</Label>
                  <div className="flex items-center gap-2 h-10">
                    <Switch checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v })} />
                    <span className="text-sm">{form.is_active ? "เปิดใช้งาน" : "ปิดอยู่"}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)} disabled={savingChannel}>ยกเลิก</Button>
            <Button onClick={submitChannel} disabled={savingChannel}>
              {savingChannel && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}บันทึก
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recipients dialog */}
      <Dialog open={!!recChannel} onOpenChange={o => { if (!o && !savingRec) setRecChannel(null); }}>
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>ผู้รับเรื่อง — {recChannel?.name_th}</DialogTitle>
            <DialogDescription>
              ผู้รับใหม่จะเห็นเฉพาะเรื่องที่เข้ามาหลังจากได้รับมอบหมาย · การเปลี่ยนแปลงจะถูกบันทึกและแจ้งเตือนทาง LINE ถึงผู้รับเดิมและผู้รับใหม่
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">ผู้รับหลัก * (อย่างน้อย 1 คน)</Label>
              <RecipientPicker
                users={pickerUsers}
                selected={primary}
                disabledIds={backupIds}
                disabledHint="เป็นผู้รับสำรองอยู่"
                placeholder="เลือกผู้รับหลัก..."
                onToggle={u => setPrimary(p => toggleIn(p, u))}
                onRemove={id => setPrimary(p => p.filter(s => s.user_id !== id))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">ผู้รับสำรอง</Label>
              <RecipientPicker
                users={pickerUsers}
                selected={backup}
                disabledIds={primaryIds}
                disabledHint="เป็นผู้รับหลักอยู่"
                placeholder="เลือกผู้รับสำรอง..."
                onToggle={u => setBackup(b => toggleIn(b, u))}
                onRemove={id => setBackup(b => b.filter(s => s.user_id !== id))}
              />
            </div>
            {hasInactive && (
              <div className="flex items-center gap-1.5 text-xs text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" />มีผู้ใช้ที่บัญชีไม่ได้ใช้งาน กรุณานำออกก่อนบันทึก
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecChannel(null)} disabled={savingRec}>ยกเลิก</Button>
            <Button onClick={submitRecipients} disabled={savingRec || primary.length === 0 || hasInactive}>
              {savingRec && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}บันทึกผู้รับ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── QR tab ──────────────────────────────────────────────────────────────────

function QrTab({ overview, reload }: { overview: GrvOverview; reload: () => Promise<void> }) {
  const [companyFilter, setCompanyFilter] = useState(ALL);
  const [busyCompany, setBusyCompany] = useState<string | null>(null);
  const [confirmCreate, setConfirmCreate] = useState<{ companyId: string; companyName: string; regenerate: boolean } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<{ intakeId: string; companyId: string; companyName: string } | null>(null);
  const [poster, setPoster] = useState<{ companyName: string; url: string } | null>(null);

  const companies = overview.companies.filter(c => companyFilter === ALL || c.id === companyFilter);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("คัดลอกลิงก์แล้ว");
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }

  async function doCreate() {
    if (!confirmCreate) return;
    const { companyId } = confirmCreate;
    setConfirmCreate(null);
    setBusyCompany(companyId);
    try {
      await grvRpc<{ id: string; token: string }>("grv_admin_create_intake", { p_company_id: companyId });
      toast.success("สร้างลิงก์ใหม่แล้ว");
      await reload();
    } catch (err) {
      toast.error("สร้างไม่สำเร็จ: " + errMessage(err));
    } finally {
      setBusyCompany(null);
    }
  }

  async function doRevoke() {
    if (!confirmRevoke) return;
    const { intakeId, companyId } = confirmRevoke;
    setConfirmRevoke(null);
    setBusyCompany(companyId);
    try {
      await grvRpc("grv_admin_revoke_intake", { p_id: intakeId });
      toast.success("ยกเลิกลิงก์แล้ว");
      await reload();
    } catch (err) {
      toast.error("ยกเลิกไม่สำเร็จ: " + errMessage(err));
    } finally {
      setBusyCompany(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-2xl p-4 flex items-center gap-2">
        <span className="text-xs text-muted-foreground whitespace-nowrap">บริษัท:</span>
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-[240px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>ทุกบริษัท</SelectItem>
            {overview.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Info className="h-3.5 w-3.5" />แต่ละบริษัทมีลิงก์/QR ที่ใช้งานได้ครั้งละ 1 อัน การสร้างใหม่จะยกเลิกอันเดิมทันที
      </p>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {companies.map(c => {
          const active = overview.intake_points.find(ip => ip.company_id === c.id && ip.is_active);
          const url = active ? intakeUrl(active.token) : "";
          const busy = busyCompany === c.id;
          return (
            <div key={c.id} className="glass rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="font-semibold">{c.name}</div>
                {active
                  ? <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/20">ใช้งานอยู่</Badge>
                  : <Badge variant="outline" className="text-[10px]">ยังไม่มีลิงก์</Badge>}
              </div>
              {active ? (
                <div className="flex flex-col sm:flex-row gap-4">
                  <QrImage value={url} size={160} className="shrink-0 self-center sm:self-start" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Input readOnly value={url} className="font-mono text-xs h-9" onFocus={e => e.currentTarget.select()} />
                      <Button size="sm" variant="outline" className="h-9 px-2.5 shrink-0" onClick={() => copy(url)} title="คัดลอกลิงก์">
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="text-[11px] text-muted-foreground">สร้างเมื่อ {fmtDateTime(active.created_at)}</div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setPoster({ companyName: c.name, url })}>
                        <Printer className="h-4 w-4" />พิมพ์โปสเตอร์
                      </Button>
                      <Button size="sm" variant="outline" className="gap-1.5" disabled={busy}
                        onClick={() => setConfirmCreate({ companyId: c.id, companyName: c.name, regenerate: true })}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}สร้างใหม่
                      </Button>
                      <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" disabled={busy}
                        onClick={() => setConfirmRevoke({ intakeId: active.id, companyId: c.id, companyName: c.name })}>
                        <Ban className="h-4 w-4" />ยกเลิกลิงก์
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <Button size="sm" className="gap-1.5" disabled={busy}
                  onClick={() => setConfirmCreate({ companyId: c.id, companyName: c.name, regenerate: false })}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}สร้างลิงก์ / QR
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <AlertDialog open={!!confirmCreate} onOpenChange={o => { if (!o) setConfirmCreate(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCreate?.regenerate ? "สร้างลิงก์/QR ใหม่?" : "สร้างลิงก์/QR?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmCreate?.regenerate
                ? `ลิงก์และ QR เดิมของ ${confirmCreate.companyName} จะใช้งานไม่ได้ทันที โปสเตอร์ที่พิมพ์ไว้แล้วต้องพิมพ์ใหม่`
                : `สร้างลิงก์สำหรับให้พนักงาน ${confirmCreate?.companyName ?? ""} ส่งเรื่องร้องเรียน`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={doCreate}>ยืนยัน</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmRevoke} onOpenChange={o => { if (!o) setConfirmRevoke(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ยกเลิกลิงก์/QR?</AlertDialogTitle>
            <AlertDialogDescription>
              {`ลิงก์และ QR ของ ${confirmRevoke?.companyName ?? ""} จะใช้งานไม่ได้ทันที และพนักงานจะส่งเรื่องใหม่ผ่านลิงก์นี้ไม่ได้จนกว่าจะสร้างลิงก์ใหม่`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={doRevoke} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">ยืนยันยกเลิกลิงก์</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PosterPrint
        open={!!poster}
        onOpenChange={o => { if (!o) setPoster(null); }}
        companyName={poster?.companyName ?? ""}
        url={poster?.url ?? ""}
      />
    </div>
  );
}

// ─── Audit tab ───────────────────────────────────────────────────────────────

const AUDIT_LABELS: Record<string, string> = {
  channel_created: "สร้างช่องทาง",
  channel_updated: "แก้ไขช่องทาง",
  recipients_changed: "เปลี่ยนผู้รับ",
  intake_created: "สร้างลิงก์/QR",
  intake_revoked: "ยกเลิกลิงก์/QR",
};

type RecipientEntry = { user_id: string; is_backup: boolean };

function AuditTab({ overview }: { overview: GrvOverview }) {
  const [rows, setRows] = useState<GrvAuditRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await grvRpc<GrvAuditRow[]>("grv_admin_audit", { p_limit: 200 });
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error("โหลดประวัติไม่สำเร็จ: " + errMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const userName = useMemo(() => {
    const m = new Map<string, string>();
    overview.channels.forEach(ch => ch.recipients.forEach(r => { if (r.full_name) m.set(r.user_id, r.full_name); }));
    overview.users.forEach(u => { if (u.full_name) m.set(u.user_id, u.full_name); });
    return m;
  }, [overview]);

  const companyName = useMemo(() => new Map(overview.companies.map(c => [c.id, c.name])), [overview.companies]);
  const intakeCompany = useMemo(
    () => new Map(overview.intake_points.map(ip => [ip.id, ip.company_id])),
    [overview.intake_points],
  );

  const nameOf = (id: string) => userName.get(id) ?? "(ผู้ใช้ที่ไม่พบ)";

  function renderRecipients(list: unknown) {
    const arr = Array.isArray(list) ? (list as RecipientEntry[]) : [];
    const prim = arr.filter(r => !r.is_backup).map(r => nameOf(r.user_id));
    const back = arr.filter(r => r.is_backup).map(r => nameOf(r.user_id));
    return (
      <span>
        หลัก: {prim.length ? prim.join(", ") : "-"}
        {" · "}สำรอง: {back.length ? back.join(", ") : "-"}
      </span>
    );
  }

  function renderDetail(r: GrvAuditRow) {
    const d = r.detail ?? {};
    switch (r.action) {
      case "channel_created":
      case "channel_updated": {
        const ids = d.company_ids as string[] | null | undefined;
        const scope = Array.isArray(ids)
          ? ids.map(id => companyName.get(id) ?? "-").join(", ")
          : "ทุกบริษัทในเครือ";
        const parts = [`ชื่อ: ${String(d.name_th ?? "-")}`, `ขอบเขต: ${scope}`];
        if (typeof d.is_active === "boolean") parts.push(d.is_active ? "เปิดใช้งาน" : "ปิดใช้งาน");
        return parts.join(" · ");
      }
      case "recipients_changed":
        return (
          <div className="space-y-0.5">
            <div><span className="text-muted-foreground">ก่อน — </span>{renderRecipients(d.before)}</div>
            <div><span className="text-muted-foreground">หลัง — </span>{renderRecipients(d.after)}</div>
          </div>
        );
      case "intake_created": {
        const cid = d.company_id as string | undefined;
        return `บริษัท: ${cid ? (companyName.get(cid) ?? "-") : "-"}`;
      }
      case "intake_revoked": {
        const cid = intakeCompany.get(String(d.intake_id ?? ""));
        return `บริษัท: ${cid ? (companyName.get(cid) ?? "-") : "-"}`;
      }
      default:
        return "-";
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}รีเฟรช
        </Button>
      </div>
      <div className="glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[150px]">วันเวลา</TableHead>
                <TableHead className="w-[130px]">การกระทำ</TableHead>
                <TableHead className="w-[180px]">ช่องทาง</TableHead>
                <TableHead>รายละเอียด</TableHead>
                <TableHead className="w-[150px]">โดย</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" /></TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-12 text-muted-foreground">ยังไม่มีประวัติ</TableCell></TableRow>
              ) : rows.map(r => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs whitespace-nowrap">{fmtDateTime(r.created_at)}</TableCell>
                  <TableCell><Badge variant="outline" className="text-[10px]">{AUDIT_LABELS[r.action] ?? r.action}</Badge></TableCell>
                  <TableCell className="text-xs">{r.channel_name || "-"}</TableCell>
                  <TableCell className="text-xs">{renderDetail(r)}</TableCell>
                  <TableCell className="text-xs">{r.actor_name || "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function GrievanceSettings() {
  const { user, loading: authLoading } = useAuth();
  // เฉพาะผู้ที่อยู่ในรายชื่อผู้ดูแลโมดูล (grievance_module_admins) — ไม่ใช่ admin ทุกคน
  const adminFlag = useGrievanceFlag("grv_am_module_admin", user?.id);
  const allowed = adminFlag === true;
  const [overview, setOverview] = useState<GrvOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await grvRpc<GrvOverview>("grv_admin_overview");
      setOverview({
        companies: data?.companies ?? [],
        channels: data?.channels ?? [],
        intake_points: data?.intake_points ?? [],
        users: data?.users ?? [],
      });
      setLoadError(null);
    } catch (err) {
      setLoadError(errMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) reload();
  }, [allowed, reload]);

  let body: React.ReactNode;
  if (authLoading || adminFlag === null || (allowed && loading)) {
    body = <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  } else if (!allowed) {
    body = (
      <div className="glass rounded-2xl py-16 text-center space-y-2">
        <ShieldAlert className="h-8 w-8 mx-auto text-destructive" />
        <p className="font-semibold">ไม่มีสิทธิ์เข้าถึง</p>
        <p className="text-sm text-muted-foreground">กรุณาติดต่อผู้ดูแลระบบ</p>
      </div>
    );
  } else if (loadError || !overview) {
    body = (
      <div className="glass rounded-2xl py-16 text-center space-y-3">
        <p className="text-sm text-destructive">โหลดข้อมูลไม่สำเร็จ: {loadError}</p>
        <Button size="sm" variant="outline" onClick={() => { setLoading(true); reload(); }}>ลองใหม่</Button>
      </div>
    );
  } else {
    body = (
      <Tabs defaultValue="channels" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="channels" className="gap-1.5"><Users className="h-3.5 w-3.5" />ช่องทางและผู้รับ</TabsTrigger>
          <TabsTrigger value="qr" className="gap-1.5"><QrCode className="h-3.5 w-3.5" />QR code</TabsTrigger>
          <TabsTrigger value="audit" className="gap-1.5"><History className="h-3.5 w-3.5" />ประวัติการตั้งค่า</TabsTrigger>
        </TabsList>
        <TabsContent value="channels"><ChannelsTab overview={overview} reload={reload} /></TabsContent>
        <TabsContent value="qr"><QrTab overview={overview} reload={reload} /></TabsContent>
        <TabsContent value="audit"><AuditTab overview={overview} /></TabsContent>
      </Tabs>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopNavBar />
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6 space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">ตั้งค่าร้องเรียนภายใน</h1>
          <p className="text-sm text-muted-foreground mt-1">กำหนดช่องทาง ผู้รับเรื่อง และลิงก์/QR สำหรับพนักงาน</p>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-sm text-amber-500">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
          <span>admin ไม่สามารถเห็นเนื้อหาเรื่อง · ผู้รับใหม่จะเห็นเฉพาะเรื่องที่เข้ามาหลังจากได้รับมอบหมาย · ทุกการเปลี่ยนแปลงถูกบันทึกและแจ้งเตือน</span>
        </div>

        {body}
      </div>
      <Footer />
    </div>
  );
}
