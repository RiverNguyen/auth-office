import React, { useState, useEffect, useCallback } from 'react';
import {
    Row, Col, DatePicker, Button,
    Table, Tag, Progress, Spin, Card, Empty, App
} from 'antd';
import {
    FileTextOutlined, CheckCircleOutlined, ClockCircleOutlined,
    BarChartOutlined, DownloadOutlined, SyncOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { PieChart, Pie, Cell, Tooltip as RechartTooltip, ResponsiveContainer } from 'recharts';
import archiveService from '@/services/archiveService';
import deadlineService, { NearOverdueItem } from '@/services/deadlineService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';

// const { Option } = Select; // No longer needed for year selector

interface ReportData {
    year?: number;
    typeStats: { typeId: number; typeName: string; count: number }[];
    deptStats: {
        deptId: number;
        deptName: string;
        employeeCount?: number;
        total: number;
        signed: number;
        published: number;
        pending: number;
        rejected: number;
        overdue?: number;
    }[];
    monthlyStats: { month: string; signed: number; published: number; pending: number }[];
    summary: {
        total: number;
        signed: number;
        published: number;
        pending: number;
        rejected: number;
        overdue?: number;
    };
    managedEmployees?: {
        id: number;
        employeeCode: string;
        fullName: string;
        departmentName: string;
        positionName: string;
        roleName: string;
    }[];
}

const ReportPage: React.FC = () => {
    const [filterYear, setFilterYear] = useState(String(new Date().getFullYear()));
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState<ReportData | null>(null);
    const [nearOverdueDocs, setNearOverdueDocs] = useState<NearOverdueItem[]>([]);
    const [summaryPage, setSummaryPage] = useState(0);
    const [remindingApprovalIds, setRemindingApprovalIds] = useState<number[]>([]);
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const { message: messageApi } = App.useApp();

    const fetchReports = useCallback(async (options?: { includeNearOverdue?: boolean; silent?: boolean }) => {
        const includeNearOverdue = options?.includeNearOverdue ?? true;
        const silent = options?.silent ?? false;
        if (!silent) setLoading(true);
        try {
            console.log('[ReportPage] Fetching report data...');
            const selectedYear = Number(filterYear);
            const reportPromise = archiveService.getReports(
                Number.isFinite(selectedYear) ? selectedYear : undefined,
            );

            if (includeNearOverdue) {
                const [reportResult, nearDueResult] = await Promise.allSettled([
                    reportPromise,
                    deadlineService.getNearOverdue(24, 100),
                ]);

                if (reportResult.status === 'rejected') {
                    throw reportResult.reason;
                }

                const reportData = reportResult.value;
                setData(reportData);

                if (nearDueResult.status === 'fulfilled') {
                    const nearDue = nearDueResult.value;
                    setNearOverdueDocs(Array.isArray(nearDue) ? nearDue : []);
                } else {
                    messageApi.warning('Không thể tải danh sách văn bản sắp quá hạn. Dữ liệu báo cáo vẫn được cập nhật.');
                }

                console.log('[ReportPage] Data received:', reportData);
            } else {
                const reportData = await reportPromise;
                setData(reportData);
                console.log('[ReportPage] Report data refreshed:', reportData);
            }
        } catch (error) {
            console.error('[ReportPage] Failed to fetch reports:', error);
            messageApi.error('Không thể tải dữ liệu báo cáo');
        } finally {
            setLoading(false);
        }
    }, [filterYear]);

    const handleExportExcel = async () => {
        const msgKey = 'export-excel';
        messageApi.open({ key: msgKey, type: 'loading', content: 'Đang chuẩn bị file Excel...', duration: 0 });
        try {
            const selectedYear = Number(filterYear);
            const response = await archiveService.exportReportsExcel(Number.isFinite(selectedYear) ? selectedYear : undefined);
            const blob = response?.data;
            if (!blob) {
                messageApi.open({ key: msgKey, type: 'error', content: 'Không thể tạo file báo cáo Excel', duration: 4 });
                return;
            }
            const url = window.URL.createObjectURL(new Blob([blob]));
            const link = document.createElement('a');
            link.href = url;
            link.download = `Bao-cao-van-ban-${filterYear}.xlsx`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
            messageApi.open({ key: msgKey, type: 'success', content: 'Đã tải file báo cáo Excel', duration: 3 });
        } catch (error: any) {
            console.error('Export Error:', error);
            messageApi.open({ key: msgKey, type: 'error', content: 'Xuất file Excel thất bại', duration: 4 });
        }
    };

    useEffect(() => {
        fetchReports();
    }, [fetchReports]);

    useEffect(() => {
        const handler = () => {
            void fetchReports({ silent: true, includeNearOverdue: false });
        };
        window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
        return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    }, [fetchReports]);

    useEffect(() => {
        const refreshIfVisible = () => {
            if (document.visibilityState === 'visible') {
                void fetchReports({ silent: true, includeNearOverdue: false });
            }
        };

        const timer = window.setInterval(refreshIfVisible, 15000);
        window.addEventListener('focus', refreshIfVisible);
        document.addEventListener('visibilitychange', refreshIfVisible);

        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', refreshIfVisible);
            document.removeEventListener('visibilitychange', refreshIfVisible);
        };
    }, [fetchReports]);

    const summary = data?.summary || { total: 0, signed: 0, published: 0, pending: 0, rejected: 0 };
    const deptStats = data?.deptStats || [];
    const managedEmployees = data?.managedEmployees || [];
    const typeStats = data?.typeStats || [];
    const monthlyStats = data?.monthlyStats || [];

    const typeTotal = typeStats.reduce((s, t) => s + t.count, 0);
    const maxMonthly = Math.max(...monthlyStats.map(m => m.published + m.signed + m.pending), 1);

    const deptColumns = [
        { title: 'Phòng ban', dataIndex: 'deptName', render: (t: string) => <strong>{t}</strong> },
        { title: 'Nhân viên', dataIndex: 'employeeCount', align: 'center' as const, render: (n?: number) => <Tag color="geekblue">{n ?? 0}</Tag> },
        { title: 'Tổng', dataIndex: 'total', align: 'center' as const, render: (n: number) => <Tag color="blue">{n}</Tag> },
        { title: 'Đã ký', dataIndex: 'signed', align: 'center' as const, render: (n: number) => <Tag color="cyan">{n}</Tag> },
        { title: 'Đã ban hành', dataIndex: 'published', align: 'center' as const, render: (n: number) => <Tag color="green">{n}</Tag> },
        { title: 'Đang xử lý', dataIndex: 'pending', align: 'center' as const, render: (n: number) => <Tag color="orange">{n}</Tag> },
        { title: 'Bị từ chối', dataIndex: 'rejected', align: 'center' as const, render: (n: number) => <Tag color={(n > 0) ? 'red' : 'default'}>{n}</Tag> },
        { title: 'Quá hạn', dataIndex: 'overdue', align: 'center' as const, render: (n?: number) => <Tag color={(n ?? 0) > 0 ? 'magenta' : 'default'}>{n ?? 0}</Tag> },
        {
            title: 'Tỷ lệ ban hành', align: 'center' as const,
            render: (_: unknown, r: any) => {
                const pct = r.total > 0 ? Math.round((r.published / r.total) * 100) : 0;
                return <Progress percent={pct} size="small" strokeColor={pct >= 80 ? 'var(--success)' : 'var(--warning)'} style={{ minWidth: 100 }} />;
            },
        },
    ];

    const TYPE_COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#f59e0b', '#ef4444', '#10b981'];
    const STATUS_PIE_COLORS = ['#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#a21caf'];
    const summaryCards = [
        { title: 'Tổng văn bản', value: summary.total, icon: <FileTextOutlined />, color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.1)' },
        { title: 'Đã ký', value: summary.signed, icon: <CheckCircleOutlined />, color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.1)' },
        { title: 'Đã ban hành', value: summary.published, icon: <CheckCircleOutlined />, color: '#10b981', bg: 'rgba(16, 185, 129, 0.1)' },
        { title: 'Đang xử lý', value: summary.pending, icon: <SyncOutlined spin={loading} />, color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)' },
        { title: 'Bị từ chối', value: summary.rejected, icon: <ClockCircleOutlined />, color: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)' },
        { title: 'Quá hạn', value: summary.overdue ?? 0, icon: <ClockCircleOutlined />, color: '#a21caf', bg: 'rgba(162, 28, 175, 0.1)' },
    ];
    const statusPieData = summaryCards.map((s) => ({ name: s.title, value: Number(s.value) || 0, color: s.color }));
    const hasPieData = statusPieData.some((s) => s.value > 0);
    const cardsPerPage = 2;
    const summaryPages = Array.from(
        { length: Math.ceil(summaryCards.length / cardsPerPage) },
        (_, index) => summaryCards.slice(index * cardsPerPage, index * cardsPerPage + cardsPerPage),
    );
    const currentSummaryCards = summaryPages[summaryPage] || [];

    const nearOverdueColumns = [
        {
            title: 'STT',
            key: 'stt',
            width: 60,
            align: 'center' as const,
            render: (_: any, __: any, index: number) => index + 1,
        },
        {
            title: 'Văn bản',
            dataIndex: 'title',
            render: (_: string, row: NearOverdueItem) => (
                <div>
                    <div style={{ fontWeight: 700, color: 'var(--gray-800)' }}>{row.documentNumber}</div>
                    <div style={{ color: 'var(--gray-600)' }}>{row.title}</div>
                </div>
            ),
        },
        { title: 'Bước xử lý', dataIndex: 'stepName', width: 180 },
        {
            title: 'Người phụ trách',
            dataIndex: 'approverName',
            width: 220,
            render: (_: string, row: NearOverdueItem) => (
                <div>
                    <div>{row.approverName}</div>
                    <div style={{ color: 'var(--gray-500)', fontSize: 12 }}>{row.approverRoleName} {row.approverPositionName ? `- ${row.approverPositionName}` : ''}</div>
                </div>
            ),
        },
        {
            title: 'Còn lại',
            dataIndex: 'hoursLeft',
            width: 120,
            align: 'center' as const,
            render: (hours: number) => <Tag color={hours <= 2 ? 'red' : hours <= 6 ? 'orange' : 'blue'}>{hours}h</Tag>,
        },
        {
            title: 'Nhắc nhở xử lý',
            dataIndex: 'canRemind',
            width: 220,
            render: (_: boolean, row: NearOverdueItem) => {
                if (!row.canRemind) {
                    return <Tag>Đã hiển thị cho cấp trên</Tag>;
                }
                const loading = remindingApprovalIds.includes(row.approvalId);
                return (
                    <Button
                        type="primary"
                        size="small"
                        loading={loading}
                        onClick={async () => {
                                try {
                                    setRemindingApprovalIds((prev) => [...prev, row.approvalId]);
                                    const result = await deadlineService.remindNearOverdue(row.approvalId);
                                    messageApi.success(result?.message || 'Đã gửi nhắc nhở qua app, email và SMS');
                                } catch (error: any) {
                                    const msg = error?.response?.data?.message;
                                    messageApi.error(Array.isArray(msg) ? msg[0] : (msg || 'Gửi nhắc nhở thất bại'));
                                } finally {
                                    setRemindingApprovalIds((prev) => prev.filter((id) => id !== row.approvalId));
                                }
                        }}
                    >
                        Nhắc nhở cấp dưới
                    </Button>
                );
            },
        },
    ];

    useEffect(() => {
        if (summaryPages.length <= 1) {
            setSummaryPage(0);
            return;
        }
        const timer = window.setInterval(() => {
            setSummaryPage((prev) => (prev + 1) % summaryPages.length);
        }, 5000);
        return () => window.clearInterval(timer);
    }, [summaryPages.length]);

    useEffect(() => {
        if (summaryPage >= summaryPages.length && summaryPages.length > 0) {
            setSummaryPage(0);
        }
    }, [summaryPage, summaryPages.length]);

    if (loading && !data) {
        return (
            <div className="flex justify-center items-center h-64 flex-col gap-3">
                <Spin size="large" />
                <div style={{ color: 'var(--gray-500)', fontSize: 13 }}>Đang tải báo cáo...</div>
            </div>
        );
    }

    return (
        <Spin spinning={loading}>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Báo cáo thống kê</h1>
                    <p className="page-subtitle">Tổng quan tình trạng xử lý văn bản trong cơ quan</p>
                </div>
                <div className="flex items-center gap-2" style={isCompact ? { width: '100%', flexWrap: 'wrap' } : undefined}>
                    <DatePicker
                        value={filterYear ? dayjs(`${filterYear}-01-01`) : null}
                        onChange={(date) => setFilterYear(date ? String(date.year()) : String(new Date().getFullYear()))}
                        picker="year"
                        style={{ width: 120 }}
                        allowClear={false}
                    />
                    <Button icon={<DownloadOutlined />} onClick={handleExportExcel} style={isCompact ? { flex: '1 1 140px' } : undefined}>Xuất báo cáo</Button>
                </div>
            </div>

            {/* Summary + Pie Status */}
            <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
                <Col xs={24} lg={14}>
                    <div style={{ height: '100%' }}>
                        <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>
                            Tổng quan theo cấp quản lý lãnh đạo
                        </div>
                        <Row gutter={[12, 12]}>
                            {currentSummaryCards.map((s) => (
                                <Col xs={24} sm={12} key={s.title}>
                                    <div className="stat-card" style={{ background: s.bg, borderLeft: `4px solid ${s.color}`, minHeight: 122 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                            <div>
                                                <div style={{ color: s.color, fontSize: 28, fontWeight: 700 }}>{s.value}</div>
                                                <div style={{ color: 'var(--gray-500)', fontSize: 13, marginTop: 2 }}>{s.title}</div>
                                            </div>
                                            <div style={{ fontSize: 24, color: s.color, opacity: 0.6 }}>{s.icon}</div>
                                        </div>
                                    </div>
                                </Col>
                            ))}
                        </Row>
                        {summaryPages.length > 1 && (
                            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                {summaryPages.map((_, idx) => {
                                    const active = idx === summaryPage;
                                    return (
                                        <button
                                            key={`summary-dot-${idx}`}
                                            type="button"
                                            aria-label={`Chuyển đến trang ${idx + 1}`}
                                            onClick={() => setSummaryPage(idx)}
                                            style={{
                                                width: active ? 20 : 10,
                                                height: 10,
                                                borderRadius: 999,
                                                border: 'none',
                                                cursor: 'pointer',
                                                background: active ? 'var(--primary)' : 'var(--gray-300)',
                                                transition: 'all 0.25s ease',
                                            }}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </Col>
                <Col xs={24} lg={10}>
                    <div className="chart-card" style={{ height: '100%' }}>
                        <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>
                            Phân loại văn bản đã ban hành
                        </div>
                        {!hasPieData ? (
                            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu trạng thái" />
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexDirection: isCompact ? 'column' : 'row' }}>
                                <div style={{ width: isCompact ? '100%' : '58%', height: 250 }}>
                                    <ResponsiveContainer>
                                        <PieChart>
                                            <Pie
                                                data={statusPieData}
                                                dataKey="value"
                                                nameKey="name"
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={58}
                                                outerRadius={92}
                                                paddingAngle={2}
                                            >
                                                {statusPieData.map((entry, idx) => (
                                                    <Cell key={`${entry.name}-${idx}`} fill={STATUS_PIE_COLORS[idx % STATUS_PIE_COLORS.length]} />
                                                ))}
                                            </Pie>
                                            <RechartTooltip />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div style={{ width: isCompact ? '100%' : '42%', display: 'grid', gap: 6 }}>
                                    {statusPieData.map((item, idx) => (
                                        <div key={item.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border-light)', borderRadius: 8, padding: '6px 10px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <span style={{ width: 10, height: 10, borderRadius: '50%', display: 'inline-block', background: STATUS_PIE_COLORS[idx % STATUS_PIE_COLORS.length] }} />
                                                <span style={{ color: 'var(--gray-600)', fontSize: 13 }}>{item.name}</span>
                                            </div>
                                            <strong style={{ color: item.color }}>{item.value}</strong>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </Col>
            </Row>

            <div className="chart-card" style={{ marginBottom: 20 }}>
                <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>
                    Văn bản sắp quá hạn (màn theo dõi 24h)
                </div>
                {nearOverdueDocs.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có văn bản nào sắp quá hạn trong 24 giờ tới" />
                ) : (
                    <Table
                        rowKey="approvalId"
                        size="middle"
                        pagination={{ pageSize: 8, showSizeChanger: false }}
                        dataSource={nearOverdueDocs}
                        columns={nearOverdueColumns}
                        scroll={isCompact ? { x: 1280 } : undefined}
                    />
                )}
                <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 12 }}>
                    Cấp trên theo phòng ban/cấp sẽ nhìn thấy văn bản sắp tới hạn và có thể bấm “Nhắc nhở cấp dưới”. Hệ thống gửi đồng thời qua app, email và SMS.
                </div>
            </div>

            <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
                {/* Monthly Bar Chart */}
                <Col xs={24} lg={14}>
                    <div className="chart-card" style={{ height: '100%' }}>
                        <div className="flex items-center gap-2 mb-4">
                            <BarChartOutlined style={{ color: 'var(--primary)', fontSize: 16 }} />
                            <span className="font-bold" style={{ color: 'var(--gray-800)' }}>Văn bản theo tháng — {filterYear}</span>
                            <Button
                                type="text"
                                size="small"
                                icon={<SyncOutlined />}
                                onClick={() => void fetchReports({ includeNearOverdue: false })}
                                disabled={loading}
                            />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 160, padding: '0 8px', overflowX: 'auto' }}>
                            {monthlyStats.map(m => {
                                const h = Math.round(((m.published + m.signed + m.pending) / maxMonthly) * 140);
                                const totalMonth = m.published + m.signed + m.pending;
                                const pubH = totalMonth > 0 ? Math.round((m.published / totalMonth) * h) : 0;
                                const signedH = totalMonth > 0 ? Math.round((m.signed / totalMonth) * h) : 0;
                                return (
                                    <div key={m.month} style={{ flex: 1, minWidth: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                                        <div style={{ display: 'flex', flexDirection: 'column-reverse', height: 140, width: '100%', maxWidth: 40, borderRadius: 6, overflow: 'hidden', background: 'var(--gray-100)' }}>
                                            <div style={{ height: pubH, background: '#10b981', borderRadius: '0 0 6px 6px' }} title={`Đã ban hành: ${m.published}`} />
                                            <div style={{ height: signedH, background: '#22d3ee' }} title={`Đã ký: ${m.signed}`} />
                                            <div style={{ height: Math.max(h - pubH - signedH, 0), background: '#fbbf24' }} title={`Đang xử lý: ${m.pending}`} />
                                            <div style={{ flex: 1 }} />
                                        </div>
                                        <span style={{ fontSize: 11, color: 'var(--gray-400)' }}>{m.month.replace('Tháng ', 'T')}</span>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="flex gap-4 mt-3 justify-center">
                            <span style={{ fontSize: 12, color: '#10b981' }}>■ Đã ban hành</span>
                            <span style={{ fontSize: 12, color: '#22d3ee' }}>■ Đã ký</span>
                            <span style={{ fontSize: 12, color: '#fbbf24' }}>■ Đang xử lý</span>
                        </div>
                    </div>
                </Col>

                {/* Breakdown by type */}
                <Col xs={24} lg={10}>
                    <div className="chart-card" style={{ height: '100%' }}>
                        <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>Phân loại văn bản đã ban hành</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {typeStats.length === 0 && <div className="text-center text-gray-400 my-8">Chưa có dữ liệu</div>}
                            {typeStats.map((t, idx) => (
                                <div key={t.typeName}>
                                    <div className="flex justify-between text-xs mb-1" style={{ color: 'var(--gray-600)' }}>
                                        <span style={{ fontWeight: 600 }}>{t.typeName}</span>
                                        <span>{t.count} VB ({typeTotal > 0 ? Math.round((t.count / typeTotal) * 100) : 0}%)</span>
                                    </div>
                                    <Progress
                                        percent={typeTotal > 0 ? Math.round((t.count / typeTotal) * 100) : 0}
                                        strokeColor={TYPE_COLORS[idx % TYPE_COLORS.length]}
                                        size="small"
                                        showInfo={false}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </Col>
            </Row>

            {/* Department table */}
            <div className="chart-card">
                <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>Chi tiết theo phòng ban</div>
                {isCompact ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {deptStats.map((d) => {
                            const pct = d.total > 0 ? Math.round((d.published / d.total) * 100) : 0;
                            return (
                                <Card key={d.deptId} size="small" variant="outlined" style={{ borderRadius: 14 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                                        <div>
                                            <div style={{ fontWeight: 800, color: 'var(--gray-800)' }}>{d.deptName}</div>
                                            <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 4 }}>
                                                Tổng: <Tag color="blue">{d.total}</Tag> • Đã ký: <Tag color="cyan">{d.signed}</Tag> • Đã ban hành: <Tag color="green">{d.published}</Tag>
                                            </div>
                                            <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 6 }}>
                                                Đang xử lý: <Tag color="orange">{d.pending}</Tag> • Bị từ chối: <Tag color={d.rejected > 0 ? 'red' : 'default'}>{d.rejected}</Tag> • Quá hạn: <Tag color={(d.overdue ?? 0) > 0 ? 'magenta' : 'default'}>{d.overdue ?? 0}</Tag>
                                            </div>
                                            <div style={{ color: 'var(--gray-500)', fontSize: 12, marginTop: 6 }}>
                                                Nhân viên: <Tag color="geekblue">{d.employeeCount ?? 0}</Tag>
                                            </div>
                                        </div>
                                        <div style={{ minWidth: 120, textAlign: 'right' }}>
                                            <div style={{ color: 'var(--gray-500)', fontSize: 12, fontWeight: 700 }}>Tỷ lệ ban hành</div>
                                            <div style={{ marginTop: 8 }}>
                                                <Progress percent={pct} size="small" strokeColor="#10b981" />
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                ) : (
                    <Table
                        columns={deptColumns}
                        dataSource={deptStats}
                        rowKey="deptId"
                        pagination={false}
                        size="middle"
                        summary={(pageData) => {
                            const t = pageData.reduce((sum, r) => sum + r.total, 0);
                            const emp = pageData.reduce((sum, r: any) => sum + (r.employeeCount ?? 0), 0);
                            const s = pageData.reduce((sum, r: any) => sum + (r.signed ?? 0), 0);
                            const p = pageData.reduce((sum, r) => sum + r.published, 0);
                            const pe = pageData.reduce((sum, r) => sum + r.pending, 0);
                            const rej = pageData.reduce((sum, r) => sum + r.rejected, 0);
                            const od = pageData.reduce((sum, r: any) => sum + (r.overdue ?? 0), 0);
                            return (
                                <>
                                    <Table.Summary.Row style={{ background: 'transparent' }}>
                                        <Table.Summary.Cell index={0} colSpan={9}>
                                            <div style={{ height: 3, background: '#ebebebff', borderRadius: 4, marginTop: 8 }} />
                                        </Table.Summary.Cell>
                                    </Table.Summary.Row>
                                    <Table.Summary.Row style={{ background: 'rgba(0, 0, 0, 0.02)', fontWeight: 700 }}>
                                        <Table.Summary.Cell index={0}><span style={{ color: 'var(--gray-800)' }}>Tổng cộng</span></Table.Summary.Cell>
                                        <Table.Summary.Cell index={1} align="center"><Tag color="geekblue">{emp}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={2} align="center"><Tag color="blue">{t}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={3} align="center"><Tag color="cyan">{s}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={4} align="center"><Tag color="green">{p}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={5} align="center"><Tag color="orange">{pe}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={6} align="center"><Tag color="red">{rej}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={7} align="center"><Tag color="magenta">{od}</Tag></Table.Summary.Cell>
                                        <Table.Summary.Cell index={8} align="center">
                                            <Progress percent={t > 0 ? Math.round((p / t) * 100) : 0} size="small" strokeColor="#10b981" style={{ minWidth: 100 }} />
                                        </Table.Summary.Cell>
                                    </Table.Summary.Row>
                                </>
                            );
                        }}
                    />
                )}
            </div>

            <div className="chart-card" style={{ marginTop: 16 }}>
                <div className="font-bold mb-4" style={{ color: 'var(--gray-800)' }}>Danh sách nhân viên khối bạn quản lý</div>
                {managedEmployees.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu nhân sự trong phạm vi quản lý" />
                ) : (
                    <Table
                        rowKey="id"
                        size="middle"
                        pagination={{ pageSize: 10, showSizeChanger: false }}
                        dataSource={managedEmployees}
                        columns={[
                            { title: 'Mã NV', dataIndex: 'employeeCode', width: 120 },
                            { title: 'Họ tên', dataIndex: 'fullName', render: (v: string) => <strong>{v}</strong> },
                            { title: 'Phòng ban', dataIndex: 'departmentName', width: 240 },
                            { title: 'Chức danh', dataIndex: 'positionName', width: 220 },
                            { title: 'Vai trò', dataIndex: 'roleName', width: 160 },
                        ]}
                        scroll={isCompact ? { x: 900 } : undefined}
                    />
                )}
            </div>
        </Spin>
    );
};

export default ReportPage;
