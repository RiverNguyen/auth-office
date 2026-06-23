-- CreateTable
CREATE TABLE "document_repository_folders" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "created_by" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "document_repository_folders_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "document_repository_files" ADD COLUMN "folder_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "document_repository_folders_branch_id_name_key" ON "document_repository_folders"("branch_id", "name");

-- CreateIndex
CREATE INDEX "document_repository_folders_branch_id_sort_order_idx" ON "document_repository_folders"("branch_id", "sort_order");

-- CreateIndex
CREATE INDEX "document_repository_files_branch_id_folder_id_created_at_idx" ON "document_repository_files"("branch_id", "folder_id", "created_at");

-- AddForeignKey
ALTER TABLE "document_repository_folders" ADD CONSTRAINT "document_repository_folders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_repository_folders" ADD CONSTRAINT "document_repository_folders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_repository_files" ADD CONSTRAINT "document_repository_files_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "document_repository_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
