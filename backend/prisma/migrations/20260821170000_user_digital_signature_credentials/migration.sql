-- Credential CA cho auto-login khi ký (MISA/VNPT...). Hồ sơ identity vẫn trên Supplier.
CREATE TABLE IF NOT EXISTS "user_digital_signature_credentials" (
  "username" VARCHAR(50) PRIMARY KEY,
  "provider" VARCHAR(50) NOT NULL,
  "ds_username" VARCHAR(100) NOT NULL,
  "ds_password_enc" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "user_digital_signature_credentials_provider_idx"
  ON "user_digital_signature_credentials"("provider");
