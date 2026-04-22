-- Bảng lĩnh vực (domains), liên kết phòng ban–lĩnh vực (department_domains),
-- và cột workflows.domain_id — khớp schema.prisma + seed-prod.ts.
-- Chạy: npx prisma migrate deploy (sau đó có thể npm run seed:prod để seed domain / gán phòng ban).

CREATE TABLE IF NOT EXISTS "domains" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "domains_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "domains_branch_id_code_key" ON "domains"("branch_id", "code");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'domains_branch_id_fkey') THEN
        ALTER TABLE "domains"
            ADD CONSTRAINT "domains_branch_id_fkey"
            FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "department_domains" (
    "id" SERIAL NOT NULL,
    "department_id" INTEGER NOT NULL,
    "domain_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "department_domains_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "department_domains_department_id_domain_id_key"
    ON "department_domains"("department_id", "domain_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'department_domains_department_id_fkey') THEN
        ALTER TABLE "department_domains"
            ADD CONSTRAINT "department_domains_department_id_fkey"
            FOREIGN KEY ("department_id") REFERENCES "departments"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'department_domains_domain_id_fkey') THEN
        ALTER TABLE "department_domains"
            ADD CONSTRAINT "department_domains_domain_id_fkey"
            FOREIGN KEY ("domain_id") REFERENCES "domains"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "domain_id" INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflows_domain_id_fkey') THEN
        ALTER TABLE "workflows"
            ADD CONSTRAINT "workflows_domain_id_fkey"
            FOREIGN KEY ("domain_id") REFERENCES "domains"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
