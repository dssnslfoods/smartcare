-- ============================================================
-- โมดูลร้องเรียนภายใน (Internal Grievance) — MVP
-- Date: 2026-11-27
--
-- หลักการ
--   * ไม่มีตารางใดให้ client อ่าน/เขียนตรง (RLS เปิด แต่ไม่มี policy)
--     ทุกอย่างผ่าน RPC แบบ SECURITY DEFINER ที่ตรวจสิทธิ์เอง
--   * ฟอร์มสาธารณะ (ไม่ login) เรียกผ่าน edge function grievance-public
--     ซึ่งใช้ service role เรียก RPC กลุ่ม grv_public_* เท่านั้น
--   * เนื้อหาและข้อมูลผู้ร้องเข้ารหัสด้วย pgp_sym_encrypt
--     key เก็บใน Supabase Vault (secret ชื่อ grievance_key)
--   * เรื่องแบบไม่เปิดเผยตัวตนไม่เก็บข้อมูลระบุตัวตนเลย
--   * เวลาเกี่ยวกับผู้ร้องเก็บแค่ระดับวัน
--   * admin ตั้งค่าช่องทาง/ผู้รับ/QR ได้ แต่ไม่มี RPC ใดคืนเนื้อหาให้ admin
--     ผู้รับเห็นเฉพาะเรื่องที่เข้ามาหลังได้รับมอบหมาย
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 0) Encryption key ใน Vault (สร้างครั้งเดียว)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'grievance_key') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'base64'),
      'grievance_key',
      'Encryption key for internal grievance module'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.grv_enc(p text)
RETURNS bytea LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions
AS $$
  SELECT CASE WHEN p IS NULL OR btrim(p) = '' THEN NULL
    ELSE extensions.pgp_sym_encrypt(p,
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'grievance_key'))
  END;
$$;

CREATE OR REPLACE FUNCTION public.grv_dec(p bytea)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions
AS $$
  SELECT CASE WHEN p IS NULL THEN NULL
    ELSE extensions.pgp_sym_decrypt(p,
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'grievance_key'))
  END;
$$;

REVOKE ALL ON FUNCTION public.grv_enc(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grv_dec(bytea) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 1) Tables
-- ------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.grievance_ref_seq;

-- QR ของแต่ละบริษัท
CREATE TABLE public.grievance_intake_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  token text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

-- ช่องทาง "ส่งถึง" (company_id NULL = ใช้ได้ทุกบริษัทในเครือ)
CREATE TABLE public.grievance_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id),
  name_th text NOT NULL,
  name_en text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.grievance_channel_recipients (
  channel_id uuid NOT NULL REFERENCES public.grievance_channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  is_backup boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE public.grievances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_no text NOT NULL UNIQUE,
  company_id uuid NOT NULL REFERENCES public.companies(id),
  channel_id uuid NOT NULL REFERENCES public.grievance_channels(id),
  language text NOT NULL CHECK (language IN ('th','en')),
  is_anonymous boolean NOT NULL,
  subject_enc bytea NOT NULL,
  body_enc bytea NOT NULL,
  accused_enc bytea,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','acknowledged','investigating','resolved','closed','rejected')),
  consent_version text NOT NULL,
  consent_lang text NOT NULL CHECK (consent_lang IN ('th','en')),
  tracking_hash text NOT NULL,
  submitted_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date,
  updated_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date
);

-- ข้อมูลผู้ร้อง เฉพาะกรณีเปิดเผยตัวตน (ข้อมูลที่ผู้ร้องกรอกเอง ไม่ได้ยืนยัน)
CREATE TABLE public.grievance_reporters (
  grievance_id uuid PRIMARY KEY REFERENCES public.grievances(id) ON DELETE CASCADE,
  name_enc bytea NOT NULL,
  employee_code_enc bytea,
  department_enc bytea,
  phone_enc bytea
);

-- ใครเปิดเรื่องไหนได้ (แหล่งเดียวที่ใช้ตัดสินสิทธิ์อ่าน)
CREATE TABLE public.grievance_access (
  grievance_id uuid NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('primary','backup')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  first_opened_at timestamptz,
  PRIMARY KEY (grievance_id, user_id)
);

CREATE TABLE public.grievance_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grievance_id uuid NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  sender_side text NOT NULL CHECK (sender_side IN ('reporter','recipient')),
  sender_user_id uuid,
  body_enc bytea NOT NULL,
  created_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date,
  CHECK (sender_side = 'recipient' OR sender_user_id IS NULL)
);

-- append-only
CREATE TABLE public.grievance_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grievance_id uuid REFERENCES public.grievances(id) ON DELETE CASCADE,
  channel_id uuid,
  actor_user_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.grievance_line_links (
  user_id uuid PRIMARY KEY,
  line_user_id text NOT NULL UNIQUE,
  linked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.grievance_line_link_codes (
  code text PRIMARY KEY,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL
);

-- จำกัดจำนวนการส่งต่อวัน (key = hash ของ IP + salt รายวัน ไม่เก็บ IP จริง)
CREATE TABLE public.grievance_rate_limits (
  key_hash text NOT NULL,
  day date NOT NULL,
  hits int NOT NULL DEFAULT 0,
  PRIMARY KEY (key_hash, day)
);

CREATE INDEX ON public.grievances (company_id);
CREATE INDEX ON public.grievance_access (user_id);
CREATE INDEX ON public.grievance_messages (grievance_id, id);
CREATE INDEX ON public.grievance_audit_log (grievance_id);
CREATE INDEX ON public.grievance_audit_log (channel_id);

-- RLS เปิด ไม่มี policy = client เข้าถึงไม่ได้เลย
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'grievance_intake_points','grievance_channels','grievance_channel_recipients',
    'grievances','grievance_reporters','grievance_access','grievance_messages',
    'grievance_audit_log','grievance_line_links','grievance_line_link_codes',
    'grievance_rate_limits'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.grievance_ref_seq FROM anon, authenticated;

-- audit log ห้ามแก้/ลบ แม้ผ่าน function
CREATE OR REPLACE FUNCTION public.grv_audit_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'grievance_audit_log is append-only';
END $$;
CREATE TRIGGER grv_audit_no_update BEFORE UPDATE OR DELETE ON public.grievance_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.grv_audit_immutable();

-- ------------------------------------------------------------
-- 2) Permission resource สำหรับหน้าตั้งค่า (admin ผ่านอยู่แล้ว)
-- ------------------------------------------------------------
INSERT INTO public.role_permissions (role, resource, can_access) VALUES
  ('admin', 'grievance_admin', true),
  ('supervisor', 'grievance_admin', false),
  ('executive', 'grievance_admin', false),
  ('staff', 'grievance_admin', false)
ON CONFLICT (role, resource) DO NOTHING;

-- ------------------------------------------------------------
-- 3) Internal helpers
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_today()
RETURNS date LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Bangkok')::date $$;

CREATE OR REPLACE FUNCTION public.grv_hash(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, extensions
AS $$ SELECT encode(extensions.digest(p, 'sha256'), 'hex') $$;

CREATE OR REPLACE FUNCTION public.grv_random_code(p_len int)
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = public, extensions
AS $$
DECLARE
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(p_len);
  out text := '';
  i int;
BEGIN
  FOR i IN 0 .. p_len - 1 LOOP
    out := out || substr(alphabet, (get_byte(b, i) % length(alphabet)) + 1, 1);
  END LOOP;
  RETURN out;
END $$;

-- ผู้ใช้ปัจจุบันเปิดเรื่องนี้ได้หรือไม่
CREATE OR REPLACE FUNCTION public.grv_can_access(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_active_user() AND EXISTS (
    SELECT 1 FROM public.grievance_access WHERE grievance_id = p_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.grv_require_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.has_resource_access('grievance_admin') THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์ตั้งค่าระบบร้องเรียนภายใน' USING ERRCODE = '42501';
  END IF;
END $$;

-- LINE userId ของผู้รับที่มีสิทธิ์ในเรื่องนั้น (ใช้ส่งแจ้งเตือน)
CREATE OR REPLACE FUNCTION public.grv_notify_targets(p_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT coalesce(array_agg(l.line_user_id), '{}')
  FROM public.grievance_access a
  JOIN public.grievance_line_links l ON l.user_id = a.user_id
  JOIN public.user_roles ur ON ur.user_id = a.user_id AND ur.is_active
  WHERE a.grievance_id = p_id;
$$;

-- ------------------------------------------------------------
-- 4) Public RPCs (เรียกได้เฉพาะ service role ผ่าน edge function)
-- ------------------------------------------------------------

-- ข้อมูลหน้าแรกของ QR: ชื่อบริษัท + ช่องทางที่มีผู้รับ active
CREATE OR REPLACE FUNCTION public.grv_public_intake(p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_company uuid;
  v_name text;
BEGIN
  SELECT ip.company_id, c.name INTO v_company, v_name
  FROM public.grievance_intake_points ip JOIN public.companies c ON c.id = ip.company_id
  WHERE ip.token = p_token AND ip.is_active;
  IF v_company IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_qr');
  END IF;
  RETURN jsonb_build_object(
    'ok', true,
    'company_name', v_name,
    'channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'name_th', ch.name_th, 'name_en', ch.name_en)
                       ORDER BY ch.sort_order, ch.name_th)
      FROM public.grievance_channels ch
      WHERE ch.is_active
        AND (ch.company_id = v_company OR ch.company_id IS NULL)
        AND EXISTS (
          SELECT 1 FROM public.grievance_channel_recipients r
          JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
          WHERE r.channel_id = ch.id)
    ), '[]'::jsonb)
  );
END $$;

-- นับการส่ง: คืน true ถ้ายังไม่เกิน p_max ต่อวัน
CREATE OR REPLACE FUNCTION public.grv_public_rate_hit(p_key_hash text, p_max int)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_hits int;
BEGIN
  DELETE FROM public.grievance_rate_limits WHERE day < public.grv_today() - 1;
  INSERT INTO public.grievance_rate_limits (key_hash, day, hits)
  VALUES (p_key_hash, public.grv_today(), 1)
  ON CONFLICT (key_hash, day) DO UPDATE SET hits = grievance_rate_limits.hits + 1
  RETURNING hits INTO v_hits;
  RETURN v_hits <= p_max;
END $$;

CREATE OR REPLACE FUNCTION public.grv_public_submit(
  p_token text,
  p_channel_id uuid,
  p_language text,
  p_consent_version text,
  p_is_anonymous boolean,
  p_subject text,
  p_body text,
  p_accused text DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_employee_code text DEFAULT NULL,
  p_department text DEFAULT NULL,
  p_phone text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_company uuid;
  v_id uuid;
  v_ref text;
  v_code text;
  v_n int;
BEGIN
  SELECT company_id INTO v_company FROM public.grievance_intake_points
  WHERE token = p_token AND is_active;
  IF v_company IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_qr');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.grievance_channels
    WHERE id = p_channel_id AND is_active AND (company_id = v_company OR company_id IS NULL)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_channel');
  END IF;

  IF p_language NOT IN ('th','en') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_language');
  END IF;
  IF coalesce(length(btrim(p_subject)), 0) NOT BETWEEN 3 AND 200
     OR coalesce(length(btrim(p_body)), 0) NOT BETWEEN 10 AND 10000
     OR length(coalesce(p_accused, '')) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_input');
  END IF;
  IF NOT p_is_anonymous AND coalesce(length(btrim(p_name)), 0) NOT BETWEEN 2 AND 200 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'name_required');
  END IF;

  v_code := public.grv_random_code(12);
  v_ref := 'GRV-' || to_char(now() AT TIME ZONE 'Asia/Bangkok', 'YYMM') || '-'
           || lpad(nextval('public.grievance_ref_seq')::text, 5, '0');

  INSERT INTO public.grievances (
    ref_no, company_id, channel_id, language, is_anonymous,
    subject_enc, body_enc, accused_enc, consent_version, consent_lang, tracking_hash)
  VALUES (
    v_ref, v_company, p_channel_id, p_language, p_is_anonymous,
    public.grv_enc(btrim(p_subject)), public.grv_enc(btrim(p_body)), public.grv_enc(p_accused),
    p_consent_version, p_language, public.grv_hash(v_code))
  RETURNING id INTO v_id;

  IF NOT p_is_anonymous THEN
    INSERT INTO public.grievance_reporters (grievance_id, name_enc, employee_code_enc, department_enc, phone_enc)
    VALUES (v_id, public.grv_enc(btrim(p_name)), public.grv_enc(p_employee_code),
            public.grv_enc(p_department), public.grv_enc(p_phone));
  END IF;

  -- ผู้รับหลักที่ active; ถ้าไม่มีเลยใช้ผู้รับสำรอง
  INSERT INTO public.grievance_access (grievance_id, user_id, reason)
  SELECT v_id, r.user_id, 'primary'
  FROM public.grievance_channel_recipients r
  JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
  WHERE r.channel_id = p_channel_id AND NOT r.is_backup;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  IF v_n = 0 THEN
    INSERT INTO public.grievance_access (grievance_id, user_id, reason)
    SELECT v_id, r.user_id, 'backup'
    FROM public.grievance_channel_recipients r
    JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
    WHERE r.channel_id = p_channel_id AND r.is_backup;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;

  IF v_n = 0 THEN
    RAISE EXCEPTION 'no_active_recipient';  -- rollback ทั้งเรื่อง ไม่ให้เรื่องหาย
  END IF;

  INSERT INTO public.grievance_audit_log (grievance_id, channel_id, action, detail)
  VALUES (v_id, p_channel_id, 'submitted', jsonb_build_object('recipients', v_n));

  RETURN jsonb_build_object(
    'ok', true, 'id', v_id, 'ref_no', v_ref, 'tracking_code', v_code,
    'notify', public.grv_notify_targets(v_id));
END $$;

-- ตรวจเลขเรื่อง + รหัสติดตาม คืน id ถ้าถูกต้อง
CREATE OR REPLACE FUNCTION public.grv_public_auth(p_ref text, p_code text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id FROM public.grievances
  WHERE ref_no = upper(btrim(p_ref))
    AND tracking_hash = public.grv_hash(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')));
$$;

CREATE OR REPLACE FUNCTION public.grv_public_track(p_ref text, p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid := public.grv_public_auth(p_ref, p_code);
  g public.grievances;
BEGIN
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  SELECT * INTO g FROM public.grievances WHERE id = v_id;
  RETURN jsonb_build_object(
    'ok', true,
    'ref_no', g.ref_no,
    'status', g.status,
    'language', g.language,
    'submitted_on', g.submitted_on,
    'updated_on', g.updated_on,
    'subject', public.grv_dec(g.subject_enc),
    'body', public.grv_dec(g.body_enc),
    'channel', (SELECT jsonb_build_object('name_th', name_th, 'name_en', name_en)
                FROM public.grievance_channels WHERE id = g.channel_id),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'side', m.sender_side, 'body', public.grv_dec(m.body_enc), 'created_on', m.created_on)
             ORDER BY m.id)
      FROM public.grievance_messages m WHERE m.grievance_id = v_id), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.grv_public_reply(p_ref text, p_code text, p_body text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid := public.grv_public_auth(p_ref, p_code);
  v_status text;
BEGIN
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  SELECT status INTO v_status FROM public.grievances WHERE id = v_id;
  IF v_status IN ('closed','rejected') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'closed');
  END IF;
  IF coalesce(length(btrim(p_body)), 0) NOT BETWEEN 1 AND 5000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_input');
  END IF;

  INSERT INTO public.grievance_messages (grievance_id, sender_side, body_enc)
  VALUES (v_id, 'reporter', public.grv_enc(btrim(p_body)));
  UPDATE public.grievances SET updated_on = public.grv_today() WHERE id = v_id;
  INSERT INTO public.grievance_audit_log (grievance_id, action) VALUES (v_id, 'reporter_reply');

  RETURN jsonb_build_object('ok', true,
    'ref_no', (SELECT ref_no FROM public.grievances WHERE id = v_id),
    'notify', public.grv_notify_targets(v_id));
END $$;

-- ------------------------------------------------------------
-- 5) RPCs สำหรับผู้รับเรื่อง (login)
-- ------------------------------------------------------------

-- ผู้ใช้นี้เป็นผู้รับเรื่องหรือไม่ (ใช้แสดงเมนู)
CREATE OR REPLACE FUNCTION public.grv_am_recipient()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_active_user() AND (
    EXISTS (SELECT 1 FROM public.grievance_channel_recipients WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.grievance_access WHERE user_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.grv_inbox()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(s.r ORDER BY (s.r->>'ref_no') DESC)
    FROM (
      SELECT jsonb_build_object(
        'id', g.id,
        'ref_no', g.ref_no,
        'company_name', c.name,
        'channel_name', ch.name_th,
        'status', g.status,
        'language', g.language,
        'is_anonymous', g.is_anonymous,
        'submitted_on', g.submitted_on,
        'updated_on', g.updated_on,
        'subject', public.grv_dec(g.subject_enc),
        'opened', a.first_opened_at IS NOT NULL,
        'last_side', (SELECT m.sender_side FROM public.grievance_messages m
                      WHERE m.grievance_id = g.id ORDER BY m.id DESC LIMIT 1)
      ) AS r
      FROM public.grievance_access a
      JOIN public.grievances g ON g.id = a.grievance_id
      JOIN public.companies c ON c.id = g.company_id
      JOIN public.grievance_channels ch ON ch.id = g.channel_id
      WHERE a.user_id = auth.uid()
    ) s
  ), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.grv_get(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  g public.grievances;
  rp public.grievance_reporters;
BEGIN
  IF NOT public.grv_can_access(p_id) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO g FROM public.grievances WHERE id = p_id;
  SELECT * INTO rp FROM public.grievance_reporters WHERE grievance_id = p_id;

  UPDATE public.grievance_access SET first_opened_at = now()
  WHERE grievance_id = p_id AND user_id = auth.uid() AND first_opened_at IS NULL;
  INSERT INTO public.grievance_audit_log (grievance_id, actor_user_id, action)
  VALUES (p_id, auth.uid(), 'viewed');

  RETURN jsonb_build_object(
    'id', g.id,
    'ref_no', g.ref_no,
    'company_name', (SELECT name FROM public.companies WHERE id = g.company_id),
    'channel_name', (SELECT name_th FROM public.grievance_channels WHERE id = g.channel_id),
    'status', g.status,
    'language', g.language,
    'is_anonymous', g.is_anonymous,
    'submitted_on', g.submitted_on,
    'updated_on', g.updated_on,
    'subject', public.grv_dec(g.subject_enc),
    'body', public.grv_dec(g.body_enc),
    'accused', public.grv_dec(g.accused_enc),
    'reporter', CASE WHEN g.is_anonymous OR rp.grievance_id IS NULL THEN NULL ELSE jsonb_build_object(
      'name', public.grv_dec(rp.name_enc),
      'employee_code', public.grv_dec(rp.employee_code_enc),
      'department', public.grv_dec(rp.department_enc),
      'phone', public.grv_dec(rp.phone_enc)) END,
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'side', m.sender_side,
               'sender_name', CASE WHEN m.sender_side = 'recipient'
                 THEN (SELECT full_name FROM public.user_roles WHERE user_id = m.sender_user_id) END,
               'body', public.grv_dec(m.body_enc),
               'created_on', m.created_on)
             ORDER BY m.id)
      FROM public.grievance_messages m WHERE m.grievance_id = p_id), '[]'::jsonb),
    'recipients', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', ur.full_name, 'reason', a.reason,
                                          'opened', a.first_opened_at IS NOT NULL))
      FROM public.grievance_access a JOIN public.user_roles ur ON ur.user_id = a.user_id
      WHERE a.grievance_id = p_id), '[]'::jsonb),
    'history', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'action', l.action, 'detail', l.detail, 'created_at', l.created_at,
               'actor_name', (SELECT full_name FROM public.user_roles WHERE user_id = l.actor_user_id))
             ORDER BY l.id)
      FROM public.grievance_audit_log l
      WHERE l.grievance_id = p_id AND l.action IN ('status_changed','recipient_reply')), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.grv_reply(p_id uuid, p_body text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.grv_can_access(p_id) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(btrim(p_body)), 0) NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'ข้อความต้องยาว 1–5,000 ตัวอักษร';
  END IF;
  INSERT INTO public.grievance_messages (grievance_id, sender_side, sender_user_id, body_enc)
  VALUES (p_id, 'recipient', auth.uid(), public.grv_enc(btrim(p_body)));
  UPDATE public.grievances SET updated_on = public.grv_today() WHERE id = p_id;
  INSERT INTO public.grievance_audit_log (grievance_id, actor_user_id, action)
  VALUES (p_id, auth.uid(), 'recipient_reply');
END $$;

CREATE OR REPLACE FUNCTION public.grv_set_status(p_id uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_old text;
BEGIN
  IF NOT public.grv_can_access(p_id) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('submitted','acknowledged','investigating','resolved','closed','rejected') THEN
    RAISE EXCEPTION 'สถานะไม่ถูกต้อง';
  END IF;
  IF p_status = 'rejected' AND coalesce(length(btrim(p_note)), 0) = 0 THEN
    RAISE EXCEPTION 'กรุณาระบุเหตุผลที่ปฏิเสธเรื่อง';
  END IF;
  SELECT status INTO v_old FROM public.grievances WHERE id = p_id;
  IF v_old = p_status THEN RETURN; END IF;

  UPDATE public.grievances SET status = p_status, updated_on = public.grv_today() WHERE id = p_id;
  -- เหตุผล/หมายเหตุส่งถึงผู้ร้องเป็นข้อความในเรื่อง (เข้ารหัส) ไม่เก็บใน audit
  IF coalesce(length(btrim(p_note)), 0) > 0 THEN
    INSERT INTO public.grievance_messages (grievance_id, sender_side, sender_user_id, body_enc)
    VALUES (p_id, 'recipient', auth.uid(), public.grv_enc(btrim(p_note)));
  END IF;
  INSERT INTO public.grievance_audit_log (grievance_id, actor_user_id, action, detail)
  VALUES (p_id, auth.uid(), 'status_changed', jsonb_build_object('from', v_old, 'to', p_status));
END $$;

-- ------------------------------------------------------------
-- 6) LINE: ผูกบัญชี LINE ของผู้รับ
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_line_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'linked', EXISTS (SELECT 1 FROM public.grievance_line_links WHERE user_id = auth.uid()),
    'linked_at', (SELECT linked_at FROM public.grievance_line_links WHERE user_id = auth.uid()));
$$;

CREATE OR REPLACE FUNCTION public.grv_line_create_code()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_code text;
BEGIN
  IF NOT public.grv_am_recipient() THEN
    RAISE EXCEPTION 'เฉพาะผู้รับเรื่องร้องเรียนเท่านั้น' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.grievance_line_link_codes WHERE user_id = auth.uid() OR expires_at < now();
  v_code := public.grv_random_code(6);
  INSERT INTO public.grievance_line_link_codes (code, user_id, expires_at)
  VALUES (v_code, auth.uid(), now() + interval '15 minutes');
  RETURN jsonb_build_object('code', v_code, 'expires_in_minutes', 15);
END $$;

CREATE OR REPLACE FUNCTION public.grv_line_unlink()
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public
AS $$ DELETE FROM public.grievance_line_links WHERE user_id = auth.uid(); $$;

-- เรียกโดย LINE webhook (service role)
CREATE OR REPLACE FUNCTION public.grv_line_link(p_code text, p_line_user_id text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_user uuid;
BEGIN
  DELETE FROM public.grievance_line_link_codes
  WHERE code = upper(btrim(p_code)) AND expires_at > now()
  RETURNING user_id INTO v_user;
  IF v_user IS NULL THEN RETURN false; END IF;
  DELETE FROM public.grievance_line_links WHERE line_user_id = p_line_user_id;
  INSERT INTO public.grievance_line_links (user_id, line_user_id) VALUES (v_user, p_line_user_id)
  ON CONFLICT (user_id) DO UPDATE SET line_user_id = EXCLUDED.line_user_id, linked_at = now();
  RETURN true;
END $$;

-- ------------------------------------------------------------
-- 7) Admin RPCs (ไม่คืนเนื้อหาเรื่องใดๆ)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grv_admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.grv_require_admin();
  RETURN jsonb_build_object(
    'companies', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name) ORDER BY code)
                           FROM public.companies), '[]'::jsonb),
    'channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ch.id, 'company_id', ch.company_id, 'name_th', ch.name_th, 'name_en', ch.name_en,
        'sort_order', ch.sort_order, 'is_active', ch.is_active,
        'recipients', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'user_id', r.user_id, 'is_backup', r.is_backup, 'full_name', ur.full_name,
            'is_active', coalesce(ur.is_active, false),
            'line_linked', EXISTS (SELECT 1 FROM public.grievance_line_links l WHERE l.user_id = r.user_id))
            ORDER BY r.is_backup, ur.full_name)
          FROM public.grievance_channel_recipients r
          LEFT JOIN public.user_roles ur ON ur.user_id = r.user_id
          WHERE r.channel_id = ch.id), '[]'::jsonb),
        'unopened_count', (
          SELECT count(*) FROM public.grievances g
          WHERE g.channel_id = ch.id AND g.status NOT IN ('closed','rejected')
            AND NOT EXISTS (SELECT 1 FROM public.grievance_access a
                            WHERE a.grievance_id = g.id AND a.first_opened_at IS NOT NULL))
      ) ORDER BY ch.sort_order, ch.name_th)
      FROM public.grievance_channels ch), '[]'::jsonb),
    'intake_points', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ip.id, 'company_id', ip.company_id, 'token', ip.token,
        'is_active', ip.is_active, 'created_at', ip.created_at, 'revoked_at', ip.revoked_at)
        ORDER BY ip.created_at DESC)
      FROM public.grievance_intake_points ip), '[]'::jsonb),
    'users', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', ur.user_id, 'full_name', ur.full_name, 'role', ur.role,
        'department', ur.department, 'company_id', ur.company_id) ORDER BY ur.full_name)
      FROM public.user_roles ur WHERE ur.is_active), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.grv_admin_save_channel(
  p_id uuid, p_company_id uuid, p_name_th text, p_name_en text, p_sort_order int, p_is_active boolean)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM public.grv_require_admin();
  IF coalesce(length(btrim(p_name_th)), 0) = 0 OR coalesce(length(btrim(p_name_en)), 0) = 0 THEN
    RAISE EXCEPTION 'กรุณาระบุชื่อช่องทางทั้งภาษาไทยและอังกฤษ';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.grievance_channels (company_id, name_th, name_en, sort_order, is_active)
    VALUES (p_company_id, btrim(p_name_th), btrim(p_name_en), coalesce(p_sort_order, 0), coalesce(p_is_active, true))
    RETURNING id INTO v_id;
    INSERT INTO public.grievance_audit_log (channel_id, actor_user_id, action, detail)
    VALUES (v_id, auth.uid(), 'channel_created',
            jsonb_build_object('name_th', p_name_th, 'company_id', p_company_id));
  ELSE
    UPDATE public.grievance_channels
    SET company_id = p_company_id, name_th = btrim(p_name_th), name_en = btrim(p_name_en),
        sort_order = coalesce(p_sort_order, 0), is_active = coalesce(p_is_active, true)
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'ไม่พบช่องทาง'; END IF;
    INSERT INTO public.grievance_audit_log (channel_id, actor_user_id, action, detail)
    VALUES (v_id, auth.uid(), 'channel_updated',
            jsonb_build_object('name_th', p_name_th, 'company_id', p_company_id, 'is_active', p_is_active));
  END IF;
  RETURN v_id;
END $$;

-- ตั้งผู้รับหลัก/สำรองของช่องทาง คืน LINE userId ของผู้รับเก่าและใหม่ เพื่อแจ้งเตือน
CREATE OR REPLACE FUNCTION public.grv_admin_set_recipients(
  p_channel_id uuid, p_primary uuid[], p_backup uuid[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_affected uuid[];
BEGIN
  PERFORM public.grv_require_admin();
  IF NOT EXISTS (SELECT 1 FROM public.grievance_channels WHERE id = p_channel_id) THEN
    RAISE EXCEPTION 'ไม่พบช่องทาง';
  END IF;
  IF coalesce(array_length(p_primary, 1), 0) = 0 THEN
    RAISE EXCEPTION 'ต้องมีผู้รับหลักอย่างน้อย 1 คน';
  END IF;
  IF EXISTS (SELECT unnest(p_primary) INTERSECT SELECT unnest(coalesce(p_backup, '{}'))) THEN
    RAISE EXCEPTION 'ผู้ใช้คนเดียวกันเป็นทั้งผู้รับหลักและผู้รับสำรองไม่ได้';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_primary || coalesce(p_backup, '{}')) u(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = u.id AND ur.is_active)
  ) THEN
    RAISE EXCEPTION 'มีผู้ใช้ที่ไม่ได้ใช้งานหรือไม่มีในระบบ';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'is_backup', is_backup)
                            ORDER BY is_backup, user_id), '[]')
  INTO v_before FROM public.grievance_channel_recipients WHERE channel_id = p_channel_id;

  SELECT array_agg(user_id) INTO v_affected
  FROM public.grievance_channel_recipients WHERE channel_id = p_channel_id;

  DELETE FROM public.grievance_channel_recipients WHERE channel_id = p_channel_id;
  INSERT INTO public.grievance_channel_recipients (channel_id, user_id, is_backup)
  SELECT p_channel_id, u, false FROM unnest(p_primary) u
  UNION
  SELECT p_channel_id, u, true FROM unnest(coalesce(p_backup, '{}')) u;

  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'is_backup', is_backup)
                            ORDER BY is_backup, user_id), '[]')
  INTO v_after FROM public.grievance_channel_recipients WHERE channel_id = p_channel_id;

  IF v_before IS DISTINCT FROM v_after THEN
    INSERT INTO public.grievance_audit_log (channel_id, actor_user_id, action, detail)
    VALUES (p_channel_id, auth.uid(), 'recipients_changed',
            jsonb_build_object('before', v_before, 'after', v_after));
  END IF;

  v_affected := coalesce(v_affected, '{}') || p_primary || coalesce(p_backup, '{}');
  RETURN jsonb_build_object(
    'changed', v_before IS DISTINCT FROM v_after,
    'channel_name', (SELECT name_th FROM public.grievance_channels WHERE id = p_channel_id),
    'actor_name', (SELECT full_name FROM public.user_roles WHERE user_id = auth.uid()),
    'notify', coalesce((SELECT array_agg(DISTINCT l.line_user_id) FROM public.grievance_line_links l
                        WHERE l.user_id = ANY (v_affected)), '{}'));
END $$;

CREATE OR REPLACE FUNCTION public.grv_admin_create_intake(p_company_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_token text; v_id uuid;
BEGIN
  PERFORM public.grv_require_admin();
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id) THEN
    RAISE EXCEPTION 'ไม่พบบริษัท';
  END IF;
  -- QR เดียวต่อบริษัท: ปิดอันเก่าก่อน
  UPDATE public.grievance_intake_points SET is_active = false, revoked_at = now()
  WHERE company_id = p_company_id AND is_active;
  v_token := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', '-_');
  INSERT INTO public.grievance_intake_points (company_id, token, created_by)
  VALUES (p_company_id, v_token, auth.uid()) RETURNING id INTO v_id;
  INSERT INTO public.grievance_audit_log (actor_user_id, action, detail)
  VALUES (auth.uid(), 'intake_created', jsonb_build_object('company_id', p_company_id, 'intake_id', v_id));
  RETURN jsonb_build_object('id', v_id, 'token', v_token);
END $$;

CREATE OR REPLACE FUNCTION public.grv_admin_revoke_intake(p_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.grv_require_admin();
  UPDATE public.grievance_intake_points SET is_active = false, revoked_at = now()
  WHERE id = p_id AND is_active;
  INSERT INTO public.grievance_audit_log (actor_user_id, action, detail)
  VALUES (auth.uid(), 'intake_revoked', jsonb_build_object('intake_id', p_id));
END $$;

CREATE OR REPLACE FUNCTION public.grv_admin_audit(p_limit int DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.grv_require_admin();
  RETURN coalesce((
    SELECT jsonb_agg(x ORDER BY (x->>'id')::bigint DESC) FROM (
      SELECT jsonb_build_object(
        'id', l.id, 'action', l.action, 'detail', l.detail, 'created_at', l.created_at,
        'channel_name', (SELECT name_th FROM public.grievance_channels WHERE id = l.channel_id),
        'actor_name', (SELECT full_name FROM public.user_roles WHERE user_id = l.actor_user_id)) x
      FROM public.grievance_audit_log l
      WHERE l.grievance_id IS NULL   -- เฉพาะการตั้งค่า ไม่รวมกิจกรรมในเรื่องร้องเรียน
      ORDER BY l.id DESC LIMIT least(coalesce(p_limit, 200), 1000)
    ) s), '[]'::jsonb);
END $$;

-- ------------------------------------------------------------
-- 8) สิทธิ์เรียก function
-- ------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  -- internal + public (service role เท่านั้น)
  FOREACH f IN ARRAY ARRAY[
    'grv_today()', 'grv_hash(text)', 'grv_random_code(int)', 'grv_can_access(uuid)',
    'grv_require_admin()', 'grv_notify_targets(uuid)', 'grv_audit_immutable()',
    'grv_public_intake(text)', 'grv_public_rate_hit(text,int)',
    'grv_public_submit(text,uuid,text,text,boolean,text,text,text,text,text,text,text)',
    'grv_public_auth(text,text)', 'grv_public_track(text,text)', 'grv_public_reply(text,text,text)',
    'grv_line_link(text,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;

  -- ผู้ใช้ที่ login (แต่ละ function ตรวจสิทธิ์เอง)
  FOREACH f IN ARRAY ARRAY[
    'grv_am_recipient()', 'grv_inbox()', 'grv_get(uuid)', 'grv_reply(uuid,text)',
    'grv_set_status(uuid,text,text)', 'grv_line_status()', 'grv_line_create_code()',
    'grv_line_unlink()', 'grv_admin_overview()',
    'grv_admin_save_channel(uuid,uuid,text,text,int,boolean)',
    'grv_admin_set_recipients(uuid,uuid[],uuid[])', 'grv_admin_create_intake(uuid)',
    'grv_admin_revoke_intake(uuid)', 'grv_admin_audit(int)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
