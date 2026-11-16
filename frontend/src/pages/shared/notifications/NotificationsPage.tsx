import React, { useState, useEffect, useCallback } from 'react';
import { List, Tag, Button, Badge, Tabs, Empty, Avatar, Spin, message, Modal } from 'antd';
import {
    FileTextOutlined,
    CheckCircleOutlined, CloseCircleOutlined, InfoCircleOutlined, EditOutlined, ClockCircleOutlined
} from '@ant-design/icons';
import notificationService, { Notification } from '@/services/notificationService';
import documentService from '@/services/documentService';
import { useNavigate } from 'react-router-dom';
import { navigateFromDocumentNotification } from '@/utils/notificationNavigation';
import { useAuthStore } from '@/store/authStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { resolveDocumentStepInitialSign } from '@/utils/workflowStepSigning';

/** Statuses considered "completed" — document no longer needs signing/approval */

const TYPE_META: Record<string, { icon: React.ReactNode; color: string; tagColor: string; label: string }> = {
    info: { icon: <InfoCircleOutlined />, color: '#3b82f6', tagColor: 'blue', label: 'Thông báo' },
    approval: { icon: <CheckCircleOutlined />, color: '#10b981', tagColor: 'green', label: 'Xét duyệt' },
    rejection: { icon: <CloseCircleOutlined />, color: '#ef4444', tagColor: 'red', label: 'Từ chối' },
    error: { icon: <CloseCircleOutlined />, color: '#ef4444', tagColor: 'red', label: 'Lỗi' },
    warning: { icon: <CloseCircleOutlined />, color: '#f59e0b', tagColor: 'orange', label: 'Cảnh báo' },
    publish: { icon: <FileTextOutlined />, color: '#8b5cf6', tagColor: 'purple', label: 'Ban hành' },
    signature: { icon: <EditOutlined />, color: '#f59e0b', tagColor: 'orange', label: 'Ký số' },
    success: { icon: <CheckCircleOutlined />, color: '#10b981', tagColor: 'green', label: 'Thành công' },
    overdue: { icon: <ClockCircleOutlined />, color: '#ef4444', tagColor: 'red', label: 'Quá hạn' },
};

const isSigningNotification = (item: Notification) => {
    const text = `${item.title} ${item.message}`.toLowerCase();
    return item.type === 'signature' || text.includes('ký duyệt') || text.includes('ký nháy') || text.includes('ký số');
};

const getNotificationMeta = (item: Notification, resolvedLabel?: string) => {
    if (resolvedLabel === 'Ký nháy') {
        return { ...TYPE_META.signature, label: 'Ký nháy', tagColor: 'gold', color: '#f59e0b' };
    }
    if (resolvedLabel === 'Ký duyệt') {
        return { ...TYPE_META.signature, label: 'Ký duyệt', tagColor: 'green', color: '#10b981' };
    }
    if (resolvedLabel === 'Ký số') {
        return TYPE_META.signature;
    }

    const text = `${item.title} ${item.message}`.toLowerCase();

    if (item.type === 'overdue' || text.includes('quá hạn')) {
        return TYPE_META.overdue;
    }

    if (text.includes('ký duyệt')) {
        return { ...TYPE_META.signature, label: 'Ký duyệt', tagColor: 'green', color: '#10b981' };
    }

    if (text.includes('ký nháy')) {
        return { ...TYPE_META.signature, label: 'Ký nháy', tagColor: 'gold', color: '#f59e0b' };
    }

    if (isSigningNotification(item)) {
        return TYPE_META.signature;
    }

    return TYPE_META[item.type] || TYPE_META.info;
};

const NotificationsPage: React.FC = () => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;
    const navigate = useNavigate();
    const currentUser = useAuthStore(s => s.user);
    const [notifs, setNotifs] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeTab, setActiveTab] = useState('all');
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [unreadCount, setUnreadCount] = useState(0);
    const [resolvedActionLabels, setResolvedActionLabels] = useState<Record<number, string>>({});
    const limit = 20;

    const fetchNotifications = useCallback(async (p: number) => {
        setLoading(true);
        try {
            const res = await notificationService.getNotifications(p, limit);
            setNotifs(res.data);
            setTotal(res.metadata.total);
            setUnreadCount(res.metadata.unreadCount);
        } catch {
            message.error('Không thể tải thông báo');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchNotifications(page); }, [page, fetchNotifications]);

    const unread = notifs.filter(n => !n.isRead);
    const filtered = activeTab === 'unread' ? unread : notifs;

    useEffect(() => {
        const candidates = filtered.filter((item) =>
            item.referenceType === 'document' &&
            item.referenceId &&
            isSigningNotification(item) &&
            !resolvedActionLabels[item.id]
        );
        if (!candidates.length || !currentUser?.id) return;

        let alive = true;
        Promise.all(
            candidates.map(async (item) => {
                try {
                    const res = await documentService.getDocumentById(Number(item.referenceId));
                    const doc = (res as any)?.data ?? res;
                    const approval = Array.isArray(doc?.DocApprovals)
                        ? doc.DocApprovals.find(
                            (a: any) =>
                                String(a.approverUsername ?? a.approverId ?? '') ===
                                  String(currentUser.id) &&
                                a.status === 'waiting',
                        )
                        : null;
                    const step = Array.isArray(doc?.Workflow?.WorkflowSteps)
                        ? doc.Workflow.WorkflowSteps.find((s: any) => s.id === approval?.stepId)
                        : null;
                    if (!step) return null;

                    const overrides =
                        doc?.stepInitialSignOverrides && typeof doc.stepInitialSignOverrides === 'object'
                            ? doc.stepInitialSignOverrides
                            : undefined;
                    const isInitial = step.actionType === 'initial_sign' || resolveDocumentStepInitialSign(step, overrides);
                    const label = isInitial
                        ? 'Ký nháy'
                        : step.actionType === 'approve'
                            ? 'Ký duyệt'
                            : step.actionType === 'sign'
                                ? 'Ký số'
                                : undefined;
                    return label ? [item.id, label] as const : null;
                } catch {
                    return null;
                }
            }),
        ).then((entries) => {
            if (!alive) return;
            const next = Object.fromEntries(entries.filter(Boolean) as Array<readonly [number, string]>);
            if (Object.keys(next).length) {
                setResolvedActionLabels((prev) => ({ ...prev, ...next }));
            }
        });

        return () => {
            alive = false;
        };
    }, [filtered, currentUser?.id, resolvedActionLabels]);

    const markRead = async (id: number) => {
        try {
            await notificationService.markAsRead(id);
            setNotifs(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
            setUnreadCount(prev => Math.max(0, prev - 1));
        } catch {
            message.error('Không thể đánh dấu đã đọc');
        }
    };

    const markAllRead = async () => {
        try {
            await notificationService.markAllRead();
            setNotifs(prev => prev.map(n => ({ ...n, isRead: true })));
            setUnreadCount(0);

            // Trigger a re-fetch in AppLayout or other components listening to updates
            window.dispatchEvent(new Event('notification-updated'));

            message.success('Đã đánh dấu tất cả là đã đọc');
        } catch {
            message.error('Không thể đánh dấu tất cả là đã đọc');
        }
    };

    const deleteReadAll = () => {
        Modal.confirm({
            title: 'Xác nhận xóa',
            content: 'Bạn có chắc chắn muốn xóa tất cả các thông báo đã đọc không?',
            okText: 'Xóa',
            okType: 'danger',
            cancelText: 'Hủy',
            centered: true,
            onOk: async () => {
                try {
                    await notificationService.deleteReadAll();
                    // Refetch or filter local state
                    fetchNotifications(page);
                    message.success('Đã xóa tất cả thông báo đã đọc');
                } catch {
                    message.error('Không thể xóa thông báo');
                }
            }
        });
    };

    const formatTime = (dateStr: string) => {
        const diff = Date.now() - new Date(dateStr).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'Vừa xong';
        if (mins < 60) return `${mins} phút trước`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours} giờ trước`;
        const days = Math.floor(hours / 24);
        if (days === 1) return 'Hôm qua';
        return `${days} ngày trước`;
    };

    const tabItems = [
        { key: 'all', label: <>Tất cả <Tag>{total}</Tag></> },
        { key: 'unread', label: <><Badge dot={unreadCount > 0}>Chưa đọc</Badge> <Tag color="blue">{unreadCount}</Tag></> },
    ];

    const markReadButton = (item: Notification) =>
        !item.isRead && (
            <Button
                size="small"
                type="text"
                onClick={(e) => {
                    e.stopPropagation();
                    markRead(item.id);
                }}
                style={{ color: 'var(--primary)', fontSize: 12 }}
            >
                Đánh dấu đã đọc
            </Button>
        );

    const openTarget = (item: Notification) => {
        void navigateFromDocumentNotification(navigate, currentUser, item);
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Thông báo</h1>
                    <p className="page-subtitle">
                        <Badge count={unreadCount} color="#4f46e5" /> thông báo chưa đọc
                    </p>
                </div>
            </div>

            <div className="content-card">
                <div style={{ padding: isCompact ? '12px' : '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: isCompact ? 'stretch' : 'center', flexDirection: isCompact ? 'column' : 'row', gap: isCompact ? 8 : 0, marginBottom: 16 }}>
                        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} style={{ marginBottom: 0, flex: 1, width: isCompact ? '100%' : undefined }} />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: isCompact ? 4 : 8, alignItems: 'center', marginLeft: isCompact ? -7 : 0 }}>
                            {unreadCount > 0 && (
                                <Button size="small" type="link" onClick={markAllRead} style={{ fontSize: 13 }}>
                                    Đánh dấu tất cả là đã đọc
                                </Button>
                            )}
                            {notifs.some(n => n.isRead) && (
                                <Button size="small" type="link" danger onClick={deleteReadAll} style={{ fontSize: 13 }}>
                                    Xóa các thông báo đã đọc
                                </Button>
                            )}
                        </div>
                    </div>

                    {loading ? (
                        <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
                    ) : filtered.length === 0 ? (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span className="text-gray-400">Không có thông báo nào</span>} style={{ padding: '40px 0' }} />
                    ) : (
                        <List
                            itemLayout="horizontal"
                            dataSource={filtered}
                            pagination={activeTab === 'all' ? { current: page, total, pageSize: limit, onChange: setPage, size: 'small' } : false}
                            renderItem={item => {
                                const meta = getNotificationMeta(item, resolvedActionLabels[item.id]);

                                return (
                                    <List.Item
                                        className={`notification-item ${item.isRead ? 'read' : 'unread'}`}
                                        style={{
                                            padding: '14px 16px',
                                            borderRadius: 12,
                                            marginBottom: 8,
                                            background: item.isRead ? 'rgba(255,255,255,0.02)' : 'var(--primary-bg)',
                                            border: `1px solid ${item.isRead ? 'var(--border-color)' : 'var(--primary-light)'}`,
                                            cursor: 'pointer',
                                            transition: 'all .2s ease',
                                        }}
                                        onClick={() => {
                                            if (!item.isRead) {
                                                markRead(item.id);
                                            }
                                            openTarget(item);
                                        }}
                                    >
                                        <List.Item.Meta
                                            avatar={
                                                <div style={{ position: 'relative' }}>
                                                    <Avatar
                                                        icon={meta.icon}
                                                        style={{ background: meta.color, color: '#fff' }}
                                                    />
                                                    {!item.isRead && (
                                                        <span style={{
                                                            position: 'absolute', top: 0, right: 0,
                                                            width: 10, height: 10, borderRadius: '50%',
                                                            background: 'var(--primary)', border: '2px solid var(--bg-card)',
                                                        }} />
                                                    )}
                                                </div>
                                            }
                                            title={
                                                <div className="flex items-center gap-2" style={{ flexWrap: 'wrap', rowGap: 4 }}>
                                                    <span style={{ fontWeight: item.isRead ? 500 : 700, color: 'var(--gray-900)', fontSize: 14 }}>{item.title}</span>
                                                    <Tag color={meta.tagColor} style={{ fontSize: 11, lineHeight: '16px', padding: '0 8px', borderRadius: 4 }}>{meta.label}</Tag>
                                                </div>
                                            }
                                            description={
                                                <div>
                                                    <div style={{ color: 'var(--gray-600)', fontSize: 13, lineHeight: 1.5 }}>{item.message}</div>
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                                                        <span style={{ color: 'var(--gray-400)', fontSize: 12 }}>{formatTime(item.createdAt)}</span>
                                                        {/* mobile: nút nằm dưới nội dung để tiêu đề có đủ bề ngang */}
                                                        {isCompact && markReadButton(item)}
                                                    </div>
                                                </div>
                                            }
                                        />
                                        {!isCompact && markReadButton(item)}
                                    </List.Item>
                                );
                            }}
                        />
                    )}
                </div>
            </div>
        </div>
    );
};

export default NotificationsPage;
