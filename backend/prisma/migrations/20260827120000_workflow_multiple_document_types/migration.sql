ALTER TABLE "workflows" ADD COLUMN "document_type_ids" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

UPDATE "workflows"
SET "document_type_ids" = ARRAY["document_type_id"]
WHERE "document_type_id" IS NOT NULL;
