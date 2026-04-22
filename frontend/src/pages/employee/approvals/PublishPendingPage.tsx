import React, { useState, useEffect, useCallback } from 'react';
import { Table, Tag, Button, Space, Modal, message, Badge, Form, Input, DatePicker, Spin, Select, Card, Pagination } from 'antd';
import { 
    EyeOutlined, 
    SendOutlined, 
    CheckCircleOutlined,
    SearchOutlined,
    ThunderboltOutlined,
    HistoryOutlined,
    ClockCircleOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import publishingService, { PendingPublish } from '@/services/publishingService';
import dayjs from 'dayjs';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';

const URGENCY_MAP: Record<string, { color: string; label: string }> = {
    thuong:  { color: 'default', label: 'Thường' },
    khan:    { color: 'orange',  label: 'Khẩn' },
    hoa_toc: { color: 'red',     label: 'Hỏa tốc' },
    normal:  { color: 'default', label: 'Thường' },
    urgent:  { color: 'orange',  label: 'Khẩn' },
    express: { color: 'red',     label: 'Hỏa tốc' },
};

const MOBILE_MAX = '(max-width: 768px)';

const PublishPendingPage: React.FC = () => {
    const { user } = useAuthStore();
    const navigate = useNavigate();
    const [docs, setDocs] = useState<PendingPublish[]>([]);
    const [loading, setLoading] = useState(false);
    const [publishModal, setPublishModal] = useState<PendingPublish | null>(null);
    const [publishing, setPublishing] = useState<number | null>(null);
    const [completedPublishId, setCompletedPublishId] = useState<number | null>(null);
    const [pubForm] = Form.useForm();

    const [searchText, setSearchText] = useState('');
    const [urgencyFilter, setUrgencyFilter] = useState('all');
    const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
    const isMobile = useMediaQuery(MOBILE_MAX);
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [mobilePage, setMobilePage] = useState(1);
    const pageSize = 10;

    const fetchDocs = useCallback(async () => {
        try {
            setLoading(true);
            const data = await publishingService.getPendingPublishes();
            setDocs(Array.isArray(data) ? data : (data as any).data ?? []);
        } catch {
            message.error('Không thể tải danh sách văn bản chờ ban hành');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void fetchDocs(); }, [fetchDocs]);

    useEffect(() => {
        const handler = () => { void fetchDocs(); };
        window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
        return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    }, [fetchDocs]);

    const filteredDocs = React.useMemo(() => {
        let result = [...docs];
        if (searchText) {
            const lowSearch = searchText.toLowerCase();
            result = result.filter(d => d.title.toLowerCase().includes(lowSearch) || d.documentNumber.toLowerCase().includes(lowSearch));
        }
        if (urgencyFilter !== 'all') {
            result = result.filter(d => d.urgency === urgencyFilter);
        }
        result.sort((a, b) => {
            const timeA = new Date(a.createdAt).getTime();
            const timeB = new Date(b.createdAt).getTime();
            return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
        });
        return result;
    }, [docs, searchText, urgencyFilter, sortOrder]);

    useEffect(() => {
        setMobilePage(1);
    }, [filteredDocs.length, searchText, urgencyFilter, sortOrder]);

    const pagedDocsForMobile = React.useMemo(() => {
        const start = (mobilePage - 1) * pageSize;
        return filteredDocs.slice(start, start + pageSize);
    }, [filteredDocs, mobilePage]);

    const openPublishModal = (doc: PendingPublish) => {
        pubForm.resetFields();
        pubForm.setFieldsValue({ publishDate: dayjs() });
        setPublishModal(doc);
    };

    const handlePublish = async () => {
        if (!publishModal) return;
        try {
            const values = await pubForm.validateFields();
            setPublishing(publishModal.id);
            
            const pubRes: any = await publishingService.publishDoc(publishModal.id, {
                publishNumber: values.publishNumber,
                publishDate: dayjs(values.publishDate).format('YYYY-MM-DD'),
            });

            // Only close modal and reset state on SUCCESS
            setPublishModal(null);
            message.success(<span>Đã ban hành <strong>{publishModal.documentNumber}</strong> thành công</span>);
            
            if (pubRes?.email?.sent && Array.isArray(pubRes.email.recipients) && pubRes.email.recipients.length) {
                message.success(`Đã gửi email tới: ${pubRes.email.recipients.join(', ')}`);
            }
            if (pubRes?.email?.hint) {
                message.warning(pubRes.email.hint);
            }
            setCompletedPublishId(publishModal.id);
            await new Promise((resolve) => setTimeout(resolve, 700));
            await fetchDocs();
            window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
            window.dispatchEvent(new Event('notification-updated'));
        } catch (err: any) {
            if (err?.errorFields) return;
            message.error(err?.response?.data?.message ?? 'Ban hành thất bại');
        } finally {
            setPublishing(null);
            setCompletedPublishId(null);
        }
    };

    const columns = [
        {
            title: 'Văn bản', width: 240,
            render: (_: unknown, r: PendingPublish) => (
                <div>
                    <a className="font-semibold text-teal-600" onClick={() => navigate(`/publishing/pending/${r.id}`)}>{r.documentNumber}</a>
                    <div className="text-xs text-gray-500 mt-0.5">{r.DocumentType?.name}</div>
                </div>
            ),
        },
        {
            title: 'Tiêu đề', dataIndex: 'title',
            render: (t: string, r: PendingPublish) => <a className="text-gray-800 hover:text-teal-600" onClick={() => navigate(`/publishing/pending/${r.id}`)}>{t}</a>,
        },
        { title: 'Người tạo', width: 160, render: (_: unknown, r: PendingPublish) => <span className="font-medium text-sm">{r.Creator?.fullName}</span> },
        {
            title: 'Độ khẩn', dataIndex: 'urgency', width: 90,
            render: (u: string) => {
                const info = URGENCY_MAP[u] ?? { color: 'default', label: u };
                return <Tag color={info.color}>{info.label}</Tag>;
            },
        },
        {
            title: 'Ngày tạo', dataIndex: 'createdAt', width: 120,
            render: (d: string) => <span className="text-sm text-gray-600">{new Date(d).toLocaleDateString('vi-VN')}</span>,
        },
        {
            title: 'Thao tác', width: 160,
            render: (_: unknown, r: PendingPublish) => (
                <Space size={4}>
                    <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => navigate(`/publishing/pending/${r.id}`)} />
                    <Button
                        type="primary"
                        size="small"
                        icon={completedPublishId === r.id ? <CheckCircleOutlined /> : <SendOutlined />}
                        loading={publishing === r.id}
                        disabled={completedPublishId === r.id}
                        onClick={() => openPublishModal(r)}
                        style={{ background: '#0d9488', borderColor: '#0d9488' }}
                    >
                        {completedPublishId === r.id ? 'Hoàn thành' : 'Ban hành'}
                    </Button>
                </Space>
            ),
        },
    ];

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Chờ ban hành</h1>
                    <p className="page-subtitle">
                        {user?.fullName} — {user?.roleName} |{' '}
                        <Badge count={filteredDocs.length} color="#0d9488" /> văn bản đã ký chờ ban hành {searchText && `khớp với "${searchText}"`}
                    </p>
                </div>
            </div>

            <div className="content-card">
                <Spin spinning={loading}>
                    <div
                        style={{
                            padding: isMobile ? '12px 12px' : '16px 24px',
                            display: 'flex',
                            gap: 12,
                            flexWrap: isCompact ? 'nowrap' : 'wrap',
                            flexDirection: isCompact ? 'column' : 'row',
                            borderBottom: '1px solid #f1f5f9',
                        }}
                    >
                        <Input
                            placeholder="Tìm theo số hiệu, tiêu đề..."
                            prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            style={{ width: isCompact ? '100%' : 320, borderRadius: 6 }}
                            allowClear
                        />
                        <Select
                            value={urgencyFilter}
                            onChange={setUrgencyFilter}
                            style={{ width: isCompact ? '100%' : 180 }}
                            suffixIcon={<ThunderboltOutlined style={{ color: urgencyFilter === 'all' ? '#94a3b8' : '#0d9488' }} />}
                            options={[
                                { value: 'all', label: 'Tất cả độ khẩn' },
                                { value: 'thuong', label: <Tag color="default" style={{ margin: 0 }}>Thường</Tag> },
                                { value: 'khan', label: <Tag color="orange" style={{ margin: 0 }}>Khẩn</Tag> },
                                { value: 'hoa_toc', label: <Tag color="red" style={{ margin: 0 }}>Hỏa tốc</Tag> },
                            ]}
                        />
                        <Select
                            value={sortOrder}
                            onChange={setSortOrder}
                            style={{ width: isCompact ? '100%' : 220 }}
                            suffixIcon={<HistoryOutlined style={{ color: '#94a3b8' }} />}
                            options={[
                                { value: 'newest', label: <Space><ClockCircleOutlined /> Văn bản mới nhất</Space> },
                                { value: 'oldest', label: <Space><HistoryOutlined /> Văn bản sắp hết hạn</Space> },
                            ]}
                        />
                    </div>

                    {isCompact ? (
                        <div>
                            {filteredDocs.length === 0 ? (
                                <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray-400)' }}>
                                    <CheckCircleOutlined
                                        style={{
                                            fontSize: 32,
                                            color:
                                                searchText || urgencyFilter !== 'all' ? '#cbd5e1' : '#10b981',
                                        }}
                                    />
                                    <div style={{ marginTop: 8, fontWeight: 600 }}>
                                        {searchText || urgencyFilter !== 'all'
                                            ? 'Không tìm thấy văn bản nào phù hợp với bộ lọc'
                                            : 'Không có văn bản chờ ban hành'}
                                    </div>
                                    {(searchText || urgencyFilter !== 'all') && (
                                        <Button
                                            type="link"
                                            onClick={() => {
                                                setSearchText('');
                                                setUrgencyFilter('all');
                                            }}
                                            style={{ marginTop: 8 }}
                                        >
                                            Xóa bộ lọc
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <>
                                    <div style={{ padding: '0 12px 12px' }}>
                                        {pagedDocsForMobile.map((r) => {
                                            const urgencyInfo = URGENCY_MAP[r.urgency] ?? { color: 'default', label: r.urgency };
                                            return (
                                                <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                        <div style={{ minWidth: 0 }}>
                                                            <a
                                                                className="font-semibold text-teal-600"
                                                                onClick={() => navigate(`/publishing/pending/${r.id}`)}
                                                            >
                                                                {r.documentNumber}
                                                            </a>
                                                            <div style={{ color: 'var(--gray-400)', fontSize: 12, marginTop: 4 }}>
                                                                {r.DocumentType?.name}
                                                            </div>
                                                            <div style={{ marginTop: 8, fontWeight: 700, color: 'var(--gray-800)' }}>
                                                                {r.title}
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <Tag color={urgencyInfo.color}>{urgencyInfo.label}</Tag>
                                                        </div>
                                                    </div>

                                                    <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 13 }}>
                                                        Người tạo: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.Creator?.fullName}</span>
                                                    </div>
                                                    <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                                                        Ngày tạo: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{new Date(r.createdAt).toLocaleDateString('vi-VN')}</span>
                                                    </div>

                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                                                        <Button
                                                            type="default"
                                                            block
                                                            icon={<EyeOutlined />}
                                                            onClick={() => navigate(`/publishing/pending/${r.id}`)}
                                                        >
                                                            Xem chi tiết
                                                        </Button>
                                                        <Button
                                                            type="primary"
                                                            block
                                                            icon={completedPublishId === r.id ? <CheckCircleOutlined /> : <SendOutlined />}
                                                            loading={publishing === r.id}
                                                            disabled={completedPublishId === r.id}
                                                            style={{ background: '#0d9488', borderColor: '#0d9488' }}
                                                            onClick={() => openPublishModal(r)}
                                                        >
                                                            {completedPublishId === r.id ? 'Hoàn thành' : 'Ban hành'}
                                                        </Button>
                                                    </div>
                                                </Card>
                                            );
                                        })}
                                    </div>

                                    {filteredDocs.length > pageSize && (
                                        <div style={{ padding: '0 12px 16px', display: 'flex', justifyContent: 'center' }}>
                                            <Pagination
                                                current={mobilePage}
                                                pageSize={pageSize}
                                                total={filteredDocs.length}
                                                onChange={setMobilePage}
                                                showSizeChanger={false}
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    ) : (
                        <Table
                            columns={columns}
                            dataSource={filteredDocs}
                            rowKey="id"
                            pagination={{ pageSize: 10 }}
                            size="middle"
                            rowClassName={(r) =>
                                r.urgency === 'hoa_toc' || r.urgency === 'express'
                                    ? 'bg-red-50'
                                    : r.urgency === 'khan' || r.urgency === 'urgent'
                                      ? 'bg-orange-50'
                                      : ''
                            }
                            locale={{
                                emptyText: (
                                    <div className="py-12 text-center text-gray-400">
                                        <CheckCircleOutlined
                                            style={{
                                                fontSize: 32,
                                                color:
                                                    searchText || urgencyFilter !== 'all' ? '#cbd5e1' : '#10b981',
                                            }}
                                        />
                                        <div className="mt-2 font-medium">
                                            {searchText || urgencyFilter !== 'all'
                                                ? 'Không tìm thấy văn bản nào phù hợp với bộ lọc'
                                                : 'Không có văn bản chờ ban hành'}
                                        </div>
                                        {(searchText || urgencyFilter !== 'all') && (
                                            <Button
                                                type="link"
                                                onClick={() => {
                                                    setSearchText('');
                                                    setUrgencyFilter('all');
                                                }}
                                                style={{ marginTop: 8 }}
                                            >
                                                Xóa bộ lọc
                                            </Button>
                                        )}
                                    </div>
                                ),
                            }}
                        />
                    )}
                </Spin>
            </div>

            {/* Publish modal */}
            <Modal
                title={<span className="font-bold text-teal-700">Ban hành văn bản</span>}
                open={!!publishModal}
                onCancel={() => setPublishModal(null)}
                onOk={handlePublish}
                okText="Xác nhận ban hành"
                cancelText="Hủy"
                okButtonProps={{ style: { background: '#0d9488', borderColor: '#0d9488' } }}
                width={isCompact ? '100%' : 520}
                style={isCompact ? { top: 20 } : undefined}
            >
                {publishModal && (
                    <div style={{ marginBottom: 16 }}>
                        <p className="text-sm text-gray-600 mb-4">
                            Ban hành văn bản <strong>{publishModal.documentNumber}</strong> — {publishModal.title}
                        </p>
                        <Form form={pubForm} layout="vertical" size="middle">
                            <Form.Item name="publishNumber" label="Số ban hành" rules={[{ required: true, message: 'Nhập số ban hành' }]}>
                                <Input placeholder="VD: 01/2026/QĐ-BGĐ" />
                            </Form.Item>
                            <Form.Item name="publishDate" label="Ngày ban hành" rules={[{ required: true, message: 'Chọn ngày ban hành' }]}>
                                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
                            </Form.Item>
                        </Form>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default PublishPendingPage;
