INSERT INTO "permissions" ("code", "name", "module")
VALUES
  ('DOC_TYPE_CREATE', 'Tạo loại văn bản', 'documents'),
  ('DOC_TYPE_UPDATE', 'Chỉnh sửa loại văn bản', 'documents'),
  ('DOC_TYPE_DELETE', 'Xóa loại văn bản', 'documents')
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "module" = EXCLUDED."module";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'ROLE_ADMIN'
  AND p."code" IN ('DOC_TYPE_CREATE', 'DOC_TYPE_UPDATE', 'DOC_TYPE_DELETE')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
