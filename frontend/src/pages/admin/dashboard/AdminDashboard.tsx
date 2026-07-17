import React, { useEffect, useState } from 'react';
import { Row, Col, Tag, Spin, Alert, Card } from 'antd';
import { TeamOutlined, FileTextOutlined, ClockCircleOutlined, ApartmentOutlined, CheckCircleOutlined } from '@ant-design/icons';
import {
    BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid,
    Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import apiClient from '../../../services/apiClient';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';

interface AdminStats {
    users: { total: number; active: number; locked: number };
    departments: { total: number };
    documents: { total: number; pending: number; signed: number; published: number };
    roles: { total: number };
    workflows: { total: number };
}

interface ChartData {
    monthlyDocs: { month: string; count: number }[];
    statusDist: { status: string; count: number }[];
    deptDist: { name: string; count: number }[];
}

interface ActivityLog {
    id: number;
    action: string;
    module: string;
    description?: string;
    createdAt: string;
    User?: { id?: number | string; fullName?: string } | null;
    UserOrg?: { username?: string; fullName?: string } | null;
}

const AdminDashboard: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const [stats, setStats] = useState<AdminStats | null>(null);

    const STATUS_LABELS: Record<string, string> = {
        draft: 'Bản nháp',
        submitted: 'Đã trình',
        reviewing: 'Đang duyệt',
        approved: 'Đã duyệt',
        signing: 'Đang ký',
        signed: 'Đã ký',
        publishing: 'Đang ban hành',
        published: 'Đã ban hành',
        rejected: 'Từ chối',
        overdue: 'Quá hạn',
    };

    const STATUS_COLORS: Record<string, string> = {
        draft: '#94a3b8',      // Gray
        submitted: '#3b82f6',  // Blue
        reviewing: '#f59e0b',  // Orange
        approved: '#8b5cf6',   // Purple
        signing: '#a855f7',    // Light Purple
        signed: '#06b6d4',     // Cyan
        publishing: '#6366f1',   // Indigo/Blue
        published: '#10b981',  // Green
        rejected: '#ef4444',   // Red
        overdue: '#0f172a',    // Dark/Black
    };

    const DEPT_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f97316', '#10b981', '#06b6d4', '#3b82f6'];
    const [charts, setCharts] = useState<ChartData | null>(null);
    const [activities, setActivities] = useState<ActivityLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchData = React.useCallback((options?: { silent?: boolean }) => {
        const silent = options?.silent ?? false;
        if (!silent) setLoading(true);
        Promise.all([
            apiClient.get('/api/v1/admin/dashboard'),
            apiClient.get('/api/v1/admin/dashboard/charts'),
            apiClient.get('/api/v1/admin/dashboard/activities'),
        ])
            .then(([statsRes, chartsRes, actRes]) => {
                setStats(statsRes.data?.data ?? statsRes.data);
                const cd = chartsRes.data?.data ?? chartsRes.data;
                if (cd) setCharts(cd);
                const al = actRes.data?.data ?? actRes.data;
                if (Array.isArray(al)) setActivities(al);
                setError(null);
            })
            .catch((err) => {
                const msg = err?.response?.data?.message ?? 'Không thể tải dữ liệu Dashboard';
                setError(msg);
            })
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        const handler = () => { fetchData({ silent: true }); };
        window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
        return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    }, [fetchData]);

    if (loading) {
        return <div style={{ textAlign: 'center', paddingTop: 80 }}><Spin size="large" /></div>;
    }

    if (error) {
        return (
            <div>
                <div className="page-header">
                    <h1 className="page-title">Dashboard</h1>
                </div>
                <Alert type="error" message={error} style={{ marginTop: 24 }} />
            </div>
        );
    }

    const statCards = [
        { icon: <TeamOutlined />, color: 'blue', value: stats?.users.total ?? 0, label: 'Tổng người dùng', sub: `${stats?.users.active ?? 0} đang hoạt động` },
        { icon: <FileTextOutlined />, color: 'green', value: stats?.documents.total ?? 0, label: 'Tổng văn bản', sub: `${stats?.documents.published ?? 0} đã ban hành` },
        { icon: <ClockCircleOutlined />, color: 'orange', value: stats?.documents.pending ?? 0, label: 'Chờ xử lý', sub: 'Đang trong quy trình' },
        { icon: <CheckCircleOutlined />, color: 'cyan', value: stats?.documents.signed ?? 0, label: 'Đã ký', sub: 'Chờ ban hành hoặc lưu ký' },
        { icon: <ApartmentOutlined />, color: 'purple', value: stats?.departments.total ?? 0, label: 'Phòng ban', sub: `${stats?.roles.total ?? 0} vai trò` },
    ];

    const renderBarTooltip = (labelKey: 'month' | 'dept') => (props: any) => {
        if (!props.active || !props.payload?.length) return null;
        const { payload, label } = props;
        const value = payload[0].value as number;
        return (
            <div
                style={{
                    background: '#fff',
                    borderRadius: 12,
                    boxShadow: '0 8px 20px rgba(15,23,42,0.18)',
                    padding: '8px 12px',
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                }}
            >
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    {labelKey === 'month' ? `Tháng ${label}` : label}
                </div>
                <div style={{ color: '#4b5563' }}>
                    {value.toLocaleString('vi-VN')} văn bản
                </div>
            </div>
        );
    };

    const renderPieTooltip = (props: any) => {
        if (!props.active || !props.payload?.length || !charts?.statusDist) return null;
        const { name, value } = props.payload[0];
        const total = charts.statusDist.reduce((acc, curr) => acc + curr.count, 0);
        const percent = total > 0 ? (value / total) * 100 : 0;
        
        return (
            <div
                style={{
                    background: '#fff',
                    borderRadius: 12,
                    boxShadow: '0 8px 20px rgba(15,23,42,0.18)',
                    padding: '8px 12px',
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                    color: '#1e293b'
                }}
            >
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{name}</div>
                <div style={{ color: '#475569' }}>
                    {value.toLocaleString('vi-VN')} văn bản · <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{percent.toFixed(1)}%</span>
                </div>
            </div>
        );
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Dashboard</h1>
                    <p className="page-subtitle">Tổng quan hệ thống</p>
                </div>
            </div>

            <div className="stat-cards">
                {statCards.map((s, i) => (
                    <div className="stat-card" key={i}>
                        <div className={`stat-card-icon ${s.color}`}>{s.icon}</div>
                        <div>
                            <div className="stat-card-value">{s.value.toLocaleString('vi-VN')}</div>
                            <div className="stat-card-label">{s.label}</div>
                            <div style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 2 }}>{s.sub}</div>
                        </div>
                    </div>
                ))}
            </div>

            <Row gutter={[16, 16]} style={{ marginTop: 24 }}>
                {/* Monthly document bar chart */}
                <Col xs={24} md={12}>
                    <Card
                        size="small"
                        title={<span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>📊 Văn bản theo tháng</span>}
                        style={{ borderRadius: 16, boxShadow: '0 8px 30px rgba(15,23,42,0.12)' }}
                        styles={{ body: { padding: 16 } }}
                    >
                        {charts?.monthlyDocs?.length ? (
                            <ResponsiveContainer width="100%" height={isMobile ? 220 : 260}>
                                <BarChart data={charts.monthlyDocs}>
                                    <defs>
                                        <linearGradient id="monthlyBar" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.95} />
                                            <stop offset="100%" stopColor="#6366f1" stopOpacity={0.75} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                    <XAxis
                                        dataKey="month"
                                        tick={{ fontSize: 11, fill: '#64748b' }}
                                        tickLine={false}
                                        axisLine={{ stroke: '#e2e8f0' }}
                                    />
                                    <YAxis
                                        allowDecimals={false}
                                        tick={{ fontSize: 11, fill: '#64748b' }}
                                        tickLine={false}
                                        axisLine={{ stroke: '#e2e8f0' }}
                                    />
                                    <Tooltip content={renderBarTooltip('month')} cursor={{ fill: 'rgba(148,163,184,0.12)' }} />
                                    <Bar
                                        dataKey="count"
                                        name="Văn bản"
                                        fill="url(#monthlyBar)"
                                        radius={[8, 8, 0, 0]}
                                    />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>Chưa có dữ liệu</div>
                        )}
                    </Card>
                </Col>

                {/* Status distribution pie chart */}
                <Col xs={24} md={12}>
                    <Card
                        size="small"
                        title={<span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>🔖 Phân loại văn bản đã ban hành</span>}
                        style={{ borderRadius: 16, boxShadow: '0 8px 30px rgba(15,23,42,0.12)' }}
                        styles={{ body: { padding: 16 } }}
                    >
                        {charts?.statusDist?.length ? (
                            <ResponsiveContainer width="100%" height={isMobile ? 240 : 260}>
                                <PieChart>
                                    <Pie
                                        data={charts.statusDist.map(d => ({ 
                                            ...d, 
                                            name: STATUS_LABELS[d.status] || d.status,
                                            fill: STATUS_COLORS[d.status] || '#cbd5e1'
                                        }))}
                                        dataKey="count"
                                        nameKey="name"
                                        cx={isMobile ? '50%' : '35%'}
                                        cy="50%"
                                        innerRadius={isMobile ? 48 : 60}
                                        outerRadius={isMobile ? 78 : 90}
                                        paddingAngle={5}
                                        stroke="none"
                                    >
                                        {charts.statusDist.map((entry, i) => (
                                            <Cell key={i} fill={STATUS_COLORS[entry.status] || '#cbd5e1'} />
                                        ))}
                                    </Pie>
                                    <Tooltip content={renderPieTooltip} />
                                    {!isMobile && (
                                        <Legend 
                                            layout="vertical" 
                                            verticalAlign="middle" 
                                            align="right" 
                                            iconType="circle"
                                            wrapperStyle={{ paddingLeft: 20, fontSize: 12, lineHeight: '24px' }}
                                        />
                                    )}
                                </PieChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>Không có dữ liệu</div>
                        )}
                    </Card>
                </Col>
            </Row>

            <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
                {/* Docs by department pie chart */}
                <Col xs={24} lg={14}>
                    <Card
                        size="small"
                        title={<span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>🏢 Văn bản theo phòng ban</span>}
                        style={{ borderRadius: 16, boxShadow: '0 8px 30px rgba(15,23,42,0.12)', height: '100%' }}
                        styles={{ body: { padding: '24px 16px' } }}
                    >
                        {charts?.deptDist?.length ? (
                            <ResponsiveContainer width="100%" height={isMobile ? 260 : 300}>
                                <PieChart>
                                    <Pie
                                        data={charts.deptDist}
                                        dataKey="count"
                                        nameKey="name"
                                        cx={isMobile ? '50%' : '35%'}
                                        cy="50%"
                                        innerRadius={isMobile ? 48 : 60}
                                        outerRadius={isMobile ? 82 : 95}
                                        paddingAngle={2}
                                        stroke="none"
                                    >
                                        {charts.deptDist.map((_, i) => (
                                            <Cell key={i} fill={DEPT_COLORS[i % DEPT_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip 
                                        content={(props: any) => {
                                            if (!props.active || !props.payload?.length) return null;
                                            const { name, value } = props.payload[0];
                                            const total = charts.deptDist.reduce((acc, curr) => acc + curr.count, 0);
                                            const percent = total > 0 ? (value / total) * 100 : 0;
                                            return (
                                                <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 8px 20px rgba(0,0,0,0.1)', padding: '8px 12px', border: '1px solid #e2e8f0', fontSize: 12 }}>
                                                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{name}</div>
                                                    <div style={{ color: '#475569' }}>{value} văn bản · <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{percent.toFixed(1)}%</span></div>
                                                </div>
                                            );
                                        }} 
                                    />
                                    {!isMobile && (
                                        <Legend 
                                            layout="vertical" 
                                            verticalAlign="middle" 
                                            align="right" 
                                            iconType="circle"
                                            wrapperStyle={{ paddingLeft: 20, fontSize: 12, lineHeight: '22px' }}
                                        />
                                    )}
                                </PieChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>Không có dữ liệu</div>
                        )}
                    </Card>
                </Col>

                {/* Recent activities */}
                <Col xs={24} lg={10}>
                    <Card
                        title={`🕓 Hoạt động gần đây`}
                        size="small"
                        style={{ borderRadius: 16, boxShadow: '0 8px 30px rgba(15,23,42,0.12)', height: '100%' }}
                        styles={{ body: { maxHeight: 350, overflowY: 'auto', padding: 16 } }}
                    >
                        {activities.length ? (
                            <div>
                                {activities.map(a => (
                                    <div key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid #f0f0f0', fontSize: 13 }}>
                                        <div><strong>{a.UserOrg?.fullName ?? a.User?.fullName ?? 'Hệ thống'}</strong> — <Tag color="blue" style={{ margin: 0 }}>{a.action}</Tag></div>
                                        <div style={{ color: '#888', marginTop: 2 }}>{a.description ?? a.module} · {new Date(a.createdAt).toLocaleString('vi-VN')}</div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>Không có dữ liệu</div>
                        )}
                    </Card>
                </Col>
            </Row>
        </div>
    );
};

export default AdminDashboard;
