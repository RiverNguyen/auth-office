import React, { useState, useEffect, useCallback } from 'react';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';
import { Row, Col, Table, Tag, Timeline, Spin, Empty, Card, Button } from 'antd';
import { FileTextOutlined, ClockCircleOutlined, CheckCircleOutlined, RightOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import dashboardService, { DashboardStats } from '@/services/dashboardService';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend } from 'recharts';
import { useMediaQuery } from '@/hooks/useMediaQuery';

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
            console.log(`[Dashboard API] Fetching statistics at ${new Date().toLocaleTimeString()}...`);
            const res = await dashboardService.getStatistics();
            setData(res);
            if (res?.stats) {
                console.log('[Dashboard API] Stats Received:', res.stats);
            }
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

    const stats = [
        { icon: <FileTextOutlined />, color: 'blue', value: data?.stats?.created ?? 0, label: 'VB đã tạo' },
        { icon: <ClockCircleOutlined />, color: 'orange', value: data?.stats?.pending ?? 0, label: 'Chờ xử lý' },
        { icon: <CheckCircleOutlined />, color: 'green', value: data?.stats?.published ?? 0, label: 'Đã ban hành/hoàn tất' },
        { icon: <ClockCircleOutlined />, color: 'red', value: data?.stats?.overdue ?? 0, label: 'Quá hạn' },
    ];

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
        overdue: { color: 'magenta', label: 'Quá hạn' },
    };

    const columns = [
        { title: 'Số hiệu', dataIndex: 'documentNumber', render: (t: string) => <code style={{ color: 'var(--primary)', fontWeight: 600 }}>{t}</code>, width: 150 },
        { title: 'Tiêu đề', dataIndex: 'title', render: (t: string) => <span className="font-medium">{t}</span> },
        { title: 'Trạng thái', dataIndex: 'status', render: (s: string) => {
            const status = String(s || 'draft').toLowerCase();
            const item = statusMap[status] || statusMap.draft;
            return <Tag color={item.color}>{item.label}</Tag>;
        }, width: 160 },
        {
            title: 'Cập nhật',
            dataIndex: 'updatedAt',
            width: 140,
            render: (d: string) => d ? new Date(d).toLocaleDateString('vi-VN') : '-'
        },
    ];

    // Chart Data from Stats
    const chartData = [
        { name: 'Nháp', value: data?.stats?.draft ?? 0, color: '#94a3b8' },
        { name: 'Chờ xử lý', value: data?.stats?.pending ?? 0, color: '#3b82f6' },
        { name: 'Đã ban hành/hoàn tất', value: data?.stats?.published ?? 0, color: '#10b981' },
        { name: 'Từ chối', value: data?.stats?.rejected ?? 0, color: '#ef4444' },
        { name: 'Quá hạn', value: data?.stats?.overdue ?? 0, color: '#a21caf' },
    ].filter(item => item.value > 0);

    const activities = (data?.recentDocuments || []).slice(0, 5).map(doc => ({
        text: `${doc.documentNumber} → "${(statusMap[String(doc.status || 'draft').toLowerCase()] || statusMap.draft).label}"`,
        time: new Date(doc.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date(doc.updatedAt).toLocaleDateString('vi-VN')
    }));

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

            <div className="stat-cards cols-4">
                {stats.map((s, i) => (
                    <div className="stat-card" key={i}>
                        <div className={`stat-card-icon ${s.color}`}>{s.icon}</div>
                        <div>
                            <div className="stat-card-value">{loading ? '...' : s.value}</div>
                            <div className="stat-card-label">{s.label}</div>
                        </div>
                    </div>
                ))}
            </div>

            <Row gutter={16} align="stretch">
                <Col xs={24} lg={16} style={{ display: 'flex' }}>
                    <div className="content-card" style={{ height: '100%', width: '100%' }}>
                        <div className="content-card-header">
                            <h3 className="content-card-title">📋 Văn bản gần đây</h3>
                            <a onClick={() => navigate('/documents')} style={{ fontSize: 13, color: 'var(--primary)', cursor: 'pointer' }}>Xem tất cả <RightOutlined /></a>
                        </div>
                        {isMobile ? (
                            <div style={{ padding: '0 12px 12px' }}>
                                {(data?.recentDocuments || []).length === 0 ? (
                                    <div style={{ padding: 24 }}>
                                        <Empty description="Không có văn bản nào" />
                                    </div>
                                ) : (
                                    (data?.recentDocuments || []).slice(0, 5).map((d: any) => (
                                        <Card key={d.id} size="small" style={{ marginBottom: 12 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ fontWeight: 800, color: 'var(--gray-800)' }}>{d.documentNumber}</div>
                                                    <div style={{ marginTop: 6, color: 'var(--gray-800)', fontWeight: 600 }}>{d.title}</div>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                                                    {(() => {
                                                        const item = statusMap[String(d.status || 'draft').toLowerCase()] || statusMap.draft;
                                                        return <Tag color={item.color}>{item.label}</Tag>;
                                                    })()}
                                                    <div style={{ color: 'var(--gray-500)', fontSize: 12 }}>
                                                        {d.updatedAt ? new Date(d.updatedAt).toLocaleDateString('vi-VN') : '-'}
                                                    </div>
                                                </div>
                                            </div>
                                            <Button
                                                type="link"
                                                style={{ padding: 0, marginTop: 8 }}
                                                onClick={() => navigate(`/documents/${d.id}`)}
                                            >
                                                Xem chi tiết
                                            </Button>
                                        </Card>
                                    ))
                                )}
                            </div>
                        ) : (
                            <Table
                                columns={columns}
                                dataSource={data?.recentDocuments || []}
                                pagination={false}
                                size="middle"
                                loading={loading}
                                rowKey="id"
                                locale={{ emptyText: <Empty description="Không có văn bản nào" /> }}
                            />
                        )}
                    </div>
                </Col>
                <Col xs={24} lg={8} style={{ display: 'flex', flexDirection: 'column' }}>
                    <div className="chart-card" style={{ marginBottom: 16 }}>
                        <div className="chart-card-title">📊 Phân loại trạng thái văn bản</div>
                        <div style={{ height: isMobile ? 200 : 220, width: '100%' }}>
                            {loading ? (
                                <div className="flex items-center justify-center h-full"><Spin /></div>
                            ) : chartData.every(d => d.value === 0) ? (
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={chartData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={60}
                                            outerRadius={80}
                                            paddingAngle={5}
                                            dataKey="value"
                                        >
                                            {chartData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <RechartsTooltip />
                                        {!isMobile && <Legend verticalAlign="bottom" height={36} iconType="circle" />}
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>
                    <div className="chart-card">
                        <div className="chart-card-title">🕐 Hoạt động gần đây</div>
                        {activities.length > 0 ? (
                            <Timeline items={activities.map((a, i) => ({
                                color: i === 0 ? 'blue' : 'gray',
                                children: <div><div style={{ fontSize: 13 }}>{a.text}</div><div style={{ fontSize: 11, color: 'var(--gray-400)' }}>{a.time}</div></div>,
                            }))} />
                        ) : (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
                        )}
                    </div>
                </Col>
            </Row>
        </div>
    );
};

export default UserDashboard;
