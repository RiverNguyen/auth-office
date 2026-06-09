import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Table, Button, Input, Space, Spin, Modal, Descriptions, Form, Select, message } from 'antd';
import {
    ReloadOutlined,
    SearchOutlined,
    EyeOutlined,
    EditOutlined,
    DeleteOutlined,
    PlusOutlined,
    ApartmentOutlined,
    FolderOutlined,
} from '@ant-design/icons';
import departmentService, {
    BravoDepartmentPayload,
    BravoDeptTreeNode,
} from '../../../services/departmentService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../../utils/notificationUtils';

const DEPARTMENT_TREE_SCROLL_Y = 620;

function filterTree(nodes: BravoDeptTreeNode[], query: string): BravoDeptTreeNode[] {
    if (!query.trim()) return nodes;
    const q = query.trim().toLowerCase();

    const walk = (items: BravoDeptTreeNode[]): BravoDeptTreeNode[] =>
        items
            .map((node) => {
                const children = node.children ? walk(node.children) : [];
                const match =
                    node.name.toLowerCase().includes(q) ||
                    node.code.toLowerCase().includes(q) ||
                    (node.name2 ?? '').toLowerCase().includes(q) ||
                    (node.branchCode ?? '').toLowerCase().includes(q);

                if (match || children.length > 0) {
                    return { ...node, children: children.length ? children : undefined };
                }
                return null;
            })
            .filter(Boolean) as BravoDeptTreeNode[];

    return walk(nodes);
}

function flattenTree(nodes: BravoDeptTreeNode[], depth = 0): { value: number; label: string }[] {
    const out: { value: number; label: string }[] = [];
    for (const node of nodes) {
        const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
        out.push({
            value: node.id,
            label: `${prefix}${node.name} (${node.code})`,
        });
        if (node.children?.length) {
            out.push(...flattenTree(node.children, depth + 1));
        }
    }
    return out;
}

function collectDescendantIds(node: BravoDeptTreeNode): Set<number> {
    const ids = new Set<number>();
    const walk = (n: BravoDeptTreeNode) => {
        ids.add(n.id);
        n.children?.forEach(walk);
    };
    walk(node);
    return ids;
}

interface DepartmentBravoTreeTabProps {
    search: string;
    searchInput: string;
    page: number;
    pageSize: number;
    onPageChange: (page: number, pageSize: number) => void;
    onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onSearchCompositionStart: () => void;
    onSearchCompositionEnd: (e: React.CompositionEvent<HTMLInputElement>) => void;
}

const DepartmentBravoTreeTab: React.FC<DepartmentBravoTreeTabProps> = ({
    search,
    searchInput,
    page,
    pageSize,
    onPageChange,
    onSearchChange,
    onSearchCompositionStart,
    onSearchCompositionEnd,
}) => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const [tree, setTree] = useState<BravoDeptTreeNode[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [viewing, setViewing] = useState<BravoDeptTreeNode | null>(null);
    const [editing, setEditing] = useState<BravoDeptTreeNode | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [form] = Form.useForm();

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await departmentService.getBravoTree();
            setTree(Array.isArray(res.data) ? res.data : []);
            setTotal(res.total ?? 0);
        } catch (err: any) {
            showErrorNotification(err?.response?.data?.message || 'Không thể tải cây phòng ban từ Bravo');
            setTree([]);
            setTotal(0);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const filteredTree = useMemo(() => filterTree(tree, search), [tree, search]);
    const parentOptions = useMemo(() => flattenTree(tree), [tree]);

    const blockedParentIds = useMemo(() => {
        if (!editing) return new Set<number>();
        const node = findNodeById(tree, editing.id);
        return node ? collectDescendantIds(node) : new Set<number>();
    }, [editing, tree]);

    const pagedTree = useMemo(() => {
        const start = (page - 1) * pageSize;
        return filteredTree.slice(start, start + pageSize);
    }, [filteredTree, page, pageSize]);

    const openCreate = (parent?: BravoDeptTreeNode) => {
        setEditing(null);
        form.resetFields();
        form.setFieldsValue({
            parentId: parent?.id ?? undefined,
        });
        setFormOpen(true);
    };

    const openEdit = (record: BravoDeptTreeNode) => {
        setEditing(record);
        form.setFieldsValue({
            code: record.code,
            name: record.name,
            name2: record.name2,
            branchCode: record.branchCode,
            parentId: record.parentId ?? undefined,
        });
        setFormOpen(true);
    };

    const handleSave = async () => {
        try {
            const values = await form.validateFields();
            const payload: BravoDepartmentPayload = {
                code: String(values.code).trim(),
                name: String(values.name).trim(),
                name2: values.name2?.trim() || undefined,
                branchCode: values.branchCode?.trim() || undefined,
                parentId: values.parentId ?? null,
            };
            setSaving(true);
            if (editing) {
                await departmentService.updateBravoDepartment(editing.id, payload);
                message.success('Đã cập nhật phòng ban trên Bravo');
            } else {
                await departmentService.createBravoDepartment(payload);
                message.success('Đã tạo phòng ban trên Bravo');
            }
            setFormOpen(false);
            load();
        } catch (err: any) {
            if (err?.errorFields) return;
            showErrorNotification(err?.response?.data?.message || 'Thao tác thất bại');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (record: BravoDeptTreeNode) => {
        Modal.confirm({
            title: 'Ngừng hoạt động phòng ban',
            content: (
                <div>
                    Bạn có chắc muốn ngừng hoạt động <strong>{record.name}</strong> trên Bravo?
                    <br />
                    Hệ thống sẽ đặt <strong>IsActive = 0</strong> (không xóa cứng).
                </div>
            ),
            okText: 'Ngừng hoạt động',
            okType: 'danger',
            cancelText: 'Hủy',
            onOk: async () => {
                try {
                    await departmentService.deleteBravoDepartment(record.id);
                    message.success('Đã ngừng hoạt động phòng ban trên Bravo');
                    load();
                } catch (err: any) {
                    showErrorNotification(err?.response?.data?.message || 'Không thể ngừng hoạt động');
                }
            },
        });
    };

    const columns = [
        Table.EXPAND_COLUMN,
        {
            title: 'Tên phòng ban',
            dataIndex: 'name',
            render: (t: string, r: BravoDeptTreeNode) => (
                <Space size={8}>
                    {r.isGroup ? (
                        <FolderOutlined style={{ color: '#b45309' }} />
                    ) : (
                        <ApartmentOutlined style={{ color: '#64748b' }} />
                    )}
                    <span
                        className="text-clamp-2 font-semibold text-gray-800"
                        style={{ cursor: 'pointer', fontWeight: r.isGroup ? 700 : 600 }}
                        onClick={() => setViewing(r)}
                        title={t}
                    >
                        {t}
                    </span>
                    {r.isGroup && (
                        <span style={{ color: '#b45309', fontSize: 11, fontWeight: 600 }}>Nhóm</span>
                    )}
                </Space>
            ),
        },
        {
            title: 'Mã PB',
            dataIndex: 'code',
            width: 130,
            render: (t: string) => (
                <code className="code-primary">{t || '—'}</code>
            ),
        },
        {
            title: 'Tên khác',
            dataIndex: 'name2',
            width: 160,
            render: (v?: string) => v || <span style={{ color: '#94a3b8' }}>—</span>,
        },
        {
            title: 'Chi nhánh',
            dataIndex: 'branchCode',
            width: 100,
            render: (v?: string) => v || <span style={{ color: '#94a3b8' }}>—</span>,
        },
        {
            title: '',
            width: 120,
            render: (_: unknown, r: BravoDeptTreeNode) => (
                <Space size="small">
                    <Button type="text" icon={<EyeOutlined />} size="small" onClick={() => setViewing(r)} />
                    <Button type="text" icon={<EditOutlined />} size="small" onClick={() => openEdit(r)} />
                    <Button type="text" icon={<DeleteOutlined />} size="small" danger onClick={() => handleDelete(r)} />
                </Space>
            ),
        },
    ];

    return (
        <>
            <div
                style={{
                    padding: '16px 0',
                    borderBottom: '1px solid var(--border-light)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: isMobile ? 'stretch' : 'center',
                    flexDirection: isMobile ? 'column' : 'row',
                    gap: isMobile ? 12 : 0,
                    marginBottom: 16,
                }}
            >
                <Input
                    placeholder="Tìm theo tên, mã PB..."
                    prefix={<SearchOutlined />}
                    value={searchInput}
                    onChange={onSearchChange}
                    onCompositionStart={onSearchCompositionStart}
                    onCompositionEnd={onSearchCompositionEnd}
                    style={{ width: isMobile ? '100%' : 320, borderRadius: 8 }}
                    allowClear
                />
                <Space direction={isMobile ? 'vertical' : 'horizontal'} style={isMobile ? { width: '100%' } : undefined}>
                    <Button icon={<ReloadOutlined />} onClick={load} loading={loading} block={isMobile}>
                        Làm mới
                    </Button>
                    <Button
                        type="primary"
                        className="btn-premium-add"
                        icon={<PlusOutlined />}
                        onClick={() => openCreate()}
                        block={isMobile}
                    >
                        Thêm phòng ban
                    </Button>
                    {!loading && (
                        <span style={{ color: 'var(--gray-500)', fontSize: 13 }}>
                            {search
                                ? `${filteredTree.length} mục gốc khớp`
                                : `${total} mục (${tree.reduce((n, node) => n + 1 + (node.children ? countTree(node.children) : 0), 0)} trong cây)`}
                        </span>
                    )}
                </Space>
            </div>

            <Spin spinning={loading}>
                <Table
                    columns={columns}
                    dataSource={pagedTree}
                    rowKey="id"
                    pagination={{
                        current: page,
                        pageSize,
                        total: filteredTree.length,
                        showSizeChanger: true,
                        pageSizeOptions: ['10', '20', '50', '100'],
                        showTotal: (total, range) => `${range[0]}-${range[1]} / ${total} mục gốc`,
                        onChange: (p, ps) => onPageChange(p, ps ?? pageSize),
                    }}
                    size="middle"
                    className="responsive-table"
                    scroll={{ x: 'max-content', y: isMobile ? 420 : DEPARTMENT_TREE_SCROLL_Y }}
                    expandable={{
                        defaultExpandAllRows: !!search.trim(),
                        indentSize: 24,
                        expandRowByClick: true,
                        columnWidth: 40,
                    }}
                    locale={{
                        emptyText: loading ? 'Đang tải...' : 'Không có dữ liệu phòng ban từ Bravo.',
                    }}
                />
            </Spin>

            <Modal
                title={editing ? `Sửa phòng ban – ${editing.name}` : 'Thêm phòng ban (Bravo)'}
                open={formOpen}
                onOk={handleSave}
                onCancel={() => setFormOpen(false)}
                okText="Lưu lên Bravo"
                cancelText="Hủy"
                confirmLoading={saving}
                width={560}
                destroyOnClose
            >
                <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
                    <Form.Item
                        name="code"
                        label="Mã phòng ban"
                        rules={[{ required: true, message: 'Nhập mã phòng ban' }]}
                    >
                        <Input placeholder="VD: KD" disabled={!!editing} />
                    </Form.Item>
                    <Form.Item
                        name="name"
                        label="Tên phòng ban"
                        rules={[{ required: true, message: 'Nhập tên phòng ban' }]}
                    >
                        <Input placeholder="VD: Phòng kinh doanh" />
                    </Form.Item>
                    <Form.Item name="name2" label="Tên khác">
                        <Input placeholder="Tùy chọn" />
                    </Form.Item>
                    <Form.Item name="branchCode" label="Mã chi nhánh">
                        <Input placeholder="VD: A01" />
                    </Form.Item>
                    <Form.Item name="parentId" label="Cấp trên">
                        <Select
                            allowClear
                            showSearch
                            optionFilterProp="label"
                            placeholder="Gốc cây nếu để trống"
                            options={parentOptions.map((opt) => ({
                                ...opt,
                                disabled: blockedParentIds.has(opt.value),
                            }))}
                        />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                title={viewing ? `Chi tiết – ${viewing.name}` : ''}
                open={!!viewing}
                onCancel={() => setViewing(null)}
                footer={
                    viewing ? (
                        <Space>
                            <Button onClick={() => { setViewing(null); openEdit(viewing); }}>Sửa</Button>
                            <Button danger onClick={() => { setViewing(null); handleDelete(viewing); }}>Ngừng HĐ</Button>
                        </Space>
                    ) : null
                }
                width={520}
            >
                {viewing && (
                    <Descriptions column={1} bordered size="small">
                        <Descriptions.Item label="Mã PB">
                            <code className="code-primary">{viewing.code}</code>
                        </Descriptions.Item>
                        <Descriptions.Item label="Tên">{viewing.name}</Descriptions.Item>
                        <Descriptions.Item label="Tên khác">{viewing.name2 || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Chi nhánh">{viewing.branchCode || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Bravo Id">{viewing.bravoId}</Descriptions.Item>
                        <Descriptions.Item label="Parent Id">{viewing.parentId ?? 'Gốc (-1)'}</Descriptions.Item>
                    </Descriptions>
                )}
            </Modal>
        </>
    );
};

function countTree(nodes: BravoDeptTreeNode[]): number {
    return nodes.reduce((sum, node) => sum + 1 + (node.children ? countTree(node.children) : 0), 0);
}

function findNodeById(nodes: BravoDeptTreeNode[], id: number): BravoDeptTreeNode | null {
    for (const node of nodes) {
        if (node.id === id) return node;
        if (node.children?.length) {
            const found = findNodeById(node.children, id);
            if (found) return found;
        }
    }
    return null;
}

export default DepartmentBravoTreeTab;
