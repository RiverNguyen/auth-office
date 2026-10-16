-- Tệp bổ sung khi ký (không phải tệp trình ký)
ALTER TABLE "doc_attachments"
ADD COLUMN IF NOT EXISTS "is_supporting" BOOLEAN NOT NULL DEFAULT false;
