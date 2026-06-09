ALTER TABLE "workflows"
ADD COLUMN IF NOT EXISTS "bravo_department_ids" JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "bravo_department_names" JSONB DEFAULT '[]';

UPDATE "workflows" w
SET "bravo_department_ids" = d."bravo_department_ids"
FROM "domains" d
WHERE w."domain_id" = d."id"
  AND (
    w."bravo_department_ids" IS NULL
    OR w."bravo_department_ids"::text = '[]'
  );
