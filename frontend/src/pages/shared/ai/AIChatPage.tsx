import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Input, Button, Spin, Avatar, Tag } from 'antd';
import {
    SendOutlined,
    UserOutlined,
    EyeOutlined,
    FileTextOutlined,
    HistoryOutlined,
    PlusOutlined,
    RightOutlined,
    DeleteOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import aiService from '@/services/aiService';
import documentService, { DocStatus } from '@/services/documentService';
import documentTypeService, { DocumentType } from '@/services/documentTypeService';
import signatureService from '@/services/signatureService';
import { useAuthStore } from '@/store/authStore';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip as RechartTooltip, CartesianGrid, Cell } from 'recharts';
import botLogo from '@/assets/logo.png';
import { finalizeTemplatePreviewHtml } from '@/utils/documentTemplateHtml';


type ChatMessageKind = 'text' | 'documents' | 'doc-types' | 'summary-chart';
type DocumentsViewMode = 'default' | 'signed-only';

interface SummaryChartPoint {
    label: string;
    value: number;
}

interface SummaryMetaRow {
    label: string;
    value: string;
}

interface SummarySection {
    title: string;
    points: string[];
}

interface ChatMessage {
    id: number;
    role: 'user' | 'assistant';
    text: string;
    time: string;
    kind?: ChatMessageKind;
    documents?: LookupDocument[];
    docTypes?: DocumentType[];
    chartTitle?: string;
    chartData?: SummaryChartPoint[];
    summaryMeta?: SummaryMetaRow[];
    summarySections?: SummarySection[];
    documentsView?: DocumentsViewMode;
}

interface ChatSession {
    id: number;
    title: string;
    createdAt: number;
    updatedAt: number;
    messages: ChatMessage[];
}

interface LookupDocument {
    id: number;
    title: string;
    creatorId?: number;
    documentNumber?: string;
    publishNumber?: string;
    status?: string;
    documentTypeName?: string;
    creatorName?: string;
    creatorDepartmentName?: string;
    receiverDepartmentName?: string;
    updatedAt?: string;
    submittedAt?: string;
    createdAt?: string;
    signedAt?: string;
    publishedAt?: string;
    publishDate?: string;
    overdueAt?: string;
    actionAt?: string;
    actionBy?: string;
    actionLabel?: string;
    actionKind?: string;
    myWorkflowActionType?: string;
    myWorkflowStepName?: string;
    myWorkflowActedAt?: string;
    myWorkflowActionLabel?: string;
    myWorkflowActionKind?: string;
}

const STATUS_LABELS: Record<string, string> = {
    draft: 'Nháp',
    submitted: 'Đã trình',
    reviewing: 'Đang duyệt',
    approved: 'Đã duyệt',
    initial_signing: 'Chờ ký',
    signing: 'Đang ký',
    signed: 'Đã ký',
    publishing: 'Chờ ban hành',
    published: 'Đã ban hành',
    rejected: 'Bị từ chối',
    cancelled: 'Đã hủy',
    withdrawn: 'Thu hồi',
    recalled: 'Thu hồi',
    overdue: 'Quá hạn',
};

const SUGGESTIONS = [
    'Văn bản nào đang chờ tôi thực hiện?',
    'Tra cứu VB được gửi đến cho tôi',
    'Tra cứu các VB gửi đi của tôi',
    'Văn bản nào tôi đã ký?',
    'Tra cứu mẫu văn bản loại quyết định',
];

const TEMPLATE_STOP_WORDS = new Set([
    'mau', 'bieu', 'van', 'ban', 'loai', 'template',
    'cho', 'toi', 'xin', 'xem', 'tra', 'cuu', 'giup',
    'cua', 'duoc', 'nao', 'nay', 'di', 'voi',
]);

const SUMMARY_CHART_COLORS = ['#2563eb', '#0284c7', '#0d9488', '#65a30d', '#d97706', '#dc2626', '#7c3aed', '#db2777'];

const createWelcomeMessage = (displayName?: string): ChatMessage => ({
    id: Date.now(),
    role: 'assistant',
    text: `${displayName ? `Xin chào ${displayName}! ` : 'Xin chào! '}Tôi là trợ lý AI của hệ thống E-Office. Bạn có thể hỏi tôi về quy trình văn bản, tra cứu hồ sơ, hoặc hướng dẫn sử dụng hệ thống.`,
    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
});

const createSession = (id: number, displayName?: string): ChatSession => ({
    id,
    title: 'Cuộc trò chuyện mới',
    createdAt: id,
    updatedAt: Date.now(),
    messages: [createWelcomeMessage(displayName)],
});

const normalizeSessionHistoryPayload = (input: any, displayName?: string): ChatSession[] => {
    if (!Array.isArray(input) || input.length === 0) {
        return [createSession(Date.now(), displayName)];
    }

    const normalized = input
        .map((s: any, idx: number) => {
            const idRaw = Number(s?.id);
            const id = Number.isFinite(idRaw) ? idRaw : Date.now() + idx;

            const createdAtRaw = Number(s?.createdAt);
            const updatedAtRaw = Number(s?.updatedAt);
            const createdAt = Number.isFinite(createdAtRaw) ? createdAtRaw : id;
            const updatedAt = Number.isFinite(updatedAtRaw) ? updatedAtRaw : createdAt;

            const messages = Array.isArray(s?.messages)
                ? s.messages
                : [createWelcomeMessage(displayName)];

            const title = String(s?.title ?? '').trim();

            return {
                id,
                title: title || 'Cuộc trò chuyện mới',
                createdAt,
                updatedAt,
                messages,
            } as ChatSession;
        })
        .filter((s: ChatSession) => Array.isArray(s.messages) && s.messages.length > 0)
        .sort((a: ChatSession, b: ChatSession) => b.createdAt - a.createdAt);

    return normalized.length > 0
        ? normalized
        : [createSession(Date.now(), displayName)];
};

const AIChatPage: React.FC = () => {
    const navigate = useNavigate();
    const currentUser = useAuthStore((s) => s.user);
    const userDisplayName = String(currentUser?.fullName ?? (currentUser as any)?.username ?? '').trim();
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;

    const [sessions, setSessions] = useState<ChatSession[]>(() => [createSession(Date.now(), userDisplayName)]);

    const [activeSessionId, setActiveSessionId] = useState<number>(() => sessions[0]?.id ?? Date.now());
    const [messages, setMessages] = useState<ChatMessage[]>(() => sessions[0]?.messages ?? [createWelcomeMessage(userDisplayName)]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
    const [summarizingButtonKey, setSummarizingButtonKey] = useState<string | null>(null);
    // Mobile: lịch sử chiếm gần nửa màn → mặc định thu gọn
    const [historyOpen, setHistoryOpen] = useState(() => !window.matchMedia('(max-width: 768px)').matches);
    const [historyReady, setHistoryReady] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);
    const isHydratingHistoryRef = useRef(false);
    const syncTimerRef = useRef<number | null>(null);

    const activeSession = useMemo(
        () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
        [sessions, activeSessionId],
    );

    useEffect(() => {
        if (!activeSession) return;
        setMessages(activeSession.messages);
    }, [activeSession?.id]);

    useEffect(() => {
        if (!activeSessionId) return;
        setSessions((prev) =>
            prev.map((s) => {
                if (s.id !== activeSessionId) return s;
                const firstUser = messages.find((m) => m.role === 'user')?.text?.trim();
                const title = firstUser ? firstUser.slice(0, 42) : s.title;
                return {
                    ...s,
                    title: title || 'Cuộc trò chuyện mới',
                    updatedAt: Date.now(),
                    messages,
                };
            }),
        );
    }, [messages, activeSessionId]);

    useEffect(() => {
        let cancelled = false;

        const loadHistory = async () => {
            setHistoryLoading(true);
            try {
                const response = await aiService.getHistory();
                if (cancelled) return;

                const loaded = normalizeSessionHistoryPayload(
                    Array.isArray(response?.sessions) ? response.sessions : [],
                    userDisplayName,
                );

                isHydratingHistoryRef.current = true;
                setSessions(loaded);
                setActiveSessionId(loaded[0]?.id ?? Date.now());
                setMessages(loaded[0]?.messages ?? [createWelcomeMessage(userDisplayName)]);
                window.setTimeout(() => {
                    isHydratingHistoryRef.current = false;
                }, 0);
            } catch {
                if (cancelled) return;
                const fallback = [createSession(Date.now(), userDisplayName)];
                isHydratingHistoryRef.current = true;
                setSessions(fallback);
                setActiveSessionId(fallback[0].id);
                setMessages(fallback[0].messages);
                window.setTimeout(() => {
                    isHydratingHistoryRef.current = false;
                }, 0);
            } finally {
                if (!cancelled) {
                    setHistoryLoading(false);
                    setHistoryReady(true);
                }
            }
        };

        loadHistory();

        return () => {
            cancelled = true;
        };
    }, [currentUser?.id, userDisplayName]);

    useEffect(() => {
        if (!historyReady || historyLoading || isHydratingHistoryRef.current) return;
        if (!currentUser?.id) return;

        if (syncTimerRef.current) {
            window.clearTimeout(syncTimerRef.current);
        }

        syncTimerRef.current = window.setTimeout(() => {
            void aiService.saveHistory(sessions as any).catch(() => {
                // ignore background sync failures
            });
        }, 450);

        return () => {
            if (syncTimerRef.current) {
                window.clearTimeout(syncTimerRef.current);
                syncTimerRef.current = null;
            }
        };
    }, [sessions, historyReady, historyLoading, currentUser?.id]);

    useEffect(() => {
        documentTypeService
            .getDocTypes({ limit: 200 })
            .then((res: any) => {
                const list = Array.isArray(res)
                    ? res
                    : Array.isArray(res?.data)
                        ? res.data
                        : Array.isArray(res?.data?.data)
                            ? res.data.data
                            : [];
                setDocTypes(list.filter((d: DocumentType) => d.status === 'active'));
            })
            .catch(() => setDocTypes([]));
    }, []);

    useEffect(() => {
        // Chỉ cuộn khung tin nhắn; scrollIntoView cuộn cả trang làm header bị đẩy khuất trên mobile
        const box = bottomRef.current?.closest('.ai-chat-messages');
        box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }, [messages, loading]);

    const waitAssistantDelay = async () => {
        const delay = 1000 + Math.floor(Math.random() * 1000);
        await new Promise((resolve) => window.setTimeout(resolve, delay));
    };

    const createNewSession = () => {
        const id = Date.now();
        const newSession = createSession(id, userDisplayName);
        setSessions((prev) => [newSession, ...prev]);
        setActiveSessionId(id);
        setMessages(newSession.messages);
        setInput('');
    };

    const openSession = (id: number) => {
        if (id === activeSessionId) return;
        const selected = sessions.find((s) => s.id === id);
        if (!selected) return;
        setActiveSessionId(id);
        setMessages(selected.messages);
    };

    const deleteSession = (id: number) => {
        setSessions((prev) => {
            const next = prev.filter((s) => s.id !== id);

            if (next.length === 0) {
                const fallback = createSession(Date.now(), userDisplayName);
                setActiveSessionId(fallback.id);
                setMessages(fallback.messages);
                return [fallback];
            }

            if (id === activeSessionId) {
                setActiveSessionId(next[0].id);
                setMessages(next[0].messages);
            }

            return next;
        });
    };

    const normalizeDocs = (rows: any[]): LookupDocument[] => {
        const mapped = rows.map((row: any) => {
            const d = row?.Document ?? row;
            return {
                id: Number(d?.id),
                title: String(d?.title ?? ''),
                creatorId: Number(d?.createdBy ?? d?.Creator?.id),
                documentNumber: d?.documentNumber,
                status: d?.status,
                documentTypeName: d?.DocumentType?.name,
                creatorName: d?.Creator?.fullName,
                creatorDepartmentName: d?.Creator?.Department?.name,
                receiverDepartmentName: d?.ReceiverDepartment?.name,
                updatedAt: d?.updatedAt,
                submittedAt: d?.submittedAt,
                createdAt: d?.createdAt,
                signedAt: d?.signedAt,
                publishedAt: d?.publishedAt ?? d?.DocPublish?.publishedAt,
                publishDate: d?.publishDate ?? d?.DocPublish?.publishDate,
                publishNumber: d?.publishNumber ?? d?.DocPublish?.publishNumber,
                overdueAt: d?.overdueAt ?? d?.DocHistories?.[0]?.createdAt,
                actionAt: d?.actionAt,
                actionBy: d?.actionBy ?? d?.publishedByName ?? d?.latestSignerName ?? d?.DocPublish?.Publisher?.fullName,
                actionLabel: d?.actionLabel,
                actionKind: d?.actionKind,
                myWorkflowActionType: d?.myWorkflowActionType,
                myWorkflowStepName: d?.myWorkflowStepName,
                myWorkflowActedAt: d?.myWorkflowActedAt,
                myWorkflowActionLabel: d?.myWorkflowActionLabel,
                myWorkflowActionKind: d?.myWorkflowActionKind,
            };
        }).filter((d) => d.id && d.title);

        const byId = new Map<number, LookupDocument>();
        mapped.forEach((d) => byId.set(d.id, d));
        return Array.from(byId.values());
    };

    const parseDateValue = (value?: string): Date | null => {
        if (!value) return null;
        const dt = new Date(value);
        return Number.isNaN(dt.getTime()) ? null : dt;
    };

    const normalizeVietnamese = (value: string): string =>
        value
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();

    /** Khoảng thời gian trong câu hỏi “đã ký hôm nay / tuần này / …” (chuẩn hóa giống backend). */
    const parseSignedDocsDateRange = (raw: string): { from: Date; to: Date; label: string } | null => {
        const q = normalizeVietnamese(String(raw ?? ''))
            .replace(/[đĐ]/g, 'd')
            .replace(/\s+/g, ' ')
            .trim();
        if (!q) return null;

        const now = new Date();
        const atStartOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
        const atEndOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
        const startOfWeekMonday = (d: Date) => {
            const base = atStartOfDay(d);
            const day = base.getDay();
            const diff = day === 0 ? -6 : 1 - day;
            base.setDate(base.getDate() + diff);
            return base;
        };
        const endOfWeekMonday = (d: Date) => {
            const start = startOfWeekMonday(d);
            const end = new Date(start);
            end.setDate(start.getDate() + 6);
            end.setHours(23, 59, 59, 999);
            return end;
        };
        const startOfQuarter = (year: number, quarterIndex: number) => new Date(year, quarterIndex * 3, 1, 0, 0, 0, 0);
        const endOfQuarter = (year: number, quarterIndex: number) =>
            new Date(year, quarterIndex * 3 + 3, 0, 23, 59, 59, 999);

        if (/\bhom\s*nay\b/.test(q)) return { from: atStartOfDay(now), to: atEndOfDay(now), label: 'hôm nay' };
        if (/\bhom\s*qua\b/.test(q)) {
            const y = new Date(now);
            y.setDate(y.getDate() - 1);
            return { from: atStartOfDay(y), to: atEndOfDay(y), label: 'hôm qua' };
        }
        if (/\btuan\s*nay\b/.test(q)) return { from: startOfWeekMonday(now), to: endOfWeekMonday(now), label: 'tuần này' };
        if (/\btuan\s*truoc\b/.test(q)) {
            const prev = new Date(now);
            prev.setDate(prev.getDate() - 7);
            return { from: startOfWeekMonday(prev), to: endOfWeekMonday(prev), label: 'tuần trước' };
        }
        if (/\bthang\s*nay\b/.test(q)) {
            return {
                from: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
                to: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
                label: 'tháng này',
            };
        }
        if (/\bthang\s*truoc\b/.test(q)) {
            const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            return {
                from: new Date(prevMonth.getFullYear(), prevMonth.getMonth(), 1, 0, 0, 0, 0),
                to: new Date(prevMonth.getFullYear(), prevMonth.getMonth() + 1, 0, 23, 59, 59, 999),
                label: 'tháng trước',
            };
        }
        if (/\bnam\s*nay\b/.test(q)) {
            return {
                from: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0),
                to: new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999),
                label: 'năm nay',
            };
        }
        if (/\bnam\s*truoc\b/.test(q)) {
            const y = now.getFullYear() - 1;
            return {
                from: new Date(y, 0, 1, 0, 0, 0, 0),
                to: new Date(y, 11, 31, 23, 59, 59, 999),
                label: 'năm trước',
            };
        }
        if (/\bquy\s*dau\s*nam(?:\s*nay)?\b/.test(q)) {
            return {
                from: startOfQuarter(now.getFullYear(), 0),
                to: endOfQuarter(now.getFullYear(), 0),
                label: 'quý đầu năm nay',
            };
        }
        if (/\bquy\s*cuoi\s*nam(?:\s*nay)?\b/.test(q)) {
            return {
                from: startOfQuarter(now.getFullYear(), 3),
                to: endOfQuarter(now.getFullYear(), 3),
                label: 'quý cuối năm nay',
            };
        }
        if (/\bquy\s*nay\b/.test(q)) {
            const quarterIdx = Math.floor(now.getMonth() / 3);
            return {
                from: startOfQuarter(now.getFullYear(), quarterIdx),
                to: endOfQuarter(now.getFullYear(), quarterIdx),
                label: 'quý này',
            };
        }
        if (/\bquy\s*truoc\b/.test(q)) {
            const quarterIdx = Math.floor(now.getMonth() / 3);
            const year = quarterIdx === 0 ? now.getFullYear() - 1 : now.getFullYear();
            const prevQuarterIdx = quarterIdx === 0 ? 3 : quarterIdx - 1;
            return {
                from: startOfQuarter(year, prevQuarterIdx),
                to: endOfQuarter(year, prevQuarterIdx),
                label: 'quý trước',
            };
        }
        const quarterToken = q.match(/\bquy\s*(1|2|3|4)(?:\s*nam\s*(\d{4}))?\b/);
        if (quarterToken) {
            const quarter = Number(quarterToken[1]);
            const year = quarterToken[2] ? Number(quarterToken[2]) : now.getFullYear();
            const quarterIndex = quarter - 1;
            return {
                from: startOfQuarter(year, quarterIndex),
                to: endOfQuarter(year, quarterIndex),
                label: quarterToken[2] ? `quý ${quarter} năm ${year}` : `quý ${quarter}`,
            };
        }
        const yearOnly = q.match(/\bnam\s*(\d{4})\b/);
        if (yearOnly) {
            const y = Number(yearOnly[1]);
            if (y >= 1990 && y <= 2100) {
                return {
                    from: new Date(y, 0, 1, 0, 0, 0, 0),
                    to: new Date(y, 11, 31, 23, 59, 59, 999),
                    label: `năm ${y}`,
                };
            }
        }
        const numericDate = q.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
        if (numericDate) {
            const d = Number(numericDate[1]);
            const mon = Number(numericDate[2]);
            let y = Number(numericDate[3]);
            if (y < 100) y += 2000;
            if (d >= 1 && d <= 31 && mon >= 1 && mon <= 12 && y >= 1990 && y <= 2100) {
                const pivot = new Date(y, mon - 1, d, 0, 0, 0, 0);
                return { from: atStartOfDay(pivot), to: atEndOfDay(pivot), label: `${d}/${mon}/${y}` };
            }
        }
        const textualDate = q.match(/ngay\s*(\d{1,2})\s*thang\s*(\d{1,2})(?:\s*nam\s*(\d{2,4}))?/);
        if (textualDate) {
            const d = Number(textualDate[1]);
            const m = Number(textualDate[2]);
            let y = textualDate[3] ? Number(textualDate[3]) : now.getFullYear();
            if (y < 100) y += 2000;
            if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
                const pivot = new Date(y, m - 1, d, 0, 0, 0, 0);
                return { from: atStartOfDay(pivot), to: atEndOfDay(pivot), label: pivot.toLocaleDateString('vi-VN') };
            }
        }
        return null;
    };

    const getDocActionTimeMs = (doc: LookupDocument): number =>
        new Date(doc.actionAt || doc.signedAt || doc.myWorkflowActedAt || doc.updatedAt || doc.submittedAt || doc.createdAt || 0).getTime();

    const formatDocDateTime = (doc: LookupDocument): string => {
        const explicitActionAt = parseDateValue(doc.actionAt);
        if (explicitActionAt) {
            return explicitActionAt.toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            });
        }

        const status = String(doc.status ?? '').toLowerCase();
        const candidates =
            status === 'signed'
                ? [doc.signedAt, doc.myWorkflowActedAt, doc.updatedAt, doc.submittedAt, doc.createdAt]
                : status === 'published'
                    ? [doc.publishedAt, doc.publishDate, doc.updatedAt, doc.submittedAt, doc.createdAt]
                    : status === 'overdue'
                        ? [doc.overdueAt, doc.updatedAt, doc.submittedAt, doc.createdAt]
                        : [doc.updatedAt, doc.submittedAt, doc.createdAt];

        const dt = candidates
            .map((value) => parseDateValue(value))
            .find((value): value is Date => Boolean(value));

        if (!dt) return '—';
        return dt.toLocaleString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const getDocTimeLabel = (doc: LookupDocument): string => {
        if (doc.actionLabel && doc.actionLabel.trim()) return doc.actionLabel;
        if (doc.actionKind === 'digital_sign') return 'Thời điểm ký';
        if (doc.actionKind === 'workflow_sign') return doc.myWorkflowActionLabel || 'Thời điểm ký';
        if (doc.actionKind === 'overdue_step') return 'Thời điểm quá hạn';
        const status = String(doc.status ?? '').toLowerCase();
        if (status === 'signed') return 'Thời điểm ký';
        if (status === 'published') return 'Thời điểm ban hành';
        if (status === 'overdue') return 'Thời điểm quá hạn';
        return 'Ngày giờ';
    };

    const openDocumentFromChat = (doc: LookupDocument) => {
        const currentUserId = Number(currentUser?.id);
        const creatorId = Number(doc.creatorId);
        const isOwner = Number.isFinite(currentUserId)
            && Number.isFinite(creatorId)
            && currentUserId === creatorId;

        if (isOwner) {
            navigate(`/documents/${doc.id}`);
            return;
        }

        const archiveTab =
            doc.actionKind === 'digital_sign'
                || doc.actionKind === 'workflow_sign'
                || doc.actionKind === 'publish'
                ? 'outgoing'
                : 'incoming';

        navigate(`/archive/${archiveTab}/${doc.id}`);
    };

    const fetchMySignedDocuments = async (
        range?: { from: Date; to: Date } | null,
    ): Promise<{ docs: LookupDocument[]; total: number }> => {
        const combined: LookupDocument[] = [];

        try {
            const signedRes: any = await signatureService.getSignedDocs();
            const rows = Array.isArray(signedRes)
                ? signedRes
                : Array.isArray(signedRes?.data)
                    ? signedRes.data
                    : Array.isArray(signedRes?.data?.data)
                        ? signedRes.data.data
                        : [];

            const digitalDocs = normalizeDocs(rows)
                .map((doc) => ({
                    ...doc,
                    actionKind: 'digital_sign' as const,
                    actionAt: doc.signedAt || doc.actionAt,
                    actionLabel: 'Thời điểm ký',
                }));

            combined.push(...digitalDocs);
        } catch {
            // keep graceful fallback to workflow-based signed actions
        }

        try {
            const workflowRes: any = await documentService.getDocuments({
                filterType: 'outgoing',
                page: 1,
                limit: 200,
            });
            const rows = Array.isArray(workflowRes)
                ? workflowRes
                : Array.isArray(workflowRes?.data)
                    ? workflowRes.data
                    : Array.isArray(workflowRes?.data?.data)
                        ? workflowRes.data.data
                        : [];

            const workflowDocs = normalizeDocs(rows)
                .filter((doc) => Boolean(doc.myWorkflowActedAt || doc.myWorkflowStepName || doc.myWorkflowActionType))
                .map((doc) => ({
                    ...doc,
                    actionKind: 'digital_sign' as const,
                    actionAt: doc.myWorkflowActedAt || doc.actionAt || doc.updatedAt,
                    actionLabel: 'Thời điểm ký',
                }));

            combined.push(...workflowDocs);
        } catch {
            // ignore and return what we already have
        }

        const byId = new Map<string | number, LookupDocument>();
        for (const doc of combined) {
            const id = doc.id as string | number;
            const next = {
                ...doc,
                actionKind: 'digital_sign' as const,
                actionLabel: 'Thời điểm ký',
            };
            const prev = byId.get(id);
            if (!prev || getDocActionTimeMs(next) > getDocActionTimeMs(prev)) {
                byId.set(id, next);
            }
        }

        let merged = [...byId.values()].sort((a, b) => getDocActionTimeMs(b) - getDocActionTimeMs(a));

        if (range) {
            const fromMs = range.from.getTime();
            const toMs = range.to.getTime();
            merged = merged.filter((doc) => {
                const t = getDocActionTimeMs(doc);
                return t >= fromMs && t <= toMs;
            });
        }

        return {
            docs: merged.slice(0, 20),
            total: merged.length,
        };
    };

    const handleSignedLookup = async (userQuestion: string) => {
        if (isEmployeeRole) {
            await waitAssistantDelay();
            const aiMsg: ChatMessage = {
                id: Date.now() + 4,
                role: 'assistant',
                text: 'Bạn đang ở vai trò Nhân viên, chỉ có thể tạo văn bản. Chức năng tra cứu văn bản đã ký theo người ký không áp dụng cho vai trò này.',
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            };
            setMessages(prev => [...prev, aiMsg]);
            return;
        }

        const dateRange = parseSignedDocsDateRange(userQuestion);
        const { docs, total } = await fetchMySignedDocuments(dateRange ?? undefined);
        await waitAssistantDelay();

        if (total === 0) {
            const emptyHint = dateRange
                ? `Không tìm thấy văn bản bạn đã ký trong khoảng ${dateRange.label}.`
                : 'Không tìm thấy văn bản đã ký của bạn.';
            createAssistantDocsMessage(emptyHint, []);
            return;
        }

        const signedDocs = docs.map((doc) => ({
            ...doc,
            actionKind: 'digital_sign' as const,
            actionLabel: 'Thời điểm ký',
            actionBy: userDisplayName || doc.actionBy || doc.creatorName || '—',
        }));

        const intro = dateRange
            ? `Có ${total} văn bản bạn đã ký trong khoảng ${dateRange.label}:`
            : `Có ${total} văn bản bạn đã ký:`;

        createAssistantDocsMessage(intro, signedDocs, 'signed-only');
    };

    const parseStructuredSummary = (raw: string): { metaRows: SummaryMetaRow[]; sections: SummarySection[] } => {
        const text = String(raw ?? '').replace(/\r/g, '').trim();
        if (!text) return { metaRows: [], sections: [] };

        const normalizeVietnameseText = (value: string): string =>
            String(value ?? '')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[đĐ]/g, 'd')
                .toLowerCase()
                .replace(/\s+/g, ' ')
                .trim();

        const hiddenMetaLabels = new Set([
            'ngay gio cap nhat',
            'noi luu tru/phan phoi',
            'noi luu tru phan phoi',
        ]);

        const metaRows: SummaryMetaRow[] = [];
        const metaMatch = text.match(/Thông tin văn bản:\s*([\s\S]*?)(?:\n{2,}\s*Nội dung chính:|\n\s*Nội dung chính:|$)/i);

        if (metaMatch) {
            const lines = metaMatch[1]
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean);

            lines.forEach((line) => {
                const cleaned = line.replace(/^[-*•]\s*/, '').trim();
                if (!cleaned) return;

                const idx = cleaned.indexOf(':');
                if (idx > 0) {
                    const label = cleaned.slice(0, idx).trim();
                    const value = cleaned.slice(idx + 1).trim() || 'không thấy nêu';
                    if (hiddenMetaLabels.has(normalizeVietnameseText(label))) return;
                    metaRows.push({ label, value });
                } else {
                    metaRows.push({
                        label: `Thông tin ${metaRows.length + 1}`,
                        value: cleaned,
                    });
                }
            });
        }

        const bodyMatch = text.match(/Nội dung chính:\s*([\s\S]*)$/i);
        const bodyText = bodyMatch
            ? bodyMatch[1].trim()
            : (metaMatch ? text.replace(metaMatch[0], '').trim() : text);

        const lines = bodyText
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

        const sections: SummarySection[] = [];
        let current: SummarySection | null = null;

        const pushCurrent = () => {
            if (!current) return;
            const title = current.title.trim();
            const points = current.points.map((p) => p.trim()).filter(Boolean);
            if (title || points.length > 0) {
                sections.push({ title: title || 'Nội dung chính', points });
            }
            current = null;
        };

        lines.forEach((line) => {
            const numbered = line.match(/^(\d+)\.\s+(.+)$/);
            if (numbered) {
                pushCurrent();
                current = { title: numbered[2].trim(), points: [] };
                return;
            }

            const bullet = line.match(/^[-*•]\s+(.+)$/);
            if (bullet) {
                if (!current) current = { title: 'Nội dung chính', points: [] };
                current.points.push(bullet[1].trim());
                return;
            }

            if (!current) {
                current = { title: 'Nội dung chính', points: [line] };
                return;
            }

            if (current.title === 'Nội dung chính' && current.points.length === 0) {
                current.points.push(line);
            } else {
                current.points.push(line);
            }
        });

        pushCurrent();

        if (sections.length === 0 && bodyText) {
            sections.push({ title: 'Nội dung chính', points: [bodyText] });
        }

        return { metaRows, sections };
    };

    const splitHtmlByPageBreaks = (html: string): string[] => {
        const input = html ?? '';
        const parts = input
            .split(/<br[^>]*class=["']?pdf-page-break["']?[^>]*\/?>/gi)
            .map((p) => p.trim())
            .filter(Boolean);
        return parts.length > 0 ? parts : [input];
    };

    const escapeRegex = (value: string): string =>
        value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const getStatusLabel = (status?: string) => {
        if (!status) return '';
        return STATUS_LABELS[status] || status;
    };

    const toFriendlyErrorText = (error: any): string => {
        const status = Number(error?.response?.status || 0);
        const serverMsg = error?.response?.data?.message;
        const detail = Array.isArray(serverMsg) ? serverMsg.join('; ') : serverMsg;

        if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
        if (status === 403) return 'Bạn chưa có quyền thực hiện tra cứu này.';
        if (status >= 500) return 'Hệ thống AI đang bận hoặc gặp lỗi nội bộ. Vui lòng thử lại sau ít phút.';
        if (typeof detail === 'string' && detail.trim()) return detail;

        return 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.';
    };

    const createAssistantDocsMessage = (
        text: string,
        docs: LookupDocument[],
        documentsView: DocumentsViewMode = 'default',
    ) => {
        const aiMsg: ChatMessage = {
            id: Date.now() + 1,
            role: 'assistant',
            kind: 'documents',
            text,
            documents: docs,
            documentsView,
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages(prev => [...prev, aiMsg]);
    };

    const isEmployeeRole = (() => {
        const roleRaw = String(currentUser?.role ?? '').toUpperCase();
        const roleNameRaw = String(currentUser?.roleName ?? '').toUpperCase();
        return (
            roleRaw === 'EMPLOYEE' ||
            roleRaw === 'ROLE_EMPLOYEE' ||
            roleNameRaw.includes('NHAN VIEN') ||
            roleNameRaw.includes('NHÂN VIÊN')
        );
    })();

    const lookupDocuments = async (params: { filterType?: string; status?: DocStatus; keyword?: string }) => {
        const res: any = await documentService.getDocuments({ ...params, limit: 10, page: 1 });
        const rows = Array.isArray(res)
            ? res
            : Array.isArray(res?.data)
                ? res.data
                : Array.isArray(res?.data?.data)
                    ? res.data.data
                    : [];
        return normalizeDocs(rows).slice(0, 8);
    };

    const summarizeDocument = async (doc: LookupDocument, buttonKey: string) => {
        setSummarizingButtonKey(buttonKey);
        try {
            const res = await aiService.summarize(doc.id);
            await waitAssistantDelay();

            const isChart = res.format === 'chart' && Array.isArray(res.chartData) && res.chartData.length > 1;
            const parsedSummary = parseStructuredSummary(res.summary || '');
            const aiMsg: ChatMessage = {
                id: Date.now() + 7,
                role: 'assistant',
                kind: 'summary-chart',
                text: `Tóm tắt văn bản ${doc.documentNumber ? `${doc.documentNumber} - ` : ''}${doc.title}`,
                summaryMeta: parsedSummary.metaRows,
                summarySections: parsedSummary.sections,
                chartTitle: isChart ? (res.chartTitle || 'Biểu đồ số liệu chính') : undefined,
                chartData: isChart ? res.chartData : undefined,
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            };

            if (!parsedSummary.metaRows.length && !parsedSummary.sections.length) {
                aiMsg.kind = 'text';
                aiMsg.text = `Tóm tắt văn bản ${doc.documentNumber ? `${doc.documentNumber} - ` : ''}${doc.title}:\n\n${res.summary || 'Không có nội dung tóm tắt.'}`;
            }

            setMessages(prev => [...prev, aiMsg]);
        } catch {
            await waitAssistantDelay();
            const aiMsg: ChatMessage = {
                id: Date.now() + 8,
                role: 'assistant',
                text: `Không thể tóm tắt văn bản ${doc.documentNumber ? `${doc.documentNumber} - ` : ''}${doc.title} ở thời điểm hiện tại.`,
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            };
            setMessages(prev => [...prev, aiMsg]);
        } finally {
            setSummarizingButtonKey((prev) => (prev === buttonKey ? null : prev));
        }
    };

    const formatSessionStart = (timestamp: number) => {
        const dt = new Date(timestamp);
        if (Number.isNaN(dt.getTime())) return '--:--';

        return dt.toLocaleString('vi-VN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const searchTemplatesByQuestion = async (question: string) => {
        const q = normalizeVietnamese(question);
        const tokens = q
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length > 2)
            .filter((t) => !TEMPLATE_STOP_WORDS.has(t));

        const exactMatches = docTypes.filter((d) => {
            const name = normalizeVietnamese(d.name).trim();
            const code = normalizeVietnamese(d.code).trim();
            const codeWord = code ? new RegExp(`\\b${escapeRegex(code)}\\b`) : null;
            return (name && q.includes(name)) || Boolean(codeWord && codeWord.test(q));
        });

        const hasSpecificKeyword = tokens.length > 0 || exactMatches.length > 0;

        const scored = docTypes
            .map((d) => {
                const name = normalizeVietnamese(d.name);
                const code = normalizeVietnamese(d.code);
                let lexicalScore = 0;

                if (q.includes(name)) lexicalScore += 80;
                if (q.includes(code)) lexicalScore += 70;
                tokens.forEach((t) => {
                    if (name.includes(t)) lexicalScore += 18;
                    if (code.includes(t)) lexicalScore += 14;
                });

                const hasTemplate = Boolean(d.template && d.template.trim());
                const score = lexicalScore > 0
                    ? lexicalScore + (hasTemplate ? 5 : 0)
                    : 0;

                return { d, score };
            })
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 8)
            .map((x) => x.d);

        let matched: DocumentType[] = [];
        if (exactMatches.length > 0) {
            matched = exactMatches
                .filter((d) => d.template && d.template.trim())
                .sort((a, b) => normalizeVietnamese(b.name).length - normalizeVietnamese(a.name).length)
                .slice(0, 3);
        } else if (scored.length > 0) {
            matched = scored;
        } else if (!hasSpecificKeyword) {
            matched = docTypes.filter((d) => d.template && d.template.trim()).slice(0, 5);
        }

        const msg: ChatMessage = {
            id: Date.now() + 1,
            role: 'assistant',
            kind: 'doc-types',
            text: matched.length
                ? 'Mẫu văn bản theo loại bạn tra cứu (kèm biểu mẫu):'
                : 'Không tìm thấy mẫu theo loại bạn hỏi. Bạn có thể thử từ khóa khác.',
            docTypes: matched,
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages(prev => [...prev, msg]);
    };

    const sendMessage = async (text?: string) => {
        const msg = (text ?? input).trim();
        if (!msg) return;

        const userMsg: ChatMessage = {
            id: Date.now(),
            role: 'user',
            text: msg,
            time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setLoading(true);

        try {
            const lower = msg.toLowerCase();
            const qNormSigned = normalizeVietnamese(lower)
                .replace(/[đĐ]/g, 'd')
                .replace(/\s+/g, ' ')
                .trim();
            const asksWhoSigned =
                /\b(nhung\s+ai|ai|nguoi\s+nao)\b/.test(qNormSigned)
                && /\b(da\s+ky|ky)\b/.test(qNormSigned);
            const asksMySignedDocuments = (
                /(đã ký|ký rồi|signed)/i.test(lower)
                || /\b(da\s*ky|ky\s*roi)\b/.test(qNormSigned)
                || /\b(toi|minh|em)\s+da\s+ky\b/.test(qNormSigned)
                || /\b(van\s*ban|vb)\b.*\bda\s+ky\b/.test(qNormSigned)
                || /\bda\s+ky\b.*\b(van\s*ban|vb)\b/.test(qNormSigned)
            ) && !asksWhoSigned;

            if (/^(xin\s*ch[àa]o|chao|hello|hi|hey|alo|ch[àa]o\s*ad|min)(\s|[.!?,]|$)/i.test(lower)) {
                await waitAssistantDelay();
                const aiMsg: ChatMessage = {
                    id: Date.now() + 11,
                    role: 'assistant',
                    text: `${userDisplayName ? `Xin chào ${userDisplayName}! ` : 'Xin chào! '}Tôi là trợ lý AI của hệ thống E-Office. Bạn có thể hỏi tôi về quy trình văn bản, tra cứu hồ sơ, hoặc hướng dẫn sử dụng hệ thống.`,
                    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                };
                setMessages(prev => [...prev, aiMsg]);
                return;
            }

            if (/(đang\s+chờ(\s|$)|chờ\s+tôi|chờ\s+mình|chờ\s+duyệt|chờ\s+xử\s*lý|chờ\s+thực\s*hiện|pending)/i.test(lower)) {
                if (isEmployeeRole) {
                    await waitAssistantDelay();
                    const aiMsg: ChatMessage = {
                        id: Date.now() + 3,
                        role: 'assistant',
                        text: 'Bạn đang ở vai trò Nhân viên, chỉ có thể tạo văn bản. Chức năng xử lý văn bản chờ (duyệt/ký/ban hành) không áp dụng cho vai trò này.',
                        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                    };
                    setMessages(prev => [...prev, aiMsg]);
                    return;
                }
                const response = await aiService.chat(msg);
                const docs = normalizeDocs(Array.isArray((response as any)?.documents) ? (response as any).documents : []);
                await waitAssistantDelay();
                if (docs.length > 0) {
                    createAssistantDocsMessage(response.answer || 'Danh sách văn bản đang chờ bạn xử lý (ký duyệt/ban hành):', docs);
                } else {
                    const aiMsg: ChatMessage = {
                        id: Date.now() + 3,
                        role: 'assistant',
                        text: response.answer || 'Hiện tại không có văn bản nào đang chờ bạn xử lý.',
                        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                    };
                    setMessages(prev => [...prev, aiMsg]);
                }
                return;
            }

            if (/(văn bản đến|vb đến|công văn đến|được gửi đến cho tôi|vb được gửi đến|gửi đến cho tôi)/i.test(lower)) {
                const response = await aiService.chat(msg);
                await waitAssistantDelay();
                const docs = normalizeDocs(Array.isArray((response as any)?.documents) ? (response as any).documents : []);
                const aiMsg: ChatMessage = {
                    id: Date.now() + 31,
                    role: 'assistant',
                    kind: docs.length > 0 ? 'documents' : undefined,
                    text: response.answer,
                    documents: docs.length > 0 ? docs : undefined,
                    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                };
                setMessages(prev => [...prev, aiMsg]);
                return;
            }

            if (/(văn bản đi|vb đi|công văn đi|vb gửi đi|văn bản gửi đi|gửi đi của tôi)/i.test(lower)) {
                const response = await aiService.chat(msg);
                await waitAssistantDelay();
                const docs = normalizeDocs(Array.isArray((response as any)?.documents) ? (response as any).documents : []);
                const aiMsg: ChatMessage = {
                    id: Date.now() + 32,
                    role: 'assistant',
                    kind: docs.length > 0 ? 'documents' : undefined,
                    text: response.answer,
                    documents: docs.length > 0 ? docs : undefined,
                    time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
                };
                setMessages(prev => [...prev, aiMsg]);
                return;
            }

            if (/(trạng thái|status)/i.test(lower)) {
                const statusMap: Array<{ matcher: RegExp; status: DocStatus; label: string }> = [
                    { matcher: /(nháp|draft)/i, status: 'draft', label: 'nháp' },
                    { matcher: /(đã trình|submitted)/i, status: 'submitted', label: 'đã trình' },
                    { matcher: /(đang duyệt|reviewing)/i, status: 'reviewing', label: 'đang duyệt' },
                    { matcher: /(đã ký|signed)/i, status: 'signed', label: 'đã ký' },
                    { matcher: /(đang ký|signing)/i, status: 'signing', label: 'đang ký' },
                    { matcher: /(ban hành|published)/i, status: 'published', label: 'đã ban hành' },
                    { matcher: /(từ chối|rejected)/i, status: 'rejected', label: 'bị từ chối' },
                    { matcher: /(quá hạn|overdue)/i, status: 'overdue', label: 'quá hạn' },
                ];
                const found = statusMap.find((s) => s.matcher.test(lower));
                if (found) {
                    if (found.status === 'signed') {
                        await handleSignedLookup(msg);
                        return;
                    }

                    const docs = await lookupDocuments({ status: found.status });
                    await waitAssistantDelay();
                    createAssistantDocsMessage(`Danh sách văn bản trạng thái ${found.label}:`, docs);
                    return;
                }
            }

            if (asksMySignedDocuments) {
                await handleSignedLookup(msg);
                return;
            }

            if (/(mẫu văn bản|loại văn bản|template)/i.test(lower)) {
                await waitAssistantDelay();
                await searchTemplatesByQuestion(lower);
                return;
            }

            const response = await aiService.chat(msg);
            await waitAssistantDelay();
            const docs = normalizeDocs(Array.isArray((response as any)?.documents) ? (response as any).documents : []);
            const aiMsg: ChatMessage = {
                id: Date.now() + 1,
                role: 'assistant',
                kind: docs.length > 0 ? 'documents' : undefined,
                text: response.answer,
                documents: docs.length > 0 ? docs : undefined,
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            };
            setMessages(prev => [...prev, aiMsg]);
        } catch (error: any) {
            const errorMsg: ChatMessage = {
                id: Date.now() + 2,
                role: 'assistant',
                text: toFriendlyErrorText(error),
                time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            };
            setMessages(prev => [...prev, errorMsg]);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="ai-chat-shell" style={{ height: isCompact ? 'calc(100dvh - 96px)' : 'calc(100vh - 70px)', maxHeight: isCompact ? 'none' : 830 }}>
            {/* Header */}
            <div className="page-header ai-chat-header" style={{ marginBottom: 0, paddingBottom: 12 }}>
                <div className="flex items-center gap-3">
                    <div className="ai-chat-brand-icon">
                        <img src={botLogo} alt="AI Bot" className="ai-chat-brand-logo" />
                    </div>
                    <div>
                        <h1 className="page-title" style={{ marginBottom: 0, fontSize: 18 }}>Trợ lý AI E-Office</h1>
                        <p className="page-subtitle" style={{ margin: 0 }}>Hỏi đáp, tra cứu văn bản và mẫu văn bản theo dữ liệu hệ thống</p>
                    </div>
                </div>
            </div>

            {/* Suggestions */}
            <div className="ai-chat-chip-row" style={{ overflowX: isCompact ? 'auto' : 'visible', flexWrap: isCompact ? 'nowrap' : 'wrap' }}>
                {SUGGESTIONS.map(s => (
                    <Tag
                        key={s}
                        className="ai-chat-chip"
                        onClick={() => sendMessage(s)}
                    >
                        {s}
                    </Tag>
                ))}
            </div>

            <div className={`ai-chat-layout ${historyOpen ? 'history-open' : 'history-closed'}`}>
                <aside className="ai-chat-history-panel">
                    <div className="ai-chat-history-header">
                        <HistoryOutlined className="ai-chat-history-header-icon" />
                        {historyOpen || isMobile ? <span>Lịch sử trò chuyện</span> : null}
                        <Button
                            className={`ai-chat-history-toggle ${historyOpen ? 'open' : 'closed'}`}
                            size="small"
                            type="text"
                            icon={<RightOutlined />}
                            onClick={() => setHistoryOpen((v) => !v)}
                        />
                    </div>

                    {historyOpen ? (
                        <>
                            <Button className="ai-chat-new-session" icon={<PlusOutlined />} onClick={createNewSession} block>
                                Cuộc trò chuyện mới
                            </Button>
                            <div className="ai-chat-history-list">
                                {sessions
                                    .slice()
                                    .sort((a, b) => b.createdAt - a.createdAt)
                                    .map((s) => (
                                        <div
                                            key={s.id}
                                            role="button"
                                            tabIndex={0}
                                            className={`ai-chat-history-item${s.id === activeSessionId ? ' active' : ''}`}
                                            onClick={() => openSession(s.id)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    openSession(s.id);
                                                }
                                            }}
                                        >
                                            <div className="ai-chat-history-item-top">
                                                <div className="ai-chat-history-title">{s.title || 'Cuộc trò chuyện mới'}</div>
                                            </div>
                                            <div className="ai-chat-history-item-bottom">
                                                <div className="ai-chat-history-time">
                                                    {formatSessionStart(s.createdAt)}
                                                </div>
                                                <Button
                                                    className="ai-chat-history-delete"
                                                    type="text"
                                                    size="small"
                                                    icon={<DeleteOutlined />}
                                                    aria-label="Xóa cuộc trò chuyện"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        deleteSession(s.id);
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                            </div>
                        </>
                    ) : (
                        <Button
                            className="ai-chat-new-session-compact"
                            type="text"
                            icon={<PlusOutlined />}
                            onClick={createNewSession}
                        />
                    )}
                </aside>

                <div className="ai-chat-main">
                    {/* Messages */}
                    <div className="content-card ai-chat-messages" style={{ flex: 1, overflowY: 'auto', padding: isCompact ? 12 : 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {messages.map(m => (
                            <div key={m.id} style={{ display: 'flex', flexDirection: m.role === 'user' ? 'row-reverse' : 'row', gap: 10, alignItems: 'flex-end' }}>
                                <Avatar
                                    icon={m.role === 'assistant' ? undefined : <UserOutlined />}
                                    src={m.role === 'assistant' ? botLogo : undefined}
                                    style={{
                                        background: m.role === 'assistant' ? 'linear-gradient(135deg, #000000, #22c55e)' : 'var(--gray-200)',
                                        color: m.role === 'assistant' ? '#ffffff' : 'var(--gray-700)',
                                        border: m.role === 'assistant' ? '1px solid #16a34a' : 'none',
                                        flexShrink: 0,
                                    }}
                                />
                                <div style={{ maxWidth: isCompact ? '84%' : '72%' }}>
                                    <div className={m.role === 'assistant' ? 'ai-chat-assistant-frame' : undefined}>
                                        <div style={{
                                            padding: m.role === 'assistant' ? 0 : '10px 14px',
                                            borderRadius: m.role === 'user' ? '16px 4px 16px 16px' : 0,
                                            background: m.role === 'user' ? 'linear-gradient(135deg,#818cf8,#a78bfa,#c084fc)' : 'transparent',
                                            color: m.role === 'user' ? '#fff' : 'var(--gray-800)',
                                            fontSize: 14,
                                            lineHeight: 1.6,
                                            whiteSpace: 'pre-line',
                                            boxShadow: m.role === 'user' ? 'var(--shadow-sm)' : 'none',
                                            border: 'none'
                                        }}>
                                            {m.text.split('**').map((part, i) => i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>)}
                                        </div>

                                        {m.kind === 'documents' && m.documents && (
                                            <div className="ai-chat-doc-list">
                                                {m.documents.length === 0 ? (
                                                    <div className="ai-chat-doc-empty">Không tìm thấy văn bản phù hợp.</div>
                                                ) : m.documents.map((doc) => (
                                                    <div className="ai-chat-doc-item" key={`${m.id}-${doc.id}-${doc.actionKind || 'default'}`}>
                                                        <div className="ai-chat-doc-main">
                                                            <div className="ai-chat-doc-title">{doc.documentNumber ? `${doc.documentNumber} - ` : ''}{doc.title}</div>
                                                            {m.documentsView === 'signed-only' ? (
                                                                <div className="ai-chat-doc-meta">
                                                                    <span>Người thực hiện: {doc.actionBy || userDisplayName || '—'}</span>
                                                                    <span>{getDocTimeLabel(doc)}: {formatDocDateTime(doc)}</span>
                                                                </div>
                                                            ) : (
                                                                <>
                                                                    <div className="ai-chat-doc-meta">
                                                                        <span>{doc.documentTypeName || 'Văn bản'}</span>
                                                                        {doc.actionKind === 'digital_sign' ? <Tag color="blue">Ký số</Tag> : null}
                                                                        {doc.actionKind === 'workflow_sign' ? <Tag color="cyan">Ký duyệt</Tag> : null}
                                                                        {doc.actionKind === 'overdue_step' ? <Tag color="magenta">Quá hạn bước xử lý</Tag> : null}
                                                                        {doc.status ? <Tag>{getStatusLabel(doc.status)}</Tag> : null}
                                                                        {doc.creatorName ? <span>{doc.creatorName}</span> : null}
                                                                    </div>
                                                                    <div className="ai-chat-doc-meta">
                                                                        {doc.creatorDepartmentName ? <span>Phòng ban gửi: {doc.creatorDepartmentName}</span> : null}
                                                                        {doc.receiverDepartmentName ? <span>Nơi nhận: {doc.receiverDepartmentName}</span> : null}
                                                                        {(String(doc.status ?? '').toLowerCase() === 'published' && doc.publishNumber)
                                                                            ? <span>Số ban hành: {doc.publishNumber}</span>
                                                                            : null}
                                                                        <span>{getDocTimeLabel(doc)}: {formatDocDateTime(doc)}</span>
                                                                        {doc.actionBy ? <span>Người xử lý: {doc.actionBy}</span> : null}
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                        <div className="ai-chat-doc-actions">
                                                            <Button
                                                                size="small"
                                                                loading={summarizingButtonKey === `${m.id}-${doc.id}-${doc.actionKind || 'default'}`}
                                                                icon={<FileTextOutlined />}
                                                                onClick={() => summarizeDocument(doc, `${m.id}-${doc.id}-${doc.actionKind || 'default'}`)}
                                                            >
                                                                Tóm tắt
                                                            </Button>
                                                            <Button size="small" type="primary" icon={<EyeOutlined />} onClick={() => openDocumentFromChat(doc)}>Xem</Button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {m.kind === 'doc-types' && m.docTypes && (
                                            <div className="ai-chat-doc-list">
                                                {m.docTypes.length === 0 ? (
                                                    <div className="ai-chat-doc-empty">Không có mẫu văn bản phù hợp.</div>
                                                ) : m.docTypes.map((t) => (
                                                    <div className="ai-chat-doc-item" key={`${m.id}-type-${t.id}`}>
                                                        <div className="ai-chat-doc-main">
                                                            <div className="ai-chat-doc-title">{t.name}</div>
                                                            <div className="ai-chat-doc-meta">
                                                                <span>{t.code}</span>
                                                                <Tag color={t.status === 'active' ? 'green' : 'default'}>
                                                                    {t.status === 'active' ? 'Đang dùng' : 'Tạm dừng'}
                                                                </Tag>
                                                            </div>
                                                            {t.template && t.template.trim() ? (
                                                                (() => {
                                                                    const previewPages = splitHtmlByPageBreaks(finalizeTemplatePreviewHtml(t.template));
                                                                    const firstPage = previewPages[0] ?? '';
                                                                    return (
                                                                        <div className="ai-chat-template-preview-shell template-html-preview">
                                                                            <div className="ai-chat-template-preview-pages">
                                                                                <div className="a4-preview-page ai-chat-template-a4-page">
                                                                                    <div dangerouslySetInnerHTML={{ __html: firstPage }} />
                                                                                    {previewPages.length > 1 ? (
                                                                                        <div className="ai-chat-template-page-hint">Đang hiển thị trang 1/{previewPages.length}</div>
                                                                                    ) : null}
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })()
                                                            ) : (
                                                                <div className="ai-chat-doc-meta">Chưa có biểu mẫu đính kèm.</div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {m.kind === 'summary-chart' && (
                                            <div className="ai-chat-summary-wrap">
                                                {Array.isArray(m.summaryMeta) && m.summaryMeta.length > 0 && (
                                                    <div className="ai-chat-summary-card">
                                                        <div className="ai-chat-summary-card-title">Thông tin văn bản</div>
                                                        <div className="ai-chat-summary-table-wrap">
                                                            <table className="ai-chat-summary-table">
                                                                <tbody>
                                                                    {m.summaryMeta.map((row, idx) => (
                                                                        <tr key={`${m.id}-meta-${idx}`}>
                                                                            <th>{row.label}</th>
                                                                            <td>{row.value}</td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </div>
                                                )}

                                                {Array.isArray(m.summarySections) && m.summarySections.length > 0 && (() => {
                                                    const summaryPoints = m.summarySections
                                                        .flatMap((section) => {
                                                            if (Array.isArray(section.points) && section.points.length > 0) {
                                                                return section.points;
                                                            }
                                                            return section.title ? [section.title] : [];
                                                        })
                                                        .map((point) => String(point ?? '').replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '').trim())
                                                        .filter(Boolean);

                                                    if (summaryPoints.length === 0) return null;

                                                    return (
                                                        <div className="ai-chat-summary-card">
                                                            <div className="ai-chat-summary-card-title">Nội dung chính</div>
                                                            <div className="ai-chat-summary-sections">
                                                                <ul className="ai-chat-summary-bullets">
                                                                    {summaryPoints.map((point, idx) => (
                                                                        <li key={`${m.id}-summary-point-${idx}`}>{point}</li>
                                                                    ))}
                                                                </ul>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}

                                                {Array.isArray(m.chartData) && m.chartData.length > 1 && (
                                                    <div className="ai-chat-summary-card">
                                                        <div className="ai-chat-summary-card-title">
                                                            {m.chartTitle || 'Biểu đồ số liệu chính'}
                                                        </div>
                                                        <div
                                                            className="ai-chat-summary-chart-wrap"
                                                            style={{
                                                                height: Math.max(280, Math.min(460, (m.chartData?.length || 0) * 50 + 70)),
                                                            }}
                                                        >
                                                            <ResponsiveContainer width="100%" height="100%">
                                                                <BarChart
                                                                    data={m.chartData.map((item, idx) => ({
                                                                        ...item,
                                                                        shortLabel: String(item.label ?? '').length > 34
                                                                            ? `${String(item.label).slice(0, 34)}...`
                                                                            : String(item.label ?? ''),
                                                                        barColor: SUMMARY_CHART_COLORS[idx % SUMMARY_CHART_COLORS.length],
                                                                    }))}
                                                                    layout="vertical"
                                                                    margin={{ top: 12, right: 22, left: 8, bottom: 12 }}
                                                                    barCategoryGap={12}
                                                                >
                                                                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                                                                    <XAxis
                                                                        type="number"
                                                                        tickFormatter={(value) => Number(value ?? 0).toLocaleString('vi-VN')}
                                                                        tick={{ fontSize: 11, fill: '#475569' }}
                                                                    />
                                                                    <YAxis
                                                                        type="category"
                                                                        dataKey="shortLabel"
                                                                        width={178}
                                                                        tick={{ fontSize: 12, fill: '#334155' }}
                                                                    />
                                                                    <RechartTooltip
                                                                        formatter={(value) => Number(value ?? 0).toLocaleString('vi-VN')}
                                                                        labelFormatter={(_, payload: any) => String(payload?.[0]?.payload?.label ?? '')}
                                                                        contentStyle={{ borderRadius: 10, borderColor: '#cbd5e1' }}
                                                                    />
                                                                    <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={24}>
                                                                        {m.chartData.map((_, idx) => (
                                                                            <Cell key={`${m.id}-chart-cell-${idx}`} fill={SUMMARY_CHART_COLORS[idx % SUMMARY_CHART_COLORS.length]} />
                                                                        ))}
                                                                    </Bar>
                                                                </BarChart>
                                                            </ResponsiveContainer>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ fontSize: 11, color: 'var(--gray-400)', marginTop: 4, textAlign: m.role === 'user' ? 'right' : 'left' }}>{m.time}</div>
                                </div>
                            </div>
                        ))}

                        {loading && (
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                <Avatar src={botLogo} style={{ background: 'linear-gradient(135deg, #000000, #22c55e)', border: '1px solid #16a34a' }} />
                                <div style={{ padding: '10px 16px', background: 'var(--bg-elevated)', borderRadius: '4px 16px 16px 16px', border: '1px solid var(--border-light)' }}>
                                    <Spin size="small" />
                                </div>
                            </div>
                        )}
                        <div ref={bottomRef} />
                    </div>

                    {/* Input */}
                    <div className="ai-chat-input-wrap">
                        <div className="ai-chat-input-bar">
                            <Input
                                className="ai-chat-input"
                                value={input}
                                onChange={e => setInput(e.target.value)}
                                onPressEnter={() => sendMessage()}
                                placeholder="Nhập câu hỏi của bạn..."
                                size="large"
                                disabled={loading}
                            />
                            <Button
                                className="ai-chat-send-btn"
                                type="primary"
                                size="large"
                                icon={<SendOutlined />}
                                onClick={() => sendMessage()}
                                disabled={!input.trim() || loading}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AIChatPage;
