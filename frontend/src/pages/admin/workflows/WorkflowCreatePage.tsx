import React, { useEffect, useState } from 'react';
import { Form, Input, Button, Select, InputNumber, Space, message, Card, Table, Tag, Divider, Modal, Checkbox, Tooltip } from 'antd';
import { ArrowLeftOutlined, SaveOutlined, PlusOutlined, DeleteOutlined, EditOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import workflowService from '@/services/workflowService';
import documentTypeService, { DocumentType } from '@/services/documentTypeService';
import roleService, { Role } from '@/services/roleService';
import departmentService, { Department } from '@/services/departmentService';
import userService, { BackendUser } from '@/services/userService';

interface LocalStep {
    id: string; // temp id for UI
    stepOrder: number;
    stepName: string;
    actionType: string;
    assigneeType: string;
    assigneeId?: string | number;
    deadlineHours: number;
    allowDelegate: boolean;
    conditions?: string;
}

const ACTION_OPTIONS = [
    { value: 'submit', label: '📤 Trình ký' },
    { value: 'review', label: '👁️ Xét duyệt' },
    { value: 'approve', label: '✓ Phê duyệt' },
    { value: 'sign', label: '✍️ Ký số' },
    { value: 'publish', label: '📢 Ban hành' },
    { value: 'request', label: '❓ Yêu cầu thông tin' },
];

const WorkflowCreatePage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const isEdit = !!id;

    const [form] = Form.useForm();
    const [stepForm] = Form.useForm();
    
    const [steps, setSteps] = useState<LocalStep[]>([]);
    const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [users, setUsers] = useState<BackendUser[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const [showStepModal, setShowStepModal] = useState(false);
    const [editingStepId, setEditingStepId] = useState<string | null>(null);
    const [selectedAction, setSelectedAction] = useState<string>('');

    useEffect(() => {
        const loadInitialData = async () => {
            try {
                setLoading(true);
                const [dtRes, roleRes, deptRes, userRes] = await Promise.all([
                    documentTypeService.getDocTypes({ limit: 200 }),
                    roleService.getRoles(),
                    departmentService.getDepartments(),
                    userService.getUsers({ limit: 1000 }),
                ]);
                setDocTypes(dtRes.data || []);
                setRoles(roleRes || []);
                setDepartments(deptRes || []);
                setUsers(userRes.data || []);

                if (isEdit) {
                    const wf = await workflowService.getWorkflowById(Number(id));
                    form.setFieldsValue({
                        name: wf.name,
                        code: wf.code ?? '',
                        description: wf.description,
                        docTypes: wf.documentTypeIds?.length
                            ? wf.documentTypeIds.map(Number).filter(value => value > 0)
                            : wf.documentTypeId
                                ? [wf.documentTypeId]
                                : [],
                        status: wf.status,
                    });
                    const mappedSteps: LocalStep[] = (wf.WorkflowSteps || []).map(s => ({
                        id: `saved-${s.id}`,
                        stepOrder: s.stepOrder,
                        stepName: s.stepName,
                        actionType: s.actionType,
                        assigneeType: s.assigneeType,
                        assigneeId: s.assigneeId,
                        deadlineHours: s.deadlineHours || 0,
                        allowDelegate: s.allowDelegate || false,
                        conditions: s.conditions,
                    }));
                    setSteps(mappedSteps.sort((a, b) => a.stepOrder - b.stepOrder));
                } else {
                    // Default 3 steps for a new workflow: submit -> approve -> sign
                    setSteps([
                        {
                            id: 'default-1',
                            stepOrder: 1,
                            stepName: 'Trình ký văn bản',
                            actionType: 'submit',
                            assigneeType: 'user',
                            deadlineHours: 0,
                            allowDelegate: false,
                            conditions: '',
                        },
                        {
                            id: 'default-2',
                            stepOrder: 2,
                            stepName: 'Ký duyệt văn bản',
                            actionType: 'approve',
                            assigneeType: 'user',
                            deadlineHours: 0,
                            allowDelegate: true,
                            conditions: '',
                        },
                        {
                            id: 'default-3',
                            stepOrder: 3,
                            stepName: 'Ký số văn bản',
                            actionType: 'sign',
                            assigneeType: 'user',
                            deadlineHours: 0,
                            allowDelegate: true,
                            conditions: '',
                        },
                    ]);
                }
            } catch (error) {
                message.error('Không thể tải dữ liệu cấu hình');
            } finally {
                setLoading(false);
            }
        };
        loadInitialData();
    }, [id, isEdit, form]);

    const getAssigneeLabel = (type: string, id?: string | number): string => {
        if (!id) return 'Chưa chọn';
        if (type === 'role') return roles.find(r => r.id === id)?.name || `Vai trò #${id}`;
        if (type === 'department_head') return departments.find(d => d.id === id)?.name ? `TP. ${departments.find(d => d.id === id)?.name}` : `Phòng #${id}`;
        if (type === 'user') return users.find(u => String(u.id) === String(id) || String(u.username) === String(id))?.fullName || `User #${id}`;
        return `Loại #${type} ID ${id}`;
    };

    const handleAddStep = () => {
        setEditingStepId(null);
        setSelectedAction('');
        stepForm.resetFields();
        stepForm.setFieldsValue({ stepOrder: steps.length + 1, deadlineHours: 0, allowDelegate: false });
        setShowStepModal(true);
    };

    const handleEditStep = (step: LocalStep) => {
        setEditingStepId(step.id);
        setSelectedAction(step.actionType);
        stepForm.setFieldsValue(step);
        setShowStepModal(true);
    };

    const handleSaveStep = () => {
        stepForm.validateFields().then(values => {
            if (editingStepId) {
                setSteps(prev => prev.map(s => s.id === editingStepId ? { ...s, ...values } : s).sort((a, b) => a.stepOrder - b.stepOrder));
            } else {
                const newStep: LocalStep = {
                    id: `temp-${Date.now()}`,
                    ...values
                };
                setSteps(prev => [...prev, newStep].sort((a, b) => a.stepOrder - b.stepOrder));
            }
            setShowStepModal(false);
        });
    };

    const handleSaveWorkflow = async () => {
        try {
            const values = await form.validateFields();
            if (steps.length === 0) {
                message.warning('Vui lòng thêm ít nhất một bước xử lý');
                return;
            }
            setSaving(true);
            const payload = {
                name: values.name,
                code: values.code?.trim() || undefined,
                description: values.description,
                documentTypeIds: Array.isArray(values.docTypes) ? values.docTypes : [],
                documentTypeId: Array.isArray(values.docTypes) ? values.docTypes[0] : undefined,
                status: values.status,
                steps: steps.map(s => ({
                    stepOrder: s.stepOrder,
                    stepName: s.stepName,
                    actionType: s.actionType,
                    assigneeType: s.assigneeType,
                    assigneeId: s.assigneeId,
                    deadlineHours: s.deadlineHours,
                    allowDelegate: s.allowDelegate,
                    conditions: s.conditions,
                }))
            };

            if (isEdit) {
                await workflowService.updateWorkflow(Number(id), payload as any);
                message.success('Cập nhật quy trình thành công');
            } else {
                await workflowService.createWorkflow(payload as any);
                message.success('Tạo quy trình thành công');
            }
            navigate(-1);
        } catch (error) {
            console.error(error);
            message.error('Lỗi khi lưu quy trình');
        } finally {
            setSaving(false);
        }
    };

    const assigneeOptions = () => {
        const isReview = selectedAction === 'review';

        const roleOpts = roles
            .filter(r => !isReview || (r.code !== 'ROLE_SECRETARY' && !r.name.toLowerCase().includes('văn thư')))
            .map(r => ({ label: `Vai trò: ${r.name}`, value: `role:${r.id}` }));

        const legalDept = departments.find(
            d => d.code === 'DEPT_PC' || d.name.toLowerCase().includes('pháp chế'),
        );
        const deptOpts = isReview
            ? [
                ...(legalDept ? [{ label: `Trưởng phòng Pháp chế: ${legalDept.name}`, value: `dept:${legalDept.id}` }] : []),
                ...departments.map(d => ({ label: `Trưởng phòng: ${d.name}`, value: `dept:${d.id}` })),
            ]
            : departments.map(d => ({ label: `Trưởng phòng: ${d.name}`, value: `dept:${d.id}` }));

        const userOpts = users
            .filter(u => {
                if (!isReview) return true;
                if (u.Role?.code === 'ROLE_SECRETARY') return false;
                const dept = u.Department;
                return dept?.code === 'DEPT_PC' || dept?.name?.toLowerCase().includes('pháp chế');
            })
            .map(u => ({ label: `Cá nhân: ${u.fullName}`, value: `user:${u.id}` }));

        return [
            { label: 'Vai trò', options: roleOpts },
            { label: 'Phòng ban (Trưởng phòng)', options: deptOpts },
            { label: isReview ? 'Nhân viên Pháp chế' : 'Người dùng cụ thể', options: userOpts },
        ];
    };

    const columns = [
        { title: 'Thứ tự', dataIndex: 'stepOrder', width: 80, align: 'center' as const },
        { title: 'Tên bước', dataIndex: 'stepName' },
        { 
            title: 'Hành động', 
            dataIndex: 'actionType', 
            render: (val: string) => <Tag color="blue">{(ACTION_OPTIONS.find(o => o.value === val)?.label || val).toUpperCase()}</Tag>
        },
        { 
            title: 'Người thực hiện', 
            dataIndex: 'assigneeId',
            render: (_: any, record: LocalStep) => getAssigneeLabel(record.assigneeType, record.assigneeId)
        },
        { 
            title: 'Hạn dùng', 
            dataIndex: 'deadlineHours', 
            render: (v: number) => v > 0 ? `${v}h` : 'N/A' 
        },
        {
            title: 'Thao tác',
            key: 'actions',
            width: 100,
            render: (_: any, record: LocalStep) => (
                <Space>
                    <Button size="small" icon={<EditOutlined />} onClick={() => handleEditStep(record)} />
                    <Button size="small" danger icon={<DeleteOutlined />} onClick={() => setSteps(steps.filter(s => s.id !== record.id))} />
                </Space>
            )
        }
    ];

    return (
        <div style={{ padding: isMobile ? 12 : 24 }}>
            <div className="page-header" style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 16 }}>
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} type="text" />
                <div>
                    <h1 className="page-title" style={{ margin: 0 }}>{isEdit ? 'Chỉnh sửa' : 'Thêm mới'} quy trình ký</h1>
                    <p className="text-gray-500">Cấu hình luồng phê duyệt tài liệu tự động</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2">
                    <Card title="Thông tin cơ bản" loading={loading}>
                        <Form form={form} layout="vertical">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <Form.Item name="name" label="Tên quy trình" rules={[{ required: true }]}>
                                    <Input placeholder="VD: Quy trình ký Hợp đồng" />
                                </Form.Item>
                                <Form.Item name="code" label="Mã quy trình" help="Để trống sẽ tự sinh mã.">
                                    <Input placeholder="Tự sinh nếu để trống" maxLength={20} />
                                </Form.Item>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <Form.Item
                                    name="docTypes"
                                    label="Loại văn bản"
                                    extra="Để trống = luồng dùng cho tất cả loại văn bản"
                                >
                                    <Select mode="multiple" placeholder="Tất cả loại văn bản" allowClear>
                                        {docTypes.map(dt => <Select.Option key={dt.id} value={dt.id}>{dt.name}</Select.Option>)}
                                    </Select>
                                </Form.Item>
                                <Form.Item name="status" label="Trạng thái" initialValue="active">
                                    <Select>
                                        <Select.Option value="active">Hoạt động</Select.Option>
                                        <Select.Option value="draft">Bản nháp</Select.Option>
                                        <Select.Option value="inactive">Ngừng sử dụng</Select.Option>
                                    </Select>
                                </Form.Item>
                            </div>
                            <Form.Item name="description" label="Mô tả">
                                <Input.TextArea rows={2} placeholder="Mô tả ngắn gọn về quy trình này..." />
                            </Form.Item>
                        </Form>
                    </Card>

                    <Card 
                        title="Các bước trong quy trình" 
                        style={{ marginTop: 24 }}
                        extra={<Button type="primary" icon={<PlusOutlined />} onClick={handleAddStep}>Thêm bước</Button>}
                    >
                        <Table 
                            columns={columns} 
                            dataSource={steps} 
                            rowKey="id" 
                            pagination={false} 
                            size="small"
                        />
                        <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
                            <Button 
                                type="primary" 
                                size="large" 
                                icon={<SaveOutlined />} 
                                onClick={handleSaveWorkflow}
                                loading={saving}
                                style={{ flex: 1 }}
                            >
                                Lưu cấu hình
                            </Button>
                            <Button size="large" onClick={() => navigate(-1)} style={{ flex: 1 }}>Hủy bỏ</Button>
                        </div>
                    </Card>
                </div>

                <div className="lg:col-span-1">
                    <Card title="Hướng dẫn thiết lập">
                        <div className="space-y-4 text-sm text-gray-600">
                            <div className="flex gap-2">
                                <InfoCircleOutlined style={{ color: '#3b82f6', marginTop: 3 }} />
                                <div>
                                    <strong>Hành động "Xét duyệt":</strong> Giao cho <b>Pháp chế</b> kiểm tra nội dung (không qua Văn thư).
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <InfoCircleOutlined style={{ color: '#3b82f6', marginTop: 3 }} />
                                <div>
                                    <strong>Thứ tự bước:</strong> Hệ thống sẽ luân chuyển văn bản theo đúng số thứ tự bạn thiết lập.
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <InfoCircleOutlined style={{ color: '#10b981', marginTop: 3 }} />
                                <div>
                                    <strong>Hạn dùng:</strong> Nếu để là 0, người xử lý sẽ không bị giới hạn thời gian.
                                </div>
                            </div>
                            <Divider />
                            <div className="p-4 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                                <h4 className="font-bold mb-2">Xem trước luồng</h4>
                                {steps.length === 0 ? (
                                    <p className="italic text-gray-400">Chưa có bước nào</p>
                                ) : (
                                    <div className="space-y-3">
                                        {steps.map((s, i) => (
                                            <div key={s.id} className="flex items-center gap-2">
                                                <div className="w-6 h-6 rounded-full bg-blue-500 text-white flex items-center justify-center text-xs font-bold">{s.stepOrder}</div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-medium truncate">{s.stepName}</div>
                                                    <div className="text-[10px] text-gray-400 uppercase">{s.actionType}</div>
                                                </div>
                                                {i < steps.length - 1 && <div className="text-gray-300">↓</div>}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </Card>
                </div>
            </div>

            <Modal
                title={`${editingStepId ? 'Chỉnh sửa' : 'Thêm'} bước xử lý`}
                open={showStepModal}
                onOk={handleSaveStep}
                onCancel={() => setShowStepModal(false)}
                width={500}
                destroyOnClose
            >
                <Form form={stepForm} layout="vertical" initialValues={{ deadlineHours: 0, allowDelegate: false }}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Form.Item name="stepOrder" label="Thứ tự bước" rules={[{ required: true }]}>
                            <InputNumber min={1} style={{ width: '100%' }} />
                        </Form.Item>
                        <Form.Item name="actionType" label="Hành động" rules={[{ required: true }]}>
                            <Select 
                                options={ACTION_OPTIONS} 
                                onChange={(val) => {
                                    setSelectedAction(val);
                                    // Tự động bật/tắt ủy quyền dựa trên hành động
                                    stepForm.setFieldsValue({
                                        assigneeContainer: undefined,
                                        allowDelegate: ['approve', 'sign'].includes(val)
                                    });
                                }}

                            />
                        </Form.Item>
                    </div>
                    
                    <Form.Item name="stepName" label="Tên bước hiển thị" rules={[{ required: true }]}>
                        <Input placeholder="VD: Văn thư duyệt, Giám đốc ký..." />
                    </Form.Item>

                    <Form.Item 
                        label={
                            <span>
                                Người thực hiện {' '}
                                <Tooltip title="Chọn vai trò, phòng ban hoặc đích danh một người">
                                    <InfoCircleOutlined style={{ fontSize: 12, color: '#94a3b8' }} />
                                </Tooltip>
                            </span>
                        }
                        required
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <Form.Item
                                name="assigneeContainer"
                                noStyle
                                rules={[{ required: true, message: 'Vui lòng chọn người thực hiện' }]}
                            >
                                <Select 
                                    placeholder="Chọn đối tượng xử lý..." 
                                    options={assigneeOptions()} 
                                    style={{ width: '100%' }}
                                    onChange={(val: string) => {
                                        const [type, id] = val.split(':');
                                        stepForm.setFieldsValue({
                                            assigneeType: type === 'dept' ? 'department_head' : type,
                                            assigneeId: Number(id)
                                        });
                                    }}
                                />
                            </Form.Item>
                        </Space.Compact>
                    </Form.Item>

                    {/* Hidden fields to store actual values */}
                    <Form.Item name="assigneeType" hidden><Input /></Form.Item>
                    <Form.Item name="assigneeId" hidden><InputNumber /></Form.Item>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Form.Item name="deadlineHours" label="Hạn dùng (Giờ)">
                            <InputNumber min={0} style={{ width: '100%' }} />
                        </Form.Item>
                        <Form.Item name="allowDelegate" label="Ủy quyền" valuePropName="checked">
                            <Checkbox>Cho phép ủy quyền xử lý</Checkbox>
                        </Form.Item>
                    </div>

                    <Form.Item name="conditions" label="Điều kiện thực hiện (Tùy chọn)">
                        <Input.TextArea placeholder="Nhập quy tắc điều kiện nếu có..." rows={2} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default WorkflowCreatePage;
