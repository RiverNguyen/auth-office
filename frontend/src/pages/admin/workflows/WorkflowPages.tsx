import React, { useEffect, useMemo, useState } from 'react';
import { Table, Button, Tag, Space, Form, Input, Select, InputNumber, Modal, Popconfirm, message, Tooltip, Divider, Spin, Switch, Card, Pagination, Popover, Alert, Checkbox } from 'antd';
import {
    PlusOutlined,
    EditOutlined,
    DeleteOutlined,
    EyeOutlined,
    CopyOutlined,
    ArrowLeftOutlined,
    SaveOutlined,
    ExclamationCircleOutlined,
    CheckCircleOutlined,
    CloseCircleOutlined,
    SyncOutlined,
    QuestionCircleOutlined,
    SafetyCertificateOutlined,
    SendOutlined,
    MailOutlined,
    SearchOutlined,
    ArrowUpOutlined,
    ArrowDownOutlined,
    MinusCircleOutlined,
    RollbackOutlined,
    TeamOutlined,
    UserSwitchOutlined,
    NodeIndexOutlined,
} from '@ant-design/icons';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import workflowService from '../../../services/workflowService';
import domainService, { Domain } from '../../../services/domainService';
import type { WorkflowStep } from '../../../services/workflowService';
import documentTypeService from '../../../services/documentTypeService';
import type { DocumentType } from '../../../services/documentTypeService';
import roleService, { Role } from '../../../services/roleService';
import departmentService from '../../../services/departmentService';
import type { Department } from '../../../services/departmentService';
import userService, { BackendUser } from '../../../services/userService';
import customerService, { Customer } from '../../../services/customerService';
import {
    canConfigureInitialSignForAction,
    isWorkflowStepInitialSignOnly,
    normalizeWorkflowStepAction,
} from '@/utils/workflowStepSigning';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../../utils/notificationUtils';

type WorkflowStatus = 'active' | 'draft' | 'inactive';
interface Workflow {
    id: number; name: string; code: string; docType: string; steps: number;
    status: WorkflowStatus; createdAt: string; usedCount: number;
    createdByName?: string;
    description?: string;
    documentTypeId?: number;
    DomainId?: number | null;
    /** Tên lĩnh vực (từ API include Domain) — mỗi luồng tối đa 1 lĩnh vực → hiển thị gọn “1 LV” */
    domainName?: string | null;
    WorkflowSteps?: WorkflowStep[];
}

const STATUS_MAP: Record<WorkflowStatus, { color: string; label: string }> = {
    active: { color: 'green', label: 'Hoạt động' },
    draft: { color: 'default', label: 'Nháp' },
    inactive: { color: 'red', label: 'Ngừng' },
};

// --- Workflow List ---
export const WorkflowListPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [workflows, setWorkflows] = useState<Workflow[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);

    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;
    const search = searchParams.get('q') || '';
    const statusFilter = (searchParams.get('status') as 'all' | WorkflowStatus) || 'all';
    const docTypeFilter = Number(searchParams.get('docType')) || 0;
    const domainFilter = searchParams.get('domain') || 'all';
    const [searchInput, setSearchInput] = useState(search);
    const [isSearchComposing, setIsSearchComposing] = useState(false);
    const [docTypeOptions, setDocTypeOptions] = useState<DocumentType[]>([]);
    const [domainOptions, setDomainOptions] = useState<Domain[]>([]);

    const updateParams = (updates: Record<string, string | number | undefined>) => {
        const newParams = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === undefined || value === '' || value === 'all' || (key === 'page' && value === 1)) {
                newParams.delete(key);
            } else {
                newParams.set(key, String(value));
            }
        });
        setSearchParams(newParams, { replace: true });
    };

    const fetchWorkflows = async (
        p = page,
        ps = pageSize,
        q = search,
        status = statusFilter,
        docType = docTypeFilter,
        domain = domainFilter,
    ) => {
        try {
            setLoading(true);
            const [wfRes, dtRes, dmRes] = await Promise.all([
                workflowService.getWorkflows({ 
                    page: p, 
                    limit: ps, 
                    search: q.trim() || undefined,
                    status: status !== 'all' ? status : undefined,
                    documentTypeId: docType > 0 ? docType : undefined,
                    domain: domain !== 'all' ? domain : undefined,
                }),
                documentTypeService.getDocTypes({ limit: 100 }),
                domainService.getDomains({ limit: 200 }),
            ]);

            const dtListRaw: any = dtRes as any;
            const dtInner: any = Array.isArray(dtListRaw?.data) ? dtListRaw.data : dtListRaw;
            const dtList: DocumentType[] = Array.isArray(dtInner) ? dtInner : (dtInner?.data ?? []);
            setDocTypeOptions(dtList.filter((d) => d.status === 'active'));
            const dtMap = new Map(dtList.map(dt => [dt.id, dt.name]));
            setDomainOptions((dmRes.data || []).filter((d) => d.status === 'active'));

            const workflowsData = wfRes.data || [];
            const mapped = workflowsData.map(w => {
                const domain = w.Domain;
                const creatorName = w.Creator?.fullName?.trim() || w.Creator?.username?.trim() || '—';
                return {
                    id: w.id,
                    name: w.name,
                    code: w.code,
                    docType: dtMap.get(w.documentTypeId!) ?? '?',
                    steps: w.WorkflowSteps?.length ?? 0,
                    status: (w.status as WorkflowStatus) || 'active',
                    createdAt: new Date(w.createdAt).toLocaleDateString('vi-VN'),
                    createdByName: creatorName,
                    usedCount: w._count?.Documents ?? 0,
                    description: w.description,
                    documentTypeId: w.documentTypeId,
                    DomainId: w.DomainId ?? null,
                    domainName: domain?.name ?? null,
                    WorkflowSteps: w.WorkflowSteps,
                };
            });

            setWorkflows(mapped);
            setTotal(wfRes.metadata?.total || mapped.length);
        } catch (err) {
            console.error('Load workflows failed:', err);
            setWorkflows([]);
            setTotal(0);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchWorkflows(page, pageSize, search, statusFilter, docTypeFilter, domainFilter);
    }, [page, pageSize, search, statusFilter, docTypeFilter, domainFilter]);

    useEffect(() => {
        if (!isSearchComposing) {
            setSearchInput(search);
        }
    }, [search, isSearchComposing]);

    const commitSearch = (value: string) => {
        updateParams({ q: value, page: 1 });
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setSearchInput(val);
        if (!isSearchComposing) {
            commitSearch(val);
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

    const handleStatusChange = (val: 'all' | WorkflowStatus) => {
        updateParams({ status: val, page: 1 });
    };
    const handleDocTypeChange = (val?: number) => {
        updateParams({ docType: val || undefined, page: 1 });
    };
    const handleDomainChange = (val: string) => {
        updateParams({ domain: val === 'all' ? undefined : val, page: 1 });
    };

    const handleView = (r: Workflow) => navigate(`/admin/workflows/${r.id}`, { state: r });

    const handleDelete = (r: Workflow) => {
        workflowService.deleteWorkflow(r.id)
            .then(() => {
                fetchWorkflows(); // Refresh data after deletion
                message.success(`Đã xóa "${r.name}"`);
            })
            .catch((err) => {
                const msg = err?.response?.data?.message ?? 'Xóa thất bại';
                showErrorNotification(msg);
            });
    };

    const handleCopy = (r: Workflow) => {
        const copied: Workflow = { ...r, id: Date.now(), name: `${r.name} (sao chép)`, status: 'draft', usedCount: 0, createdAt: new Date().toLocaleDateString('vi-VN') };
        setWorkflows(wfs => [...wfs, copied]);
        message.success('Đã sao chép quy trình');
    };

    const columns = [
        {
            title: 'Tên quy trình', dataIndex: 'name', render: (t: string, r: Workflow) => (
                <div>
                    <span className="font-semibold text-gray-800 cursor-pointer hover:text-blue-600 transition-colors" onClick={() => handleView(r)}>{t}</span>
                    {r.description && <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">{r.description}</p>}
                </div>
            )
        },
        { title: 'Loại VB', dataIndex: 'docType', width: 120 },
        {
            title: 'Lĩnh vực',
            width: 100,
            render: (_: unknown, r: Workflow) => {
                if (!r.DomainId && !r.domainName) {
                    return <Tag style={{ margin: 0, color: '#64748b', borderColor: '#e2e8f0' }}>Dùng chung</Tag>;
                }
                const name = r.domainName ?? `#${r.DomainId}`;
                const content = (
                    <div style={{ padding: '8px 4px', maxWidth: 280 }}>
                        <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13, borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                            Lĩnh vực gán cho luồng (1 LV)
                        </div>
                        <Tag color="orange" style={{ margin: 0, borderRadius: 4, fontWeight: 500 }}>{name}</Tag>
                    </div>
                );
                return (
                    <Popover content={content} trigger="click" placement="bottomLeft">
                        <Tag color="orange" style={{ cursor: 'pointer', borderRadius: 6, padding: '2px 10px', fontWeight: 700, margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <NodeIndexOutlined style={{ fontSize: 12 }} />
                            1 LV
                        </Tag>
                    </Popover>
                );
            },
        },
        { title: 'Số bước', dataIndex: 'steps', width: 90, render: (v: number) => <Tag color="blue">{v} bước</Tag> },
        { title: 'Đã dùng', dataIndex: 'usedCount', width: 90, render: (v: number) => <span className={v > 0 ? 'font-semibold' : 'text-gray-400'}>{v}</span> },
        { title: 'Trạng thái', dataIndex: 'status', width: 110, render: (s: WorkflowStatus) => <Tag color={STATUS_MAP[s]?.color}>{STATUS_MAP[s]?.label}</Tag> },
        { title: 'Người tạo', dataIndex: 'createdByName', width: 160, render: (v?: string) => v || '—' },
        { title: 'Ngày tạo', dataIndex: 'createdAt', width: 110 },
        {
            title: 'Thao tác', width: 140, render: (_: unknown, r: Workflow) => (
                <Space size={2}>
                    <Button type="text" icon={<EyeOutlined />} size="small" title="Xem chi tiết" onClick={() => handleView(r)} />
                    <Button type="text" icon={<EditOutlined />} size="small" title="Chỉnh sửa" onClick={() => navigate(`/admin/workflows/${r.id}/edit`)} />
                    <Button type="text" icon={<CopyOutlined />} size="small" title="Sao chép" onClick={() => handleCopy(r)} />
                    <Popconfirm
                        title="Xóa quy trình"
                        description={r.usedCount > 0
                            ? `Quy trình đã được dùng ${r.usedCount} lần. Vẫn tiếp tục xóa?`
                            : 'Bạn chắc chắn muốn xóa quy trình này?'}
                        icon={<ExclamationCircleOutlined style={{ color: 'red' }} />}
                        okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                        onConfirm={() => handleDelete(r)}
                        disabled={r.status !== 'draft' && r.status !== 'inactive'}
                        overlayStyle={isCompact ? { maxWidth: 'calc(100vw - 24px)' } : undefined}
                    >
                        <Tooltip title={r.status === 'active' ? 'Chỉ có thể xóa quy trình Nháp hoặc Ngừng hoạt động' : 'Xóa'}>
                            <Button
                                type="text"
                                icon={<DeleteOutlined />}
                                size="small"
                                danger
                                disabled={r.status !== 'draft' && r.status !== 'inactive'}
                            />
                        </Tooltip>
                    </Popconfirm>
                </Space>
            )
        },
    ];

    const paginationProps = {
        current: page,
        pageSize,
        total,
        showSizeChanger: true as const,
        pageSizeOptions: ['5', '10', '15', '20', '50'] as string[],
        onChange: (p: number, ps?: number) => {
            updateParams({ page: p, limit: ps });
        },
    };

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
                    <Space wrap direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                        <Input
                            placeholder="Tìm kiếm quy trình..."
                            prefix={<SearchOutlined />}
                            style={{ width: isCompact ? '100%' : 280, borderRadius: 8 }}
                            value={searchInput}
                            onChange={handleSearchChange}
                            onCompositionStart={handleSearchCompositionStart}
                            onCompositionEnd={handleSearchCompositionEnd}
                            allowClear
                        />
                        <Select
                            value={statusFilter}
                            onChange={handleStatusChange}
                            style={{ width: isCompact ? '100%' : 160 }}
                            options={[
                                { value: 'all', label: 'Tất cả trạng thái' },
                                { value: 'draft', label: 'Nháp' },
                                { value: 'active', label: 'Hoạt động' },
                                { value: 'inactive', label: 'Ngừng' },
                            ]}
                        />
                        <Select
                            value={docTypeFilter || undefined}
                            onChange={handleDocTypeChange}
                            style={{ width: isCompact ? '100%' : 180 }}
                            placeholder="Tất cả loại VB"
                            allowClear
                            options={docTypeOptions.map((d) => ({ value: d.id, label: d.name }))}
                        />
                        <Select
                            value={domainFilter}
                            onChange={handleDomainChange}
                            style={{ width: isCompact ? '100%' : 180 }}
                            options={[
                                { value: 'all', label: 'Tất cả lĩnh vực' },
                                { value: 'common', label: 'Dùng chung' },
                                ...domainOptions.map((d) => ({ value: String(d.id), label: d.name })),
                            ]}
                        />
                    </Space>
                    <Button className="btn-premium-add" type="primary" icon={<PlusOutlined />} onClick={() => navigate('/admin/workflows/create')} block={isCompact}>
                        Tạo quy trình
                    </Button>
                </div>
                <Spin spinning={loading}>
                    {isCompact ? (
                        <div style={{ padding: '12px 12px 16px' }}>
                            {workflows.length === 0 && !loading ? (
                                <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>
                                    Không có quy trình phù hợp
                                </div>
                            ) : (
                                <>
                                    {workflows.map((r) => (
                                        <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div
                                                        style={{ fontWeight: 900, color: 'var(--gray-800)', cursor: 'pointer' }}
                                                        onClick={() => handleView(r)}
                                                    >
                                                        <span style={{ display: 'inline-block', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>
                                                            {r.name}
                                                        </span>
                                                    </div>
                                                    {r.description && (
                                                        <div style={{ marginTop: 4, color: 'var(--gray-500)', fontSize: 13, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                            {r.description}
                                                        </div>
                                                    )}

                                                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                                        <Tag style={{ margin: 0 }}>{r.docType}</Tag>
                                                        {!r.DomainId && !r.domainName ? (
                                                            <Tag style={{ margin: 0, color: '#64748b', borderColor: '#e2e8f0' }}>Dùng chung</Tag>
                                                        ) : (
                                                            <Popover
                                                                content={(
                                                                    <div style={{ padding: 8, maxWidth: 260 }}>
                                                                        <div style={{ fontWeight: 700, marginBottom: 8 }}>Lĩnh vực (1 LV)</div>
                                                                        <Tag color="orange">{r.domainName ?? `#${r.DomainId}`}</Tag>
                                                                    </div>
                                                                )}
                                                                trigger="click"
                                                                placement="bottomLeft"
                                                            >
                                                                <Tag color="orange" style={{ cursor: 'pointer', margin: 0, fontWeight: 700 }}>
                                                                    <NodeIndexOutlined style={{ fontSize: 11 }} /> 1 LV
                                                                </Tag>
                                                            </Popover>
                                                        )}
                                                        <Tag color="blue" style={{ margin: 0 }}>{r.steps} bước</Tag>
                                                        <Tag color={STATUS_MAP[r.status]?.color} style={{ margin: 0 }}>{STATUS_MAP[r.status]?.label}</Tag>
                                                        <Tag style={{ margin: 0 }}>Đã dùng: {r.usedCount}</Tag>
                                                    </div>

                                                    <div style={{ marginTop: 8, color: 'var(--gray-500)', fontSize: 12 }}>
                                                        Người tạo: {r.createdByName || '—'}
                                                    </div>
                                                    <div style={{ marginTop: 4, color: 'var(--gray-500)', fontSize: 12 }}>
                                                        Ngày tạo: {r.createdAt}
                                                    </div>
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                    <Button type="text" icon={<EyeOutlined />} onClick={() => handleView(r)}>Xem</Button>
                                                    <Button type="text" icon={<EditOutlined />} onClick={() => navigate(`/admin/workflows/${r.id}/edit`)}>Sửa</Button>
                                                    <Button type="text" icon={<CopyOutlined />} onClick={() => handleCopy(r)}>Sao chép</Button>
                                                    <Popconfirm
                                                        title="Xóa quy trình"
                                                        description={r.usedCount > 0
                                                            ? `Quy trình đã được dùng ${r.usedCount} lần. Vẫn tiếp tục xóa?`
                                                            : 'Bạn chắc chắn muốn xóa quy trình này?'}
                                                        icon={<ExclamationCircleOutlined style={{ color: 'red' }} />}
                                                        okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                                                        onConfirm={() => handleDelete(r)}
                                                        disabled={r.status !== 'draft' && r.status !== 'inactive'}
                                                        overlayStyle={{ maxWidth: 'calc(100vw - 24px)' }}
                                                    >
                                                        <Button type="text" danger icon={<DeleteOutlined />} disabled={r.status !== 'draft' && r.status !== 'inactive'}>
                                                            Xóa
                                                        </Button>
                                                    </Popconfirm>
                                                </div>
                                            </div>
                                        </Card>
                                    ))}

                                    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                                        <Pagination {...paginationProps} size="small" />
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <Table
                            columns={columns}
                            dataSource={workflows}
                            rowKey="id"
                            pagination={{ ...paginationProps, size: 'small' }}
                            size="middle"
                            className="responsive-table"
                            scroll={{ x: 1180, y: 400 }}
                        />
                    )}
                </Spin>
            </div>
        </div>
    );
};

// --- Workflow Create ---

type StepAssigneeType = 'role' | 'department_head' | 'user' | 'block_head' | 'tgd' | 'ptgd';

interface FlowSubAssignee {
    signOrder: number;
    assigneeType: StepAssigneeType;
    assigneeId?: number;
    deadline: number;
    allowDelegate: boolean;
}

interface FlowStep {
    id: string;
    order: number;
    name: string;
    action: string;
    assigneeType: StepAssigneeType;
    assigneeId?: number;
    deadline: number;
    allowDelegate: boolean;
    condition?: string;
    subAssignees?: FlowSubAssignee[];
    sendBackToStep?: number;
    /** Người nhận bước chỉ thấy giao diện ký nháy (ảnh), không ký số CA */
    initialSignOnly?: boolean;
    /** Raw JSON stored on workflow step (used for notifications, triggers, etc.) */
    conditions?: any;
    /** Convenience array of recipients for email notifications (format: "type:id") */
    notificationRecipients?: string[];
}

/** Encode assignee to a single select value: "role:3", "dept:5" */
const encodeAssignee = (type: StepAssigneeType, id?: number) => {
    if (type === 'tgd') return 'tgd';
    if (type === 'block_head') return id ? `block_head:${id}` : 'block_head';
    if (type === 'ptgd' && !id) return 'ptgd';
    return id ? `${type === 'department_head' ? 'dept' : type}:${id}` : undefined;
};
const decodeAssignee = (val: string): { type: StepAssigneeType; id?: number } => {
    if (val === 'tgd') return { type: 'tgd' };
    if (val === 'ptgd') return { type: 'ptgd' };
    if (val === 'block_head') return { type: 'block_head' };
    const [t, rawId] = val.split(':');
    const id = Number(rawId) || undefined;
    const type = t === 'dept' ? 'department_head' : (t as StepAssigneeType);
    return { type, id };
};

/** Mã phòng ban không dùng làm "Trưởng phòng cụ thể" (Ban GĐ trong seed vẫn type department). */
const DEPT_HEAD_PICKER_EXCLUDED_CODES = new Set([
    'DEPT_HDQT',
    'DEPT_BGD',
    'DEPT_TGD',
    'DEPT_PTGD_1',
    'DEPT_PTGD_2',
]);

/** Loại phòng không được chọn làm Trưởng phòng cụ thể trong cấu hình luồng. */
function isExcludedTruongPhongCucThe(d: Pick<Department, 'code' | 'name' | 'type'> | undefined): boolean {
    if (!d) return false;
    if (d.type === 'board' || d.type === 'block') return true;
    const code = String(d.code || '');
    if (DEPT_HEAD_PICKER_EXCLUDED_CODES.has(code)) return true;
    const n = String(d.name || '').toLowerCase();
    const t = String(d.name || '').trim();
    return (
        /hội\s*đồng\s*quản\s*trị/.test(n) ||
        /ban\s*giám\s*đốc/.test(n) ||
        /^tổng\s*giám\s*đốc$/i.test(t) ||
        /^phó\s*tổng\s*giám\s*đốc/i.test(t)
    );
}

const getNotificationRecipientsFromConditions = (conditions: any): string[] => {
    const recipients = conditions?.notifications?.email?.recipients;
    if (Array.isArray(recipients)) return recipients.filter(r => typeof r === 'string');
    return [];
};

const ACTION_CFG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
    submit: { label: 'Trình ký', color: '#0ea5e9', bg: '#f0f9ff', border: '#bae6fd', icon: <SendOutlined /> },
    review: { label: 'Xét duyệt', color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', icon: <SyncOutlined /> },
    approve: { label: 'Ký duyệt', color: '#10b981', bg: '#ecfdf5', border: '#a7f3d0', icon: <CheckCircleOutlined /> },
    sign: { label: 'Ký số', color: '#4f46e5', bg: '#eef2ff', border: '#c7d2fe', icon: <SafetyCertificateOutlined /> },
    initial_sign: { label: 'Ký nháy', color: '#6366f1', bg: '#eef2ff', border: '#c7d2fe', icon: <SafetyCertificateOutlined /> },
    publish: { label: 'Ban hành', color: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe', icon: <SendOutlined /> },
    reject: { label: 'Từ chối', color: '#ef4444', bg: '#fef2f2', border: '#fecaca', icon: <CloseCircleOutlined /> },
    request: { label: 'Yêu cầu TT', color: '#f59e0b', bg: '#fffbeb', border: '#fde68a', icon: <QuestionCircleOutlined /> },
};

const INIT_STEPS: FlowStep[] = [
    { id: '1', order: 1, name: 'Trình ký văn bản', action: 'submit', assigneeType: 'role', deadline: 0, allowDelegate: false },
    { id: '2', order: 2, name: 'Xét duyệt văn bản', action: 'review', assigneeType: 'role', deadline: 24, allowDelegate: false },
    { id: '3', order: 3, name: 'Ký duyệt văn bản', action: 'approve', assigneeType: 'role', deadline: 48, allowDelegate: false },
    { id: '4', order: 4, name: 'Ký số phát hành', action: 'sign', assigneeType: 'role', deadline: 24, allowDelegate: false },
    { id: '5', order: 5, name: 'Ban hành văn bản', action: 'publish', assigneeType: 'role', deadline: 12, allowDelegate: false },
];

export const WorkflowCreatePage: React.FC = () => {
    const navigate = useNavigate();
    const { id } = useParams<{ id?: string }>();
    const isEdit = !!id;
    const [form] = Form.useForm();
    const [steps, setSteps] = useState<FlowStep[]>(INIT_STEPS);
    const [stepModal, setStepModal] = useState(false);
    const [editingStep, setEditingStep] = useState<FlowStep | null>(null);
    const [stepForm] = Form.useForm();
    const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
    const [roles, setRoles] = useState<Role[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [users, setUsers] = useState<BackendUser[]>([]);
    /** Khách hàng trong màn Quản lý khách hàng (bảng customers) — dùng email chuẩn cho thông báo */
    const [crmCustomers, setCrmCustomers] = useState<Customer[]>([]);
    const [domains, setDomains] = useState<Domain[]>([]);
    const [saving, setSaving] = useState(false);
    const [allWorkflows, setAllWorkflows] = useState<import('../../../services/workflowService').Workflow[]>([]);
    const [loadedWfId, setLoadedWfId] = useState<number | null>(null);
    const isMobile = useMediaQuery('(max-width: 1024px)');

    /** Build assignee select options: roles + department heads + users (for some actions) */
    const allAssigneeOptions = useMemo(() => {
        const roleGroup = roles
            .map(r => ({ label: r.name, value: `role:${r.id}`, roleCode: r.code }));

        // Trưởng phòng cụ thể: chỉ phòng nghiệp vụ; loại Ban Giám đốc / HĐQT / node TGD-PTGD (xem isExcludedTruongPhongCucThe).
        const deptGroup = departments
            .filter(d => d.type === 'department' && !isExcludedTruongPhongCucThe(d))
            .map(d => ({ label: `TP. ${d.name}`, value: `dept:${d.id}` }));

        // Trưởng khối cụ thể
        const blockGroup = departments
            .filter(d => d.type === 'block')
            .map(d => ({ label: `Trưởng ${d.name}`, value: `block_head:${d.id}` }));

        // Ban Lãnh đạo Trung ương
        const leadershipGroup = [
            { label: 'Tổng Giám đốc (TGD)', value: 'tgd' },
            { label: 'Phó Tổng Giám đốc (PTGD)', value: 'ptgd' },
            { label: 'Trưởng khối (Phụ trách)', value: 'block_head' },
        ];

        const userGroup = users
            .filter(u => u.status === 'active')
            .map(u => ({
                label: u.fullName,
                value: `user:${u.id}`,
                roleCode: u.Role?.code,
            }));
        return { roleGroup, deptGroup, userGroup, blockGroup, leadershipGroup };
    }, [roles, departments, users]);

    const isInvalidDepartmentHeadTarget = React.useCallback((departmentId?: number) => {
        if (!departmentId) return false;
        const dept = departments.find(d => d.id === departmentId);
        if (!dept) return false;
        return dept.type !== 'department' || isExcludedTruongPhongCucThe(dept);
    }, [departments]);

    const [modalAction, setModalAction] = useState<string>('');

    const stripRoleCode = (opts: { label: string; value: string; roleCode?: string }[]) =>
        opts.map(({ roleCode: _ = '', ...o }) => o);

    const getFilteredAssigneeOptions = React.useCallback((action: string) => {
        const { roleGroup, deptGroup, userGroup, blockGroup, leadershipGroup } = allAssigneeOptions;

        if (action === 'submit') {
            return [
                { label: 'Theo vai trò', options: stripRoleCode(roleGroup) },
                { label: 'Lãnh đạo', options: leadershipGroup },
                { label: 'Trưởng khối cụ thể', options: blockGroup },
                { label: 'Trưởng phòng cụ thể', options: deptGroup },
            ];
        }
        if (action === 'review') {
            // Xét duyệt: Pháp chế kiểm tra — không gán Văn thư
            const filtered = roleGroup.filter(r =>
                r.roleCode !== 'ROLE_SECRETARY' &&
                ['ROLE_EMPLOYEE', 'ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(r.roleCode),
            );
            const legalDept = departments.find(
                d => d.code === 'DEPT_PC' || d.name.toLowerCase().includes('pháp chế'),
            );
            const legalDeptHeadOpts = legalDept
                ? [{ label: `TP. ${legalDept.name}`, value: `dept:${legalDept.id}` }]
                : [];
            const legalUserOpts = stripRoleCode(
                userGroup.filter(u => {
                    const uid = Number(String(u.value).split(':')[1]);
                    const user = users.find(x => x.id === uid);
                    const dept = user?.Department;
                    return (
                        dept?.code === 'DEPT_PC' ||
                        dept?.name?.toLowerCase().includes('pháp chế')
                    );
                }),
            );
            return [
                ...(legalDeptHeadOpts.length
                    ? [{ label: 'Pháp chế', options: legalDeptHeadOpts }]
                    : []),
                { label: 'Trưởng phòng cụ thể', options: deptGroup },
                { label: 'Vai trò có quyền xét duyệt', options: stripRoleCode(filtered) },
                ...(legalUserOpts.length
                    ? [{ label: 'Nhân viên Pháp chế', options: legalUserOpts }]
                    : [{ label: 'Người dùng cụ thể', options: stripRoleCode(userGroup) }]),
            ];
        }
        if (action === 'approve') {
            const filtered = roleGroup.filter(r => ['ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(r.roleCode));
            return [
                { label: 'Theo vai trò (TP / GĐ)', options: stripRoleCode(filtered) },
                { label: 'Lãnh đạo', options: leadershipGroup },
                { label: 'Trưởng khối cụ thể', options: blockGroup },
                { label: 'Trưởng phòng cụ thể', options: deptGroup },
            ];
        }
        if (action === 'sign') {
            // Ký số: Giám đốc / PTGD / Trưởng khối
            const directorRoles = roleGroup.filter(r => r.roleCode === 'ROLE_DIRECTOR');
            const directorUsers = userGroup.filter(u => u.roleCode === 'ROLE_DIRECTOR');
            return [
                { label: 'Theo vai trò (Lãnh đạo)', options: stripRoleCode(directorRoles) },
                { label: 'Lãnh đạo cấp cao', options: leadershipGroup },
                { label: 'Trưởng khối cụ thể', options: blockGroup },
                { label: 'Người dùng cụ thể', options: stripRoleCode(directorUsers) },
            ];
        }
        if (action === 'publish') {
            const forbiddenRoles = ['admin', 'superadmin', 'role_admin', 'role_superadmin'];
            const filtered = roleGroup.filter(r => 
                ['ROLE_SECRETARY', 'ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(r.roleCode) && 
                !forbiddenRoles.includes(r.roleCode.toLowerCase())
            );
            return [
                { label: 'Theo vai trò', options: stripRoleCode(filtered) },
                { label: 'Lãnh đạo', options: leadershipGroup },
                { label: 'Trưởng khối cụ thể', options: blockGroup },
                { label: 'Trưởng phòng cụ thể', options: deptGroup },
            ];
        }
        return [
            { label: 'Lãnh đạo', options: leadershipGroup },
            { label: 'Trưởng khối', options: blockGroup },
            { label: 'Trưởng phòng', options: deptGroup },
            { label: 'Theo vai trò', options: stripRoleCode(roleGroup) },
        ];
    }, [allAssigneeOptions]);

    const assigneeOptions = useMemo(
        () => getFilteredAssigneeOptions(modalAction),
        [modalAction, getFilteredAssigneeOptions],
    );

    const customerUserOptions = useMemo(() => {
        return users
            .filter(u => u.Role?.code === 'ROLE_CUSTOMER')
            .map(u => ({
                label: `${u.fullName} (${u.email || 'chưa có email'}) — tài khoản ngoài`,
                value: `customer:${u.id}`,
            }));
    }, [users]);

    const crmCustomerOptions = useMemo(() => {
        return crmCustomers
            .filter(c => c.status === 'active')
            .map(c => ({ label: `${c.fullName} (${c.email})`, value: `crm_customer:${c.id}` }));
    }, [crmCustomers]);

    /** Nhân viên nội bộ: luôn hiển thị email trên nhãn để gửi đúng địa chỉ */
    const internalEmployeeOptions = useMemo(() => {
        return users
            .filter(u => u.status === 'active' && u.email)
            .map(u => ({
                label: `${u.fullName} (${u.email})`,
                value: `user:${u.id}`,
            }));
    }, [users]);

    const notificationOptions = useMemo(() => {
        const departmentOptions = departments.map(d => ({ label: `${d.name} (gửi cả phòng)`, value: `department:${d.id}` }));
        return [
            { label: 'Nhân viên trong công ty', options: internalEmployeeOptions },
            { label: 'Khách hàng (Quản lý khách hàng)', options: crmCustomerOptions },
            { label: 'Tài khoản người dùng ngoài', options: customerUserOptions },
            { label: 'Theo phòng ban', options: departmentOptions },
        ];
    }, [crmCustomerOptions, customerUserOptions, departments, internalEmployeeOptions]);

    const getNotificationLabel = (rec: string) => {
        const [type, raw] = rec.split(':');
        const id = Number(raw);
        if (type === 'crm_customer' || type === 'crm') {
            const c = crmCustomers.find(x => x.id === id);
            return c ? `KH (danh bạ): ${c.fullName}` : `KH danh bạ #${id}`;
        }
        if (type === 'customer') {
            const u = users.find(u => u.id === id);
            return u ? `TK ngoài: ${u.fullName}` : `TK ngoài #${id}`;
        }
        if (type === 'department') {
            const d = departments.find(d => d.id === id);
            return d ? `PB: ${d.name}` : `PB #${id}`;
        }
        if (type === 'user') {
            const u = users.find(u => u.id === id);
            return u ? u.fullName : `Người dùng #${id}`;
        }
        return rec;
    };

    const isFinalStep = (order: number) => {
        // Determine if the given order represents the last step after reordering.
        const maxOrder = steps.length;
        if (!editingStep) {
            // Adding new step: if it's placed at end
            return order === maxOrder + 1;
        }
        // Editing existing: check if the step would end up as last
        return order === maxOrder;
    };

    /** Get display label for an assignee */
    const getAssigneeLabel = React.useCallback((aType: StepAssigneeType, aId?: number): string => {
        if (aType === 'tgd') return 'Tổng Giám đốc (TGD)';
        if (aType === 'ptgd' && !aId) return 'Phó Tổng Giám đốc (PTGD)';
        if (aType === 'block_head' && !aId) return 'Trưởng khối (Phụ trách)';
        if (!aId) return 'Chưa chọn';

        if (aType === 'department_head' || aType === 'block_head') {
            const dept = departments.find(d => d.id === aId);
            return dept ? (aType === 'block_head' ? `Trưởng ${dept.name}` : `TP. ${dept.name}`) : `Đơn vị #${aId}`;
        }
        if (aType === 'role') {
            const role = roles.find(r => r.id === aId);
            return role?.name ?? `Vai trò #${aId}`;
        }
        if (aType === 'user') {
            const user = users.find(u => u.id === aId);
            return user?.fullName ?? `Người dùng #${aId}`;
        }
        if (aType === 'ptgd') {
            const dept = departments.find(d => d.id === aId);
            return dept ? `PTGD Phụ trách ${dept.name}` : `PTGD #${aId}`;
        }
        return `#${aId}`;
    }, [roles, departments, users]);

    const mapWfStepsToFlowSteps = React.useCallback((wfSteps: WorkflowStep[]): FlowStep[] => {
        return wfSteps
            .slice()
            .sort((a, b) => a.stepOrder - b.stepOrder)
            .map(s => {
                const subs: FlowSubAssignee[] = (s.Assignees ?? []).map(sa => ({
                    signOrder: sa.signOrder,
                    assigneeType: sa.assigneeType as StepAssigneeType,
                    assigneeId: sa.assigneeId,
                    deadline: sa.deadlineHours ?? 0,
                    allowDelegate: sa.allowDelegate ?? false,
                }));
                const recipients = getNotificationRecipientsFromConditions(s.conditions);
                const initialSignOnly = isWorkflowStepInitialSignOnly({
                    actionType: s.actionType,
                    conditions: s.conditions,
                });
                const action = normalizeWorkflowStepAction(s.actionType);
                return {
                    id: String(s.id),
                    order: s.stepOrder,
                    name: s.stepName,
                    action,
                    assigneeType: s.assigneeType as StepAssigneeType,
                    assigneeId: s.assigneeId,
                    deadline: s.deadlineHours ?? 0,
                    allowDelegate: s.allowDelegate ?? false,
                    subAssignees: subs.length > 0 ? subs : undefined,
                    sendBackToStep: s.sendBackToStep ?? undefined,
                    initialSignOnly,
                    conditions: s.conditions,
                    notificationRecipients: recipients.length ? recipients : undefined,
                };
            });
    }, []);

    useEffect(() => {
        Promise.all([
            documentTypeService.getDocTypes({ limit: 100 }),
            roleService.getRoles(),
            workflowService.getWorkflows({ limit: 1000 }),
            departmentService.getDepartments(),
            userService.getUsers({ limit: 1000 }),
            customerService.getCustomers({ limit: 10000, status: 'active' }).catch(() => ({ data: [] })),
            domainService.getDomains({ limit: 200 }).catch(() => ({ data: [] })),
        ])
            .then(([dtRes, roleRes, wfRes, deptRes, userRes, custRes, domainRes]) => {
                // Document Types
                const dtData = Array.isArray(dtRes) ? dtRes : (dtRes as any).data || [];
                setDocTypes(dtData.filter((d: any) => d.status === 'active'));
                
                // Roles
                setRoles(Array.isArray(roleRes) ? roleRes : []);
                
                // Workflows
                const wfData = Array.isArray(wfRes) ? wfRes : (wfRes as any).data || [];
                setAllWorkflows(wfData);

                // Departments
                setDepartments(Array.isArray(deptRes) ? deptRes : []);
                
                // Users
                setUsers(userRes.data || []);
                
                // CRM Customers
                const custData = Array.isArray(custRes) ? custRes : (custRes as any).data || [];
                setCrmCustomers(custData);

                // Domains
                const domData = Array.isArray(domainRes) ? domainRes : (domainRes as any).data || [];
                setDomains(domData);
            })
            .catch((err) => {
                console.error('WorkflowCreatePage initial load error:', err);
            });
    }, []);

    // Load workflow when editing by ID
    useEffect(() => {
        if (!isEdit || !id) return;
        workflowService.getWorkflowById(Number(id))
            .then(wf => {
                form.setFieldsValue({
                    name: wf.name,
                    code: wf.code,
                    description: wf.description,
                    documentTypeId: wf.documentTypeId,
                    status: wf.status,
                    DomainId: wf.DomainId,
                });
                const mapped = mapWfStepsToFlowSteps(wf.WorkflowSteps || []);
                setSteps(mapped.length ? mapped : INIT_STEPS);
                setLoadedWfId(wf.id);
            })
            .catch(() => {
                message.error('Không thể tải dữ liệu quy trình');
            });
    }, [isEdit, id, form, mapWfStepsToFlowSteps]);

    const handleDocTypeChange = (docTypeId: number | undefined) => {
        form.setFieldsValue({ documentTypeId: docTypeId });
        if (!docTypeId) return;

        const matchedWf = allWorkflows.find(w => w.documentTypeId === docTypeId);
        if (!matchedWf) {
            if (!isEdit) {
                setSteps([]);
                setLoadedWfId(null);
            }
            return;
        }

        if (matchedWf.id === loadedWfId) return;

        workflowService.getWorkflowById(matchedWf.id)
            .then(wf => {
                form.setFieldsValue({
                    name: wf.name,
                    code: wf.code,
                    description: wf.description,
                    documentTypeId: wf.documentTypeId,
                    status: wf.status,
                });
                const mapped = mapWfStepsToFlowSteps(wf.WorkflowSteps || []);
                setSteps(mapped.length ? mapped : []);
                setLoadedWfId(wf.id);
            })
            .catch(() => { });
    };

    const [subAssigneesList, setSubAssigneesList] = useState<FlowSubAssignee[]>([]);
    const [enableSendBack, setEnableSendBack] = useState(false);

    const openAdd = () => {
        setEditingStep(null);
        stepForm.resetFields();
        stepForm.setFieldsValue({ 
            deadline: 24, 
            notificationRecipients: [],
            allowDelegate: false, // Mặc định tắt, sẽ tự bật nếu chọn Ký/Duyệt
            initialSignOnly: false,
        });
        setSubAssigneesList([]);
        setEnableSendBack(false);
        setModalAction('');
        setStepModal(true);
    };

    const openEdit = (s: FlowStep) => {
        const action = normalizeWorkflowStepAction(s.action);
        setEditingStep(s);
        stepForm.setFieldsValue({
            ...s,
            action,
            assigneeValue: encodeAssignee(s.assigneeType, s.assigneeId),
            notificationRecipients: s.notificationRecipients ?? [],
            minValue: s.conditions?.minValue,
            allowDelegate: s.allowDelegate ?? false,
            initialSignOnly: s.initialSignOnly ?? false,
        });
        setSubAssigneesList(s.subAssignees ?? []);
        setEnableSendBack(!!s.sendBackToStep);
        setModalAction(action);
        if (s.sendBackToStep) stepForm.setFieldsValue({ sendBackToStep: s.sendBackToStep });
        setStepModal(true);
    };

    const deleteStep = (id: string) => {
        setSteps(prev => prev.filter(s => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })));
        message.success('Đã xóa bước');
    };

    const moveStep = (id: string, dir: 'up' | 'down') => {
        setSteps(prev => {
            const idx = prev.findIndex(s => s.id === id);
            if (dir === 'up' && idx === 0) return prev;
            if (dir === 'down' && idx === prev.length - 1) return prev;
            const arr = [...prev];
            const swap = dir === 'up' ? idx - 1 : idx + 1;
            [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
            return arr.map((s, i) => ({ ...s, order: i + 1 }));
        });
    };

    const setStepInitialSignOnly = (stepId: string, checked: boolean) => {
        setSteps((prev) =>
            prev.map((s) => {
                if (s.id !== stepId) return s;
                const conditions =
                    s.conditions && typeof s.conditions === 'object'
                        ? { ...(s.conditions as Record<string, unknown>) }
                        : {};
                if (checked) conditions.initialSignOnly = true;
                else delete conditions.initialSignOnly;
                return {
                    ...s,
                    initialSignOnly: checked,
                    conditions: Object.keys(conditions).length ? conditions : undefined,
                };
            }),
        );
    };

    const saveStep = () => {
        stepForm.validateFields().then((vals) => {
            const { type: aType, id: aId } = decodeAssignee(vals.assigneeValue);
            // Với một số loại "Người thực hiện chính" (role/user/Trưởng phòng cụ thể) bắt buộc phải có ID người/vai trò cụ thể.
            // Nếu thiếu thì backend sẽ không resolve được và văn bản có thể bị kẹt ở bước chờ xử lý.
            if ((aType === 'role' || aType === 'user' || aType === 'department_head') && !aId) {
                const stepName = vals.name ?? editingStep?.name ?? 'Bước';
                message.error({
                    content: (
                        <div style={{ textAlign: 'center', minWidth: 280 }}>
                            <div className="font-semibold" style={{ fontSize: '15px' }}>Thiếu thông tin.</div>
                            <div style={{ marginTop: 8, fontSize: '13px' }}>
                                Bước "{stepName}": Vui lòng chọn người thực hiện chính.
                            </div>
                        </div>
                    ),
                    style: { marginTop: '25vh' },
                    duration: 5
                });
                return;
            }
            if (aType === 'department_head' && isInvalidDepartmentHeadTarget(aId)) {
                const stepName = vals.name ?? editingStep?.name ?? 'Bước';
                message.error({
                    content: (
                        <div style={{ textAlign: 'center', minWidth: 280 }}>
                            <div className="font-semibold" style={{ fontSize: '15px' }}>Sai loại đơn vị.</div>
                            <div style={{ marginTop: 8, fontSize: '13px' }}>
                                Bước "{stepName}": Vui lòng chọn phòng ban nghiệp vụ.
                            </div>
                        </div>
                    ),
                    style: { marginTop: '25vh' },
                    duration: 5
                });
                return;
            }
            const extras: Partial<FlowStep> = {
                assigneeType: aType,
                assigneeId: aId,
            };

            // Cập nhật danh sách nhận email + ký nháy
            const selectedRecipients: string[] = vals.notificationRecipients || [];
            const prevConditions =
                editingStep?.conditions && typeof editingStep.conditions === 'object'
                    ? { ...(editingStep.conditions as Record<string, unknown>) }
                    : {};
            const stepAction = normalizeWorkflowStepAction(vals.action);
            const initialSignOnly = Boolean(vals.initialSignOnly);
            extras.initialSignOnly = initialSignOnly;
            extras.conditions = {
                ...prevConditions,
                ...(selectedRecipients.length
                    ? { notifications: { email: { recipients: selectedRecipients } } }
                    : {}),
                ...(vals.minValue ? { minValue: Number(vals.minValue) } : {}),
            };
            if (initialSignOnly) {
                (extras.conditions as Record<string, unknown>).initialSignOnly = true;
            } else {
                delete (extras.conditions as Record<string, unknown>).initialSignOnly;
            }
            if (Object.keys(extras.conditions).length === 0) extras.conditions = undefined;

            // Cập nhật ký tuần tự: nếu người dùng xóa hết thì cũng xóa hẳn khỏi step
            extras.subAssignees = subAssigneesList.map((sa, i) => ({ ...sa, signOrder: i + 1 }));
            // Cập nhật cấu hình gửi lại: nếu tắt switch hoặc không chọn bước thì xóa giá trị cũ
            extras.sendBackToStep = enableSendBack && vals.sendBackToStep ? vals.sendBackToStep : undefined;
            delete vals.sendBackToStep;
            delete vals.assigneeValue;
            delete vals.notificationRecipients;

            if (editingStep) {
                setSteps(prev => {
                    let arr = prev.map(s => s.id === editingStep.id ? { ...editingStep, ...vals, action: stepAction, ...extras } : s);
                    if (vals.order !== editingStep.order) {
                        const targetIdx = Math.max(0, Math.min(arr.length - 1, vals.order - 1));
                        const currentIdx = arr.findIndex(s => s.id === editingStep.id);
                        const [moved] = arr.splice(currentIdx, 1);
                        arr.splice(targetIdx, 0, moved);
                        arr = arr.map((s, i) => ({ ...s, order: i + 1 }));
                    }
                    return arr;
                });
                message.success('Đã cập nhật bước');
            } else {
                setSteps(prev => {
                    const newStep: FlowStep = {
                        id: Date.now().toString(),
                        order: vals.order,
                        name: vals.name,
                        action: stepAction,
                        assigneeType: aType,
                        assigneeId: aId,
                        deadline: vals.deadline ?? 0,
                        allowDelegate: vals.allowDelegate ?? false,
                        condition: vals.condition,
                        ...extras,
                    };
                    const targetIdx = Math.max(0, Math.min(prev.length, vals.order - 1));
                    const arr = [...prev];
                    arr.splice(targetIdx, 0, newStep);
                    return arr.map((s, i) => ({ ...s, order: i + 1 }));
                });
                message.success('Đã thêm bước mới');
            }
            setStepModal(false);
        });
    };

    const saveWorkflow = async () => {
        try {
            const values = await form.validateFields();
            if (steps.length === 0) {
                message.error({
                    content: (
                        <div style={{ textAlign: 'center', minWidth: 280 }}>
                            <div className="font-semibold" style={{ fontSize: '15px' }}>Quy trình trống.</div>
                            <div style={{ marginTop: 8, fontSize: '13px' }}>Vui lòng thêm ít nhất 1 bước.</div>
                        </div>
                    ),
                    style: { marginTop: '25vh' },
                    duration: 5
                });
                return;
            }

            // Validate "người thực hiện chính" để tránh tạo luồng bị thiếu người xử lý.
            for (const s of steps) {
                if ((s.assigneeType === 'role' || s.assigneeType === 'user' || s.assigneeType === 'department_head') && !s.assigneeId) {
                    message.error({
                        content: (
                            <div style={{ textAlign: 'center', minWidth: 280 }}>
                                <div className="font-semibold" style={{ fontSize: '15px' }}>Thiếu thông tin.</div>
                                <div style={{ marginTop: 8, fontSize: '13px' }}>
                                    Bước "{s.name}": Vui lòng chọn người thực hiện chính.
                                </div>
                            </div>
                        ),
                        style: { marginTop: '25vh' },
                        duration: 5
                    });
                    return;
                }
                if (s.assigneeType === 'department_head' && isInvalidDepartmentHeadTarget(s.assigneeId)) {
                    message.error({
                        content: (
                            <div style={{ textAlign: 'center', minWidth: 280 }}>
                                <div className="font-semibold" style={{ fontSize: '15px' }}>Sai loại đơn vị.</div>
                                <div style={{ marginTop: 8, fontSize: '13px' }}>
                                    Bước "{s.name}": Vui lòng chọn phòng ban nghiệp vụ.
                                </div>
                            </div>
                        ),
                        style: { marginTop: '25vh' },
                        duration: 5
                    });
                    return;
                }

                for (const sa of s.subAssignees ?? []) {
                    if ((sa.assigneeType === 'role' || sa.assigneeType === 'user' || sa.assigneeType === 'department_head') && !sa.assigneeId) {
                        message.error({
                            content: (
                                <div style={{ textAlign: 'center', minWidth: 280 }}>
                                    <div className="font-semibold" style={{ fontSize: '15px' }}>Thiếu thông tin.</div>
                                    <div style={{ marginTop: 8, fontSize: '13px' }}>
                                        Bước "{s.name}" (người ký #{sa.signOrder ?? ''}): Vui lòng chọn người cụ thể trong ký tuần tự.
                                    </div>
                                </div>
                            ),
                            style: { marginTop: '25vh' },
                            duration: 5
                        });
                        return;
                    }
                    if (sa.assigneeType === 'department_head' && isInvalidDepartmentHeadTarget(sa.assigneeId)) {
                        message.error({
                            content: (
                                <div style={{ textAlign: 'center', minWidth: 280 }}>
                                    <div className="font-semibold" style={{ fontSize: '15px' }}>Sai loại đơn vị.</div>
                                    <div style={{ marginTop: 8, fontSize: '13px' }}>
                                        Bước "{s.name}" (người ký #{sa.signOrder}): Vui lòng chọn phòng ban nghiệp vụ.
                                    </div>
                                </div>
                            ),
                            style: { marginTop: '25vh' },
                            duration: 5
                        });
                        return;
                    }
                }
            }

            const validActions = ['submit', 'review', 'approve', 'sign', 'publish'];
            const payload = {
                name: values.name,
                code: String(values.code).toUpperCase(),
                description: values.description,
                documentTypeId: values.documentTypeId,
                domainId: values.DomainId ?? undefined,
                status: values.status,
                steps: steps.map((s, i) => {
                    const action = normalizeWorkflowStepAction(s.action);
                    const actionType = validActions.includes(action) ? action : 'review';
                    return {
                    stepOrder: i + 1,
                    stepName: s.name,
                    actionType,
                    assigneeType: s.assigneeType,
                    assigneeId: s.assigneeId,
                    deadlineHours: s.deadline > 0 ? s.deadline : undefined,
                    allowDelegate: s.allowDelegate ?? false,
                    sendBackToStep: s.sendBackToStep || undefined,
                    conditions: (() => {
                        const base =
                            s.conditions && typeof s.conditions === 'object'
                                ? { ...(s.conditions as Record<string, unknown>) }
                                : {};
                        const initialOnly = s.initialSignOnly;
                        if (initialOnly) base.initialSignOnly = true;
                        else delete base.initialSignOnly;
                        return Object.keys(base).length ? base : undefined;
                    })(),
                    assignees: s.subAssignees?.length
                        ? s.subAssignees.map(sa => ({
                            signOrder: sa.signOrder,
                            assigneeType: sa.assigneeType,
                            assigneeId: sa.assigneeId,
                            deadlineHours: sa.deadline > 0 ? sa.deadline : undefined,
                            allowDelegate: sa.allowDelegate,
                        }))
                        : undefined,
                };
                }),
            };

            setSaving(true);
            if (isEdit) {
                await workflowService.updateWorkflow(Number(id), payload);
            } else {
                await workflowService.createWorkflow(payload);
            }
            message.success(isEdit ? 'Đã cập nhật quy trình' : 'Đã tạo quy trình');
            navigate(-1);
        } catch (err: any) {
            const msg = err?.errorFields 
                ? 'Kiểm tra thông tin. Vui lòng kiểm tra các trường bắt buộc'
                : (err?.response?.data?.message ?? 'Lưu quy trình thất bại');
            
            const parts = msg.split('. ');
            message.error({
                content: (
                    <div style={{ textAlign: 'center', minWidth: 300 }}>
                        <div className="font-semibold" style={{ fontSize: '15px' }}>
                            {parts[0]}{parts.length > 1 ? '.' : ''}
                        </div>
                        {parts.length > 1 && (
                            <div style={{ marginTop: 8, fontSize: '13px' }}>
                                {parts[1]}{parts.length > 2 ? '.' : ''}
                            </div>
                        )}
                        {parts.length > 2 && (
                            <div style={{ marginTop: 4, fontSize: '13px', opacity: 0.85 }}>
                                {parts[2]}
                            </div>
                        )}
                    </div>
                ),
                style: { marginTop: '25vh' },
                duration: 6
            });
        } finally {
            setSaving(false);
        }
    };

    const totalHours = useMemo(() => steps.reduce((a, s) => a + (s.deadline || 0), 0), [steps]);

    return (
        <div style={{ minHeight: 'calc(100vh - 64px)', background: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
            {/* Sticky Header */}
            <div style={{
                position: 'sticky', top: 0, zIndex: 20,
                background: 'white', borderBottom: '1px solid #e2e8f0',
                padding: isMobile ? '10px 12px' : '12px 24px',
                display: 'flex', alignItems: isMobile ? 'stretch' : 'center', justifyContent: 'space-between',
                flexDirection: isMobile ? 'column' : 'row',
                gap: isMobile ? 12 : 0,
                boxShadow: '0 1px 8px rgba(0,0,0,.04)',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
                    <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} />
                    <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
                            {isEdit ? 'Chỉnh sửa quy trình' : 'Tạo quy trình mới'}
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>Cấu hình luồng xử lý và các bước phê duyệt</div>
                    </div>
                </div>

                <div style={{ width: isMobile ? '100%' : 100, textAlign: isMobile ? 'left' : 'right' }}>
                    <Button onClick={() => navigate(-1)} block={isMobile}>Hủy</Button>
                </div>
            </div>

            <div style={{ maxWidth: 1400, margin: '0 auto', padding: isMobile ? '16px 12px' : '24px 16px', width: '100%', flex: 1 }}>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 600px', gap: isMobile ? 16 : 24 }}>

                    {/* Left Column: General Configuration */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                        <div style={{ background: 'white', borderRadius: 16, border: '1px solid #e2e8f0', padding: isMobile ? '16px 12px 10px' : '24px 24px 10px 24px', boxShadow: '0 1px 4px rgba(0,0,0,.04)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                                <div style={{ width: 4, height: 20, background: 'var(--primary)', borderRadius: 4 }} />
                                <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Thông tin cấu hình</span>
                            </div>

                            <Form form={form} layout="vertical" size="middle">
                                <Form.Item label="Tên quy trình" name="name" rules={[{ required: true, message: 'Nhập tên quy trình' }]} style={{ marginBottom: 5 }}>
                                    <Input placeholder="VD: Quy trình ký..." />
                                </Form.Item>
                                <Form.Item
                                    label="Mã quy trình"
                                    name="code"
                                    rules={[
                                        { required: true, message: 'Nhập mã quy trình' },
                                        { max: 20, message: 'Mã quy trình tối đa 20 ký tự' },
                                    ]}
                                    style={{ marginBottom: 5 }}
                                >
                                    <Input placeholder="Mã WF (tối đa 20 ký tự)" maxLength={20} style={{ textTransform: 'uppercase' }} />
                                </Form.Item>

                                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 5 }}>
                                    <Form.Item label="Loại văn bản" name="documentTypeId" style={{ marginBottom: 5 }}>
                                        <Select placeholder="Chọn loại VB" allowClear style={{ width: '100%' }} onChange={handleDocTypeChange}>
                                            {docTypes.map(dt => (
                                                <Select.Option key={dt.id} value={dt.id}>{dt.name}</Select.Option>
                                            ))}
                                        </Select>
                                    </Form.Item>
                                    <Form.Item label="Trạng thái" name="status" initialValue="draft" style={{ marginBottom: 5 }}>
                                        <Select options={[
                                            { value: 'draft', label: 'Nháp' },
                                            { value: 'active', label: 'Hoạt động' },
                                            { value: 'inactive', label: 'Đã ngưng' },
                                        ]} />
                                    </Form.Item>
                                </div>
                                <Form.Item label="Lĩnh vực Phân quyền (Domain)" name="DomainId" style={{ marginBottom: 5 }}>
                                    <Select placeholder="Chọn lĩnh vực..." allowClear options={domains.map(d => ({ value: d.id, label: d.name }))} />
                                </Form.Item>
                                <Form.Item label="Mô tả" name="description" style={{ marginBottom: 0 }}>
                                    <Input.TextArea rows={3} placeholder="Mô tả tóm tắt..." />
                                </Form.Item>
                            </Form>
                        </div>

                        <div style={{ background: 'white', borderRadius: 16, border: '1px solid #e2e8f0', padding: '20px', boxShadow: '0 1px 4px rgba(0,0,0,.04)' }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <SyncOutlined style={{ color: '#4f46e5' }} /> Tổng quát
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                                <span style={{ fontSize: 13, color: '#64748b' }}>Số bước</span>
                                <span style={{ fontWeight: 800, fontSize: 16, color: '#4f46e5' }}>{steps.length}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                                <span style={{ fontSize: 13, color: '#64748b' }}>Tổng thời gian</span>
                                <span style={{ fontWeight: 700, fontSize: 13, color: '#3b82f6' }}>{totalHours} giờ</span>
                            </div>

                            {steps.length > 0 && (
                                <>
                                    <Divider style={{ margin: '12px 0' }} />
                                    <div style={{ fontSize: 11, color: '#64748b', marginBottom: 10, fontWeight: 600 }}>CẤU TRÚC LUỒNG</div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px' }}>
                                        {steps.map((s, idx) => (
                                            <div key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center', background: '#f8fafc', padding: '4px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                                                <div style={{ width: 14, height: 14, borderRadius: 4, background: '#4f46e5', color: 'white', fontSize: 8, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {idx + 1}
                                                </div>
                                                <span style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>{s.name}</span>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Right Column: Step Designer */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                        <div style={{ background: 'white', borderRadius: 16, border: '1px solid #e2e8f0', padding: isMobile ? '16px 12px 10px' : '24px 24px 10px 24px', boxShadow: '0 1px 4px rgba(0,0,0,.04)', flex: 1 }}>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: isMobile ? 'stretch' : 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 24,
                                    flexDirection: isMobile ? 'column' : 'row',
                                    gap: isMobile ? 10 : 0,
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <div style={{ width: 4, height: 20, background: '#3b82f6', borderRadius: 4 }} />
                                    <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>Thiết kế luồng xử lý</span>
                                </div>
                                <Button type="primary" icon={<PlusOutlined />} onClick={openAdd} block={isMobile}>Thêm bước</Button>
                            </div>

                            {steps.some(s => s.order === 1 && s.assigneeType === 'block_head') && 
                             steps.some(s => (s.action === 'sign' || s.action === 'initial_sign') && s.assigneeType === 'tgd') && (
                                <Alert
                                    message="Cảnh báo: Tiềm ẩn sự trùng lặp vai trò"
                                    description="Quy trình này có nhiều bước phê duyệt/ký số có thể hội tụ về cùng một người (ví dụ: Trưởng khối đồng thời là Tổng Giám đốc). Nếu điều này xảy ra, một người sẽ phải thực hiện ký nhiều lần trên cùng một văn bản. Vui lòng kiểm tra lại luồng hoặc thiết lập người ký thay phù hợp."
                                    type="warning"
                                    showIcon
                                    style={{ marginBottom: 20, borderRadius: 12 }}
                                />
                            )}

                            {steps.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '60px 0', color: '#94a3b8', background: '#f8fafc', borderRadius: 12, border: '2px dashed #e2e8f0' }}>
                                    <div style={{ fontSize: 48, marginBottom: 12 }}>📋</div>
                                    <div style={{ fontWeight: 600, fontSize: 16, color: '#64748b' }}>Chưa có bước nào trong quy trình</div>
                                    <div style={{ fontSize: 13, marginTop: 4 }}>Nhấn "Thêm bước" để bắt đầu thiết kế luồng trình ký</div>
                                </div>
                            ) : (
                                <div style={{ position: 'relative', maxWidth: 800, margin: '0 auto' }}>
                                    {/* START node */}
                                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                                        <div style={{ background: '#10b981', color: 'white', borderRadius: 24, padding: '4px 16px', fontSize: 11, fontWeight: 800, letterSpacing: 1, boxShadow: '0 2px 8px rgba(16,185,129,.25)' }}>
                                            🚀 BẮT ĐẦU
                                        </div>
                                    </div>

                                    {steps.map((step, idx) => {
                                        const cfg = ACTION_CFG[step.action] || ACTION_CFG.review;
                                        const assigneeLabel = getAssigneeLabel(step.assigneeType, step.assigneeId);
                                        const hasSubs = step.subAssignees && step.subAssignees.length > 0;
                                        const hasSendBack = !!step.sendBackToStep;
                                        const sendBackTarget = hasSendBack ? steps.find(s => s.order === step.sendBackToStep) : null;
                                        return (
                                            <div key={step.id}>
                                                {/* Arrow connector */}
                                                <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0' }}>
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                        <div style={{ width: 2, height: 20, background: '#cbd5e1' }} />
                                                        <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '8px solid #cbd5e1' }} />
                                                    </div>
                                                </div>

                                                {/* Step card */}
                                                <div
                                                    style={{
                                                        border: `1.5px solid ${cfg.border}`,
                                                        borderRadius: 12, padding: '10px 16px',
                                                        background: cfg.bg,
                                                        position: 'relative',
                                                        boxShadow: '0 2px 8px rgba(0,0,0,.01)',
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', gap: 12 }}>
                                                        <div style={{
                                                            width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                                                            background: cfg.color, color: 'white',
                                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                            fontWeight: 800, fontSize: 14, boxShadow: `0 3px 8px ${cfg.color}30`,
                                                        }}>
                                                            {step.order}
                                                        </div>

                                                        <div style={{ flex: 1, minWidth: 0 }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                                                                <span style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }} className="truncate">{step.name}</span>
                                                                <Tag style={{ color: cfg.color, borderColor: cfg.border, background: 'white', fontSize: 10, padding: '0 6px', margin: 0 }}>
                                                                    {cfg.label}
                                                                </Tag>
                                                                {hasSubs && (
                                                                    <Tag icon={<TeamOutlined />} color="processing" style={{ fontSize: 10, padding: '0 6px', margin: 0 }}>
                                                                        {step.subAssignees!.length} người ký
                                                                    </Tag>
                                                                )}
                                                                {hasSendBack && (
                                                                    <Tag icon={<RollbackOutlined />} color="error" style={{ fontSize: 10, padding: '0 6px', margin: 0 }}>
                                                                        Từ chối
                                                                    </Tag>
                                                                )}
                                                                {step.notificationRecipients?.length ? (
                                                                    <Tooltip title={(step.notificationRecipients || []).map(getNotificationLabel).join(', ')}>
                                                                        <Tag icon={<MailOutlined />} color="cyan" style={{ fontSize: 10, padding: '0 6px', margin: 0 }}>
                                                                            Thông báo {step.notificationRecipients?.length ?? 0}
                                                                        </Tag>
                                                                    </Tooltip>
                                                                ) : null}
                                                                {step.initialSignOnly ? (
                                                                    <Tag color="gold" style={{ fontSize: 10, padding: '0 6px', margin: 0 }}>
                                                                        Ký nháy
                                                                    </Tag>
                                                                ) : null}
                                                            </div>
                                                            <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#64748b', flexWrap: 'wrap' }}>
                                                                <span style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0, overflowWrap: 'anywhere' }}>
                                                                    <span style={{ fontSize: 13, flex: '0 0 auto' }}>👤</span> {assigneeLabel}
                                                                </span>
                                                                <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                                                    <span style={{ fontSize: 13 }}>⏱️</span> {step.deadline > 0 ? `${step.deadline}h` : 'No limit'}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', rowGap: 2, columnGap: 4 }}>
                                                            {canConfigureInitialSignForAction(step.action) && (
                                                                <Tooltip title="Người nhận chỉ thấy giao diện ký nháy (ảnh), không ký số CA">
                                                                    <Checkbox
                                                                        checked={!!step.initialSignOnly}
                                                                        onChange={(e) => setStepInitialSignOnly(step.id, e.target.checked)}
                                                                        style={{ fontSize: 11, whiteSpace: 'nowrap' }}
                                                                    >
                                                                        Ký nháy
                                                                    </Checkbox>
                                                                </Tooltip>
                                                            )}
                                                            <Tooltip title="Lên"><Button type="text" size="small" icon={<ArrowUpOutlined style={{ fontSize: 12 }} />} disabled={idx === 0} onClick={() => moveStep(step.id, 'up')} /></Tooltip>
                                                            <Tooltip title="Xuống"><Button type="text" size="small" icon={<ArrowDownOutlined style={{ fontSize: 12 }} />} disabled={idx === steps.length - 1} onClick={() => moveStep(step.id, 'down')} /></Tooltip>
                                                            <Tooltip title="Sửa"><Button type="text" size="small" icon={<EditOutlined style={{ fontSize: 12 }} />} onClick={() => openEdit(step)} /></Tooltip>
                                                            <Tooltip title="Xóa"><Button type="text" size="small" icon={<DeleteOutlined style={{ fontSize: 12 }} />} danger onClick={() => deleteStep(step.id)} /></Tooltip>
                                                        </div>
                                                    </div>

                                                    {/* Sub-assignees detail */}
                                                    {hasSubs && (
                                                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px dashed ${cfg.border}` }}>
                                                            <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                                                <TeamOutlined /> THỨ TỰ KÝ TUẦN TỰ
                                                            </div>
                                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                                {step.subAssignees!.map((sa, si) => {
                                                                    const isLastSub = si === step.subAssignees!.length - 1 && step.subAssignees!.length > 1;
                                                                    return (
                                                                        <React.Fragment key={si}>
                                                                            <div style={{
                                                                                display: 'flex', alignItems: 'center', gap: 4,
                                                                                background: isLastSub ? '#eef2ff' : 'white', padding: '2px 8px', borderRadius: 6,
                                                                                border: isLastSub ? '2px solid #818cf8' : '1px solid #e2e8f0', fontSize: 11,
                                                                            }}>
                                                                                <span style={{ fontWeight: 800, color: cfg.color, fontSize: 10 }}>{sa.signOrder}.</span>
                                                                                <span style={{ color: '#475569' }}>
                                                                                    {getAssigneeLabel(sa.assigneeType, sa.assigneeId)}
                                                                                </span>
                                                                                {isLastSub ? (
                                                                                    <Tag color="purple" style={{ fontSize: 9, padding: '0 4px', lineHeight: '16px', margin: 0 }}>{cfg.label}</Tag>
                                                                                ) : (
                                                                                    <Tag color="default" style={{ fontSize: 9, padding: '0 4px', lineHeight: '16px', margin: 0, color: '#64748b' }}>Ký duyệt</Tag>
                                                                                )}
                                                                                {sa.deadline > 0 && <span style={{ color: '#94a3b8' }}>({sa.deadline}h)</span>}
                                                                                {sa.allowDelegate && (
                                                                                    <Tooltip title="Có thể ủy quyền">
                                                                                        <UserSwitchOutlined style={{ color: '#f59e0b', fontSize: 10 }} />
                                                                                    </Tooltip>
                                                                                )}
                                                                            </div>
                                                                            {si < step.subAssignees!.length - 1 && <span style={{ color: '#cbd5e1' }}>→</span>}
                                                                        </React.Fragment>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Send-back info */}
                                                    {hasSendBack && sendBackTarget && (
                                                        <div style={{ marginTop: 6, fontSize: 11, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 4 }}>
                                                            <RollbackOutlined /> Sau khi từ chối quay về: Bước {sendBackTarget.order}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {/* END connector + node */}
                                    <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                            <div style={{ width: 2, height: 20, background: '#cbd5e1' }} />
                                            <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '8px solid #cbd5e1' }} />
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                                        <div style={{ background: '#475569', color: 'white', borderRadius: 24, padding: '4px 16px', fontSize: 11, fontWeight: 800, letterSpacing: 1, boxShadow: '0 2px 8px rgba(71,85,105,.25)' }}>
                                            🏁 KẾT THÚC
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Sticky Footer */}
            <div style={{
                position: 'sticky', bottom: 0, zIndex: 20,
                background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(8px)',
                borderTop: '1px solid #e2e8f0', padding: isMobile ? '12px' : '12px 24px',
                display: 'flex', alignItems: 'stretch', justifyContent: 'space-between',
                flexDirection: isMobile ? 'column' : 'row',
                gap: isMobile ? 10 : 0,
                boxShadow: '0 -1px 8px rgba(0,0,0,.04)',
            }}>
                <Button
                    size="large"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate(-1)}
                    style={{ borderRadius: 8 }}
                    block={isMobile}
                >
                    Hủy bỏ
                </Button>

                <div style={{ display: 'flex', gap: 12, flexDirection: isMobile ? 'column' : 'row', width: isMobile ? '100%' : 'auto' }}>
                    <Button
                        type="primary"
                        size="large"
                        icon={<SaveOutlined />}
                        loading={saving}
                        onClick={saveWorkflow}
                        block={isMobile}
                        style={{ background: 'var(--primary-gradient)', border: 'none', borderRadius: 8, padding: isMobile ? undefined : '0 40px', fontWeight: 700 }}
                    >
                        {isEdit ? 'Cập nhật quy trình' : 'Lưu quy trình mới'}
                    </Button>
                </div>
            </div>

            {/* Add/Edit Step Modal */}
            <Modal
                title={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 4, height: 18, background: '#3b82f6', borderRadius: 4 }} />
                        <span style={{ fontWeight: 700 }}>{editingStep ? 'Chỉnh sửa bước' : 'Thêm bước mới'}</span>
                    </div>
                }
                open={stepModal}
                onOk={saveStep}
                onCancel={() => setStepModal(false)}
                okText="Lưu bước"
                cancelText="Hủy"
                width={isMobile ? '100%' : 950}
                style={isMobile ? { top: 8, maxWidth: '100vw', margin: '0 auto', paddingBottom: 0 } : undefined}
                styles={isMobile ? { body: { maxHeight: 'calc(100dvh - 140px)', overflow: 'auto' } } : undefined}
                okButtonProps={{ size: 'large', block: isMobile }}
                cancelButtonProps={{ size: 'large', block: isMobile }}
            >
                <Form form={stepForm} layout="vertical" size="middle" style={{ marginTop: 16 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: isMobile ? 16 : 24 }}>
                        {/* Left Column: Core Step Info */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 80px', gap: 12 }}>
                                <Form.Item label="Tên bước" name="name" rules={[{ required: true, message: 'Nhập tên bước' }]} style={{ marginBottom: 12 }}>
                                    <Input placeholder="VD: Xét duyệt, Ký số..." />
                                </Form.Item>
                                <Form.Item label="Thứ tự" name="order" initialValue={steps.length + 1} style={{ marginBottom: 12 }}>
                                    <InputNumber min={1} max={steps.length + 1} style={{ width: '100%' }} />
                                </Form.Item>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
                                <Form.Item label="Hành động" name="action" rules={[{ required: true, message: 'Chọn hành động' }]} style={{ marginBottom: 12 }}>
                                    <Select
                                        placeholder="Chọn hành động"
                                        onChange={(v: string) => {
                                            const action = normalizeWorkflowStepAction(v);
                                            setModalAction(action);
                                            stepForm.setFieldsValue({ 
                                                assigneeValue: undefined,
                                                allowDelegate: ['approve', 'sign'].includes(action),
                                                initialSignOnly: false,
                                            });
                                        }}
                                    >
                                        {Object.entries(ACTION_CFG).filter(([key]) => !['reject', 'request', 'initial_sign'].includes(key)).map(([key, cfg]) => (
                                            <Select.Option key={key} value={key}>
                                                <span style={{ color: cfg.color, display: 'flex', alignItems: 'center', gap: 6 }}>
                                                    {cfg.icon} {cfg.label}
                                                </span>
                                            </Select.Option>
                                        ))}
                                    </Select>
                                </Form.Item>
                                <Form.Item label="Thời hạn (giờ)" name="deadline" style={{ marginBottom: 12 }}>
                                    <InputNumber min={0} max={720} placeholder="0 = không giới hạn" style={{ width: '100%' }} />
                                </Form.Item>
                            </div>

                            <Form.Item
                                label="Người thực hiện chính"
                                name="assigneeValue"
                                rules={[{ required: true, message: 'Chọn người thực hiện' }]}
                                style={{ marginBottom: 12 }}
                                help={
                                    modalAction === 'submit'
                                        ? <span style={{ color: '#0ea5e9', fontSize: 11 }}>Trình ký: mọi vai trò đều có thể thực hiện</span>
                                        : modalAction === 'review'
                                            ? <span style={{ color: '#3b82f6', fontSize: 11 }}>Xét duyệt: Pháp chế kiểm tra (không qua Văn thư)</span>
                                            : modalAction === 'approve'
                                                ? <span style={{ color: '#10b981', fontSize: 11 }}>Ký duyệt: Trưởng phòng hoặc Giám đốc (có thể ký tuần tự; bật Ký nháy nếu chỉ cần ô ảnh)</span>
                                                : modalAction === 'sign'
                                                    ? <span style={{ color: '#4f46e5', fontSize: 11 }}>Ký số: Giám đốc / PTGD / Trưởng khối (có thể ký tuần tự)</span>
                                                    : modalAction === 'publish'
                                                        ? <span style={{ color: '#8b5cf6', fontSize: 11 }}>Ban hành: Văn thư, Trưởng phòng hoặc Lãnh đạo</span>
                                                        : undefined
                                }
                            >
                                <Select
                                    placeholder={!modalAction ? 'Vui lòng chọn hành động trước' : 'Chọn vai trò / phòng ban cụ thể'}
                                    showSearch
                                    optionFilterProp="label"
                                    options={assigneeOptions}
                                    disabled={!modalAction}
                                />
                            </Form.Item>

                            {['approve', 'sign'].includes(modalAction) && (
                                <Form.Item 
                                    name="allowDelegate" 
                                    label={
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <span>Cho phép ký hộ / ủy quyền</span>
                                            <Tooltip title="Cho phép người xử lý chuyển văn bản cho người khác ký thay">
                                                <UserSwitchOutlined style={{ color: '#64748b' }} />
                                            </Tooltip>
                                        </div>
                                    } 
                                    valuePropName="checked"
                                    style={{ marginBottom: 12 }}
                                >
                                    <Switch />
                                </Form.Item>
                            )}



                            <Form.Item label="Điều kiện kích hoạt (mô tả)" name="condition" style={{ marginBottom: 12 }}>
                                <Input.TextArea rows={2} placeholder="VD: Áp dụng khi giá trị hợp đồng > 1 tỷ đồng" />
                            </Form.Item>

                            <Form.Item label="Giá trị hợp đồng tối thiểu (VNĐ)" name="minValue" style={{ marginBottom: 0 }}>
                                <InputNumber
                                    min={0}
                                    style={{ width: '100%' }}
                                    placeholder="Ví dụ: 1000000000"
                                    formatter={value => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                                    parser={(value) => (value ? value.replace(/\$\s?|(,*)/g, '') : '') as any}
                                />
                            </Form.Item>
                        </div>

                        {/* Right Column: Advanced Assignees & Logic */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {canConfigureInitialSignForAction(modalAction) && (
                                <div style={{ background: '#fffbeb', borderRadius: 12, border: '1px solid #fde68a', padding: '12px 16px' }}>
                                    <Form.Item
                                        name="initialSignOnly"
                                        valuePropName="checked"
                                        style={{ marginBottom: 0 }}
                                    >
                                        <Checkbox>
                                            <span style={{ fontWeight: 600 }}>Ký nháy</span>
                                            <span style={{ display: 'block', fontSize: 11, color: '#92400e', fontWeight: 400, marginTop: 2 }}>
                                                Người nhận bước này chỉ thấy ô ký nháy (ảnh), không hiện ký số / CA.
                                            </span>
                                        </Checkbox>
                                    </Form.Item>
                                </div>
                            )}
                            {/* Sub-assignees: multiple sequential signers (chỉ cho Ký duyệt / Ký số) */}
                            {['approve', 'sign'].includes(modalAction) && (
                                <div style={{ background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0', padding: '16px', flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <div style={{ width: 32, height: 32, background: '#e0e7ff', color: '#4f46e5', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                <TeamOutlined style={{ fontSize: 16 }} />
                                            </div>
                                            <div>
                                                <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>Ký tuần tự</div>
                                                <div style={{ fontSize: 11, color: '#64748b' }}>Thêm nhiều người ký cho bước này</div>
                                            </div>
                                        </div>
                                        <Tooltip title="Văn bản chuyển tuần tự từ người đầu tiên đến cuối cùng. Người cuối cùng là người ký chính. Ký số có thể gán cho Giám đốc/Ban GĐ hoặc Trưởng khối.">
                                            <QuestionCircleOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
                                        </Tooltip>
                                    </div>

                                    {subAssigneesList.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                                            {subAssigneesList.map((sa, idx) => (
                                                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: isMobile ? 'wrap' : 'nowrap', background: 'white', padding: '8px', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,.03)' }}>
                                                    <span style={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, width: 18 }}>{idx + 1}</span>
                                                    <Select
                                                        size="small" style={{ flex: 1 }}
                                                        value={encodeAssignee(sa.assigneeType, sa.assigneeId)}
                                                        placeholder="Chọn..."
                                                        showSearch optionFilterProp="label"
                                                        options={getFilteredAssigneeOptions(modalAction)}
                                                        onChange={v => {
                                                            const { type, id: newId } = decodeAssignee(v);
                                                            setSubAssigneesList(prev => prev.map((s, i) => i === idx ? { ...s, assigneeType: type, assigneeId: newId } : s));
                                                        }}
                                                    />
                                                    <InputNumber
                                                        size="small" min={0} max={720} value={sa.deadline}
                                                        style={{ width: 65 }} placeholder="h"
                                                        onChange={v => setSubAssigneesList(prev => prev.map((s, i) => i === idx ? { ...s, deadline: v ?? 0 } : s))}
                                                    />
                                                    <Tooltip title="Cho phép ủy quyền">
                                                        <Switch
                                                            size="small" checked={sa.allowDelegate}
                                                            onChange={v => setSubAssigneesList(prev => prev.map((s, i) => i === idx ? { ...s, allowDelegate: v } : s))}
                                                        />
                                                    </Tooltip>
                                                    <Button type="text" danger size="small" icon={<MinusCircleOutlined />}
                                                        onClick={() => setSubAssigneesList(prev => prev.filter((_, i) => i !== idx))}
                                                    />
                                                </div>
                                            ))}

                                            {/* Hiển thị Người thực hiện chính là người ký cuối cùng (Ký chính) */}
                                            <Form.Item shouldUpdate={(prev, curr) => prev.assigneeValue !== curr.assigneeValue} noStyle>
                                                {({ getFieldValue }) => {
                                                    const val = getFieldValue('assigneeValue');
                                                    if (!val) return null;
                                                    const { type, id } = decodeAssignee(val);
                                                    return (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f0fdf4', padding: '8px', borderRadius: 8, border: '1px dashed #22c55e' }}>
                                                            <span style={{ fontWeight: 800, color: '#16a34a', fontSize: 11, width: 18 }}>{subAssigneesList.length + 1}</span>
                                                            <div style={{ flex: 1, fontSize: 12, color: '#15803d', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                                                                <CheckCircleOutlined style={{ fontSize: 14 }} />
                                                                Ký chính: {getAssigneeLabel(type, id)}
                                                            </div>
                                                            <Tag color="success" style={{ margin: 0, fontSize: 10 }}>Người thực hiện chính</Tag>
                                                        </div>
                                                    );
                                                }}
                                            </Form.Item>
                                        </div>
                                    )}
                                    <Button
                                        type="dashed" icon={<PlusOutlined />} block
                                        onClick={() => setSubAssigneesList(prev => [
                                            ...prev,
                                            { signOrder: prev.length + 1, assigneeType: 'role', assigneeId: undefined, deadline: 24, allowDelegate: false },
                                        ])}
                                        style={{ borderRadius: 8 }}
                                    >
                                        Thêm người thực hiện
                                    </Button>
                                </div>
                            )}

                            {/* Thông báo email — bước cuối (cột phải) */}
                            <Form.Item shouldUpdate>
                                {() => {
                                    const order = stepForm.getFieldValue('order') ?? (editingStep?.order ?? steps.length + 1);
                                    const showNotificationField = ['approve', 'sign', 'publish'].includes(modalAction) && isFinalStep(order);
                                    return showNotificationField ? (
                                        <div style={{ background: '#f0f9ff', borderRadius: 12, border: '1px solid #bae6fd', padding: '16px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                                                <div style={{ width: 32, height: 32, background: '#e0f2fe', color: '#0284c7', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    <MailOutlined style={{ fontSize: 16 }} />
                                                </div>
                                                <div>
                                                    <div style={{ fontWeight: 700, fontSize: 13, color: '#0c4a6e' }}>Thông báo qua email (bước cuối)</div>
                                                    <div style={{ fontSize: 11, color: '#0369a1' }}>Khi bước này hoàn thành (đặc biệt Ban hành), hệ thống gửi email qua SMTP đã cấu hình</div>
                                                </div>
                                            </div>
                                            <Form.Item
                                                name="notificationRecipients"
                                                style={{ marginBottom: 0 }}
                                                help="Chọn nhân viên (có email trên hồ sơ) hoặc khách hàng trong danh bạ. Gõ tên hoặc email để lọc."
                                            >
                                                <Select
                                                    mode="multiple"
                                                    placeholder="Chọn người nhận email..."
                                                    options={notificationOptions}
                                                    optionFilterProp="label"
                                                    showSearch
                                                    listHeight={320}
                                                    dropdownStyle={{ maxHeight: 400 }}
                                                    filterOption={(input, option) => {
                                                        const s = input.toLowerCase();
                                                        const lbl = String((option as { label?: string })?.label ?? '').toLowerCase();
                                                        return lbl.includes(s);
                                                    }}
                                                    tagRender={(props) => {
                                                        const { label, value, closable, onClose } = props;
                                                        const v = String(value ?? '');
                                                        const text = (typeof label === 'string' && label)
                                                            ? label
                                                            : getNotificationLabel(v);
                                                        return (
                                                            <Tag closable={closable} onClose={onClose} style={{ marginRight: 4 }} color="blue">
                                                                {text}
                                                            </Tag>
                                                        );
                                                    }}
                                                />
                                            </Form.Item>
                                        </div>
                                    ) : null;
                                }}
                            </Form.Item>

                            {/* Send-back option */}
                            <Form.Item shouldUpdate={(prev, curr) => prev.order !== curr.order}>
                                {() => {
                                    const order = stepForm.getFieldValue('order');
                                    if (order === 1) return null;

                                    return (
                                        <div style={{ background: '#fef2f2', borderRadius: 12, border: '1px solid #fecaca', padding: '16px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: enableSendBack ? 12 : 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                    <div style={{ width: 32, height: 32, background: '#fee2e2', color: '#ef4444', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                        <RollbackOutlined style={{ fontSize: 16 }} />
                                                    </div>
                                                    <div>
                                                        <div style={{ fontWeight: 700, fontSize: 13, color: '#991b1b' }}>Từ chối</div>
                                                        <div style={{ fontSize: 11, color: '#dc2626' }}>Cho phép người xử lý từ chối và trả về bước trước</div>
                                                    </div>
                                                </div>
                                                <Switch size="small" checked={enableSendBack} onChange={setEnableSendBack} />
                                            </div>
                                            {enableSendBack && (
                                                            <Form.Item label="Từ chối về bước" name="sendBackToStep" style={{ marginBottom: 0, marginTop: 12 }}>
                                                    <Select placeholder="Chọn bước đích" allowClear style={{ width: '100%' }}>
                                                        {steps
                                                            .filter(s => s.order < order)
                                                            .map(s => (
                                                                <Select.Option key={s.order} value={s.order}>
                                                                    Bước {s.order}: {s.name}
                                                                </Select.Option>
                                                            ))}
                                                    </Select>
                                                </Form.Item>
                                            )}
                                        </div>
                                    );
                                }}
                            </Form.Item>
                        </div>
                    </div>
                </Form>
            </Modal>
        </div>
    );
};

export default WorkflowListPage;
