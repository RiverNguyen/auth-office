import React, { useEffect, useMemo, useState } from 'react';
import { Table, Button, Input, Modal, Form, Select, Tag, Space, message, Tabs, Descriptions, Spin, Row, Col, Tooltip, Avatar, Popover, Card, Pagination } from 'antd';
import { PlusOutlined, SearchOutlined, EditOutlined, DeleteOutlined, ApartmentOutlined, UnorderedListOutlined, TeamOutlined, EyeOutlined, NodeIndexOutlined, AuditOutlined } from '@ant-design/icons';
import departmentService from '../../../services/departmentService';
import type { Department, DepartmentPayload } from '../../../services/departmentService';
import departmentGroupService from '../../../services/departmentGroupService';
import type { DepartmentGroup } from '../../../services/departmentGroupService';
import userService from '../../../services/userService';
import DepartmentOrgPage from './DepartmentOrgPage';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { TABLE_SCROLL_Y } from '@/constants/ui';
import domainService, { Domain } from '../../../services/domainService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../../utils/notificationUtils';

const DepartmentListPage: React.FC = () => {
    const navigate = useNavigate();
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [searchParams, setSearchParams] = useSearchParams();
    
    // URL state
    const tab = searchParams.get('tab') || 'list';
    const search = searchParams.get('q') || '';
    const page = Number(searchParams.get('p')) || 1;
    const pageSize = Number(searchParams.get('ps')) || (tab === 'domains' ? 10 : 20);

    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<Department | null>(null);
    const [form] = Form.useForm();
    const [groupForm] = Form.useForm();
    const [viewing, setViewing] = useState<Department | null>(null);
    const [depts, setDepts] = useState<Department[]>([]);
    const [loading, setLoading] = useState(true);
    const [userOptions, setUserOptions] = useState<{ value: number; label: string }[]>([]);
    const [allUsers, setAllUsers] = useState<any[]>([]);
    const [groupUsersModal, setGroupUsersModal] = useState<{ open: boolean; groupName: string; users: any[] }>({ open: false, groupName: '', users: [] });
    const [groups, setGroups] = useState<DepartmentGroup[]>([]);
    const [groupOpen, setGroupOpen] = useState(false);
    const [editingGroup, setEditingGroup] = useState<DepartmentGroup | null>(null);
    const [domains, setDomains] = useState<Domain[]>([]);
    const [domainTotal, setDomainTotal] = useState(0);
    const [domainLoading, setDomainLoading] = useState(false);
    const [domainOpen, setDomainOpen] = useState(false);
    const [editingDomain, setEditingDomain] = useState<Domain | null>(null);
    const [domainForm] = Form.useForm();
    const [searchInput, setSearchInput] = useState(search);
    const [isSearchComposing, setIsSearchComposing] = useState(false);

    const updateParams = (updates: Record<string, string | number | undefined>) => {
        const newParams = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === undefined || (key === 'q' && value === '') || (key === 'tab' && value === 'list') || (key === 'p' && value === 1)) {
                newParams.delete(key);
            } else {
                newParams.set(key, String(value));
            }
        });
        setSearchParams(newParams, { replace: true });
    };

    const fetchDomains = async () => {
        try {
            const res = await domainService.getDomains();
            const data = Array.isArray(res) ? res : (res?.data || []);
            setDomains(data);
        } catch {
            // silent
        }
    };

    const fetchDomainsPaginated = async (p = page, ps = pageSize, q = search) => {
        if (tab !== 'domains') return;
        try {
            setDomainLoading(true);
            const res = await domainService.getDomains({
                page: p,
                limit: ps,
                search: q.trim() || undefined,
            });
            const data = res?.data || [];
            if (p === 1 && !q) setDomains(Array.isArray(data) ? data : []); // Update general list
            setDomainTotal(res?.metadata?.total || 0);
        } catch (err) {
            showErrorNotification('Không thể tải danh sách lĩnh vực');
        } finally {
            setDomainLoading(false);
        }
    };

    const fetchUsers = async () => {
        try {
            const res = await userService.getUsers({ page: 1, limit: 500 });
            setUserOptions(res.data.map((u) => ({ value: u.id, label: u.fullName })));
            setAllUsers(res.data);
        } catch {
            // keep silent
        }
    };

    useEffect(() => {
        fetchUsers();
        fetchDomains();
    }, []);

    const deptTypeWatch = Form.useWatch('type', form);

    const userRoleCode = (u: any) => String(u?.Role?.code ?? '').toUpperCase();
    const userPosCode = (u: any) => String(u?.Position?.code ?? '').toUpperCase();
    const displayGroupName = (name: string) => String(name || '').replace(/\s*\(\s*\d+\s*\)\s*$/g, '').trim();

    const managerOptionsByDeptType = useMemo(() => {
        const t = String(deptTypeWatch || 'department');
        const isEditMode = !!editing;

        const filteredUsers = (allUsers || []).filter((u: any) => {
            const rc = userRoleCode(u);
            const pc = userPosCode(u);
            const isActive = u.status === 'active';

            if (isEditMode && editing?.managerId === u.id) return true;

            let eligibleByType = false;
            if (t === 'board') {
                eligibleByType = rc === 'ROLE_DIRECTOR' && ['POS_TGD', 'POS_PTGD'].includes(pc);
            } else {
                eligibleByType = rc === 'ROLE_DIRECTOR' || rc === 'ROLE_MANAGER';
            }

            return isActive && eligibleByType;
        });

        const groups: Record<string, any[]> = {};
        filteredUsers.forEach((u: any) => {
            const posName = u?.Position?.name || 'Chưa xác định vị trí';
            const groupKey = posName;
            if (!groups[groupKey]) groups[groupKey] = [];

            const managedNames = (u?.DepartmentManaged ?? []).map((d: any) => d?.name).filter(Boolean);
            const managedLabel = managedNames.length > 0 ? ` [${managedNames.join(', ')}]` : '';

            groups[groupKey].push({
                value: u.id,
                label: `${u.fullName}${managedLabel} - ${posName}`,
            });
        });

        return Object.keys(groups).sort().map(key => ({
            label: key,
            options: groups[key]
        }));
    }, [allUsers, deptTypeWatch, editing]);

    const groupMemberOptions = useMemo(() => {
        const arr = (allUsers || []).filter((u: any) => {
            const rc = userRoleCode(u);
            const level = Number(u?.Position?.level ?? 0);
            return rc === 'ROLE_EMPLOYEE' && (level === 1 || level === 2);
        });
        return arr.map((u: any) => ({ value: u.id, label: u.fullName }));
    }, [allUsers]);

    const parentOptionsByDeptType = useMemo(() => {
        const t = String(deptTypeWatch || 'department');
        if (t === 'block') {
            return depts
                .filter(d => d.type === 'board' && (!editing || d.id !== editing.id))
                .map(d => ({ value: d.id, label: d.name }));
        }
        if (t === 'department') {
            return depts
                .filter(d => d.type === 'block' && (!editing || d.id !== editing.id))
                .map(d => ({ value: d.id, label: d.name }));
        }
        return depts
            .filter(d => d.type === 'board' && (!editing || d.id !== editing.id))
            .map(d => ({ value: d.id, label: d.name }));
    }, [depts, deptTypeWatch, editing]);

    const [paging, setPaging] = useState<Record<string, { page: number; pageSize: number }>>({
        board: { page: 1, pageSize: 20 },
        block: { page: 1, pageSize: 20 },
        list: { page: 1, pageSize: 20 },
        groups: { page: 1, pageSize: 20 },
        domains: { page: 1, pageSize: 10 },
    });

    // No longer resetting p directly here as URL updates handle it.

    const fetchDepts = async () => {
        try {
            setLoading(true);
            const data = await departmentService.getDepartments();
            setDepts(data);
        } catch {
            showErrorNotification('Không thể tải danh sách phòng ban');
        } finally {
            setLoading(false);
        }
    };

    const fetchGroups = async () => {
        try {
            const data = await departmentGroupService.getGroups();
            setGroups(data);
        } catch {
            showErrorNotification('Không thể tải danh sách nhóm');
        }
    };

    useEffect(() => { fetchDepts(); }, []);
    useEffect(() => { fetchGroups(); }, []);

    const filtered = depts.filter((d) => !search || d.name.toLowerCase().includes(search.toLowerCase()) || d.code.includes(search.toUpperCase()));

    const userById = useMemo(() => {
        const m = new Map<number, any>();
        (allUsers || []).forEach((u: any) => {
            if (u?.id) m.set(Number(u.id), u);
        });
        return m;
    }, [allUsers]);

    const groupMemberIdsByDeptId = useMemo(() => {
        const m = new Map<number, Set<number>>();
        (groups || []).forEach((g: any) => {
            const deptId = Number(g?.departmentId);
            if (!deptId) return;
            if (!m.has(deptId)) m.set(deptId, new Set<number>());
            const set = m.get(deptId)!;
            (g?.Members ?? []).forEach((mem: any) => {
                const uid = Number(mem?.userId ?? mem?.User?.id);
                if (uid) set.add(uid);
            });
        });
        return m;
    }, [groups]);

    const directUserIdsByDeptId = useMemo(() => {
        const m = new Map<number, Set<number>>();
        (allUsers || []).forEach((u: any) => {
            const deptId = Number(u?.Department?.id);
            if (!deptId) return;
            const deptType = String(u?.Department?.type ?? '');
            if (deptType === 'board' || deptType === 'block') return;
            if (!m.has(deptId)) m.set(deptId, new Set<number>());
            m.get(deptId)!.add(Number(u.id));
        });
        return m;
    }, [allUsers]);

    const deptEmployeeUserIds = useMemo(() => {
        const memo = new Map<number, Set<number>>();
        return (deptId: number) => {
            if (memo.has(deptId)) return memo.get(deptId)!;
            const set = new Set<number>();
            (directUserIdsByDeptId.get(deptId) ?? new Set()).forEach((id) => set.add(id));
            (groupMemberIdsByDeptId.get(deptId) ?? new Set()).forEach((id) => set.add(id));
            for (const id of Array.from(set)) {
                const u = userById.get(id);
                if (!u) continue;
                if (u?.status && u.status !== 'active') set.delete(id);
            }
            memo.set(deptId, set);
            return set;
        };
    }, [directUserIdsByDeptId, groupMemberIdsByDeptId, userById]);

    const deptEmployeeCount = (deptId: number) => deptEmployeeUserIds(deptId).size;

    const deptChildrenByParentId = useMemo(() => {
        const m = new Map<number, Department[]>();
        (depts || []).forEach((d) => {
            const pid = Number((d as any).parentId ?? 0);
            if (!pid) return;
            if (!m.has(pid)) m.set(pid, []);
            m.get(pid)!.push(d);
        });
        return m;
    }, [depts]);

    const blockEmployeeCount = useMemo(() => {
        const memo = new Map<number, Set<number>>();
        const collectDesc = (id: number): Set<number> => {
            if (memo.has(id)) return memo.get(id)!;
            const kids = deptChildrenByParentId.get(id) ?? [];
            const set = new Set<number>();
            for (const k of kids) {
                const kidType = String((k as any).type ?? 'department');
                const kidId = Number((k as any).id);
                if (kidType !== 'board' && kidType !== 'block') {
                    deptEmployeeUserIds(kidId).forEach((uid) => set.add(uid));
                }
                collectDesc(kidId).forEach((uid) => set.add(uid));
            }
            memo.set(id, set);
            return set;
        };
        return (blockId: number) => collectDesc(blockId).size;
    }, [deptChildrenByParentId, deptEmployeeUserIds]);

    const allEmployeeCountMap = useMemo(() => {
        const out: Record<number, number> = {};
        (depts || []).forEach((d) => {
            if (d.type === 'block') {
                out[d.id] = blockEmployeeCount(d.id);
            } else {
                out[d.id] = deptEmployeeCount(d.id);
            }
        });
        return out;
    }, [depts, blockEmployeeCount, deptEmployeeCount]);

    const totalEmployeesInOrg = useMemo(() => {
        return (allUsers || []).filter((u: any) => {
            const isActive = String(u?.status ?? '').toLowerCase() === 'active';
            const hasDepartment = !!u?.Department?.id;
            return isActive && hasDepartment;
        }).length;
    }, [allUsers]);

    const openEdit = (record: Department) => {
        setEditing(record);
        form.setFieldsValue({
            code: record.code,
            name: record.name,
            parentId: record.parentId ?? undefined,
            managerId: record.managerId ?? undefined,
            description: record.description ?? '',
            type: record.type ?? 'department',
            quota: record.quota ?? 0,
            sortOrder: record.sortOrder ?? 0,
            isActive: record.isActive,
            domainIds: (record.Domains || []).map(d => d.Domain.id),
        });
        setOpen(true);
    };

    const openCreate = () => {
        setEditing(null);
        form.resetFields();
        setOpen(true);
    };

    const onSave = () => {
        form.validateFields().then((values) => {
            const dto: DepartmentPayload = {
                name: values.name,
                code: values.code,
                parentId: values.parentId ?? null,
                managerId: values.managerId ?? null,
                description: values.description || undefined,
                type: values.type ?? 'department',
                quota: Number(values.quota) || 0,
                sortOrder: Number(values.sortOrder) || 0,
                status: values.isActive ? 'active' : 'inactive',
                domainIds: values.domainIds || [],
            };
            const request = editing
                ? departmentService.updateDepartment(editing.id, dto)
                : departmentService.createDepartment(dto);
            request
                .then(() => {
                    message.success(editing ? 'Cập nhật phòng ban thành công!' : 'Tạo phòng ban thành công!');
                    setOpen(false);
                    return Promise.all([fetchDepts(), fetchUsers()]);
                })
                .catch((err: any) => {
                    const msg = err?.response?.data?.message;
                    const text = Array.isArray(msg) ? msg.join(', ') : (msg || 'Thao tác thất bại. Vui lòng thử lại!');
                    showErrorNotification(text);
                });
        });
    };

    const handleOpenDomain = (record?: Domain) => {
        setEditingDomain(record || null);
        domainForm.setFieldsValue(record || { name: '', code: '', description: '', status: 'active' });
        setDomainOpen(true);
    };

    const handleSubmitDomain = async () => {
        try {
            const values = await domainForm.validateFields();
            if (editingDomain) {
                await domainService.updateDomain(editingDomain.id, values);
                message.success('Cập nhật lĩnh vực thành công');
            } else {
                await domainService.createDomain(values);
                message.success('Thêm lĩnh vực thành công');
            }
            setDomainOpen(false);
            fetchDomainsPaginated();
            fetchDomains();
        } catch (err: any) {
            const msg = err?.response?.data?.message;
            const text = Array.isArray(msg) ? msg[0] : (msg || 'Thao tác thất bại');
            showErrorNotification(text);
        }
    };

    const handleDeleteDomain = (record: Domain) => {
        if (record.status === 'active') {
            showErrorNotification('Không thể xóa lĩnh vực đang hoạt động. Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.');
            return;
        }

        Modal.confirm({
            title: 'Xác nhận xóa',
            content: `Bạn có chắc chắn muốn xóa lĩnh vực "${record.name}"? Các luồng trình ký liên quan có thể bị ảnh hưởng.`,
            okText: 'Xóa', okType: 'danger', cancelText: 'Hủy',
            onOk: async () => {
                try {
                    await domainService.deleteDomain(record.id);
                    message.success('Đã xóa lĩnh vực');
                    fetchDomainsPaginated();
                    fetchDomains();
                } catch (err: any) {
                    const msg = err?.response?.data?.message;
                    showErrorNotification(Array.isArray(msg) ? msg[0] : (msg || 'Không thể xóa'));
                }
            },
        });
    };

    useEffect(() => {
        if (tab === 'domains') {
            fetchDomainsPaginated(page, pageSize);
        }
    }, [tab, search, page, pageSize]);

    useEffect(() => {
        if (!isSearchComposing) {
            setSearchInput(search);
        }
    }, [search, isSearchComposing]);

    const commitSearch = (value: string) => {
        updateParams({ q: value, p: 1 });
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchInput(value);
        if (!isSearchComposing) {
            commitSearch(value);
        }
    };

    const handleSearchCompositionStart = () => {
        setIsSearchComposing(true);
    };

    const handleSearchCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
        const value = e.currentTarget.value;
        setIsSearchComposing(false);
        setSearchInput(value);
        commitSearch(value);
    };

    const domainColumns = [
        { title: 'Mã', dataIndex: 'code', width: 100, render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{t}</code> },
        { title: 'Tên Lĩnh vực', dataIndex: 'name', width: 200, render: (t: string) => <span style={{ fontWeight: 600 }}>{t}</span> },
        {
            title: 'Khối',
            width: 250,
            render: (_: unknown, r: Domain) => {
                const blocks = depts.filter(d => d.type === 'block' && (d.Domains || []).some(dd => dd.Domain.id === r.id));
                if (blocks.length === 0) return <span style={{ color: '#94a3b8' }}>—</span>;
                return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {blocks.map(b => (
                            <Tag key={b.id} color="cyan" style={{ fontSize: 11, borderRadius: 4, margin: 0 }}>{b.name}</Tag>
                        ))}
                    </div>
                );
            }
        },
        {
            title: 'Trạng thái', dataIndex: 'status', width: 120, render: (v: string) => (
                <Tag color={v === 'active' ? 'success' : 'default'} style={{ borderRadius: 12, padding: '0 12px' }}>
                    {v === 'active' ? 'Hoạt động' : 'Ngừng'}
                </Tag>
            )
        },
        {
            title: 'Thao tác', width: 100, align: 'right' as const, render: (_: unknown, r: Domain) => (
                <Space>
                    <Tooltip title="Chỉnh sửa"><Button type="text" icon={<EditOutlined />} onClick={() => handleOpenDomain(r)} /></Tooltip>
                    <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} onClick={() => handleDeleteDomain(r)} /></Tooltip>
                </Space>
            ),
        },
    ];

    const renderMobileDomainCards = () => {
        if (domains.length === 0 && !domainLoading) return <div style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>Không có lĩnh vực</div>;
        return (
            <div style={{ padding: '0 12px 16px' }}>
                {domains.map(d => {
                    const blocks = depts.filter(dept => dept.type === 'block' && (dept.Domains || []).some(dd => dd.Domain.id === d.id));
                    return (
                        <Card key={d.id} size="small" style={{ marginBottom: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 700, fontSize: 14 }}>{d.name}</div>
                                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}> Mã: <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{d.code}</code></div>
                                    {blocks.length > 0 && (
                                        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                            {blocks.map(b => (
                                                <Tag key={b.id} color="cyan" style={{ fontSize: 10, borderRadius: 4, margin: 0 }}>{b.name}</Tag>
                                            ))}
                                        </div>
                                    )}
                                    <div style={{ marginTop: 8 }}>
                                        <Tag color={d.status === 'active' ? 'success' : 'default'} style={{ borderRadius: 12 }}>{d.status === 'active' ? 'Hoạt động' : 'Ngừng'}</Tag>
                                    </div>
                                </div>
                                <Space direction="vertical" size={4}>
                                    <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleOpenDomain(d)}>Sửa</Button>
                                    <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDeleteDomain(d)}>Xóa</Button>
                                </Space>
                            </div>
                        </Card>
                    );
                })}
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
                    <Pagination
                        size="small"
                        current={page}
                        pageSize={pageSize}
                        total={domainTotal}
                        onChange={(p, ps) => updateParams({ p: p, ps: ps })}
                    />
                </div>
            </div>
        );
    };

    const renderActions = (r: Department) => (
        <Space size="small">
            <Button type="text" icon={<EyeOutlined />} size="small" onClick={() => navigate(`/admin/departments/${r.id}/diagram`)} />
            <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEdit(r)} />
            <Button type="text" icon={<DeleteOutlined />} size="small" danger
                onClick={() => Modal.confirm({
                    title: 'Xóa phòng ban?',
                    content: `Bạn có chắc muốn xóa "${r.name}" không?`,
                    okText: 'Xóa', okType: 'danger', cancelText: 'Hủy',
                    onOk: () => departmentService.deleteDepartment(r.id)
                        .then(() => { message.success('Xóa thành công'); fetchDepts(); })
                        .catch((err) => {
                            const msg = err?.response?.data?.message;
                            const text = Array.isArray(msg) ? msg[0] : (msg || 'Xóa thất bại');
                            showErrorNotification(text);
                        }),
                })} />
        </Space>
    );

    const openCreateGroup = () => {
        setEditingGroup(null);
        groupForm.resetFields();
        groupForm.setFieldsValue({ status: 'active', tone: 'mustard', sortOrder: 0, memberUserIds: [] });
        setGroupOpen(true);
    };

    const openEditGroup = (g: DepartmentGroup) => {
        setEditingGroup(g);
        groupForm.setFieldsValue({
            departmentId: g.departmentId,
            code: g.code,
            name: g.name,
            tone: g.tone,
            sortOrder: g.sortOrder ?? 0,
            status: g.status ?? 'active',
            memberUserIds: (g.Members ?? []).map(m => m.userId),
        });
        setGroupOpen(true);
    };

    const onSaveGroup = () => {
        groupForm.validateFields().then((values) => {
            const dto = {
                departmentId: Number(values.departmentId),
                code: String(values.code || '').trim(),
                name: String(values.name || '').trim(),
                tone: values.tone || 'mustard',
                sortOrder: Number(values.sortOrder) || 0,
                status: values.status || 'active',
                memberUserIds: (values.memberUserIds ?? []).map((x: any) => Number(x)).filter((x: number) => !!x),
            };
            const req = editingGroup
                ? departmentGroupService.updateGroup(editingGroup.id, dto)
                : departmentGroupService.createGroup(dto);
            req.then(() => {
                message.success(editingGroup ? 'Cập nhật nhóm thành công!' : 'Tạo nhóm thành công!');
                setGroupOpen(false);
                fetchGroups();
            }).catch(() => showErrorNotification('Thao tác thất bại. Vui lòng thử lại!'));
        });
    };

    const boardColumns = [
        { title: 'Mã', dataIndex: 'code', width: 90, render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{t}</code> },
        { title: 'Ban / Vị trí', dataIndex: 'name', width: 220, render: (t: string, r: Department) => (<span className="text-clamp-2 font-semibold text-gray-800" style={{ cursor: 'pointer' }} onClick={() => setViewing(r)} title={t}>{t}</span>) },
        { title: 'Cấp trên', width: 150, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-500">{r.Parent?.name ?? '—'}</span> },
        { title: 'Người đại diện', width: 180, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-800 font-bold">{r.name.toUpperCase() === 'HỘI ĐỒNG QUẢN TRỊ' ? '—' : (r.Head?.fullName ?? '—')}</span> },
        { title: 'Nhân viên', width: 90, render: (_: unknown, r: Department) => <Tag icon={<TeamOutlined />} color="blue">{deptEmployeeCount(r.id)}</Tag> },
        { title: 'Định mức', width: 90, render: (_: unknown, r: Department) => <Tag color="blue">{r.quota ?? 0}</Tag> },
        { title: 'Trạng thái', dataIndex: 'isActive', width: 120, render: (v: boolean) => <span className={`status-badge ${v ? 'active' : 'inactive'}`}>{v ? 'Hoạt động' : 'Ngừng'}</span> },
        { title: '', width: 80, render: (_: unknown, r: Department) => renderActions(r) },
    ];

    const blockColumns = [
        { title: 'Mã', dataIndex: 'code', width: 90, render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{t}</code> },
        { title: 'Tên Khối', dataIndex: 'name', width: 220, render: (t: string, r: Department) => (<span className="text-clamp-2 font-semibold text-gray-800" style={{ cursor: 'pointer' }} onClick={() => setViewing(r)} title={t}>{t}</span>) },
        { title: 'Cấp trên', width: 150, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-500">{r.Parent?.name ?? '—'}</span> },
        {
            title: 'Lĩnh vực',
            width: 140,
            render: (_: unknown, r: Department) => {
                const domainsArr = r.Domains || [];
                const count = domainsArr.length;
                if (count === 0) return <span style={{ color: '#94a3b8' }}>—</span>;
                const content = (
                    <div style={{ padding: '8px 4px', maxWidth: 280 }}>
                        <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                            Danh sách lĩnh vực ({count})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {domainsArr.map((d, i) => (
                                <Tag key={i} color="orange" style={{ margin: 0, borderRadius: 4, fontWeight: 500 }}>
                                    {d.Domain?.name}
                                </Tag>
                            ))}
                        </div>
                    </div>
                );
                return (
                    <Popover content={content} trigger="click" placement="bottomLeft">
                        <Tag color="orange" style={{ cursor: 'pointer', borderRadius: 6, padding: '2px 10px', fontWeight: 700, display: 'flex', alignItems: 'center', width: 'fit-content', gap: 6 }}>
                            <NodeIndexOutlined style={{ fontSize: 12 }} />
                            {count} LV
                        </Tag>
                    </Popover>
                );
            }
        },
        { title: 'Trưởng Khối / Đại diện', width: 180, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-800 font-bold">{r.Head?.fullName ?? '—'}</span> },
        { title: 'Nhân viên', width: 90, render: (_: unknown, r: Department) => <Tag icon={<TeamOutlined />} color="blue">{blockEmployeeCount(r.id)}</Tag> },
        { title: 'Trạng thái', dataIndex: 'isActive', width: 120, render: (v: boolean) => <span className={`status-badge ${v ? 'active' : 'inactive'}`}>{v ? 'Hoạt động' : 'Ngừng'}</span> },
        { title: '', width: 80, render: (_: unknown, r: Department) => renderActions(r) },
    ];

    const deptColumns = [
        { title: 'Mã PB', dataIndex: 'code', width: 90, render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{t}</code> },
        { title: 'Tên phòng ban', dataIndex: 'name', width: 200, render: (t: string, r: Department) => (<span className="text-clamp-2 font-semibold text-gray-800" style={{ cursor: 'pointer' }} onClick={() => setViewing(r)} title={t}>{t}</span>) },
        {
            title: 'Lĩnh vực',
            width: 140,
            render: (_: unknown, r: Department) => {
                const domainsArr = r.Domains || [];
                const count = domainsArr.length;
                if (count === 0) return <span style={{ color: '#94a3b8' }}>—</span>;
                const content = (
                    <div style={{ padding: '8px 4px', maxWidth: 280 }}>
                        <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                            Danh sách lĩnh vực ({count})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {domainsArr.map((d, i) => (
                                <Tag key={i} color="orange" style={{ margin: 0, borderRadius: 4, fontWeight: 500 }}>
                                    {d.Domain?.name}
                                </Tag>
                            ))}
                        </div>
                    </div>
                );
                return (
                    <Popover content={content} trigger="click" placement="bottomLeft">
                        <Tag color="orange" style={{ cursor: 'pointer', borderRadius: 6, padding: '2px 10px', fontWeight: 700, display: 'flex', alignItems: 'center', width: 'fit-content', gap: 6 }}>
                            <NodeIndexOutlined style={{ fontSize: 12 }} />
                            {count} LV
                        </Tag>
                    </Popover>
                );
            }
        },
        { title: 'Khối', width: 150, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-500">{r.Parent?.name ?? '—'}</span> },
        { title: 'Trưởng phòng', width: 160, render: (_: unknown, r: Department) => <span className="text-clamp-1 text-sm text-gray-600 font-medium">{r.Head?.fullName ?? '—'}</span> },
        { title: 'Nhân viên', width: 90, render: (_: unknown, r: Department) => <Tag icon={<TeamOutlined />} color="blue">{deptEmployeeCount(r.id)}</Tag> },
        { title: 'Trạng thái', dataIndex: 'isActive', width: 120, render: (v: boolean) => <span className={`status-badge ${v ? 'active' : 'inactive'}`}>{v ? 'Hoạt động' : 'Ngừng'}</span> },
        { title: '', width: 80, render: (_: unknown, r: Department) => renderActions(r) },
    ];

    const renderDomainLvTagMobile = (r: Department) => {
        const domainsArr = r.Domains || [];
        const count = domainsArr.length;
        if (count === 0) return <span style={{ color: '#94a3b8', fontSize: 12 }}>Lĩnh vực: —</span>;
        const content = (
            <div style={{ padding: '8px 4px', maxWidth: 280 }}>
                <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                    Danh sách lĩnh vực ({count})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {domainsArr.map((d, i) => (
                        <Tag key={i} color="orange" style={{ margin: 0, borderRadius: 4, fontWeight: 500 }}>
                            {d.Domain?.name}
                        </Tag>
                    ))}
                </div>
            </div>
        );
        return (
            <Popover content={content} trigger="click" placement="bottomLeft">
                <Tag color="orange" style={{ cursor: 'pointer', borderRadius: 6, padding: '2px 8px', fontWeight: 700, margin: 0 }}>
                    <NodeIndexOutlined style={{ fontSize: 11, marginRight: 4 }} />
                    {count} LV
                </Tag>
            </Popover>
        );
    };

    const getTabData = (key: string): Department[] => {
        if (key === 'board') return filtered.filter(d => d.type === 'board');
        if (key === 'block') return filtered.filter(d => d.type === 'block');
        return filtered.filter(d => d.type !== 'board' && d.type !== 'block' && d.type !== 'group' && (d as any).parentId !== null);
    };

    const renderMobileDeptCards = (key: 'board' | 'block' | 'list') => {
        const data = getTabData(key);
        const { page, pageSize } = paging[key];
        const start = (page - 1) * pageSize;
        const slice = data.slice(start, start + pageSize);
        if (data.length === 0) return <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>Không có dữ liệu</div>;
        return (
            <div style={{ padding: '0 12px 16px' }}>
                {slice.map((r) => (
                    <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 900, color: 'var(--gray-800)' }} className="text-clamp-1">{r.name}</div>
                                <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>Mã: <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{r.code}</code></div>
                                {key !== 'board' && (
                                    <div style={{ color: 'var(--gray-500)', fontSize: 13, marginTop: 6 }}>Khối: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{(r as any).Parent?.name ?? '—'}</span></div>
                                )}
                                {(key === 'block' || key === 'list') && <div style={{ marginTop: 8 }}>{renderDomainLvTagMobile(r)}</div>}
                                <div style={{ color: 'var(--gray-500)', fontSize: 13, marginTop: 6 }}>Trưởng phòng: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.name.toUpperCase() === 'HỘI ĐỒNG QUẢN TRỊ' ? '—' : ((r as any).Head?.fullName ?? '—')}</span></div>
                                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    <Tag icon={<TeamOutlined />} color="blue" style={{ margin: 0 }}>{key === 'block' ? blockEmployeeCount(r.id) : deptEmployeeCount(r.id)} NV</Tag>
                                    <span className={`status-badge ${(r as any).isActive ? 'active' : 'inactive'}`}>{(r as any).isActive ? 'Hoạt động' : 'Ngừng'}</span>
                                </div>
                            </div>
                            <div style={{ flex: '0 0 auto' }}>{renderActions(r)}</div>
                        </div>
                    </Card>
                ))}
            </div>
        );
    };


    const groupRows = useMemo(() => {
        const q = (search || '').trim().toLowerCase();
        const deptById = new Map<number, any>(depts.map(d => [d.id, d]));
        const rows = (groups || []).map((g) => {
            const p = deptById.get(g.departmentId);
            const employees = (g.Members ?? []).map(m => m.User);
            return {
                id: g.id,
                deptName: p?.name ?? '—',
                groupName: displayGroupName(g.name),
                code: g.code,
                employeeCount: employees.length,
                isActive: (g.status ?? 'active') === 'active',
                raw: g,
                employees,
            };
        });
        return rows.filter(r =>
            !q ||
            (r.code ?? '').toLowerCase().includes(q) ||
            (r.deptName ?? '').toLowerCase().includes(q) ||
            (r.groupName ?? '').toLowerCase().includes(q),
        );
    }, [depts, groups, search]);

    const renderMobileGroupCards = () => {
        const page = paging.groups.page;
        const pageSize = paging.groups.pageSize;
        const start = (page - 1) * pageSize;
        const slice = groupRows.slice(start, start + pageSize);
        return (
            <div style={{ padding: '0 0 12px' }}>
                {slice.map((r: any) => {
                    const arr = (r.employees ?? []) as any[];
                    return (
                        <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 900, color: 'var(--gray-800)' }} className="text-clamp-1">{r.groupName}</div>
                                    <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>
                                        Mã: <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{r.code}</code>
                                    </div>
                                    <div style={{ color: 'var(--gray-600)', fontSize: 13, marginTop: 6 }} className="text-clamp-1">
                                        Phòng ban: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.deptName}</span>
                                    </div>
                                    <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                        <Tag icon={<TeamOutlined />} color="blue" style={{ margin: 0 }}>
                                            {arr.length} NV
                                        </Tag>
                                        <span className={`status-badge ${r.isActive ? 'active' : 'inactive'}`}>
                                            {r.isActive ? 'Hoạt động' : 'Ngừng'}
                                        </span>
                                    </div>
                                    <Button size="small" style={{ marginTop: 8 }} onClick={() => setGroupUsersModal({ open: true, groupName: r.groupName, users: arr })}>
                                        Xem thành viên
                                    </Button>
                                </div>
                                <Space size="small" direction="vertical">
                                    <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEditGroup(r.raw as DepartmentGroup)} />
                                    <Button
                                        type="text"
                                        icon={<DeleteOutlined />}
                                        size="small"
                                        danger
                                        onClick={() =>
                                            Modal.confirm({
                                                title: 'Xác nhận xóa nhóm',
                                                content: (
                                                    <div>
                                                        Bạn có chắc chắn muốn xóa nhóm <strong>{r.groupName}</strong>?
                                                        <br />
                                                        Thao tác này sẽ gỡ toàn bộ <strong>{r.employeeCount}</strong> nhân viên ra khỏi nhóm và không thể hoàn tác.
                                                    </div>
                                                ),
                                                okText: 'Xóa nhóm',
                                                okType: 'danger',
                                                cancelText: 'Hủy',
                                                onOk: () => {
                                                    return departmentGroupService.deleteGroup((r.raw as DepartmentGroup).id)
                                                        .then(() => {
                                                            message.success('Đã xóa nhóm thành công');
                                                            fetchGroups();
                                                        })
                                                        .catch((err) => {
                                                            const msg = err?.response?.data?.message;
                                                            showErrorNotification(Array.isArray(msg) ? msg[0] : (msg || 'Không thể xóa nhóm'));
                                                        });
                                                },
                                            })
                                        }
                                    />
                                </Space>
                            </div>
                        </Card>
                    );
                })}
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                    <Pagination
                        current={page}
                        pageSize={pageSize}
                        total={groupRows.length}
                        onChange={(p, ps) => setPaging(prev => ({ ...prev, groups: { page: p, pageSize: ps ?? prev.groups.pageSize } }))}
                        showSizeChanger
                        pageSizeOptions={['10', '20', '50', '100']}
                    />
                </div>
            </div>
        );
    };

    return (
        <div>
            <div className="content-card">
                <Tabs
                    activeKey={tab}
                    onChange={k => updateParams({ tab: k, p: 1 })}
                    className={isCompact ? 'tabs-scroll-x' : undefined}
                    style={{ padding: isCompact ? '0 12px' : '0 24px' }}
                    items={[
                        {
                            key: 'board', label: <span><TeamOutlined /> Ban Lãnh đạo</span>, children: (
                                <>
                                    <div style={{ padding: '16px 0', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                                        <Input placeholder="Tìm kiếm..." prefix={<SearchOutlined />} value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} style={{ width: 280, borderRadius: 8 }} allowClear />
                                        <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={openCreate}>Thêm Vị trí / Ban</Button>
                                    </div>
                                    <Spin spinning={loading}>
                                        {isCompact ? renderMobileDeptCards('board') : (
                                            <Table columns={boardColumns} dataSource={getTabData('board')} rowKey="id" scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                                                pagination={{ current: page, pageSize: pageSize, showSizeChanger: true, onChange: (p, ps) => updateParams({ p, ps }) }} size="middle" className="responsive-table" />
                                        )}
                                    </Spin>
                                </>
                            )
                        },
                        {
                            key: 'block', label: <span><ApartmentOutlined /> Các Khối</span>, children: (
                                <>
                                    <div style={{ padding: '16px 0', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                                        <Input placeholder="Tìm kiếm..." prefix={<SearchOutlined />} value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} style={{ width: 280, borderRadius: 8 }} allowClear />
                                        <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={openCreate}>Thêm Khối</Button>
                                    </div>
                                    <Spin spinning={loading}>
                                        {isCompact ? renderMobileDeptCards('block') : (
                                            <Table columns={blockColumns} dataSource={getTabData('block')} rowKey="id" scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                                                pagination={{ current: page, pageSize: pageSize, showSizeChanger: true, onChange: (p, ps) => updateParams({ p, ps }) }} size="middle" className="responsive-table" />
                                        )}
                                    </Spin>
                                </>
                            )
                        },
                        {
                            key: 'list', label: <span><UnorderedListOutlined /> Phòng ban</span>, children: (
                                <>
                                    <div style={{ padding: '16px 0', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                                        <Input placeholder="Tìm theo tên, mã PB..." prefix={<SearchOutlined />} value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} style={{ width: 280, borderRadius: 8 }} allowClear />
                                        <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={openCreate}>Thêm phòng ban</Button>
                                    </div>
                                    <Spin spinning={loading}>
                                        {isCompact ? renderMobileDeptCards('list') : (
                                            <Table columns={deptColumns} dataSource={getTabData('list')} rowKey="id" scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                                                pagination={{ current: page, pageSize: pageSize, showSizeChanger: true, onChange: (p, ps) => updateParams({ p, ps }) }} size="middle" className="responsive-table" />
                                        )}
                                    </Spin>
                                </>
                            )
                        },
                        {
                            key: 'groups', label: <span><TeamOutlined /> Các nhóm</span>, children: (
                                <div style={{ padding: '16px 0' }}>
                                    <div style={{ padding: '0 0 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: isCompact ? 'stretch' : 'center', flexDirection: isCompact ? 'column' : 'row', gap: isCompact ? 8 : 0, marginBottom: 16 }}>
                                        <Input placeholder="Tìm theo mã / phòng ban / nhóm..." prefix={<SearchOutlined />} value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} style={{ width: isCompact ? '100%' : 360, borderRadius: 8 }} allowClear />
                                        <Space style={{ width: isCompact ? '100%' : undefined }}>
                                            <Button
                                                className="btn-premium-add"
                                                type="primary"
                                                icon={<PlusOutlined />}
                                                onClick={openCreateGroup}
                                                block={isCompact}
                                            >
                                                Thêm nhóm
                                            </Button>
                                        </Space>
                                    </div>

                                    {isCompact ? renderMobileGroupCards() : (
                                        <Table
                                            rowKey="id"
                                            size="middle"
                                            className="responsive-table"
                                            scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                                            pagination={{
                                                current: page,
                                                pageSize: pageSize,
                                                showSizeChanger: true,
                                                pageSizeOptions: [10, 20, 50, 100],
                                                showQuickJumper: true,
                                                showTotal: (total, range) => `${range[0]}-${range[1]} / ${total}`,
                                                onChange: (p, ps) => updateParams({ p, ps }),
                                            }}
                                            columns={[
                                                { title: 'Mã', dataIndex: 'code', width: 120, render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{t}</code> },
                                                { title: 'Tên nhóm', dataIndex: 'groupName', width: 260, render: (t: string) => <span className="font-semibold text-gray-800">{displayGroupName(t)}</span> },
                                                { title: 'Phòng ban', dataIndex: 'deptName', width: 220, render: (t: string) => <span className="text-sm text-gray-700">{t}</span> },
                                                {
                                                    title: 'Nhân viên', dataIndex: 'employeeCount', width: 240, render: (_n: number, r: any) => {
                                                        const arr = (r.employees ?? []) as any[];
                                                        const top = arr.slice(0, 3);
                                                        return (
                                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                                                <div style={{ display: 'flex', alignItems: 'center' }}>
                                                                    {top.map((u, i) => (
                                                                        <Tooltip key={u.id} title={u.fullName}><Avatar size={24} style={{ marginLeft: i === 0 ? 0 : -8, border: '2px solid #fff', background: '#0b6b63', fontWeight: 800 }}>{(u.fullName ?? '?').trim().slice(0, 1).toUpperCase()}</Avatar></Tooltip>
                                                                    ))}
                                                                    {arr.length > 3 && <Avatar size={24} style={{ marginLeft: -8, border: '2px solid #fff', background: '#b38b17', fontWeight: 800 }}>+{arr.length - 3}</Avatar>}
                                                                    <Tag icon={<TeamOutlined />} color="blue" style={{ marginLeft: 10 }}>{arr.length}</Tag>
                                                                </div>
                                                                <Button size="small" onClick={() => setGroupUsersModal({ open: true, groupName: r.groupName, users: arr })}>Chi tiết</Button>
                                                            </div>
                                                        );
                                                    }
                                                },
                                                { title: 'Trạng thái', dataIndex: 'isActive', width: 120, render: (v: boolean) => <span className={`status-badge ${v ? 'active' : 'inactive'}`}>{v ? 'Hoạt động' : 'Ngừng'}</span> },
                                                {
                                                    title: '', width: 110, render: (_: any, r: any) => (
                                                        <Space size="small">
                                                            <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEditGroup(r.raw as DepartmentGroup)} />
                                                            <Button type="text" icon={<DeleteOutlined />} size="small" danger onClick={() => Modal.confirm({
                                                                title: 'Xác nhận xóa nhóm',
                                                                content: (
                                                                    <div>
                                                                        Bạn có chắc chắn muốn xóa nhóm <strong>{r.groupName}</strong>?
                                                                        <br />
                                                                        Thao tác này sẽ gỡ toàn bộ <strong>{r.employeeCount}</strong> nhân viên ra khỏi nhóm và không thể hoàn tác.
                                                                    </div>
                                                                ),
                                                                okText: 'Xóa nhóm',
                                                                okType: 'danger',
                                                                onOk: () => {
                                                                    return departmentGroupService.deleteGroup((r.raw as DepartmentGroup).id)
                                                                        .then(() => {
                                                                            message.success('Xóa nhóm thành công');
                                                                            fetchGroups();
                                                                        })
                                                                        .catch((err) => {
                                                                            const msg = err?.response?.data?.message;
                                                                            showErrorNotification(Array.isArray(msg) ? msg[0] : (msg || 'Không thể xóa nhóm'));
                                                                        });
                                                                }
                                                            })} />
                                                        </Space>
                                                    )
                                                },
                                            ]}
                                            dataSource={groupRows}
                                        />
                                    )}
                                </div>
                            )
                        },
                        {
                            key: 'domains', label: <span><AuditOutlined /> Lĩnh vực</span>, children: (
                                <>
                                    <div style={{ padding: '16px 0', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                                        <Input placeholder="Tìm tên hoặc mã..." prefix={<SearchOutlined />} value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} style={{ width: 280, borderRadius: 8 }} allowClear />
                                        <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={() => handleOpenDomain()}>Thêm Lĩnh vực</Button>
                                    </div>
                                    <Spin spinning={domainLoading}>
                                        {isCompact ? renderMobileDomainCards() : (
                                            <Table columns={domainColumns} dataSource={domains} rowKey="id" scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                                                pagination={{ current: page, pageSize: pageSize, total: domainTotal, showSizeChanger: true, onChange: (p, ps) => updateParams({ p, ps }) }} size="middle" className="responsive-table" />
                                        )}
                                    </Spin>
                                </>
                            )
                        },
                        {
                            key: 'org', label: <span><ApartmentOutlined /> Sơ đồ tổ chức</span>, children: (
                                <div style={{ borderTop: '1px solid var(--border-color)', margin: isCompact ? '0 -12px' : '0 -24px' }}>
                                    <DepartmentOrgPage depts={depts} users={userOptions} loading={loading} blockEmployeeCounts={allEmployeeCountMap} totalEmployees={totalEmployeesInOrg} />
                                </div>
                            )
                        },
                    ]}
                />
            </div>

            <Modal title={editing ? 'Sửa phòng ban' : 'Thêm phòng ban'} open={open} onOk={onSave} onCancel={() => setOpen(false)} okText="Lưu" cancelText="Hủy" width={1000} centered styles={{ body: { paddingTop: 16 } }}>
                <Form form={form} layout="vertical" style={{ marginTop: 8 }}>
                    <Row gutter={20}>
                        <Col xs={24} md={12}>
                            <Form.Item name="code" label="Mã phòng ban" rules={[{ required: true, message: 'Nhập mã' }]}><Input placeholder="VD: PKD" disabled={!!editing} /></Form.Item>
                            <Form.Item name="name" label="Tên phòng ban/Ban" rules={[{ required: true, message: 'Nhập tên' }]}><Input placeholder="Phòng Kinh doanh" /></Form.Item>
                            <Form.Item name="type" label="Loại hình" initialValue="department"><Select options={[{ value: 'board', label: '👑 Ban Lãnh đạo' }, { value: 'block', label: '🏛️ Khối (Block)' }, { value: 'department', label: '🏢 Phòng/Mảng nghiệp vụ' }]} /></Form.Item>
                            <Form.Item name="quota" label="Định mức nhân sự" initialValue={0}><Input type="number" min={0} /></Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                            <Form.Item name="isActive" label="Trạng thái" initialValue={true}><Select options={[{ value: true, label: '✅ Đang hoạt động' }, { value: false, label: '🔴 Ngừng hoạt động' }]} /></Form.Item>
                            <Form.Item name="parentId" label="Cấp trên"><Select placeholder="Chọn cấp trên (nếu có)" allowClear options={parentOptionsByDeptType} /></Form.Item>
                            <Form.Item name="managerId" label="Người đại diện / Trưởng phòng"><Select showSearch optionFilterProp="label" placeholder="Chọn..." allowClear options={managerOptionsByDeptType} /></Form.Item>
                            <Form.Item name="sortOrder" label="Thứ tự sắp xếp" initialValue={0}><Input type="number" min={0} /></Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                            <Form.Item name="domainIds" label="Lĩnh vực Phân quyền"><Select mode="multiple" placeholder="Chọn một hoặc nhiều lĩnh vực..." allowClear options={domains.map(d => ({ value: d.id, label: d.name }))} /></Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                            <Form.Item name="description" label="Mô tả"><Input.TextArea rows={2} placeholder="Mô tả chức năng..." /></Form.Item>
                        </Col>
                    </Row>
                </Form>
            </Modal>

            <Modal title={editingGroup ? 'Sửa nhóm' : 'Thêm nhóm'} open={groupOpen} onOk={onSaveGroup} onCancel={() => setGroupOpen(false)} okText="Lưu" cancelText="Hủy" width={820} centered styles={{ body: { paddingTop: 16 } }}>
                <Form form={groupForm} layout="vertical" style={{ marginTop: 8 }}>
                    <Row gutter={20}>
                        <Col xs={24} md={12}>
                            <Form.Item name="departmentId" label="Phòng ban" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={depts.filter(d => d.type !== 'board' && d.type !== 'block' && d.parentId !== null).map(d => ({ value: d.id, label: d.name }))} /></Form.Item>
                            <Form.Item name="code" label="Mã nhóm" rules={[{ required: true }]}><Input placeholder="VD: GRP_IT_KS" disabled={!!editingGroup} /></Form.Item>
                            <Form.Item name="name" label="Tên nhóm" rules={[{ required: true }]}><Input placeholder="VD: Kỹ sư công nghệ TT" /></Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                            <Form.Item name="status" label="Trạng thái" initialValue="active"><Select options={[{ value: 'active', label: '✅ Hoạt động' }, { value: 'inactive', label: '🔴 Ngừng' }]} /></Form.Item>
                            <Form.Item name="tone" label="Màu hiển thị" initialValue="mustard"><Select options={[{ value: 'teal', label: 'Teal' }, { value: 'mustard', label: 'Mustard' }, { value: 'purple', label: 'Purple' }]} /></Form.Item>
                            <Form.Item name="sortOrder" label="Thứ tự sắp xếp" initialValue={0}><Input type="number" min={0} /></Form.Item>
                        </Col>
                        <Col xs={24}>
                            <Form.Item name="memberUserIds" label="Nhân viên" initialValue={[]}><Select mode="multiple" showSearch optionFilterProp="label" options={groupMemberOptions} /></Form.Item>
                        </Col>
                    </Row>
                </Form>
            </Modal>

            <Modal title={editingDomain ? 'Cập nhật Lĩnh vực' : 'Thêm Lĩnh vực mới'} open={domainOpen} onOk={handleSubmitDomain} onCancel={() => setDomainOpen(false)} okText={editingDomain ? 'Cập nhật' : 'Thêm mới'} cancelText="Hủy" destroyOnClose width={500} centered>
                <Form form={domainForm} layout="vertical" initialValues={{ status: 'active' }} style={{ marginTop: 16 }}>
                    <Form.Item name="code" label="Mã lĩnh vực" rules={[{ required: true }]} normalize={v => (v || '').toUpperCase()}><Input placeholder="VD: SALES" style={{ textTransform: 'uppercase' }} /></Form.Item>
                    <Form.Item name="name" label="Tên lĩnh vực" rules={[{ required: true }]}><Input placeholder="VD: Kinh doanh" /></Form.Item>
                    <Form.Item name="description" label="Mô tả"><Input.TextArea rows={3} /></Form.Item>
                    <Form.Item name="status" label="Trạng thái"><Select options={[{ value: 'active', label: 'Hoạt động' }, { value: 'inactive', label: 'Ngừng hoạt động' }]} /></Form.Item>
                </Form>
            </Modal>

            <Modal title={<span className="font-bold">Nhân viên — {groupUsersModal.groupName}</span>} open={groupUsersModal.open} onCancel={() => setGroupUsersModal({ open: false, groupName: '', users: [] })} footer={null} width={420} styles={{ body: { paddingTop: 12 } }}>
                <Table rowKey="id" size="small" pagination={{ pageSize: 8 }} columns={[{ title: 'Họ tên', dataIndex: 'fullName', render: (t: string) => <span className="font-semibold text-gray-800">{t}</span> }]} dataSource={groupUsersModal.users} />
            </Modal>

            <Modal title={viewing ? `Sơ đồ chi tiết — ${viewing.name}` : ''} open={!!viewing} onCancel={() => setViewing(null)} footer={null} width={720} styles={{ body: { paddingTop: 16 } }}>
                {viewing && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20 }}>
                        <div>
                            <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Sơ đồ cây phòng ban</h4>
                            <div style={{ borderRadius: 16, border: '1px dashed var(--border-color)', padding: 16, background: 'var(--bg-card-hover)' }}>
                                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><div style={{ padding: '6px 14px', borderRadius: 999, background: '#0f172a', color: '#e5e7eb', fontSize: 12, fontWeight: 600 }}>{viewing.Parent?.name ?? 'Tập đoàn'}</div></div>
                                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><div style={{ width: 2, height: 18, background: 'var(--gray-300)' }} /></div>
                                <div style={{ display: 'flex', justifyContent: 'center' }}>
                                    <div style={{ minWidth: 220, padding: 12, borderRadius: 14, background: '#eef2ff', border: '1px solid #c7d2fe', textAlign: 'center', boxShadow: '0 4px 12px rgba(79,70,229,.15)' }}>
                                        <div style={{ fontSize: 12, fontWeight: 600, color: '#4f46e5', marginBottom: 4 }}>PHÒNG BAN</div>
                                        <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{viewing.name}</div>
                                        <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>Trưởng phòng: <strong>{viewing.Head?.fullName ?? 'Chưa phân công'}</strong></div>
                                        <div style={{ marginTop: 4, fontSize: 12, color: '#6b7280' }}>Nhân viên: <strong>{deptEmployeeCount(viewing.id)}</strong></div>
                                    </div>
                                </div>
                                <div style={{ marginTop: 16 }}>
                                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><div style={{ width: 2, height: 18, background: 'var(--gray-300)' }} /></div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                                        {depts.filter(d => d.parentId === viewing.id).length > 0 ? (
                                            depts.filter(d => d.parentId === viewing.id).map(child => (
                                                <div key={child.id} style={{ padding: '8px 12px', borderRadius: 12, border: '1px solid var(--border-color)', background: 'white', minWidth: 160, textAlign: 'center', fontSize: 12 }}>
                                                    <div style={{ fontWeight: 600, color: '#111827' }}>{child.name}</div>
                                                    <div style={{ marginTop: 4, fontSize: 11, color: '#6b7280' }}>{deptEmployeeCount(child.id)} NV</div>
                                                </div>
                                            ))
                                        ) : (<span style={{ fontSize: 12, color: 'var(--gray-400)' }}>Không có phòng ban con</span>)}
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div>
                            <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Thông tin & trạng thái</h4>
                            <Descriptions column={1} size="small" bordered>
                                <Descriptions.Item label="Mã PB"><code className="code-primary">{viewing.code}</code></Descriptions.Item>
                                <Descriptions.Item label="Khối">{viewing.Parent?.name ?? '—'}</Descriptions.Item>
                                <Descriptions.Item label="Trưởng phòng">{viewing.Head?.fullName ?? '—'}</Descriptions.Item>
                                <Descriptions.Item label="Nhân viên"><Tag icon={<TeamOutlined />} color="blue">{deptEmployeeCount(viewing.id)}</Tag></Descriptions.Item>
                                <Descriptions.Item label="Trạng thái"><span className={`status-badge ${viewing.isActive ? 'active' : 'inactive'}`}>{viewing.isActive ? 'Hoạt động' : 'Ngừng'}</span></Descriptions.Item>
                            </Descriptions>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default DepartmentListPage;
