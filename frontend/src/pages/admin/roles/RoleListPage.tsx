import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Table, Button, Modal, Form, Input, Tag, Space, message, Descriptions, Spin, Card, Pagination } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, LockOutlined, EyeOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import roleService, { Role } from '@/services/roleService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const RoleListPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [searchParams, setSearchParams] = useSearchParams();

    // URL state
    const search = searchParams.get('q') || '';
    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;

    const [roles, setRoles] = useState<Role[]>([]);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState<Role | null>(null);
    const [viewing, setViewing] = useState<Role | null>(null);
    const [form] = Form.useForm();
    const [searchInput, setSearchInput] = useState(search);
    const [isSearchComposing, setIsSearchComposing] = useState(false);

    const updateParams = (updates: Record<string, string | number | undefined>) => {
        const newParams = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === undefined || value === '' || (key === 'page' && value === 1)) {
                newParams.delete(key);
            } else {
                newParams.set(key, String(value));
            }
        });
        setSearchParams(newParams, { replace: true });
    };

    const load = () => {
        setLoading(true);
        roleService.getRoles()
            .then(data => setRoles(Array.isArray(data) ? data : []))
            .catch(() => message.error('Không thể tải danh sách vai trò'))
            .finally(() => setLoading(false));
    };
    useEffect(load, []);

    useEffect(() => {
        if (!isSearchComposing) {
            setSearchInput(search);
        }
    }, [search, isSearchComposing]);

    const commitSearch = (value: string) => {
        updateParams({ q: value, page: 1 });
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

    const openEdit = (r: Role) => { setEditing(r); form.setFieldsValue({ name: r.name, description: r.description }); setOpen(true); };
    const openCreate = () => { setEditing(null); form.resetFields(); setOpen(true); };

    const onSave = () => {
        form.validateFields().then(async (vals) => {
            setSaving(true);
            try {
                if (editing) {
                    await roleService.updateRole(editing.id, { name: vals.name, description: vals.description });
                    message.success('Đã cập nhật vai trò!');
                } else {
                    await roleService.createRole({ code: vals.code, name: vals.name, description: vals.description });
                    message.success('Đã tạo vai trò mới!');
                }
                setOpen(false);
                load();
            } catch (err: any) {
                message.error(err?.response?.data?.message ?? 'Thao tác thất bại');
            } finally {
                setSaving(false);
            }
        });
    };

    const handleDelete = (r: Role) => {
        if (r.isSystem) { message.warning('Không thể xóa vai trò hệ thống'); return; }
        if ((r._count?.Users ?? 0) > 0) { message.warning(`"${r.name}" còn ${r._count?.Users} người dùng, không thể xóa.`); return; }
        Modal.confirm({
            title: 'Xóa vai trò?', content: `Xóa "${r.name}"?`,
            okText: 'Xóa', okType: 'danger', cancelText: 'Hủy',
            onOk: async () => {
                try {
                    await roleService.deleteRole(r.id);
                    message.success('Đã xóa vai trò!');
                    load();
                } catch (err: any) {
                    message.error(err?.response?.data?.message ?? 'Xóa thất bại');
                }
            },
        });
    };

    const columns = [
        { title: 'Mã', dataIndex: 'code', width: 160, render: (v: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{v}</code> },
        {
            title: 'Tên vai trò', dataIndex: 'name', width: 280,
            render: (v: string, r: Role) => (
                <div
                    className="text-clamp-1 font-semibold text-gray-800"
                    style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => setViewing(r)}
                    title={v}
                >
                    <span style={{ whiteSpace: 'nowrap' }}>{v}</span> 
                    {r.isSystem && <Tag color="volcano" style={{ margin: 0, flexShrink: 0 }} icon={<LockOutlined />}>Hệ thống</Tag>}
                </div>
            )
        },
        { 
            title: 'Mô tả', 
            dataIndex: 'description', 
            key: 'description',
            width: 400,
            render: (v: string) => <span className="text-clamp-2 text-sm text-gray-500" title={v}>{v || <span style={{ color: '#94a3b8' }}>Chưa có mô tả</span>}</span> 
        },
        { title: 'Người dùng', width: 130, render: (_: unknown, r: Role) => r._count?.Users ?? 0 },
        { title: 'Quyền', width: 120, render: (_: unknown, r: Role) => r._count?.RolePermissions ?? 0 },
        { title: 'Trạng thái', dataIndex: 'status', key: 'is_active', width: 150, render: (v: string) => <span className={`status-badge ${v === 'active' ? 'active' : 'inactive'}`}>{v === 'active' ? 'Hoạt động' : 'Ngừng'}</span> },
        {
            title: 'Hành động', key: 'action', width: 160,
            render: (_: unknown, r: Role) => (
                <Space size="small">
                    <Button type="text" icon={<EyeOutlined />} size="small" onClick={() => setViewing(r)} />
                    <Button type="text" icon={<EditOutlined />} size="small" disabled={r.isSystem} onClick={() => openEdit(r)} />
                    <Button type="text" icon={<DeleteOutlined />} size="small" danger disabled={r.isSystem} onClick={() => handleDelete(r)} />
                </Space>
            ),
        },
    ];

    const filtered = roles.filter(
        (r) => !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.code.toLowerCase().includes(search.toLowerCase()),
    );

    // No longer resetting mobilePage directly here as URL updates handle it.

    const pagedForMobile = (() => {
        const start = (page - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
    })();

    return (
        <>
            <div>
                <div
                    style={{
                        padding: '0 0 16px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: isCompact ? 'stretch' : 'center',
                        flexDirection: isCompact ? 'column' : 'row',
                        gap: isCompact ? 12 : 0,
                    }}
                >
                    <Input
                        placeholder="Tìm kiếm vai trò..."
                        prefix={<SearchOutlined />}
                        value={searchInput}
                        onChange={handleSearchChange}
                        onCompositionStart={handleSearchCompositionStart}
                        onCompositionEnd={handleSearchCompositionEnd}
                        style={{ width: isCompact ? '100%' : 280 }}
                        allowClear
                    />
                    <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                        <Button size="middle" icon={<ReloadOutlined />} onClick={load} loading={loading} block={isCompact}>Làm mới</Button>
                        <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={openCreate} block={isCompact}>
                            Thêm vai trò
                        </Button>
                    </Space>
                </div>
                <Spin spinning={loading}>
                    {isCompact ? (
                        <div style={{ padding: '0 0 8px' }}>
                            {filtered.length === 0 ? (
                                <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>Không có vai trò nào</div>
                            ) : (
                                <>
                                    <div style={{ padding: '0 12px 12px' }}>
                                        {pagedForMobile.map((r) => (
                                            <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                            <div style={{ fontWeight: 900, color: 'var(--gray-800)' }} className="text-clamp-1">
                                                                {r.name}
                                                            </div>
                                                            {r.isSystem && (
                                                                <Tag color="volcano" style={{ margin: 0 }} icon={<LockOutlined />}>
                                                                    Hệ thống
                                                                </Tag>
                                                            )}
                                                        </div>
                                                        <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>
                                                            Mã: <code style={{ color: 'var(--primary)', fontWeight: 700 }}>{r.code}</code>
                                                        </div>
                                                        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                                            <Tag style={{ margin: 0 }}>{r._count?.Users ?? 0} người dùng</Tag>
                                                            <Tag style={{ margin: 0 }}>{r._count?.RolePermissions ?? 0} quyền</Tag>
                                                            <span className={`status-badge ${r.status === 'active' ? 'active' : 'inactive'}`}>{r.status === 'active' ? 'Hoạt động' : 'Ngừng'}</span>
                                                        </div>
                                                        <div style={{ marginTop: 8, color: 'var(--gray-500)', fontSize: 13 }} className="text-clamp-2">
                                                            {r.description || <span style={{ color: '#94a3b8' }}>Chưa có mô tả</span>}
                                                        </div>
                                                    </div>
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                        <Button type="text" icon={<EyeOutlined />} onClick={() => setViewing(r)}>Xem</Button>
                                                        <Button type="text" icon={<EditOutlined />} disabled={r.isSystem} onClick={() => openEdit(r)}>Sửa</Button>
                                                        <Button type="text" icon={<DeleteOutlined />} danger disabled={r.isSystem} onClick={() => handleDelete(r)}>Xóa</Button>
                                                    </div>
                                                </div>
                                            </Card>
                                        ))}
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'center', padding: '0 12px 12px' }}>
                                        <Pagination
                                            current={page}
                                            pageSize={pageSize}
                                            total={filtered.length}
                                            onChange={(p, ps) => updateParams({ page: p, limit: ps })}
                                            showSizeChanger
                                            pageSizeOptions={['5', '10', '15', '20', '50']}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <div style={{ overflow: 'auto' }}>
                            <Table 
                                columns={columns} 
                                dataSource={filtered}
                                rowKey="id" 
                                pagination={{ current: page, pageSize: pageSize, showSizeChanger: true, pageSizeOptions: ['5', '10', '15', '20'], onChange: (p, ps) => updateParams({ page: p, limit: ps }) }} 
                                size="middle" 
                                className="responsive-table"
                                scroll={{ x: 1500 }}
                            />
                        </div>
                    )}
                </Spin>
            </div>

            {/* Create / Edit Modal */}
            <Modal
                title={editing ? 'Sửa vai trò' : 'Thêm vai trò'}
                open={open}
                onOk={onSave}
                onCancel={() => setOpen(false)}
                okText="Lưu"
                cancelText="Hủy"
                width={480}
                confirmLoading={saving}
            >
                <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
                    <Form.Item
                        name="code"
                        label="Mã vai trò"
                        rules={[{ required: true, message: 'Nhập mã vai trò' }]}
                    >
                        <Input
                            placeholder="VD: AUDITOR"
                            style={{ textTransform: 'uppercase' }}
                            disabled={!!editing}
                        />
                    </Form.Item>
                    <Form.Item name="name" label="Tên vai trò" rules={[{ required: true, message: 'Nhập tên vai trò' }]}>
                        <Input placeholder="VD: Kiểm toán" />
                    </Form.Item>
                    <Form.Item name="description" label="Mô tả">
                        <Input.TextArea rows={2} placeholder="Mô tả ngắn về quyền hạn của vai trò" />
                    </Form.Item>
                </Form>
            </Modal>

            {/* View Modal */}
            <Modal title={viewing ? `Chi tiết vai trò — ${viewing.name}` : ''} open={!!viewing}
                onCancel={() => setViewing(null)} footer={null} width={560}>
                {viewing && (
                    <Descriptions column={2} bordered size="small">
                        <Descriptions.Item label="Mã vai trò">
                            <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{viewing?.code}</code>
                        </Descriptions.Item>
                        <Descriptions.Item label="Tên vai trò">{viewing?.name}</Descriptions.Item>
                        <Descriptions.Item label="Loại">
                            {viewing?.isSystem ? <Tag color="volcano"><LockOutlined /> Hệ thống</Tag> : <Tag>Tuỳ chỉnh</Tag>}
                        </Descriptions.Item>
                        <Descriptions.Item label="Người dùng">{viewing?._count?.Users ?? 0}</Descriptions.Item>
                        <Descriptions.Item label="Quyền">{viewing?._count?.RolePermissions ?? 0}</Descriptions.Item>
                        <Descriptions.Item label="Trạng thái">
                            <span className={`status-badge ${viewing?.status === 'active' ? 'active' : 'inactive'}`}>
                                {viewing?.status === 'active' ? 'Hoạt động' : 'Ngừng'}
                            </span>
                        </Descriptions.Item>
                        <Descriptions.Item label="Mô tả" span={2}>
                            {viewing?.description || <span style={{ color: '#94a3b8' }}>Chưa có mô tả</span>}
                        </Descriptions.Item>
                    </Descriptions>
                )}
            </Modal>
        </>
    );

};

export default RoleListPage;
