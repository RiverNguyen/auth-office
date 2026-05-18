-- Thêm các cột cấu hình chữ ký số vào bảng users
ALTER TABLE "users" 
ADD COLUMN IF NOT EXISTS "ds_provider" VARCHAR(50),
ADD COLUMN IF NOT EXISTS "ds_username" VARCHAR(100),
ADD COLUMN IF NOT EXISTS "ds_password" VARCHAR(255);
