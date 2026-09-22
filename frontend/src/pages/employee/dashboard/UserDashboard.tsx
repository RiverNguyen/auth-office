import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';
import { Row, Col, Table, Tag, Timeline, Spin, Empty, Card } from 'antd';
import {
    FileTextOutlined,
    ClockCircleOutlined,
    CheckCircleOutlined,
    WarningOutlined,
    RightOutlined,
    HistoryOutlined,
    BarChartOutlined,
    LineChartOutlined,
    ThunderboltOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import dashboardService, { DashboardStats } from '@/services/dashboardService';
import {
    PieChart,
    Pie,
    Cell,
    ResponsiveContainer,
    Tooltip as RechartsTooltip,
    Legend,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    AreaChart,
    Area,
} from 'recharts';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const STAT_CARDS = [
    {
        key: 'created',
        icon: <FileTextOutlined />,
        label: 'VB đã tạo',
        gradient: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
        accent: '#2563eb',
        glow: 'rgba(37, 99, 235, 0.18)',
    },
    {
        key: 'pending',
        icon: <ClockCircleOutlined />,
        label: 'Chờ xử lý',
        gradient: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
        accent: '#ea580c',
        glow: 'rgba(234, 88, 12, 0.18)',
    },
    {
        key: 'published',
        icon: <CheckCircleOutlined />,
        label: 'Đã ban hành/hoàn tất',
        gradient: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
        accent: '#059669',
        glow: 'rgba(5, 150, 105, 0.18)',
    },
    {
        key: 'overdue',
        icon: <WarningOutlined />,
        label: 'Quá hạn',
        gradient: 'linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)',
        accent: '#e11d48',
        glow: 'rgba(225, 29, 72, 0.18)',
    },
] as const;

const CHART_CARD_STYLE: React.CSSProperties = {
    borderRadius: 18,
    boxShadow: '0 10px 30px rgba(15, 23, 42, 0.05)',
    height: '100%',
};

const formatMonthLabel = (monthKey: string) => {
    const [, month] = monthKey.split('-');
    return `T${Number(month)}`;
};

const UserDashboard: React.FC = () => {
    const { user } = useAuthStore();
    const navigate = useNavigate();
    const [data, setData] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);
    const isMobile = useMediaQuery('(max-width: 768px)');

    const fetchDashboard = useCallback(async (options?: { silent?: boolean }) => {
        const silent = options?.silent ?? false;
        try {
            if (!silent) setLoading(true);
            const res = await dashboardService.getStatistics();
            setData(res);
        } catch (error) {
            console.error('[Dashboard API] Failed to fetch data:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void fetchDashboard();
    }, [fetchDashboard]);

    useEffect(() => {
        const handler = () => { void fetchDashboard({ silent: true }); };
        window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
        return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    }, [fetchDashboard]);

    const statValues = useMemo(
        () => ({
            created: data?.stats?.created ?? 0,
            pending: data?.stats?.pending ?? 0,
            published: data?.stats?.published ?? 0,
            overdue: data?.stats?.overdue ?? 0,
        }),
        [data?.stats],
    );

    const statusMap: Record<string, { color: string; label: string }> = {
        draft: { color: 'default', label: 'Nháp' },
        submitted: { color: 'blue', label: 'Đã trình' },
        reviewing: { color: 'orange', label: 'Đang duyệt' },
        approved: { color: 'geekblue', label: 'Đã duyệt' },
        initial_signing: { color: 'gold', label: 'Đang ký nháy' },
        signing: { color: 'purple', label: 'Đang ký' },
        signed: { color: 'green', label: 'Đã ban hành' },
        publishing: { color: 'geekblue', label: 'Đang xử lý' },
        published: { color: 'green', label: 'Đã ban hành' },
        uploaded: { color: 'blue', label: 'Đã tải lên' },
        undefined: { color: 'default', label: 'Nháp' },
        null: { color: 'default', label: 'Nháp' },
        rejected: { color: 'red', label: 'Từ chối' },
        cancelled: { color: 'default', label: 'Đã hủy' },
        withdrawn: { color: 'default', label: 'Thu hồi' },
        recalled: { color: 'default', label: 'Thu hồi' },
        overdue: { color: 'magenta', label: 'Quá hạn' },
    };

    const monthlyChartData = useMemo(
        () =>
            (data?.monthlyDocuments ?? []).map((item) => ({
                ...item,
                label: formatMonthLabel(item.month),
            })),
        [data?.monthlyDocuments],
    );

    const statusChartData = data?.statusChart ?? [];
    const urgencyChartData = data?.urgencyChart ?? [];

    const openDocument = (documentId: number) => {
        if (!documentId) return;
        navigate(`/documents/${documentId}`);
    };

    const renderStatusTag = (status?: string) => {
        const item = statusMap[String(status || 'draft').toLowerCase()] || statusMap.draft;
        return <Tag color={item.color}>{item.label}</Tag>;
    };

    const columns = [
        {
            title: 'Số hiệu',
            dataIndex: 'documentNumber',
            render: (text: string) => (
                <span style={{ color: '#2563eb', fontWeight: 700, fontFamily: 'ui-monospace, monospace' }}>
                    {text}
                </span>
            ),
            width: 150,
        },
        {
            title: 'Tiêu đề',
            dataIndex: 'title',
            render: (text: string) => (
                <span style={{ fontWeight: 600, color: 'var(--gray-800)' }}>{text}</span>
            ),
        },
        {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: (status: string) => renderStatusTag(status),
            width: 160,
        },
        {
            title: 'Cập nhật',
            dataIndex: 'updatedAt',
            width: 140,
            render: (value: string) => (
                <span style={{ color: 'var(--gray-500)', fontSize: 13 }}>
                    {value ? new Date(value).toLocaleDateString('vi-VN') : '-'}
                </span>
            ),
        },
    ];

    const recentDocuments = (data?.recentDocuments || []).slice(0, 5);

    const activities = recentDocuments.map((doc) => ({
        id: doc.id,
        text: `${doc.documentNumber} → ${(statusMap[String(doc.status || 'draft').toLowerCase()] || statusMap.draft).label}`,
        time:
            new Date(doc.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
            ' ' +
            new Date(doc.updatedAt).toLocaleDateString('vi-VN'),
    }));

    const renderChartShell = (title: React.ReactNode, children: React.ReactNode, height = 260) => (
        <div className="chart-card" style={CHART_CARD_STYLE}>
            <div className="chart-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {title}
            </div>
            <div style={{ height, width: '100%' }}>
                {loading ? (
                    <div className="flex items-center justify-center h-full"><Spin /></div>
                ) : (
                    children
                )}
            </div>
        </div>
    );

    return (
        <div>
            <div className="page-header">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
                    <div>
                        <h1 className="page-title">Xin chào, {user?.fullName}!</h1>
                        <p className="page-subtitle">{user?.departmentName} — {user?.positionName}</p>
                    </div>
                    {loading && <Spin size="small" />}
                </div>
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                    gap: 16,
                    marginBottom: 24,
                }}
            >
                {STAT_CARDS.map((card) => (
                    <div
                        key={card.key}
                        style={{
                            position: 'relative',
                            overflow: 'hidden',
                            borderRadius: 18,
                            padding: isMobile ? '16px 14px' : '20px 18px',
                            background: card.gradient,
                            border: '1px solid rgba(255,255,255,0.65)',
                            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.06)',
                            minHeight: isMobile ? 108 : 118,
                        }}
                    >
                        <div
                            style={{
                                position: 'absolute',
                                right: -18,
                                top: -18,
                                width: 88,
                                height: 88,
                                borderRadius: '50%',
                                background: card.glow,
                            }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative' }}>
                            <div
                                style={{
                                    width: 46,
                                    height: 46,
                                    borderRadius: 14,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 20,
                                    color: card.accent,
                                    background: 'rgba(255,255,255,0.82)',
                                    boxShadow: `0 8px 20px ${card.glow}`,
                                }}
                            >
                                {card.icon}
                            </div>
                            <div>
                                <div
                                    style={{
                                        fontSize: isMobile ? 24 : 30,
                                        fontWeight: 800,
                                        lineHeight: 1,
                                        color: '#0f172a',
                                        letterSpacing: '-0.03em',
                                    }}
                                >
                                    {loading ? '...' : statValues[card.key]}
                                </div>
                                <div
                                    style={{
                                        marginTop: 6,
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: '#64748b',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.04em',
                                    }}
                                >
                                    {card.label}
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
                <Col xs={24} xl={12}>
                    {renderChartShell(
                        <>
                            <LineChartOutlined style={{ color: 'var(--primary)' }} />
                            Xu hướng tạo văn bản (6 tháng)
                        </>,
                        monthlyChartData.length === 0 ? (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={monthlyChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="dashboardTotalGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                                        </linearGradient>
                                        <linearGradient id="dashboardPublishedGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                                    <RechartsTooltip />
                                    <Legend />
                                    <Area
                                        type="monotone"
                                        dataKey="total"
                                        name="Tạo mới"
                                        stroke="#3b82f6"
                                        fill="url(#dashboardTotalGradient)"
                                        strokeWidth={2}
                                    />
                                    <Area
                                        type="monotone"
                                        dataKey="published"
                                        name="Hoàn tất"
                                        stroke="#10b981"
                                        fill="url(#dashboardPublishedGradient)"
                                        strokeWidth={2}
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        ),
                        isMobile ? 220 : 260,
                    )}
                </Col>
                <Col xs={24} md={12} xl={6}>
                    {renderChartShell(
                        <>
                            <BarChartOutlined style={{ color: 'var(--primary)' }} />
                            Phân loại trạng thái
                        </>,
                        statusChartData.length === 0 ? (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={statusChartData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                                    <YAxis
                                        type="category"
                                        dataKey="label"
                                        width={isMobile ? 72 : 88}
                                        tick={{ fontSize: 11, fill: '#475569' }}
                                    />
                                    <RechartsTooltip />
                                    <Bar dataKey="value" name="Số lượng" radius={[0, 8, 8, 0]}>
                                        {statusChartData.map((entry) => (
                                            <Cell key={entry.key} fill={entry.color} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ),
                        isMobile ? 220 : 260,
                    )}
                </Col>
                <Col xs={24} md={12} xl={6}>
                    {renderChartShell(
                        <>
                            <ThunderboltOutlined style={{ color: 'var(--primary)' }} />
                            Phân bố độ khẩn
                        </>,
                        urgencyChartData.length === 0 ? (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={urgencyChartData}
                                        dataKey="value"
                                        nameKey="label"
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={52}
                                        outerRadius={78}
                                        paddingAngle={4}
                                    >
                                        {urgencyChartData.map((entry) => (
                                            <Cell key={entry.key} fill={entry.color} stroke="transparent" />
                                        ))}
                                    </Pie>
                                    <RechartsTooltip />
                                    <Legend verticalAlign="bottom" height={32} iconType="circle" />
                                </PieChart>
                            </ResponsiveContainer>
                        ),
                        isMobile ? 220 : 260,
                    )}
                </Col>
            </Row>

            <Row gutter={[16, 16]} align="stretch">
                <Col xs={24} lg={16} style={{ display: 'flex' }}>
                    <div
                        className="content-card"
                        style={{
                            height: '100%',
                            width: '100%',
                            borderRadius: 18,
                            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.05)',
                        }}
                    >
                        <div className="content-card-header">
                            <h3 className="content-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <FileTextOutlined style={{ color: 'var(--primary)' }} />
                                Văn bản gần đây
                            </h3>
                            <button
                                type="button"
                                onClick={() => navigate('/documents')}
                                style={{
                                    border: 'none',
                                    background: 'transparent',
                                    fontSize: 13,
                                    color: 'var(--primary)',
                                    cursor: 'pointer',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                }}
                            >
                                Xem tất cả <RightOutlined />
                            </button>
                        </div>
                        {isMobile ? (
                            <div style={{ padding: '0 12px 12px' }}>
                                {recentDocuments.length === 0 ? (
                                    <div style={{ padding: 24 }}>
                                        <Empty description="Không có văn bản nào" />
                                    </div>
                                ) : (
                                    recentDocuments.map((doc: any) => (
                                        <Card
                                            key={doc.id}
                                            size="small"
                                            hoverable
                                            style={{ marginBottom: 12, borderRadius: 14, cursor: 'pointer' }}
                                            onClick={() => openDocument(Number(doc.id))}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 800, color: '#2563eb' }}>{doc.documentNumber}</div>
                                                    <div style={{ marginTop: 6, color: 'var(--gray-800)', fontWeight: 600 }}>{doc.title}</div>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                                                    {renderStatusTag(doc.status)}
                                                    <div style={{ color: 'var(--gray-500)', fontSize: 12 }}>
                                                        {doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString('vi-VN') : '-'}
                                                    </div>
                                                </div>
                                            </div>
                                        </Card>
                                    ))
                                )}
                            </div>
                        ) : (
                            <Table
                                columns={columns}
                                dataSource={recentDocuments}
                                pagination={false}
                                size="middle"
                                loading={loading}
                                rowKey="id"
                                locale={{ emptyText: <Empty description="Không có văn bản nào" /> }}
                                onRow={(record) => ({
                                    onClick: () => openDocument(Number(record.id)),
                                    style: { cursor: 'pointer' },
                                })}
                                rowClassName={() => 'dashboard-recent-doc-row'}
                            />
                        )}
                    </div>
                </Col>
                <Col xs={24} lg={8} style={{ display: 'flex' }}>
                    <div className="chart-card" style={{ ...CHART_CARD_STYLE, width: '100%' }}>
                        <div className="chart-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <HistoryOutlined style={{ color: 'var(--primary)' }} />
                            Hoạt động gần đây
                        </div>
                        {activities.length > 0 ? (
                            <Timeline
                                items={activities.map((activity, index) => ({
                                    color: index === 0 ? 'blue' : 'gray',
                                    children: (
                                        <button
                                            type="button"
                                            onClick={() => openDocument(Number(activity.id))}
                                            style={{
                                                border: 'none',
                                                background: 'transparent',
                                                padding: 0,
                                                textAlign: 'left',
                                                cursor: 'pointer',
                                                width: '100%',
                                            }}
                                        >
                                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--gray-800)' }}>
                                                {activity.text}
                                            </div>
                                            <div style={{ fontSize: 11, color: 'var(--gray-400)', marginTop: 2 }}>
                                                {activity.time}
                                            </div>
                                        </button>
                                    ),
                                }))}
                            />
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                        )}
                    </div>
                </Col>
            </Row>

            <style>{`
                .dashboard-recent-doc-row:hover td {
                    background: #f8fbff !important;
                }
            `}</style>
        </div>
    );
};

export default UserDashboard;
