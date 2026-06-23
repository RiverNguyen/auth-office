import React, { useState, useEffect } from 'react';
import { Table, Checkbox, Button, Tag, message, Space, Spin, Tooltip, Select, Collapse, List } from 'antd';
import { SaveOutlined, ReloadOutlined } from '@ant-design/icons';
import permissionService, { Permission, RoleMatrixEntry } from '@/services/permissionService';
import authService from '@/services/authService';
import { useAuthStore } from '@/store/authStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';

type PermRow = {
    key: string;
    module: string;
    permissionName: string;
    permissionId?: number;
    permissionCode?: string;
    isGroup?: boolean;
    children?: PermRow[];
};


const PERM_MODULES: Record<string, string> = {
    users: 'Quản lý Người dùng',
    departments: 'Phòng ban & Tổ chức',
    documents: 'Văn bản',
    workflows: 'Luồng trình ký',
    roles: 'Vai trò',
    permissions: 'Phân quyền',
    admin: 'Hệ thống & Quản trị',
    analytics: 'Phân tích & Báo cáo',
    settings: 'Cài đặt hệ thống',
};

type PermissionMatrixPageProps = {
    /** Nếu có: chỉ các module này được bật/tắt; các module khác chỉ xem. */
    editableModules?: string[];
};

const isModuleEditable = (module: string, editableModules?: string[]) =>
    !editableModules || editableModules.includes(module);

const PermissionMatrixPage: React.FC<PermissionMatrixPageProps> = ({ editableModules }) => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const user = useAuthStore((s) => s.user);
    const canManagePermissions = user?.role === 'ADMIN' || user?.role === 'ROLE_ADMIN';
    const [, setPermissions] = useState<Permission[]>([]);
    const [roles, setRoles] = useState<RoleMatrixEntry[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    // changedRoles: roleId â†’ full new Set<permissionId>
    const [assignments, setAssignments] = useState<Record<number, Set<number>>>({});
    const [dirty, setDirty] = useState(false);
    const [treeData, setTreeData] = useState<PermRow[]>([]);
    const [mobileRoleId, setMobileRoleId] = useState<number | null>(null);

    const buildTree = (permissions: Permission[]): PermRow[] => {
        const groups: Record<string, Permission[]> = {};
        for (const p of permissions) {
            if (!groups[p.module]) groups[p.module] = [];
            groups[p.module].push(p);
        }
        return Object.entries(groups).map(([module, perms]) => ({
            key: `group_${module}`,
            module,
            permissionName: PERM_MODULES[module] || module,
            isGroup: true,
            children: perms.map(p => ({
                key: `perm_${p.id}`,
                module,
                permissionName: p.name,
                permissionId: p.id,
                permissionCode: p.code,
            })),
        }));
    };

    const load = () => {
        setLoading(true);
        permissionService.getMatrix()
            .then(data => {
                setPermissions(data.permissions);
                setRoles(data.matrix);
                setTreeData(buildTree(data.permissions));
                const init: Record<number, Set<number>> = {};
                for (const r of data.matrix) {
                    init[r.roleId] = new Set(r.permissionIds);
                }
                setAssignments(init);
                setDirty(false);
                setMobileRoleId((prev) => prev ?? data.matrix?.[0]?.roleId ?? null);
            })
            .catch(() => message.error('Không thể tải ma trận phân quyền'))
            .finally(() => setLoading(false));
    };
    useEffect(load, []);

    const toggle = (permId: number, roleId: number, r: PermRow) => {
        if (!canManagePermissions) {
            message.warning('Chỉ tài khoản Quản trị viên mới được chỉnh phân quyền.');
            return;
        }
        if (!isModuleEditable(r.module, editableModules)) {
            return;
        }
        const role = roles.find(x => x.roleId === roleId);
        const permCode = r.permissionCode;
        const roleCode = role?.roleCode || '';

        // 1. Phân quyền chi tiết cho Ban hành (Lãnh đạo, TP, Văn thư)
        if (permCode === 'DOC_PUBLISH') {
            const allowedRoles = ['ROLE_ADMIN', 'ROLE_DIRECTOR', 'ROLE_MANAGER', 'ROLE_SECRETARY'];
            if (!allowedRoles.includes(roleCode)) {
                message.error(`Quyền "Ban hành" chỉ dành cho Lãnh đạo, Trưởng phòng và Văn thư. Không thể gán cho vai trò này.`);
                return;
            }
        }

        // 2. Phân quyền chi tiết cho Xét duyệt (Pháp chế / Lãnh đạo — không bắt buộc Văn thư)
        if (permCode === 'DOC_APPROVE') {
            const allowedRoles = ['ROLE_ADMIN', 'ROLE_DIRECTOR', 'ROLE_MANAGER', 'ROLE_EMPLOYEE', 'ROLE_SECRETARY'];
            if (!allowedRoles.includes(roleCode)) {
                message.error(`Quyền "Xét duyệt" chỉ dành cho Lãnh đạo, Trưởng phòng, Nhân viên (Pháp chế) hoặc Văn thư. Không thể gán cho vai trò này.`);
                return;
            }
        }

        // 3. Phân quyền chi tiết cho Ký văn bản (Lãnh đạo, TP)
        if (permCode === 'DOC_SIGN') {
            const allowedRoles = ['ROLE_ADMIN', 'ROLE_DIRECTOR', 'ROLE_MANAGER'];
            if (!allowedRoles.includes(roleCode)) {
                message.error(`Quyền "Ký duyệt" chỉ dành cho Lãnh đạo và Trưởng phòng. Không thể gán cho vai trò này.`);
                return;
            }
        }

        setAssignments(prev => {
            const next = { ...prev };
            const set = new Set(prev[roleId] ?? []);
            if (set.has(permId)) set.delete(permId); else set.add(permId);
            next[roleId] = set;
            return next;
        });
        setDirty(true);
    };

    const handleSave = async () => {
        if (!canManagePermissions) {
            message.warning('Chỉ tài khoản Quản trị viên mới được chỉnh phân quyền.');
            return;
        }
        setSaving(true);
        try {
            await Promise.all(
                roles.map(r =>
                    permissionService.assign(r.roleId, [...(assignments[r.roleId] ?? [])])
                )
            );
            message.success('Đã lưu phân quyền! Người dùng cần đăng nhập lại để áp dụng.');
            setDirty(false);
            load();

            // Refresh current user's permissions so admin sees changes immediately
            try {
                const freshPerms = await authService.getMyPermissions();
                const { user, setUser } = useAuthStore.getState();
                if (user) {
                    setUser({ ...user, permissions: freshPerms });
                }
            } catch { /* ignore */ }
        } catch (err: any) {
            message.error(err?.response?.data?.message ?? 'Lưu thất bại');
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        load();
        message.info('Đã reset về cấu hình hiện tại');
    };

    const columns = [
        {
            title: 'Quyền hạn', dataIndex: 'permissionName', width: 260, fixed: 'left' as const,
            render: (v: string, r: PermRow) => r.isGroup
                ? <strong style={{ fontSize: 14, color: 'var(--gray-800)' }}>{v}</strong>
                : <span style={{ paddingLeft: 8, color: 'var(--gray-600)' }}>• {v}</span>,
        },
        ...roles.map(role => ({
            title: (
                <div style={{ textAlign: 'center' as const }}>
                    <div style={{ fontWeight: 600, fontSize: 12 }}>{role.roleName}</div>
                    {role.isSystem && <Tag color="volcano" style={{ fontSize: 10, marginTop: 2 }}>Hệ thống</Tag>}
                </div>
            ),
            dataIndex: `role_${role.roleId}`,
            width: 120,
            align: 'center' as const,
            render: (_: unknown, r: PermRow) => {
                if (r.isGroup) return null;
                const roleId = role.roleId;
                const permId = r.permissionId!;
                const checked = assignments[roleId]?.has(permId) ?? false;

                const rowEditable = isModuleEditable(r.module, editableModules);
                const isDisabled = !canManagePermissions || !rowEditable;
                const disabledTip = !canManagePermissions
                    ? 'Chỉ Quản trị viên được chỉnh phân quyền'
                    : 'Không được chỉnh quyền ở nhóm này tại màn Cài đặt';

                const checkbox = (
                    <Checkbox 
                        checked={checked} 
                        disabled={isDisabled}
                        onChange={() => toggle(permId, roleId, r)} 
                    />
                );

                return (
                    isDisabled ? (
                        <Tooltip title={disabledTip}>
                            <div style={{ textAlign: 'center' as const, opacity: 0.45, cursor: 'not-allowed' }}>
                                {checkbox}
                            </div>
                        </Tooltip>
                    ) : (
                        <div style={{ textAlign: 'center' as const }}>
                            {checkbox}
                        </div>
                    )
                );
            }
        })),
    ];

    const roleOptions = roles.map((r) => ({ value: r.roleId, label: r.roleName }));
    const mobileSelectedRole = roles.find((r) => r.roleId === mobileRoleId) ?? null;


    return (
        <div>
            <div>
                <Spin spinning={loading}>
                    {isCompact ? (
                        <div style={{ padding: '12px 12px 0' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
                                <div style={{ fontWeight: 800, color: 'var(--gray-800)' }}>Chọn vai trò để phân quyền</div>
                                <Select
                                    placeholder="Chọn vai trò"
                                    options={roleOptions}
                                    value={mobileRoleId ?? undefined}
                                    onChange={(v) => setMobileRoleId(Number(v))}
                                    style={{ width: '100%' }}
                                />
                                {mobileSelectedRole?.isSystem && (
                                    <Tag color="volcano" style={{ width: 'fit-content', margin: 0 }}>
                                        Vai trò hệ thống
                                    </Tag>
                                )}
                            </div>

                            <Collapse
                                defaultActiveKey={editableModules?.map((m) => `group_${m}`) ?? []}
                                items={treeData.map((g) => ({
                                    key: g.key,
                                    label: (
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                            <span style={{ fontWeight: 700 }}>{g.permissionName}</span>
                                            <span style={{ color: 'var(--gray-500)', fontSize: 12 }}>{(g.children?.length ?? 0)} quyền</span>
                                        </div>
                                    ),
                                    children: (
                                        <List
                                            size="small"
                                            dataSource={g.children ?? []}
                                            renderItem={(row) => {
                                                const roleId = mobileRoleId ?? roles[0]?.roleId ?? null;
                                                const permId = row.permissionId!;
                                                const checked = roleId ? (assignments[roleId]?.has(permId) ?? false) : false;

                                                const rowEditable = isModuleEditable(row.module, editableModules);
                                                const isDisabled = !canManagePermissions || !rowEditable;
                                                const disabledTip = !canManagePermissions
                                                    ? 'Chỉ Quản trị viên được chỉnh phân quyền'
                                                    : 'Không được chỉnh quyền ở nhóm này tại màn Cài đặt';

                                                const checkbox = (
                                                    <Checkbox
                                                        key="chk"
                                                        checked={checked}
                                                        disabled={isDisabled}
                                                        onChange={() => {
                                                            if (!roleId || isDisabled) return;
                                                            toggle(permId, roleId, row);
                                                        }}
                                                    />
                                                );

                                                return (
                                                    <List.Item
                                                        style={{ padding: '8px 0', opacity: isDisabled ? 0.45 : 1, cursor: isDisabled ? 'not-allowed' : 'default' }}
                                                        actions={[
                                                            isDisabled ? (
                                                                <Tooltip key="tip" title={disabledTip}>
                                                                    {checkbox}
                                                                </Tooltip>
                                                            ) : checkbox
                                                        ]}
                                                    >
                                                        <div style={{ color: 'var(--gray-700)' }}>{row.permissionName}</div>
                                                    </List.Item>
                                                );
                                            }}
                                        />
                                    ),
                                }))}
                            />
                        </div>
                    ) : (
                        <div style={{ overflow: 'auto' }}>
                            <Table
                                columns={columns}
                                dataSource={treeData}
                                rowKey="key"
                                key={`matrix_table_${treeData.length}`}
                                pagination={false}
                                size="middle"
                                expandable={{
                                    defaultExpandAllRows: false,
                                    defaultExpandedRowKeys: editableModules?.map((m) => `group_${m}`),
                                }}
                                scroll={{ x: Math.max(1500, 260 + roles.length * 150) }}
                                rowClassName={(r) => {
                                    if (r.isGroup) {
                                        const locked = editableModules && !isModuleEditable(r.module, editableModules);
                                        return locked ? 'perm-group-row perm-group-row--locked' : 'perm-group-row';
                                    }
                                    if (editableModules && !isModuleEditable(r.module, editableModules)) {
                                        return 'perm-row--locked';
                                    }
                                    return '';
                                }}
                                className="perm-matrix-table"
                            />
                        </div>
                    )}
                </Spin>

                <div style={{
                    padding: '16px 0 0',
                    borderTop: '1px solid var(--border-light)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    background: '#fff',
                }}>
                    <Space size="middle" direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                        <Button icon={<ReloadOutlined />} onClick={handleReset} loading={loading} block={isCompact}>Reset</Button>
                        <Tooltip title={!canManagePermissions ? 'Chỉ Quản trị viên được lưu thay đổi' : (!dirty ? 'Không có thay đổi' : '')}>
                            <Button className="btn-premium-add" type="primary" icon={<SaveOutlined />} disabled={!canManagePermissions || !dirty}
                                loading={saving} onClick={handleSave} block={isCompact}>
                                Lưu thay đổi
                            </Button>
                        </Tooltip>
                    </Space>
                </div>
            </div>

            <style>{`
                .perm-matrix-table .ant-checkbox-inner {
                    border: 2px solid #a3a3a3 !important;
                }
                .perm-matrix-table .ant-checkbox-checked .ant-checkbox-inner {
                    border-color: var(--primary) !important;
                    background-color: var(--primary) !important;
                }
                .perm-matrix-table .ant-checkbox-checked::after {
                    border: 1px solid var(--primary) !important;
                }
                .perm-group-row {
                    background-color: var(--gray-50);
                }
                .perm-group-row--locked,
                .perm-row--locked {
                    opacity: 0.55;
                }
                .perm-row--locked .ant-checkbox-inner {
                    background-color: var(--gray-100) !important;
                }
            `}</style>
        </div>
    );
};

export default PermissionMatrixPage;
