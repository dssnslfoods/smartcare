-- ============================================================
-- โมดูลร้องเรียนภายใน: จำกัดผู้ดูแลโมดูลเป็นรายชื่อเฉพาะ
-- Date: 2026-11-27
--
-- เดิม: ทุกคนที่มีสิทธิ์ resource 'grievance_admin' (admin ทุกคนผ่านอัตโนมัติ) ตั้งค่าโมดูลได้
-- ใหม่: เฉพาะผู้ใช้ในตาราง grievance_module_admins เท่านั้น (ไม่ขึ้นกับ role)
--   * ตารางนี้แก้ผ่านแอปไม่ได้ (ไม่มี policy / ไม่มี RPC) — เพิ่ม/ลบได้เฉพาะผ่านฐานข้อมูลโดยตรง
--     เพื่อไม่ให้ admin คนอื่นเพิ่มตัวเองเข้ามาได้
--   * เริ่มต้น: arnon@def2design.com
-- ============================================================

BEGIN;

CREATE TABLE public.grievance_module_admins (
  user_id uuid PRIMARY KEY,
  added_at timestamptz NOT NULL DEFAULT now(),
  note text
);
ALTER TABLE public.grievance_module_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.grievance_module_admins FROM anon, authenticated;

INSERT INTO public.grievance_module_admins (user_id, note)
SELECT id, 'ผู้ดูแลโมดูลร้องเรียนภายใน (กำหนดโดยเจ้าของระบบ)'
FROM auth.users WHERE lower(email) = 'arnon@def2design.com'
ON CONFLICT (user_id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.grievance_module_admins) THEN
    RAISE EXCEPTION 'ไม่พบบัญชี arnon@def2design.com — ยกเลิก migration เพื่อไม่ให้ไม่มีผู้ดูแลโมดูล';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.grv_am_module_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_active_user()
     AND EXISTS (SELECT 1 FROM public.grievance_module_admins WHERE user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.grv_am_module_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grv_am_module_admin() TO authenticated;

-- ทุก admin RPC เรียก grv_require_admin() → เปลี่ยนเงื่อนไขที่จุดเดียว
CREATE OR REPLACE FUNCTION public.grv_require_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.grv_am_module_admin() THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์ตั้งค่าระบบร้องเรียนภายใน' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.grv_require_admin() FROM PUBLIC, anon, authenticated;

-- resource เดิมไม่ได้ใช้แล้ว
DELETE FROM public.role_permissions WHERE resource = 'grievance_admin';

COMMIT;
