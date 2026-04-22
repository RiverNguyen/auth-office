import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Table, Input, DatePicker, Tag, Button, Modal, Descriptions, Select, Space, Spin, Tabs, message, Card, Pagination } from 'antd';
import { SearchOutlined, DownloadOutlined, EyeOutlined, ReloadOutlined, LoginOutlined, SafetyCertificateOutlined, AuditOutlined, WarningOutlined } from '@ant-design/icons';
import apiClient from '@/services/apiClient';
import dayjs from 'dayjs';
import { TABLE_SCROLL_Y } from '@/constants/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';

interface SystemLog {
    id: number;
    userId?: number;
    action: string;
    module: string;
    description?: string;
    ipAddress?: string;
    userAgent?: string;
    requestMethod?: string;
    requestUrl?: string;
    responseCode?: number;
    severity: string;
    createdAt: string;
    User?: { id: number; fullName: string; username: string } | null;
}

const SEVERITY_COLOR: Record<string, string> = { info: 'blue', warning: 'orange', error: 'red', critical: 'purple' };

const TAB_FILTERS: Record<string, { modules?: string[]; severities?: string[] }> = {
    all: {},
    login: { modules: ['auth'] },
    signature: { modules: ['signatures', 'sign'] },
    audit: { modules: ['users', 'departments', 'roles', 'permissions', 'documents', 'workflows', 'positions', 'settings'] },
    errors: { severities: ['error', 'critical'] },
};

const LogPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [searchParams, setSearchParams] = useSearchParams();

    // URL state
    const activeTab = searchParams.get('tab') || 'all';
    const search = searchParams.get('q') || '';
    const page = Number(searchParams.get('page')) || 1;
    const pageSize = Number(searchParams.get('limit')) || 10;
    const filterModule = searchParams.get('module') || undefined;
    const filterSeverity = searchParams.get('severity') || undefined;
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const [logs, setLogs] = useState<SystemLog[]>([]);
    const [loading, setLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [viewing, setViewing] = useState<SystemLog | null>(null);
    const [searchInput, setSearchInput] = useState(search);
    const [isSearchComposing, setIsSearchComposing] = useState(false);

    const updateParams = (updates: Record<string, string | number | undefined>) => {
        const newParams = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === undefined || value === '' || (key === 'tab' && value === 'all') || (key === 'page' && value === 1)) {
                newParams.delete(key);
            } else {
                newParams.set(key, String(value));
            }
        });
        setSearchParams(newParams, { replace: true });
    };

    const load = useCallback((pg = page, limit = pageSize) => {
        setLoading(true);
        const tabFilter = TAB_FILTERS[activeTab];

        const params = new URLSearchParams({
            page: String(pg),
            limit: String(limit)
        });

        if (search) params.append('search', search);
        if (filterModule) params.append('module', filterModule);
        if (filterSeverity) params.append('severity', filterSeverity);

        // Tab-specific module/severity filters
        if (tabFilter.modules?.length) params.append('module', tabFilter.modules[0]);
        if (tabFilter.severities?.length) params.append('severity', tabFilter.severities[0]);

        if (startDate && endDate) {
            params.append('startDate', startDate);
            params.append('endDate', endDate);
        }

        apiClient.get(`/api/v1/admin/logs?${params.toString()}`)
            .then(r => {
                const body = r.data;
                const data: SystemLog[] = body?.data ?? [];
                setLogs(data);
                setTotal(body?.metadata?.total ?? data.length);
            })
            .catch(() => {
                message.error('Không thể tải nhật ký hệ thống');
            })
            .finally(() => setLoading(false));
    }, [activeTab, search, filterModule, filterSeverity, startDate, endDate, pageSize]);

    useEffect(() => { load(1); }, [activeTab, search, filterModule, filterSeverity, startDate, endDate, load]);

    useEffect(() => {
        if (!isSearchComposing) {
            setSearchInput(search);
        }
    }, [search, isSearchComposing]);

    const commitSearch = (value: string) => {
        updateParams({ q: value, page: 1 });
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchInput(value);
        if (!isSearchComposing) {
            commitSearch(value);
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

    const filtered = logs; // Server-side filtered

    const modules = [...new Set(logs.map(l => l.module))].sort();

    const columns = [
        {
            title: 'Thời gian', dataIndex: 'createdAt', width: 160,
            render: (v: string) => dayjs(v).format('DD/MM/YYYY HH:mm:ss'),
            sorter: (a: SystemLog, b: SystemLog) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        },
        {
            title: 'Mức độ', dataIndex: 'severity', width: 90,
            render: (v: string) => <Tag color={SEVERITY_COLOR[v] ?? 'default'}>{v?.toUpperCase()}</Tag>,
        },
        {
            title: 'Module', dataIndex: 'module', width: 120,
            render: (v: string) => <Tag>{v}</Tag>,
        },
        {
            title: 'Hành động', dataIndex: 'action', width: 130,
            render: (v: string) => <code style={{ fontSize: 12, color: 'var(--primary)' }}>{v}</code>,
        },
        {
            title: 'Người dùng', width: 160,
            render: (_: unknown, r: SystemLog) => r.User?.fullName || <span style={{ color: '#94a3b8' }}>Hệ thống</span>,
        },
        {
            title: 'Mô tả', dataIndex: 'description',
            render: (v: string) => v || <span style={{ color: '#94a3b8' }}>—</span>,
            ellipsis: true,
        },
        {
            title: 'HTTP', dataIndex: 'responseCode', width: 70,
            render: (v: number) => v ? <Tag color={v < 400 ? 'green' : 'red'}>{v}</Tag> : null,
        },
        {
            title: '', width: 50, fixed: 'right' as const,
            render: (_: unknown, r: SystemLog) => (
                <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => setViewing(r)} />
            ),
        },
    ];

    return (
        <div style={{ marginBottom: 10 }}>
            <div className="content-card">
                {/* Tab navigation */}
                <Tabs activeKey={activeTab} onChange={k => updateParams({ tab: k, page: 1, module: undefined, severity: undefined })}
                    style={{ padding: isCompact ? '0 12px' : '0 24px' }}
                    tabBarExtraContent={
                        <Button icon={<ReloadOutlined />} onClick={() => load(1)} loading={loading} size="small" style={{ marginRight: 24 }}>
                            Làm mới
                        </Button>
                    }
                    items={[
                        { key: 'all', label: 'Tất cả', icon: <ReloadOutlined /> },
                        { key: 'login', label: 'Đăng nhập', icon: <LoginOutlined /> },
                        { key: 'signature', label: 'Chữ ký số', icon: <SafetyCertificateOutlined /> },
                        { key: 'audit', label: 'Kiểm toán', icon: <AuditOutlined /> },
                        { key: 'errors', label: 'Lỗi hệ thống', icon: <WarningOutlined /> },
                    ]}
                />
                {/* Filter bar */}
                <div
                    style={{
                        padding: isCompact ? '12px 12px' : '16px 24px',
                        borderBottom: '1px solid var(--border-light)',
                        display: 'flex',
                        gap: 12,
                        flexWrap: 'wrap',
                        alignItems: isCompact ? 'stretch' : 'center',
                        flexDirection: isCompact ? 'column' : 'row',
                    }}
                >
                    <Input placeholder="Tìm kiếm hành động, mô tả..." prefix={<SearchOutlined />}
                        style={{ width: isCompact ? '100%' : 280, borderRadius: 8 }} allowClear value={searchInput} onChange={handleSearchChange} onCompositionStart={handleSearchCompositionStart} onCompositionEnd={handleSearchCompositionEnd} />
                    <Select placeholder="Module" allowClear style={{ width: isCompact ? '100%' : 140 }} value={filterModule} onChange={v => updateParams({ module: v, page: 1 })}>
                        {modules.map(m => <Select.Option key={m} value={m}>{m}</Select.Option>)}
                    </Select>
                    <Select placeholder="Mức độ" allowClear style={{ width: isCompact ? '100%' : 120 }} value={filterSeverity} onChange={v => updateParams({ severity: v, page: 1 })}>
                        {['info', 'warning', 'error', 'critical'].map(s =>
                            <Select.Option key={s} value={s}><Tag color={SEVERITY_COLOR[s]}>{s.toUpperCase()}</Tag></Select.Option>)}
                    </Select>
                    <DatePicker.RangePicker format="DD/MM/YYYY" placeholder={['Từ ngày', 'Đến ngày']}
                        value={startDate && endDate ? [dayjs(startDate), dayjs(endDate)] : null} 
                        onChange={v => {
                            if (v && v[0] && v[1]) {
                                updateParams({ startDate: v[0].startOf('day').toISOString(), endDate: v[1].endOf('day').toISOString(), page: 1 });
                            } else {
                                updateParams({ startDate: undefined, endDate: undefined, page: 1 });
                            }
                        }} 
                    />
                    {!isCompact && <div style={{ flex: 1 }} />}
                    <Space direction={isCompact ? 'vertical' : 'horizontal'} style={isCompact ? { width: '100%' } : undefined}>
                        <Button icon={<DownloadOutlined />} block={isCompact}>Xuất Excel</Button>
                    </Space>
                </div>

                <Spin spinning={loading}>
                    {isCompact ? (
                        <div style={{ padding: '12px 12px 16px' }}>
                            {filtered.length === 0 ? (
                                <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>Không có nhật ký</div>
                            ) : (
                                <>
                                    {filtered.map((l) => (
                                        <Card key={l.id} size="small" style={{ marginBottom: 12 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                <div style={{ minWidth: 0 }}>
                                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                                        <Tag color={SEVERITY_COLOR[l.severity] ?? 'default'} style={{ margin: 0 }}>
                                                            {l.severity?.toUpperCase()}
                                                        </Tag>
                                                        <Tag style={{ margin: 0 }}>{l.module}</Tag>
                                                        {l.responseCode ? (
                                                            <Tag color={l.responseCode < 400 ? 'green' : 'red'} style={{ margin: 0 }}>
                                                                {l.responseCode}
                                                            </Tag>
                                                        ) : null}
                                                    </div>
                                                    <div style={{ marginTop: 8, fontWeight: 800, color: 'var(--gray-800)' }}>
                                                        <code style={{ color: 'var(--primary)' }}>{l.action}</code>
                                                    </div>
                                                    <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 12 }}>
                                                        {dayjs(l.createdAt).format('DD/MM/YYYY HH:mm:ss')}
                                                    </div>
                                                    <div style={{ marginTop: 8, color: 'var(--gray-700)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                        {l.description || '—'}
                                                    </div>
                                                    <div style={{ marginTop: 8, color: 'var(--gray-500)', fontSize: 12 }}>
                                                        Người dùng: {l.User?.fullName || 'Hệ thống'}
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                    <Button type="text" icon={<EyeOutlined />} onClick={() => setViewing(l)}>Xem</Button>
                                                </div>
                                            </div>
                                        </Card>
                                    ))}
                                    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                                        <Pagination
                                            total={total}
                                            pageSize={pageSize}
                                            current={page}
                                            onChange={(p, sz) => updateParams({ page: p, limit: sz })}
                                            showSizeChanger
                                            pageSizeOptions={['5', '10', '15', '20', '50', '100']}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <Table
                            columns={columns}
                            dataSource={filtered}
                            rowKey="id"
                            size="middle"
                            pagination={{
                                total,
                                pageSize: pageSize,
                                current: page,
                                onChange: (p, sz) => load(p, sz),
                                showSizeChanger: true,
                                pageSizeOptions: ['5', '10', '15', '20', '50', '100'],
                            }}
                            className="responsive-table"
                            scroll={{ x: 1000, y: TABLE_SCROLL_Y }}
                        />
                    )}
                </Spin>
            </div>

            {/* Detail Modal */}
            <Modal title="Chi tiết nhật ký" open={!!viewing} onCancel={() => setViewing(null)} footer={null} width={isCompact ? '100%' : 720}>
                {viewing && (
                    <Descriptions bordered size="small" column={isCompact ? 1 : 2}>
                        <Descriptions.Item label="Thời gian" span={isCompact ? 1 : 2}>{dayjs(viewing.createdAt).format('DD/MM/YYYY HH:mm:ss')}</Descriptions.Item>
                        <Descriptions.Item label="Mức độ">
                            <Tag color={SEVERITY_COLOR[viewing.severity]}>{viewing.severity?.toUpperCase()}</Tag>
                        </Descriptions.Item>
                        <Descriptions.Item label="Module"><Tag>{viewing.module}</Tag></Descriptions.Item>
                        <Descriptions.Item label="Hành động" span={isCompact ? 1 : 2}>
                            <code style={{ color: 'var(--primary)' }}>{viewing.action}</code>
                        </Descriptions.Item>
                        <Descriptions.Item label="Người dùng">{viewing.User?.fullName ?? '—'}</Descriptions.Item>
                        <Descriptions.Item label="Username">{viewing.User?.username ?? '—'}</Descriptions.Item>
                        <Descriptions.Item label="IP">{viewing.ipAddress ?? '—'}</Descriptions.Item>
                        <Descriptions.Item label="HTTP">
                            {viewing.requestMethod} {viewing.requestUrl ?? '—'}
                            {viewing.responseCode ? <Tag color={viewing.responseCode < 400 ? 'green' : 'red'} style={{ marginLeft: 8 }}>{viewing.responseCode}</Tag> : null}
                        </Descriptions.Item>
                        <Descriptions.Item label="Mô tả" span={isCompact ? 1 : 2}>{viewing.description ?? '—'}</Descriptions.Item>
                        {viewing.userAgent && (
                            <Descriptions.Item label="User Agent" span={isCompact ? 1 : 2}>
                                <code style={{ fontSize: 11, color: 'var(--gray-400)', wordBreak: 'break-all' }}>{viewing.userAgent}</code>
                            </Descriptions.Item>
                        )}
                    </Descriptions>
                )}
            </Modal>
        </div>
    );
};

export default LogPage;
