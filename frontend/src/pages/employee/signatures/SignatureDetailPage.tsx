import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
    Button, Card, Divider, Space, Spin, Tag, Typography, Upload, message, Tooltip, Layout, Timeline, Modal, Dropdown, Input, Select, Drawer,
} from 'antd';
import {
    FileProtectOutlined, LeftOutlined, CheckCircleFilled, UploadOutlined, SafetyCertificateOutlined, LoadingOutlined, DownloadOutlined, FileZipOutlined,
    RobotOutlined,
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import PDFSigningModal from '@/components/pdf-signing/PDFSigningModal';
import signatureService, { type SignatureCoordsResponse, type SigningProviderItem } from '@/services/signatureService';
import documentService from '@/services/documentService';
import aiService from '@/services/aiService';
import userService, { type BackendUser } from '@/services/userService';
import type { PdfAttachmentLite, SignedStampLite } from '@/components/pdf-signing/types';
import { useAuthStore } from '@/store/authStore';
import { processSignatureBackground } from '@/utils/imageUtils';
import { useUIStore } from '@/store/uiStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { showErrorNotification } from '../../../utils/notificationUtils';
import { EOFFICE_DOCUMENTS_REFRESH } from '@/constants/events';

const URGENCY: Record<string, { color: string; label: string }> = {
    thuong: { color: 'default', label: 'Thường' },
    khan: { color: 'orange', label: 'Khẩn' },
    hoa_toc: { color: 'red', label: 'Hỏa tốc' },
};

const TRANSLATED_STATUS_MAP: Record<string, string> = {
    draft: 'Dự thảo',
    submitted: 'Trình ký',
    reviewing: 'Chờ xét duyệt',
    approving: 'Chờ phê duyệt',
    initial_signing: 'Chờ ký nháy',
    signing: 'Chờ ký số',
    signed: 'Đã ký',
    approved: 'Đã phê duyệt',
    publishing: 'Chờ ban hành',
    rejected: 'Bị từ chối',
    published: 'Đã ban hành',
    overdue: 'Quá hạn',
};

export default function SignatureDetailPage() {
    const { id } = useParams();
    const docId = Number(id);
    const nav = useNavigate();
    const { user } = useAuthStore();
    const { darkMode } = useUIStore();
    const isMobile = useMediaQuery('(max-width: 768px)');
    const isTablet = useMediaQuery('(min-width: 769px) and (max-width: 1024px)');
    const isCompact = isMobile || isTablet;

    const [loading, setLoading] = useState(true);
    const [doc, setDoc] = useState<any>(null);
    const [coordsData, setCoordsData] = useState<SignatureCoordsResponse | null>(null);
    const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
    const [uploadingSignature, setUploadingSignature] = useState(false);
    const [activeFileToSign, setActiveFileToSign] = useState<PdfAttachmentLite | null>(null);
    const [finalizing, setFinalizing] = useState(false);
    const [finalizedDone, setFinalizedDone] = useState(false);
    const [confirmingMap, setConfirmingMap] = useState<Record<number, boolean>>({});
    const confirmingRef = useRef<Record<number, boolean>>({});
    const [signatureError, setSignatureError] = useState(false);
    const [users, setUsers] = useState<BackendUser[]>([]);
    const [providers, setProviders] = useState<SigningProviderItem[]>([]);
    const [selectedProvider, setSelectedProvider] = useState<string>('');
    const [providerSessionId, setProviderSessionId] = useState<string | null>(null);
    const [providerSessionStatus, setProviderSessionStatus] = useState<'pending' | 'success' | 'failed' | null>(null);
    const [providerRequireFinalizeSession, setProviderRequireFinalizeSession] = useState(false);
    const [providerSigningUrl, setProviderSigningUrl] = useState<string | null>(null);
    const [startingProviderSigning, setStartingProviderSigning] = useState(false);
    const [confirmingProviderSession, setConfirmingProviderSession] = useState(false);

    // AI summary drawer
    const [summaryVisible, setSummaryVisible] = useState(false);
    const [isSummarizing, setIsSummarizing] = useState(false);
    const [docSummary, setDocSummary] = useState('');

    // UI states for new Modals
    const [rejectOpen, setRejectOpen] = useState(false);
    const [delegateOpen, setDelegateOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [delegateUserId, setDelegateUserId] = useState<number | undefined>(undefined);
    const [submittingReject, setSubmittingReject] = useState(false);
    const [submittingDelegate, setSubmittingDelegate] = useState(false);
    const [activeRejectAttachmentId, setActiveRejectAttachmentId] = useState<number | undefined>(undefined);
    const [editedAttachmentIds, setEditedAttachmentIds] = useState<Set<number>>(new Set());

    const finalizingRef = useRef(false);
    const uploadingRef = useRef(false);

    const normalizeSessionStatus = (status?: string | null): 'pending' | 'success' | 'failed' => {
        if (status === 'success') return 'success';
        if (status === 'failed') return 'failed';
        return 'pending';
    };

    const refreshCoords = useCallback(async () => {
        if (!docId) return;
        const res = await signatureService.getCoords(docId);
        setCoordsData(res.data);
    }, [docId]);

    useEffect(() => {
        let alive = true;
        (async () => {
            setLoading(true);
            try {
                const [docRes, sigRes] = await Promise.all([
                    documentService.getDocumentById(docId),
                    signatureService.getCoords(docId),
                ]);
                if (!alive) return;
                setDoc(docRes.data);
                setCoordsData(sigRes.data);
            } catch {
                showErrorNotification('Không thể tải thông tin văn bản hoặc chữ ký');
            } finally {
                if (alive) setLoading(false);
            }
        })();

        // Load user's personal signature image
        signatureService.getMySignature()
            .then(res => {
                setSignatureError(false);
                if (res.signatureUrl) setMySignatureUrl(res.signatureUrl);
                else setMySignatureUrl(null);
            })
            .catch(() => {
                setSignatureError(true);
            });

        return () => { alive = false; };
    }, [docId]);
    useEffect(() => {
        userService.getUsers({ limit: 1000 })
            .then((res) => setUsers(res.data || []))
            .catch(() => setUsers([]));
    }, []);

    useEffect(() => {
        let alive = true;
        signatureService.getProviders()
            .then((res) => {
                if (!alive) return;
                const payload = res?.data ?? {};
                const list = Array.isArray(payload.providers) ? payload.providers.filter((p) => p.enabled) : [];
                setProviders(list);
                if (payload.defaultProvider) {
                    setSelectedProvider(payload.defaultProvider);
                } else if (list.length > 0) {
                    setSelectedProvider(list[0].code);
                }
            })
            .catch(() => {
                if (!alive) return;
                setProviders([]);
            });
        return () => {
            alive = false;
        };
    }, []);

    // ─── Build PdfAttachmentLite list for modal ───
    // Uses the signed file path if already signed by backend (filePath updated after previous signer)
    const attachments: PdfAttachmentLite[] = useMemo(() => {
        const docAtts = (doc?.DocAttachments ?? []) as any[];
        return docAtts
            .filter((a: any) => a.fileType === 'pdf')
            .map((a: any) => ({
                id: a.id,
                fileName: a.fileName,
                url: a.filePath,
            }));
    }, [doc]);

    const activityItems = useMemo(() => {
        const histories: any[] = doc?.DocHistories ?? [];
        const creatorName = doc?.Creator?.fullName ?? '';

        // Timeline hiển thị theo thứ tự thời gian tăng dần
        const sorted = [...histories].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

        const actionMap: Record<string, string> = {
            submit: 'Trình ký',
            approve: 'Phê duyệt',
            review: 'Xét duyệt',
            reject: 'Từ chối',
            reject_review: 'Từ chối xét duyệt',
            reject_approve: 'Từ chối phê duyệt',
            reject_sign: 'Từ chối ký số',
            sign: 'Ký số',
            publish: 'Ban hành',
            create: 'Tạo văn bản',
            recall: 'Thu hồi',
            update: 'Cập nhật',
            delegate: 'Chuyển ký hộ',
            send_back: 'Trả lại/Từ chối',
            confirm_coords: 'Xác nhận tọa độ',
            delegate_confirm: 'Xác nhận ký hộ',
            overdue: 'Quá hạn',
        };

        const colorMap: Record<string, string> = {
            submit: 'blue',
            approve: 'green',
            review: 'blue',
            reject: 'red',
            reject_review: 'red',
            reject_approve: 'red',
            reject_sign: 'red',
            sign: 'purple',
            publish: 'green',
            create: 'gray',
            recall: 'orange',
            update: 'blue',
            delegate: 'orange',
            send_back: 'orange',
            confirm_coords: 'blue',
            delegate_confirm: 'green',
            overdue: 'red',
        };

        if (sorted.length === 0) {
            return [
                {
                    time: doc?.createdAt,
                    color: 'gray',
                    title: 'Tạo văn bản',
                    desc: `${creatorName} — Tạo bản nháp`,
                },
            ];
        }

        return sorted.map((h) => ({
            time: h.createdAt,
            color: colorMap[h.action] ?? 'gray',
            title: actionMap[h.action] ?? h.action,
            desc: `${h.User?.fullName ?? ''} — ${h.description ?? ''}`,
        }));
    }, [doc]);

    // ─── Build initialStamps: only other users' stamps (read-only overlay) ───
    const initialStamps: SignedStampLite[] = useMemo(() => {
        if (!coordsData) return [];
        return coordsData.signatures
            // Exclude current user's own stamps (handled separately via draftSignature)
            .filter(s => !s.isCurrentUser)
            .map(s => ({
                id: String(s.id),
                attachmentId: s.attachmentId,
                page: s.page,
                x: s.xPercent,
                y: s.yPercent,
                w: s.wPercent || 0,
                h: s.hPercent || 0,
                signedAt: s.signedAt ?? new Date().toISOString(),
                signerName: s.signerName,
                type: (s.signatureType?.toUpperCase() === 'INITIAL' ? 'INITIAL' : 'INTERNAL') as 'INTERNAL' | 'INITIAL',
                isCurrentUser: false,
                isDraft: s.isDraft,
            }));
    }, [coordsData]);

    // ─── Derive the ACTIVE drafts for the file currently being edited ───
    const activeDraftSignatures: SignedStampLite[] = useMemo(() => {
        if (!activeFileToSign || !coordsData) return [];

        const dbDrafts = coordsData.signatures.filter(
            s => s.attachmentId === activeFileToSign.id && s.isCurrentUser && s.isDraft
        );

        return dbDrafts.map(dbDraft => {
            // Protect against 0/null values for width/height appearing as drafts
            // Default percentages for 800x1100 page size
            const defaultW = dbDraft.signatureType === 'INITIAL' ? (100 / 800) : (180 / 800);
            const defaultH = dbDraft.signatureType === 'INITIAL' ? (48 / 1100) : (72 / 1100);

            return {
                id: String(dbDraft.id),
                attachmentId: dbDraft.attachmentId,
                page: dbDraft.page,
                x: dbDraft.xPercent,
                y: dbDraft.yPercent,
                w: dbDraft.wPercent || defaultW,
                h: dbDraft.hPercent || defaultH,
                signedAt: dbDraft.signedAt ?? new Date().toISOString(),
                signerName: dbDraft.signerName,
                type: (dbDraft.signatureType?.toUpperCase() === 'INITIAL' ? 'INITIAL' : 'INTERNAL') as 'INTERNAL' | 'INITIAL',
                isCurrentUser: true,
                isDraft: true,
                isConfirmed: dbDraft.isConfirmed,
            };
        });
    }, [activeFileToSign, coordsData]);

    // ─── Aggregate active and historical signatures for history card ───
    const allSignatures = useMemo(() => {
        const histSigs: any[] = [];
        (doc?.DocHistories ?? []).forEach((h: any) => {
            if ((h.action === 'sign' || h.action === 'confirm_coords') && h.newData) {
                if (h.newData.signatures) {
                    // Finalize event
                    h.newData.signatures.forEach((s: any) => {
                        histSigs.push({
                            ...s,
                            signerName: h.User?.fullName || 'Hệ thống',
                            signedAt: s.signTime || h.createdAt,
                            isHistorical: true,
                            isConfirmed: true,
                        });
                    });
                    if (h.newData.delegatorSignatures) {
                        h.newData.delegatorSignatures.forEach((ds: any) => {
                            histSigs.push({
                                ...ds,
                                signerName: h.User?.fullName || 'Hệ thống',
                                signedAt: ds.signTime || h.createdAt,
                                isHistorical: true,
                                isConfirmed: true,
                            });
                        });
                    }
                } else if (h.newData.id) {
                    // Single confirm event
                    histSigs.push({
                        ...h.newData,
                        signerName: h.User?.fullName || 'Hệ thống',
                        signedAt: h.newData.signTime || h.createdAt,
                        isHistorical: true,
                    });
                }
            }
        });

        // Current active signatures
        const activeSigs = (coordsData?.signatures ?? [])
            .filter(s => s.isConfirmed || s.isDraft)
            .map(s => ({
                ...s,
                isHistorical: false,
                signedAt: s.signedAt || (s as any).signTime
            }));

        // De-duplicate: 
        // 1. Create a map of active signatures (to hide identical historical ones)
        const activeMap = new Map();
        activeSigs.forEach(s => {
            const key = `${s.signerName}-${s.attachmentId}-${s.page}-${s.xPercent.toFixed(4)}-${s.yPercent.toFixed(4)}`;
            activeMap.set(key, s);
        });

        // 2. Filter historical signatures that are identical to active ones
        // Also de-duplicate historical ones among themselves to show only unique placements
        const uniqueHistSigs: any[] = [];
        const histSeen = new Set();

        histSigs.sort((a, b) => dayjs(b.signedAt).diff(dayjs(a.signedAt)));

        histSigs.forEach(h => {
            const key = `${h.signerName}-${h.attachmentId}-${h.page}-${(h.xPercent || 0).toFixed(4)}-${(h.yPercent || 0).toFixed(4)}`;
            if (!activeMap.has(key) && !histSeen.has(key)) {
                uniqueHistSigs.push(h);
                histSeen.add(key);
            }
        });

        const combined = [...activeSigs, ...uniqueHistSigs];
        return combined.sort((a, b) => dayjs(b.signedAt).diff(dayjs(a.signedAt)));
    }, [doc?.DocHistories, coordsData?.signatures]);

    const signerName = user?.fullName || 'Người ký';

    const apiBase = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '';
    const uploadBase = apiBase
        .replace(/\/api\/v1\/?$/i, '')
        .replace(/\/api\/?$/i, '')
        .replace(/\/$/, '');

    const mySignatureSrc = useMemo(() => {
        if (!mySignatureUrl) return null;
        if (mySignatureUrl.startsWith('http') || mySignatureUrl.startsWith('blob:') || mySignatureUrl.startsWith('data:')) {
            return mySignatureUrl;
        }
        return `${uploadBase}${mySignatureUrl}`;
    }, [mySignatureUrl, uploadBase]);

    // ─── Direct save to DB (from modal "Hoàn thành") ───
    const handleSaveDraft = useCallback(async (
        attachmentId: number,
        coords: { page: number; x: number; y: number; w: number; h: number; type: 'INTERNAL' | 'INITIAL' }[],
    ) => {
        try {
            await signatureService.saveDraft(docId, {
                attachmentId,
                signatures: coords.map(c => ({
                    attachmentId,
                    page: c.page,
                    xPercent: c.x,
                    yPercent: c.y,
                    wPercent: c.w || 0,
                    hPercent: c.h || 0,
                    signatureType: c.type,
                }))
            });
            message.success('Đã lưu tọa độ chữ ký vào hệ thống');
            setEditedAttachmentIds(prev => new Set(prev).add(attachmentId));
            await refreshCoords();
        } catch {
            showErrorNotification('Lỗi hệ thống. Không thể lưu tọa độ. Vui lòng thử lại.');
        }
    }, [docId, refreshCoords]);

    // ─── confirm & lock ───
    const handleConfirmSign = async (attachmentId: number) => {
        if (confirmingRef.current[attachmentId]) return;
        confirmingRef.current[attachmentId] = true;
        setConfirmingMap(prev => ({ ...prev, [attachmentId]: true }));
        try {
            await signatureService.confirmSignature(docId, attachmentId);
            message.success('Đã xác nhận ký thành công (Khóa chỉnh sửa)');
            await refreshCoords();
        } catch {
            message.error('Xác nhận ký thất bại, vui lòng thử lại');
        } finally {
            confirmingRef.current[attachmentId] = false;
            setConfirmingMap(prev => ({ ...prev, [attachmentId]: false }));
        }
    };

    // ─── finalize ───
    const handleFinalize = async () => {
        if (!docId || finalizingRef.current) return;
        finalizingRef.current = true;
        setFinalizing(true);
        try {
            const res: any = providerSessionId
                ? await signatureService.finalizeWithSession(docId, providerSessionId)
                : await signatureService.finalize(docId);
            message.success(res?.message ?? 'Đã thực hiện xác nhận ký.');
            setActiveFileToSign(null);
            // Refresh document status
            const updatedDocRes = await documentService.getDocumentById(docId);
            setDoc(updatedDocRes.data);
            setFinalizedDone(true);
            window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
            window.dispatchEvent(new Event('notification-updated'));
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Ký số thất bại, vui lòng thử lại.';
            showErrorNotification(text);
        } finally {
            setFinalizing(false);
            finalizingRef.current = false;
        }
    };

    const handleStartProviderSigning = async () => {
        if (!docId) return;
        if (!selectedProvider) {
            message.warning('Vui lòng chọn nhà cung cấp ký số.');
            return;
        }

        setStartingProviderSigning(true);
        try {
            const res = await signatureService.initSigning(docId, selectedProvider);
            const payload = res?.data;
            const sessionStatus = normalizeSessionStatus(payload?.sessionStatus as string | undefined);

            setProviderSessionId(payload?.sessionId ?? null);
            setProviderSessionStatus(sessionStatus);
            setProviderRequireFinalizeSession(Boolean(payload?.requireFinalizeSession));
            setProviderSigningUrl(payload?.signingUrl ?? null);

            if (payload?.signingUrl) {
                window.open(payload.signingUrl, '_blank', 'noopener,noreferrer');
            }

            message.success('Đã khởi tạo phiên ký số CA.');
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Không thể khởi tạo phiên ký số.';
            showErrorNotification(text);
        } finally {
            setStartingProviderSigning(false);
        }
    };

    const handleRefreshProviderSession = async () => {
        if (!providerSessionId) return;
        try {
            const res = await signatureService.getSigningSession(providerSessionId);
            const data = res?.data;
            setProviderSessionStatus(normalizeSessionStatus(data?.status as string | undefined));
            setProviderRequireFinalizeSession(Boolean(data?.requireFinalizeSession));
        } catch {
            message.error('Không thể kiểm tra trạng thái phiên ký.');
        }
    };

    const handleCompleteProviderSession = async () => {
        if (!providerSessionId) return;
        setConfirmingProviderSession(true);
        try {
            await signatureService.completeSigningSession(providerSessionId);
            setProviderSessionStatus('success');
            message.success('Đã xác nhận phiên ký số thành công.');
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Xác nhận phiên ký số thất bại.';
            showErrorNotification(text);
        } finally {
            setConfirmingProviderSession(false);
        }
    };

    const handleDownloadAll = async () => {
        try {
            message.loading({ content: 'Đang chuẩn bị tệp nén...', key: 'download-zip' });
            const res = await signatureService.downloadZip(docId);
            const blob = new Blob([res.data], { type: 'application/zip' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Signed_Documents_${docId}.zip`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            message.success({ content: 'Tải tệp nén thành công!', key: 'download-zip' });
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error('[SignatureDetail] Download ZIP error:', err);
            message.error({ content: 'Không thể tải tệp nén. Vui lòng thử lại.', key: 'download-zip' });
        }
    };

    // ─── Upload personal signature image ───
    const handleUploadSignature = async (file: File) => {
        if (uploadingRef.current) return false;
        uploadingRef.current = true;
        // eslint-disable-next-line no-console
        console.log(`[SignatureDetail] Uploading signature: name=${file.name}, size=${(file.size / 1024).toFixed(2)}KB, type=${file.type}`);
        setUploadingSignature(true);
        try {
            // Xử lý lọc nền trắng tại client trước khi upload
            const processedBlob = await processSignatureBackground(file);
            const processedFile = new File([processedBlob], file.name.replace(/\.[^/.]+$/, "") + ".png", { type: 'image/png' });

            const res = await signatureService.uploadSignature(processedFile);
            // eslint-disable-next-line no-console
            console.log(`[SignatureDetail] Upload success! New URL: ${res.signatureUrl}`);
            setMySignatureUrl(res.signatureUrl);
            message.success('Đã xử lý xóa nền & tải ảnh chữ ký thành công!');
        } catch (err) {
            // eslint-disable-next-line no-console
            console.error('[SignatureDetail] Upload error:', err);
            message.error('Không thể tải ảnh chữ ký. Vui lòng thử lại.');
        } finally {
            setUploadingSignature(false);
            uploadingRef.current = false;
        }
        return false;
    };

    const isSigningAction = ['signing', 'reviewing', 'initial_signing', 'submitted', 'rejected'].includes(doc?.status ?? '');
    const totalPdfCount = coordsData?.totalPdfCount ?? 0;

    // signedCount/allSigned are now based on global confirmed files (not only current user),
    // so delegate/recipient won't be forced to re-sign files already processed by others.
    const signedCount = useMemo(() => {
        const atts = (coordsData?.attachments ?? []) as any[];
        return atts.filter((a) => Boolean(a?.isConfirmed)).length;
    }, [coordsData]);

    const allSigned = totalPdfCount > 0 && signedCount === totalPdfCount;
    const isFinalized = !isSigningAction && !['draft'].includes(doc?.status ?? '');
    const userId = user?.id ? Number(user.id) : null;
    const pendingApproval = userId && Array.isArray(doc?.DocApprovals)
        ? doc.DocApprovals.find((a: any) => a.approverId === userId && a.status === 'waiting')
        : null;
    const isDelegateConfirm = Boolean(
        pendingApproval && pendingApproval.action === 'delegate_confirm',
    );
    const currentStepData = pendingApproval && Array.isArray(doc?.Workflow?.WorkflowSteps)
        ? doc.Workflow.WorkflowSteps.find((s: any) => s.id === pendingApproval.stepId)
        : null;
    const currentActionType = currentStepData?.actionType;
    // UI: cho phép ký hộ cho các bước phê duyệt/ký số/xét duyệt/ký nháy
    const allowDelegate = Boolean(
        pendingApproval &&
        pendingApproval.action !== 'delegate_confirm' &&
        ['approve', 'sign', 'review', 'initial_sign'].includes(currentActionType ?? ''),
    );

    // UI: chỉ cho phép từ chối nếu step có sendBackToStep (theo luồng send-back)
    const allowReject = Boolean(
        pendingApproval &&
        pendingApproval.action !== 'delegate_confirm' &&
        Boolean(currentStepData?.sendBackToStep),
    );
    const providerSessionReadyForFinalize = Boolean(
        providerSessionId && (!providerRequireFinalizeSession || providerSessionStatus === 'success'),
    );
    const finalizeDisabled = finalizing || (
        !providerSessionReadyForFinalize &&
        !isDelegateConfirm &&
        !allSigned &&
        totalPdfCount > 0
    );
    const finalizeTooltip = providerSessionId
        ? (providerRequireFinalizeSession && providerSessionStatus !== 'success'
            ? 'Vui lòng hoàn tất ký trên phần mềm CA rồi xác nhận phiên ký trước khi finalize.'
            : '')
        : (!isDelegateConfirm && !allSigned && totalPdfCount > 0
            ? `Cần ký đủ ${totalPdfCount} file PDF (đã ký: ${signedCount})`
            : '');
    const delegateCandidates = (users || []).filter(
        (u: BackendUser) =>
            u.id !== Number(user?.id) &&
            u.status === 'active' &&
            ['ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(u.Role?.code ?? ''),
    );
    const refreshAll = useCallback(async () => {
        const [docRes, sigRes] = await Promise.all([
            documentService.getDocumentById(docId),
            signatureService.getCoords(docId),
        ]);
        setDoc(docRes.data);
        setCoordsData(sigRes.data);
    }, [docId]);


    const handleSendBack = useCallback(async (reason: string, attachmentId?: number) => {
        await documentService.sendBackDoc(docId, { comment: reason, attachmentId });
        message.success('Đã từ chối và gửi lại văn bản');
        await refreshAll();
        setActiveFileToSign(null);
        // Do not navigate away immediately for partial rejects, let user see the update.
        if (!attachmentId) {
            nav(-1);
        }
    }, [docId, nav, refreshAll]);

    const handleRejectSubmit = async () => {
        const reason = rejectReason.trim();
        if (!reason) {
            message.warning('Vui lòng nhập lý do từ chối');
            return;
        }
        setSubmittingReject(true);
        try {
            await handleSendBack(reason, activeRejectAttachmentId);
            setRejectOpen(false);
            setRejectReason('');
            setActiveRejectAttachmentId(undefined);
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Từ chối thất bại';
            showErrorNotification(text);
        } finally {
            setSubmittingReject(false);
        }
    };

    const handleDelegateInModal = useCallback(
        async (toUserId: number) => {
            try {
                await documentService.delegateDoc(docId, toUserId);
                message.success('Đã chuyển ký hộ thành công');
                await refreshAll();
                setActiveFileToSign(null);
                nav(-1);
            } catch (err: any) {
                const text =
                    err?.response?.data?.message ??
                    err?.message ??
                    'Ký hộ thất bại';
                showErrorNotification(text);
                throw err;
            }
        },
        [docId, nav, refreshAll, showErrorNotification],
    );

    const handleDelegateSubmit = async () => {
        if (!delegateUserId) {
            message.warning('Vui lòng chọn người ký hộ');
            return;
        }
        setSubmittingDelegate(true);
        try {
            await handleDelegateInModal(delegateUserId);
            setDelegateOpen(false);
            setDelegateUserId(undefined);
        } catch (err: any) {
            const text = err?.response?.data?.message ?? 'Ký hộ thất bại';
            showErrorNotification(text);
        } finally {
            setSubmittingDelegate(false);
        }
    };

    const handleSummarize = async () => {
        setIsSummarizing(true);
        setSummaryVisible(true);
        try {
            const res = await aiService.summarize(docId);
            setDocSummary(res.summary ?? '');
        } catch (err: any) {
            setDocSummary('Lỗi khi tải bản tóm tắt AI. Vui lòng thử lại sau.');
            message.error('Không thể tóm tắt văn bản');
        } finally {
            setIsSummarizing(false);
        }
    };

    return (
        <Layout className={`min-h-screen ${darkMode ? 'bg-[#0f172a]' : 'bg-[#f8fafc]'}`}>
            <div
                className="page-header compact"
                style={isCompact ? { flexDirection: 'column', alignItems: 'stretch', gap: 12 } : undefined}
            >
                <div>
                    <h1 className="page-title">Chi tiết ký số</h1>
                    <p className="page-subtitle">Xem & đặt chữ ký — dữ liệu thật từ hệ thống</p>
                </div>
                <Space
                    direction={isMobile ? 'vertical' : 'horizontal'}
                    wrap={!isMobile}
                    style={isCompact ? { width: '100%' } : undefined}
                >
                    <Button block={isCompact} icon={<LeftOutlined />} onClick={() => nav(-1)}>
                        Quay lại
                    </Button>
                        <Button
                            block={isCompact}
                            icon={<RobotOutlined />}
                            onClick={handleSummarize}
                            style={{ color: '#4f46e5', borderColor: '#4f46e5' }}
                        >
                            Tóm tắt AI
                        </Button>
                    {isSigningAction && !isFinalized && !finalizedDone && pendingApproval && (
                        <Tooltip
                            title={finalizeTooltip}
                        >
                            <Button
                                block={isCompact}
                                type="primary"
                                icon={finalizing ? <LoadingOutlined /> : <SafetyCertificateOutlined />}
                                disabled={finalizeDisabled}
                                onClick={handleFinalize}
                                style={{
                                    background:
                                        (isDelegateConfirm || allSigned || totalPdfCount === 0 || providerSessionReadyForFinalize)
                                            ? '#14b8a6'
                                            : undefined,
                                    borderColor:
                                        (isDelegateConfirm || allSigned || totalPdfCount === 0 || providerSessionReadyForFinalize)
                                            ? '#14b8a6'
                                            : undefined,
                                }}
                            >
                                {finalizing
                                    ? 'Đang thực hiện...'
                                    : (isDelegateConfirm
                                        ? 'Xác nhận ký hộ'
                                        : (providerSessionId
                                            ? 'Xác nhận ký số CA'
                                            : (totalPdfCount > 0 ? `Xác nhận Ký số (${signedCount}/${totalPdfCount})` : 'Xác nhận Phê duyệt')))}
                            </Button>
                        </Tooltip>
                    )}
                    {(isFinalized || finalizedDone) && (
                        <Dropdown
                            trigger={['click']}
                            menu={{
                                items: [
                                    {
                                        key: 'zip',
                                        label: 'Tải về toàn bộ (ZIP)',
                                        icon: <FileZipOutlined />,
                                        onClick: handleDownloadAll,
                                    },
                                    { type: 'divider' },
                                    ...(coordsData?.attachments ?? []).map((a: any) => ({
                                        key: a.id,
                                        label: `Tải file: ${a.fileName}`,
                                        icon: <DownloadOutlined />,
                                        onClick: () => {
                                            const path = (attachments.find((at: any) => at.id === a.id)?.url);
                                            if (path) {
                                                const url = path.startsWith('/') ? path : `/${path}`;
                                                window.open(url, '_blank');
                                            } else {
                                                message.warning('Không tìm thấy đường dẫn tệp tin');
                                            }
                                        },
                                    })),
                                ],
                            }}
                        >
                            <Button
                                block={isCompact}
                                type="primary"
                                icon={<DownloadOutlined />}
                                style={{
                                    background: '#2563eb',
                                    borderColor: '#2563eb',
                                    color: '#fff',
                                    fontWeight: 600,
                                    borderRadius: 10,
                                }}
                            >
                                Tải về
                            </Button>
                        </Dropdown>
                    )}
                    {(isFinalized || finalizedDone) && (
                        <Tag
                            color="#14b8a6"
                            icon={<CheckCircleFilled />}
                            style={{
                                margin: 0,
                                padding: '6px 16px',
                                fontSize: '14px',
                                fontWeight: 700,
                                borderRadius: 10,
                                border: 'none',
                                color: '#fff'
                            }}
                        >
                            Đã ký số
                        </Tag>
                    )}
                </Space>
            </div>

            <Spin spinning={loading}>
                <div className="content-card">
                    <div className="content-card-header">
                        <div>
                            <div className="content-card-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontWeight: 800, color: darkMode ? '#f8fafc' : '#0f172a' }}>
                                    {doc?.documentNumber ?? '—'}
                                </span>
                                {doc?.urgency && (
                                    <Tag color={URGENCY[doc.urgency]?.color ?? 'default'} style={{ margin: 0 }}>
                                        {URGENCY[doc.urgency]?.label ?? doc.urgency}
                                    </Tag>
                                )}
                            </div>
                            <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-gray-500'} mt-0.5`}>
                                Người trình: <strong>{doc?.Creator?.fullName ?? '—'}</strong> •{' '}
                                {doc?.createdAt ? dayjs(doc.createdAt).format('DD/MM/YYYY HH:mm') : '—'}
                            </div>
                        </div>
                        <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                            Trạng thái:{' '}
                            <Tag color={isSigningAction ? 'purple' : 'blue'} style={{ margin: 0 }}>
                                {TRANSLATED_STATUS_MAP[doc?.status ?? ''] ?? doc?.status ?? '—'}
                            </Tag>
                        </div>
                    </div>

                    <div style={{ padding: 24 }}>
                        <Typography.Title level={4} style={{ marginTop: 0 }}>
                            {doc?.title ?? '—'}
                        </Typography.Title>

                        <Divider />

                        <div className="grid" style={{ gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: 16 }}>
                            {/* ─── Signature upload / management ─── */}
                            <Card title="Chữ ký cá nhân" variant="outlined" style={{ borderRadius: 14 }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    {mySignatureSrc ? (
                                        <div style={{
                                            textAlign: 'center',
                                            background: '#fff',
                                            backgroundImage: 'radial-gradient(#e5e7eb 0.5px, transparent 0.5px), radial-gradient(#e5e7eb 0.5px, #fff 0.5px)',
                                            backgroundSize: '15px 15px',
                                            padding: '16px',
                                            borderRadius: 12,
                                            border: '1px solid #e2e8f0',
                                            position: 'relative',
                                            overflow: 'hidden'
                                        }}>
                                            {/* Text background simulation */}
                                            <div style={{
                                                position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                                                opacity: 0.1,
                                                fontSize: 9, lineHeight: '11px', textAlign: 'left', pointerEvents: 'none',
                                                color: '#64748b'
                                            }}>
                                                {Array(10).fill("Văn bản mẫu để kiểm tra độ trong suốt của chữ ký. ").join("\n")}
                                            </div>
                                            <img
                                                src={mySignatureSrc}
                                                alt="Chữ ký của bạn"
                                                style={{
                                                    maxHeight: 80, objectFit: 'contain', position: 'relative', zIndex: 1,
                                                    mixBlendMode: 'multiply',
                                                    filter: 'none'
                                                }}
                                            />
                                            <div style={{
                                                marginTop: 6, fontSize: 10,
                                                color: '#64748b',
                                                fontWeight: 500, position: 'relative', zIndex: 1
                                            }}>
                                                ✨ Xem trước (Đã khử nền)
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="text-xs text-orange-500" style={{ padding: '8px 0' }}>
                                            ⚠️ Bạn chưa tải ảnh chữ ký. Hãy tải lên trước khi ký số.
                                        </div>
                                    )}
                                    <Upload
                                        accept=".jpg,.jpeg,.png,.webp"
                                        showUploadList={false}
                                        beforeUpload={(file) => handleUploadSignature(file)}
                                    >
                                        <Button
                                            type="primary"
                                            icon={uploadingSignature ? <LoadingOutlined /> : <UploadOutlined />}
                                            loading={uploadingSignature}
                                            block
                                            style={{ background: '#4f46e5', borderColor: '#4f46e5' }}
                                        >
                                            {mySignatureSrc ? 'Cập nhật ảnh chữ ký' : 'Tải lên ảnh chữ ký (JPG/PNG/WEBP)'}
                                        </Button>
                                    </Upload>

                                    <Divider style={{ margin: '6px 0' }} />

                                    <Typography.Text strong>Luồng ký số CA thực tế</Typography.Text>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                        Ảnh chữ ký chỉ dùng cho luồng test đặt dấu trên PDF. Luồng CA thật dùng phiên ký số độc lập.
                                    </Typography.Text>

                                    <Select
                                        value={selectedProvider || undefined}
                                        onChange={setSelectedProvider}
                                        placeholder="Chọn nhà cung cấp ký số"
                                        style={{ width: '100%' }}
                                        options={providers.map((p) => ({
                                            value: p.code,
                                            label: `${p.name || p.label || p.code} (${p.code})`,
                                        }))}
                                    />

                                    <Space wrap>
                                        <Button
                                            type="primary"
                                            loading={startingProviderSigning}
                                            onClick={handleStartProviderSigning}
                                            style={{ background: '#0ea5e9', borderColor: '#0ea5e9' }}
                                        >
                                            Mở phần mềm ký số
                                        </Button>
                                        <Button
                                            onClick={handleRefreshProviderSession}
                                            disabled={!providerSessionId}
                                        >
                                            Kiểm tra phiên ký
                                        </Button>
                                        <Button
                                            onClick={handleCompleteProviderSession}
                                            disabled={!providerSessionId || providerSessionStatus === 'success'}
                                            loading={confirmingProviderSession}
                                        >
                                            Tôi đã ký xong trên phần mềm
                                        </Button>
                                    </Space>

                                    {providerSessionId && (
                                        <Space direction="vertical" size={4} style={{ width: '100%' }}>
                                            <Typography.Text style={{ fontSize: 12 }}>
                                                Mã phiên: {providerSessionId}
                                            </Typography.Text>
                                            {providerSigningUrl && (
                                                <Typography.Text style={{ fontSize: 12 }} type="secondary" ellipsis>
                                                    Link ký: {providerSigningUrl}
                                                </Typography.Text>
                                            )}
                                            <Space wrap>
                                                <Tag color={providerSessionStatus === 'success' ? 'green' : (providerSessionStatus === 'failed' ? 'red' : 'orange')}>
                                                    Trạng thái phiên: {providerSessionStatus === 'success' ? 'Thành công' : (providerSessionStatus === 'failed' ? 'Lỗi' : 'Đang chờ')}
                                                </Tag>
                                                {providerRequireFinalizeSession && <Tag color="blue">Yêu cầu xác nhận phiên trước khi finalize</Tag>}
                                            </Space>
                                        </Space>
                                    )}
                                </div>
                            </Card>

                            {/* ─── PDF attachment list with sign status ─── */}
                            <Card
                                title={
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span>{`File PDF đính kèm (${signedCount}/${totalPdfCount} đã đặt chữ ký)`}</span>
                                    </div>
                                }
                                variant="outlined"
                                style={{ borderRadius: 14 }}
                            >
                                <div className="space-y-2">
                                    {(coordsData?.attachments ?? []).map((a) => {
                                        const isConfirmed = a.isConfirmed;
                                        const mySig = coordsData?.signatures?.find(s => s.attachmentId === a.id && s.isCurrentUser);
                                        const hasDraft = !!mySig;

                                        return (
                                            <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 10,
                                                        padding: '10px 12px',
                                                        borderRadius: 12,
                                                        border: `1px solid ${isConfirmed ? 'rgba(20,184,166,0.30)' : (darkMode ? 'rgba(51,65,85,1)' : 'rgba(226,232,240,0.9)')}`,
                                                        background: isConfirmed ? 'rgba(20,184,166,1)' : (darkMode ? 'rgba(30,41,59,0.5)' : 'rgba(248,250,252,0.8)'),
                                                    }}
                                                >
                                                    <div style={{ width: 36, height: 36, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isConfirmed ? '#fff' : 'rgba(79,70,229,0.10)', border: '1px solid rgba(79,70,229,0.18)' }}>
                                                        <FileProtectOutlined style={{ color: isConfirmed ? '#14b8a6' : '#4f46e5' }} />
                                                    </div>
                                                    <div className="flex-1" style={{ minWidth: 0 }}>
                                                        <div className="text-sm font-semibold truncate" style={{ color: isConfirmed ? '#fff' : (darkMode ? '#f8fafc' : 'inherit') }}>{a.fileName}</div>
                                                        <div className="text-xs" style={{ color: isConfirmed ? 'rgba(255,255,255,0.8)' : (darkMode ? '#94a3b8' : '#64748b') }}>PDF</div>
                                                    </div>
                                                    {isConfirmed && (
                                                        <CheckCircleFilled style={{ color: '#fff', fontSize: 18 }} />
                                                    )}
                                                    {isSigningAction && !isFinalized && pendingApproval && (
                                                        <Space>
                                                            {!isConfirmed && hasDraft && (doc?.status !== 'rejected' || editedAttachmentIds.has(a.id)) && (
                                                                <Button
                                                                    size="small"
                                                                    type="primary"
                                                                    loading={confirmingMap[a.id]}
                                                                    onClick={() => handleConfirmSign(a.id)}
                                                                    style={{ background: '#14b8a6', borderColor: '#14b8a6' }}
                                                                >
                                                                    Xác nhận ký
                                                                </Button>
                                                            )}
                                                            <Button
                                                                size="small"
                                                                disabled={isConfirmed}
                                                                style={{
                                                                    color: isConfirmed ? '#fff' : '#4f46e5',
                                                                    borderColor: isConfirmed ? 'rgba(255,255,255,0.6)' : '#4f46e5',
                                                                    fontWeight: 500
                                                                }}
                                                                onClick={() => {
                                                                    if (isDelegateConfirm) {
                                                                        message.warning('Bạn đang ở bước xác nhận ký hộ (không cần thao tác ký trên PDF).');
                                                                        return;
                                                                    }
                                                                    if (signatureError) {
                                                                        Modal.error({
                                                                            title: 'Lỗi tải chữ ký',
                                                                            content: 'Không thể tải thông tin chữ ký của bạn từ hệ thống. Vui lòng thử tải lại trang hoặc kiểm tra lại chữ ký tại mục "Hồ sơ cá nhân".',
                                                                            okText: 'Đã hiểu',
                                                                        });
                                                                        return;
                                                                    }
                                                                    if (!mySignatureUrl) {
                                                                        Modal.warning({
                                                                            title: 'Cần cập nhật chữ ký cá nhân',
                                                                            content: 'Bạn chưa tải ảnh chữ ký cá nhân lên hệ thống. Vui lòng vào mục "Hồ sơ cá nhân" để tải ảnh chữ ký (PNG/JPG) trước khi thực hiện ký duyệt.',
                                                                            okText: 'Đã hiểu',
                                                                        });
                                                                        return;
                                                                    }
                                                                    const att = attachments.find(x => x.id === a.id);
                                                                    setActiveFileToSign({ id: a.id, fileName: a.fileName, url: att?.url ?? '' });
                                                                }}
                                                            >
                                                                {isConfirmed ? 'Đã chốt' : (doc?.status === 'rejected' || hasDraft ? 'Chỉnh sửa' : 'Xem & Ký')}
                                                            </Button>
                                                        </Space>
                                                    )}
                                                </div>
                                                {!isConfirmed && doc?.status === 'rejected' && doc?.rejectionReason && (
                                                    <div style={{ marginLeft: 50, padding: 8, background: '#fee2e2', borderRadius: 8, color: '#991b1b', fontSize: 13, border: '1px solid #fecaca' }}>
                                                        <strong>Lý do từ chối:</strong> {doc.rejectionReason}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                    {!coordsData?.attachments?.length && <div className="text-xs text-gray-500">Chưa có file PDF.</div>}
                                </div>
                            </Card>
                        </div>

                        {/* ─── History log ─── */}
                        <Divider />
                        <div className="grid" style={{ gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)', gap: 16 }}>
                            <Card title="Lịch sử ký" variant="outlined" style={{ borderRadius: 14 }}>
                                {!allSignatures.length ? (
                                    <div className="text-xs text-gray-500">Chưa có chữ ký nào.</div>
                                ) : (
                                    <div className="space-y-2">
                                        {allSignatures.map((s, idx) => (
                                            <div
                                                key={`${s.id}-${idx}`}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    padding: '10px 12px',
                                                    borderRadius: 12,
                                                    background: s.isHistorical ? 'rgba(244,63,94,0.05)' : 'rgba(20,184,166,0.08)',
                                                    border: s.isHistorical ? '1px solid rgba(244,63,94,0.1)' : '1px solid rgba(20,184,166,0.20)',
                                                }}
                                            >
                                                <div>
                                                    <div className="text-sm font-semibold">
                                                        {s.signerName} — file #{s.attachmentId} — trang {s.page}
                                                    </div>
                                                    <div className="text-xs text-gray-500">
                                                        x={s.xPercent?.toFixed(3)}, y={s.yPercent?.toFixed(3)}{' '}
                                                        • {s.signedAt ? dayjs(s.signedAt).format('HH:mm DD/MM/YYYY') : '—'}
                                                    </div>
                                                </div>
                                                <Tag color={s.isHistorical ? 'default' : (s.isConfirmed ? 'teal' : 'orange')} style={{ margin: 0 }}>
                                                    {s.isHistorical ? 'Lịch sử' : (s.isDraft && !s.isConfirmed ? 'Cần chỉnh sửa' : (s.signatureType === 'INITIAL' ? 'Ký nháy' : 'Ký nội bộ'))}
                                                </Tag>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>

                            <Card title="Hoạt động" variant="outlined" style={{ borderRadius: 14 }}>
                                <Timeline
                                    items={activityItems.map((item: any) => ({
                                        color: item.color,
                                        children: (
                                            <div className="text-xs" style={{ fontFamily: 'var(--font)' }}>
                                                <div className="font-medium">{item.title}</div>
                                                <div className="text-gray-400" style={{ fontFamily: 'var(--font)' }}>
                                                    {item.desc}
                                                </div>
                                                <div style={{ color: 'var(--gray-400)', fontSize: 10, marginTop: 2 }}>
                                                    {item.time ? dayjs(item.time).format('HH:mm DD/MM/YYYY') : ''}
                                                </div>
                                            </div>
                                        ),
                                    }))}
                                />
                            </Card>
                        </div>
                    </div>
                </div>
            </Spin>

            <Drawer
                title={
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <RobotOutlined style={{ color: '#4f46e5', fontSize: 20 }} />
                        Tóm tắt AI
                    </span>
                }
                placement="right"
                onClose={() => setSummaryVisible(false)}
                open={summaryVisible}
                width={isMobile ? '90%' : 420}
                styles={{ body: { padding: 20 } }}
            >
                {isSummarizing ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Spin />
                        <span>Đang tóm tắt...</span>
                    </div>
                ) : (
                    <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                        {docSummary || 'Chưa có dữ liệu tóm tắt.'}
                    </div>
                )}
            </Drawer>

            <PDFSigningModal
                open={!!activeFileToSign}
                onClose={() => { setActiveFileToSign(null); }}
                attachment={activeFileToSign}
                signerName={signerName}
                mySignatureUrl={mySignatureUrl}
                initialStamps={initialStamps}
                draftSignatures={activeDraftSignatures}
                onSaveDraft={handleSaveDraft}
                onReject={handleSendBack}
                onDelegate={handleDelegateInModal}
                delegateCandidates={delegateCandidates.map((u) => ({
                    id: u.id,
                    fullName: u.fullName,
                    roleName: u.Role?.name,
                }))}
                allowReject={allowReject}
                allowDelegate={allowDelegate}
            />

            <Modal
                open={rejectOpen}
                title={activeRejectAttachmentId ? "Từ chối tệp đính kèm này" : "Từ chối và gửi lại văn bản"}
                onCancel={() => {
                    if (submittingReject) return;
                    setRejectOpen(false);
                }}
                onOk={handleRejectSubmit}
                okText="Xác nhận từ chối"
                okButtonProps={{ danger: true, loading: submittingReject, block: isMobile }}
                cancelText="Hủy"
                cancelButtonProps={{ block: isMobile }}
                destroyOnHidden
                width={isMobile ? 'calc(100vw - 24px)' : (isTablet ? 720 : 520)}
            >
                <Typography.Text type="secondary">
                    {activeRejectAttachmentId
                        ? "Tệp đính kèm này sẽ được trả lại bước trước đó để sửa đổi. Các tệp khác đã ký vẫn được giữ nguyên."
                        : "Văn bản sẽ được gửi lại về bước đã được cấu hình trước đó trong quy trình."}
                </Typography.Text>
                <Input.TextArea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    rows={4}
                    maxLength={500}
                    placeholder="Nhập lý do từ chối..."
                    style={{ marginTop: 12 }}
                />
            </Modal>

            <Modal
                open={delegateOpen}
                title="Chọn người ký hộ"
                onCancel={() => {
                    if (submittingDelegate) return;
                    setDelegateOpen(false);
                }}
                onOk={handleDelegateSubmit}
                okText="Chuyển ký hộ"
                okButtonProps={{ loading: submittingDelegate, block: isMobile }}
                cancelText="Hủy"
                cancelButtonProps={{ block: isMobile }}
                destroyOnHidden
                width={isMobile ? 'calc(100vw - 24px)' : (isTablet ? 720 : 520)}
            >
                <Typography.Text type="secondary">
                    Chỉ được chuyển cho người cùng vai trò trong cùng đơn vị. Hành động này sẽ chuyển toàn bộ quyền ký văn bản ở bước hiện tại cho người được chọn.
                </Typography.Text>
                <Select
                    style={{ width: '100%', marginTop: 12 }}
                    placeholder="Chọn người nhận ký hộ"
                    value={delegateUserId}
                    onChange={(val) => setDelegateUserId(val)}
                    options={(delegateCandidates ?? []).map((u) => ({
                        value: u.id,
                        label: `${u.fullName}${u.Role?.name ? ` (${u.Role?.name})` : ''}`,
                    }))}
                    showSearch
                    optionFilterProp="label"
                />
            </Modal>
        </Layout>
    );
}
