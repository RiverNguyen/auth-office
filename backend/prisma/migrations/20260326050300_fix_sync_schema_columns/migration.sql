-- Backfill missing schema changes for legacy DBs where migration history was resolved.

DROP INDEX IF EXISTS "customers_branch_id_status_idx";

ALTER TABLE IF EXISTS "customers"
  ALTER COLUMN "branch_id" DROP NOT NULL,
  ALTER COLUMN "full_name" TYPE VARCHAR(200),
  ALTER COLUMN "phone" TYPE VARCHAR(20),
  ALTER COLUMN "address" TYPE VARCHAR(500);

ALTER TABLE IF EXISTS "doc_signatures"
  ADD COLUMN IF NOT EXISTS "attachment_id" INTEGER,
  ADD COLUMN IF NOT EXISTS "h_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "is_confirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_draft" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "page" INTEGER,
  ADD COLUMN IF NOT EXISTS "signature_type" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "w_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "x_percent" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "y_percent" DOUBLE PRECISION;

ALTER TABLE IF EXISTS "documents"
  DROP COLUMN IF EXISTS "notes",
  ADD COLUMN IF NOT EXISTS "contract_value" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "specific_assignees" JSONB;

ALTER TABLE IF EXISTS "positions"
  ADD COLUMN IF NOT EXISTS "quota" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE IF EXISTS "users"
  ADD COLUMN IF NOT EXISTS "signature_image" VARCHAR(500);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'doc_signatures'
  ) THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS "doc_signatures_document_id_attachment_id_signer_id_key" ON "doc_signatures" ("document_id", "attachment_id", "signer_id")';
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

