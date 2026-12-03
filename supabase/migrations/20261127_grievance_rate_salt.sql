-- ============================================================
-- โมดูลร้องเรียนภายใน: salt สำหรับ hash IP ใน rate limit
-- Date: 2026-11-27
--
-- เก็บ salt สุ่มไว้ใน Supabase Vault (ไม่ต้องตั้งเป็น Edge Function secret)
-- edge function grievance-public อ่านผ่าน RPC grv_rate_salt() ด้วย service role แล้ว hash IP เอง
-- IP จริงจึงไม่ถูกส่งเข้าฐานข้อมูลเลย
-- ============================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'grievance_rate_salt') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'grievance_rate_salt',
      'Salt for hashing client IPs in grievance rate limiting'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.grv_rate_salt()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'grievance_rate_salt';
$$;

REVOKE ALL ON FUNCTION public.grv_rate_salt() FROM PUBLIC, anon, authenticated;

COMMIT;
