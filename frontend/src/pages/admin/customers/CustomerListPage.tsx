import React, { useEffect, useState } from 'react';
import { Table, Button, Input, Space, Tag, message, Modal, Avatar, Dropdown, Spin, Form, Row, Col, Switch, Upload, Typography, Pagination } from 'antd';
import { SearchOutlined, EyeOutlined, MoreOutlined, UserOutlined, UploadOutlined, PlusOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import customerService, { Customer } from '../../../services/customerService';
import ExcelJS from 'exceljs';
import { TABLE_SCROLL_Y } from '@/constants/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../../utils/notificationUtils';
import { getUnsafeUploadFilenameError } from '@/utils/allowedFileExtensions';

const { Text } = Typography;

const statusColors: Record<string, string> = { active: 'green', inactive: 'red' };

const CustomerListPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [searchParams, setSearchParams] = useSearchParams();
    
    // URL state
    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;
    const search = searchParams.get('q') || '';

    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);
    const [viewing, setViewing] = useState<Customer | null>(null);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
    const [importModalOpen, setImportModalOpen] = useState(false);
    const [importRows, setImportRows] = useState<any[]>([]);
    const [importErrors, setImportErrors] = useState<string[]>([]);
    const [importLoading, setImportLoading] = useState(false);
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
    // Customer API does not require roleId; backend applies branch restriction automatically.

    const fetchCustomers = async (query = '') => {
        try {
            setLoading(true);
            const res = await customerService.getCustomers({ search: query || undefined, limit: 10000 });
            setCustomers(res.data);
        } catch {
            showErrorNotification('Không thể tải danh sách khách hàng');
        } finally {
            setLoading(false);
        }
    };


    const openEditModal = (customer?: Customer) => {
        setEditingCustomer(customer ?? null);
        setEditModalOpen(true);
        form.resetFields();
        form.setFieldsValue({
            fullName: customer?.fullName,
            email: customer?.email,
            phone: customer?.phone,
            address: customer?.address,
            status: customer?.status === 'active',
        });
    };

    const closeEditModal = () => {
        setEditModalOpen(false);
        setEditingCustomer(null);
        form.resetFields();
    };

    const handleSaveCustomer = async () => {
        try {
            const values = await form.validateFields();

            if (editingCustomer) {
                await customerService.updateCustomer(editingCustomer.id, {
                    fullName: values.fullName,
                    email: values.email,
                    phone: values.phone,
                    address: values.address,
                    status: values.status ? 'active' : 'inactive',
                });
                message.success('Cập nhật khách hàng thành công');
            } else {
                await customerService.createCustomer({
                    fullName: values.fullName,
                    email: values.email,
                    phone: values.phone,
                    address: values.address,
                    status: values.status ? 'active' : 'inactive',
                });
                message.success('Tạo khách hàng thành công');
            }
            closeEditModal();
            fetchCustomers();
        } catch (err: any) {
            const text = err?.response?.data?.message ?? (editingCustomer ? 'Cập nhật thất bại' : 'Tạo khách hàng thất bại');
            showErrorNotification(text);
        }
    };

    const handleDeleteCustomer = async (customer: Customer) => {
        Modal.confirm({
            title: 'Xóa khách hàng?',
            content: `Bạn có chắc muốn xóa "${customer.fullName}"?`,
            okText: 'Xóa',
            okType: 'danger',
            cancelText: 'Hủy',
            onOk: async () => {
                try {
                    await customerService.deleteCustomer(customer.id);
                    message.success('Đã xóa khách hàng');
                    fetchCustomers();
                } catch (err: any) {
                    const text = err?.response?.data?.message ?? 'Không thể xóa khách hàng';
                    showErrorNotification(text);
                }
            },
        });
    };

    const parseExcelFile = async (file: File) => {
        const data = await file.arrayBuffer();
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(data);
        const sheet = workbook.worksheets[0];
        if (!sheet) return [];
        const headers: string[] = [];
        const raw: Record<string, any>[] = [];
        sheet.eachRow((row, rowNumber) => {
            const values = Array.isArray(row.values) ? row.values.slice(1) : [];
            if (rowNumber === 1) {
                values.forEach((v, idx) => {
                    headers[idx] = String(v ?? '').trim();
                });
                return;
            }
            const obj: Record<string, any> = {};
            headers.forEach((h, idx) => {
                if (!h) return;
                const cell = values[idx];
                obj[h] = cell && typeof cell === 'object' && 'text' in cell ? cell.text : cell ?? '';
            });
            if (Object.values(obj).some((v) => String(v).trim() !== '')) {
                raw.push(obj);
            }
        });
        return raw;
    };

    const openImportModal = () => {
        setImportRows([]);
        setImportErrors([]);
        setImportModalOpen(true);
    };

    const handleImportFile = async (file: File) => {
        try {
            const rows = await parseExcelFile(file);
            const parsed = rows.map((row) => {
                const findValue = (keys: string[]) => {
                    const rowKeys = Object.keys(row);
                    for (const k of keys) {
                        const found = rowKeys.find(rk => rk.trim().toLowerCase() === k.toLowerCase());
                        if (found) return row[found];
                    }
                    return '';
                };

                return {
                    fullName: findValue(['Họ tên', 'Họ và tên', 'Full Name', 'Name']),
                    email: findValue(['Email', 'email']),
                    phone: findValue(['SĐT', 'Số điện thoại', 'Phone', 'phone']),
                    address: findValue(['Địa chỉ', 'Address', 'address']),
                };
            });
            setImportRows(parsed);
            setImportErrors([]);
            message.success(`Đã đọc ${parsed.length} dòng từ file`);
        } catch {
            showErrorNotification('Không thể đọc file Excel');
        }
    };

    const handleImportConfirm = async () => {
        if (!importRows.length) {
            message.warning('Chưa có dữ liệu để import');
            return;
        }

        setImportLoading(true);
        const errors: string[] = [];
        for (const [idx, row] of importRows.entries()) {
            if (!row.fullName || !row.email) {
                errors.push(`Dòng ${idx + 2}: thiếu họ tên hoặc email`);
                continue;
            }
            try {
                await customerService.createCustomer({
                    fullName: row.fullName,
                    email: row.email,
                    phone: row.phone,
                    address: row.address,
                    status: 'active',
                });
            } catch (e: any) {
                errors.push(`Dòng ${idx + 2}: ${e?.response?.data?.message || 'Lỗi khi tạo khách hàng'}`);
            }
        }
        setImportLoading(false);
        if (errors.length) {
            setImportErrors(errors);
            message.error('Một số dòng không được import, xem chi tiết bên dưới');
        } else {
            message.success('Import thành công');
            setImportModalOpen(false);
        }
        fetchCustomers();
    };


    useEffect(() => {
        fetchCustomers(search);
    }, [search]);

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

    const columns = [
        { title: 'STT', key: 'stt', width: 60, align: 'center' as const, render: (_: any, __: any, index: number) => (page - 1) * pageSize + index + 1 },
        {
            title: 'Tên khách hàng', dataIndex: 'fullName', key: 'fullName', render: (text: string, record: Customer) => (
                <Button type="text" style={{ padding: 0 }} onClick={() => setViewing(record)}>
                    <Space>
                        <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)' }} />
                        <span>{text}</span>
                    </Space>
                </Button>
            )
        },
        { title: 'Email', dataIndex: 'email', key: 'email' },
        { title: 'Điện thoại', dataIndex: 'phone', key: 'phone' },
        { title: 'Địa chỉ', dataIndex: 'address', key: 'address' },
        {
            title: 'Trạng thái', dataIndex: 'status', key: 'status', render: (v: string) => (
                <Tag color={statusColors[v] || 'default'}>{v === 'active' ? 'Hoạt động' : 'Không hoạt động'}</Tag>
            )
        },
        {
            title: '', key: 'actions', width: 90, render: (_: unknown, record: Customer) => (
                <Dropdown menu={{
                    items: [
                        { key: 'view', icon: <EyeOutlined />, label: 'Xem chi tiết', onClick: () => setViewing(record) },
                        { key: 'edit', icon: <EditOutlined />, label: 'Chỉnh sửa', onClick: () => openEditModal(record) },
                        { key: 'delete', icon: <DeleteOutlined />, label: 'Xóa', onClick: () => handleDeleteCustomer(record), danger: true },
                    ],
                }} trigger={['click']}>
                    <Button type="text" icon={<MoreOutlined />} />
                </Dropdown>
            )
        },
    ];

    const pagedForMobile = (() => {
        const start = (page - 1) * pageSize;
        return customers.slice(start, start + pageSize);
    })();

    return (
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
                    placeholder="Tìm kiếm khách hàng..."
                    prefix={<SearchOutlined />}
                    value={searchInput}
                    onChange={handleSearchChange}
                    onCompositionStart={handleSearchCompositionStart}
                    onCompositionEnd={handleSearchCompositionEnd}
                    onPressEnter={() => commitSearch(searchInput)}
                    style={{ width: isCompact ? '100%' : 300 }}
                    allowClear
                />
                <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditModal()} block={isCompact}>
                        Thêm khách hàng
                    </Button>
                    <Button icon={<UploadOutlined />} onClick={openImportModal} block={isCompact}>
                        Import Excel
                    </Button>
                </Space>
            </div>
            <Spin spinning={loading}>
                {isCompact ? (
                    <div style={{ padding: '12px 12px 16px' }}>
                        {customers.length === 0 ? (
                            <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>Không có khách hàng</div>
                        ) : (
                            <>
                                <div>
                                    {pagedForMobile.map((c, idx) => (
                                        <div key={c.id} style={{ background: 'white', border: '1px solid #eef2f6', borderRadius: 12, padding: 12, marginBottom: 12 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <Button type="text" style={{ padding: 0, height: 'auto' }} onClick={() => setViewing(c)}>
                                                        <Space align="start">
                                                            <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)' }} />
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ fontWeight: 900, color: 'var(--gray-800)', lineHeight: 1.2 }}>
                                                                    <span style={{ display: 'inline-block', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>
                                                                        {c.fullName}
                                                                    </span>
                                                                </div>
                                                                <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>
                                                                    #{(page - 1) * pageSize + idx + 1}
                                                                </div>
                                                            </div>
                                                        </Space>
                                                    </Button>

                                                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                        <div style={{ color: 'var(--gray-600)', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                            Email: <span style={{ color: 'var(--gray-800)' }}>{c.email || '—'}</span>
                                                        </div>
                                                        <div style={{ color: 'var(--gray-600)', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                            SĐT: <span style={{ color: 'var(--gray-800)' }}>{c.phone || '—'}</span>
                                                        </div>
                                                        <div style={{ color: 'var(--gray-600)', fontSize: 13 }}>
                                                            <div>Địa chỉ:</div>
                                                            <div style={{ color: 'var(--gray-800)', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                                {c.address || '—'}
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <Tag color={statusColors[c.status] || 'default'} style={{ margin: 0 }}>
                                                                {c.status === 'active' ? 'Hoạt động' : 'Không hoạt động'}
                                                            </Tag>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                    <Button type="text" icon={<EyeOutlined />} onClick={() => setViewing(c)}>
                                                        Xem
                                                    </Button>
                                                    <Button type="text" icon={<EditOutlined />} onClick={() => openEditModal(c)}>
                                                        Sửa
                                                    </Button>
                                                    <Button type="text" danger icon={<DeleteOutlined />} onClick={() => handleDeleteCustomer(c)}>
                                                        Xóa
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                                    <Pagination
                                        current={page}
                                        pageSize={pageSize}
                                        total={customers.length}
                                        onChange={(p, ps) => updateParams({ page: p, limit: ps })}
                                        showSizeChanger
                                    />
                                </div>
                            </>
                        )}
                    </div>
                ) : (
                    <Table
                        columns={columns}
                        dataSource={customers}
                        rowKey="id"
                        pagination={{
                            current: page,
                            pageSize: pageSize,
                            onChange: (p, ps) => updateParams({ page: p, limit: ps }),
                            showSizeChanger: true,
                        }}
                        className="responsive-table"
                        scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                    />
                )}
            </Spin>

            <Modal
                title={viewing ? `Thông tin khách hàng` : ''}
                open={!!viewing}
                onCancel={() => setViewing(null)}
                footer={null}
                width={isCompact ? '100%' : 560}
                centered
            >
                {viewing && (
                    <div style={{ padding: '8px 0' }}>
                        <Row gutter={32}>
                            <Col span={isCompact ? 24 : 14} style={isCompact ? undefined : { borderRight: '1px solid var(--border-light)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
                                    <Avatar size={64} icon={<UserOutlined />} style={{ background: 'var(--primary-light)', color: 'var(--primary)', border: '2px solid var(--primary-bg)' }} />
                                    <div>
                                        <Typography.Title level={4} style={{ margin: 0 }}>{viewing.fullName}</Typography.Title>
                                        <Text type="secondary">{viewing.email}</Text>
                                    </div>
                                </div>
                                
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <Text type="secondary" style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Địa chỉ</Text>
                                    <Text strong style={{ fontSize: '15px' }}>{viewing.address || '—'}</Text>
                                </div>
                            </Col>

                            <Col span={isCompact ? 24 : 10} style={isCompact ? { marginTop: 16 } : undefined}>
                                <Space direction="vertical" size={20} style={{ width: '100%' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        <Text type="secondary" style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Điện thoại</Text>
                                        <Text strong style={{ fontSize: '15px' }}>{viewing.phone || '—'}</Text>
                                    </div>
                                    
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        <Text type="secondary" style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Trạng thái</Text>
                                        <div>
                                            <Tag color={statusColors[viewing.status] || 'default'} style={{ borderRadius: 12, padding: '0 12px' }}>
                                                {viewing.status === 'active' ? 'Hoạt động' : 'Không hoạt động'}
                                            </Tag>
                                        </div>
                                    </div>
                                </Space>
                            </Col>
                        </Row>
                    </div>
                )}
            </Modal>

            <Modal
                title={editingCustomer ? `Chỉnh sửa khách hàng — ${editingCustomer.fullName}` : 'Thêm khách hàng'}
                open={editModalOpen}
                onCancel={closeEditModal}
                onOk={handleSaveCustomer}
                okText="Lưu"
                cancelText="Hủy"
                width={isCompact ? '100%' : 640}
            >
                <Form form={form} layout="vertical" initialValues={{ status: true }}>
                    <Row gutter={16}>
                        <Col span={isCompact ? 24 : 12}>
                            <Form.Item name="fullName" label="Họ và tên" rules={[{ required: true, message: 'Nhập họ và tên' }]}>
                                <Input placeholder="Nguyễn Văn A" />
                            </Form.Item>
                        </Col>
                        <Col span={isCompact ? 24 : 12}>
                            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ' }]}>
                                <Input placeholder="email@domain.com" />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={isCompact ? 24 : 12}>
                            <Form.Item name="phone" label="Số điện thoại">
                                <Input placeholder="0901234567" />
                            </Form.Item>
                        </Col>
                        <Col span={isCompact ? 24 : 12}>
                            <Form.Item name="address" label="Địa chỉ">
                                <Input placeholder="Địa chỉ" />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={isCompact ? 24 : 12}>
                            <Form.Item name="status" label="Trạng thái" valuePropName="checked">
                                <Switch checkedChildren="Hoạt động" unCheckedChildren="Đã khóa" />
                            </Form.Item>
                        </Col>
                    </Row>
                </Form>
            </Modal>

            <Modal
                title="Import khách hàng từ Excel"
                open={importModalOpen}
                onCancel={() => setImportModalOpen(false)}
                footer={null}
                width={isCompact ? '100%' : 800}
            >
                <div style={{ marginBottom: 16 }}>
                    <Text>Chọn file Excel (.xlsx) có cột: <b>Họ tên</b>, <b>Email</b>, <b>SĐT</b>, <b>Địa chỉ</b>.</Text>
                </div>
                <Upload
                    accept=".xlsx"
                    maxCount={1}
                    beforeUpload={(file) => {
                        const unsafeErr = getUnsafeUploadFilenameError(file.name);
                        if (unsafeErr) {
                            message.error(unsafeErr);
                            return Upload.LIST_IGNORE;
                        }
                        handleImportFile(file);
                        return false;
                    }}
                >
                    <Button icon={<UploadOutlined />}>Chọn file</Button>
                </Upload>
                {importRows.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                        <Text strong>Preview:</Text>
                        <Table
                            dataSource={importRows.map((r, idx) => ({ key: idx, ...r }))}
                            columns={[
                                { title: 'STT', key: 'stt', width: 60, align: 'center', render: (_: any, __: any, index: number) => index + 1 },
                                { title: 'Họ tên', dataIndex: 'fullName' },
                                { title: 'Email', dataIndex: 'email' },
                                { title: 'SĐT', dataIndex: 'phone' },
                                { title: 'Địa chỉ', dataIndex: 'address' },
                            ]}
                            pagination={false}
                            size="small"
                            scroll={{ y: 200 }}
                        />
                    </div>
                )}
                {importErrors.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                        <Text type="danger" strong>Không import được một số dòng:</Text>
                        <ul style={{ marginTop: 8 }}>
                            {importErrors.map((e, idx) => <li key={idx}><Text type="danger">{e}</Text></li>)}
                        </ul>
                    </div>
                )}
                <div style={{ marginTop: 16, textAlign: 'right' }}>
                    <Button onClick={() => setImportModalOpen(false)} style={{ marginRight: 8 }}>Đóng</Button>
                    <Button type="primary" loading={importLoading} onClick={handleImportConfirm} disabled={!importRows.length}>
                        Nhập dữ liệu
                    </Button>
                </div>
            </Modal>
        </div>
    );
};

export default CustomerListPage;
