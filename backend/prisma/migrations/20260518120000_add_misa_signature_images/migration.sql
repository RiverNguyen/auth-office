-- Ảnh chữ ký mẫu MISA eSign (tách khỏi signature_image E-Office)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "misa_signature_images" JSONB;
