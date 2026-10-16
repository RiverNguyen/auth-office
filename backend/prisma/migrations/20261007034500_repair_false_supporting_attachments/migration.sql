-- Sửa cờ is_supporting gắn nhầm (trùng tên file với tệp bổ sung).
-- Reset rồi gắn lại chỉ cho file không có vùng ký + đúng người upload trong lịch sử.

UPDATE "doc_attachments"
SET "is_supporting" = false
WHERE "is_supporting" = true;

UPDATE "doc_attachments" AS a
SET "is_supporting" = true
WHERE a."deleted_at" IS NULL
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
