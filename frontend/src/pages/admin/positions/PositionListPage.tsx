import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Table, Button, Modal, Form, Input, InputNumber, Space, Tag, message, Tooltip, Descriptions, Spin, Card, Pagination } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import positionService, { Position } from '@/services/positionService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '@/utils/notificationUtils';

const PositionListPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [searchParams, setSearchParams] = useSearchParams();

    // URL state
    const search = searchParams.get('q') || '';
    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;

    const [positions, setPositions] = useState<Position[]>([]);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState<Position | null>(null);
    const [viewing, setViewing] = useState<Position | null>(null);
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
        positionService.getPositions()
            .then(data => setPositions(Array.isArray(data) ? data : []))
            .catch(() => message.error('Không thể tải danh sách chức danh'))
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

    const openEdit = (r: Position) => { setEditing(r); form.setFieldsValue({ name: r.name, code: r.code, description: r.description, level: r.level }); setOpen(true); };
    const openCreate = () => { setEditing(null); form.resetFields(); form.setFieldsValue({ level: 1 }); setOpen(true); };

    const onSave = () => {
        form.validateFields().then(async (vals) => {
            setSaving(true);
            try {
                if (editing) {
                    await positionService.updatePosition(editing.id, { code: vals.code, name: vals.name, description: vals.description, level: vals.level });
                    message.success('Đã cập nhật chức danh!');
                } else {
                    await positionService.createPosition({ code: vals.code, name: vals.name, description: vals.description, level: vals.level });
                    message.success('Đã thêm chức danh!');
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

    const handleDelete = (r: Position) => {
        const userCount = r._count?.Users ?? 0;
        if (userCount > 0) {
            Modal.warning({
                title: 'Không thể xóa chức danh',
                content: (
                    <div>
                        Chức danh <strong>{r.name}</strong> hiện đang có <strong>{userCount}</strong> nhân viên đảm nhiệm.
                        <br />
                        Bạn cần gỡ bỏ chức danh này khỏi toàn bộ nhân viên liên quan trước khi thực hiện xóa.
                    </div>
                ),
                okText: 'Đã hiểu',
                centered: true,
            });
            return;
        }

        Modal.confirm({
            title: 'Xác nhận xóa chức danh',
            content: (
                <div>
                    Bạn có chắc chắn muốn xóa chức danh <strong>{r.name}</strong>?
                    <br />
                    Thao tác này sẽ xóa vĩnh viễn chức danh và không thể hoàn tác.
                </div>
            ),
            okText: 'Xóa chức danh',
            okType: 'danger',
            cancelText: 'Hủy',
            centered: true,
            onOk: () => {
                return positionService.deletePosition(r.id)
                    .then(() => {
                        message.success('Đã xóa chức danh thành công');
                        load();
                    })
                    .catch((err: any) => {
                        showErrorNotification(err?.response?.data?.message || 'Không thể xóa chức danh');
                    });
            },
        });
    };

    const LEVEL_COLOR = (level: number) => {
        if (level === 6) return 'red';
        if (level === 5) return 'purple';
        if (level === 4) return 'geekblue';
        if (level === 3) return 'orange';
        if (level === 1) return 'green';
        return 'default';
    };

    const columns = [
        { title: 'Mã', dataIndex: 'code', width: 90, render: (t: string) => <code className="code-primary">{t}</code> },
        {
            title: 'Tên chức danh',
            dataIndex: 'name',
            width: 200,
            sorter: (a: Position, b: Position) => a.name.localeCompare(b.name),
            render: (t: string, r: Position) => (
                <span
                    className="text-clamp-2 font-semibold text-gray-800"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setViewing(r)}
                    title={t}
                >
                    {t}
                </span>
            ),
        },
        {
            title: 'Cấp bậc', dataIndex: 'level', width: 100, sorter: (a: Position, b: Position) => a.level - b.level,
            render: (v: number) => <Tooltip title={`Cấp ${v}`}><Tag color={LEVEL_COLOR(v)}>Cấp {v}</Tag></Tooltip>,
        },
        { 
            title: 'Mô tả', 
            dataIndex: 'description', 
            render: (v: string) => <span className="text-clamp-2 text-sm text-gray-500">{v || <span style={{ color: '#94a3b8' }}>—</span>}</span> 
        },
        { title: 'Số NV', width: 80, render: (_: unknown, r: Position) => r._count?.Users ?? 0 },
        { title: 'Trạng thái', dataIndex: 'status', width: 120, render: (v: string) => <span className={`status-badge ${v === 'active' ? 'active' : 'inactive'}`}>{v === 'active' ? 'Hoạt động' : 'Ngừng'}</span> },
        {
            title: '', width: 90,
            render: (_: unknown, r: Position) => (
                <Space size="small">
                    <Button type="text" icon={<EyeOutlined />} size="small" onClick={() => setViewing(r)} />
                    <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEdit(r)} />
                    <Button type="text" icon={<DeleteOutlined />} size="small" danger onClick={() => handleDelete(r)} />
                </Space>
            ),
        },
    ];

    const filtered = positions.filter(
        (p) =>
            !search ||
            p.name.toLowerCase().includes(search.toLowerCase()) ||
            p.code.toLowerCase().includes(search.toLowerCase()),
    );

    // No longer resetting mobilePage directly here as URL updates handle it.

    const mobileTotal = filtered.length;
    const pagedForMobile = (() => {
        const start = (page - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
    })();

    return (
        <div>

            <div className="content-card">
                <div
                    style={{
                            padding: isCompact ? '12px 12px' : '16px 24px',
                        borderBottom: '1px solid var(--border-light)',
                        display: 'flex',
                        justifyContent: 'space-between',
                            alignItems: isCompact ? 'stretch' : 'center',
                            flexDirection: isCompact ? 'column' : 'row',
                            gap: isCompact ? 12 : 0,
                    }}
                >
                    <Input
                        placeholder="Tìm kiếm chức danh..."
                        prefix={<SearchOutlined />}
                        value={searchInput}
                        onChange={handleSearchChange}
                        onCompositionStart={handleSearchCompositionStart}
                        onCompositionEnd={handleSearchCompositionEnd}
                            style={{ width: isCompact ? '100%' : 280, borderRadius: 8 }}
                        allowClear
                    />
                        <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                            <Button size="middle" icon={<ReloadOutlined />} onClick={load} loading={loading} block={isCompact}>Làm mới</Button>
                            <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={openCreate} block={isCompact}>
                            Thêm chức danh
                        </Button>
                    </Space>
                </div>
                <Spin spinning={loading}>
                    {isCompact ? (
                        <div style={{ padding: '12px 12px 16px' }}>
                            {filtered.length === 0 ? (
                                <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>Không có chức danh nào</div>
                            ) : (
                                <>
                                    {pagedForMobile.map((r) => (
                                        <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 900, color: 'var(--gray-800)' }}>{r.name}</div>
                                                    <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>
                                                        Mã: <code className="code-primary">{r.code}</code>
                                                    </div>
                                                    <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                                        <Tag color={LEVEL_COLOR(r.level)} style={{ margin: 0 }}>Cấp {r.level}</Tag>
                                                        <Tag style={{ margin: 0 }}>{r._count?.Users ?? 0} NV</Tag>
                                                        <span className={`status-badge ${r.status === 'active' ? 'active' : 'inactive'}`}>{r.status === 'active' ? 'Hoạt động' : 'Ngừng'}</span>
                                                    </div>
                                                    {r.description && (
                                                        <div style={{ marginTop: 8, color: 'var(--gray-500)', fontSize: 13 }} className="text-clamp-2">
                                                            {r.description}
                                                        </div>
                                                    )}
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                    <Button type="text" icon={<EyeOutlined />} onClick={() => setViewing(r)}>Xem</Button>
                                                    <Button type="text" icon={<EditOutlined />} onClick={() => openEdit(r)}>Sửa</Button>
                                                    <Button type="text" icon={<DeleteOutlined />} danger onClick={() => handleDelete(r)}>Xóa</Button>
                                                </div>
                                            </div>
                                        </Card>
                                    ))}

                                    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                                        <Pagination
                                            current={page}
                                            pageSize={pageSize}
                                            total={mobileTotal}
                                            onChange={(p, ps) => updateParams({ page: p, limit: ps })}
                                            showSizeChanger
                                            pageSizeOptions={['5', '10', '15', '20', '50']}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <Table 
                            columns={columns} 
                            dataSource={filtered}
                            rowKey="id" 
                            pagination={{ current: page, pageSize: pageSize, showSizeChanger: true, pageSizeOptions: ['5', '10', '15', '20'], onChange: (p, ps) => updateParams({ page: p, limit: ps }) }} 
                            size="middle" 
                            className="responsive-table"
                            scroll={{ x: 'max-content', y: 400 }}
                        />
                    )}
                </Spin>
            </div>

            {/* Create / Edit Modal */}
            <Modal
                title={editing ? 'Sửa chức danh' : 'Thêm chức danh'}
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
                        label="Mã chức danh"
                        rules={[{ required: true, message: 'Nhập mã chức danh' }]}
                    >
                        <Input placeholder="VD: TP" disabled={!!editing} />
                    </Form.Item>
                    <Form.Item name="name" label="Tên chức danh" rules={[{ required: true, message: 'Nhập tên chức danh' }]}>
                        <Input placeholder="VD: Trưởng phòng" />
                    </Form.Item>
                    <Form.Item name="level" label="Cấp bậc (1 = thấp nhất, 6 = cao nhất)" rules={[{ required: true }]}>
                        <InputNumber min={1} max={6} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="description" label="Mô tả">
                        <Input.TextArea rows={2} placeholder="Mô tả ngắn về chức danh" />
                    </Form.Item>
                </Form>
            </Modal>

            {/* View Modal */}
            <Modal title={viewing ? `Chi tiết chức danh – ${viewing.name}` : ''} open={!!viewing}
                onCancel={() => setViewing(null)} footer={null} width={520}>
                {viewing && (
                    <Descriptions column={2} bordered size="small">
                        <Descriptions.Item label="Mã"><code className="code-primary">{viewing.code}</code></Descriptions.Item>
                        <Descriptions.Item label="Tên chức danh">{viewing.name}</Descriptions.Item>
                        <Descriptions.Item label="Cấp bậc"><Tag color={LEVEL_COLOR(viewing.level)}>Cấp {viewing.level}</Tag></Descriptions.Item>
                        <Descriptions.Item label="Số nhân viên">{viewing._count?.Users ?? 0}</Descriptions.Item>
                        <Descriptions.Item label="Trạng thái" span={2}>
                            <span className={`status-badge ${viewing.status === 'active' ? 'active' : 'inactive'}`}>
                                {viewing.status === 'active' ? 'Hoạt động' : 'Ngừng'}
                            </span>
                        </Descriptions.Item>
                        <Descriptions.Item label="Mô tả" span={2}>
                            {viewing.description || <span style={{ color: '#94a3b8' }}>Chưa có mô tả</span>}
                        </Descriptions.Item>
                    </Descriptions>
                )}
            </Modal>
        </div>
    );
};

export default PositionListPage;
