ALTER TABLE "document_types"
ADD COLUMN "department_ids" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

UPDATE "document_types"
SET "department_ids" = ARRAY["department_id"]
WHERE "department_id" IS NOT NULL;

CREATE INDEX "document_types_branch_id_department_ids_idx"
ON "document_types"("branch_id");
