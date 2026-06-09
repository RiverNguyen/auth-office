-- AlterTable
ALTER TABLE "positions" ADD COLUMN "bravo_id" INTEGER;
ALTER TABLE "positions" ADD COLUMN "bravo_row_id" VARCHAR(50);
ALTER TABLE "positions" ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

-- Backfill RowId from legacy description field
UPDATE "positions"
SET "bravo_row_id" = "description"
WHERE "description" IS NOT NULL
  AND TRIM("description") <> ''
  AND "bravo_row_id" IS NULL;
