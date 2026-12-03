import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Save, Plus, Loader2, CheckCircle2, CalendarIcon, Mic, MicOff, Pencil, Trash2, X, Building2, Tag, UserCircle2, FileText, Receipt, Sparkles } from "lucide-react";
import { format } from "date-fns";
import { th } from "date-fns/locale";
import TopNavBar from "@/components/TopNavBar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { guessExpenseType } from "@/lib/expenseTypeGuess";
import ExpenseTypePicker from "@/components/ExpenseTypePicker";
import NewBadge from "@/components/NewBadge";
import { parseCallCount, MAX_CALL_COUNT } from "@/lib/callCount";

interface LookupItem { id: string; name: string; }
interface LookupData {
  companies: LookupItem[];
  branches: (LookupItem & { company_id: string })[];
  product_groups: LookupItem[];
  categories: LookupItem[];
  problem_types: (LookupItem & { category_id: string | null })[];
  problem_sub_types: (LookupItem & { problem_type_id: string })[];
  callers: LookupItem[];
  statuses: (LookupItem & { code: string | null; is_default: boolean; sort_order: number })[];
  priorities: (LookupItem & { code: string; is_default: boolean; sort_order: number })[];
  root_causes: (LookupItem & { code: string | null; is_default: boolean; sort_order: number })[];
  expense_types: (LookupItem & { keywords: string | null })[];
}

interface ActionItem { measure: string; responsible: string; due_date: string; }
interface CostItem {
  expense_type_id?: string;
  expense_type_name?: string;
  item_name: string;
  amount: string;
  /** client-only: type was guessed from keywords (not saved) */
  type_auto?: boolean;
}

const INITIAL_ACTION_ITEMS: ActionItem[] = [{ measure: "", responsible: "", due_date: "" }];
const INITIAL_COST_ITEMS: CostItem[] = [{ expense_type_id: "", expense_type_name: "", item_name: "", amount: "" }];
const isCostItemBlank = (c: CostItem) => !c.expense_type_id && !c.item_name?.trim() && !c.amount;

const INITIAL_FORM = {
  complaint_number: "", complaint_date: "", company_id: "", branch_id: "",
  product_group_id: "", category_id: "", problem_type_id: "", problem_sub_type_id: "",
  caller_id: "", description: "", status: "", priority: "", root_cause_id: "",
  root_cause_ids: [] as string[],
  call_count: "1",
};

// Hardcoded defaults in case database fetch fails
const DEFAULT_STATUSES = [
  { value: "ปิดผู้ผลิต", label: "ปิดผู้ผลิต" },
  { value: "ไม่ปิดผู้ผลิต", label: "ไม่ปิดผู้ผลิต" },
  { value: "ปิดเป็น RD", label: "ปิดเป็น RD" },
  { value: "คาดปิดผู้ผลิต", label: "คาดปิดผู้ผลิต" },
  { value: "คาดไม่ปิดผู้ผลิต", label: "คาดไม่ปิดผู้ผลิต" },
];

const DEFAULT_PRIORITIES = [
  { value: "low", label: "ต่ำ" },
  { value: "medium", label: "กลาง" },
  { value: "high", label: "สูง" },
  { value: "critical", label: "วิกฤต" },
];

export default function ComplaintForm() {
  const { role, userProfile, user, hasPermission } = useAuth();
  const canAdjustCallCount = hasPermission("call_count_adjust");
  const isStaff = role === "staff";
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(INITIAL_FORM);
  const [actionItems, setActionItems] = useState<ActionItem[]>(INITIAL_ACTION_ITEMS);
  const [costItems, setCostItems] = useState<CostItem[]>(INITIAL_COST_ITEMS);
  const [openTypeRow, setOpenTypeRow] = useState<number | null>(null);
  const [costSubmitTried, setCostSubmitTried] = useState(false);
  const [lookup, setLookup] = useState<LookupData>({
    companies: [], branches: [], product_groups: [], categories: [],
    problem_types: [], problem_sub_types: [], callers: [], statuses: [], priorities: [], root_causes: [], expense_types: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [recentComplaints, setRecentComplaints] = useState<any[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [listeningField, setListeningField] = useState<"description" | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    async function fetchLookups() {
      try {
        const [companies, branches, productGroups, categories, problemTypes, problemSubTypes, callers, statuses, priorities, rootCauses, expenseTypes] =
          await Promise.all([
            supabase.from("companies").select("id, name").order("name"),
            supabase.from("branches").select("id, name, company_id").order("name"),
            supabase.from("product_groups").select("id, name").order("name"),
            supabase.from("categories").select("id, name").order("name"),
            supabase.from("problem_types").select("id, name, category_id").order("name"),
            supabase.from("problem_sub_types").select("id, name, problem_type_id").order("name"),
            supabase.from("callers").select("id, name").order("name"),
            supabase.from("statuses").select("id, name, code, is_default, sort_order").order("sort_order", { ascending: true }).order("name"),
            supabase.from("priorities").select("id, name, code, is_default, sort_order").order("sort_order", { ascending: true }).order("name"),
            supabase.from("root_causes").select("id, name, code, is_default, sort_order").order("sort_order", { ascending: true }).order("name"),
            supabase.from("expense_types").select("id, name, keywords").order("sort_order", { ascending: true }).order("name"),
          ]);
        let companyList = companies.data || [];
        let branchList = (branches.data || []) as (LookupItem & { company_id: string })[];

        // Staff can only see their own company/branch
        if (isStaff && userProfile?.company_id) {
          companyList = companyList.filter(c => c.id === userProfile.company_id);
          branchList = branchList.filter(b => b.company_id === userProfile.company_id);
          if (userProfile.branch_id) {
            branchList = branchList.filter(b => b.id === userProfile.branch_id);
          }
        }

        setLookup({
          companies: companyList,
          branches: branchList,
          product_groups: productGroups.data || [],
          categories: (categories.data || []) as any,
          problem_types: problemTypes.data || [],
          problem_sub_types: (problemSubTypes.data || []) as any,
          callers: callers.data || [],
          statuses: (statuses.data || []) as any,
          priorities: (priorities.data || []) as any,
          root_causes: (rootCauses.data || []) as any,
          expense_types: (expenseTypes.data || []) as any,
        });

        const defaultCallerId = callers.data?.find((c: any) => c.name === "Call ขาเข้า")?.id || "";
        const defaultStatus = statuses.data?.find((s: any) => s.is_default)?.name || "";
        const defaultPriority = priorities.data?.find((p: any) => p.is_default)?.code || "low";
        const defaultRootCause = rootCauses.data?.find((rc: any) => rc.is_default)?.id || "";
        const defaultRootCauseIds = defaultRootCause ? [defaultRootCause] : [];

        setForm(prev => {
          if (searchParams.get("edit")) return prev;
          return {
            ...prev,
            caller_id: prev.caller_id || defaultCallerId,
            status: prev.status || defaultStatus,
            priority: prev.priority || defaultPriority,
            root_cause_id: prev.root_cause_id || defaultRootCause,
            root_cause_ids: prev.root_cause_ids.length > 0 ? prev.root_cause_ids : defaultRootCauseIds,
            company_id: prev.company_id || (isStaff && userProfile?.company_id ? userProfile.company_id : ""),
            branch_id: prev.branch_id || (isStaff && userProfile?.branch_id ? userProfile.branch_id : ""),
          };
        });
      } catch (err) {
        console.error("fetchLookups error:", err);
      } finally {
        setLoading(false);
      }
    }

    fetchLookups();
    fetchRecent();
  }, []);

  // Auto-load complaint for editing when ?edit=<id> is in the URL
  useEffect(() => {
    const editId = searchParams.get("edit");
    if (editId && !loading) {
      handleEditRecent(editId);
    }
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchRecent() {
    let query = supabase.from("complaints").select(`
      id, complaint_number, complaint_date, status, created_by,
      companies:company_id(name), problem_types:problem_type_id(name),
      problem_sub_types:problem_sub_type_id(name)
    `).order("created_at", { ascending: false }).limit(5);
    if (role === "staff" && user?.id) {
      query = query.eq("created_by", user.id);
    }
    const { data } = await query;
    setRecentComplaints(data || []);
  }

  function setField(key: string, value: string) {
    setForm(prev => {
      const next = { ...prev, [key]: value };
      if (key === "company_id") next.branch_id = "";
      if (key === "category_id") { next.problem_type_id = ""; next.problem_sub_type_id = ""; }
      if (key === "problem_type_id") next.problem_sub_type_id = "";
      return next;
    });
  }

  // Action item helpers
  function addActionItem() { setActionItems(prev => [...prev, { measure: "", responsible: "", due_date: "" }]); }
  function removeActionItem(idx: number) { setActionItems(prev => prev.filter((_, i) => i !== idx)); }
  function updateActionItem(idx: number, key: keyof ActionItem, value: string) {
    setActionItems(prev => prev.map((item, i) => i === idx ? { ...item, [key]: value } : item));
  }

  // Cost item helpers
  function addCostItem() { setCostItems(prev => [...prev, { expense_type_id: "", expense_type_name: "", item_name: "", amount: "" }]); }
  function removeCostItem(idx: number) { setCostItems(prev => prev.filter((_, i) => i !== idx)); }
  function updateCostItem(idx: number, key: "item_name" | "amount", value: string) {
    setCostItems(prev => prev.map((item, i) => i === idx ? { ...item, [key]: value } : item));
  }
  // Typing the detail auto-picks the expense type by keyword, unless the user chose a type manually
  function updateCostDetail(idx: number, value: string) {
    setCostItems(prev => prev.map((item, i) => {
      if (i !== idx) return item;
      const next = { ...item, item_name: value };
      const canAuto = !item.expense_type_id || item.type_auto;
      if (!canAuto) return next;
      const guess = guessExpenseType(value, lookup.expense_types);
      if (guess) return { ...next, expense_type_id: guess.id, expense_type_name: guess.name, type_auto: true };
      if (item.type_auto) return { ...next, expense_type_id: "", expense_type_name: "", type_auto: false };
      return next;
    }));
  }

  function toggleMic(field: "description") {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error("ไม่รองรับเสียงในเบราว์เซอร์นี้");
      return;
    }

    if (isListening && listeningField === field) {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      setIsListening(false);
      setListeningField(null);
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "th-TH";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => setIsListening(true);

    recognition.onend = () => {
      setIsListening(false);
      setListeningField(null);
      if (recognitionRef.current === recognition) recognitionRef.current = null;
    };

    recognition.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          const transcript = event.results[i][0].transcript;
          setForm(prev => ({ ...prev, description: (prev.description + " " + transcript).trim() }));
        }
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error !== "aborted") {
        toast.error(`ข้อผิดพลาด: ${event.error}`);
      }
    };

    recognitionRef.current = recognition;
    setListeningField(field);

    try {
      recognition.start();
    } catch (e) {
      console.error("Recognition start error:", e);
      toast.error("ไม่สามารถเริ่มฟังได้ กรุณาลองใหม่");
      recognitionRef.current = null;
      setListeningField(null);
    }
  }

  function resetForm() {
    const defaultRcId = lookup.root_causes.find((rc: any) => rc.is_default)?.id || "";
    setForm({
      ...INITIAL_FORM,
      caller_id: lookup.callers.find(c => c.name === "Call ขาเข้า")?.id || "",
      status: lookup.statuses.find((s: any) => s.is_default)?.name || "",
      priority: lookup.priorities.find((p: any) => p.is_default)?.code || "low",
      root_cause_id: defaultRcId,
      root_cause_ids: defaultRcId ? [defaultRcId] : [],
    });
    setActionItems(INITIAL_ACTION_ITEMS);
    setCostItems(INITIAL_COST_ITEMS); setOpenTypeRow(null); setCostSubmitTried(false);
  }

  async function handleEditRecent(id: string) {
    const { data, error } = await supabase.from("complaints").select("*").eq("id", id).single();
    if (error || !data) { toast.error("โหลดข้อมูลไม่สำเร็จ"); return; }
    setForm({
      complaint_number: data.complaint_number ?? "",
      complaint_date: data.complaint_date ?? "",
      company_id: data.company_id ?? "",
      branch_id: data.branch_id ?? "",
      product_group_id: data.product_group_id ?? "",
      category_id: data.category_id ?? "",
      problem_type_id: data.problem_type_id ?? "",
      problem_sub_type_id: data.problem_sub_type_id ?? "",
      caller_id: data.caller_id ?? "",
      description: data.description ?? "",
      status: data.status ?? "",
      priority: data.priority ?? "",
      root_cause_id: data.root_cause_id ?? "",
      root_cause_ids: Array.isArray((data as any).root_cause_ids) ? (data as any).root_cause_ids : (data.root_cause_id ? [data.root_cause_id] : []),
      call_count: String((data as any).call_count ?? 1),
    });
    // Load action items — fall back to old resolution field for legacy records
    if (data.action_items && Array.isArray(data.action_items) && data.action_items.length > 0) {
      setActionItems(data.action_items as ActionItem[]);
    } else if (data.resolution) {
      setActionItems([{ measure: data.resolution, responsible: "", due_date: data.resolved_at ?? "" }]);
    } else {
      setActionItems(INITIAL_ACTION_ITEMS);
    }
    // Load cost items
    if (data.cost_items && Array.isArray(data.cost_items) && data.cost_items.length > 0) {
      setCostItems(data.cost_items as CostItem[]);
    } else {
      setCostItems(INITIAL_COST_ITEMS);
    }
    setOpenTypeRow(null); setCostSubmitTried(false);
    setEditingId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function confirmDelete() {
    if (!deleteConfirmId) return;
    const { error } = await supabase.from("complaints").delete().eq("id", deleteConfirmId);
    setDeleteConfirmId(null);
    if (error) { toast.error(`ลบไม่สำเร็จ: ${error.message}`); return; }
    toast.success("ลบข้อร้องเรียนสำเร็จ");
    if (editingId === deleteConfirmId) {
      resetForm();
      setEditingId(null);
    }
    fetchRecent();
  }

  const filteredBranches = form.company_id
    ? lookup.branches.filter(b => b.company_id === form.company_id) : lookup.branches;
  const filteredCategories = lookup.categories;
  const filteredProblemTypes = form.category_id
    ? lookup.problem_types.filter(p => p.category_id === form.category_id) : lookup.problem_types;
  const filteredSubTypes = form.problem_type_id
    ? lookup.problem_sub_types.filter(s => s.problem_type_id === form.problem_type_id) : lookup.problem_sub_types;

  const totalCost = costItems.reduce((sum, c) => sum + (parseFloat(c.amount) || 0), 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const required: [string, string][] = [
      [form.complaint_number, "เลขที่เอกสาร"],
      [form.complaint_date, "วันที่"],
      [form.company_id, "บริษัท"],
      [form.product_group_id, "กลุ่มสินค้า"],
      [form.category_id, "หมวดหมู่"],
      [form.problem_type_id, "ประเภทปัญหา"],
      [form.problem_sub_type_id, "ประเภทปัญหาย่อย"],
      [form.caller_id, "ช่องทางการแจ้งปัญหา"],
      [form.status, "สถานะ"],
      [form.priority, "ความสำคัญ"],
      [form.root_cause_ids.length > 0 ? "ok" : "", "Root Cause Analysis"],
      [form.description, "รายละเอียด"],
    ];
    const missing = required.filter(([v]) => !v).map(([, label]) => label);
    const callCount = parseCallCount(form.call_count);
    if (callCount === null) missing.push(`จำนวน Call (จำนวนเต็ม 1–${MAX_CALL_COUNT})`);

    // Validate at least one action item with มาตรการ
    const hasAction = actionItems.some(a => a.measure.trim());
    if (!hasAction) missing.push("มาตรการ (กรุณากรอกอย่างน้อย 1 รายการ)");

    // Cost items: any non-blank row must have expense type + detail
    const filledCosts = costItems.filter(c => !isCostItemBlank(c));
    filledCosts.forEach(c => {
      const no = costItems.indexOf(c) + 1;
      if (!c.expense_type_id) missing.push(`ประเภทค่าใช้จ่าย (รายการที่ ${no})`);
      if (!c.item_name?.trim()) missing.push(`รายละเอียดค่าใช้จ่าย (รายการที่ ${no})`);
    });

    if (missing.length > 0) { setCostSubmitTried(true); toast.error(`กรุณากรอกข้อมูลให้ครบ: ${missing.join(", ")}`); return; }
    setSaving(true);
    try {
      // Derive resolved_at from the earliest action item due_date for SLA compatibility
      const firstDueDate = actionItems.find(a => a.due_date)?.due_date || null;
      // Derive resolution text for backward compat
      const resolutionText = actionItems.map(a => a.measure).filter(Boolean).join("; ") || null;

      const complaintDateObj = form.complaint_date ? new Date(form.complaint_date) : new Date();
      const payload: Record<string, any> = {
        complaint_number: form.complaint_number,
        complaint_date: form.complaint_date || null,
        description: form.description || null,
        status: form.status || null,
        priority: form.priority || null,
        root_cause_id: form.root_cause_ids.length > 0 ? form.root_cause_ids[0] : null,
        root_cause_ids: form.root_cause_ids,
        action_items: actionItems,
        cost_items: filledCosts.map(({ type_auto: _auto, ...c }) => ({ ...c, item_name: c.item_name.trim() })),
        resolution: resolutionText,
        resolved_at: firstDueDate,
        closed_case_month: complaintDateObj.getMonth() + 1,
        closed_case_year: complaintDateObj.getFullYear(),
      };
      if (form.company_id) payload.company_id = form.company_id;
      if (form.branch_id) payload.branch_id = form.branch_id;
      if (form.product_group_id) payload.product_group_id = form.product_group_id;
      if (form.category_id) payload.category_id = form.category_id;
      if (form.problem_type_id) payload.problem_type_id = form.problem_type_id;
      if (form.problem_sub_type_id) payload.problem_sub_type_id = form.problem_sub_type_id;
      if (form.caller_id) payload.caller_id = form.caller_id;
      // After a complaint is saved, only users with call_count_adjust may change its call count
      if (!editingId || canAdjustCallCount) payload.call_count = callCount;

      let error;
      if (editingId) {
        ({ error } = await supabase.from("complaints").update(payload as any).eq("id", editingId));
        if (!error) { toast.success("แก้ไขข้อร้องเรียนสำเร็จ"); setEditingId(null); }
      } else {
        if (user?.id) payload.created_by = user.id;
        ({ error } = await supabase.from("complaints").insert(payload as any));
        if (!error) toast.success("บันทึกข้อร้องเรียนสำเร็จ");
      }
      if (error) throw error;
      resetForm();
      fetchRecent();
    } catch (err: any) {
      toast.error(`เกิดข้อผิดพลาด: ${err.message}`);
    } finally { setSaving(false); }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <TopNavBar />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6">
        <div className="mb-6">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">บันทึกข้อร้องเรียน</h1>
          <p className="text-sm text-muted-foreground mt-1">กรอกข้อมูล Complaint ใหม่เข้าระบบ</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Form */}
          <div className="lg:col-span-2">
            <div className="glass-card relative p-6">
              <div className="flex items-center justify-between gap-2 mb-6">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: editingId ? "linear-gradient(135deg, hsl(38 92% 50%), hsl(25 95% 55%))" : "linear-gradient(135deg, hsl(210 100% 60%), hsl(270 80% 65%))" }}>
                    {editingId ? <Pencil className="h-4 w-4 text-white" /> : <Plus className="h-4 w-4 text-white" />}
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-foreground">{editingId ? "แก้ไขข้อร้องเรียน" : "ข้อมูลข้อร้องเรียน"}</h2>
                    <p className="text-xs text-muted-foreground">{editingId ? "แก้ไขรายละเอียด Complaint" : "กรอกรายละเอียดเพื่อบันทึก Complaint ใหม่"}</p>
                  </div>
                </div>
                {editingId && (
                  <Button variant="ghost" size="sm" className="text-muted-foreground gap-1.5" onClick={() => {
                    resetForm();
                    setEditingId(null);
                  }}>
                    <X className="h-4 w-4" /> ยกเลิกแก้ไข
                  </Button>
                )}
              </div>

              <form onSubmit={handleSubmit} className="space-y-0">

                {/* ─── Section 1: ข้อมูลพื้นฐาน ─── */}
                <div className="form-section">
                  <p className="form-section-title"><Building2 className="w-3.5 h-3.5" />ข้อมูลพื้นฐาน</p>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="complaint_number" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">เลขที่เอกสาร <span className="text-destructive">*</span></Label>
                        <Input id="complaint_number" placeholder="เช่น QAS.2.2025.09/001" value={form.complaint_number} onChange={e => setField("complaint_number", e.target.value)} required />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">วันที่ <span className="text-destructive">*</span></Label>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !form.complaint_date && "text-muted-foreground")}>
                              <CalendarIcon className="mr-2 h-4 w-4" />
                              {form.complaint_date ? format(new Date(form.complaint_date), "d MMMM yyyy", { locale: th }) : <span>เลือกวันที่</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar mode="single" selected={form.complaint_date ? new Date(form.complaint_date) : undefined} onSelect={(date) => setField("complaint_date", date ? format(date, "yyyy-MM-dd") : "")} initialFocus className="p-3 pointer-events-auto" />
                          </PopoverContent>
                        </Popover>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">บริษัท <span className="text-destructive">*</span></Label>
                        <Select value={form.company_id || "_none"} onValueChange={v => setField("company_id", v === "_none" ? "" : v)} disabled={isStaff}>
                          <SelectTrigger><SelectValue placeholder="เลือกบริษัท" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกบริษัท --</SelectItem>
                            {lookup.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">สาขา</Label>
                        <Select value={form.branch_id || "_none"} onValueChange={v => setField("branch_id", v === "_none" ? "" : v)} disabled={isStaff || (!!form.company_id && filteredBranches.length === 0)}>
                          <SelectTrigger><SelectValue placeholder={form.company_id && filteredBranches.length === 0 ? "ไม่มีสาขาสำหรับบริษัทนี้" : "เลือกสาขา"} /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกสาขา --</SelectItem>
                            {filteredBranches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ─── Section 2: การจำแนกประเภท ─── */}
                <div className="form-section">
                  <p className="form-section-title"><Tag className="w-3.5 h-3.5" />การจำแนกประเภท</p>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">กลุ่มสินค้า <span className="text-destructive">*</span></Label>
                        <Select value={form.product_group_id || "_none"} onValueChange={v => setField("product_group_id", v === "_none" ? "" : v)}>
                          <SelectTrigger><SelectValue placeholder="เลือกกลุ่มสินค้า" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกกลุ่มสินค้า --</SelectItem>
                            {lookup.product_groups.map(g => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">หมวดหมู่ <span className="text-destructive">*</span></Label>
                        <Select value={form.category_id || "_none"} onValueChange={v => setField("category_id", v === "_none" ? "" : v)}>
                          <SelectTrigger><SelectValue placeholder="เลือกหมวดหมู่" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกหมวดหมู่ --</SelectItem>
                            {filteredCategories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          ประเภทปัญหา <span className="text-destructive">*</span>
                          {!form.category_id && <span className="ml-1 text-muted-foreground/50 font-normal normal-case">(เลือกหมวดหมู่ก่อน)</span>}
                        </Label>
                        <Select value={form.problem_type_id || "_none"} onValueChange={v => setField("problem_type_id", v === "_none" ? "" : v)} disabled={!form.category_id}>
                          <SelectTrigger className={!form.category_id ? "opacity-50 cursor-not-allowed" : ""}><SelectValue placeholder="เลือกประเภทปัญหา" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกประเภทปัญหา --</SelectItem>
                            {filteredProblemTypes.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          ประเภทปัญหาย่อย <span className="text-destructive">*</span>
                          {!form.problem_type_id && <span className="ml-1 text-muted-foreground/50 font-normal normal-case">(เลือกประเภทก่อน)</span>}
                        </Label>
                        <Select value={form.problem_sub_type_id || "_none"} onValueChange={v => setField("problem_sub_type_id", v === "_none" ? "" : v)} disabled={!form.problem_type_id}>
                          <SelectTrigger className={!form.problem_type_id ? "opacity-50 cursor-not-allowed" : ""}><SelectValue placeholder="เลือกประเภทย่อย" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">-- เลือกประเภทย่อย --</SelectItem>
                            {filteredSubTypes.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ─── Section 3: ผู้แจ้งและสถานะ ─── */}
                <div className="form-section">
                  <p className="form-section-title"><UserCircle2 className="w-3.5 h-3.5" />ผู้แจ้งและสถานะ</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ช่องทางการแจ้งปัญหา <span className="text-destructive">*</span></Label>
                      <Select value={form.caller_id || "_none"} onValueChange={v => setField("caller_id", v === "_none" ? "" : v)}>
                        <SelectTrigger><SelectValue placeholder="เลือกช่องทาง" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_none">-- เลือกช่องทาง --</SelectItem>
                          {lookup.callers.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">สถานะ <span className="text-destructive">*</span></Label>
                      <Select value={form.status} onValueChange={v => setField("status", v)}>
                        <SelectTrigger><SelectValue placeholder="เลือกสถานะ" /></SelectTrigger>
                        <SelectContent>
                          {(lookup.statuses.length > 0 ? lookup.statuses : DEFAULT_STATUSES).map(s => <SelectItem key={s.id || s.value} value={s.name || s.value}>{s.name || s.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ความสำคัญ <span className="text-destructive">*</span></Label>
                      <Select value={form.priority} onValueChange={v => setField("priority", v)}>
                        <SelectTrigger><SelectValue placeholder="เลือกความสำคัญ" /></SelectTrigger>
                        <SelectContent>
                          {(lookup.priorities.length > 0 ? lookup.priorities : DEFAULT_PRIORITIES).map(p => <SelectItem key={p.id || p.value} value={p.code || p.value}>{p.name || p.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* ─── จำนวน Call (Phase 1) ─── */}
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-orange-400/40 bg-orange-500/10 px-4 py-3">
                    <Label htmlFor="call_count" className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-foreground">
                      จำนวน Call (ครั้ง) <span className="text-destructive">*</span>
                      <NewBadge className="ml-1" />
                    </Label>
                    <Input
                      id="call_count"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_CALL_COUNT}
                      step={1}
                      value={form.call_count}
                      onChange={e => setField("call_count", e.target.value.replace(/[^\d]/g, ""))}
                      onKeyDown={e => { if ([".", ",", "-", "+", "e", "E"].includes(e.key)) e.preventDefault(); }}
                      disabled={!!editingId && !canAdjustCallCount}
                      className="w-28 h-9 text-center font-semibold"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {editingId && !canAdjustCallCount
                        ? "แก้ไขจำนวน Call ภายหลังได้เฉพาะหัวหน้างาน/ผู้ดูแลระบบ"
                        : "จำนวนครั้งที่แจ้งปัญหาภายใต้เลขที่เอกสารนี้ (ค่าเริ่มต้น 1)"}
                    </p>
                  </div>
                </div>

                {/* ─── Section 4: รายละเอียด ─── */}
                <div className="form-section">
                  <p className="form-section-title"><FileText className="w-3.5 h-3.5" />รายละเอียด</p>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="description" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายละเอียด <span className="text-destructive">*</span></Label>
                        <Button type="button" size="sm" variant={listeningField === "description" ? "default" : "outline"} onClick={() => toggleMic("description")} className="gap-2 h-7 text-xs px-2.5">
                          {listeningField === "description" ? <><Mic className="h-3.5 w-3.5 animate-pulse" />กำลังฟัง...</> : <><MicOff className="h-3.5 w-3.5" />พูด</>}
                        </Button>
                      </div>
                      <Textarea id="description" placeholder="อธิบายรายละเอียดข้อร้องเรียน..." value={form.description} onChange={e => setField("description", e.target.value)} rows={3} />
                    </div>

                    <div className="space-y-3 p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-xl">
                      <Label className="text-sm font-semibold text-emerald-600 block">
                        Root Cause Analysis <span className="text-destructive">*</span>
                        <span className="text-xs font-normal text-muted-foreground ml-2">(เลือกได้มากกว่า 1 ข้อ)</span>
                      </Label>
                      <div className="flex flex-wrap gap-2.5 mt-2">
                        {lookup.root_causes.map(rc => {
                          const isSelected = form.root_cause_ids.includes(rc.id);
                          return (
                            <div
                              key={rc.id}
                              onClick={() => {
                                setForm(prev => {
                                  const ids = prev.root_cause_ids.includes(rc.id)
                                    ? prev.root_cause_ids.filter(id => id !== rc.id)
                                    : [...prev.root_cause_ids, rc.id];
                                  return { ...prev, root_cause_ids: ids, root_cause_id: ids[0] || "" };
                                });
                              }}
                              className={`flex items-center gap-2.5 cursor-pointer group px-3.5 py-2 rounded-lg border transition-all ${isSelected ? "bg-emerald-500/15 border-emerald-500/50" : "border-border/40 bg-background hover:border-emerald-400/50"}`}
                            >
                              <div className={`w-4.5 h-4.5 flex items-center justify-center border rounded transition-colors ${isSelected ? "bg-emerald-500 border-emerald-500" : "border-input bg-background group-hover:border-emerald-400"}`}>
                                {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                              </div>
                              <span className={`text-sm select-none ${isSelected ? "text-emerald-300 font-medium" : "text-foreground"}`}>{rc.name}</span>
                            </div>
                          );
                        })}
                      </div>
                      {form.root_cause_ids.length > 1 && (
                        <p className="text-xs text-emerald-400/70 mt-1">
                          เลือกแล้ว {form.root_cause_ids.length} สาเหตุ
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* ─── Section 5: มาตรการแก้ไข ─── */}
                <div className="form-section">
                  <p className="form-section-title"><CheckCircle2 className="w-3.5 h-3.5" />มาตรการแก้ไข</p>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        รายการมาตรการ <span className="text-destructive">*</span>
                      </Label>
                      <Button type="button" size="sm" variant="outline" onClick={addActionItem} className="gap-1.5 h-7 text-xs px-2.5">
                        <Plus className="h-3 w-3" />เพิ่มรายการ
                      </Button>
                    </div>

                    {actionItems.map((item, idx) => (
                      <div key={idx} className="p-3 bg-secondary/20 border border-border/40 rounded-xl space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground">รายการที่ {idx + 1}</span>
                          {actionItems.length > 1 && (
                            <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive" onClick={() => removeActionItem(idx)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="space-y-1 md:col-span-1">
                            <Label className="text-xs text-muted-foreground">มาตรการ <span className="text-destructive">*</span></Label>
                            <Input
                              value={item.measure}
                              onChange={e => updateActionItem(idx, "measure", e.target.value)}
                              placeholder="ระบุมาตรการแก้ไข..."
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">ผู้รับผิดชอบ</Label>
                            <Input
                              value={item.responsible}
                              onChange={e => updateActionItem(idx, "responsible", e.target.value)}
                              placeholder="ชื่อผู้รับผิดชอบ..."
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">กำหนดแล้วเสร็จ</Label>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className={cn("w-full justify-start text-left font-normal text-sm h-9", !item.due_date && "text-muted-foreground")}
                                >
                                  <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                                  {item.due_date ? format(new Date(item.due_date), "d MMM yyyy", { locale: th }) : <span>เลือกวันที่</span>}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                  mode="single"
                                  selected={item.due_date ? new Date(item.due_date) : undefined}
                                  onSelect={(date) => updateActionItem(idx, "due_date", date ? format(date, "yyyy-MM-dd") : "")}
                                  initialFocus
                                  className="p-3 pointer-events-auto"
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* ─── Section 6: ค่าใช้จ่ายที่เกิดขึ้น ─── */}
                <div className="form-section">
                  <p className="form-section-title"><Receipt className="w-3.5 h-3.5" />ค่าใช้จ่ายที่เกิดขึ้น</p>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายการค่าใช้จ่าย</Label>
                      <Button type="button" size="sm" variant="outline" onClick={addCostItem} className="gap-1.5 h-7 text-xs px-2.5">
                        <Plus className="h-3 w-3" />เพิ่มรายการ
                      </Button>
                    </div>

                    <div className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <span>พิมพ์รายละเอียด ระบบจะเลือกประเภทให้ (<span className="text-primary">✨</span>) — กดที่ประเภทเพื่อเปลี่ยน</span>
                    </div>

                    {costItems.map((item, idx) => {
                      const rowFilled = !isCostItemBlank(item);
                      const detailInvalid = costSubmitTried && rowFilled && !item.item_name.trim();
                      return (
                      <div key={idx} className="p-3 bg-secondary/20 border border-border/40 rounded-xl space-y-2.5">
                        <div className="flex flex-wrap sm:flex-nowrap items-end gap-3">
                          <div className="w-full sm:flex-1 min-w-0 space-y-1">
                            <Label className="text-xs text-muted-foreground">รายละเอียดค่าใช้จ่าย <span className="text-destructive">*</span></Label>
                            <Input
                              value={item.item_name}
                              onChange={e => updateCostDetail(idx, e.target.value)}
                              onBlur={() => {
                                if (item.item_name.trim() && !item.expense_type_id) setOpenTypeRow(idx);
                              }}
                              placeholder="พิมพ์รายละเอียด เช่น ส่ง Kerry, กระเช้าขอโทษลูกค้า..."
                              className={cn(detailInvalid && "border-destructive")}
                            />
                          </div>
                          <div className="flex-1 sm:flex-none sm:w-40 space-y-1">
                            <Label className="text-xs text-muted-foreground">จำนวนเงิน (บาท)</Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.amount}
                              onChange={e => updateCostItem(idx, "amount", e.target.value)}
                              placeholder="0.00"
                            />
                          </div>
                          {costItems.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-muted-foreground hover:text-destructive shrink-0"
                              onClick={() => { removeCostItem(idx); setOpenTypeRow(null); }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                        <ExpenseTypePicker
                          types={lookup.expense_types}
                          value={item.expense_type_id || ""}
                          isAuto={!!item.type_auto}
                          invalid={costSubmitTried && rowFilled && !item.expense_type_id}
                          noMatch={!!item.item_name.trim() && !item.expense_type_id}
                          open={openTypeRow === idx}
                          onOpenChange={o => setOpenTypeRow(o ? idx : null)}
                          onSelect={v => {
                            const name = lookup.expense_types.find(t => t.id === v)?.name || "";
                            setCostItems(prev => prev.map((c, i) => i === idx ? { ...c, expense_type_id: v, expense_type_name: name, type_auto: false } : c));
                          }}
                        />
                      </div>
                      );
                    })}

                    {totalCost > 0 && (
                      <div className="flex justify-end pt-2 border-t border-border/30">
                        <span className="text-sm font-semibold text-foreground">
                          รวมทั้งสิ้น: <span className="text-primary">{totalCost.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ─── Submit ─── */}
                <div className="pt-5 mt-1 border-t border-border/30">
                  <Button type="submit" disabled={saving} size="lg" className="w-full rounded-xl">
                    {saving ? (
                      <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />กำลังบันทึก...</span>
                    ) : editingId ? (
                      <span className="flex items-center gap-2"><Save className="h-4 w-4" />บันทึกการแก้ไข</span>
                    ) : (
                      <span className="flex items-center gap-2"><Save className="h-4 w-4" />บันทึกข้อร้องเรียน</span>
                    )}
                  </Button>
                </div>

              </form>
            </div>
          </div>

          {/* Recent complaints sidebar */}
          <div>
            <div className="glass-card relative p-5">
              <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                ข้อร้องเรียนล่าสุด
              </h3>
              <div className="space-y-3">
                {recentComplaints.length === 0 ? (
                  <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
                ) : (
                  recentComplaints.map((c: any) => (
                    <div key={c.id} className={`p-3 rounded-xl border border-border/50 space-y-1.5 transition-colors ${editingId === c.id ? 'bg-amber-500/10 border-amber-500/40' : 'bg-secondary/30 hover:bg-secondary/50'}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-medium text-foreground truncate">{c.complaint_number}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge variant={c.status === "ปิดผู้ผลิต" ? "default" : "secondary"} className="text-[10px]">
                            {c.status || '-'}
                          </Badge>
                          <Button
                            variant="ghost" size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-foreground"
                            onClick={() => handleEditRecent(c.id)}
                            title="แก้ไข"
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            onClick={() => setDeleteConfirmId(c.id)}
                            title="ลบ"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {c.complaint_date ? new Date(c.complaint_date).toLocaleDateString("th-TH") : "-"}
                        {c.problem_types?.name && ` · ${c.problem_types.name}`}
                      </div>
                      {c.problem_sub_types?.name && (
                        <div className="text-xs text-muted-foreground">{c.problem_sub_types.name}</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Delete confirmation dialog */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={open => { if (!open) setDeleteConfirmId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ยืนยันการลบ</AlertDialogTitle>
            <AlertDialogDescription>
              คุณต้องการลบข้อร้องเรียนนี้หรือไม่? การกระทำนี้ไม่สามารถย้อนกลับได้
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              ลบ
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
