ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bravo_department_ids" JSONB DEFAULT '[]';

UPDATE "users"
SET "bravo_department_ids" = jsonb_build_array("bravo_department_id")
WHERE "bravo_department_id" IS NOT NULL
  AND ("bravo_department_ids" IS NULL OR "bravo_department_ids" = '[]'::jsonb);

ALTER TABLE "users" DROP COLUMN IF EXISTS "bravo_department_id";
