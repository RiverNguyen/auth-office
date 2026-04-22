-- Ensure table for dynamic CA apps exists (safe for old databases)
CREATE TABLE IF NOT EXISTS "digital_signature_apps" (
  "id" SERIAL PRIMARY KEY,
  "branch_id" INTEGER NULL,
  "name" VARCHAR(100) NOT NULL,
  "code" VARCHAR(50) NOT NULL,
  "label" VARCHAR(100) NOT NULL,
  "url_template" VARCHAR(500) NOT NULL,
  "api_config" JSONB NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT FALSE,
  "is_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class
    WHERE relname = 'digital_signature_apps_branch_id_code_key'
  ) THEN
    CREATE UNIQUE INDEX "digital_signature_apps_branch_id_code_key"
      ON "digital_signature_apps"("branch_id", "code");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'digital_signature_apps_branch_id_fkey'
  ) THEN
    ALTER TABLE "digital_signature_apps"
      ADD CONSTRAINT "digital_signature_apps_branch_id_fkey"
      FOREIGN KEY ("branch_id")
      REFERENCES "branches"("id")
      ON DELETE CASCADE
      ON UPDATE NO ACTION;
  END IF;
END $$;

-- Add missing permission codes used by CA settings endpoints
INSERT INTO "permissions" ("name", "code", "module", "description", "created_at")
VALUES
  ('Xem cài đặt hệ thống', 'settings:view', 'settings', 'Cho phép xem cài đặt hệ thống', CURRENT_TIMESTAMP),
  ('Chỉnh sửa cài đặt hệ thống', 'settings:edit', 'settings', 'Cho phép chỉnh sửa cài đặt hệ thống', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Grant new permissions to all admin roles (global + branch roles)
INSERT INTO "role_permissions" ("role_id", "permission_id", "created_at")
SELECT r.id, p.id, CURRENT_TIMESTAMP
FROM "roles" r
JOIN "permissions" p ON p.code IN ('settings:view', 'settings:edit')
WHERE r.code = 'ROLE_ADMIN'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
