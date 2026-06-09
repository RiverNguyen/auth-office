-- CLEAN UP (Optional: Uncomment if you want to clear existing data)
-- TRUNCATE TABLE notifications, ai_search_index, doc_history, doc_revisions, doc_publish, doc_signatures, doc_approvals, doc_attachments, documents, workflow_steps, workflows, document_types, password_history, user_certificates, sign_delegations, users, departments, positions, role_permissions, permissions, roles, branches RESTART IDENTITY CASCADE;

-- 1. BRANCHES
INSERT INTO branches (name, code, region, address, status, created_at, updated_at)
VALUES ('Tổng công ty Bateco', 'BATECO_HQ', 'Miền Bắc', 'Số 1 Liễu Giai, Ba Đình, Hà Nội', 'active', NOW(), NOW());

-- 2. ROLES (branch_id level)
INSERT INTO roles (branch_id, name, code, description, status, is_system, created_at, updated_at)
VALUES 
(1, 'Quản trị hệ thống', 'ROLE_ADMIN', 'Toàn quyền quản trị', 'active', true, NOW(), NOW()),
(1, 'Nhân viên', 'ROLE_EMPLOYEE', 'Soạn thảo văn bản', 'active', true, NOW(), NOW()),
(1, 'Trưởng phòng', 'ROLE_MANAGER', 'Duyệt cấp phòng', 'active', true, NOW(), NOW()),
(1, 'Lãnh đạo', 'ROLE_DIRECTOR', 'Ký văn bản', 'active', true, NOW(), NOW()),
(1, 'Văn thư', 'ROLE_SECRETARY', 'Ban hành văn bản', 'active', true, NOW(), NOW());

-- 3. DEPARTMENTS
INSERT INTO departments (branch_id, name, code, description, status, sort_order, created_at, updated_at)
VALUES 
(1, 'Ban Giám đốc', 'DEPT_BGD', 'Ban lãnh đạo công ty', 'active', 1, NOW(), NOW()),
(1, 'Phòng Hành chính', 'DEPT_HC', 'Hành chính tổng hợp', 'active', 2, NOW(), NOW()),
(1, 'Phòng Kinh doanh', 'DEPT_KD', 'Kinh doanh và Marketing', 'active', 3, NOW(), NOW());

-- 4. POSITIONS
INSERT INTO positions (branch_id, name, code, description, level, status, created_at, updated_at)
VALUES 
(1, 'Giám đốc', 'POS_GD', 'Giám đốc điều hành', 5, 'active', NOW(), NOW()),
(1, 'Trưởng phòng', 'POS_TP', 'Trưởng đơn vị', 3, 'active', NOW(), NOW()),
(1, 'Nhân viên', 'POS_NV', 'Chuyên viên nghiệp vụ', 1, 'active', NOW(), NOW()),
(1, 'Văn thư', 'POS_VT', 'Chuyên viên văn thư', 1, 'active', NOW(), NOW());

-- 5. USERS (Password: admin123 -> $2b$10$7j4XN2Xv6o2G2G2G2G2G2e)
INSERT INTO users (branch_id, employee_code, full_name, username, password_hash, email, phone, department_id, position_id, role_id, status, cert_activated, created_at, updated_at)
VALUES 
(1, 'ADM001', 'Nguyễn Văn Admin', 'admin', '$2b$10$uA3f3pU5Uv4oA9m8H7B6E.6qWkM6O5y3Y6V8JpX9q8y7m6n5b4v3c', 'admin@bateco.vn', '0912345678', 1, 1, 1, 'active', true, NOW(), NOW()),
(1, 'EOFF002', 'Lê Thị Nhân Viên', 'nhanvien', '$2b$10$uA3f3pU5Uv4oA9m8H7B6E.6qWkM6O5y3Y6V8JpX9q8y7m6n5b4v3c', 'nhanvien@bateco.vn', '0912345679', 2, 3, 2, 'active', false, NOW(), NOW()),
(1, 'NV003', 'Trần Văn Trưởng Phòng', 'truongphong', '$2b$10$uA3f3pU5Uv4oA9m8H7B6E.6qWkM6O5y3Y6V8JpX9q8y7m6n5b4v3c', 'manager@bateco.vn', '0912345680', 2, 2, 3, 'active', true, NOW(), NOW()),
(1, 'NV004', 'Phạm Thị Lãnh Đạo', 'giamdoc', '$2b$10$uA3f3pU5Uv4oA9m8H7B6E.6qWkM6O5y3Y6V8JpX9q8y7m6n5b4v3c', 'director@bateco.vn', '0912345681', 1, 1, 4, 'active', true, NOW(), NOW()),
(1, 'EOFF005', 'Bùi Văn Văn Thư', 'vanthu', '$2b$10$uA3f3pU5Uv4oA9m8H7B6E.6qWkM6O5y3Y6V8JpX9q8y7m6n5b4v3c', 'secretary@bateco.vn', '0912345682', 2, 4, 5, 'active', false, NOW(), NOW());

-- 6. DOCUMENT TYPES
INSERT INTO document_types (branch_id, name, code, description, template, status, created_at, updated_at)
VALUES 
(1, 'Công văn', 'CV', 'Các loại công văn đi/đến', '<html><body>Nội dung công văn: {{title}}</body></html>', 'active', NOW(), NOW()),
(1, 'Quyết định', 'QD', 'Quyết định của ban giám đốc', '<html><body>Quyết định về việc: {{title}}</body></html>', 'active', NOW(), NOW()),
(1, 'Tờ trình', 'TT', 'Tờ trình phê duyệt kinh phí/dự án', '<html><body>Kính gửi ban giám đốc...</body></html>', 'active', NOW(), NOW());

-- 7. WORKFLOWS
INSERT INTO workflows (branch_id, name, code, description, document_type_id, status, created_by, created_at, updated_at)
VALUES 
(1, 'Luồng phê duyệt Công văn', 'WF_CV', 'Sửa -> Duyệt -> Ký', 1, 'active', 1, NOW(), NOW()),
(1, 'Luồng phê duyệt Quyết định', 'WF_QD', 'Trình -> Chánh VP -> GĐ Ký', 2, 'active', 1, NOW(), NOW()),
(1, 'Luồng phê duyệt Tờ trình', 'WF_TT', 'Trình -> Trưởng phòng -> Kế toán -> GĐ', 3, 'active', 1, NOW(), NOW());

-- 8. WORKFLOW STEPS
-- WF_CV
INSERT INTO workflow_steps (workflow_id, step_order, step_name, action_type, assignee_type, assignee_id, deadline_hours, allow_delegate, created_at)
VALUES 
(1, 1, 'Soạn thảo', 'submit', 'user', 2, 24, true, NOW()),
(1, 2, 'Trưởng phòng Duyệt', 'approve', 'role', 3, 48, true, NOW()),
(1, 3, 'Giám đốc Ký', 'sign', 'role', 4, 72, true, NOW());

-- WF_QD
INSERT INTO workflow_steps (workflow_id, step_order, step_name, action_type, assignee_type, assignee_id, deadline_hours, allow_delegate, created_at)
VALUES 
(2, 1, 'Trình quyết định', 'submit', 'user', 1, 24, false, NOW()),
(2, 2, 'Ký ban hành', 'sign', 'user', 4, 48, true, NOW()),
(2, 3, 'Ban hành', 'publish', 'user', 5, 24, true, NOW());

-- 9. DOCUMENTS (Various statuses)
-- 1. Draft
INSERT INTO documents (branch_id, document_number, title, document_type_id, workflow_id, created_by, urgency, status, current_step, created_at, updated_at)
VALUES (1, 'DOC-2026-0001', 'Công văn về việc nghỉ lễ 30/4', 1, 1, 2, 'thuong', 'draft', 1, NOW(), NOW());

-- 2. Submitted (Pending Approval)
INSERT INTO documents (branch_id, document_number, title, document_type_id, workflow_id, created_by, urgency, status, current_step, submitted_at, created_at, updated_at)
VALUES (1, 'DOC-2026-0002', 'Quyết định khen thưởng quý I', 2, 2, 1, 'khan', 'reviewing', 2, NOW(), NOW(), NOW());

-- 3. Signing (Pending Signature)
INSERT INTO documents (branch_id, document_number, title, document_type_id, workflow_id, created_by, urgency, status, current_step, submitted_at, created_at, updated_at)
VALUES (1, 'DOC-2026-0003', 'Tờ trình mua sắm máy in cho phòng HC', 3, 3, 2, 'hoatoc', 'signing', 3, NOW(), NOW(), NOW());

-- 4. Published
INSERT INTO documents (branch_id, document_number, title, document_type_id, workflow_id, created_by, urgency, status, current_step, submitted_at, completed_at, created_at, updated_at)
VALUES (1, 'DOC-2026-0004', 'Nội quy phòng cháy chữa cháy 2026', 1, 1, 5, 'thuong', 'published', 4, NOW() - INTERVAL '2 days', NOW(), NOW(), NOW());

-- 10. DOC APPROVALS (For Document 2)
INSERT INTO doc_approvals (branch_id, document_id, step_id, approver_id, action, comment, status, deadline, created_at)
VALUES (1, 2, 4, 3, 'pending', NULL, 'waiting', NOW() + INTERVAL '2 days', NOW());

-- 11. DOC SIGNATURES (For Document 4)
INSERT INTO doc_signatures (branch_id, document_id, signer_id, sign_time, sign_method, ip_address, device_info, signature_hash, status, created_at)
VALUES (1, 4, 4, NOW() - INTERVAL '1 day', 'soft_cert', '127.0.0.1', 'Chrome Windows', 'hash_123456789', 'success', NOW());

-- 12. DOC PUBLISH (For Document 4)
INSERT INTO doc_publish (branch_id, document_id, published_by, publish_date, publish_number, distribution_scope, published_at)
VALUES (1, 4, 5, CURRENT_DATE, 'PB-2026-001', 'all', NOW());

-- 13. NOTIFICATIONS
INSERT INTO notifications (branch_id, user_id, title, message, type, reference_type, reference_id, is_read, created_at)
VALUES 
(1, 2, 'Văn bản đã được duyệt', 'Văn bản DOC-2026-0004 của bạn đã được Giám đốc ký duyệt.', 'success', 'document', 4, false, NOW()),
(1, 3, 'Cần phê duyệt văn bản', 'Bạn có 1 tờ trình mới đang chờ duyệt từ Lê Thị Nhân Viên.', 'approval', 'document', 2, false, NOW());

-- 14. AI SEARCH INDEX
INSERT INTO ai_search_index (branch_id, document_id, content_text, status, indexed_at, updated_at)
VALUES 
(1, 4, 'Nội quy phòng cháy chữa cháy năm 2026. Bao gồm các quy định về an toàn điện, bình cứu hỏa...', 'indexed', NOW(), NOW());
