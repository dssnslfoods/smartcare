-- ============================================================
-- Phase 0: ปิดช่องโหว่สิทธิ์ของระบบเดิม (ก่อนเปิดโมดูลร้องเรียนภายใน)
-- Date: 2026-11-27
--
-- ก่อนหน้านี้ทุกตารางหลักมี policy USING (true) แบบไม่ระบุ role
-- ทำให้ anon (ใครก็ได้ที่ถือ anon key ซึ่งอยู่ใน JS bundle) อ่าน/แก้/ลบได้
--
-- หลัง migration นี้:
--   * อ่านได้เฉพาะผู้ใช้ที่ login และมีแถวใน user_roles ที่ is_active = true
--   * เขียนได้ตามสิทธิ์ใน role_permissions (ตรงกับที่ UI ใช้อยู่)
--   * anon ไม่มีสิทธิ์บนตารางเหล่านี้เลย
--   * helper functions ตรวจ is_active
--   * ผู้ที่ไม่ใช่ admin ตั้ง/แก้ผู้ใช้ให้เป็น admin ไม่ได้
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1) Helper functions
-- ------------------------------------------------------------

-- ผู้ใช้ที่ login และบัญชียังใช้งานอยู่
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin' AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_supervisor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin', 'supervisor')
      AND is_active = true
  );
$$;

-- admin ผ่านทุก resource (ตรงกับ hasPermission() ฝั่ง client)
CREATE OR REPLACE FUNCTION public.has_resource_access(p_resource text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    LEFT JOIN public.role_permissions rp
      ON rp.role = ur.role::text AND rp.resource = p_resource
    WHERE ur.user_id = auth.uid()
      AND ur.is_active = true
      AND (ur.role::text = 'admin' OR rp.can_access = true)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_active_user() FROM anon;

-- ------------------------------------------------------------
-- 2) ลบ policy เดิมทั้งหมดของตารางหลัก แล้วสร้างใหม่
-- ------------------------------------------------------------
DO $$
DECLARE
  t text;
  p record;
  master_tables text[] := ARRAY[
    'companies','branches','product_groups','categories','problem_types',
    'problem_sub_types','callers','statuses','priorities','root_causes'
  ];
BEGIN
  -- ลบ policy เดิมของตาราง master + complaints
  FOR p IN
    SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (master_tables || ARRAY['complaints'])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.policyname, p.tablename);
  END LOOP;

  -- ตาราง master: อ่าน = ผู้ใช้ที่ active, เขียน = สิทธิ์ master_data
  FOREACH t IN ARRAY master_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);

    EXECUTE format($f$CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
                      USING (public.is_active_user())$f$, t || '_read', t);
    EXECUTE format($f$CREATE POLICY %I ON public.%I FOR INSERT TO authenticated
                      WITH CHECK (public.has_resource_access('master_data'))$f$, t || '_insert', t);
    EXECUTE format($f$CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated
                      USING (public.has_resource_access('master_data'))
                      WITH CHECK (public.has_resource_access('master_data'))$f$, t || '_update', t);
    EXECUTE format($f$CREATE POLICY %I ON public.%I FOR DELETE TO authenticated
                      USING (public.has_resource_access('master_data'))$f$, t || '_delete', t);
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 3) complaints
-- ------------------------------------------------------------
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.complaints FROM anon;

CREATE POLICY complaints_read ON public.complaints
  FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY complaints_insert ON public.complaints
  FOR INSERT TO authenticated
  WITH CHECK (public.has_resource_access('complaint_form'));

-- แก้ไขได้จากหน้า complaint form, ปรับวันปิดเคส และปรับจำนวน call
-- (trigger complaints_guard_call_count ยังคุมคอลัมน์ call_count อยู่เหมือนเดิม)
CREATE POLICY complaints_update ON public.complaints
  FOR UPDATE TO authenticated
  USING (
    public.has_resource_access('complaint_form')
    OR public.has_resource_access('close_case_adjust')
    OR public.has_resource_access('call_count_adjust')
  )
  WITH CHECK (
    public.has_resource_access('complaint_form')
    OR public.has_resource_access('close_case_adjust')
    OR public.has_resource_access('call_count_adjust')
  );

CREATE POLICY complaints_delete ON public.complaints
  FOR DELETE TO authenticated
  USING (public.has_resource_access('complaint_form'));

-- ------------------------------------------------------------
-- 4) expense_types: อ่านเฉพาะผู้ใช้ที่ active
-- ------------------------------------------------------------
REVOKE ALL ON public.expense_types FROM anon;
DROP POLICY IF EXISTS expense_types_read ON public.expense_types;
CREATE POLICY expense_types_read ON public.expense_types
  FOR SELECT TO authenticated
  USING (public.is_active_user());

-- ------------------------------------------------------------
-- 5) user_roles: เลิกให้ทุกคนอ่านรายชื่อพนักงาน
-- ------------------------------------------------------------
REVOKE ALL ON public.user_roles FROM anon;
DROP POLICY IF EXISTS allow_read_user_roles ON public.user_roles;
DROP POLICY IF EXISTS user_mgmt_read_user_roles ON public.user_roles;
DROP POLICY IF EXISTS user_mgmt_insert_user_roles ON public.user_roles;
DROP POLICY IF EXISTS user_mgmt_update_user_roles ON public.user_roles;
DROP POLICY IF EXISTS user_mgmt_delete_user_roles ON public.user_roles;
-- policy "Users can read own role" (user_id = auth.uid()) ยังคงไว้ สำหรับ AuthContext

CREATE POLICY user_mgmt_read_user_roles ON public.user_roles
  FOR SELECT TO authenticated
  USING (public.has_resource_access('user_management'));

-- ผู้ที่ไม่ใช่ admin สร้าง/แก้/ลบแถวของ admin ไม่ได้ และตั้งใครเป็น admin ไม่ได้
CREATE POLICY user_mgmt_insert_user_roles ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_resource_access('user_management')
    AND (role <> 'admin' OR public.is_admin())
  );

CREATE POLICY user_mgmt_update_user_roles ON public.user_roles
  FOR UPDATE TO authenticated
  USING (
    public.has_resource_access('user_management')
    AND (role <> 'admin' OR public.is_admin())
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
  );

-- ------------------------------------------------------------
-- 6) role_permissions: ใช้ is_admin() ที่ตรวจ is_active แล้ว
-- ------------------------------------------------------------
REVOKE ALL ON public.role_permissions FROM anon;
DROP POLICY IF EXISTS allow_read_role_permissions ON public.role_permissions;
DROP POLICY IF EXISTS allow_admin_insert_role_permissions ON public.role_permissions;
DROP POLICY IF EXISTS allow_admin_update_role_permissions ON public.role_permissions;
DROP POLICY IF EXISTS allow_admin_delete_role_permissions ON public.role_permissions;

CREATE POLICY allow_read_role_permissions ON public.role_permissions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY allow_admin_insert_role_permissions ON public.role_permissions
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY allow_admin_update_role_permissions ON public.role_permissions
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY allow_admin_delete_role_permissions ON public.role_permissions
  FOR DELETE TO authenticated USING (public.is_admin());

COMMIT;
