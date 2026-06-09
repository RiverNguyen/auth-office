import React, { useEffect, useState } from 'react';
import { Table, Button, Input, Space, Modal, Avatar, Dropdown, message, Form, Descriptions, Spin, Select, Card, Pagination } from 'antd';
import { PlusOutlined, SearchOutlined, DownloadOutlined, LockOutlined, UnlockOutlined, EditOutlined, DeleteOutlined, UserOutlined, MoreOutlined, KeyOutlined, EyeOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import userService from '../../../services/userService';
import type { BackendUser } from '../../../services/userService';
import apiClient from '../../../services/apiClient';
import { useMediaQuery } from '@/hooks/useMediaQuery';

function renderUserStatus(status: string) {
    if (status === 'active') return 'Hoạt động';
    if (status === 'locked') return 'Đã khóa';
    return 'Ngừng hoạt động';
}

function statusBadgeClass(status: string) {
    if (status === 'active') return 'active';
    if (status === 'locked') return 'locked';
    return 'inactive';
}

function formatDepartmentDisplay(user: BackendUser): string {
    if (user.bravoDepartmentNames?.length) {
        return user.bravoDepartmentNames.join(', ');
    }
    return user.Department?.name ?? '—';
}

const UserListPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    
    // URL state
    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;
    const search = searchParams.get('q') || '';
    const positionId = searchParams.get('pos') ? Number(searchParams.get('pos')) : undefined;

    const [users, setUsers] = useState<BackendUser[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [positions, setPositions] = useState<{ id: number; name: string; code?: string }[]>([]);
    const [resetOpen, setResetOpen] = useState(false);
    const [resetUser, setResetUser] = useState<BackendUser | null>(null);
    const [resetForm] = Form.useForm();
    const [viewing, setViewing] = useState<BackendUser | null>(null);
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

    // Load positions for filter
    useEffect(() => {
        apiClient.get('/api/v1/positions').then(r => {
            setPositions(r.data?.data ?? r.data ?? []);
        }).catch(() => message.error('Không thể tải chức danh'));
    }, []);

    const fetchUsers = async (p = page, ps = pageSize, q = search, posId = positionId) => {
        try {
            setLoading(true);
            const res = await userService.getUsers({ 
                page: p, 
                limit: ps, 
                search: q || undefined,
                positionId: posId
            });
            setUsers(res.data);
            // Nếu backend không trả đúng total, fallback theo số bản ghi
            setTotal(res.metadata?.total && res.metadata.total > 0 ? res.metadata.total : res.data.length);
        } catch {
            message.error('Kh\u00f4ng th\u1ec3 t\u1ea3i danh s\u00e1ch ng\u01b0\u1eddi d\u00f9ng');
        } finally {
            setLoading(false);
        }
    };

    // Main fetch effect
    useEffect(() => {
        fetchUsers(page, pageSize, search, positionId);
    }, [page, pageSize, search, positionId]);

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

    // Cleanup: Remove the old initial fetch as the debounce effect will handle it

    const openResetPassword = (user: BackendUser) => {
        setResetUser(user);
        resetForm.resetFields();
        setResetOpen(true);
    };

    const handleResetPassword = () => {
        resetForm.validateFields().then(async (vals) => {
            try {
                await userService.resetPassword(resetUser!.id, vals.newPassword);
                message.success('\u0110\u00e3 \u0111\u1ed5i m\u1eadt kh\u1ea9u th\u00e0nh c\u00f4ng');
                setResetOpen(false);
            } catch {
                message.error('\u0110\u1ed5i m\u1eadt kh\u1ea9u th\u1ea5t b\u1ea1i');
            }
        });
    };

    const handleToggleLock = async (user: BackendUser) => {
        try {
            if (user.status === 'locked' || user.status === 'inactive') {
                await userService.unlockUser(user.id);
                message.success('Đã mở khóa tài khoản');
            } else {
                await userService.lockUser(user.id);
                message.success('Đã khóa tài khoản');
            }
            fetchUsers();
        } catch {
            message.error('Thao tác thất bại');
        }
    };

    const handleDelete = (record: BackendUser) => {
        Modal.confirm({
            title: 'Xóa người dùng?',
            content: `Bạn có chắc muốn xóa "${record.fullName}"? Hành động này không thể hoàn tác.`,
            okText: 'Xóa',
            okType: 'danger',
            cancelText: 'Hủy',
            onOk: async () => {
                try {
                    await userService.deleteUser(record.id);
                    message.success('Đã xóa người dùng');
                    fetchUsers();
                } catch (err: any) {
                    const msg = err.response?.data?.message || 'Xóa thất bại';
                    Modal.error({
                        title: 'Không thể xóa',
                        content: msg,
                        centered: true,
                        okText: 'Đóng',
                    });
                }
            },
        });
    };

    const actionMenuItems = (record: BackendUser) => {
        const canManage = record.hasLocalAccount !== false && record.id > 0;
        return [
        { key: 'view', icon: <EyeOutlined />, label: 'Xem chi tiết', onClick: () => setViewing(record) },
        ...(canManage ? [
        { key: 'edit', icon: <EditOutlined />, label: 'Sửa', onClick: () => navigate(`/admin/users/${record.id}/edit`) },
        {
            key: 'lock',
            icon: record.status === 'locked' ? <UnlockOutlined /> : <LockOutlined />,
            label: record.status === 'locked' ? 'Mở khóa' : 'Khóa tài khoản',
            onClick: () => handleToggleLock(record),
        },
        { key: 'reset', icon: <KeyOutlined />, label: 'Đổi mật khẩu', onClick: () => openResetPassword(record) },
        { type: 'divider' as const },
        {
            key: 'delete',
            icon: <DeleteOutlined />,
            label: record.status === 'active' ? 'Xóa (Chỉ dành cho TK khóa/ngưng HD)' : 'Xóa',
            danger: true,
            disabled: record.status === 'active',
            onClick: () => handleDelete(record),
        },
        ] : [
            { key: 'bravo-only', label: 'Chưa có tài khoản E-Office', disabled: true },
        ]),
    ];};

    const columns = [
        {
            title: 'Mã NV', dataIndex: 'employeeCode', width: 100,
            render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{t || '—'}</code>,
        },
        {
            title: 'Tên người dùng',
            width: 200,
            render: (_: unknown, r: BackendUser) => (
                <Button type="text" style={{ padding: 0, height: 'auto' }} onClick={() => setViewing(r)}>
                    <Space size={8}>
                        <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)', flexShrink: 0 }} />
                        <span className="text-clamp-1 font-semibold text-gray-800" title={r.fullName}>{r.fullName}</span>
                    </Space>
                </Button>
            ),
        },
        { title: 'Email', dataIndex: 'email', render: (v: string) => <span className="text-clamp-1" title={v}>{v || '—'}</span> },
        { title: 'Phòng ban', width: 150, render: (_: unknown, r: BackendUser) => <span className="text-clamp-1">{formatDepartmentDisplay(r)}</span> },
        {
            title: 'Chức danh', width: 160,
            render: (_: unknown, r: BackendUser) => {
                const name = r.Position?.name ?? r.bravoJobTitleName;
                const code = r.Position?.code;
                if (!name) return <span>—</span>;
                return (
                    <span className="text-clamp-1" title={name}>
                        {code ? <><code className="code-primary">{code}</code>{' — '}</> : null}
                        {name}
                    </span>
                );
            },
        },
        {
            title: 'Trạng thái', dataIndex: 'status', width: 125,
            render: (v: string) => (
                <span className={`status-badge ${statusBadgeClass(v)}`}>
                    {renderUserStatus(v)}
                </span>
            ),
        },
        {
            title: '', width: 50,
            render: (_: unknown, record: BackendUser) => (
                <Dropdown menu={{
                    items: actionMenuItems(record),
                }} trigger={['click']}>
                    <Button type="text" icon={<MoreOutlined />} />
                </Dropdown>
            ),
        },
    ];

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
                <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                    <Input
                        placeholder="Tìm kiếm theo tên, email,..."
                        prefix={<SearchOutlined />}
                        value={searchInput}
                        onChange={handleSearchChange}
                        onCompositionStart={handleSearchCompositionStart}
                        onCompositionEnd={handleSearchCompositionEnd}
                        style={{ width: isCompact ? '100%' : 260 }}
                        allowClear
                    />
                    <Select
                        placeholder="Lọc theo chức danh"
                        style={{ width: isCompact ? '100%' : 180 }}
                        allowClear
                        value={positionId}
                        onChange={(val) => {
                            updateParams({ pos: val, page: 1 });
                        }}
                        options={positions.map(p => ({
                            value: p.id,
                            label: p.code ? `${p.code} — ${p.name}` : p.name,
                        }))}
                    />
                </Space>
                <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                    <Button 
                        size="middle" 
                        icon={<DownloadOutlined />} 
                        block={isCompact}
                        onClick={async () => {
                            try {
                                const blob = await userService.exportUsers();
                                const { saveAs } = await import('file-saver');
                                saveAs(blob, `Danh_sach_nguoi_dung_${Date.now()}.xlsx`);
                                message.success('Đã xuất file Excel');
                            } catch (error) {
                                message.error('Xuất Excel thất bại');
                            }
                        }}
                    >
                        Xuất Excel
                    </Button>
                    <Button
                        size="middle"
                        block={isCompact}
                        onClick={async () => {
                            const hide = message.loading('Đang đồng bộ tài khoản Bravo...', 0);
                            try {
                                const res = await userService.syncBravoAccounts();
                                hide();
                                const skipped = res?.data?.skipped ?? 0;
                                message.success(`${res.message}${skipped ? ` (${skipped} dòng bỏ qua)` : ''}`);
                                fetchUsers();
                            } catch (error: any) {
                                hide();
                                message.error(error.response?.data?.message || 'Đồng bộ tài khoản Bravo thất bại');
                            }
                        }}
                    >
                        Đồng bộ Bravo
                    </Button>
                    <Button
                        size="middle"
                        icon={<PlusOutlined />}
                        block={isCompact}
                        onClick={() => {
                                    Modal.info({
                                        title: 'Hướng dẫn nhập Excel',
                                        width: 700,
                                        maskClosable: true,
                                        content: (
                                            <div style={{ marginTop: 12 }}>
                                                <p>File Excel của bạn cần có các cột theo thứ tự sau:</p>
                                                <ul style={{ paddingLeft: 20 }}>
                                                    <li><b>Cột 1: Mã NV*</b> (Ví dụ: NV001)</li>
                                                    <li><b>Cột 2: Họ và tên*</b> (Ví dụ: Nguyễn Văn A)</li>
                                                    <li><b>Cột 3: Tên đăng nhập*</b> (Ví dụ: nvana)</li>
                                                    <li><b>Cột 4: Email*</b> (Ví dụ: nvana@bateco.vn)</li>
                                                    <li><b>Cột 5: ID Phòng ban</b> (Lấy từ Quản lý phòng ban)</li>
                                                    <li><b>Cột 6: ID Chức danh</b> (Lấy từ Quản lý chức danh)</li>
                                                    <li><b>Cột 7: ID Vai trò*</b> (Lấy từ Quản lý vai trò)</li>
                                                    <li><b>Cột 8: Số điện thoại</b></li>
                                                </ul>
                                                <p style={{ color: '#64748b', fontSize: 12, marginTop: 12 }}>
                                                    <i>* Các trường có dấu sao là bắt buộc. Mật khẩu mặc định sau khi nhập là <b>123456</b>.</i>
                                                </p>
                                            </div>
                                        ),
                                        okText: 'Chọn file để nhập',
                                        onOk: () => {
                                            const input = document.createElement('input');
                                            input.type = 'file';
                                            input.accept = '.xlsx';
                                            input.onchange = async (e: any) => {
                                                const file = e.target.files[0];
                                                if (!file) return;
                                                const hide = message.loading('Đang xử lý file...', 0);
                                                try {
                                                    const res = await userService.importUsers(file);
                                                    hide();
                                                    Modal.success({
                                                        title: 'Kết quả nhập dữ liệu',
                                                        content: (
                                                            <div>
                                                                <p>{res.message}</p>
                                                                {res.data.errors.length > 0 && (
                                                                    <div style={{ maxHeight: 200, overflowY: 'auto', marginTop: 10, padding: 10, background: '#f8fafc', borderRadius: 8 }}>
                                                                        {res.data.errors.map((err: string, idx: number) => (
                                                                            <div key={idx} style={{ fontSize: 12, color: '#ef4444', marginBottom: 4 }}>• {err}</div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ),
                                                        onOk: () => fetchUsers(),
                                                    });
                                                } catch (error) {
                                                    hide();
                                                    message.error('Nhập Excel thất bại');
                                                }
                                            };
                                            input.click();
                                        }
                                    });
                        }}
                    >
                        Nhập Excel
                    </Button>
                    <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} block={isCompact} onClick={() => navigate('/admin/users/create')}>
                        Thêm người dùng
                    </Button>
                </Space>
            </div>
            <Spin spinning={loading}>
                {isCompact ? (
                    <div style={{ padding: '12px 12px 16px' }}>
                        {users.length === 0 ? (
                            <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>
                                Không có người dùng nào
                            </div>
                        ) : (
                            <>
                                {users.map((u) => (
                                    <Card key={u.id} size="small" style={{ marginBottom: 12 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                    <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)', flexShrink: 0 }} />
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ fontWeight: 800, color: 'var(--gray-800)' }} className="text-clamp-1">
                                                            {u.fullName}
                                                        </div>
                                                        <div style={{ color: 'var(--gray-500)', fontSize: 12 }} className="text-clamp-1">
                                                            {u.email}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 13 }}>
                                                    Mã NV: <span style={{ color: 'var(--gray-800)', fontWeight: 700 }}>{u.employeeCode || '—'}</span>
                                                </div>
                                                <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                                                    {formatDepartmentDisplay(u)} • {u.Position?.name ?? '—'}
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                                                <span className={`status-badge ${statusBadgeClass(u.status)}`}>
                                                    {renderUserStatus(u.status)}
                                                </span>
                                                <Dropdown menu={{ items: actionMenuItems(u) }} trigger={['click']}>
                                                    <Button type="text" icon={<MoreOutlined />} aria-label="Thao tác" />
                                                </Dropdown>
                                            </div>
                                        </div>
                                    </Card>
                                ))}
                                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                                    <Pagination
                                        current={page}
                                        pageSize={pageSize}
                                        total={total}
                                        onChange={(p, ps) => {
                                            updateParams({ page: p, limit: ps });
                                        }}
                                        showSizeChanger
                                    />
                                </div>
                            </>
                        )}
                    </div>
                ) : (
                    <Table
                        columns={columns}
                        dataSource={users}
                        rowKey={(r) => String(r.id)}
                        pagination={{
                            current: page,
                            pageSize,
                            total,
                            size: 'small',
                            onChange: (p, ps) => {
                                updateParams({ page: p, limit: ps });
                            },
                            showSizeChanger: true,
                            pageSizeOptions: ['5', '10', '15', '20', '50'],
                            showQuickJumper: true,
                        }}
                        className="responsive-table"
                        scroll={{ x: 'max-content', y: 400 }}
                    />
                )}
            </Spin>

            <Modal
                title={resetUser ? `Đổi mật khẩu — ${resetUser.fullName}` : ''}
                open={resetOpen}
                onOk={handleResetPassword}
                onCancel={() => setResetOpen(false)}
                okText="Đổi mật khẩu"
                cancelText="Hủy"
                width={440}
            >
                <Form form={resetForm} layout="vertical" style={{ marginTop: 12 }}>
                    <Form.Item name="newPassword" label="Mật khẩu mới"
                        rules={[{ required: true, message: 'Nh\u1eadp m\u1eadt kh\u1ea9u m\u1edbi' }, { min: 6, message: 'T\u1ed1i thi\u1ec3u 6 k\u00fd t\u1ef1' }]}>
                        <Input.Password placeholder="Tối thiểu 6 ký tự" />
                    </Form.Item>
                    <Form.Item name="confirmPassword" label="Xác nhận mật khẩu"
                        dependencies={['newPassword']}
                        rules={[
                            { required: true, message: 'X\u00e1c nh\u1eadn m\u1eadt kh\u1ea9u' },
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                                    return Promise.reject(new Error('M\u1eadt kh\u1ea9u kh\u00f4ng kh\u1edbp'));
                                },
                            }),
                        ]}
                    >
                        <Input.Password placeholder="Nhập lại mật khẩu mới" />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                title={viewing ? `Chi tiết người dùng — ${viewing.fullName}` : ''}
                open={!!viewing}
                onCancel={() => setViewing(null)}
                footer={null}
                width={760}
            >
                {viewing && (
                    <Descriptions column={2} bordered size="small">
                        <Descriptions.Item label="Mã NV">
                            <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{viewing.employeeCode || '—'}</code>
                        </Descriptions.Item>
                        <Descriptions.Item label="Tên hiển thị">{viewing.displayName || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Họ và tên" span={2}>{viewing.fullName}</Descriptions.Item>

                        <Descriptions.Item label="Điện thoại">{viewing.phone || '—'}</Descriptions.Item>
                        <Descriptions.Item label="SĐT nhắn tin">{viewing.notificationPhone || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Email" span={2}>{viewing.email}</Descriptions.Item>

                        <Descriptions.Item label="Phòng ban">{viewing ? formatDepartmentDisplay(viewing) : '—'}</Descriptions.Item>
                        <Descriptions.Item label="Chức danh">{viewing.Position?.name || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Trạng thái" span={2}>
                            <span className={`status-badge ${statusBadgeClass(viewing.status)}`}>
                                {renderUserStatus(viewing.status)}
                            </span>
                        </Descriptions.Item>

                        <Descriptions.Item label="Tên truy cập">{viewing.username}</Descriptions.Item>
                        <Descriptions.Item label="Ngày sinh">
                            {viewing.birthDate ? new Date(viewing.birthDate).toLocaleDateString('vi-VN') : '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="Quê quán" span={2}>{viewing.hometown || '—'}</Descriptions.Item>

                        <Descriptions.Item label="Ngày vào làm">
                            {viewing.joinDate ? new Date(viewing.joinDate).toLocaleDateString('vi-VN') : '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="Ngày tạo">
                            {viewing.createdAt ? new Date(viewing.createdAt).toLocaleDateString('vi-VN') : '—'}
                        </Descriptions.Item>

                        <Descriptions.Item label="USB token">{viewing.usbTokenCode || '—'}</Descriptions.Item>
                        <Descriptions.Item label="SĐT ký CA">{viewing.caPhone || '—'}</Descriptions.Item>
                        <Descriptions.Item label="Chứng thư số" span={2}>
                            {viewing.certActivated ? 'Đã kích hoạt' : 'Chưa kích hoạt'}
                        </Descriptions.Item>
                    </Descriptions>
                )}
            </Modal>
        </div>
    );
};

export default UserListPage;
