-- Hồ sơ nhân sự (Portal ghi qua /internal/employee-files, nhân viên/HR thao tác trên Office)
CREATE TABLE "hr_file_nodes" (
    "id" VARCHAR(36) NOT NULL,
    "employee_username" VARCHAR(50) NOT NULL,
    "parent_id" VARCHAR(36),
    "type" VARCHAR(10) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(100),
    "mime_type" VARCHAR(255),
    "size" BIGINT NOT NULL DEFAULT 0,
    "checksum_sha256" VARCHAR(64),
    "source" VARCHAR(10),
    "external_key" VARCHAR(200),
    "note" VARCHAR(255),
    "created_by" VARCHAR(50) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "deleted_by" VARCHAR(50),

    CONSTRAINT "hr_file_nodes_pkey" PRIMARY KEY ("id")
);

-- PostgreSQL cho phép nhiều NULL trong unique index: file upload trên Office để trống external_key
CREATE UNIQUE INDEX "hr_file_nodes_external_key_key" ON "hr_file_nodes"("external_key");
CREATE INDEX "hr_file_nodes_employee_username_parent_id_idx" ON "hr_file_nodes"("employee_username", "parent_id");

INSERT INTO "permissions" ("code", "name", "module")
VALUES ('HR_FILES_MANAGE', 'Quản lý hồ sơ nhân sự của mọi nhân viên', 'hr-files')
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "module" = EXCLUDED."module";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'ROLE_ADMIN'
  AND p."code" = 'HR_FILES_MANAGE'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
