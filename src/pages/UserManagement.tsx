import { useState, useEffect } from "react";
import { supabase, createEphemeralSupabaseClient } from "@/integrations/supabase/client";
import { useAuth, AppRole } from "@/contexts/AuthContext";
import TopNavBar from "@/components/TopNavBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Pencil, Trash2, Users, Loader2, Shield, AlertTriangle, KeyRound, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

interface UserRecord {
  id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  department: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  role: AppRole;
  is_active: boolean;
}

interface Company { id: string; name: string; }
interface Branch { id: string; name: string; company_id: string; }

const ROLES: { value: AppRole; label: string }[] = [
  { value: "admin", label: "ผู้ดูแลระบบ" },
  { value: "supervisor", label: "หัวหน้างาน" },
  { value: "executive", label: "ผู้บริหาร" },
  { value: "staff", label: "เจ้าหน้าที่" },
];

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-destructive/10 text-destructive border-destructive/20",
  supervisor: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  executive: "bg-primary/10 text-primary border-primary/20",
  staff: "bg-muted text-muted-foreground border-border",
};

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [allBranches, setAllBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserRecord | null>(null);
  const [resetTargetUser, setResetTargetUser] = useState<UserRecord | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<AppRole>("staff");
  const [formName, setFormName] = useState("");
  const [formDepartment, setFormDepartment] = useState("");
  const [formCompanyId, setFormCompanyId] = useState("");
  const [formBranchId, setFormBranchId] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);

  const filteredBranches = allBranches.filter(b => b.company_id === formCompanyId);

  async function loadData() {
    try {
      setLoading(true);
      const [usersRes, companiesRes, branchesRes] = await Promise.all([
        supabase.from("user_roles").select("*").order("created_at", { ascending: true }),
        supabase.from("companies").select("id, name"),
        supabase.from("branches").select("id, name, company_id"),
      ]);
      if (usersRes.error) throw usersRes.error;
      setUsers((usersRes.data as UserRecord[]) || []);
      setCompanies((companiesRes.data as Company[]) || []);
      setAllBranches((branchesRes.data as Branch[]) || []);
    } catch (err: any) {
      toast.error("โหลดข้อมูลไม่สำเร็จ: " + err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, []);

  function resetForm() {
    setFormEmail("");
    setFormPassword("");
    setFormRole("staff");
    setFormName("");
    setFormDepartment("");
    setFormCompanyId("");
    setFormBranchId("");
    setFormIsActive(true);
  }

  function openCreate() {
    setEditingUser(null);
    resetForm();
    setDialogOpen(true);
  }

  function openEdit(u: UserRecord) {
    setEditingUser(u);
    setFormEmail(u.email);
    setFormPassword("");
    setFormRole(u.role || "staff");
    setFormName(u.full_name || "");
    setFormDepartment(u.department || "");
    setFormCompanyId(u.company_id || "");
    setFormBranchId(u.branch_id || "");
    setFormIsActive(u.is_active === undefined ? true : u.is_active);
    setDialogOpen(true);
  }

  function openDelete(u: UserRecord) {
    setDeletingUser(u);
    setDeleteDialogOpen(true);
  }

  function openReset(u: UserRecord) {
    setResetTargetUser(u);
    setResetPassword("");
    setShowResetPassword(false);
    setResetDialogOpen(true);
  }

  async function handleResetPassword() {
    if (!resetTargetUser) return;
    if (resetPassword.length < 6) {
      toast.error("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร");
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-reset-password", {
        body: { userId: resetTargetUser.user_id, newPassword: resetPassword },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast.success(`รีเซ็ตรหัสผ่านสำหรับ ${resetTargetUser.full_name || resetTargetUser.email} สำเร็จ`);
      setResetDialogOpen(false);
    } catch (err: any) {
      toast.error("รีเซ็ตไม่สำเร็จ: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const profileFields = {
        role: formRole,
        full_name: formName || null,
        department: formDepartment || null,
        company_id: formCompanyId || null,
        branch_id: formBranchId || null,
        is_active: formIsActive,
      };

      if (editingUser) {
        const { error: roleError } = await supabase
          .from("user_roles")
          .update(profileFields)
          .eq("id", editingUser.id);
        if (roleError) throw roleError;
        toast.success("อัปเดตผู้ใช้สำเร็จ");
      } else {
        if (!formEmail) {
          toast.error("กรุณากรอกอีเมล");
          setSaving(false);
          return;
        }

        const normalizedEmail = formEmail.trim().toLowerCase();

        // Check if user_roles already has this email (true duplicate)
        const { data: existingRole } = await supabase
          .from("user_roles")
          .select("id")
          .eq("email", normalizedEmail)
          .maybeSingle();
        if (existingRole) {
          throw new Error("อีเมลนี้มีอยู่ในระบบแล้ว");
        }

        // Check if auth.users has the email (orphan from a previous failed attempt)
        const { data: orphanUserId, error: rpcError } = await supabase
          .rpc("get_auth_user_id_by_email", { p_email: normalizedEmail });

        if (rpcError) {
          throw new Error("ตรวจสอบอีเมลไม่สำเร็จ: " + rpcError.message);
        }

        let authUserId: string;

        if (orphanUserId) {
          // Reuse existing auth user, just create the missing user_roles row
          authUserId = orphanUserId;
          toast.info("พบบัญชีค้างจากครั้งก่อน — กำลังเชื่อมข้อมูลผู้ใช้");
        } else {
          // No auth user yet — create one
          if (!formPassword) {
            toast.error("กรุณากรอกรหัสผ่าน");
            setSaving(false);
            return;
          }
          if (formPassword.length < 6) {
            toast.error("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร");
            setSaving(false);
            return;
          }

          const ephemeralClient = createEphemeralSupabaseClient();
          const { data: signUpData, error: signUpError } = await ephemeralClient.auth.signUp({
            email: normalizedEmail,
            password: formPassword,
            options: { emailRedirectTo: undefined },
          });

          if (signUpError) {
            const msg = signUpError.message;
            if (msg.includes("invalid")) throw new Error("อีเมลไม่ถูกต้อง กรุณาใช้อีเมลจริง");
            if (msg.includes("already")) throw new Error("อีเมลนี้มีอยู่ในระบบแล้ว");
            throw signUpError;
          }
          if (!signUpData.user || signUpData.user.identities?.length === 0) {
            throw new Error("อีเมลนี้มีอยู่ในระบบแล้ว");
          }
          authUserId = signUpData.user.id;
        }

        const { error: roleError } = await supabase
          .from("user_roles")
          .insert({
            user_id: authUserId,
            email: normalizedEmail,
            ...profileFields,
            is_active: true,
            must_change_password: true, // Force password change on first login
          });

        if (roleError) {
          if (roleError.message.includes("row-level security")) {
            throw new Error("ไม่มีสิทธิ์เพิ่ม role (RLS) กรุณาตรวจสอบ policy");
          }
          throw roleError;
        }
        toast.success(orphanUserId ? "เชื่อมข้อมูลผู้ใช้สำเร็จ" : "เพิ่มผู้ใช้สำเร็จ");
      }
      setDialogOpen(false);
      loadData();
    } catch (err: any) {
      toast.error("บันทึกไม่สำเร็จ: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deletingUser) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("user_roles").delete().eq("id", deletingUser.id);
      if (error) throw error;
      toast.success("ลบผู้ใช้ออกจากระบบสำเร็จ");
      setDeleteDialogOpen(false);
      setDeletingUser(null);
      loadData();
    } catch (err: any) {
      toast.error("ลบไม่สำเร็จ: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  function getCompanyName(id: string | null) {
    return companies.find(c => c.id === id)?.name || "-";
  }
  function getBranchName(id: string | null) {
    return allBranches.find(b => b.id === id)?.name || "-";
  }

  return (
    <div className="min-h-screen bg-background">
      <TopNavBar />
      <main className="max-w-[1400px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-8">
        <Card className="border-border/50 shadow-lg">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-xl">จัดการผู้ใช้งาน</CardTitle>
                <p className="text-sm text-muted-foreground mt-0.5">เพิ่ม แก้ไข ลบผู้ใช้ และกำหนดบทบาท</p>
              </div>
            </div>
            <Button onClick={openCreate} className="gap-2">
              <Plus className="h-4 w-4" />
              เพิ่มผู้ใช้
            </Button>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden">
                <Table className="min-w-[820px]">
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="font-semibold">ชื่อ</TableHead>
                      <TableHead className="font-semibold">อีเมล</TableHead>
                      <TableHead className="font-semibold">แผนก</TableHead>
                      <TableHead className="font-semibold">บริษัท / สาขา</TableHead>
                      <TableHead className="font-semibold">บทบาท</TableHead>
                      <TableHead className="font-semibold">สถานะ</TableHead>
                      <TableHead className="font-semibold text-right">จัดการ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                          ยังไม่มีผู้ใช้ในระบบ
                        </TableCell>
                      </TableRow>
                    ) : (
                      users.map((u) => (
                        <TableRow key={u.id} className="group">
                          <TableCell className="font-medium">
                            {u.full_name || <span className="text-muted-foreground">-</span>}
                          </TableCell>
                          <TableCell className="text-sm">{u.email}</TableCell>
                          <TableCell className="text-sm">{u.department || "-"}</TableCell>
                          <TableCell className="text-sm">
                            <div>{getCompanyName(u.company_id)}</div>
                            {u.branch_id && (
                              <div className="text-xs text-muted-foreground">{getBranchName(u.branch_id)}</div>
                            )}
                          </TableCell>
                          <TableCell>
                            {u.role ? (
                              <Badge variant="outline" className={ROLE_COLORS[u.role] || ""}>
                                <Shield className="h-3 w-3 mr-1" />
                                {ROLES.find(r => r.value === u.role)?.label || u.role}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {u.is_active !== false ? (
                              <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                                ใช้งาน
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-muted text-muted-foreground border-border">
                                ปิดใช้งาน
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <Button variant="ghost" size="sm" onClick={() => openEdit(u)} className="h-8 w-8 p-0" title="แก้ไข">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost" size="sm"
                                onClick={() => openReset(u)}
                                disabled={!u.user_id}
                                className="h-8 w-8 p-0 text-amber-500 hover:text-amber-400 hover:bg-amber-500/10"
                                title="รีเซ็ตรหัสผ่าน"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost" size="sm"
                                onClick={() => openDelete(u)}
                                disabled={u.user_id === currentUser?.id}
                                className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                                title="ลบ"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingUser ? "แก้ไขผู้ใช้" : "เพิ่มผู้ใช้ใหม่"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Email & Password - only on create */}
            {!editingUser && (
              <>
                <div className="space-y-2">
                  <Label>อีเมล <span className="text-destructive">*</span></Label>
                  <Input type="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} placeholder="user@company.com" />
                </div>
                <div className="space-y-2">
                  <Label>รหัสผ่าน <span className="text-destructive">*</span></Label>
                  <Input type="password" value={formPassword} onChange={(e) => setFormPassword(e.target.value)} placeholder="อย่างน้อย 6 ตัวอักษร" />
                </div>
              </>
            )}
            {editingUser && (
              <div className="space-y-2">
                <Label>อีเมล</Label>
                <Input type="email" value={formEmail} disabled className="opacity-60" />
              </div>
            )}

            <div className="space-y-2">
              <Label>ชื่อ-นามสกุล</Label>
              <Input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="ชื่อ นามสกุล" />
            </div>

            <div className="space-y-2">
              <Label>แผนก</Label>
              <Input value={formDepartment} onChange={(e) => setFormDepartment(e.target.value)} placeholder="เช่น QA, Production" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>บริษัท</Label>
                <Select value={formCompanyId} onValueChange={(v) => { setFormCompanyId(v); setFormBranchId(""); }}>
                  <SelectTrigger><SelectValue placeholder="เลือกบริษัท" /></SelectTrigger>
                  <SelectContent>
                    {companies.map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>สาขา</Label>
                <Select value={formBranchId} onValueChange={setFormBranchId} disabled={!formCompanyId}>
                  <SelectTrigger><SelectValue placeholder="เลือกสาขา" /></SelectTrigger>
                  <SelectContent>
                    {filteredBranches.map(b => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>บทบาท</Label>
              <Select value={formRole} onValueChange={(v) => setFormRole(v as AppRole)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map(r => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {editingUser && (
              <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/30">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">สถานะผู้ใช้งาน</Label>
                  <p className="text-xs text-muted-foreground">
                    {formIsActive ? "เปิดใช้งาน (สามารถเข้าระบบได้)" : "ปิดใช้งาน (ไม่สามารถเข้าระบบได้)"}
                  </p>
                </div>
                <Button 
                  type="button"
                  variant={formIsActive ? "outline" : "destructive"} 
                  size="sm"
                  disabled={editingUser?.user_id === currentUser?.id}
                  onClick={() => setFormIsActive(!formIsActive)}
                >
                  {formIsActive ? "ปิดการใช้งาน" : "เปิดการใช้งาน"}
                </Button>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>ยกเลิก</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {editingUser ? "บันทึก" : "เพิ่มผู้ใช้"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-amber-500" />
              รีเซ็ตรหัสผ่าน
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-sm text-muted-foreground">
              ตั้งรหัสผ่านชั่วคราวสำหรับ{" "}
              <strong className="text-foreground">{resetTargetUser?.full_name || resetTargetUser?.email}</strong>
              {" "}— ผู้ใช้จะต้องเปลี่ยนรหัสผ่านใหม่เมื่อเข้าสู่ระบบครั้งถัดไป
            </p>
            <div className="space-y-2">
              <Label>รหัสผ่านชั่วคราว</Label>
              <div className="relative">
                <Input
                  type={showResetPassword ? "text" : "password"}
                  value={resetPassword}
                  onChange={e => setResetPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="pr-10"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowResetPassword(v => !v)}
                  tabIndex={-1}
                >
                  {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetDialogOpen(false)}>ยกเลิก</Button>
            <Button onClick={handleResetPassword} disabled={saving} className="bg-amber-500 hover:bg-amber-400 text-white">
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              รีเซ็ตรหัสผ่าน
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              ยืนยันการลบ
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            คุณต้องการลบผู้ใช้ <strong className="text-foreground">{deletingUser?.full_name || deletingUser?.email}</strong> ออกจากระบบใช่หรือไม่?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>ยกเลิก</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              ลบผู้ใช้
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
