import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Table, Tag, Button, Space, Modal, message, Badge, Tooltip, Spin, Input, Select, Upload, Card, Pagination } from 'antd';
import { 
    EyeOutlined, 
    CheckOutlined, 
    CheckCircleOutlined, 
    ClockCircleOutlined, 
    SearchOutlined,
    HistoryOutlined,
    ThunderboltOutlined,
    CameraOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import signatureService from '../../../services/signatureService';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';

const URGENCY_MAP: Record<string, { color: string; label: string }> = {
    thuong:  { color: 'default', label: 'Thường' },
    khan:    { color: 'orange',  label: 'Khẩn' },
    hoa_toc: { color: 'red',     label: 'Hỏa tốc' },
};

const MOBILE_MAX = '(max-width: 768px)';

interface PendingItem {
    key: string;
    documentId: number;
    title: string;
    documentNumber: string;
    urgency: string;
    status: string;
    createdAt: string;
    Creator: { id: number; fullName: string };
    DocumentType: { id: number; name: string };
    taskType: 'signature';
    stepName?: string;
    totalPdfCount?: number;
    requiredPdfCount?: number;
    signedCount?: number;
    allSigned?: boolean;
}

const SignaturePendingPage: React.FC = () => {
    const { user } = useAuthStore();
    const navigate = useNavigate();
    const [docs, setDocs] = useState<PendingItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [completedId, setCompletedId] = useState<string | null>(null);
    const [rejectModal, setRejectModal] = useState<PendingItem | null>(null);
    const [rejectReason, setRejectReason] = useState('');

    const [searchText, setSearchText] = useState('');
    const [urgencyFilter, setUrgencyFilter] = useState('all');
    const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
    const isMobile = useMediaQuery(MOBILE_MAX);
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const [mobilePage, setMobilePage] = useState(1);
    const pageSize = 10;

    const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
    const [uploadingSignature, setUploadingSignature] = useState(false);

    useEffect(() => {
        signatureService.getMySignature()
            .then(res => { if (res.signatureUrl) setMySignatureUrl(res.signatureUrl); })
            .catch(() => {});
    }, []);

    const handleUploadSignature = async (file: File) => {
        setUploadingSignature(true);
        try {
            const res = await signatureService.uploadSignature(file);
            setMySignatureUrl(res.signatureUrl);
            message.success('Tải ảnh chữ ký thành công!');
        } catch {
            message.error('Lỗi tải ảnh chữ ký');
        } finally {
            setUploadingSignature(false);
        }
        return false;
    };

    const fetchDocs = useCallback(async () => {
        try {
            setLoading(true);
            const sigRaw = await signatureService.getPendingSigns().catch(() => []);
            const sigData = Array.isArray(sigRaw) ? sigRaw : (sigRaw as any).data ?? [];

            const sigItems: PendingItem[] = sigData.map((d: any) => ({
                key: `sig-${d.id}`,
                documentId: d.id,
                title: d.title,
                documentNumber: d.documentNumber,
                urgency: d.urgency,
                status: d.status,
                createdAt: d.createdAt,
                Creator: d.Creator,
                DocumentType: d.DocumentType,
                taskType: 'signature',
                totalPdfCount: d.totalPdfCount,
                requiredPdfCount: d.requiredPdfCount,
                signedCount: d.signedCount,
                allSigned: d.allSigned,
            }));

            setDocs(sigItems);
        } catch {
            message.error('Không thể tải danh sách văn bản chờ xử lý');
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

    const filteredDocs = useMemo(() => {
        let result = [...docs];
        if (searchText) {
            const lowSearch = searchText.toLowerCase();
            result = result.filter(d => 
                d.title.toLowerCase().includes(lowSearch) || 
                d.documentNumber.toLowerCase().includes(lowSearch)
            );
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

    const pagedDocsForMobile = useMemo(() => {
        const start = (mobilePage - 1) * pageSize;
        return filteredDocs.slice(start, start + pageSize);
    }, [filteredDocs, mobilePage]);

    const handleViewDetail = (doc: PendingItem) => {
        // Luồng ký CA thực tế không bắt buộc ảnh chữ ký cá nhân.
        if (!mySignatureUrl) {
            message.info('Bạn có thể ký theo luồng CA thực tế. Ảnh chữ ký chỉ dùng cho chế độ test đặt dấu PDF.');
        }
        navigate(`/signatures/${doc.documentId}`);
    };

    const handleSignFinalize = async (doc: PendingItem) => {
        const needCount = doc.requiredPdfCount ?? doc.totalPdfCount ?? 0;
        if (!doc.allSigned && needCount > 0) {
            message.warning(`Vui lòng ký đủ ${needCount} file PDF cần ký trước khi xác nhận ký số.`);
            return;
        }
        setProcessingId(doc.key);
        try {
            await signatureService.finalize(doc.documentId);
            message.success(`Ký số thành công ${doc.documentNumber}`);
            setCompletedId(doc.key);
            await new Promise((resolve) => setTimeout(resolve, 700));
            await fetchDocs();
            window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
            window.dispatchEvent(new Event('notification-updated'));
        } catch {
            message.error('Ký số thất bại');
        } finally {
            setProcessingId(null);
            setCompletedId(null);
        }
    };

    const handleReject = async () => {
        if (!rejectModal) return;
        if (rejectReason.length < 10) {
            message.warning('Lý do từ chối phải có ít nhất 10 ký tự');
            return;
        }
        setProcessingId(rejectModal.key);
        try {
            await signatureService.rejectSign(rejectModal.documentId, rejectReason);
            message.success(`Đã từ chối ${rejectModal.documentNumber}`);
            setRejectModal(null);
            setRejectReason('');
            fetchDocs();
        } catch {
            message.error('Từ chối thất bại');
        } finally {
            setProcessingId(null);
        }
    };

    const handleAction = (doc: PendingItem) => {
        handleSignFinalize(doc);
    };

    const columns = [
        {
            title: 'Văn bản', width: 260,
            render: (_: unknown, r: PendingItem) => (
                <div>
                    <a className="font-semibold text-indigo-600" onClick={() => handleViewDetail(r)}>{r.documentNumber}</a>
                    <div className="text-xs text-gray-500 mt-0.5">{r.DocumentType?.name}</div>
                </div>
            ),
        },
        { title: 'Tiêu đề', dataIndex: 'title', render: (t: string, r: PendingItem) => <a className="text-gray-800 hover:text-indigo-600" onClick={() => handleViewDetail(r)}>{t}</a> },
        { title: 'Người trình', width: 160, render: (_: unknown, r: PendingItem) => <div className="font-medium text-sm">{r.Creator?.fullName}</div> },
        {
            title: 'Loại xử lý', width: 150,
            render: (_: unknown) => (
                <Tag color="purple">Ký số</Tag>
            ),
        },
        { title: 'Độ khẩn', dataIndex: 'urgency', width: 90, render: (u: string) => <Tag color={URGENCY_MAP[u]?.color ?? 'default'}>{URGENCY_MAP[u]?.label ?? u}</Tag> },
        {
            title: 'Thao tác', width: 180,
            render: (_: unknown, r: PendingItem) => {
                const needCount = r.requiredPdfCount ?? r.totalPdfCount ?? 0;
                const signDisabled = needCount > 0 && !r.allSigned;
                const tooltipTitle = signDisabled
                    ? `Cần ký đủ ${needCount} file PDF (đã ký: ${r.signedCount || 0})`
                    : 'Ký số';

                return (
                    <Space size={4}>
                        <Tooltip title="Xem chi tiết">
                            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => handleViewDetail(r)} />
                        </Tooltip>
                        <Tooltip title={tooltipTitle}>
                            <Button
                                type="primary"
                                size="small"
                                icon={completedId === r.key ? <CheckCircleOutlined /> : <CheckOutlined />}
                                loading={processingId === r.key}
                                disabled={signDisabled || completedId === r.key}
                                onClick={() => handleAction(r)}
                                style={{ 
                                    background: signDisabled ? undefined : '#4f46e5',
                                    borderColor: signDisabled ? undefined : '#4f46e5',
                                }}
                            >
                                {completedId === r.key ? 'Hoàn thành' : 'Ký số'}
                            </Button>
                        </Tooltip>
                    </Space>
                );
            },
        },
    ];

    return (
        <div>
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                    <h1 className="page-title">Chờ ký duyệt</h1>
                    <p className="page-subtitle">
                        {user?.fullName} — {user?.roleName} |{' '}
                        <Badge count={filteredDocs.length} color="#4f46e5" /> văn bản chờ xử lý {searchText && `khớp với "${searchText}"`}
                    </p>
                </div>
                <div>
                    <Upload accept=".jpg,.jpeg,.png,.webp" showUploadList={false} beforeUpload={handleUploadSignature}>
                        <Button icon={<CameraOutlined />} loading={uploadingSignature} type={mySignatureUrl ? 'default' : 'primary'}>
                            {mySignatureUrl ? 'Đổi chữ ký số' : 'Thêm ảnh chữ ký số'}
                        </Button>
                    </Upload>
                </div>
            </div>

            <Spin spinning={loading}>
            <div className="content-card">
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
                        suffixIcon={<ThunderboltOutlined style={{ color: urgencyFilter === 'all' ? '#94a3b8' : '#f59e0b' }} />}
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
                                        color: searchText || urgencyFilter !== 'all' ? '#cbd5e1' : '#10b981',
                                    }}
                                />
                                <div style={{ marginTop: 8, fontWeight: 600 }}>
                                    {searchText || urgencyFilter !== 'all'
                                        ? 'Không tìm thấy văn bản nào phù hợp với bộ lọc'
                                        : 'Không có văn bản nào chờ xử lý'}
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
                                        const needCount = r.requiredPdfCount ?? r.totalPdfCount ?? 0;
                                        const signDisabled = needCount > 0 && !r.allSigned;
                                        const tooltipTitle = signDisabled
                                            ? `Cần ký đủ ${needCount} file PDF (đã ký: ${r.signedCount || 0})`
                                            : 'Ký số';
                                        const urgencyInfo = URGENCY_MAP[r.urgency] ?? { color: 'default', label: r.urgency };

                                        return (
                                            <Card key={r.key} size="small" style={{ marginBottom: 12 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                                    <div style={{ minWidth: 0 }}>
                                                        <a
                                                            className="font-semibold text-indigo-600 hover:text-indigo-800"
                                                            onClick={() => handleViewDetail(r)}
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
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                                                        <Tag color="purple">Ký số</Tag>
                                                        <Tag color={urgencyInfo.color}>{urgencyInfo.label}</Tag>
                                                    </div>
                                                </div>

                                                <div style={{ marginTop: 10, color: 'var(--gray-500)', fontSize: 13 }}>
                                                    Người trình: <span style={{ color: 'var(--gray-800)', fontWeight: 600 }}>{r.Creator?.fullName}</span>
                                                </div>
                                                <div style={{ marginTop: 6, color: 'var(--gray-500)', fontSize: 13 }}>
                                                    {new Date(r.createdAt).toLocaleDateString('vi-VN')}
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                                                    <Button
                                                        type="default"
                                                        block
                                                        icon={<EyeOutlined />}
                                                        onClick={() => handleViewDetail(r)}
                                                    >
                                                        Xem chi tiết
                                                    </Button>
                                                    <Tooltip title={tooltipTitle}>
                                                        <Button
                                                            type="primary"
                                                            block
                                                            icon={completedId === r.key ? <CheckCircleOutlined /> : <CheckOutlined />}
                                                            loading={processingId === r.key}
                                                            disabled={signDisabled || completedId === r.key}
                                                            style={{
                                                                background: signDisabled ? undefined : '#4f46e5',
                                                                borderColor: signDisabled ? undefined : '#4f46e5',
                                                            }}
                                                            onClick={() => handleAction(r)}
                                                        >
                                                            {completedId === r.key ? 'Hoàn thành' : 'Ký số'}
                                                        </Button>
                                                    </Tooltip>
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
                        rowKey="key"
                        pagination={{ pageSize: 10 }}
                        size="middle"
                        locale={{
                            emptyText: (
                                <div className="py-12 text-center text-gray-400">
                                    <CheckCircleOutlined
                                        style={{
                                            fontSize: 32,
                                            color: searchText || urgencyFilter !== 'all' ? '#cbd5e1' : '#10b981',
                                        }}
                                    />
                                    <div className="mt-2 font-medium">
                                        {searchText || urgencyFilter !== 'all'
                                            ? 'Không tìm thấy văn bản nào phù hợp với bộ lọc'
                                            : 'Không có văn bản nào chờ xử lý'}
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
            </div>
            </Spin>

            <Modal
                title="Từ chối văn bản"
                open={!!rejectModal}
                onCancel={() => { setRejectModal(null); setRejectReason(''); }}
                onOk={handleReject}
                okText="Xác nhận từ chối"
                cancelText="Hủy"
                okButtonProps={{ danger: true, loading: !!processingId }}
                width={isCompact ? '100%' : 520}
                style={isCompact ? { top: 20 } : undefined}
            >
                <p>Từ chối văn bản <strong>{rejectModal?.documentNumber}</strong></p>
                <Input.TextArea
                    rows={3}
                    placeholder="Nhập lý do từ chối (tối thiểu 10 ký tự)"
                    value={rejectReason}
                    onChange={e => setRejectReason(e.target.value)}
                />
            </Modal>
        </div>
    );
};

export default SignaturePendingPage;
