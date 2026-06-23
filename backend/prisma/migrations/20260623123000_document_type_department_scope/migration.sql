ALTER TABLE "document_types" ADD COLUMN "department_id" INTEGER;
ALTER TABLE "document_types" ADD COLUMN "created_by" INTEGER;

CREATE INDEX "document_types_branch_id_department_id_idx" ON "document_types"("branch_id", "department_id");
CREATE INDEX "document_types_created_by_idx" ON "document_types"("created_by");

ALTER TABLE "document_types" ADD CONSTRAINT "document_types_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
