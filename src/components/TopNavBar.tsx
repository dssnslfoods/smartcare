import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart3, List, ClipboardPlus, Database, LogOut, Users, ShieldCheck, CalendarCheck, PhoneCall,
  MessageSquareLock, Settings2, Menu, ChevronDown, KeyRound, type LucideIcon,
} from "lucide-react";
import { useGrievanceFlag } from "@/components/grievance/access";
import { cn } from "@/lib/utils";
import logoImg from "@/assets/logo.png";
import { useAuth, Resource, AppRole } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import NewBadge from "@/components/NewBadge";

type NavItem = {
  path: string;
  label: string;
  icon: LucideIcon;
  resource?: Resource;
  roles?: AppRole[];
  /** ตัดสินจากฐานข้อมูล (grv_am_recipient / grv_am_module_admin) ไม่ใช่ role */
  grievanceRecipient?: boolean;
  grievanceAdmin?: boolean;
  isNew?: boolean;
  /** เมนูตั้งค่า/ผู้ดูแล: บนจอใหญ่รวมไว้ในปุ่ม "ตั้งค่า" เพื่อไม่ให้แถบเมนูล้น */
  admin?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Dashboard", icon: BarChart3, resource: "dashboard" },
  { path: "/complaints", label: "รายการ Complaint", icon: List, resource: "complaint_list" },
  { path: "/complaints/new", label: "บันทึกใหม่", icon: ClipboardPlus, resource: "complaint_form" },
  { path: "/close-case-adjust", label: "ปรับปรุงปิดเคส", icon: CalendarCheck, resource: "close_case_adjust" },
  { path: "/call-count-adjust", label: "จำนวน Call", icon: PhoneCall, resource: "call_count_adjust", isNew: true },
  { path: "/grievances", label: "ร้องเรียนภายใน", icon: MessageSquareLock, grievanceRecipient: true },
  { path: "/master-data", label: "Master Data", icon: Database, resource: "master_data", admin: true },
  { path: "/users", label: "จัดการผู้ใช้", icon: Users, resource: "user_management", admin: true },
  { path: "/permissions", label: "กำหนดสิทธิ์", icon: ShieldCheck, resource: "role_permissions", admin: true },
  { path: "/grievances/settings", label: "ตั้งค่าร้องเรียนภายใน", icon: Settings2, grievanceAdmin: true, admin: true },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "ผู้ดูแลระบบ",
  supervisor: "หัวหน้างาน",
  executive: "ผู้บริหาร",
  staff: "เจ้าหน้าที่",
};

function isActivePath(pathname: string, path: string) {
  return pathname === path;
}

export default function TopNavBar() {
  const location = useLocation();
  const { user, role, hasPermission, signOut } = useAuth();
  const isGrievanceRecipient = useGrievanceFlag("grv_am_recipient", user?.id) === true;
  const isGrievanceAdmin = useGrievanceFlag("grv_am_module_admin", user?.id) === true;
  const [open, setOpen] = useState(false);

  // ปิดเมนูมือถือเมื่อเปลี่ยนหน้า
  useEffect(() => { setOpen(false); }, [location.pathname]);

  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.grievanceRecipient) return isGrievanceRecipient;
    if (item.grievanceAdmin) return isGrievanceAdmin;
    if (item.roles) return role !== null && item.roles.includes(role);
    if (!item.resource) return true;
    return hasPermission(item.resource);
  });
  const mainItems = visibleItems.filter(i => !i.admin);
  const adminItems = visibleItems.filter(i => i.admin);
  const adminActive = adminItems.some(i => isActivePath(location.pathname, i.path));

  const linkClass = (active: boolean) => cn(
    "flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200 whitespace-nowrap",
    active
      ? "bg-primary/15 text-primary shadow-[0_0_12px_hsl(210_100%_60%/0.15)]"
      : "text-muted-foreground hover:text-foreground hover:bg-secondary/50",
  );

  return (
    <header className="glass-navbar sticky top-0 z-50">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 h-14 flex items-center justify-between gap-3">
        {/* Logo / Brand */}
        <Link to="/" className="flex items-center gap-2.5 group shrink-0">
          <img src={logoImg} alt="Smart Care" className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-contain" />
          <span className="text-sm font-bold tracking-wide text-foreground group-hover:text-primary transition-colors">
            Smart Care
          </span>
        </Link>

        {/* Navigation: จอใหญ่ (≥1280px) */}
        <nav className="hidden xl:flex items-center gap-1 min-w-0" aria-label="เมนูหลัก">
          {mainItems.map(item => (
            <Link key={item.path} to={item.path} className={linkClass(isActivePath(location.pathname, item.path))}>
              <item.icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
              {item.isNew && <NewBadge />}
            </Link>
          ))}
          {adminItems.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger className={cn(linkClass(adminActive), "outline-none")}>
                <Settings2 className="h-3.5 w-3.5 shrink-0" />
                <span>ตั้งค่า</span>
                <ChevronDown className="h-3 w-3 opacity-70" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[220px]">
                {adminItems.map(item => (
                  <DropdownMenuItem key={item.path} asChild>
                    <Link
                      to={item.path}
                      className={cn("flex items-center gap-2 cursor-pointer",
                        isActivePath(location.pathname, item.path) && "text-primary")}
                    >
                      <item.icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </nav>

        {/* User info & Logout */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {role && (
            <Badge variant="secondary" className="text-[10px] font-semibold tracking-wide uppercase hidden sm:inline-flex">
              {ROLE_LABELS[role] || role}
            </Badge>
          )}
          <span className="text-[11px] text-muted-foreground hidden 2xl:inline truncate max-w-[160px]">
            {user?.email}
          </span>
          <div className="w-px h-4 bg-border/50 mx-1 hidden xl:block" />
          <Button
            asChild variant="ghost" size="sm" title="เปลี่ยนรหัสผ่าน"
            className="hidden xl:inline-flex h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
          >
            <Link to="/change-password" aria-label="เปลี่ยนรหัสผ่าน"><KeyRound className="h-4 w-4" /></Link>
          </Button>
          <Button
            variant="ghost" size="sm" onClick={signOut} title="ออกจากระบบ" aria-label="ออกจากระบบ"
            className="hidden xl:inline-flex h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          >
            <LogOut className="h-4 w-4" />
          </Button>

          {/* Navigation: มือถือ / แท็บเล็ต / โน้ตบุ๊กจอเล็ก (<1280px) */}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="sm" className="xl:hidden h-10 w-10 p-0" aria-label="เปิดเมนู">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[85vw] max-w-xs p-0 flex flex-col">
              <SheetHeader className="px-5 pt-5 pb-3 border-b border-border/50 text-left">
                <SheetTitle className="text-base">เมนู</SheetTitle>
                <div className="space-y-1 pt-1">
                  <p className="text-xs text-muted-foreground break-all">{user?.email}</p>
                  {role && (
                    <Badge variant="secondary" className="text-[10px] font-semibold tracking-wide uppercase">
                      {ROLE_LABELS[role] || role}
                    </Badge>
                  )}
                </div>
              </SheetHeader>
              <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="เมนูหลัก">
                {mainItems.map(item => (
                  <MobileLink key={item.path} item={item} active={isActivePath(location.pathname, item.path)} />
                ))}
                {adminItems.length > 0 && (
                  <>
                    <p className="px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">ตั้งค่า</p>
                    {adminItems.map(item => (
                      <MobileLink key={item.path} item={item} active={isActivePath(location.pathname, item.path)} />
                    ))}
                  </>
                )}
              </nav>
              <div className="border-t border-border/50 px-3 py-3 space-y-1">
                <Link to="/change-password" className="flex items-center gap-3 px-3 py-3 rounded-xl text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/50">
                  <KeyRound className="h-4 w-4" />
                  เปลี่ยนรหัสผ่าน
                </Link>
                <button
                  type="button" onClick={signOut}
                  className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4" />
                  ออกจากระบบ
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

function MobileLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      to={item.path}
      className={cn(
        "flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium transition-colors",
        active ? "bg-primary/15 text-primary" : "text-foreground/80 hover:text-foreground hover:bg-secondary/50",
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      <span className="flex-1">{item.label}</span>
      {item.isNew && <NewBadge />}
    </Link>
  );
}
