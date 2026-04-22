-- NOTE:
-- This migration was originally generated to adjust FK/defaults on an existing table.
-- In some environments the table may not exist yet, so guard all operations.
DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM information_schema.tables
		WHERE table_schema = 'public'
			AND table_name = 'digital_signature_apps'
	) THEN
		IF EXISTS (
			SELECT 1
			FROM pg_constraint
			WHERE conname = 'digital_signature_apps_branch_id_fkey'
		) THEN
			ALTER TABLE "digital_signature_apps"
			DROP CONSTRAINT "digital_signature_apps_branch_id_fkey";
		END IF;

		ALTER TABLE "digital_signature_apps"
		ALTER COLUMN "updated_at" DROP DEFAULT;

		IF NOT EXISTS (
			SELECT 1
			FROM pg_constraint
			WHERE conname = 'digital_signature_apps_branch_id_fkey'
		) THEN
			ALTER TABLE "digital_signature_apps"
			ADD CONSTRAINT "digital_signature_apps_branch_id_fkey"
			FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
			ON DELETE CASCADE
			ON UPDATE CASCADE;
		END IF;
	END IF;
END $$;
