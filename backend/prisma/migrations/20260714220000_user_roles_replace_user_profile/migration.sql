-- Replace user_profile with user_roles (username + role only). Drop FKs to user_profile.

CREATE TABLE IF NOT EXISTS "user_roles" (
    "username" VARCHAR(50) NOT NULL,
    "role_id" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("username")
);

-- Copy from user_profile if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profile'
  ) THEN
    INSERT INTO "user_roles" ("username", "role_id", "status", "created_at", "updated_at", "deleted_at")
    SELECT "username", "role_id", "status", "created_at", "updated_at", "deleted_at"
    FROM "user_profile"
    ON CONFLICT ("username") DO UPDATE SET
      "role_id" = EXCLUDED."role_id",
      "status" = EXCLUDED."status",
      "updated_at" = EXCLUDED."updated_at",
      "deleted_at" = EXCLUDED."deleted_at";
  END IF;
END $$;

-- Drop all FKs pointing at user_profile
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tc.constraint_name, tc.table_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
     AND ccu.table_schema = tc.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND ccu.table_name = 'user_profile'
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', r.table_name, r.constraint_name);
  END LOOP;
END $$;

-- Drop FK from user_profile to roles/branches before drop table
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_profile'
  ) THEN
    ALTER TABLE "user_profile" DROP CONSTRAINT IF EXISTS "user_profile_role_id_fkey";
    ALTER TABLE "user_profile" DROP CONSTRAINT IF EXISTS "user_profile_branch_id_fkey";
  END IF;
END $$;

DROP TABLE IF EXISTS "user_profile";
DROP TABLE IF EXISTS "user_org";

-- FK user_roles.role_id -> roles.id
ALTER TABLE "user_roles"
  DROP CONSTRAINT IF EXISTS "user_roles_role_id_fkey";
ALTER TABLE "user_roles"
  ADD CONSTRAINT "user_roles_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "user_roles_role_id_idx" ON "user_roles"("role_id");
CREATE INDEX IF NOT EXISTS "user_roles_status_idx" ON "user_roles"("status");
