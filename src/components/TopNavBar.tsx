import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BarChart3, List, ClipboardPlus, Database, LogOut, Users, ShieldCheck, CalendarCheck, PhoneCall, MessageSquareLock, Settings2, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import logoImg from "@/assets/logo.png";
import { useAuth, Resource, AppRole } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import NewBadge from "@/components/NewBadge";

// grievanceRecipient: shown only when grv_am_recipient() is true (not role/resource based)
const NAV_ITEMS: { path: string; label: string; icon: LucideIcon; resource?: Resource; roles?: AppRole[]; grievanceRecipient?: boolean; isNew?: boolean }[] = [
  { path: "/", label: "Dashboard", icon: BarChart3, resource: "dashboard" },
  { path: "/complaints", label: "รายการ Complaint", icon: List, resource: "complaint_list" },
  { path: "/complaints/new", label: "บันทึกใหม่", icon: ClipboardPlus, resource: "complaint_form" },
  { path: "/close-case-adjust", label: "ปรับปรุงปิดเคส", icon: CalendarCheck, resource: "close_case_adjust" },
  { path: "/call-count-adjust", label: "จำนวน Call", icon: PhoneCall, resource: "call_count_adjust", isNew: true },
  { path: "/master-data", label: "Master Data", icon: Database, resource: "master_data" },
  { path: "/users", label: "จัดการผู้ใช้", icon: Users, resource: "user_management" },
  { path: "/permissions", label: "กำหนดสิทธิ์", icon: ShieldCheck, resource: "role_permissions" },
  { path: "/grievances", label: "ร้องเรียนภายใน", icon: MessageSquareLock, grievanceRecipient: true },
  { path: "/grievances/settings", label: "ตั้งค่าร้องเรียนภายใน", icon: Settings2, resource: "grievance_admin" },
];

// Cache grv_am_recipient() per user so the nav doesn't re-query on every page.
let recipientCache: { userId: string; value: boolean } | null = null;

function useIsGrievanceRecipient(userId: string | undefined): boolean {
  const [value, setValue] = useState(() => (userId && recipientCache?.userId === userId ? recipientCache.value : false));
  useEffect(() => {
    if (!userId) { setValue(false); return; }
    if (recipientCache?.userId === userId) { setValue(recipientCache.value); return; }
    let cancelled = false;
    supabase.rpc("grv_am_recipient").then(({ data, error }) => {
      const v = !error && data === true;
      if (!error) recipientCache = { userId, value: v };
      if (!cancelled) setValue(v);
    });
    return () => { cancelled = true; };
  }, [userId]);
  return value;
}

const ROLE_LABELS: Record<string, string> = {
  admin: "ผู้ดูแลระบบ",
  supervisor: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  staff: "เจ้าหน้าที่",
};

export default function TopNavBar() {
  const location = useLocation();
  const { user, role, hasPermission, signOut } = useAuth();
  const isGrievanceRecipient = useIsGrievanceRecipient(user?.id);

  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.grievanceRecipient) return isGrievanceRecipient;
    if (item.roles) return role !== null && item.roles.includes(role);
    if (!item.resource) return true;
    return hasPermission(item.resource);
  });

  return (
    <header className="glass-navbar sticky top-0 z-50">
      <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between">
        {/* Logo / Brand */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <img src={logoImg} alt="Smart Care" className="w-10 h-10 rounded-xl object-contain" />
            <span className="text-sm font-bold tracking-wide text-foreground group-hover:text-primary transition-colors">
              Smart Care
            </span>
          </Link>

        {/* Navigation */}
        <nav className="flex items-center gap-1">
          {visibleItems.map(item => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all duration-200",
                  isActive
                    ? "bg-primary/15 text-primary shadow-[0_0_12px_hsl(210_100%_60%/0.15)]"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{item.label}</span>
                {item.isNew && <NewBadge />}
              </Link>
            );
          })}
        </nav>

        {/* User info & Logout */}
        <div className="flex items-center gap-2">
          {role && (
            <Badge variant="secondary" className="text-[10px] font-semibold tracking-wide uppercase hidden sm:inline-flex">
              {ROLE_LABELS[role] || role}
            </Badge>
          )}
          <span className="text-[11px] text-muted-foreground hidden lg:inline truncate max-w-[140px]">
            {user?.email}
          </span>
          <div className="w-px h-4 bg-border/50 mx-1 hidden sm:block" />
          <Button variant="ghost" size="sm" onClick={signOut} title="ออกจากระบบ" className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
