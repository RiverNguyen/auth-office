ALTER TABLE "users"
ADD COLUMN IF NOT EXISTS "bravo_department_names" JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS "bravo_job_title_name" VARCHAR(100);
