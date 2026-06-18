CREATE TABLE IF NOT EXISTS "document_repository_files" (
  "id" SERIAL PRIMARY KEY,
  "branch_id" INTEGER NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "description" TEXT,
  "original_name" VARCHAR(255) NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "file_path" VARCHAR(500) NOT NULL,
  "mime_type" VARCHAR(120),
  "file_size" INTEGER NOT NULL,
  "visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
  "uploaded_by" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "document_repository_files_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "document_repository_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "document_repository_file_viewers" (
  "id" SERIAL PRIMARY KEY,
  "file_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_repository_file_viewers_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "document_repository_files"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "document_repository_file_viewers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "document_repository_files_branch_id_visibility_created_at_idx" ON "document_repository_files"("branch_id", "visibility", "created_at");
CREATE INDEX IF NOT EXISTS "document_repository_files_branch_id_uploaded_by_created_at_idx" ON "document_repository_files"("branch_id", "uploaded_by", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "document_repository_file_viewers_file_id_user_id_key" ON "document_repository_file_viewers"("file_id", "user_id");
CREATE INDEX IF NOT EXISTS "document_repository_file_viewers_user_id_idx" ON "document_repository_file_viewers"("user_id");
