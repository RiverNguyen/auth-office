-- File manager (/fs): file + folder, file thật trên MinIO/S3
-- CreateTable
CREATE TABLE "fs_nodes" (
    "id" VARCHAR(36) NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(10) NOT NULL,
    "parent_id" VARCHAR(36),
    "path" VARCHAR(2000) NOT NULL,
    "storage_key" VARCHAR(100),
    "mime_type" VARCHAR(255),
    "size" BIGINT NOT NULL DEFAULT 0,
    "owner_id" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "fs_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fs_nodes_branch_id_parent_id_idx" ON "fs_nodes"("branch_id", "parent_id");

-- CreateIndex
CREATE INDEX "fs_nodes_owner_id_idx" ON "fs_nodes"("owner_id");

