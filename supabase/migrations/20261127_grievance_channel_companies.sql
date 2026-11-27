-- ============================================================
-- โมดูลร้องเรียนภายใน: ช่องทางเลือกได้หลายบริษัท (checklist)
-- Date: 2026-11-27
--
-- grievance_channels.company_id (บริษัทเดียว / NULL = ทุกบริษัท)
--   → grievance_channels.company_ids uuid[]
--     NULL  = ทุกบริษัทในเครือ (รวมบริษัทที่เพิ่มภายหลัง)
--     array = เฉพาะบริษัทที่เลือก (อย่างน้อย 1)
-- ============================================================

BEGIN;

ALTER TABLE public.grievance_channels ADD COLUMN company_ids uuid[];
UPDATE public.grievance_channels SET company_ids = ARRAY[company_id] WHERE company_id IS NOT NULL;
ALTER TABLE public.grievance_channels DROP COLUMN company_id;
ALTER TABLE public.grievance_channels
  ADD CONSTRAINT grievance_channels_company_ids_not_empty
  CHECK (company_ids IS NULL OR cardinality(company_ids) > 0);
CREATE INDEX ON public.grievance_channels USING gin (company_ids);

-- ช่องทางนี้ใช้กับบริษัทนั้นหรือไม่
CREATE OR REPLACE FUNCTION public.grv_channel_covers(p_company_ids uuid[], p_company uuid)
RETURNS boolean LANGUAGE sql IMMUTABLE
AS $$ SELECT p_company_ids IS NULL OR p_company = ANY (p_company_ids) $$;
REVOKE ALL ON FUNCTION public.grv_channel_covers(uuid[], uuid) FROM PUBLIC, anon, authenticated;

-- ---------- public: intake / submit ----------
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
  RETURN jsonb_build_object('ok', true, 'company_name', v_name,
    'channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'name_th', ch.name_th, 'name_en', ch.name_en) ORDER BY ch.sort_order, ch.name_th)
      FROM public.grievance_channels ch
      WHERE ch.is_active AND public.grv_channel_covers(ch.company_ids, v_company)
        AND EXISTS (SELECT 1 FROM public.grievance_channel_recipients r
                    JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
                    WHERE r.channel_id = ch.id)
    ), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.grv_public_submit(
  p_token text, p_channel_id uuid, p_language text, p_consent_version text, p_is_anonymous boolean,
  p_subject text, p_body text, p_accused text DEFAULT NULL, p_name text DEFAULT NULL,
  p_employee_code text DEFAULT NULL, p_department text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_company uuid; v_id uuid; v_ref text; v_code text; v_n int;
BEGIN
  SELECT company_id INTO v_company FROM public.grievance_intake_points WHERE token = p_token AND is_active;
  IF v_company IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_qr'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.grievance_channels
                 WHERE id = p_channel_id AND is_active AND public.grv_channel_covers(company_ids, v_company)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_channel');
  END IF;
  IF p_language NOT IN ('th','en') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_language'); END IF;
  IF coalesce(length(btrim(p_subject)), 0) NOT BETWEEN 3 AND 200
     OR coalesce(length(btrim(p_body)), 0) NOT BETWEEN 10 AND 10000
     OR length(coalesce(p_accused, '')) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_input');
  END IF;
  IF NOT p_is_anonymous AND coalesce(length(btrim(p_name)), 0) NOT BETWEEN 2 AND 200 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'name_required');
  END IF;
  v_code := public.grv_random_code(12);
  v_ref := 'GRV-' || to_char(now() AT TIME ZONE 'Asia/Bangkok', 'YYMM') || '-' || lpad(nextval('public.grievance_ref_seq')::text, 5, '0');
  INSERT INTO public.grievances (ref_no, company_id, channel_id, language, is_anonymous, subject_enc, body_enc, accused_enc, consent_version, consent_lang, tracking_hash)
  VALUES (v_ref, v_company, p_channel_id, p_language, p_is_anonymous, public.grv_enc(btrim(p_subject)), public.grv_enc(btrim(p_body)), public.grv_enc(p_accused), p_consent_version, p_language, public.grv_hash(v_code))
  RETURNING id INTO v_id;
  IF NOT p_is_anonymous THEN
    INSERT INTO public.grievance_reporters (grievance_id, name_enc, employee_code_enc, department_enc, phone_enc)
    VALUES (v_id, public.grv_enc(btrim(p_name)), public.grv_enc(p_employee_code), public.grv_enc(p_department), public.grv_enc(p_phone));
  END IF;
  INSERT INTO public.grievance_access (grievance_id, user_id, reason)
  SELECT v_id, r.user_id, 'primary' FROM public.grievance_channel_recipients r JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
  WHERE r.channel_id = p_channel_id AND NOT r.is_backup;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    INSERT INTO public.grievance_access (grievance_id, user_id, reason)
    SELECT v_id, r.user_id, 'backup' FROM public.grievance_channel_recipients r JOIN public.user_roles ur ON ur.user_id = r.user_id AND ur.is_active
    WHERE r.channel_id = p_channel_id AND r.is_backup;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  END IF;
  IF v_n = 0 THEN RAISE EXCEPTION 'no_active_recipient'; END IF;
  INSERT INTO public.grievance_audit_log (grievance_id, channel_id, action, detail) VALUES (v_id, p_channel_id, 'submitted', jsonb_build_object('recipients', v_n));
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'ref_no', v_ref, 'tracking_code', v_code, 'notify', public.grv_notify_targets(v_id));
END $$;

-- ---------- admin: overview / save channel ----------
CREATE OR REPLACE FUNCTION public.grv_admin_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  PERFORM public.grv_require_admin();
  RETURN jsonb_build_object(
    'companies', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name) ORDER BY code) FROM public.companies), '[]'::jsonb),
    'channels', coalesce((SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'company_ids', ch.company_ids, 'name_th', ch.name_th, 'name_en', ch.name_en,
        'sort_order', ch.sort_order, 'is_active', ch.is_active,
        'recipients', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', r.user_id, 'is_backup', r.is_backup, 'full_name', ur.full_name,
            'is_active', coalesce(ur.is_active, false), 'line_linked', EXISTS (SELECT 1 FROM public.grievance_line_links l WHERE l.user_id = r.user_id)) ORDER BY r.is_backup, ur.full_name)
          FROM public.grievance_channel_recipients r LEFT JOIN public.user_roles ur ON ur.user_id = r.user_id WHERE r.channel_id = ch.id), '[]'::jsonb),
        'unopened_count', (SELECT count(*) FROM public.grievances g WHERE g.channel_id = ch.id AND g.status NOT IN ('closed','rejected')
            AND NOT EXISTS (SELECT 1 FROM public.grievance_access a WHERE a.grievance_id = g.id AND a.first_opened_at IS NOT NULL))
      ) ORDER BY ch.sort_order, ch.name_th) FROM public.grievance_channels ch), '[]'::jsonb),
    'intake_points', coalesce((SELECT jsonb_agg(jsonb_build_object('id', ip.id, 'company_id', ip.company_id, 'token', ip.token,
        'is_active', ip.is_active, 'created_at', ip.created_at, 'revoked_at', ip.revoked_at) ORDER BY ip.created_at DESC)
      FROM public.grievance_intake_points ip), '[]'::jsonb),
    'users', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', ur.user_id, 'full_name', ur.full_name, 'role', ur.role,
        'department', ur.department, 'company_id', ur.company_id) ORDER BY ur.full_name)
      FROM public.user_roles ur WHERE ur.is_active), '[]'::jsonb));
END $$;

DROP FUNCTION IF EXISTS public.grv_admin_save_channel(uuid, uuid, text, text, int, boolean);

-- p_company_ids: NULL = ทุกบริษัทในเครือ, array = เฉพาะบริษัทที่เลือก
CREATE OR REPLACE FUNCTION public.grv_admin_save_channel(
  p_id uuid, p_company_ids uuid[], p_name_th text, p_name_en text, p_sort_order int, p_is_active boolean)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_ids uuid[];
BEGIN
  PERFORM public.grv_require_admin();
  IF coalesce(length(btrim(p_name_th)), 0) = 0 OR coalesce(length(btrim(p_name_en)), 0) = 0 THEN
    RAISE EXCEPTION 'กรุณาระบุชื่อช่องทางทั้งภาษาไทยและอังกฤษ';
  END IF;
  IF p_company_ids IS NOT NULL THEN
    SELECT array_agg(DISTINCT x ORDER BY x) INTO v_ids FROM unnest(p_company_ids) x WHERE x IS NOT NULL;
    IF coalesce(cardinality(v_ids), 0) = 0 THEN
      RAISE EXCEPTION 'กรุณาเลือกบริษัทอย่างน้อย 1 บริษัท';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_ids) x WHERE NOT EXISTS (SELECT 1 FROM public.companies c WHERE c.id = x)) THEN
      RAISE EXCEPTION 'ไม่พบบริษัทที่เลือก';
    END IF;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.grievance_channels (company_ids, name_th, name_en, sort_order, is_active)
    VALUES (v_ids, btrim(p_name_th), btrim(p_name_en), coalesce(p_sort_order, 0), coalesce(p_is_active, true))
    RETURNING id INTO v_id;
    INSERT INTO public.grievance_audit_log (channel_id, actor_user_id, action, detail)
    VALUES (v_id, auth.uid(), 'channel_created', jsonb_build_object('name_th', p_name_th, 'company_ids', v_ids));
  ELSE
    UPDATE public.grievance_channels
    SET company_ids = v_ids, name_th = btrim(p_name_th), name_en = btrim(p_name_en),
        sort_order = coalesce(p_sort_order, 0), is_active = coalesce(p_is_active, true)
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'ไม่พบช่องทาง'; END IF;
    INSERT INTO public.grievance_audit_log (channel_id, actor_user_id, action, detail)
    VALUES (v_id, auth.uid(), 'channel_updated',
            jsonb_build_object('name_th', p_name_th, 'company_ids', v_ids, 'is_active', p_is_active));
  END IF;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.grv_admin_save_channel(uuid, uuid[], text, text, int, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grv_admin_save_channel(uuid, uuid[], text, text, int, boolean) TO authenticated;

COMMIT;
