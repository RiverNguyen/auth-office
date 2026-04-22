import React, { useEffect, useMemo, useState } from 'react';
import { Form, Input, Select, Switch, Button, Row, Col, message, Spin, DatePicker, Modal } from 'antd';
import { SaveOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import userService from '../../../services/userService';
import type { CreateUserPayload, UpdateUserPayload } from '../../../services/userService';
import apiClient from '../../../services/apiClient';
import { useMediaQuery } from '@/hooks/useMediaQuery';

interface SelectOption { value: number; label: string }
interface PositionOption extends SelectOption { code?: string; level?: number; rawName?: string }
interface RoleOption extends SelectOption { code?: string }

const UserFormPage: React.FC<{ isEdit?: boolean }> = ({ isEdit = false }) => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const [form] = Form.useForm();
    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(isEdit);
    const [departments, setDepartments] = useState<SelectOption[]>([]);
    const [positions, setPositions] = useState<PositionOption[]>([]);
    const [roles, setRoles] = useState<RoleOption[]>([]);
    const roleIdWatch = Form.useWatch('roleId', form);

    // Load dropdowns
    useEffect(() => {
        Promise.all([
            apiClient.get('/api/v1/departments').then(r => {
                const list: { id: number; name: string }[] = r.data?.data ?? r.data ?? [];
                setDepartments(list.map(d => ({ value: d.id, label: d.name })));
            }),
            apiClient.get('/api/v1/positions').then(r => {
                const list: { id: number; name: string; code?: string; level?: number }[] = r.data?.data ?? r.data ?? [];
                setPositions(list.map(p => ({
                    value: p.id,
                    label: p.name,
                    code: p.code,
                    level: Number(p.level ?? 0),
                    rawName: p.name,
                })));
            }),
            apiClient.get('/api/v1/roles').then(r => {
                const list: { id: number; name: string; code?: string }[] = r.data?.data ?? r.data ?? [];
                setRoles(list.map(ro => ({ value: ro.id, label: ro.name, code: ro.code })));
            }),
        ]).catch(() => message.error('Không thể tải dữ liệu danh mục'));
    }, []);

    const filteredPositions = useMemo(() => {
        const selectedRole = roles.find((r) => Number(r.value) === Number(roleIdWatch));
        const roleCode = String(selectedRole?.code ?? '').toUpperCase();
        const roleName = String(selectedRole?.label ?? '').toLowerCase();
        const isRole = {
            admin: roleCode === 'ROLE_ADMIN' || roleName.includes('quản trị'),
            employee: roleCode === 'ROLE_EMPLOYEE' || roleName.includes('nhân viên'),
            manager: roleCode === 'ROLE_MANAGER' || roleName.includes('trưởng phòng'),
            director: roleCode === 'ROLE_DIRECTOR' || roleName.includes('lãnh đạo'),
            secretary: roleCode === 'ROLE_SECRETARY' || roleName.includes('văn thư'),
            customer: roleCode === 'ROLE_CUSTOMER' || roleName.includes('người dùng ngoài'),
        };

        const isSecretaryPosition = (p: PositionOption) =>
            String(p.code ?? '').toUpperCase() === 'POS_VT' ||
            /văn thư|van thu/i.test(String(p.rawName ?? p.label ?? ''));

        return positions.filter((p) => {
            const level = Number(p.level ?? 0);

            if (isRole.admin) return true;
            if (isRole.customer) return false;
            if (isRole.secretary) return isSecretaryPosition(p);
            if (isRole.employee) return level <= 2 && !isSecretaryPosition(p);
            if (isRole.manager) return level === 3;
            if (isRole.director) return level > 3;
            return true;
        });
    }, [positions, roles, roleIdWatch]);

    const selectedRole = useMemo(
        () => roles.find((r) => Number(r.value) === Number(roleIdWatch)),
        [roles, roleIdWatch],
    );
    const selectedRoleCode = String(selectedRole?.code ?? '').toUpperCase();
    const selectedRoleName = String(selectedRole?.label ?? '').toLowerCase();
    const isExternalRole =
        selectedRoleCode === 'ROLE_CUSTOMER' || selectedRoleName.includes('người dùng ngoài');

    useEffect(() => {
        const currentPositionId = form.getFieldValue('positionId');
        if (!currentPositionId) return;
        const stillValid = filteredPositions.some((p) => p.value === currentPositionId);
        if (!stillValid) {
            form.setFieldValue('positionId', undefined);
        }
    }, [filteredPositions, form]);

    // Load user data in edit mode
    useEffect(() => {
        if (!isEdit || !id) return;
        userService.getUser(Number(id))
            .then(user => {
                // Nếu seed mới đã retire các phòng ban cũ thì user có thể vẫn đang trỏ tới departmentId
                // không nằm trong danh sách `/api/v1/departments` (endpoint chỉ trả `status=active`).
                // AntD Select sẽ hiển thị value (số) khi không tìm thấy option tương ứng.
                if (user.Department?.id && user.Department?.name) {
                    setDepartments(prev => {
                        if (prev.some(d => d.value === user.Department!.id)) return prev;
                        return [...prev, { value: user.Department!.id, label: user.Department!.name }];
                    });
                }
                if (user.Position?.id && user.Position?.name) {
                    setPositions(prev => {
                        if (prev.some(p => p.value === user.Position!.id)) return prev;
                        return [...prev, { value: user.Position!.id, label: user.Position!.name }];
                    });
                }
                if (user.Role?.id && user.Role?.name) {
                    setRoles(prev => {
                        if (prev.some(r => r.value === user.Role!.id)) return prev;
                        return [...prev, { value: user.Role!.id, label: user.Role!.name }];
                    });
                }

                form.setFieldsValue({
                    fullName: user.fullName,
                    displayName: user.displayName,
                    email: user.email,
                    phone: user.phone,
                    employeeCode: user.employeeCode,
                    username: user.username,
                    departmentId: user.Department?.id,
                    positionId: user.Position?.id,
                    roleId: user.Role?.id,
                    isActive: user.status === 'active',
                    birthDate: user.birthDate ? dayjs(user.birthDate) : undefined,
                    hometown: user.hometown,
                    joinDate: user.joinDate ? dayjs(user.joinDate) : undefined,
                    notificationPhone: user.notificationPhone,
                    usbTokenCode: user.usbTokenCode,
                    caPhone: user.caPhone,
                    certActivated: user.certActivated ?? false,
                });
            })
            .catch(() => message.error('Không thể tải thông tin người dùng'))
            .finally(() => setLoading(false));
    }, [isEdit, id, form]);

    const onFinish = async (values: Record<string, unknown>) => {
        setSubmitting(true);
        try {
            if (isEdit && id) {
                const payload: UpdateUserPayload = {
                    fullName: values.fullName as string,
                    displayName: values.displayName as string,
                    email: values.email as string,
                    phone: values.phone as string,
                    departmentId: (values.departmentId === undefined ? null : values.departmentId) as number | null,
                    positionId: (values.positionId === undefined ? null : values.positionId) as number | null,
                    roleId: values.roleId as number,
                    status: (values.isActive ? 'active' : 'inactive') as 'active' | 'inactive',
                    birthDate: values.birthDate ? (values.birthDate as Dayjs).format('YYYY-MM-DD') : undefined,
                    hometown: values.hometown as string | undefined,
                    joinDate: values.joinDate ? (values.joinDate as Dayjs).format('YYYY-MM-DD') : undefined,
                    notificationPhone: values.notificationPhone as string | undefined,
                    usbTokenCode: values.usbTokenCode as string | undefined,
                    caPhone: values.caPhone as string | undefined,
                    certActivated: values.certActivated as boolean | undefined,
                };
                await userService.updateUser(Number(id), payload);
                message.success('Cập nhật người dùng thành công');
            } else {
                const payload: CreateUserPayload = {
                    employeeCode: values.employeeCode as string,
                    fullName: values.fullName as string,
                    displayName: values.displayName as string,
                    username: values.username as string,
                    email: values.email as string,
                    password: values.password as string,
                    phone: values.phone as string,
                    departmentId: (values.departmentId === undefined ? null : values.departmentId) as number | null,
                    positionId: (values.positionId === undefined ? null : values.positionId) as number | null,
                    roleId: values.roleId as number,
                    status: 'active',
                    birthDate: values.birthDate ? (values.birthDate as Dayjs).format('YYYY-MM-DD') : undefined,
                    hometown: values.hometown as string | undefined,
                    joinDate: values.joinDate ? (values.joinDate as Dayjs).format('YYYY-MM-DD') : undefined,
                    notificationPhone: values.notificationPhone as string | undefined,
                    usbTokenCode: values.usbTokenCode as string | undefined,
                    caPhone: values.caPhone as string | undefined,
                    certActivated: values.certActivated as boolean | undefined,
                };
                await userService.createUser(payload);
                message.success('Tạo người dùng thành công');
            }
            navigate(-1);
        } catch (err: unknown) {
            const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
            Modal.error({
                title: 'Thao tác thất bại',
                content: msg ?? (isEdit ? 'Cập nhật thất bại' : 'Tạo người dùng thất bại'),
                centered: true,
                okText: 'Đóng',
            });
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return <div style={{ textAlign: 'center', paddingTop: 80 }}><Spin size="large" /></div>;
    }

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">{isEdit ? 'Chỉnh sửa người dùng' : 'Thêm người dùng mới'}</h1>
                    <p className="page-subtitle">Điền đầy đủ thông tin theo các mục bên dưới</p>
                </div>
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} block={isCompact}>
                    Quay lại
                </Button>
            </div>

            <Form form={form} layout="vertical" onFinish={onFinish} size="large" initialValues={{ isActive: true }}>
                <Row gutter={16}>
                    {/* Cột trái: Thông tin & công việc */}
                    <Col xs={24} lg={14}>
                        <div className="content-card" style={{ padding: isCompact ? 12 : 24, marginBottom: 16 }}>
                            <h3 style={{ marginBottom: 16 }}>👤 Thông tin & công việc</h3>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item name="fullName" label="Họ và tên" rules={[{ required: true, message: 'Nhập họ và tên' }]}>
                                        <Input placeholder="Nguyễn Văn A" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={12}>
                                    <Form.Item name="displayName" label="Tên hiển thị">
                                        <Input placeholder="VD: Nguyễn Văn A" />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={8}>
                                    <Form.Item name="phone" label="Số điện thoại" rules={[{ required: true, message: 'Nhập SĐT' }]}>
                                        <Input placeholder="0901234567" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item name="notificationPhone" label="SĐT nhắn tin">
                                        <Input placeholder="0901234567" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ' }]}>
                                        <Input placeholder="email@company.vn" />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={8}>
                                    <Form.Item name="birthDate" label="Ngày sinh">
                                        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" placeholder="Chọn ngày sinh" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item name="hometown" label="Quê quán">
                                        <Input placeholder="VD: Hà Nội" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item name="employeeCode" label="Mã nhân viên" rules={[{ required: true, message: 'Nhập mã NV' }]}>
                                        <Input placeholder="VD: NV-0010" disabled={isEdit} />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={8}>
                                    <Form.Item name="departmentId" label="Phòng ban" rules={[{ required: false }]}>
                                        <Select 
                                            placeholder="Chọn phòng ban" 
                                            options={departments} 
                                            loading={departments.length === 0} 
                                            allowClear 
                                        />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item
                                        name="positionId"
                                        label="Chức danh"
                                        rules={[
                                            {
                                                required: !isExternalRole,
                                                message: 'Chọn chức danh',
                                            },
                                        ]}
                                    >
                                        <Select
                                            placeholder={isExternalRole ? 'Vai trò Người dùng ngoài không dùng chức danh' : 'Chọn chức danh'}
                                            options={filteredPositions}
                                            loading={positions.length === 0}
                                            disabled={isExternalRole}
                                            allowClear
                                        />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={8}>
                                    <Form.Item name="roleId" label="Vai trò" rules={[{ required: true, message: 'Chọn vai trò' }]}>
                                        <Select placeholder="Chọn vai trò" options={roles} loading={roles.length === 0} />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={8}>
                                    <Form.Item name="joinDate" label="Ngày vào công ty">
                                        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" placeholder="Chọn ngày vào công ty" />
                                    </Form.Item>
                                </Col>
                            </Row>
                        </div>
                    </Col>

                    {/* Cột phải: Tài khoản & chữ ký số */}
                    <Col xs={24} lg={10}>
                        <div className="content-card" style={{ padding: isCompact ? 12 : 24, marginBottom: 16 }}>
                            <h3 style={{ marginBottom: 16 }}>🔐 Tài khoản & chữ ký số</h3>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item name="username" label="Tên truy cập" rules={[{ required: true, message: 'Nhập tên truy cập' }]}>
                                        <Input placeholder="VD: nguyenvana" disabled={isEdit} />
                                    </Form.Item>
                                </Col>
                                {!isEdit && (
                                    <Col xs={24} md={12}>
                                        <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, min: 6, message: 'Tối thiểu 6 ký tự' }]}>
                                            <Input.Password placeholder="Tối thiểu 6 ký tự" />
                                        </Form.Item>
                                    </Col>
                                )}
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item name="isActive" label="Trạng thái" valuePropName="checked">
                                        <Switch checkedChildren="Hoạt động" unCheckedChildren="Đã khóa" />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item name="usbTokenCode" label="Mã hiệu USB token">
                                        <Input placeholder="VD: TOKEN-001" />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={12}>
                                    <Form.Item name="caPhone" label="SĐT ký CA">
                                        <Input placeholder="0901234567" />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item name="certActivated" label="Kích hoạt chứng thư" valuePropName="checked">
                                        <Switch checkedChildren="Đã kích hoạt" unCheckedChildren="Chưa kích hoạt" />
                                    </Form.Item>
                                </Col>
                            </Row>
                        </div>
                    </Col>
                </Row>

                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 12,
                        flexDirection: isCompact ? 'column' : 'row',
                    }}
                >
                    <Button size="large" onClick={() => navigate(-1)} block={isCompact}>
                        Hủy
                    </Button>
                    <Button type="primary" htmlType="submit" icon={<SaveOutlined />} size="large" loading={submitting} block={isCompact}>
                        {isEdit ? 'Cập nhật' : 'Tạo người dùng'}
                    </Button>
                </div>
            </Form>
        </div>
    );
};

export const UserCreatePage: React.FC = () => <UserFormPage />;
export const UserEditPage: React.FC = () => <UserFormPage isEdit />;
export default UserFormPage;

