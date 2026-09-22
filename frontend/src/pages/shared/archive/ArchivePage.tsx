import React, { useEffect, useMemo, useState } from 'react';
import { Table, Tag, Input, Select, Button, Spin, Badge, Tabs, message, Card, Pagination } from 'antd';
import {
    SearchOutlined,
    FilterOutlined,
    EyeOutlined,
    InboxOutlined,
    ExportOutlined,
    FileTextOutlined,
    ClockCircleOutlined,
    CheckCircleOutlined,
    CloseCircleOutlined,
    SendOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import documentService, { Document as Doc, DocStatus } from '../../../services/documentService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAuthStore } from '@/store/authStore';

type ArchiveTab = 'incoming' | 'outgoing' | 'all';

const STATUS_MAP: Record<DocStatus, { color: string; label: string; icon: React.ReactNode }> = {
    draft:      { color: 'default',  label: 'Nháp',           icon: <FileTextOutlined /> },
    submitted:  { color: 'blue',     label: 'Đã trình',       icon: <SendOutlined /> },
    reviewing:  { color: 'orange',   label: 'Đang duyệt',     icon: <ClockCircleOutlined /> },
    approved:   { color: 'geekblue', label: 'Đã duyệt',       icon: <CheckCircleOutlined /> },
    initial_signing: { color: 'gold', label: 'Đang ký nháy',  icon: <ClockCircleOutlined /> },
    signing:    { color: 'purple',   label: 'Đang ký',        icon: <ClockCircleOutlined /> },
    signed:     { color: 'cyan',     label: 'Đã ký',          icon: <CheckCircleOutlined /> },
    publishing: { color: 'geekblue', label: 'Đang ban hành',  icon: <ClockCircleOutlined /> },
    published:  { color: 'green',    label: 'Đã ban hành',    icon: <CheckCircleOutlined /> },
    uploaded:   { color: 'green',    label: 'Đã upload',      icon: <CheckCircleOutlined /> },
    rejected:   { color: 'red',      label: 'Từ chối',        icon: <CloseCircleOutlined /> },
    cancelled:  { color: 'default',  label: 'Đã hủy',         icon: <CloseCircleOutlined /> },
    withdrawn:  { color: 'default',  label: 'Thu hồi',        icon: <CloseCircleOutlined /> },
    recalled:   { color: 'default',  label: 'Thu hồi',        icon: <CloseCircleOutlined /> },
    overdue:    { color: 'magenta',  label: 'Quá hạn',        icon: <ClockCircleOutlined /> },
};

const URGENCY_MAP: Record<string, { color: string; label: string }> = {
    thuong:  { color: 'default', label: 'Thường' },
    khan:    { color: 'orange',  label: 'Khẩn' },
    hoa_toc: { color: 'red',     label: 'Hỏa tốc' },
};

const ArchivePage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const navigate = useNavigate();
    const currentUser = useAuthStore((s) => s.user);
    const [searchParams, setSearchParams] = useSearchParams();
    const urlTabRaw = searchParams.get('tab');
    const urlTab: ArchiveTab | null =
        urlTabRaw === 'incoming' || urlTabRaw === 'outgoing' || urlTabRaw === 'all'
            ? urlTabRaw
            : null;

    const canViewAllTab = useMemo(() => {
        const role = String(currentUser?.role ?? '').toUpperCase();
        return role === 'DIRECTOR' || role === 'MANAGER';
    }, [currentUser?.role]);
    
    const [docs, setDocs] = useState<Doc[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [filterType, setFilterType] = useState<string>('all');
    const [activeTab, setActiveTab] = useState<ArchiveTab>('incoming');
    const [incomingCount, setIncomingCount] = useState(0);
    const [outgoingCount, setOutgoingCount] = useState(0);
    const [allCount, setAllCount] = useState(0);
    const [mobilePage, setMobilePage] = useState(1);
    const pageSize = 10;

    const mergeDocs = (...lists: Doc[][]) => {
        const map = new Map<number, Doc>();
        lists.flat().forEach((doc) => map.set(doc.id, doc));
        return Array.from(map.values());
    };

    const fetchDocs = async (tab: ArchiveTab) => {
        try {
            setLoading(true);
            if (tab === 'all') {
                const [incomingRes, outgoingRes] = await Promise.all([
                    documentService.getDocuments({ limit: 100, filterType: 'incoming' }),
                    documentService.getDocuments({ limit: 100, filterType: 'outgoing' }),
                ]);
                setDocs(mergeDocs(incomingRes.data, outgoingRes.data));
            } else {
                const res = await documentService.getDocuments({ limit: 100, filterType: tab });
                setDocs(res.data);
            }
        } catch {
            message.error('Không thể tải danh sách văn bản');
        } finally {
            setLoading(false);
        }
    };

    // Update activeTab when URL changes
    useEffect(() => {
        if (!urlTab) return;

        if (urlTab === 'all' && !canViewAllTab) {
            setSearchParams({ tab: 'incoming' });
            setActiveTab('incoming');
            fetchDocs('incoming');
            return;
        }

        if (urlTab !== activeTab) {
            setActiveTab(urlTab);
            fetchDocs(urlTab);
        }
    }, [urlTab, canViewAllTab]);

    // Initial load: get counts and load data for current activeTab
    useEffect(() => {
        const init = async () => {
            try {
                setLoading(true);
                const [incomingRes, outgoingRes] = await Promise.all([
                    documentService.getDocuments({ limit: 100, filterType: 'incoming' }),
                    documentService.getDocuments({ limit: 100, filterType: 'outgoing' }),
                ]);
                const allData = mergeDocs(incomingRes.data, outgoingRes.data);
                setIncomingCount(incomingRes.data.length);
                setOutgoingCount(outgoingRes.data.length);
                setAllCount(allData.length);
                
                const targetTab: ArchiveTab =
                    urlTab === 'all'
                        ? (canViewAllTab ? 'all' : 'incoming')
                        : (urlTab || activeTab);

                const tabDataMap: Record<ArchiveTab, Doc[]> = {
                    incoming: incomingRes.data,
                    outgoing: outgoingRes.data,
                    all: allData,
                };

                setDocs(tabDataMap[targetTab]);
                if (targetTab !== activeTab) setActiveTab(targetTab);
            } catch {
                message.error('Không thể tải danh sách văn bản');
            } finally {
                setLoading(false);
            }
        };
        init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canViewAllTab]);

    const handleTabChange = (key: string) => {
        const tab = key as ArchiveTab;
        if (tab === 'all' && !canViewAllTab) return;
        setSearchParams({ tab });
        setActiveTab(tab);
        fetchDocs(tab);
    };

    const filtered = useMemo(() => {
        return docs.filter((d) => {
            const matchSearch =
                !search ||
                d.title.toLowerCase().includes(search.toLowerCase()) ||
                d.documentNumber?.includes(search);
            const matchType = filterType === 'all' || d.DocumentType?.name === filterType;
            return matchSearch && matchType;
        });
    }, [docs, search, filterType]);

    useEffect(() => {
        setMobilePage(1);
    }, [filtered.length, search, filterType, activeTab]);

    const pagedForMobile = useMemo(() => {
        const start = (mobilePage - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
    }, [filtered, mobilePage]);

    const columns = [
        {
            title: 'Số hiệu',
            dataIndex: 'documentNumber',
            width: 150,
            render: (num: string, record: Doc) => (
                <div>
                    <a
                        className="font-semibold text-indigo-600 hover:text-indigo-800"
                        onClick={() => navigate(`/documents/${record.id}`)}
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
                    onClick={() => navigate(`/documents/${record.id}`)}
                >
                    {text}
                </a>
            ),
        },
        {
            title: 'Mẫu văn bản',
            width: 160,
            render: (_: unknown, record: Doc) => {
                const template = record.DocumentType?.template;
                if (!template) return <span style={{ color: 'var(--gray-400)' }}>—</span>;
                return (
                    <span
                        title={record.DocumentType?.name || 'Mẫu văn bản'}
                        style={{
                            color: 'var(--gray-700)',
                            display: 'inline-block',
                            maxWidth: 150,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                        }}
                    >
                        {record.DocumentType?.name || 'Mẫu văn bản'}
                    </span>
                );
            },
        },
        {
            title: 'Người tạo',
            width: 150,
            render: (_: unknown, record: any) => (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 500, color: 'var(--gray-800)' }}>{record.Creator?.fullName ?? '—'}</span>
                </div>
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
            title: 'Ngày cập nhật',
            dataIndex: 'updatedAt',
            width: 110,
            className: 'text-sm',
            render: (value: string) => <span style={{ color: 'var(--gray-500)' }}>{value ? new Date(value).toLocaleDateString('vi-VN') : '—'}</span>,
        },
        {
            title: 'Thao tác',
            width: 80,
            render: (_: unknown, r: Doc) => (
                <Button
                    type="text"
                    size="small"
                    icon={<EyeOutlined />}
                    title="Xem chi tiết"
                    onClick={() => navigate(`/documents/${r.id}`)}
                />
            ),
        },
    ];

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">{'Kho lưu trữ'}</h1>
                    <p className="page-subtitle">{'Tra cứu và quản lý văn bản theo từng loại'}</p>
                </div>
            </div>

            <Spin spinning={loading}>
            <div className="content-card">
                <Tabs
                    activeKey={activeTab}
                    onChange={handleTabChange}
                    className={isCompact ? 'archive-tabs-mobile' : undefined}
                    style={{ padding: '0 24px' }}
                    items={[
                        ...(canViewAllTab
                            ? [
                                {
                                    key: 'all',
                                    label: (
                                        <span>
                                            <InboxOutlined /> Tất cả{' '}
                                            <Badge
                                                count={allCount}
                                                showZero
                                                style={{ backgroundColor: '#4f46e5' }}
                                            />
                                        </span>
                                    ),
                                },
                            ]
                            : []),
                        {
                            key: 'incoming',
                            label: (
                                <span>
                                    <InboxOutlined /> Văn bản đến{' '}
                                    <Badge
                                        count={incomingCount}
                                        showZero
                                        style={{ backgroundColor: '#0891b2' }}
                                    />
                                </span>
                            ),
                        },
                        {
                            key: 'outgoing',
                            label: (
                                <span>
                                    <ExportOutlined /> Văn bản đi{' '}
                                    <Badge
                                        count={outgoingCount}
                                        showZero
                                        style={{ backgroundColor: '#d97706' }}
                                    />
                                </span>
                            ),
                        },
                    ]}
                />

                <div
                    style={{
                        padding: isCompact ? '16px 12px 12px' : '20px 24px 16px',
                        display: 'flex',
                        gap: 12,
                        flexWrap: isCompact ? 'nowrap' : 'wrap',
                        flexDirection: isCompact ? 'column' : 'row',
                    }}
                >
                    <Input
                        placeholder="Tìm kiếm theo số hiệu, tiêu đề..."
                        prefix={<SearchOutlined />}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ width: isCompact ? '100%' : 280 }}
                        allowClear
                    />
                    <Select
                        value={filterType}
                        onChange={setFilterType}
                        style={{ width: isCompact ? '100%' : 200 }}
                        options={[
                            { value: 'all', label: 'Tất cả loại' },
                            { value: 'Công văn', label: 'Công văn' },
                            { value: 'Quyết định', label: 'Quyết định' },
                            { value: 'Tờ trình', label: 'Tờ trình' },
                        ]}
                    />
                    <Button
                        icon={<FilterOutlined />}
                        block={isCompact}
                        onClick={() => { setSearch(''); setFilterType('all'); }}
                    >
                        Xóa lọc
                    </Button>
                </div>

                {isCompact ? (
                    <>
                        {filtered.length === 0 ? (
                            <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>
                                📭 Không có văn bản nào
                            </div>
                        ) : (
                            <div style={{ padding: '0 12px 16px' }}>
                                {pagedForMobile.map((r) => {
                                    const urgencyInfo = URGENCY_MAP[r.urgency] ?? { color: 'default', label: r.urgency };
                                    const statusInfo = STATUS_MAP[r.status] ?? { color: 'default', label: r.status, icon: null };
                                    return (
                                        <Card
                                            key={r.id}
                                            size="small"
                                            style={{ marginBottom: 12 }}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <a
                                                        className="font-semibold text-indigo-600 hover:text-indigo-800"
                                                        onClick={() => navigate(`/documents/${r.id}`)}
                                                    >
                                                        {r.documentNumber}
                                                    </a>
                                                    <div style={{ color: 'var(--gray-400)', fontSize: 12, marginTop: 4 }}>
                                                        {r.DocumentType?.name}
                                                    </div>
                                                    <div style={{ marginTop: 8, fontWeight: 800, color: 'var(--gray-800)' }}>
                                                        {r.title}
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                                                    <Tag color={urgencyInfo.color}>{urgencyInfo.label}</Tag>
                                                    <Tag color={statusInfo.color as any} style={{ margin: 0 }}>
                                                        {statusInfo.label ?? r.status}
                                                    </Tag>
                                                </div>
                                            </div>

                                            <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 13 }}>
                                                Người tạo: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{(r as any).Creator?.fullName ?? '—'}</span>
                                                {(r as any).Creator?.Department?.name && (
                                                    <div style={{ fontSize: 11, color: 'var(--gray-400)', marginTop: 2, marginLeft: 62 }}>
                                                        { (r as any).Creator.Department.name }
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                                                Ngày cập nhật: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.updatedAt ? new Date(r.updatedAt).toLocaleDateString('vi-VN') : '—'}</span>
                                            </div>

                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                                                <Button
                                                    type="text"
                                                    block
                                                    icon={<EyeOutlined />}
                                                    onClick={() => navigate(`/documents/${r.id}`)}
                                                >
                                                    Xem chi tiết
                                                </Button>
                                                {r.DocumentType?.template && (
                                                    <div style={{ color: 'var(--gray-500)', fontSize: 13 }}>
                                                        Mẫu văn bản: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.DocumentType?.name || 'Mẫu văn bản'}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </Card>
                                    );
                                })}
                                {filtered.length > pageSize && (
                                    <div style={{ paddingTop: 8, display: 'flex', justifyContent: 'center' }}>
                                        <Pagination
                                            current={mobilePage}
                                            pageSize={pageSize}
                                            total={filtered.length}
                                            onChange={setMobilePage}
                                            showSizeChanger={false}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <Table
                        columns={columns}
                        dataSource={filtered}
                        rowKey="id"
                        pagination={{
                            pageSize: 10,
                            showTotal: (total) => `Tổng: ${total} văn bản`,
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

export default ArchivePage;
