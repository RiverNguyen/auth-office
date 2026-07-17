-- Slim user_profile to E-Office role (+ branch partition) only.

DROP INDEX IF EXISTS "user_profile_branch_id_department_id_idx";
DROP INDEX IF EXISTS "user_profile_supplier_user_id_key";
DROP INDEX IF EXISTS "user_profile_employee_code_key";

ALTER TABLE "user_profile" DROP CONSTRAINT IF EXISTS "user_profile_department_id_fkey";
ALTER TABLE "user_profile" DROP CONSTRAINT IF EXISTS "user_profile_position_id_fkey";

ALTER TABLE "user_profile"
  DROP COLUMN IF EXISTS "supplier_user_id",
  DROP COLUMN IF EXISTS "employee_code",
  DROP COLUMN IF EXISTS "full_name",
  DROP COLUMN IF EXISTS "email",
  DROP COLUMN IF EXISTS "phone",
  DROP COLUMN IF EXISTS "department_id",
  DROP COLUMN IF EXISTS "bravo_department_ids",
  DROP COLUMN IF EXISTS "bravo_department_names",
  DROP COLUMN IF EXISTS "bravo_job_title_name",
  DROP COLUMN IF EXISTS "position_id",
  DROP COLUMN IF EXISTS "notification_phone",
  DROP COLUMN IF EXISTS "avatar_url",
  DROP COLUMN IF EXISTS "signature_image",
  DROP COLUMN IF EXISTS "initial_signature_image",
  DROP COLUMN IF EXISTS "approval_signature_image",
  DROP COLUMN IF EXISTS "ds_provider",
  DROP COLUMN IF EXISTS "ds_username",
  DROP COLUMN IF EXISTS "ds_password",
  DROP COLUMN IF EXISTS "misa_signature_images";
