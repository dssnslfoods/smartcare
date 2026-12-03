-- ============================================================
-- โมดูลร้องเรียนภายใน: ยกเลิกการเชื่อมต่อ LINE จากแชต OA
-- Date: 2026-11-27
--
-- ผู้รับพิมพ์ "ยกเลิกการเชื่อมต่อ" / "unlink" ในแชต หรือบล็อก OA → ลบการผูก LINE userId นั้น
-- เรียกโดย line-webhook (service role) เท่านั้น หลังตรวจลายเซ็น LINE แล้ว
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.grv_line_unlink_by_line(p_line_user_id text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.grievance_line_links WHERE line_user_id = p_line_user_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;
REVOKE ALL ON FUNCTION public.grv_line_unlink_by_line(text) FROM PUBLIC, anon, authenticated;

COMMIT;
