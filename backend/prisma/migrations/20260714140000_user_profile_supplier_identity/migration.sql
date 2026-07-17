-- Replace user_org with user_profile (E-Office extensions + display cache from Supplier).

CREATE TABLE "user_profile" (
    "username" VARCHAR(50) NOT NULL,
    "supplier_user_id" INTEGER,
    "branch_id" INTEGER NOT NULL,
    "employee_code" VARCHAR(20),
    "full_name" VARCHAR(100),
    "email" VARCHAR(100),
    "phone" VARCHAR(30),
    "display_name" VARCHAR(100),
    "department_id" INTEGER,
    "bravo_department_ids" JSONB DEFAULT '[]',
    "bravo_department_names" JSONB DEFAULT '[]',
    "bravo_job_title_name" VARCHAR(100),
    "position_id" INTEGER,
    "role_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notification_phone" VARCHAR(15),
    "usb_token_code" VARCHAR(50),
    "ca_phone" VARCHAR(15),
    "cert_activated" BOOLEAN NOT NULL DEFAULT false,
    "avatar_url" VARCHAR(2000),
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "signature_image" VARCHAR(500),
    "initial_signature_image" VARCHAR(500),
    "approval_signature_image" VARCHAR(500),
    "ds_provider" VARCHAR(50),
    "ds_username" VARCHAR(100),
    "ds_password" VARCHAR(255),
    "misa_signature_images" JSONB,

    CONSTRAINT "user_profile_pkey" PRIMARY KEY ("username")
);

DO $$
BEGIN
  IF to_regclass('public.user_org') IS NOT NULL THEN
    INSERT INTO "user_profile" (
      "username", "supplier_user_id", "branch_id", "employee_code",
      "full_name", "email", "phone", "display_name",
      "department_id", "bravo_department_ids", "bravo_department_names", "bravo_job_title_name",
      "position_id", "role_id", "status",
      "notification_phone", "usb_token_code", "ca_phone", "cert_activated",
      "avatar_url", "last_login_at", "created_at", "updated_at", "deleted_at",
      "signature_image", "initial_signature_image", "approval_signature_image",
      "ds_provider", "ds_username", "ds_password", "misa_signature_images"
    )
    SELECT
      "username", "supplier_user_id", "branch_id", "employee_code",
      "full_name", "email", "phone", "display_name",
      "department_id", "bravo_department_ids", "bravo_department_names", "bravo_job_title_name",
      "position_id", "role_id", "status",
      "notification_phone", "usb_token_code", "ca_phone", "cert_activated",
      "avatar_url", "last_login_at", "created_at", "updated_at", "deleted_at",
      "signature_image", "initial_signature_image", "approval_signature_image",
      "ds_provider", "ds_username", "ds_password", "misa_signature_images"
    FROM "user_org"
    ON CONFLICT ("username") DO NOTHING;
  END IF;
END $$;

CREATE UNIQUE INDEX "user_profile_supplier_user_id_key" ON "user_profile"("supplier_user_id");
CREATE UNIQUE INDEX "user_profile_employee_code_key" ON "user_profile"("employee_code");
CREATE UNIQUE INDEX "user_profile_usb_token_code_key" ON "user_profile"("usb_token_code");
CREATE INDEX "user_profile_branch_id_department_id_idx" ON "user_profile"("branch_id", "department_id");
CREATE INDEX "user_profile_branch_id_role_id_idx" ON "user_profile"("branch_id", "role_id");
CREATE INDEX "user_profile_branch_id_status_idx" ON "user_profile"("branch_id", "status");

ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_position_id_fkey"
  FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_profile"
  ADD CONSTRAINT "user_profile_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$
DECLARE
  r RECORD;
BEGIN
  IF to_regclass('public.user_org') IS NULL THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT con.conname, rel.relname AS table_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_class ref ON ref.oid = con.confrelid
    WHERE con.contype = 'f' AND ref.relname = 'user_org'
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', r.table_name, r.conname);
  END LOOP;
END $$;

ALTER TABLE "ai_chat_histories"
  DROP CONSTRAINT IF EXISTS "ai_chat_histories_username_fkey",
  ADD CONSTRAINT "ai_chat_histories_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "departments"
  DROP CONSTRAINT IF EXISTS "departments_manager_username_fkey",
  ADD CONSTRAINT "departments_manager_username_fkey"
  FOREIGN KEY ("manager_username") REFERENCES "user_profile"("username") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "department_group_members"
  DROP CONSTRAINT IF EXISTS "department_group_members_username_fkey",
  ADD CONSTRAINT "department_group_members_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_types"
  DROP CONSTRAINT IF EXISTS "document_types_created_by_username_fkey",
  ADD CONSTRAINT "document_types_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_profile"("username") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workflows"
  DROP CONSTRAINT IF EXISTS "workflows_created_by_username_fkey",
  ADD CONSTRAINT "workflows_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_profile"("username") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "documents"
  DROP CONSTRAINT IF EXISTS "documents_created_by_username_fkey",
  ADD CONSTRAINT "documents_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doc_attachments"
  DROP CONSTRAINT IF EXISTS "doc_attachments_uploaded_by_username_fkey",
  ADD CONSTRAINT "doc_attachments_uploaded_by_username_fkey"
  FOREIGN KEY ("uploaded_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_repository_files"
  DROP CONSTRAINT IF EXISTS "document_repository_files_uploaded_by_username_fkey",
  ADD CONSTRAINT "document_repository_files_uploaded_by_username_fkey"
  FOREIGN KEY ("uploaded_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_repository_folders"
  DROP CONSTRAINT IF EXISTS "document_repository_folders_created_by_username_fkey",
  ADD CONSTRAINT "document_repository_folders_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_repository_file_viewers"
  DROP CONSTRAINT IF EXISTS "document_repository_file_viewers_username_fkey",
  ADD CONSTRAINT "document_repository_file_viewers_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "doc_approvals"
  DROP CONSTRAINT IF EXISTS "doc_approvals_approver_username_fkey",
  DROP CONSTRAINT IF EXISTS "doc_approvals_delegated_to_username_fkey",
  ADD CONSTRAINT "doc_approvals_approver_username_fkey"
  FOREIGN KEY ("approver_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "doc_approvals_delegated_to_username_fkey"
  FOREIGN KEY ("delegated_to_username") REFERENCES "user_profile"("username") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "doc_signatures"
  DROP CONSTRAINT IF EXISTS "doc_signatures_signer_username_fkey",
  ADD CONSTRAINT "doc_signatures_signer_username_fkey"
  FOREIGN KEY ("signer_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doc_publish"
  DROP CONSTRAINT IF EXISTS "doc_publish_published_by_username_fkey",
  ADD CONSTRAINT "doc_publish_published_by_username_fkey"
  FOREIGN KEY ("published_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doc_history"
  DROP CONSTRAINT IF EXISTS "doc_history_username_fkey",
  ADD CONSTRAINT "doc_history_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doc_revisions"
  DROP CONSTRAINT IF EXISTS "doc_revisions_changed_by_username_fkey",
  ADD CONSTRAINT "doc_revisions_changed_by_username_fkey"
  FOREIGN KEY ("changed_by_username") REFERENCES "user_profile"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "system_logs"
  DROP CONSTRAINT IF EXISTS "system_logs_username_fkey",
  ADD CONSTRAINT "system_logs_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "notifications"
  DROP CONSTRAINT IF EXISTS "notifications_username_fkey",
  ADD CONSTRAINT "notifications_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_certificates"
  DROP CONSTRAINT IF EXISTS "user_certificates_username_fkey",
  ADD CONSTRAINT "user_certificates_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "sign_delegations"
  DROP CONSTRAINT IF EXISTS "sign_delegations_delegator_username_fkey",
  DROP CONSTRAINT IF EXISTS "sign_delegations_delegate_username_fkey",
  ADD CONSTRAINT "sign_delegations_delegator_username_fkey"
  FOREIGN KEY ("delegator_username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "sign_delegations_delegate_username_fkey"
  FOREIGN KEY ("delegate_username") REFERENCES "user_profile"("username") ON DELETE CASCADE ON UPDATE CASCADE;

DROP TABLE IF EXISTS "user_org";
