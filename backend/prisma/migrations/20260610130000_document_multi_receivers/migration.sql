ALTER TABLE "documents"
ADD COLUMN IF NOT EXISTS "receiver_department_ids" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "receiver_bravo_department_ids" JSONB NOT NULL DEFAULT '[]';

UPDATE "documents"
SET "receiver_department_ids" = jsonb_build_array("receiver_department_id")
WHERE "receiver_department_id" IS NOT NULL
  AND ("receiver_department_ids" IS NULL OR "receiver_department_ids" = '[]'::jsonb);

UPDATE "documents"
SET "receiver_bravo_department_ids" = jsonb_build_array("receiver_bravo_department_id")
WHERE "receiver_bravo_department_id" IS NOT NULL
  AND ("receiver_bravo_department_ids" IS NULL OR "receiver_bravo_department_ids" = '[]'::jsonb);
