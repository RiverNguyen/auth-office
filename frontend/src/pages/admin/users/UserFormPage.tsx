import React, { useEffect, useMemo, useState } from 'react';
import { Form, Input, Select, Switch, Button, Row, Col, message, Spin, DatePicker, Modal } from 'antd';
import { SaveOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import userService from '../../../services/userService';
import type { CreateUserPayload, UpdateUserPayload } from '../../../services/userService';
import departmentService, { BravoDeptTreeNode } from '../../../services/departmentService';
import positionService from '../../../services/positionService';
import roleService from '../../../services/roleService';
import { useMediaQuery } from '@/hooks/useMediaQuery';

interface SelectOption { value: number; label: string }

function flattenBravoDepartments(
    nodes: BravoDeptTreeNode[],
    depth = 0,
): SelectOption[] {
    const out: SelectOption[] = [];
    for (const node of nodes) {
        const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
        out.push({
            value: node.id,
            label: `${prefix}${node.name} (${node.code})`,
        });
        if (node.children?.length) {
            out.push(...flattenBravoDepartments(node.children, depth + 1));
        }
    }
    return out;
}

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
    const [positions, setPositions] = useState<SelectOption[]>([]);
    const [roles, setRoles] = useState<SelectOption[]>([]);
    const [deptLoading, setDeptLoading] = useState(true);

    useEffect(() => {
        setDeptLoading(true);
        Promise.all([
            departmentService.getBravoTree().then(res => {
                setDepartments(flattenBravoDepartments(res.data ?? []));
            }),
            positionService.getPositions().then(list => {
                const active = (Array.isArray(list) ? list : []).filter(
                    p => String(p.status ?? 'active') === 'active',
                );
                setPositions(active.map(p => ({
                    value: p.id,
                    label: p.code ? `${p.code} — ${p.name}` : p.name,
                })));
            }),
            roleService.getRoles().then(list => {
                const active = (Array.isArray(list) ? list : []).filter(
                    r => String(r.status ?? 'active') === 'active',
                );
                setRoles(active.map(r => ({ value: r.id, label: r.name })));
                if (!isEdit) {
                    const defaultRole = active.find(r => r.code === 'ROLE_EMPLOYEE');
                    if (defaultRole) {
                        form.setFieldValue('roleId', defaultRole.id);
                    }
                }
            }),
        ])
            .catch(() => message.error('Không thể tải dữ liệu danh mục'))
            .finally(() => setDeptLoading(false));
    }, [form, isEdit]);

    const positionOptions = useMemo(() => positions, [positions]);

    useEffect(() => {
        if (!isEdit || !id) return;
        userService.getUser(Number(id))
            .then(user => {
                const bravoDeptIds = Array.isArray(user.bravoDepartmentIds)
                    ? user.bravoDepartmentIds
                    : [];
                const bravoDeptId =
                    bravoDeptIds[0] ?? user.Department?.id ?? undefined;
                const bravoDeptNames = user.bravoDepartmentNames ?? [];

                if (bravoDeptId) {
                    const label =
                        bravoDeptNames[0] ??
                        user.Department?.name ??
                        `Phòng ban #${bravoDeptId}`;
                    setDepartments(prev => {
                        if (prev.some(d => d.value === bravoDeptId)) return prev;
                        return [...prev, { value: bravoDeptId, label }];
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
                    bravoDepartmentId: bravoDeptId,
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

    const toBravoDepartmentIds = (deptId: unknown): number[] => {
        const id = Number(deptId);
        return Number.isInteger(id) && id > 0 ? [id] : [];
    };

    const onFinish = async (values: Record<string, unknown>) => {
        setSubmitting(true);
        try {
            if (isEdit && id) {
                const payload: UpdateUserPayload = {
                    fullName: values.fullName as string,
                    displayName: values.displayName as string,
                    email: values.email as string,
                    phone: values.phone as string,
                    bravoDepartmentIds: toBravoDepartmentIds(values.bravoDepartmentId),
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
                    bravoDepartmentIds: toBravoDepartmentIds(values.bravoDepartmentId),
                    positionId: values.positionId as number | undefined,
                    roleId: values.roleId as number | undefined,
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
                                <Col xs={24} md={12}>
                                    <Form.Item name="bravoDepartmentId" label="Phòng ban (Bravo)">
                                        <Select
                                            placeholder="Chọn phòng ban"
                                            options={departments}
                                            loading={deptLoading}
                                            showSearch
                                            optionFilterProp="label"
                                            allowClear
                                        />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={12}>
                                    <Form.Item
                                        name="positionId"
                                        label="Chức danh"
                                        rules={[{ required: true, message: 'Chọn chức danh' }]}
                                    >
                                        <Select
                                            placeholder="Chọn chức danh"
                                            options={positionOptions}
                                            loading={deptLoading}
                                            showSearch
                                            optionFilterProp="label"
                                            allowClear
                                        />
                                    </Form.Item>
                                </Col>
                            </Row>
                            <Row gutter={16}>
                                <Col xs={24} md={12}>
                                    <Form.Item
                                        name="roleId"
                                        label="Vai trò trong hệ thống"
                                        rules={[{ required: true, message: 'Chọn vai trò trong hệ thống' }]}
                                        extra="Phân quyền truy cập E-Office (Nhân viên, Trưởng phòng, Lãnh đạo…), khác với chức danh trên Bravo."
                                    >
                                        <Select
                                            placeholder="Chọn vai trò trong hệ thống"
                                            options={roles}
                                            loading={deptLoading}
                                            showSearch
                                            optionFilterProp="label"
                                            allowClear
                                        />
                                    </Form.Item>
                                </Col>
                                <Col xs={24} md={12}>
                                    <Form.Item name="joinDate" label="Ngày vào công ty">
                                        <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" placeholder="Chọn ngày vào công ty" />
                                    </Form.Item>
                                </Col>
                            </Row>
                        </div>
                    </Col>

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
