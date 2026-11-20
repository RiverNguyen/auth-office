-- Loại thông báo chuẩn cho app mobile (Push Notification BE Guide v5, A3)
ALTER TABLE "notifications" ADD COLUMN "mobile_type" VARCHAR(64);

-- Backfill thông báo cũ theo mẫu tiêu đề lúc tạo (bản ghi mới do code gán trực tiếp)
UPDATE "notifications" SET "mobile_type" = 'document.sent_back'
WHERE "reference_type" = 'document' AND "title" LIKE '%bị trả lại%';

UPDATE "notifications" SET "mobile_type" =
  CASE WHEN "type" = 'signature' OR "title" LIKE '%cần ký%' THEN 'document.pending_sign'
       ELSE 'document.pending_review' END
WHERE "reference_type" = 'document' AND "mobile_type" IS NULL
  AND "title" ~ '(^|\s)cần\s';
