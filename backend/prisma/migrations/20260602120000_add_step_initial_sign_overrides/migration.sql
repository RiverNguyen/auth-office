-- AlterTable
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "step_initial_sign_overrides" JSONB;
