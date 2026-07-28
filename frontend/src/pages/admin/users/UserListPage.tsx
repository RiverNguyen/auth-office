import React, { useEffect, useState } from 'react';
import {
  Table,
  Button,
  Input,
  Space,
  Modal,
  Avatar,
  Dropdown,
  message,
  Form,
  Descriptions,
  Spin,
  Select,
  Card,
  Pagination,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  UserOutlined,
  MoreOutlined,
  KeyOutlined,
  EyeOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import internalUserService, {
  employeeLookupLabel,
  employeeLookupValue,
} from '@/services/internalUserService';
import type {
  InternalUserDetail,
  InternalUserListItem,
} from '@/services/internalUserService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

type RowUser = InternalUserListItem;

function accountBadge(item: InternalUserListItem) {
  if (item.id == null) {
    return <span className="status-badge inactive">Chưa có TK</span>;
  }
  return <span className="status-badge active">Đã có TK</span>;
}

function resolveEmployeeLabel(
  raw: string | null | undefined,
  labelById: Record<string, string>,
): string {
  if (raw == null || raw === '') return '—';
  const key = String(raw);
  return labelById[key] || key;
}

const UserListPage: React.FC = () => {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
  const isCompact = isMobile || isTablet;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('limit')) || 20;
  const search = searchParams.get('q') || '';
  const sort = (searchParams.get('sort') as 'username' | 'full_name' | 'tel' | 'email' | 'dept_name') || 'full_name';
  const order = (searchParams.get('order') as 'asc' | 'desc') || 'asc';

  const [users, setUsers] = useState<RowUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUser, setResetUser] = useState<InternalUserListItem | null>(null);
  const [resetForm] = Form.useForm();
  const [viewing, setViewing] = useState<InternalUserDetail | null>(null);
  const [employeeLabels, setEmployeeLabels] = useState<Record<string, string>>({});
  const [viewLoading, setViewLoading] = useState(false);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkCount, setBulkCount] = useState(0);
  const [bulkForm] = Form.useForm();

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

  const fetchUsers = async (
    p = page,
    ps = pageSize,
    q = search,
    s = sort,
    o = order,
  ) => {
    try {
      setLoading(true);
      const res = await internalUserService.getUsers({
        page: p,
        per_page: ps,
        search: q || undefined,
        sort: s,
        order: o,
      });

      setUsers(res.items);
      setTotal(res.pagination?.total ?? res.items.length);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        message.error('Bạn không có quyền quản lý tài khoản nội bộ.');
      } else {
        message.error(internalUserService.errorMessage(err, 'Không thể tải danh sách người dùng'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers(page, pageSize, search, sort, order);
  }, [page, pageSize, search, sort, order]);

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

  const openResetPassword = (user: InternalUserListItem) => {
    setResetUser(user);
    resetForm.resetFields();
    setResetOpen(true);
  };

  const collectUsersWithoutAccount = async (): Promise<InternalUserListItem[]> => {
    const without: InternalUserListItem[] = [];
    let pageNo = 1;
    let lastPage = 1;
    const perPage = 100;

    do {
      const res = await internalUserService.getUsers({
        page: pageNo,
        per_page: perPage,
        search: search || undefined,
        sort,
        order,
      });
      for (const item of res.items) {
        if (item.id == null && item.username?.trim()) {
          without.push(item);
        }
      }
      lastPage = res.pagination?.last_page ?? 1;
      pageNo += 1;
    } while (pageNo <= lastPage);

    return without;
  };

  const openBulkCreate = async () => {
    try {
      setBulkLoading(true);
      const without = await collectUsersWithoutAccount();
      if (without.length === 0) {
        message.info(
          search
            ? 'Không có nhân sự nào chưa có tài khoản trong kết quả tìm kiếm.'
            : 'Tất cả nhân sự đã có tài khoản.',
        );
        return;
      }
      setBulkCount(without.length);
      bulkForm.setFieldsValue({
        password: 'Bateco@123',
        language: 'vi',
      });
      setBulkOpen(true);
    } catch (err: unknown) {
      message.error(
        internalUserService.errorMessage(err, 'Không thể tải danh sách chưa có tài khoản'),
      );
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkCreate = async () => {
    try {
      const vals = await bulkForm.validateFields();
      setBulkLoading(true);
      const without = await collectUsersWithoutAccount();
      if (without.length === 0) {
        message.info('Không còn nhân sự chưa có tài khoản.');
        setBulkOpen(false);
        return;
      }

      const password = String(vals.password);
      const language = (vals.language as 'vi' | 'en') || 'vi';
      const batchSize = 20;
      let created = 0;
      const failures: string[] = [];

      for (let i = 0; i < without.length; i += batchSize) {
        const chunk = without.slice(i, i + batchSize);
        try {
          const result = await internalUserService.createUsers(
            chunk.map((u) => ({
              username: u.username.trim(),
              password,
              language,
              can_login_boffice: true,
              can_login_portal: true,
              can_login_supplier: true,
            })),
          );
          created += result.length || chunk.length;
        } catch (err: unknown) {
          // fallback: tạo từng user trong batch nếu API batch fail
          for (const u of chunk) {
            try {
              await internalUserService.createUsers([
                {
                  username: u.username.trim(),
                  password,
                  language,
                  can_login_boffice: true,
                  can_login_portal: true,
                  can_login_supplier: true,
                },
              ]);
              created += 1;
            } catch (oneErr: unknown) {
              failures.push(
                `${u.username}: ${internalUserService.errorMessage(oneErr, 'thất bại')}`,
              );
            }
          }
        }
      }

      setBulkOpen(false);
      if (failures.length === 0) {
        message.success(
          `Đã tạo ${created} tài khoản. User phải đổi mật khẩu khi đăng nhập.`,
        );
      } else {
        Modal.warning({
          title: `Đã tạo ${created}/${without.length} tài khoản`,
          content: (
            <div style={{ maxHeight: 240, overflow: 'auto' }}>
              <p>Một số tài khoản tạo thất bại:</p>
              <ul style={{ paddingLeft: 18, marginBottom: 0 }}>
                {failures.slice(0, 20).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              {failures.length > 20 ? (
                <p>...và {failures.length - 20} lỗi khác</p>
              ) : null}
            </div>
          ),
          centered: true,
          okText: 'Đóng',
        });
      }
      fetchUsers();
    } catch (err: unknown) {
      if ((err as { errorFields?: unknown })?.errorFields) return;
      message.error(
        internalUserService.errorMessage(err, 'Tạo tài khoản hàng loạt thất bại'),
      );
    } finally {
      setBulkLoading(false);
    }
  };

  const handleResetPassword = () => {
    resetForm.validateFields().then(async (vals) => {
      if (resetUser?.id == null) return;
      try {
        await internalUserService.updateUser(resetUser.id, {
          password: vals.newPassword,
        });
        message.success('Đã đổi mật khẩu. User sẽ phải đổi lại khi đăng nhập.');
        setResetOpen(false);
      } catch (err: unknown) {
        message.error(internalUserService.errorMessage(err, 'Đổi mật khẩu thất bại'));
      }
    });
  };

  const handleView = async (user: InternalUserListItem) => {
    if (user.id == null) {
      Modal.info({
        title: user.full_name || user.username,
        content: 'Nhân sự này chưa có tài khoản trên Supplier. Hãy tạo tài khoản trước.',
        okText: 'Tạo tài khoản',
        onOk: () =>
          navigate('/admin/users/create', {
            state: { username: user.username, fullName: user.full_name },
          }),
        cancelText: 'Đóng',
        okCancel: true,
      });
      return;
    }
    try {
      setViewLoading(true);
      setViewing(null);
      const [detail, employees] = await Promise.all([
        internalUserService.getUser(user.id),
        internalUserService.getEmployees(user.id).catch(() => []),
      ]);
      const labels: Record<string, string> = {};
      for (const emp of employees) {
        const value = employeeLookupValue(emp);
        if (value) labels[value] = employeeLookupLabel(emp);
        if (emp.id != null) labels[String(emp.id)] = employeeLookupLabel(emp);
      }
      setEmployeeLabels(labels);
      setViewing(detail);
    } catch (err: unknown) {
      message.error(internalUserService.errorMessage(err, 'Không thể tải chi tiết'));
    } finally {
      setViewLoading(false);
    }
  };

  const handleDelete = (record: InternalUserListItem) => {
    if (record.id == null) return;
    Modal.confirm({
      title: 'Xóa tài khoản nội bộ?',
      content: `Bạn có chắc muốn xóa "${record.full_name || record.username}"? Hành động này không thể hoàn tác.`,
      okText: 'Xóa',
      okType: 'danger',
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await internalUserService.deleteUser(record.id!);
          message.success('Đã xóa tài khoản nội bộ');
          fetchUsers();
        } catch (err: unknown) {
          Modal.error({
            title: 'Không thể xóa',
            content: internalUserService.errorMessage(err, 'Xóa thất bại'),
            centered: true,
            okText: 'Đóng',
          });
        }
      },
    });
  };

  const actionMenuItems = (record: InternalUserListItem) => {
    const hasAccount = record.id != null;
    if (!hasAccount) {
      return [
        {
          key: 'create',
          icon: <PlusOutlined />,
          label: 'Tạo tài khoản',
          onClick: () =>
            navigate('/admin/users/create', {
              state: { username: record.username, fullName: record.full_name },
            }),
        },
      ];
    }
    return [
      {
        key: 'view',
        icon: <EyeOutlined />,
        label: 'Xem chi tiết',
        onClick: () => handleView(record),
      },
      {
        key: 'edit',
        icon: <EditOutlined />,
        label: 'Sửa',
        onClick: () =>
          navigate(`/admin/users/${encodeURIComponent(record.username)}/edit`),
      },
      {
        key: 'reset',
        icon: <KeyOutlined />,
        label: 'Đặt lại mật khẩu',
        onClick: () => openResetPassword(record),
      },
      { type: 'divider' as const },
      {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: 'Xóa',
        danger: true,
        onClick: () => handleDelete(record),
      },
    ];
  };

  const columns: ColumnsType<RowUser> = [
    {
      title: 'STT',
      width: 64,
      align: 'center',
      fixed: 'left',
      render: (_: unknown, __: RowUser, index: number) => (page - 1) * pageSize + index + 1,
    },
    {
      title: 'Tên đăng nhập',
      dataIndex: 'username',
      width: 140,
      fixed: 'left',
      render: (t: string) => (
        <span style={{ color: 'var(--primary)', fontWeight: 700 }}>{t || '—'}</span>
      ),
    },
    {
      title: 'Tên người dùng',
      width: 220,
      render: (_: unknown, r: RowUser) => (
        <Button type="text" style={{ padding: 0, height: 'auto' }} onClick={() => handleView(r)}>
          <Space size={8}>
            <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)', flexShrink: 0 }} />
            <span className="text-clamp-1 font-semibold text-gray-800" title={r.full_name || undefined}>
              {r.full_name || r.username}
            </span>
          </Space>
        </Button>
      ),
    },
    {
      title: 'Email',
      dataIndex: 'email',
      width: 220,
      ellipsis: true,
      render: (v: string | null) => (
        <span className="text-clamp-1" title={v || undefined}>
          {v || '—'}
        </span>
      ),
    },
    {
      title: 'SĐT',
      width: 130,
      dataIndex: 'tel',
      render: (v: string | null) => v || '—',
    },
    {
      title: 'Phòng ban',
      width: 200,
      ellipsis: true,
      render: (_: unknown, r: RowUser) => (
        <span className="text-clamp-1" title={r.dept_name || undefined}>
          {r.dept_name || '—'}
        </span>
      ),
    },
    {
      title: 'Tài khoản',
      width: 120,
      render: (_: unknown, r: RowUser) => accountBadge(r),
    },
    {
      title: 'Thao tác',
      width: 72,
      fixed: 'right',
      align: 'center',
      render: (_: unknown, record: RowUser) => (
        <Dropdown menu={{ items: actionMenuItems(record) }} trigger={['click']}>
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
            placeholder="Tìm kiếm theo tên, email..."
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={handleSearchChange}
            onCompositionStart={() => setIsSearchComposing(true)}
            onCompositionEnd={(e) => {
              const value = e.currentTarget.value;
              setIsSearchComposing(false);
              setSearchInput(value);
              commitSearch(value);
            }}
            style={{ width: isCompact ? '100%' : 280 }}
            allowClear
          />
          <Select
            style={{ width: isCompact ? '100%' : 180 }}
            value={`${sort}:${order}`}
            onChange={(val) => {
              const [s, o] = String(val).split(':');
              updateParams({ sort: s, order: o, page: 1 });
            }}
            options={[
              { value: 'full_name:asc', label: 'Tên A→Z' },
              { value: 'full_name:desc', label: 'Tên Z→A' },
              { value: 'username:asc', label: 'Username A→Z' },
              { value: 'email:asc', label: 'Email A→Z' },
              { value: 'dept_name:asc', label: 'Phòng ban A→Z' },
            ]}
          />
        </Space>
        <Space
          direction={isCompact ? 'vertical' : 'horizontal'}
          style={isCompact ? { width: '100%' } : undefined}
        >
          <Button
            icon={<UserAddOutlined />}
            block={isCompact}
            loading={bulkLoading && !bulkOpen}
            onClick={() => void openBulkCreate()}
          >
            Tạo TK hàng loạt
          </Button>
          <Button
            className="btn-premium-add"
            type="primary"
            icon={<PlusOutlined />}
            block={isCompact}
            onClick={() => navigate('/admin/users/create')}
          >
            Thêm người dùng
          </Button>
        </Space>
      </div>

      <Spin spinning={loading || viewLoading}>
        {isCompact ? (
          <div style={{ padding: '12px 12px 16px' }}>
            {users.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>
                Không có người dùng nào
              </div>
            ) : (
              <>
                {users.map((u) => (
                  <Card key={`${u.username}-${u.id ?? 'none'}`} size="small" style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar size="small" icon={<UserOutlined />} style={{ background: 'var(--primary)', flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 800, color: 'var(--gray-800)' }} className="text-clamp-1">
                              {u.full_name || u.username}
                            </div>
                            <div style={{ color: 'var(--gray-500)', fontSize: 12 }} className="text-clamp-1">
                              {u.email || '—'}
                            </div>
                          </div>
                        </div>
                        <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 13 }}>
                          Username:{' '}
                          <span style={{ color: 'var(--gray-800)', fontWeight: 700 }}>{u.username}</span>
                        </div>
                        <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                          {u.dept_name || '—'} • {u.tel || '—'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                        {accountBadge(u)}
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
            dataSource={users}
            rowKey={(r) => `${r.username}-${r.id ?? 'none'}`}
            size="middle"
            sticky
            pagination={{
              current: page,
              pageSize,
              total,
              size: 'default',
              onChange: (p, ps) => updateParams({ page: p, limit: ps }),
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '30', '50', '100'],
              showQuickJumper: true,
              showTotal: (t) => `Tổng ${t} người dùng`,
            }}
            className="responsive-table"
            scroll={{ x: 1100, y: 'calc(100vh - 280px)' }}
          />
        )}
      </Spin>

      <Modal
        title="Tạo tài khoản hàng loạt"
        open={bulkOpen}
        onOk={() => void handleBulkCreate()}
        onCancel={() => setBulkOpen(false)}
        okText={`Tạo ${bulkCount} tài khoản`}
        cancelText="Hủy"
        confirmLoading={bulkLoading}
        width={480}
        destroyOnClose
      >
        <p style={{ marginBottom: 12 }}>
          Sẽ tạo tài khoản Supplier cho{' '}
          <strong>{bulkCount}</strong> nhân sự đang{' '}
          <span className="status-badge inactive">Chưa có TK</span>
          {search ? ' trong kết quả tìm kiếm hiện tại' : ''}.
        </p>
        <p style={{ marginBottom: 16, color: 'var(--gray-500)', fontSize: 13 }}>
          Tất cả dùng chung mật khẩu tạm bên dưới. User phải đổi mật khẩu khi đăng nhập lần đầu.
        </p>
        <Form form={bulkForm} layout="vertical">
          <Form.Item
            name="password"
            label="Mật khẩu tạm"
            rules={[
              { required: true, message: 'Nhập mật khẩu tạm' },
              { min: 6, message: 'Tối thiểu 6 ký tự' },
            ]}
          >
            <Input.Password placeholder="Tối thiểu 6 ký tự" />
          </Form.Item>
          <Form.Item
            name="language"
            label="Ngôn ngữ"
            rules={[{ required: true, message: 'Chọn ngôn ngữ' }]}
          >
            <Select
              options={[
                { value: 'vi', label: 'Tiếng Việt' },
                { value: 'en', label: 'English' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={resetUser ? `Đặt lại mật khẩu — ${resetUser.full_name || resetUser.username}` : ''}
        open={resetOpen}
        onOk={handleResetPassword}
        onCancel={() => setResetOpen(false)}
        okText="Đặt lại mật khẩu"
        cancelText="Hủy"
        width={440}
      >
        <Form form={resetForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            name="newPassword"
            label="Mật khẩu mới"
            rules={[
              { required: true, message: 'Nhập mật khẩu mới' },
              { min: 6, message: 'Tối thiểu 6 ký tự' },
            ]}
          >
            <Input.Password placeholder="Tối thiểu 6 ký tự" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="Xác nhận mật khẩu"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'Xác nhận mật khẩu' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                  return Promise.reject(new Error('Mật khẩu không khớp'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="Nhập lại mật khẩu mới" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={viewing ? `Chi tiết — ${viewing.profile?.name || viewing.username}` : 'Chi tiết người dùng'}
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={
          viewing
            ? [
                <Button key="edit" type="primary" onClick={() => navigate(`/admin/users/${encodeURIComponent(viewing.username)}/edit`)}>
                  Sửa
                </Button>,
                <Button key="close" onClick={() => setViewing(null)}>
                  Đóng
                </Button>,
              ]
            : null
        }
        width={720}
      >
        {viewing && (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="Username">{viewing.username}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <span className={`status-badge ${viewing.status === 'active' ? 'active' : 'inactive'}`}>
                {viewing.status === 'active' ? 'Hoạt động' : 'Ngừng hoạt động'}
              </span>
            </Descriptions.Item>
            <Descriptions.Item label="Họ và tên" span={2}>
              {viewing.profile?.name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Email">{viewing.profile?.email || '—'}</Descriptions.Item>
            <Descriptions.Item label="SĐT">{viewing.profile?.tel || '—'}</Descriptions.Item>
            <Descriptions.Item label="Vai trò">{viewing.role?.name || '—'}</Descriptions.Item>
            <Descriptions.Item label="Ngôn ngữ">{viewing.language || '—'}</Descriptions.Item>
            <Descriptions.Item label="Phòng ban">
              {viewing.profile?.dept_name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Chức danh">
              {viewing.profile?.job_position_name || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Giới tính">
              {(() => {
                const g = String(viewing.profile?.gender ?? '').trim().toLowerCase();
                if (g === '1' || g === 'male' || g === 'nam') return 'Nam';
                if (g === '2' || g === 'female' || g === 'nữ' || g === 'nu') return 'Nữ';
                if (g === '0' || g === '3' || g === 'other' || g === 'khác' || g === 'khac') return 'Khác';
                return viewing.profile?.gender || '—';
              })()}
            </Descriptions.Item>
            <Descriptions.Item label="QL trực tiếp">
              {resolveEmployeeLabel(viewing.profile?.employee_id_qltt, employeeLabels)}
            </Descriptions.Item>
            <Descriptions.Item label="QL gián tiếp">
              {resolveEmployeeLabel(viewing.profile?.employee_id_qlgt, employeeLabels)}
            </Descriptions.Item>
            <Descriptions.Item label="Đổi MK bắt buộc" span={2}>
              {viewing.must_change_password ? 'Có' : 'Không'}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default UserListPage;
