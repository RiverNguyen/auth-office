-- Supplier identity rebuild: users (Int id) → user_org (username PK)
-- Auth fields (password_hash, failed_login_count, locked_until, must_change_password) are dropped.
-- Local password tables (password_history, password_resets) are dropped.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Create user_org and copy from users
-- ---------------------------------------------------------------------------
CREATE TABLE "user_org" (
    "username" VARCHAR(50) NOT NULL,
    "supplier_user_id" INTEGER,
    "branch_id" INTEGER NOT NULL,
    "employee_code" VARCHAR(20),
    "full_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(15),
    "birth_date" DATE,
    "hometown" VARCHAR(255),
    "department_id" INTEGER,
    "bravo_department_ids" JSONB DEFAULT '[]',
    "bravo_department_names" JSONB DEFAULT '[]',
    "bravo_job_title_name" VARCHAR(100),
    "position_id" INTEGER,
    "role_id" INTEGER NOT NULL,
    "join_date" DATE,
    "status" TEXT NOT NULL DEFAULT 'active',
    "display_name" VARCHAR(100),
    "notification_phone" VARCHAR(15),
    "usb_token_code" VARCHAR(50),
    "ca_phone" VARCHAR(15),
    "cert_activated" BOOLEAN NOT NULL DEFAULT false,
    "avatar_url" VARCHAR(500),
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "signature_image" VARCHAR(500),
    "initial_signature_image" VARCHAR(500),
    "approval_signature_image" VARCHAR(500),
    "ds_provider" VARCHAR(50),
    "ds_username" VARCHAR(100),
    "ds_password" VARCHAR(255),
    "misa_signature_images" JSONB,

    CONSTRAINT "user_org_pkey" PRIMARY KEY ("username")
);

INSERT INTO "user_org" (
    "username",
    "supplier_user_id",
    "branch_id",
    "employee_code",
    "full_name",
    "email",
    "phone",
    "birth_date",
    "hometown",
    "department_id",
    "bravo_department_ids",
    "bravo_department_names",
    "bravo_job_title_name",
    "position_id",
    "role_id",
    "join_date",
    "status",
    "display_name",
    "notification_phone",
    "usb_token_code",
    "ca_phone",
    "cert_activated",
    "avatar_url",
    "last_login_at",
    "created_at",
    "updated_at",
    "deleted_at",
    "signature_image",
    "initial_signature_image",
    "approval_signature_image",
    "ds_provider",
    "ds_username",
    "ds_password",
    "misa_signature_images"
)
SELECT
    u."username",
    NULL,
    u."branch_id",
    u."employee_code",
    u."full_name",
    u."email",
    u."phone",
    u."birth_date",
    u."hometown",
    u."department_id",
    COALESCE(u."bravo_department_ids", '[]'::jsonb),
    COALESCE(u."bravo_department_names", '[]'::jsonb),
    u."bravo_job_title_name",
    u."position_id",
    u."role_id",
    u."join_date",
    u."status",
    u."display_name",
    u."notification_phone",
    u."usb_token_code",
    u."ca_phone",
    u."cert_activated",
    u."avatar_url",
    u."last_login_at",
    u."created_at",
    u."updated_at",
    u."deleted_at",
    u."signature_image",
    u."initial_signature_image",
    u."approval_signature_image",
    u."ds_provider",
    u."ds_username",
    u."ds_password",
    u."misa_signature_images"
FROM "users" u;

CREATE UNIQUE INDEX "user_org_supplier_user_id_key" ON "user_org"("supplier_user_id");
CREATE UNIQUE INDEX "user_org_employee_code_key" ON "user_org"("employee_code");
CREATE UNIQUE INDEX "user_org_email_key" ON "user_org"("email");
CREATE UNIQUE INDEX "user_org_usb_token_code_key" ON "user_org"("usb_token_code");
CREATE INDEX "user_org_branch_id_department_id_idx" ON "user_org"("branch_id", "department_id");
CREATE INDEX "user_org_branch_id_role_id_idx" ON "user_org"("branch_id", "role_id");
CREATE INDEX "user_org_branch_id_status_idx" ON "user_org"("branch_id", "status");

ALTER TABLE "user_org"
  ADD CONSTRAINT "user_org_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_org"
  ADD CONSTRAINT "user_org_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_org"
  ADD CONSTRAINT "user_org_position_id_fkey"
  FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_org"
  ADD CONSTRAINT "user_org_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 2. Migrate FK columns: add username column → backfill → drop old → FK to user_org
-- ---------------------------------------------------------------------------

-- ai_chat_histories.user_id → username
ALTER TABLE "ai_chat_histories" ADD COLUMN "username" VARCHAR(50);
UPDATE "ai_chat_histories" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "ai_chat_histories" DROP CONSTRAINT IF EXISTS "ai_chat_histories_user_id_fkey";
DROP INDEX IF EXISTS "ai_chat_histories_user_id_key";
ALTER TABLE "ai_chat_histories" DROP COLUMN "user_id";
ALTER TABLE "ai_chat_histories" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX "ai_chat_histories_username_key" ON "ai_chat_histories"("username");
ALTER TABLE "ai_chat_histories"
  ADD CONSTRAINT "ai_chat_histories_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- departments.manager_id → manager_username
ALTER TABLE "departments" ADD COLUMN "manager_username" VARCHAR(50);
UPDATE "departments" t
SET "manager_username" = u."username"
FROM "users" u
WHERE u."id" = t."manager_id";
ALTER TABLE "departments" DROP CONSTRAINT IF EXISTS "departments_manager_id_fkey";
ALTER TABLE "departments" DROP COLUMN "manager_id";
ALTER TABLE "departments"
  ADD CONSTRAINT "departments_manager_username_fkey"
  FOREIGN KEY ("manager_username") REFERENCES "user_org"("username") ON DELETE SET NULL ON UPDATE CASCADE;

-- department_group_members.user_id → username
ALTER TABLE "department_group_members" ADD COLUMN "username" VARCHAR(50);
UPDATE "department_group_members" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "department_group_members" DROP CONSTRAINT IF EXISTS "department_group_members_user_id_fkey";
DROP INDEX IF EXISTS "department_group_members_group_id_user_id_key";
DROP INDEX IF EXISTS "department_group_members_user_id_idx";
ALTER TABLE "department_group_members" DROP COLUMN "user_id";
ALTER TABLE "department_group_members" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX "department_group_members_group_id_username_key"
  ON "department_group_members"("group_id", "username");
CREATE INDEX "department_group_members_username_idx" ON "department_group_members"("username");
ALTER TABLE "department_group_members"
  ADD CONSTRAINT "department_group_members_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- document_types.created_by → created_by_username
ALTER TABLE "document_types" ADD COLUMN "created_by_username" VARCHAR(50);
UPDATE "document_types" t
SET "created_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."created_by";
ALTER TABLE "document_types" DROP CONSTRAINT IF EXISTS "document_types_created_by_fkey";
DROP INDEX IF EXISTS "document_types_created_by_idx";
ALTER TABLE "document_types" DROP COLUMN "created_by";
CREATE INDEX "document_types_created_by_username_idx" ON "document_types"("created_by_username");
ALTER TABLE "document_types"
  ADD CONSTRAINT "document_types_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_org"("username") ON DELETE SET NULL ON UPDATE CASCADE;

-- workflows.created_by → created_by_username
ALTER TABLE "workflows" ADD COLUMN "created_by_username" VARCHAR(50);
UPDATE "workflows" t
SET "created_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."created_by";
ALTER TABLE "workflows" DROP CONSTRAINT IF EXISTS "workflows_created_by_fkey";
ALTER TABLE "workflows" DROP COLUMN "created_by";
ALTER TABLE "workflows"
  ADD CONSTRAINT "workflows_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_org"("username") ON DELETE SET NULL ON UPDATE CASCADE;

-- documents.created_by → created_by_username
ALTER TABLE "documents" ADD COLUMN "created_by_username" VARCHAR(50);
UPDATE "documents" t
SET "created_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."created_by";
ALTER TABLE "documents" DROP CONSTRAINT IF EXISTS "documents_created_by_fkey";
DROP INDEX IF EXISTS "documents_branch_id_created_by_idx";
DROP INDEX IF EXISTS "documents_branch_id_status_created_by_created_at_idx";
ALTER TABLE "documents" DROP COLUMN "created_by";
ALTER TABLE "documents" ALTER COLUMN "created_by_username" SET NOT NULL;
CREATE INDEX "documents_branch_id_created_by_username_idx"
  ON "documents"("branch_id", "created_by_username");
CREATE INDEX "documents_branch_id_status_created_by_username_created_at_idx"
  ON "documents"("branch_id", "status", "created_by_username", "created_at");
ALTER TABLE "documents"
  ADD CONSTRAINT "documents_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- doc_attachments.uploaded_by → uploaded_by_username
ALTER TABLE "doc_attachments" ADD COLUMN "uploaded_by_username" VARCHAR(50);
UPDATE "doc_attachments" t
SET "uploaded_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."uploaded_by";
ALTER TABLE "doc_attachments" DROP CONSTRAINT IF EXISTS "doc_attachments_uploaded_by_fkey";
ALTER TABLE "doc_attachments" DROP COLUMN "uploaded_by";
ALTER TABLE "doc_attachments" ALTER COLUMN "uploaded_by_username" SET NOT NULL;
ALTER TABLE "doc_attachments"
  ADD CONSTRAINT "doc_attachments_uploaded_by_username_fkey"
  FOREIGN KEY ("uploaded_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- document_repository_files.uploaded_by → uploaded_by_username
ALTER TABLE "document_repository_files" ADD COLUMN "uploaded_by_username" VARCHAR(50);
UPDATE "document_repository_files" t
SET "uploaded_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."uploaded_by";
ALTER TABLE "document_repository_files" DROP CONSTRAINT IF EXISTS "document_repository_files_uploaded_by_fkey";
DROP INDEX IF EXISTS "document_repository_files_branch_id_uploaded_by_created_at_idx";
ALTER TABLE "document_repository_files" DROP COLUMN "uploaded_by";
ALTER TABLE "document_repository_files" ALTER COLUMN "uploaded_by_username" SET NOT NULL;
CREATE INDEX "document_repository_files_branch_id_uploaded_by_username_created_at_idx"
  ON "document_repository_files"("branch_id", "uploaded_by_username", "created_at");
ALTER TABLE "document_repository_files"
  ADD CONSTRAINT "document_repository_files_uploaded_by_username_fkey"
  FOREIGN KEY ("uploaded_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- document_repository_folders.created_by → created_by_username
ALTER TABLE "document_repository_folders" ADD COLUMN "created_by_username" VARCHAR(50);
UPDATE "document_repository_folders" t
SET "created_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."created_by";
ALTER TABLE "document_repository_folders" DROP CONSTRAINT IF EXISTS "document_repository_folders_created_by_fkey";
ALTER TABLE "document_repository_folders" DROP COLUMN "created_by";
ALTER TABLE "document_repository_folders" ALTER COLUMN "created_by_username" SET NOT NULL;
ALTER TABLE "document_repository_folders"
  ADD CONSTRAINT "document_repository_folders_created_by_username_fkey"
  FOREIGN KEY ("created_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- document_repository_file_viewers.user_id → username
ALTER TABLE "document_repository_file_viewers" ADD COLUMN "username" VARCHAR(50);
UPDATE "document_repository_file_viewers" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "document_repository_file_viewers" DROP CONSTRAINT IF EXISTS "document_repository_file_viewers_user_id_fkey";
DROP INDEX IF EXISTS "document_repository_file_viewers_file_id_user_id_key";
DROP INDEX IF EXISTS "document_repository_file_viewers_user_id_idx";
ALTER TABLE "document_repository_file_viewers" DROP COLUMN "user_id";
ALTER TABLE "document_repository_file_viewers" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX "document_repository_file_viewers_file_id_username_key"
  ON "document_repository_file_viewers"("file_id", "username");
CREATE INDEX "document_repository_file_viewers_username_idx"
  ON "document_repository_file_viewers"("username");
ALTER TABLE "document_repository_file_viewers"
  ADD CONSTRAINT "document_repository_file_viewers_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- doc_approvals.approver_id → approver_username; delegated_to_user_id → delegated_to_username
ALTER TABLE "doc_approvals" ADD COLUMN "approver_username" VARCHAR(50);
ALTER TABLE "doc_approvals" ADD COLUMN "delegated_to_username" VARCHAR(50);
UPDATE "doc_approvals" t
SET "approver_username" = u."username"
FROM "users" u
WHERE u."id" = t."approver_id";
UPDATE "doc_approvals" t
SET "delegated_to_username" = u."username"
FROM "users" u
WHERE u."id" = t."delegated_to_user_id";
ALTER TABLE "doc_approvals" DROP CONSTRAINT IF EXISTS "doc_approvals_approver_id_fkey";
ALTER TABLE "doc_approvals" DROP CONSTRAINT IF EXISTS "doc_approvals_delegated_to_user_id_fkey";
DROP INDEX IF EXISTS "doc_approvals_approver_id_idx";
DROP INDEX IF EXISTS "doc_approvals_branch_id_approver_id_status_created_at_idx";
ALTER TABLE "doc_approvals" DROP COLUMN "approver_id";
ALTER TABLE "doc_approvals" DROP COLUMN "delegated_to_user_id";
ALTER TABLE "doc_approvals" ALTER COLUMN "approver_username" SET NOT NULL;
CREATE INDEX "doc_approvals_approver_username_idx" ON "doc_approvals"("approver_username");
CREATE INDEX "doc_approvals_branch_id_approver_username_status_created_at_idx"
  ON "doc_approvals"("branch_id", "approver_username", "status", "created_at");
ALTER TABLE "doc_approvals"
  ADD CONSTRAINT "doc_approvals_approver_username_fkey"
  FOREIGN KEY ("approver_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "doc_approvals"
  ADD CONSTRAINT "doc_approvals_delegated_to_username_fkey"
  FOREIGN KEY ("delegated_to_username") REFERENCES "user_org"("username") ON DELETE SET NULL ON UPDATE CASCADE;

-- doc_signatures.signer_id → signer_username
ALTER TABLE "doc_signatures" ADD COLUMN "signer_username" VARCHAR(50);
UPDATE "doc_signatures" t
SET "signer_username" = u."username"
FROM "users" u
WHERE u."id" = t."signer_id";
ALTER TABLE "doc_signatures" DROP CONSTRAINT IF EXISTS "doc_signatures_signer_id_fkey";
DROP INDEX IF EXISTS "doc_signatures_signer_id_idx";
ALTER TABLE "doc_signatures" DROP COLUMN "signer_id";
ALTER TABLE "doc_signatures" ALTER COLUMN "signer_username" SET NOT NULL;
CREATE INDEX "doc_signatures_signer_username_idx" ON "doc_signatures"("signer_username");
ALTER TABLE "doc_signatures"
  ADD CONSTRAINT "doc_signatures_signer_username_fkey"
  FOREIGN KEY ("signer_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- doc_publish.published_by → published_by_username
ALTER TABLE "doc_publish" ADD COLUMN "published_by_username" VARCHAR(50);
UPDATE "doc_publish" t
SET "published_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."published_by";
ALTER TABLE "doc_publish" DROP CONSTRAINT IF EXISTS "doc_publish_published_by_fkey";
ALTER TABLE "doc_publish" DROP COLUMN "published_by";
ALTER TABLE "doc_publish" ALTER COLUMN "published_by_username" SET NOT NULL;
ALTER TABLE "doc_publish"
  ADD CONSTRAINT "doc_publish_published_by_username_fkey"
  FOREIGN KEY ("published_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- doc_history.user_id → username
ALTER TABLE "doc_history" ADD COLUMN "username" VARCHAR(50);
UPDATE "doc_history" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "doc_history" DROP CONSTRAINT IF EXISTS "doc_history_user_id_fkey";
DROP INDEX IF EXISTS "doc_history_user_id_idx";
ALTER TABLE "doc_history" DROP COLUMN "user_id";
ALTER TABLE "doc_history" ALTER COLUMN "username" SET NOT NULL;
CREATE INDEX "doc_history_username_idx" ON "doc_history"("username");
ALTER TABLE "doc_history"
  ADD CONSTRAINT "doc_history_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- doc_revisions.changed_by → changed_by_username
ALTER TABLE "doc_revisions" ADD COLUMN "changed_by_username" VARCHAR(50);
UPDATE "doc_revisions" t
SET "changed_by_username" = u."username"
FROM "users" u
WHERE u."id" = t."changed_by";
ALTER TABLE "doc_revisions" DROP CONSTRAINT IF EXISTS "doc_revisions_changed_by_fkey";
ALTER TABLE "doc_revisions" DROP COLUMN "changed_by";
ALTER TABLE "doc_revisions" ALTER COLUMN "changed_by_username" SET NOT NULL;
ALTER TABLE "doc_revisions"
  ADD CONSTRAINT "doc_revisions_changed_by_username_fkey"
  FOREIGN KEY ("changed_by_username") REFERENCES "user_org"("username") ON DELETE RESTRICT ON UPDATE CASCADE;

-- system_logs.user_id → username (nullable)
ALTER TABLE "system_logs" ADD COLUMN "username" VARCHAR(50);
UPDATE "system_logs" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "system_logs" DROP CONSTRAINT IF EXISTS "system_logs_user_id_fkey";
DROP INDEX IF EXISTS "system_logs_user_id_idx";
ALTER TABLE "system_logs" DROP COLUMN "user_id";
CREATE INDEX "system_logs_username_idx" ON "system_logs"("username");
ALTER TABLE "system_logs"
  ADD CONSTRAINT "system_logs_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE SET NULL ON UPDATE CASCADE;

-- notifications.user_id → username
ALTER TABLE "notifications" ADD COLUMN "username" VARCHAR(50);
UPDATE "notifications" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "notifications" DROP CONSTRAINT IF EXISTS "notifications_user_id_fkey";
DROP INDEX IF EXISTS "notifications_user_id_idx";
DROP INDEX IF EXISTS "notifications_user_id_is_read_idx";
DROP INDEX IF EXISTS "notifications_branch_id_user_id_is_read_created_at_idx";
ALTER TABLE "notifications" DROP COLUMN "user_id";
ALTER TABLE "notifications" ALTER COLUMN "username" SET NOT NULL;
CREATE INDEX "notifications_username_idx" ON "notifications"("username");
CREATE INDEX "notifications_username_is_read_idx" ON "notifications"("username", "is_read");
CREATE INDEX "notifications_branch_id_username_is_read_created_at_idx"
  ON "notifications"("branch_id", "username", "is_read", "created_at" DESC);
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- user_certificates.user_id → username
ALTER TABLE "user_certificates" ADD COLUMN "username" VARCHAR(50);
UPDATE "user_certificates" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "user_certificates" DROP CONSTRAINT IF EXISTS "user_certificates_user_id_fkey";
DROP INDEX IF EXISTS "user_certificates_user_id_idx";
ALTER TABLE "user_certificates" DROP COLUMN "user_id";
ALTER TABLE "user_certificates" ALTER COLUMN "username" SET NOT NULL;
CREATE INDEX "user_certificates_username_idx" ON "user_certificates"("username");
ALTER TABLE "user_certificates"
  ADD CONSTRAINT "user_certificates_username_fkey"
  FOREIGN KEY ("username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- sign_delegations.delegator_id/delegate_id → delegator_username/delegate_username
ALTER TABLE "sign_delegations" ADD COLUMN "delegator_username" VARCHAR(50);
ALTER TABLE "sign_delegations" ADD COLUMN "delegate_username" VARCHAR(50);
UPDATE "sign_delegations" t
SET "delegator_username" = u."username"
FROM "users" u
WHERE u."id" = t."delegator_id";
UPDATE "sign_delegations" t
SET "delegate_username" = u."username"
FROM "users" u
WHERE u."id" = t."delegate_id";
ALTER TABLE "sign_delegations" DROP CONSTRAINT IF EXISTS "sign_delegations_delegator_id_fkey";
ALTER TABLE "sign_delegations" DROP CONSTRAINT IF EXISTS "sign_delegations_delegate_id_fkey";
DROP INDEX IF EXISTS "sign_delegations_delegator_id_idx";
DROP INDEX IF EXISTS "sign_delegations_delegate_id_idx";
ALTER TABLE "sign_delegations" DROP COLUMN "delegator_id";
ALTER TABLE "sign_delegations" DROP COLUMN "delegate_id";
ALTER TABLE "sign_delegations" ALTER COLUMN "delegator_username" SET NOT NULL;
ALTER TABLE "sign_delegations" ALTER COLUMN "delegate_username" SET NOT NULL;
CREATE INDEX "sign_delegations_delegator_username_idx" ON "sign_delegations"("delegator_username");
CREATE INDEX "sign_delegations_delegate_username_idx" ON "sign_delegations"("delegate_username");
ALTER TABLE "sign_delegations"
  ADD CONSTRAINT "sign_delegations_delegator_username_fkey"
  FOREIGN KEY ("delegator_username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sign_delegations"
  ADD CONSTRAINT "sign_delegations_delegate_username_fkey"
  FOREIGN KEY ("delegate_username") REFERENCES "user_org"("username") ON DELETE CASCADE ON UPDATE CASCADE;

-- signing_sessions.user_id → username (no FK; convert user id → username)
ALTER TABLE "signing_sessions" ADD COLUMN "username" VARCHAR(50);
UPDATE "signing_sessions" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
DROP INDEX IF EXISTS "signing_sessions_branch_id_document_id_user_id_status_idx";
ALTER TABLE "signing_sessions" DROP COLUMN "user_id";
ALTER TABLE "signing_sessions" ALTER COLUMN "username" SET NOT NULL;
CREATE INDEX "signing_sessions_branch_id_document_id_username_status_idx"
  ON "signing_sessions"("branch_id", "document_id", "username", "status");

-- user_device_tokens.user_id → username
ALTER TABLE "user_device_tokens" ADD COLUMN "username" VARCHAR(50);
UPDATE "user_device_tokens" t
SET "username" = u."username"
FROM "users" u
WHERE u."id" = t."user_id";
ALTER TABLE "user_device_tokens" DROP CONSTRAINT IF EXISTS "user_device_tokens_user_id_token_key";
DROP INDEX IF EXISTS "user_device_tokens_user_id_token_key";
ALTER TABLE "user_device_tokens" DROP COLUMN "user_id";
-- Drop rows that could not be resolved (orphaned tokens)
DELETE FROM "user_device_tokens" WHERE "username" IS NULL;
ALTER TABLE "user_device_tokens" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX "user_device_tokens_username_token_key"
  ON "user_device_tokens"("username", "token");

-- ---------------------------------------------------------------------------
-- 3. workflow_steps / workflow_step_assignees: assignee_id Int → VARCHAR(50)
--    When assignee_type = 'user', store username; otherwise store id as text
-- ---------------------------------------------------------------------------
ALTER TABLE "workflow_steps" ADD COLUMN "assignee_id_new" VARCHAR(50);
UPDATE "workflow_steps" ws
SET "assignee_id_new" = u."username"
FROM "users" u
WHERE ws."assignee_type" = 'user'
  AND ws."assignee_id" IS NOT NULL
  AND ws."assignee_id" = u."id";
UPDATE "workflow_steps"
SET "assignee_id_new" = "assignee_id"::text
WHERE "assignee_type" IS DISTINCT FROM 'user'
  AND "assignee_id" IS NOT NULL;
ALTER TABLE "workflow_steps" DROP COLUMN "assignee_id";
ALTER TABLE "workflow_steps" RENAME COLUMN "assignee_id_new" TO "assignee_id";

ALTER TABLE "workflow_step_assignees" ADD COLUMN "assignee_id_new" VARCHAR(50);
UPDATE "workflow_step_assignees" wsa
SET "assignee_id_new" = u."username"
FROM "users" u
WHERE wsa."assignee_type" = 'user'
  AND wsa."assignee_id" IS NOT NULL
  AND wsa."assignee_id" = u."id";
UPDATE "workflow_step_assignees"
SET "assignee_id_new" = "assignee_id"::text
WHERE "assignee_type" IS DISTINCT FROM 'user'
  AND "assignee_id" IS NOT NULL;
ALTER TABLE "workflow_step_assignees" DROP COLUMN "assignee_id";
ALTER TABLE "workflow_step_assignees" RENAME COLUMN "assignee_id_new" TO "assignee_id";

-- ---------------------------------------------------------------------------
-- 4. Drop local-auth tables and old users table
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS "password_history";
DROP TABLE IF EXISTS "password_resets";
-- Bảng nhiều role theo user (legacy) — không còn trong schema UserOrg
DROP TABLE IF EXISTS "user_roles";

-- Drop FKs from users before dropping the table (defensive if any remain)
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_branch_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_department_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_position_id_fkey";
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_id_fkey";

DROP TABLE IF EXISTS "users";

COMMIT;
