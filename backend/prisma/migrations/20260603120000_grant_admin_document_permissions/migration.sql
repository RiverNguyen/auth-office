-- Gán quyền văn bản (DOC_*) cho ROLE_ADMIN nếu thiếu (seed dev từng loại trừ)
INSERT INTO role_permissions (role_id, permission_id, created_at)
SELECT r.id, p.id, NOW()
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'ROLE_ADMIN'
  AND p.code LIKE 'DOC_%'
  AND NOT EXISTS (
    SELECT 1
    FROM role_permissions rp
    WHERE rp.role_id = r.id
      AND rp.permission_id = p.id
  );
