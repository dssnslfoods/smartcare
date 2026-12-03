import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// สิทธิ์ของโมดูลร้องเรียนภายในตัดสินที่ฐานข้อมูล ไม่ได้มาจาก role/role_permissions
//   grv_am_recipient()     → เป็นผู้รับเรื่อง (เห็นเมนู "ร้องเรียนภายใน")
//   grv_am_module_admin()  → อยู่ในรายชื่อผู้ดูแลโมดูล (เห็นเมนู "ตั้งค่าร้องเรียนภายใน")
// cache ต่อผู้ใช้ไว้ เพื่อไม่ให้ nav ถามซ้ำทุกหน้า (เปลี่ยนสิทธิ์แล้วต้อง reload หน้า)

type Flag = "grv_am_recipient" | "grv_am_module_admin";
const cache = new Map<string, boolean>();

/** คืน null ระหว่างกำลังตรวจสอบ */
export function useGrievanceFlag(flag: Flag, userId: string | undefined): boolean | null {
  const key = userId ? `${flag}:${userId}` : "";
  const [value, setValue] = useState<boolean | null>(() => (key && cache.has(key) ? cache.get(key)! : null));

  useEffect(() => {
    if (!userId) { setValue(false); return; }
    if (cache.has(key)) { setValue(cache.get(key)!); return; }
    let cancelled = false;
    setValue(null);
    supabase.rpc(flag).then(({ data, error }) => {
      const v = !error && data === true;
      if (!error) cache.set(key, v);
      if (!cancelled) setValue(v);
    });
    return () => { cancelled = true; };
  }, [flag, key, userId]);

  return value;
}
