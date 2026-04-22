-- DropForeignKey
ALTER TABLE "digital_signature_apps" DROP CONSTRAINT "digital_signature_apps_branch_id_fkey";

-- AlterTable
ALTER TABLE "digital_signature_apps" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "signing_sessions" ALTER COLUMN "id" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "digital_signature_apps" ADD CONSTRAINT "digital_signature_apps_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
