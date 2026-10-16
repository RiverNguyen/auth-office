-- Gắn cờ is_supporting cho tệp đã upload như "tệp bổ sung khi ký" (trước khi có cột).
-- Chỉ gắn file không có vùng ký — tránh nhầm tệp trình ký trùng tên.
UPDATE "doc_attachments" AS a
SET "is_supporting" = true
WHERE a."is_supporting" = false
  AND a."deleted_at" IS NULL
  AND (
    a."signature_zones" IS NULL
    OR TRIM(BOTH FROM a."signature_zones"::text) IN ('', 'null', '[]', '{}')
  )
  AND EXISTS (
    SELECT 1
    FROM "doc_history" AS h
    WHERE h."document_id" = a."document_id"
      AND h."action" = 'upload_attachment'
      AND h."username" = a."uploaded_by_username"
      AND h."description" ILIKE '%tệp bổ sung%'
      AND h."description" ILIKE ('%' || a."file_name" || '%')
  );
