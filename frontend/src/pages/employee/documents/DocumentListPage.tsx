import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, Button, Tag, Input, Select, Space, Tabs, Popconfirm, message, Badge, Spin, Card, Pagination } from 'antd';
import {
    PlusOutlined,
    SearchOutlined,
    EyeOutlined,
    EditOutlined,
    DeleteOutlined,
    SendOutlined,
    FileTextOutlined,
    ClockCircleOutlined,
    CheckCircleOutlined,
    CloseCircleOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import documentService, { Document as Doc, DocStatus } from '../../../services/documentService';
import { TABLE_SCROLL_Y } from '@/constants/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { usePermissions } from '@/hooks/usePermissions';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';
import { useAuthStore } from '@/store/authStore';
import { navigateFromDocumentNotification } from '@/utils/notificationNavigation';

const STATUS_MAP: Record<DocStatus, { color: string; label: string; icon: React.ReactNode }> = {
    draft:      { color: 'default',  label: 'Nháp',           icon: <FileTextOutlined /> },
    submitted:  { color: 'blue',     label: 'Đã trình',       icon: <SendOutlined /> },
    reviewing:  { color: 'orange',   label: 'Đang duyệt',     icon: <ClockCircleOutlined /> },
    approved:   { color: 'geekblue', label: 'Đã duyệt',       icon: <CheckCircleOutlined /> },
    initial_signing: { color: 'gold', label: 'Đang ký nháy', icon: <ClockCircleOutlined /> },
    signing:    { color: 'purple',   label: 'Đang ký',        icon: <ClockCircleOutlined /> },
    signed:     { color: 'cyan',     label: 'Đã ký',          icon: <CheckCircleOutlined /> },
    publishing: { color: 'geekblue', label: 'Đang ban hành',  icon: <ClockCircleOutlined /> },
    published:  { color: 'green',    label: 'Đã ban hành',    icon: <CheckCircleOutlined /> },
    uploaded:   { color: 'green',    label: 'Đã upload',      icon: <CheckCircleOutlined /> },
    rejected:   { color: 'red',      label: 'Từ chối',        icon: <CloseCircleOutlined /> },
    cancelled:  { color: 'default',  label: 'Đã hủy',         icon: <CloseCircleOutlined /> },
    withdrawn:  { color: 'default',  label: 'Thu hồi',        icon: <CloseCircleOutlined /> },
    overdue:    { color: 'magenta',  label: 'Quá hạn',        icon: <ClockCircleOutlined /> },
};

const URGENCY_MAP: Record<string, { color: string; label: string }> = {
    thuong:  { color: 'default', label: 'Thường' },
    khan:    { color: 'orange',  label: 'Khẩn' },
    hoa_toc: { color: 'red',     label: 'Hỏa tốc' },
};

const MOBILE_MAX = '(max-width: 768px)';

const formatDate = (value?: string) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('vi-VN');
};

const DocumentListPage: React.FC = () => {
    const navigate = useNavigate();
    const currentUser = useAuthStore((s) => s.user);
    const { hasPermission } = usePermissions();
    const canCreate = hasPermission('DOC_CREATE');
    const isMobile = useMediaQuery(MOBILE_MAX);
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [myDocs, setMyDocs] = useState<Doc[]>([]);
    const [lookupDocs, setLookupDocs] = useState<Doc[]>([]);
    const [messageApi, contextHolder] = message.useMessage();
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [filterType, setFilterType] = useState<string>('all');
    const [activeTab, setActiveTab] = useState('all');
    const [mobilePage, setMobilePage] = useState(1);
    const pageSize = 10;

    const mergeDocs = (...lists: Doc[][]) => {
        const map = new Map<number, Doc>();
        lists.flat().forEach((doc) => map.set(doc.id, doc));
        return Array.from(map.values());
    };

    const allDocs = mergeDocs(myDocs, lookupDocs);
    const docs = activeTab === 'lookup'
        ? lookupDocs
        : activeTab === 'mine'
            ? myDocs
            : allDocs;

    const fetchDocs = useCallback(async () => {
        try {
            setLoading(true);
            const [myRes, incomingRes, outgoingRes] = await Promise.all([
                documentService.getDocuments({ limit: 100, filterType: 'my_documents' }),
                documentService.getDocuments({ limit: 100, filterType: 'incoming' }),
                documentService.getDocuments({ limit: 100, filterType: 'outgoing' }),
            ]);
            setMyDocs(myRes.data);
            setLookupDocs(mergeDocs(incomingRes.data, outgoingRes.data));
        } catch {
            messageApi.error('Không thể tải danh sách văn bản');
        } finally {
            setLoading(false);
        }
    }, [messageApi]);

    useEffect(() => { void fetchDocs(); }, [fetchDocs]);

    useEffect(() => {
        const handler = () => { void fetchDocs(); };
        window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
        return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    }, [fetchDocs]);

    useEffect(() => {
        const refreshIfVisible = () => {
            if (document.visibilityState === 'visible') {
                void fetchDocs();
            }
        };

        const intervalId = window.setInterval(refreshIfVisible, 15000);
        window.addEventListener('focus', refreshIfVisible);
        document.addEventListener('visibilitychange', refreshIfVisible);

        return () => {
            window.clearInterval(intervalId);
            window.removeEventListener('focus', refreshIfVisible);
            document.removeEventListener('visibilitychange', refreshIfVisible);
        };
    }, [fetchDocs]);

    const handleTabChange = (key: string) => {
        setActiveTab(key);
    };

    const openDocument = (docId: number) => {
        void navigateFromDocumentNotification(navigate, currentUser, {
            referenceType: 'document',
            referenceId: docId,
        } as any);
    };

    const IN_PROGRESS_STATUSES = ['submitted', 'reviewing', 'approved', 'initial_signing', 'signing', 'publishing'];
    const DONE_STATUSES = ['published', 'signed'];
    const CLOSED_STATUSES = ['cancelled', 'withdrawn'];
    const isInProgressDoc = (doc: Doc) =>
        IN_PROGRESS_STATUSES.includes(doc.status) ||
        ![
            'draft',
            'uploaded',
            'published',
            'signed',
            'rejected',
            'cancelled',
            'withdrawn',
            'overdue',
        ].includes(doc.status);

    const tabCounts = {
        all:        allDocs.length,
        mine:       myDocs.length,
        draft:      allDocs.filter(d => d.status === 'draft').length,
        uploaded:   allDocs.filter(d => d.status === 'uploaded').length,
        inprogress: allDocs.filter(isInProgressDoc).length,
        overdue:    allDocs.filter(d => d.status === 'overdue').length,
        done:       allDocs.filter(d => DONE_STATUSES.includes(d.status)).length,
        rejected:   allDocs.filter(d => d.status === 'rejected').length,
        closed:     allDocs.filter(d => CLOSED_STATUSES.includes(d.status)).length,
        lookup:     lookupDocs.length,
    };

    const filtered = useMemo(
        () =>
            docs.filter((d) => {
                const matchSearch =
                    !search ||
                    d.title.toLowerCase().includes(search.toLowerCase()) ||
                    d.documentNumber?.includes(search);
                const matchType = filterType === 'all' || d.DocumentType?.name === filterType;
                const matchTab =
                    activeTab === 'all'
                        ? true
                        : activeTab === 'mine'
                            ? true
                        : activeTab === 'lookup'
                            ? true
                        : activeTab === 'draft'
                            ? d.status === 'draft'
                            : activeTab === 'uploaded'
                                ? d.status === 'uploaded'
                                : activeTab === 'inprogress'
                                    ? isInProgressDoc(d)
                                    : activeTab === 'overdue'
                                        ? d.status === 'overdue'
                                        : activeTab === 'done'
                                            ? DONE_STATUSES.includes(d.status)
                                            : activeTab === 'rejected'
                                                ? d.status === 'rejected'
                                                : activeTab === 'closed'
                                                    ? CLOSED_STATUSES.includes(d.status)
                                                    : true;
                return matchSearch && matchType && matchTab;
            }),
        [docs, search, filterType, activeTab],
    );

    useEffect(() => {
        setMobilePage(1);
    }, [activeTab, search, filterType, docs.length]);

    const pagedForMobile = useMemo(() => {
        const start = (mobilePage - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
    }, [filtered, mobilePage, pageSize]);

    const handleDelete = async (id: number) => {
        try {
            await documentService.deleteDocument(id);
            messageApi.success('Đã xóa văn bản');
            fetchDocs();
        } catch {
            messageApi.error('Không thể xóa văn bản này');
        }
    };

    const handleSubmit = async (id: number) => {
        try {
            await documentService.submitDoc(id);
            messageApi.success('Đã trình duyệt văn bản');
            fetchDocs();
        } catch {
            messageApi.error('Không thể trình duyệt văn bản');
        }
    };
    const renderRowActions = (r: Doc) => {
        const isOwner = Number(r.createdBy) === Number(currentUser?.id);
        const isLookupTab = activeTab === 'lookup';
        return (
        <Space size={2} wrap>
            <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                title={'Xem chi tiết'}
                onClick={() => openDocument(r.id)}
            />
            {!isLookupTab && isOwner && (r.status === 'draft' || r.status === 'uploaded') && (
                <>
                    <Button
                        type="text"
                        size="small"
                        icon={<EditOutlined />}
                        title={'Sửa nội dung'}
                        onClick={() => navigate(`/documents/${r.id}/edit`)}
                    />
                    {r.status === 'draft' && (
                        <Button
                            type="text"
                            size="small"
                            icon={<SendOutlined />}
                            title={'Trình duyệt'}
                            style={{ color: '#3b82f6' }}
                            onClick={() => handleSubmit(r.id)}
                        />
                    )}
                    <Popconfirm
                        title={'Bạn có chắc chắn muốn xóa văn bản này?'}
                        okText={'Xóa'}
                        cancelText={'Hủy'}
                        okButtonProps={{ danger: true }}
                        onConfirm={() => handleDelete(r.id)}
                    >
                        <Button type="text" size="small" icon={<DeleteOutlined />} danger />
                    </Popconfirm>
                </>
            )}
            {!isLookupTab && isOwner && r.status === 'rejected' && (
                <Button
                    type="text"
                    size="small"
                    icon={<EditOutlined />}
                    title={'Sửa lại'}
                    onClick={() => navigate(`/documents/${r.id}/edit`)}
                />
            )}
        </Space>
        );
    };

    const columns = [
        {
            title: 'Số/Ký hiệu',
            dataIndex: 'documentNumber',
            width: 150,
            render: (num: string, record: Doc) => (
                <div>
                    <a
                        className="font-semibold text-indigo-600 hover:text-indigo-800"
                        onClick={() => openDocument(record.id)}
                    >
                        {num}
                    </a>
                    <div className="text-xs" style={{ color: 'var(--gray-400)' }}>
                        {record.DocumentType?.name}
                    </div>
                </div>
            ),
        },
        {
            title: 'Tiêu đề',
            dataIndex: 'title',
            width: 320,
            render: (text: string, record: Doc) => (
                <a
                    className="transition-colors"
                    style={{
                        color: 'var(--gray-800)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        wordBreak: 'break-word',
                        lineHeight: '1.5',
                        maxHeight: '3em',
                    }}
                    onClick={() => openDocument(record.id)}
                >
                    {text}
                </a>
            ),
        },
        {
            title: 'Độ khẩn',
            dataIndex: 'urgency',
            width: 100,
            render: (u: string) => (
                <Tag color={URGENCY_MAP[u]?.color ?? 'default'}>{URGENCY_MAP[u]?.label ?? u}</Tag>
            ),
        },
        {
            title: 'Trạng thái',
            dataIndex: 'status',
            width: 130,
            render: (s: DocStatus) => (
                <Tag color={STATUS_MAP[s]?.color} icon={STATUS_MAP[s]?.icon}>
                    {STATUS_MAP[s]?.label ?? s}
                </Tag>
            ),
        },
        {
            title: 'Ngày tạo',
            dataIndex: 'createdAt',
            width: 120,
            sorter: (a: Doc, b: Doc) =>
                new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
            defaultSortOrder: 'descend' as const,
            render: (value: string) => formatDate(value),
        },
        {
            title: 'Người tạo',
            key: 'creator',
            width: 160,
            render: (_: unknown, record: any) => (
                <div className="flex flex-col">
                    <span className="font-medium text-gray-700">{record.Creator?.fullName}</span>
                </div>
            ),
        },
        {
            title: 'Thao tác',
            width: 140,
            render: (_: unknown, r: Doc) => renderRowActions(r),
        },
    ];

    return (
        <div>
            {contextHolder}
            <Spin spinning={loading}>
            <div className="content-card">
                <Tabs
                    activeKey={activeTab}
                    onChange={handleTabChange}
                    className={isCompact ? 'document-list-tabs-mobile' : undefined}
                    tabBarExtraContent={
                        !isCompact ? (
                            <Space>
                                <Button
                                    icon={<PlusOutlined />}
                                    size="large"
                                    onClick={() => {
                                        if (!canCreate) {
                                            messageApi.warning('Bạn không có quyền thực hiện hành động này');
                                            return;
                                        }
                                        navigate('/documents/upload');
                                    }}
                                >
                                    {'Upload văn bản'}
                                </Button>
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                size="large"
                                onClick={() => {
                                    if (!canCreate) {
                                        messageApi.warning('Bạn không có quyền thực hiện hành động này');
                                        return;
                                    }
                                    navigate('/documents/create');
                                }}
                            >
                                {'Tạo mới'}
                            </Button>
                            </Space>
                        ) : undefined
                    }
                    style={{ padding: isCompact ? '0 12px' : '0 24px' }}
                    items={[
                        {
                            key: 'all',
                            label: (
                                <span>
                                    {'Tất cả'}{' '}
                                    <Badge
                                        count={tabCounts.all}
                                        showZero
                                        style={{ backgroundColor: '#64748b' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'mine',
                            label: (
                                <span>
                                    {'Của tôi'}{' '}
                                    <Badge
                                        count={tabCounts.mine}
                                        showZero
                                        style={{ backgroundColor: '#64748b' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'draft',
                            label: (
                                <span>
                                    {'Bản nháp'}{' '}
                                    <Badge
                                        count={tabCounts.draft}
                                        showZero
                                        style={{ backgroundColor: '#94a3b8' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'uploaded',
                            label: (
                                <span>
                                    {'Tải lên'}{' '}
                                    <Badge
                                        count={tabCounts.uploaded}
                                        showZero
                                        style={{ backgroundColor: '#22c55e' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'inprogress',
                            label: (
                                <span>
                                    {'Đang xử lý'}{' '}
                                    <Badge
                                        count={tabCounts.inprogress}
                                        showZero
                                        style={{ backgroundColor: '#f59e0b' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'done',
                            label: (
                                <span>
                                    {'Hoàn thành'}{' '}
                                    <Badge
                                        count={tabCounts.done}
                                        showZero
                                        style={{ backgroundColor: '#10b981' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'overdue',
                            label: (
                                <span>
                                    {'Quá hạn'}{' '}
                                    <Badge
                                        count={tabCounts.overdue}
                                        showZero
                                        style={{ backgroundColor: '#ec4899' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'rejected',
                            label: (
                                <span>
                                    {'Bị từ chối'}{' '}
                                    <Badge
                                        count={tabCounts.rejected}
                                        showZero
                                        style={{ backgroundColor: '#ef4444' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'closed',
                            label: (
                                <span>
                                    {'Đã hủy/Thu hồi'}{' '}
                                    <Badge
                                        count={tabCounts.closed}
                                        showZero
                                        style={{ backgroundColor: '#64748b' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'lookup',
                            label: (
                                <span>
                                    {'Tra cứu'}{' '}
                                    <Badge
                                        count={tabCounts.lookup}
                                        showZero
                                        style={{ backgroundColor: '#3b82f6' }}
                                    />
                                </span>
                            ),
                        },
                    ]}
                />

                {isCompact && (
                    <div style={{ padding: '0 12px 12px' }}>
                        <Space direction="vertical" style={{ width: '100%' }}>
                        <Button
                            icon={<PlusOutlined />}
                            size="large"
                            block
                            onClick={() => {
                                if (!canCreate) {
                                    messageApi.warning('Bạn không có quyền thực hiện hành động này');
                                    return;
                                }
                                navigate('/documents/upload');
                            }}
                        >
                            {'Upload văn bản'}
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            size="large"
                            block
                            onClick={() => {
                                if (!canCreate) {
                                    messageApi.warning('Bạn không có quyền thực hiện hành động này');
                                    return;
                                }
                                navigate('/documents/create');
                            }}
                        >
                            {'Tạo mới'}
                        </Button>
                        </Space>
                    </div>
                )}

                <div
                    style={{
                        padding: isCompact ? '12px 12px 8px' : '20px 24px 16px',
                        display: 'flex',
                        gap: 12,
                        flexWrap: 'wrap',
                        flexDirection: isCompact ? 'column' : 'row',
                    }}
                >
                    <Input
                        placeholder={'Tìm kiếm theo số, tiêu đề...'}
                        prefix={<SearchOutlined />}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ width: isCompact ? '100%' : 280, maxWidth: '100%' }}
                        allowClear
                    />
                    <Select
                        value={filterType}
                        onChange={setFilterType}
                        style={{ width: isCompact ? '100%' : 200, maxWidth: '100%' }}
                        options={[
                            { value: 'all', label: 'Tất cả loại VB' },
                            { value: 'Công văn', label: 'Công văn' },
                            { value: 'Quyết định', label: 'Quyết định' },
                            { value: 'Hợp đồng', label: 'Hợp đồng' },
                            { value: 'Báo cáo', label: 'Báo cáo' },
                            { value: 'Thông báo', label: 'Thông báo' },
                        ]}
                    />
                </div>

                {isCompact ? (
                    <>
                        <div style={{ padding: '0 12px 12px' }}>
                            {pagedForMobile.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: 24, color: 'var(--gray-500)' }}>
                                    {'📭 Không có văn bản nào'}
                                </div>
                            ) : (
                                pagedForMobile.map((r) => (
                                    <Card key={r.id} size="small" style={{ marginBottom: 12 }} className="document-list-mobile-card">
                                        <div style={{ marginBottom: 8 }}>
                                            <a
                                                className="font-semibold text-indigo-600 hover:text-indigo-800"
                                                onClick={() => openDocument(r.id)}
                                            >
                                                {r.documentNumber}
                                            </a>
                                            <span style={{ color: 'var(--gray-400)', fontSize: 12, marginLeft: 8 }}>
                                                {r.DocumentType?.name}
                                            </span>
                                        </div>
                                        <a
                                            className="transition-colors"
                                            style={{ color: 'var(--gray-800)', display: 'block', marginBottom: 8 }}
                                            onClick={() => openDocument(r.id)}
                                        >
                                            {r.title}
                                        </a>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                                            <Tag color={URGENCY_MAP[r.urgency]?.color ?? 'default'}>
                                                {URGENCY_MAP[r.urgency]?.label ?? r.urgency}
                                            </Tag>
                                            <Tag color={STATUS_MAP[r.status]?.color} icon={STATUS_MAP[r.status]?.icon}>
                                                {STATUS_MAP[r.status]?.label ?? r.status}
                                            </Tag>
                                        </div>
                                        <div style={{ color: 'var(--gray-500)', fontSize: 13, marginBottom: 8 }}>
                                            Ngày tạo: {formatDate(r.createdAt)}
                                        </div>
                                        {renderRowActions(r)}
                                    </Card>
                                ))
                            )}
                        </div>
                        {filtered.length > 0 && (
                            <div
                                style={{
                                    padding: '0 12px 24px',
                                    display: 'flex',
                                    justifyContent: 'center',
                                }}
                            >
                                <Pagination
                                    current={mobilePage}
                                    pageSize={pageSize}
                                    total={filtered.length}
                                    onChange={setMobilePage}
                                    showTotal={(total) => `Tổng số ${total} văn bản`}
                                    showSizeChanger={false}
                                />
                            </div>
                        )}
                    </>
                ) : (
                    <Table
                        columns={columns}
                        dataSource={filtered}
                        rowKey="id"
                        scroll={{ x: 'max-content', y: TABLE_SCROLL_Y }}
                        pagination={{
                            pageSize: 10,
                            showTotal: (total) => `Tổng số ${total} văn bản`,
                        }}
                        size="middle"
                        style={{ padding: '0 8px' }}
                        locale={{ emptyText: '📭 Không có văn bản nào' }}
                    />
                )}
            </div>
            </Spin>
        </div>
    );
};

export default DocumentListPage;
