-- Quản lý file chỉ hiện với ai có FS_VIEW; mặc định chỉ admin, role khác bật trong Phân quyền
INSERT INTO "permissions" ("code", "name", "module")
VALUES
  ('FS_VIEW', 'Xem và dùng Quản lý file', 'fs'),
  ('FS_MANAGE', 'Quản lý file của người khác (file manager)', 'fs')
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "module" = EXCLUDED."module";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'ROLE_ADMIN'
  AND p."code" IN ('FS_VIEW', 'FS_MANAGE')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
