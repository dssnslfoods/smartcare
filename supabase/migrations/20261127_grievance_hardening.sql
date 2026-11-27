-- ============================================================
-- โมดูลร้องเรียนภายใน: ปิดจุดที่ security review พบ
-- Date: 2026-11-27
--
-- 1) (High) admin เรียก grv_admin_set_recipients ตรงจาก client ได้ → ตั้งตัวเองเป็นผู้รับ
--    โดยไม่มีแจ้งเตือน LINE  ⇒ เปิดให้เรียกได้เฉพาะ service role ผ่าน edge function
--    grievance-admin (ซึ่งยืนยันตัวผู้เรียกแล้วส่งเตือนเสมอ)
-- 2) (Medium) ผู้มีสิทธิ์ user_management (เช่น supervisor) ปิด/ลบ/แก้บัญชีผู้รับเรื่องได้
--    ทำให้ผู้รับเสียสิทธิ์หรือช่องทางหายจากฟอร์ม ⇒ เฉพาะ admin เท่านั้นที่แก้บัญชีผู้รับเรื่องได้
-- 3) (Medium) เวลาละเอียดของการกระทำฝั่งผู้ร้องถูกเก็บใน audit/access
--    ⇒ ตัดเหลือระดับวัน (เวลาไทย) ด้วย trigger
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1) set recipients: service role เท่านั้น
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_admin_set_recipients_as(
  p_actor uuid, p_channel_id uuid, p_primary uuid[], p_backup uuid[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF p_actor IS NULL THEN
    RAISE EXCEPTION 'missing actor' USING ERRCODE = '42501';
  END IF;
  -- ให้ auth.uid() ภายในธุรกรรมนี้เป็นผู้เรียกจริง เพื่อให้ตรวจสิทธิ์ admin และบันทึก audit ถูกคน
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
  RETURN public.grv_admin_set_recipients(p_channel_id, p_primary, p_backup);
END $$;

REVOKE ALL ON FUNCTION public.grv_admin_set_recipients(uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grv_admin_set_recipients_as(uuid, uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 2) บัญชีผู้รับเรื่อง: แก้/ปิด/ลบได้เฉพาะ admin
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_is_recipient(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.grievance_channel_recipients WHERE user_id = p_user);
$$;
REVOKE ALL ON FUNCTION public.grv_is_recipient(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grv_is_recipient(uuid) TO authenticated;

DROP POLICY IF EXISTS user_mgmt_update_user_roles ON public.user_roles;
DROP POLICY IF EXISTS user_mgmt_delete_user_roles ON public.user_roles;

CREATE POLICY user_mgmt_update_user_roles ON public.user_roles
  FOR UPDATE TO authenticated
  USING (
    public.has_resource_access('user_management')
    AND (role <> 'admin' OR public.is_admin())
    AND (public.is_admin() OR NOT public.grv_is_recipient(user_id))
  )
  WITH CHECK (
    public.has_resource_access('user_management')
    AND (role <> 'admin' OR public.is_admin())
  );

CREATE POLICY user_mgmt_delete_user_roles ON public.user_roles
  FOR DELETE TO authenticated
  USING (
    public.has_resource_access('user_management')
    AND (role <> 'admin' OR public.is_admin())
    AND (public.is_admin() OR NOT public.grv_is_recipient(user_id))
  );

-- ------------------------------------------------------------
-- 3) ตัดเวลาเหลือระดับวันสำหรับเหตุการณ์ฝั่งผู้ร้อง
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_day_start()
RETURNS timestamptz LANGUAGE sql STABLE
AS $$ SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok' $$;

CREATE OR REPLACE FUNCTION public.grv_coarsen_audit_time()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action IN ('submitted', 'reporter_reply') THEN
    NEW.created_at := public.grv_day_start();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.grv_coarsen_access_time()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.granted_at := public.grv_day_start();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS grv_audit_coarsen ON public.grievance_audit_log;
CREATE TRIGGER grv_audit_coarsen BEFORE INSERT ON public.grievance_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.grv_coarsen_audit_time();

DROP TRIGGER IF EXISTS grv_access_coarsen ON public.grievance_access;
CREATE TRIGGER grv_access_coarsen BEFORE INSERT ON public.grievance_access
  FOR EACH ROW EXECUTE FUNCTION public.grv_coarsen_access_time();

REVOKE ALL ON FUNCTION public.grv_day_start() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grv_coarsen_audit_time() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grv_coarsen_access_time() FROM PUBLIC, anon, authenticated;

COMMIT;
