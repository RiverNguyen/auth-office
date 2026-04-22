-- Ensure department groups tables exist (legacy DBs created via db push may miss these)

CREATE TABLE IF NOT EXISTS "department_groups" (
  "id" SERIAL NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "department_id" INTEGER NOT NULL,
  "code" VARCHAR(30) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "tone" VARCHAR(20) NOT NULL DEFAULT 'mustard',
  "status" TEXT NOT NULL DEFAULT 'active',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "department_groups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "department_group_members" (
  "id" SERIAL NOT NULL,
  "group_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "department_group_members_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "department_groups_branch_id_department_id_idx"
  ON "department_groups" ("branch_id", "department_id");

CREATE UNIQUE INDEX IF NOT EXISTS "department_groups_branch_id_code_key"
  ON "department_groups" ("branch_id", "code");

CREATE UNIQUE INDEX IF NOT EXISTS "department_groups_branch_id_name_key"
  ON "department_groups" ("branch_id", "name");

CREATE INDEX IF NOT EXISTS "department_group_members_user_id_idx"
  ON "department_group_members" ("user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "department_group_members_group_id_user_id_key"
  ON "department_group_members" ("group_id", "user_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_groups_department_id_fkey'
  ) THEN
    ALTER TABLE "department_groups"
      ADD CONSTRAINT "department_groups_department_id_fkey"
      FOREIGN KEY ("department_id") REFERENCES "departments"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_groups_branch_id_fkey'
  ) THEN
    ALTER TABLE "department_groups"
      ADD CONSTRAINT "department_groups_branch_id_fkey"
      FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_group_members_group_id_fkey'
  ) THEN
    ALTER TABLE "department_group_members"
      ADD CONSTRAINT "department_group_members_group_id_fkey"
      FOREIGN KEY ("group_id") REFERENCES "department_groups"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'department_group_members_user_id_fkey'
  ) THEN
    ALTER TABLE "department_group_members"
      ADD CONSTRAINT "department_group_members_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

