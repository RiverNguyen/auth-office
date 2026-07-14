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
  LockOutlined,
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
import userService from '@/services/userService';
import type { BackendUser } from '@/services/userService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

type RowUser = InternalUserListItem & {
  local?: BackendUser | null;
  supplierStatus?: string | null;
  language?: string | null;
  mustChangePassword?: boolean | null;
};

function accountBadge(item: InternalUserListItem) {
  if (item.id == null) {
    return <span className="status-badge inactive">Chưa có TK</span>;
  }
  return <span className="status-badge active">Đã có TK</span>;
}

function renderUserStatus(status?: string | null) {
  if (!status) return '—';
  if (status === 'active') return 'Hoạt động';
  if (status === 'locked') return 'Đã khóa';
  if (status === 'inactive') return 'Ngừng hoạt động';
  return status;
}

function statusBadgeClass(status?: string | null) {
  if (status === 'active') return 'active';
  if (status === 'locked') return 'locked';
  if (status === 'inactive') return 'inactive';
  return 'inactive';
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
  const [localByUsername, setLocalByUsername] = useState<Record<string, BackendUser>>({});
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUser, setResetUser] = useState<InternalUserListItem | null>(null);
  const [resetForm] = Form.useForm();
  const [viewing, setViewing] = useState<InternalUserDetail | null>(null);
  const [employeeLabels, setEmployeeLabels] = useState<Record<string, string>>({});
  const [viewLoading, setViewLoading] = useState(false);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);

  useEffect(() => {
    userService
      .getUsers({ page: 1, limit: 2000 })
      .then((res) => {
        const map: Record<string, BackendUser> = {};
        for (const u of res.data) {
          const key = String(u.username || '').trim().toLowerCase();
          if (key) map[key] = u;
        }
        setLocalByUsername(map);
      })
      .catch(() => {
        /* danh sách vẫn dùng được khi không tải được user B-Office */
      });
  }, []);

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
    localMap = localByUsername,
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

      setUsers(
        res.items.map((item) => ({
          ...item,
          local: localMap[String(item.username || '').trim().toLowerCase()] ?? null,
        })),
      );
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
    fetchUsers(page, pageSize, search, sort, order, localByUsername);
  }, [page, pageSize, search, sort, order, localByUsername]);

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

  const handleToggleStatus = async (user: InternalUserListItem, detail?: InternalUserDetail) => {
    if (user.id == null) return;
    try {
      let current = detail;
      if (!current) {
        current = await internalUserService.getUser(user.id);
      }
      const next = current.status === 'active' ? 'inactive' : 'active';
      await internalUserService.updateUser(user.id, { status: next });
      message.success(next === 'active' ? 'Đã kích hoạt tài khoản' : 'Đã ngưng hoạt động tài khoản');
      fetchUsers();
    } catch (err: unknown) {
      message.error(internalUserService.errorMessage(err, 'Thao tác thất bại'));
    }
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
          label: 'Tạo tài khoản Supplier',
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
        key: 'lock',
        icon: <LockOutlined />,
        label: 'Đổi trạng thái active/inactive',
        onClick: () => handleToggleStatus(record),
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
      title: 'Chức danh',
      width: 180,
      ellipsis: true,
      render: (_: unknown, r: RowUser) => {
        const name = r.local?.Position?.name ?? r.local?.bravoJobTitleName;
        return (
          <span className="text-clamp-1" title={name || undefined}>
            {name || '—'}
          </span>
        );
      },
    },
    {
      title: 'Vai trò',
      width: 160,
      ellipsis: true,
      render: (_: unknown, r: RowUser) => (
        <span className="text-clamp-1" title={r.local?.Role?.name || undefined}>
          {r.local?.Role?.name || '—'}
        </span>
      ),
    },
    {
      title: 'Mã NV',
      width: 110,
      render: (_: unknown, r: RowUser) => (
        <span style={{ fontWeight: 600, color: 'var(--gray-700)' }}>
          {r.local?.employeeCode || '—'}
        </span>
      ),
    },
    {
      title: 'Trạng thái',
      width: 140,
      render: (_: unknown, r: RowUser) => {
        const status = r.local?.status;
        if (!status) return <span>—</span>;
        return (
          <span className={`status-badge ${statusBadgeClass(status)}`}>
            {renderUserStatus(status)}
          </span>
        );
      },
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
        <Button
          className="btn-premium-add"
          type="primary"
          icon={<PlusOutlined />}
          block={isCompact}
          onClick={() => navigate('/admin/users/create')}
        >
          Thêm người dùng
        </Button>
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
                        <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                          {(u.local?.Role?.name || '—') + ' • ' + (u.local?.Position?.name || u.local?.bravoJobTitleName || '—')}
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
            scroll={{ x: 1600, y: 'calc(100vh - 280px)' }}
          />
        )}
      </Spin>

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
