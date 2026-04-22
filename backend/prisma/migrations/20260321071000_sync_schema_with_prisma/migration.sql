-- Sync schema generated from current schema.prisma against initial migration.
-- This migration is written defensively to be safe on environments that may
-- already have some of these objects from manual `prisma db push`.

DROP INDEX IF EXISTS "customers_branch_id_status_idx";

ALTER TABLE "customers"
  ALTER COLUMN "branch_id" DROP NOT NULL,
  ALTER COLUMN "full_name" TYPE VARCHAR(200),
  ALTER COLUMN "phone" TYPE VARCHAR(20),
  ALTER COLUMN "address" TYPE VARCHAR(500);

ALTER TABLE "departments"
  ADD COLUMN IF NOT EXISTS "type" VARCHAR(50) NOT NULL DEFAULT 'department';

ALTER TABLE "doc_signatures"
  ADD COLUMN IF NOT EXISTS "attachment_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "h_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_draft" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "page" INTEGER,
  ADD COLUMN IF NOT EXISTS "signature_type" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "w_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "x_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "y_percent" DOUBLE PRECISION;

ALTER TABLE "documents"
  DROP COLUMN IF EXISTS "notes",
  ADD COLUMN IF NOT EXISTS "contract_value" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "specific_assignees" JSONB;

ALTER TABLE "positions"
  ADD COLUMN IF NOT EXISTS "quota" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "signature_image" VARCHAR(500);

CREATE TABLE IF NOT EXISTS "department_groups" (
  "id" SERIAL NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "department_id" INTEGER NOT NULL,
  "code" VARCHAR(30) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "tone" VARCHAR(20) NOT NULL DEFAULT 'mustard',
  "status" TEXT NOT NULL DEFAULT 'active',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "department_groups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "department_group_members" (
  "id" SERIAL NOT NULL,
  "group_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "department_group_members_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "department_groups_branch_id_department_id_idx"
  ON "department_groups" ("branch_id", "department_id");

CREATE UNIQUE INDEX IF NOT EXISTS "department_groups_branch_id_code_key"
  ON "department_groups" ("branch_id", "code");

CREATE UNIQUE INDEX IF NOT EXISTS "department_groups_branch_id_name_key"
  ON "department_groups" ("branch_id", "name");

CREATE INDEX IF NOT EXISTS "department_group_members_user_id_idx"
  ON "department_group_members" ("user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "department_group_members_group_id_user_id_key"
  ON "department_group_members" ("group_id", "user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "doc_signatures_document_id_attachment_id_signer_id_key"
  ON "doc_signatures" ("document_id", "attachment_id", "signer_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_groups_department_id_fkey'
  ) THEN
    ALTER TABLE "department_groups"
      ADD CONSTRAINT "department_groups_department_id_fkey"
      FOREIGN KEY ("department_id") REFERENCES "departments"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_groups_branch_id_fkey'
  ) THEN
    ALTER TABLE "department_groups"
      ADD CONSTRAINT "department_groups_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_group_members_group_id_fkey'
  ) THEN
    ALTER TABLE "department_group_members"
      ADD CONSTRAINT "department_group_members_group_id_fkey"
      FOREIGN KEY ("group_id") REFERENCES "department_groups"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_group_members_user_id_fkey'
  ) THEN
    ALTER TABLE "department_group_members"
      ADD CONSTRAINT "department_group_members_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'doc_signatures_attachment_id_fkey'
  ) THEN
    ALTER TABLE "doc_signatures"
      ADD CONSTRAINT "doc_signatures_attachment_id_fkey"
      FOREIGN KEY ("attachment_id") REFERENCES "doc_attachments"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
