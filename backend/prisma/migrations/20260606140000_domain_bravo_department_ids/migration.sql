ALTER TABLE "domains" ADD COLUMN IF NOT EXISTS "bravo_department_ids" JSONB DEFAULT '[]';
