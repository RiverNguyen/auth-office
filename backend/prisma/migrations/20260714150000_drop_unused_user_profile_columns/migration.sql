-- Drop unused UserProfile columns (dead CRUD / write-only / redundant cache)
DROP INDEX IF EXISTS "user_profile_usb_token_code_key";

ALTER TABLE "user_profile"
  DROP COLUMN IF EXISTS "usb_token_code",
  DROP COLUMN IF EXISTS "ca_phone",
  DROP COLUMN IF EXISTS "cert_activated",
  DROP COLUMN IF EXISTS "last_login_at",
  DROP COLUMN IF EXISTS "display_name";
