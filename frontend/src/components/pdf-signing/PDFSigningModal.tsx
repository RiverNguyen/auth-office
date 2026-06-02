import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    CloseOutlined,
    DeleteOutlined,
    FileProtectOutlined,
    FastBackwardOutlined,
    FastForwardOutlined,
    LeftOutlined,
    RightOutlined,
    ZoomInOutlined,
    ZoomOutOutlined,
    CheckCircleOutlined,
    LoadingOutlined,
    MenuFoldOutlined,
    MenuUnfoldOutlined,
} from '@ant-design/icons';
import { useUIStore } from '@/store/uiStore';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Modal, Button, Space, Typography, Divider, message, Spin, Tag, Segmented, Collapse, Input, Select, Dropdown } from 'antd';
import { Document, Page, pdfjs } from 'react-pdf';
import apiClient from '../../services/apiClient';
import Draggable from 'react-draggable';
// Worker phải trỏ tới file thật trong pdfjs-dist; dùng /pdf.worker.min.mjs tĩnh sẽ 404 (Vite trả index.html → MIME text/html).
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfAttachmentLite, SignedStampLite, SigningCoords, SignatureZone } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Props = {
    open: boolean;
    onClose: () => void;
    attachment: PdfAttachmentLite | null;
    signerName: string;
    signerSequence?: number;
    /** URL ảnh chữ ký cá nhân thật của user. Dùng để hiển thị trong Sidebar chọn chữ ký. */
    mySignatureUrl?: string | null;
    /** Callback khi user bấm "Hoàn thành" — FE gọi save-draft API với danh sách tọa độ. */
    onSaveDraft?: (attachmentId: number, coords: { page: number; x: number; y: number; w: number; h: number; type: 'INTERNAL' | 'INITIAL' }[]) => Promise<void>;
    /** @deprecated Dùng onSaveDraft thay thế. Giữ nguyên để tương thích với demo mock. */
    onSign?: (payload: { attachmentId: number; coords: SigningCoords & { type: 'INTERNAL' | 'INITIAL' } }) => Promise<SignedStampLite>;
    initialStamps?: SignedStampLite[];
    draftSignatures?: SignedStampLite[];
    onReject?: (reason: string, attachmentId?: number) => Promise<void>;
    onDelegate?: (toUserId: number) => Promise<void>;
    delegateCandidates?: { id: number; fullName: string; roleName?: string }[];
    allowReject?: boolean;
    allowDelegate?: boolean;
    /** Chỉ cho phép đặt chữ ký nháy (ẩn ký nội bộ / CA). */
    initialSignOnly?: boolean;
};

const INTERNAL_BOX_PX = { w: 180, h: 72 };
const INITIAL_BOX_PX = { w: 100, h: 48 };
const DEFAULT_COORDS = { x: 0.72, y: 0.78 };
const MOBILE_MAX = '(max-width: 768px)';
const TABLET_MAX = '(max-width: 1024px)';
const DESKTOP_NARROW_MAX = '(max-width: 1280px)';
const SIGNATURE_TEMPLATES = [
    { id: 'sign_1', name: 'Mẫu chữ ký 1', url: '/mock/sign_test.png' },
    { id: 'sign_2', name: 'Mẫu chữ ký 2', url: '/mock/sign_test_2.png' },
] as const;

function clamp(n: number, min: number, max: number) {
    return Math.min(max, Math.max(min, n));
}

function isSignatureCenterInsideZone(
    zone: SignatureZone,
    sig: { page: number; x: number; y: number; w?: number; h?: number },
): boolean {
    if (sig.page !== zone.page) return false;
    const w = sig.w ?? 0.12;
    const h = sig.h ?? 0.07;
    const cx = sig.x + w / 2;
    const cy = sig.y + h / 2;
    return (
        cx >= zone.xPercent
        && cx <= zone.xPercent + zone.wPercent
        && cy >= zone.yPercent
        && cy <= zone.yPercent + zone.hPercent
    );
}

function pickFirstUnoccupiedZone(
    zones: SignatureZone[],
    signatures: { page: number; x: number; y: number; w?: number; h?: number }[],
    preferType?: 'INTERNAL' | 'INITIAL'
): SignatureZone | null {
    if (!zones.length) return null;
    const sorted = [...zones].sort((a, b) => a.page - b.page || a.xPercent - b.xPercent);
    const unoccupied = sorted.filter((z) => !signatures.some((s) => isSignatureCenterInsideZone(z, s)));
    
    if (unoccupied.length === 0) return null;

    if (preferType === 'INITIAL') {
        return unoccupied.find(z => z.assigneeName?.includes('Ký nháy')) ?? unoccupied[0];
    }
    
    return unoccupied.find(z => z.assigneeName?.startsWith('Vùng ký')) ?? unoccupied[0];
}

const MemoPdfPage = memo(function MemoPdfPage({ pageNumber, width }: { pageNumber: number; width: number }) {
    return (
        <Page
            pageNumber={pageNumber}
            width={width}
            renderTextLayer={false}
            renderAnnotationLayer={false}
        />
    );
});

// Removed unused OverlayProps

const SignatureOverlay = memo(function SignatureOverlay({
    id,
    boxPos,
    boxSize,
    src,
    type,
    onDrag,
    onStop,
    onRemove,
    parentRef,
    isReadOnly = false,
    onClick,
}: {
    id: string;
    boxPos: { x: number; y: number };
    boxSize: { w: number; h: number };
    src: string;
    type: 'INTERNAL' | 'INITIAL';
    onDrag: (x: number, y: number) => void;
    onStop: (x: number, y: number) => void;
    onRemove: (id: string) => void;
    parentRef: React.RefObject<HTMLDivElement | null>;
    isReadOnly?: boolean;
    onClick?: () => void;
}) {
    const nodeRef = useRef(null);
    const baseSize = type === 'INTERNAL' ? INTERNAL_BOX_PX : INITIAL_BOX_PX;
    const size = boxSize;
    const scale = baseSize.w ? (size.w / baseSize.w) : 1;
    const isInternal = type === 'INTERNAL';

    // eslint-disable-next-line no-console
    console.log(`[SignatureOverlay] Render sig:${id} src:${src.substring(0, 50)}... type:${type} isReadOnly:${isReadOnly}`);

    return (
        <Draggable
            nodeRef={nodeRef}
            bounds="parent"
            position={boxPos}
            disabled={isReadOnly}
            onDrag={(_, data) => {
                const pageEl = parentRef.current;
                if (!pageEl) return;
                const maxX = Math.max(0, pageEl.clientWidth - size.w);
                const maxY = Math.max(0, pageEl.clientHeight - size.h);
                onDrag(clamp(data.x, 0, maxX), clamp(data.y, 0, maxY));
            }}
            onStop={(_, data) => {
                onStop(data.x, data.y);
            }}
        >
            <div
                ref={nodeRef}
                style={{
                    width: size.w,
                    height: size.h,
                    borderRadius: isInternal ? (10 * scale) : (8 * scale),
                    cursor: 'move',
                    zIndex: 5,
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    overflow: 'visible',
                    border: `${2 * scale}px solid ${isInternal ? 'rgba(20,184,166,0.85)' : 'rgba(99,102,241,0.7)'}`,
                    boxShadow: isInternal ? `0 ${10 * scale}px ${25 * scale}px rgba(20,184,166,0.22)` : `0 ${6 * scale}px ${16 * scale}px rgba(99,102,241,0.12)`,
                    background: 'transparent',
                    transition: 'all 0.2s',
                    opacity: isReadOnly ? 0.8 : 1,
                    filter: isReadOnly ? 'grayscale(100%)' : 'none',
                }}
                onClick={(e) => { e.stopPropagation(); onClick?.(); }}
            >
                {/* Labels */}
                <div
                    style={{
                        position: 'absolute',
                        top: -24 * scale,
                        left: 0,
                        padding: `${2 * scale}px ${8 * scale}px`,
                        background: isInternal ? '#14b8a6' : '#6366f1',
                        color: 'white',
                        fontSize: 10 * scale,
                        fontWeight: 700,
                        borderRadius: `${4 * scale}px ${4 * scale}px 0 0`,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                        pointerEvents: 'none',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4 * scale
                    }}
                >
                    {isInternal ? 'Ký nội bộ' : 'Ký nháy'}
                    {isReadOnly && <span style={{ opacity: 0.7, fontSize: 8 * scale }}>• ĐÃ KÝ</span>}
                </div>

                {!isReadOnly && (
                    <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                            e.stopPropagation();
                            onRemove(id);
                        }}
                        style={{
                            position: 'absolute',
                            top: -10 * scale,
                            right: -10 * scale,
                            width: 20 * scale,
                            height: 20 * scale,
                            borderRadius: '50%',
                            border: 'none',
                            background: '#ef4444',
                            color: 'white',
                            fontSize: 12 * scale,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            zIndex: 10,
                            boxShadow: '0 2px 8px rgba(239, 68, 68, 0.3)',
                        }}
                        aria-label="Tắt chữ ký"
                    >
                        ×
                    </button>
                )}
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <img
                        src={src}
                        alt="Chữ ký"
                        draggable={false}
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'fill',
                            mixBlendMode: 'multiply',
                            filter: isInternal ? 'drop-shadow(0 2px 4px rgba(20,184,166,0.2))' : 'none',
                        }}
                    />
                </div>
            </div>
        </Draggable>
    );
});

export default function PDFSigningModal({
    open,
    onClose,
    attachment,
    signerName,
    mySignatureUrl,
    onSaveDraft,
    initialStamps,
    draftSignatures,
    onReject,
    onDelegate,
    delegateCandidates,
    allowReject = false,
    allowDelegate = false,
    signerSequence,
    initialSignOnly = false,
}: Props) {
    const { darkMode } = useUIStore();
    const active = attachment;

    const isMobile = useMediaQuery(MOBILE_MAX);
    const isTablet = useMediaQuery(TABLET_MAX);
    const isDesktopNarrow = useMediaQuery(DESKTOP_NARROW_MAX);
    const isCompact = isMobile || isTablet || isDesktopNarrow;
    const isSidebarCompact = isMobile || isTablet;
    const sidebarWidth = isSidebarCompact
        ? (isMobile ? 240 : 260)
        : (isDesktopNarrow ? 320 : 360);

    const [modal, contextHolder] = Modal.useModal();

    const [numPages, setNumPages] = useState<number>(0);
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [pdfObjectUrl, setPdfObjectUrl] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1.25);
    const [processing, setProcessing] = useState(false);
    const [pageFitWidth, setPageFitWidth] = useState<number>(860);
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedSignatureId, setSelectedSignatureId] = useState<string | null>(null);
    const [signatureType, setSignatureType] = useState<'INTERNAL' | 'INITIAL'>(
        initialSignOnly ? 'INITIAL' : 'INTERNAL',
    );
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => isSidebarCompact);
    useEffect(() => {
        if (isSidebarCompact) setSidebarCollapsed(true);
    }, [isSidebarCompact]);
    useEffect(() => {
        if (initialSignOnly) setSignatureType('INITIAL');
    }, [initialSignOnly, open]);

    const apiBase = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_API_URL || '';
    const uploadBase = apiBase
        .replace(/\/api\/v1\/?$/i, '')
        .replace(/\/api\/?$/i, '')
        .replace(/\/$/i, '');

    const pdfOptions = useMemo(() => ({
        cMapUrl: 'https://unpkg.com/pdfjs-dist@4.4.168/cmaps/',
        cMapPacked: true,
    }), []);

    const handlePdfLoadSuccess = useCallback(({ numPages: n }: { numPages: number }) => {
        // eslint-disable-next-line no-console
        console.log(`[PDFSigningModal] PDF loaded successfully. Total pages: ${n}`);
        setNumPages(n);
    }, []);

    const handlePdfLoadError = useCallback((err: Error) => {
        // eslint-disable-next-line no-console
        console.error('[PDFSigningModal] Failed to load PDF', {
            url: active?.url,
            pdfjsWorkerSrc: pdfjs.GlobalWorkerOptions.workerSrc,
            err
        });
        message.error(`Lỗi tải tệp PDF: ${err.message}`);
    }, [active?.url]);

    const mySignatureSrc = useMemo(() => {
        if (!mySignatureUrl) return null;
        if (mySignatureUrl.startsWith('http') || mySignatureUrl.startsWith('blob:') || mySignatureUrl.startsWith('data:')) {
            return mySignatureUrl;
        }
        return `${uploadBase}${mySignatureUrl}`;
    }, [mySignatureUrl, uploadBase]);

    const [signatures, setSignatures] = useState<(SigningCoords & { id: string; src: string; type: 'INTERNAL' | 'INITIAL' })[]>([]);
    const [dirty, setDirty] = useState(false);
    const [stamps, setStamps] = useState<SignedStampLite[]>(initialStamps || []);
    const [pageInput, setPageInput] = useState<string>(String(currentPage));
    const [rejectOpen, setRejectOpen] = useState(false);
    const [delegateOpen, setDelegateOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [delegateUserId, setDelegateUserId] = useState<number | undefined>(undefined);
    const [submittingReject, setSubmittingReject] = useState(false);
    const [submittingDelegate, setSubmittingDelegate] = useState(false);
    const [availableZones, setAvailableZones] = useState<SignatureZone[]>([]);

    const pdfObjectUrlRef = useRef<string | null>(null);
    const objectUrlCacheRef = useRef<Map<number, string>>(new Map());
    const pageAspectRatioRef = useRef<number>(1.414); // A4-ish default
    const pageHeightMapRef = useRef<Map<number, number>>(new Map());
    const viewerRef = useRef<HTMLDivElement | null>(null);
    const workspaceRef = useRef<HTMLDivElement | null>(null);
    const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
    const boxPx = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const dragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const currentPageRef = useRef(1);
    const [renderKey, setRenderKey] = useState(0);
    const hasAutoJumpedRef = useRef<number | null>(null); // Store attachmentId to track jump
    const activeStamps = useMemo(
        // initialStamps now only contains OTHER users stamps, so just filter by attachmentId
        () => stamps.filter((s) => s.attachmentId === (active?.id ?? -1)),
        [stamps, active?.id]
    );
    const currentSignatures = useMemo(() => signatures.filter(s => s.page === currentPage), [signatures, currentPage]);
    const visiblePages = useMemo(() => {
        const start = Math.max(1, currentPage - 3);
        const end = Math.min(numPages, currentPage + 3);
        const set = new Set<number>();
        for (let p = start; p <= end; p++) set.add(p);
        return set;
    }, [currentPage, numPages]);

    useEffect(() => {
        currentPageRef.current = currentPage;
        setPageInput(String(currentPage));
    }, [currentPage]);

    // When open+draftSignature changes, populate editable state
    useEffect(() => {
        if (!open) {
            setSignatures([]);
            setDirty(false);
            hasAutoJumpedRef.current = null;
            return;
        }

        // Sync read-only stamps
        if (initialStamps) {
            setStamps(initialStamps);
        }

        // Load user's own drafts into editable overlay
        if (draftSignatures && draftSignatures.length > 0 && mySignatureSrc) {
            setSignatures(draftSignatures.map(ds => ({
                id: ds.id,
                page: ds.page,
                x: ds.x,
                y: ds.y,
                w: ds.w,
                h: ds.h,
                type: ds.type as 'INTERNAL' | 'INITIAL',
                src: mySignatureSrc,
            })));
            setSelectedSignatureId(draftSignatures[0].id);
            setSignatureType(draftSignatures[0].type);
        } else if (!draftSignatures || draftSignatures.length === 0) {
            // First time signing or draft was cleared
            setSignatures([]);
            setSelectedSignatureId(null);
        }
    }, [open, draftSignatures, initialStamps, mySignatureUrl, active?.id]); // Added active?.id to ensure refresh on file change

    // Monitor signatures state changes
    useEffect(() => {
    }, [signatures]);

    // Auto-jump: once PDF is loaded (numPages > 0) and we have a draft, jump once per open session
    useEffect(() => {
        if (!open || numPages === 0) return;
        if (signatures.length === 0) return;
        // Only jump once per file opening
        if (hasAutoJumpedRef.current === active?.id) return;
        hasAutoJumpedRef.current = active?.id ?? null;
        const targetPage = signatures[0].page;
        if (targetPage >= 1 && targetPage <= numPages) {
            setTimeout(() => goToPage(targetPage), 150);
        }
    }, [open, numPages, signatures, active?.id]);

    const recomputePageFitWidth = useCallback(() => {
        const el = viewerRef.current;
        if (!el) return;
        // viewer has 10px padding, keep safety margin for scrollbar
        const w = Math.floor(el.clientWidth - 32);
        setPageFitWidth(Math.max(isSidebarCompact ? 240 : 360, Math.min(1180, w)));
    }, [isSidebarCompact]);

    useEffect(() => {
        if (!open) return;
        const el = viewerRef.current;
        if (!el) return;

        recomputePageFitWidth();
        const ro = new ResizeObserver(() => recomputePageFitWidth());
        ro.observe(el);
        return () => ro.disconnect();
    }, [open, recomputePageFitWidth]);

    useEffect(() => {
        if (!open) return;
        // Re-fit width after switching attachment/role or sidebar transition
        recomputePageFitWidth();
        const t1 = window.setTimeout(recomputePageFitWidth, 80);
        const t2 = window.setTimeout(recomputePageFitWidth, 360);
        return () => {
            window.clearTimeout(t1);
            window.clearTimeout(t2);
        };
    }, [open, active?.id, sidebarCollapsed, isSidebarCompact, recomputePageFitWidth]);

    useEffect(() => {
        if (!open || !active?.url) return;

        const controller = new AbortController();
        let alive = true;

        (async () => {
            setLoadingPdf(true);
            setPdfObjectUrl(null);
            try {
                // cache by attachmentId so switching back is instant
                if (active.id && objectUrlCacheRef.current.has(active.id)) {
                    const cached = objectUrlCacheRef.current.get(active.id)!;
                    if (!alive) return;
                    setPdfObjectUrl(cached);
                    return;
                }

                // Chuyển từ fetch sang apiClient để tự động kèm Token Authorization và hỗ trợ proxy
                const resp = await apiClient.get(active.url, { 
                    responseType: 'blob',
                    signal: controller.signal 
                });
                const blob = resp.data;

                // Kiểm tra nếu là HTML (thường là lỗi 404/500 trả về trang index.html từ Nginx)
                if (blob.type === 'text/html') {
                    console.error('[PDFSigningModal] Received HTML instead of PDF. Path may be invalid or file is missing.');
                    // eslint-disable-next-line @typescript-eslint/no-throw-literal
                    throw { name: 'InvalidFormat', message: 'Tệp không hợp lệ hoặc không tồn tại (HTML)' };
                }

                const nextUrl = URL.createObjectURL(blob);
                if (pdfObjectUrlRef.current) URL.revokeObjectURL(pdfObjectUrlRef.current);
                pdfObjectUrlRef.current = nextUrl;
                if (active.id) objectUrlCacheRef.current.set(active.id, nextUrl);

                if (!alive) return;
                setPdfObjectUrl(nextUrl);
            } catch (err) {
                if ((err as any)?.name === 'AbortError') return;
                if (alive) message.error('Không thể tải PDF (blob)');
            } finally {
                if (alive) setLoadingPdf(false);
            }
        })();

        return () => {
            alive = false;
            controller.abort();
        };
    }, [open, active?.url]);

    useEffect(() => {
        // Reset dragging signature and selection ONLY when opening — but be careful not to overwrite the draft loading
        if (!open) return;
        setPageInput(String(1));
        setCurrentPage(1);
    }, [open, active?.id]);

    useEffect(() => {
        if (!open) return;
        setNumPages(1);
        setZoom(1);
        setProcessing(false);
        setCurrentPage(1);
        setDirty(false);
        setStamps(initialStamps || []);
        boxPx.current = { x: 0, y: 0 };
        setPdfObjectUrl(null);
        
        // Load signature zones from attachment
        if (active?.signatureZones) {
            try {
                let zonesArray: any[] = [];
                
                // Handle both JSON string and array object
                if (typeof active.signatureZones === 'string') {
                    zonesArray = JSON.parse(active.signatureZones);
                } else if (Array.isArray(active.signatureZones)) {
                    zonesArray = active.signatureZones;
                }
                
                if (Array.isArray(zonesArray) && zonesArray.length > 0) {
                    let zones = zonesArray.map((zone: any, idx: number) => ({
                        id: zone.id || `zone-${idx}`,
                        page: zone.page || 1,
                        xPercent: zone.xPercent ?? 0,
                        yPercent: zone.yPercent ?? 0,
                        wPercent: zone.wPercent ?? 0.2,
                        hPercent: zone.hPercent ?? 0.1,
                        assigneeName: zone.assigneeName,
                    }));

                    // Sequence-based filtering: only show zones matching current signer's sequence
                    if (signerSequence !== undefined && signerSequence !== null) {
                        const seqStr = String(signerSequence);
                        zones = zones.filter(z => {
                            const name = z.assigneeName || '';
                            const match = name.match(/\d+/);
                            
                            // If it's a "Ký nháy" type zone
                            if (name.includes('Ký nháy')) {
                                if (match) {
                                    return match[0] === seqStr;
                                } else {
                                    // "Ký nháy" without number is treated as sequence 1
                                    return seqStr === '1';
                                }
                            }
                            
                            // For "Ký nội bộ" or others without numbers, keep them available for now
                            // as they might be for the final signer or any signer depending on config.
                            if (!match) return true;
                            
                            return match[0] === seqStr;
                        });
                    }

                    setAvailableZones(zones);
                    
                    // Show info if multiple zones exist
                    if (zones.length > 1) {
                        const zonesByPage = zones.reduce((acc, z) => {
                            acc[z.page] = (acc[z.page] || 0) + 1;
                            return acc;
                        }, {} as Record<number, number>);
                        const pageList = Object.entries(zonesByPage)
                            .map(([page, count]) => `Trang ${page}: ${count} vùng`)
                            .join(', ');
                        message.info(`📌 File có ${zones.length} vùng ký sẵn. ${pageList}. Ấn chữ ký để tự động đặt vào vùng ký.`);
                    }
                } else {
                    setAvailableZones([]);
                }
            } catch (err) {
                console.error('Failed to parse signature zones:', err);
                setAvailableZones([]);
            }
        } else {
            setAvailableZones([]);
        }
    }, [open, attachment, initialStamps, active?.signatureZones]);

    useEffect(() => {
        if (!open) return;
        // cleanup cached object urls when modal closes
        return () => {
            objectUrlCacheRef.current.forEach((u) => URL.revokeObjectURL(u));
            objectUrlCacheRef.current.clear();
            pdfObjectUrlRef.current = null;
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        // when opening file: reset counters but avoid clearing signatures if we just loaded them
        if (!open) return;
        setNumPages(1);
        setCurrentPage(1);
        // setSignatures([]); // REMOVED: this was likely overwriting the draft
        setDirty(false);
        boxPx.current = { x: 0, y: 0 };
        dragPosRef.current = { x: 0, y: 0 };
        pageRefs.current = {};
        pageHeightMapRef.current.clear();
        viewerRef.current?.scrollTo({ top: 0 });
    }, [active?.id, open]);

    useEffect(() => {
        if (!open) return;
        // No longer need manual box sync, getBoxPx is used during render
    }, [open, zoom, currentPage, signatures, active?.id, numPages]);

    useEffect(() => {
        if (!open) return;
        const el = viewerRef.current;
        if (!el) return;

        const io = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((e) => e.isIntersecting)
                    .sort((a, b) => (b.intersectionRatio ?? 0) - (a.intersectionRatio ?? 0))[0];
                const target = visible?.target as HTMLElement | undefined;
                if (!target) return;
                const page = Number(target.dataset.page ?? 0);
                
                if (page && page !== currentPageRef.current) {
                    setCurrentPage(page);
                }
            },
            { root: el, threshold: [0, 0.2, 0.4, 0.6, 0.8, 1.0], rootMargin: '-10% 0px -10% 0px' }
        );

        const ro = new ResizeObserver((entries) => {
            for (const entry of entries) {
                if (entry.contentRect.width > 50) {
                    setRenderKey(prev => prev + 1);
                }
            }
        });

        Object.entries(pageRefs.current).forEach(([k, v]) => {
            if (v) {
                (v as HTMLElement).dataset.page = k;
                io.observe(v);
                ro.observe(v);
            }
        });

        return () => {
            io.disconnect();
            ro.disconnect();
        };
    }, [open, numPages, active?.id, currentPage, visiblePages]);

    const detectCurrentPageFromScroll = () => {
        const root = viewerRef.current;
        if (!root) return;

        const rootRect = root.getBoundingClientRect();
        const centerY = rootRect.top + rootRect.height / 2;
        let bestPage = 0;
        let bestDistance = Number.POSITIVE_INFINITY;

        Object.entries(pageRefs.current).forEach(([k, el]) => {
            if (!el) return;
            const node = el as HTMLElement;
            const r = node.getBoundingClientRect();
            // ignore entries fully outside quickly
            if (r.bottom < rootRect.top || r.top > rootRect.bottom) return;
            const pageCenter = r.top + r.height / 2;
            const dist = Math.abs(pageCenter - centerY);
            if (dist < bestDistance) {
                bestDistance = dist;
                bestPage = Number(k);
            }
        });

        if (bestPage && bestPage !== currentPageRef.current) {
            setCurrentPage(bestPage);
        }
    };

    const handleClose = () => {
        if (!dirty) return onClose();
        modal.confirm({
            title: 'Huỷ thao tác ký số?',
            content: 'Bạn đã thay đổi vị trí ký nhưng chưa xác nhận. Nếu thoát, bạn sẽ phải thao tác lại từ đầu.',
            okText: 'Thoát',
            okButtonProps: { danger: true },
            cancelText: 'Ở lại',
            onOk: onClose,
        });
    };



    const getBoxSize = (type: 'INTERNAL' | 'INITIAL') => {
        return type === 'INTERNAL' ? INTERNAL_BOX_PX : INITIAL_BOX_PX;
    };

    const handleDragStop = (id: string, xPx: number, yPx: number, pageNo: number) => {
        const pageEl = pageRefs.current[pageNo];
        if (!pageEl) return;
        const w = pageEl.clientWidth;
        const h = pageEl.clientHeight;
        if (!w || !h) return;

        const sig = signatures.find(s => s.id === id);
        if (!sig) return;

        const size = getBoxSize(sig.type);
        const xPercent = xPx / w;
        const yPercent = yPx / h;
        // Preserve the current signature size ratio (w/h are stored as relative ratios to page)
        // Fallback to "baseSize * zoom" if the signature is missing w/h data.
        const wPercent = typeof sig.w === 'number' ? sig.w : (size.w * zoom) / 860;
        const hPercent = typeof sig.h === 'number' ? sig.h : (size.h * zoom) / 1216;

        // eslint-disable-next-line no-console
        console.log(`[SignatureDragStop] id:${id} Page:${pageNo} x:${xPercent.toFixed(4)} y:${yPercent.toFixed(4)} w:${wPercent.toFixed(4)} h:${hPercent.toFixed(4)} (Top-Left)`);

        setSignatures(prev => prev.map(s => s.id === id ? {
            ...s,
            x: clamp(xPercent, 0, 1),
            y: clamp(yPercent, 0, 1),
            w: wPercent,
            h: hPercent,
        } : s));
        setSelectedSignatureId(id);
        setDirty(true);
    };

    const getSignatureBox = (sig: { x: number; y: number; w?: number; h?: number; page: number; type: 'INTERNAL' | 'INITIAL' }) => {
        const pageEl = pageRefs.current[sig.page];
        if (!pageEl) return { x: 0, y: 0, w: 0, h: 0 };
        const w = pageEl.clientWidth;
        const h = pageEl.clientHeight;

        // If page is not yet rendered correctly, hide the signature off-screen
        if (w < 50 || h < 50) return { x: -3000, y: -3000, w: 0, h: 0 };

        const baseSize = getBoxSize(sig.type);

        // If we have signature size ratios (w/h) stored, use them so the signature scales correctly
        // with responsive page size changes on mobile/tablet.
        const boxW = typeof sig.w === 'number' && typeof sig.h === 'number'
            ? sig.w * w
            : (baseSize.w * zoom) * (w / 860);

        const boxH = typeof sig.w === 'number' && typeof sig.h === 'number'
            ? sig.h * h
            : (baseSize.h * zoom) * (h / 1216);

        const maxX = Math.max(0, w - boxW);
        const maxY = Math.max(0, h - boxH);

        return {
            x: clamp(sig.x * w, 0, maxX),
            y: clamp(sig.y * h, 0, maxY),
            w: boxW,
            h: boxH,
        };
    };

    const handleClearAll = () => {
        setSignatures([]);
        setDirty(true);
        message.info('Đã xóa toàn bộ chữ ký của bạn khỏi tài liệu này');
    };


    const handleSign = async () => {
        if (!onSaveDraft || !active) return;
        setProcessing(true);
        try {
            const coordsInfo = signatures.map(s => {
                const size = getBoxSize(s.type);
                return {
                    page: s.page,
                    x: s.x,
                    y: s.y,
                    // If w/h are missing (shouldn't happen now), provide a safe calculated default
                    w: s.w || (size.w / 800), 
                    h: s.h || (size.h / 1100),
                    type: s.type
                };
            });

            // eslint-disable-next-line no-console
            console.log('[handleSign] Calling onSaveDraft with:', coordsInfo);
            await onSaveDraft(active.id, coordsInfo as any);

            onClose();
        } catch {
            message.error('Thao tác hoàn thất ký thất bại, vui lòng thử lại.');
        } finally {
            setProcessing(false);
        }
    };
    const handleReject = async () => {
        if (!onReject) return;
        const reason = rejectReason.trim();
        if (!reason) {
            message.warning('Vui lòng nhập lý do từ chối');
            return;
        }
        setSubmittingReject(true);
        try {
            await onReject(reason, active?.id);
            setRejectOpen(false);
            setRejectReason('');
        } finally {
            setSubmittingReject(false);
        }
    };
    const handleDelegate = async () => {
        if (!onDelegate) return;
        if (!delegateUserId) {
            message.warning('Vui lòng chọn người ký hộ');
            return;
        }
        setSubmittingDelegate(true);
        try {
            await onDelegate(delegateUserId);
            setDelegateOpen(false);
            setDelegateUserId(undefined);
        } finally {
            setSubmittingDelegate(false);
        }
    };
    const estimatedPageHeight = (width: number) => Math.floor(width * pageAspectRatioRef.current);

    function goToPage(targetPage: number) {
        const nextPage = clamp(targetPage, 1, numPages);
        setCurrentPage(nextPage);
        currentPageRef.current = nextPage;
        const root = viewerRef.current;
        if (!root) return;
        const pageEl = pageRefs.current[nextPage];
        if (pageEl) {
            root.scrollTo({ top: Math.max(0, pageEl.offsetTop - 8), behavior: 'smooth' });
            return;
        }
        const pageWidth = Math.floor(pageFitWidth * zoom);
        const roughPageHeight = pageHeightMapRef.current.get(nextPage) ?? estimatedPageHeight(pageWidth);
        root.scrollTo({ top: Math.max(0, (nextPage - 1) * (roughPageHeight + 16)), behavior: 'smooth' });
    }

    const zonePageJumpForAttachmentRef = useRef<number | null>(null);

    useEffect(() => {
        if (!open) {
            zonePageJumpForAttachmentRef.current = null;
            return;
        }
        const aid = active?.id;
        if (aid == null || numPages < 1 || availableZones.length === 0) return;
        const draftLen = draftSignatures?.length ?? 0;
        if (draftLen > 0) return;
        if (zonePageJumpForAttachmentRef.current === aid) return;
        zonePageJumpForAttachmentRef.current = aid;
        const p = Math.min(...availableZones.map((z) => z.page));
        if (p < 1 || p > numPages) return;
        const t = window.setTimeout(() => goToPage(p), 120);
        return () => window.clearTimeout(t);
    }, [open, active?.id, numPages, availableZones, draftSignatures]);

    const placeSignatureOnCurrentPage = (src: string) => {
        setSignatures((prev) => {
            const targetZone = pickFirstUnoccupiedZone(availableZones, prev, signatureType);
            const pageNo = targetZone?.page ?? currentPageRef.current;

            const pageEl = pageRefs.current[pageNo] ?? pageRefs.current[currentPageRef.current];
            const w = pageEl?.clientWidth || 860;
            const h = pageEl?.clientHeight || 1216;
            const baseSize = getBoxSize(signatureType);
            const sizePx = { w: baseSize.w * zoom, h: baseSize.h * zoom };
            const boxW = sizePx.w * (w / 860);
            const boxH = sizePx.h * (h / 1216);
            const wP = boxW / w;
            const hP = boxH / h;

            let x = clamp(DEFAULT_COORDS.x - (boxW / 2 / w), 0, 1);
            let y = clamp(DEFAULT_COORDS.y - (boxH / 2 / h), 0, 1);
            if (targetZone) {
                x = clamp(targetZone.xPercent + targetZone.wPercent / 2 - wP / 2, 0, 1);
                y = clamp(targetZone.yPercent + targetZone.hPercent / 2 - hP / 2, 0, 1);
            }

            const next = [...prev];
            const newId = `sig-${Date.now()}`;
            setSelectedSignatureId(newId);
            if (targetZone && pageNo !== currentPageRef.current) {
                queueMicrotask(() => goToPage(pageNo));
            }
            setDirty(true);
            return [...next, {
                id: newId,
                src,
                x,
                y,
                w: wP,
                h: hP,
                page: pageNo,
                type: signatureType,
            }];
        });
        setDirty(true);
    };

    const removeSignature = (id: string) => {
        setSignatures((prev) => prev.filter(s => s.id !== id));
        if (selectedSignatureId === id) setSelectedSignatureId(null);
        setDirty(true);
    };

    return (
        <Modal
            open={open}
            onCancel={handleClose}
            footer={null}
            width="100vw"
            style={{ top: 0, paddingBottom: 0 }}
            styles={{
                body: { height: '100vh', padding: 0, overflow: 'hidden' },
                content: { height: '100vh', borderRadius: 0, padding: 0 },
                mask: { backdropFilter: 'blur(10px)' },
            }}
            closeIcon={null}
            destroyOnHidden
            className="pdf-signing-modal"
        >
            {contextHolder}
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                {/* Top toolbar */}
                <div
                    style={{
                        height: isCompact ? 'auto' : 64,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: isCompact ? '10px 12px' : '0 18px',
                        borderBottom: darkMode ? '1px solid rgba(51,65,85,0.8)' : '1px solid rgba(226,232,240,0.9)',
                        background: darkMode 
                            ? 'linear-gradient(180deg, rgba(30,41,59,0.95) 0%, rgba(15,23,42,0.85) 100%)'
                            : 'linear-gradient(180deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.85) 100%)',
                        backdropFilter: 'blur(14px)',
                        flexWrap: isCompact ? 'wrap' : 'nowrap',
                        gap: isCompact ? 8 : 0,
                    }}
                >
                    <div className="flex items-center gap-3" style={{ minWidth: 0, flex: isCompact ? '1 1 100%' : '0 0 320px' }}>
                        <div
                            style={{
                                width: 40,
                                height: 40,
                                borderRadius: 12,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: 'linear-gradient(135deg, rgba(20,184,166,0.18), rgba(79,70,229,0.14))',
                                border: '1px solid rgba(148,163,184,0.25)',
                            }}
                        >
                            <FileProtectOutlined style={{ color: '#0f766e', fontSize: 18 }} />
                        </div>
                        <div style={{ lineHeight: 1.2, flex: 1, minWidth: 0 }}>
                            <div style={{ 
                                fontWeight: 800, 
                                color: darkMode ? '#38bdf8' : '#0369a1', 
                                fontSize: isSidebarCompact ? 14 : 16,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: isSidebarCompact ? 'normal' : 'nowrap',
                                display: isSidebarCompact ? '-webkit-box' : 'block',
                                WebkitLineClamp: isSidebarCompact ? 2 : undefined,
                                WebkitBoxOrient: isSidebarCompact ? 'vertical' : undefined,
                                lineHeight: isSidebarCompact ? 1.25 : undefined,
                                maxHeight: isSidebarCompact ? '2.5em' : undefined,
                            }}>
                                {(() => {
                                    const name = active?.fileName || 'Chưa có tên file';
                                    if (name.length > 25) {
                                        return name.substring(0, 25) + '...';
                                    }
                                    return name;
                                })()}
                            </div>
                            <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-gray-500'}`}>
                                Người ký: <strong>{signerName}</strong>
                            </div>
                        </div>
                    </div>

                    <Space
                        size={isCompact ? 8 : 12}
                        wrap={!isCompact}
                        style={isCompact ? { width: '100%', justifyContent: 'flex-end' } : undefined}
                        align="center"
                    >

                        {!isCompact && <Divider type="vertical" />}

                        {isCompact ? (
                                <Dropdown
                                trigger={['click']}
                                menu={{
                                    items: [
                                        {
                                            key: 'clear',
                                            label: 'Xóa chữ ký',
                                            icon: <DeleteOutlined />,
                                            disabled: processing,
                                            onClick: () => handleClearAll(),
                                        },
                                        {
                                            key: 'delegate',
                                            label: 'Ký hộ',
                                            disabled: processing || !allowDelegate,
                                            onClick: () => {
                                                if (!allowDelegate) return;
                                                if (!delegateCandidates?.length) {
                                                    message.warning('Không có người cùng vai trò để ký hộ');
                                                    return;
                                                }
                                                setDelegateOpen(true);
                                            },
                                        },
                                        {
                                            key: 'reject',
                                            label: 'Từ chối',
                                            danger: true,
                                            disabled: processing || !allowReject,
                                            onClick: () => {
                                                if (!allowReject) return;
                                                setRejectOpen(true);
                                            },
                                        },
                                    ],
                                }}
                            >
                                <Button size="small" style={{ whiteSpace: 'nowrap' }}>
                                    Thao tác
                                </Button>
                            </Dropdown>
                        ) : (
                            <>
                                <Button icon={<DeleteOutlined />} onClick={handleClearAll} disabled={processing}>
                                    Xóa chữ ký
                                </Button>
                                <Button
                                    onClick={() => {
                                        if (!allowDelegate) return;
                                        if (!delegateCandidates?.length) {
                                            message.warning('Không có người cùng vai trò để ký hộ');
                                            return;
                                        }
                                        setDelegateOpen(true);
                                    }}
                                    disabled={processing || !allowDelegate}
                                >
                                    Ký hộ
                                </Button>
                                <Button
                                    danger
                                    onClick={() => {
                                        if (!allowReject) return;
                                        setRejectOpen(true);
                                    }}
                                    disabled={processing || !allowReject}
                                >
                                    Từ chối
                                </Button>
                            </>
                        )}
                        <Button
                            type="primary"
                            icon={processing ? <LoadingOutlined /> : <CheckCircleOutlined />}
                            onClick={handleSign}
                            loading={processing}
                            size={isCompact ? 'small' : undefined}
                            style={{ background: '#14b8a6', borderColor: '#14b8a6', whiteSpace: 'nowrap' }}
                        >
                            Hoàn thành
                        </Button>
                        <Button
                            icon={<CloseOutlined />}
                            onClick={handleClose}
                            danger
                            size={isCompact ? 'small' : undefined}
                            style={{ borderRadius: 12, whiteSpace: 'nowrap' }}
                        >
                            {isCompact ? <span style={{ display: 'inline-block', width: 0, overflow: 'hidden' }}>Đóng</span> : 'Đóng'}
                        </Button>
                    </Space>
                </div>

                {/* Workspace */}
                <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative', flexDirection: 'row-reverse' }}>
                    {/* Floating Toggle Button - Always visible outside sidebar container */}
                    <div
                        style={{
                            position: 'absolute',
                            left: sidebarCollapsed ? 12 : sidebarWidth - 16,
                            top: isSidebarCompact ? 56 : 12,
                            zIndex: 1100,
                            transition: 'left 0.3s ease',
                        }}
                    >
                        <Button
                            size="small"
                            shape="circle"
                            icon={sidebarCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                            style={{
                                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                                background: darkMode ? '#1e293b' : '#fff',
                                border: '1px solid #14b8a6',
                                color: '#14b8a6',
                            }}
                        />
                    </div>
                    {/* Main */}
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                        <div
                            ref={viewerRef}
                            onScroll={detectCurrentPageFromScroll}
                            onMouseDownCapture={() => {
                                if (isSidebarCompact && !sidebarCollapsed) setSidebarCollapsed(true);
                            }}
                            style={{
                                flex: 1,
                                minHeight: 0,
                                overflow: 'auto',
                                padding: 10,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                background: darkMode
                                    ? 'radial-gradient(1200px 600px at 20% 0%, rgba(20,184,166,0.05), transparent 60%), radial-gradient(900px 500px at 90% 10%, rgba(79,70,229,0.05), transparent 55%), #0f172a'
                                    : 'radial-gradient(1200px 600px at 20% 0%, rgba(20,184,166,0.08), transparent 60%), radial-gradient(900px 500px at 90% 10%, rgba(79,70,229,0.08), transparent 55%), linear-gradient(180deg, #f8fafc, #f1f5f9)',
                            }}
                        >
                            {!active ? (
                                <div className="placeholder-content">
                                    <span className="placeholder-icon">📄</span>
                                    <div className="placeholder-text">Chưa có file PDF để hiển thị</div>
                                </div>
                            ) : (
                                <div
                                    ref={workspaceRef}
                                    style={{
                                        width: '100%',
                                        maxWidth: '100%',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        minWidth: 0,
                                    }}
                                >
                                    <Spin spinning={loadingPdf} tip={loadingPdf ? "Đang tải PDF..." : undefined}>
                                        <div style={{
                                            transition: 'filter 0.3s ease'
                                        }}>
                                            <Document
                                                file={pdfObjectUrl ?? undefined}
                                                options={pdfOptions}
                                                key={active?.id ?? 'pdf'}
                                                loading=""
                                                onLoadSuccess={handlePdfLoadSuccess}
                                                onLoadError={handlePdfLoadError}
                                            >
                                            {Array.from({ length: numPages }, (_, idx) => {
                                                const pageNo = idx + 1;
                                                const isOverlayPage = pageNo === currentPage;
                                                const pageWidth = Math.floor(pageFitWidth * zoom);
                                                const estimatedHeight =
                                                    pageHeightMapRef.current.get(pageNo) ?? estimatedPageHeight(pageWidth);
                                                const isVisible = visiblePages.has(pageNo);

                                                return (
                                                    <div
                                                        key={pageNo}
                                                        ref={(el) => {
                                                            pageRefs.current[pageNo] = el;
                                                        }}
                                                        data-page={pageNo}
                                                        data-rendered={isVisible ? "1" : "0"}
                                                        style={{
                                                            position: 'relative',
                                                            display: 'block',
                                                            width: pageWidth,
                                                            maxWidth: '100%',
                                                            margin: '0 auto 16px auto',
                                                            borderRadius: 14,
                                                            background: isVisible ? '#fff' : (darkMode ? 'rgba(30,41,59,0.35)' : 'rgba(255,255,255,0.35)'),
                                                            boxShadow: isVisible ? (darkMode ? '0 10px 40px rgba(0,0,0,0.5)' : '0 10px 30px rgba(15,23,42,0.08)') : 'none',
                                                            border: isVisible ? '1px solid rgba(226,232,240,0.9)' : (darkMode ? '1px dashed rgba(51,65,85,0.4)' : '1px dashed rgba(148,163,184,0.35)'),
                                                            overflow: 'hidden',
                                                            minHeight: estimatedHeight,
                                                        }}
                                                    >
                                                        {isVisible ? (
                                                            <>
                                                                <div
                                                                    style={{
                                                                        position: 'absolute',
                                                                        top: 12,
                                                                        left: 12,
                                                                        zIndex: 2,
                                                                        display: 'flex',
                                                                        gap: 8,
                                                                        alignItems: 'center',
                                                                    }}
                                                                >
                                                                    <Tag color={isOverlayPage ? 'cyan' : 'default'} style={{ margin: 0 }}>
                                                                        Trang {pageNo}
                                                                    </Tag>
                                                                    {isOverlayPage && currentSignatures.length > 0 && (
                                                                        <span className="text-xs text-gray-500">
                                                                            {(() => {
                                                                                const main = currentSignatures.find(s => s.type === 'INTERNAL') || currentSignatures[0];
                                                                                return `Toạ độ: x=${main.x.toFixed(3)} y=${main.y.toFixed(3)}`;
                                                                            })()}
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                 <div
                                                                    onLoadCapture={() => {
                                                                        const host = pageRefs.current[pageNo];
                                                                        const canvas = host?.querySelector('canvas');
                                                                        if (!canvas) return;
                                                                        const w = (canvas as HTMLCanvasElement).width || canvas.clientWidth;
                                                                        const h = (canvas as HTMLCanvasElement).height || canvas.clientHeight;
                                                                        if (w && h) {
                                                                            const ratio = h / w;
                                                                            pageAspectRatioRef.current = ratio;
                                                                            pageHeightMapRef.current.set(pageNo, Math.floor(pageWidth * ratio));
                                                                        }
                                                                    }}
                                                                >
                                                                    <MemoPdfPage pageNumber={pageNo} width={pageWidth} />
                                                                </div>

                                                                {/* Signature Zone Visualization */}
                                                                {availableZones
                                                                    .filter((zone) => zone.page === pageNo)
                                                                    .map((zone) => {
                                                                        return (
                                                                            <div
                                                                                key={`zone-${zone.id}`}
                                                                                style={{
                                                                                    position: 'absolute',
                                                                                    left: `${zone.xPercent * 100}%`,
                                                                                    top: `${zone.yPercent * 100}%`,
                                                                                    width: `${zone.wPercent * 100}%`,
                                                                                    height: `${zone.hPercent * 100}%`,
                                                                                    border: '2px dashed #f59e0b',
                                                                                    background: 'rgba(245, 158, 11, 0.05)',
                                                                                    borderRadius: 6,
                                                                                    display: 'flex',
                                                                                    alignItems: 'center',
                                                                                    justifyContent: 'center',
                                                                                    zIndex: 3,
                                                                                    pointerEvents: 'none',
                                                                                    transition: 'all 0.2s',
                                                                                }}
                                                                            >
                                                                                <span style={{
                                                                                    fontSize: '10px',
                                                                                    fontWeight: 600,
                                                                                    color: '#f59e0b',
                                                                                    background: '#fff',
                                                                                    padding: '2px 6px',
                                                                                    borderRadius: 4,
                                                                                    whiteSpace: 'nowrap',
                                                                                }}>
                                                                                    🔲 Vùng ký {zone.assigneeName ? `(${zone.assigneeName})` : ''}
                                                                                </span>
                                                                            </div>
                                                                        );
                                                                    })}

                                                                {activeStamps
                                                                    .filter((s) => s.page === pageNo && s.isDraft)
                                                                    .map((s) => {
                                                                        const box = getSignatureBox(s);
                                                                        return (
                                                                            <SignatureOverlay
                                                                                key={s.id}
                                                                                id={s.id}
                                                                                boxPos={{ x: box.x, y: box.y }}
                                                                                boxSize={{ w: box.w, h: box.h }}
                                                                                src={s.src || SIGNATURE_TEMPLATES[0].url}
                                                                                type={s.type}
                                                                                parentRef={{ current: pageRefs.current[pageNo] }}
                                                                                onRemove={() => { }}
                                                                                onDrag={() => { }}
                                                                                onStop={() => { }}
                                                                                isReadOnly={true}
                                                                            />
                                                                        );
                                                                    })}

                                                                {/* Active Session Signature (Current dragging) */}
                                                                {(() => {
                                                                    const filtered = signatures.filter(sig => sig.page === pageNo);
                                                                    return filtered.map(sig => {
                                                                        const box = getSignatureBox(sig);
                                                                        return (
                                                                            <SignatureOverlay
                                                                                key={`${sig.id}-${renderKey}`}
                                                                                id={sig.id}
                                                                                boxPos={{ x: box.x, y: box.y }}
                                                                                boxSize={{ w: box.w, h: box.h }}
                                                                                src={sig.src}
                                                                                type={sig.type}
                                                                                parentRef={{ current: pageRefs.current[pageNo] }}
                                                                                onRemove={removeSignature}
                                                                                onDrag={() => { }}
                                                                                onStop={(x, y) => handleDragStop(sig.id, x, y, pageNo)}
                                                                                isReadOnly={false}
                                                                                onClick={() => {
                                                                                    setSelectedSignatureId(sig.id);
                                                                                    setSignatureType(sig.type);
                                                                                }}
                                                                            />
                                                                        );
                                                                    });
                                                                })()}
                                                            </>
                                                        ) : (
                                                            <div style={{ width: pageWidth, height: estimatedHeight }} />
                                                        )}
                                                    </div>
                                                );
                                            })}

                                        </Document>
                                    </div>
                                </Spin>
                            </div>
                            )}
                        </div>
                    </div>

                    {/* Left sidebar */}
                    <div
                        style={{
                            width: sidebarCollapsed ? 0 : sidebarWidth,
                            borderRight: sidebarCollapsed ? 'none' : (darkMode ? '1px solid rgba(51,65,85,0.8)' : '1px solid rgba(226,232,240,0.9)'),
                            background: darkMode
                                ? 'linear-gradient(180deg, rgba(30,41,59,0.92), rgba(15,23,42,0.95))'
                                : 'linear-gradient(180deg, rgba(255,255,255,0.92), rgba(248,250,252,0.92))',
                            padding: sidebarCollapsed ? 0 : (isSidebarCompact ? 12 : 16),
                            overflow: 'hidden',
                            position: 'relative',
                            transition: 'width 0.3s ease, padding 0.3s ease',
                        }}
                    >
                        {!sidebarCollapsed && (
                            <div style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', height: '100%', paddingRight: 4, minWidth: 0 }}>
                                <Collapse
                                    defaultActiveKey={isSidebarCompact ? ['nav'] : ['nav', 'zoom', 'signatures']}
                                    accordion={isSidebarCompact}
                                    ghost
                                    expandIconPosition="end"
                                    items={[
                                        {
                                            key: 'nav',
                                            label: (
                                                <Typography.Text style={{ fontSize: isSidebarCompact ? 12 : 13, fontWeight: 700, color: darkMode ? '#cbd5e1' : '#475569' }}>
                                                    Điều hướng trang
                                                </Typography.Text>
                                            ),
                                            children: (
                                                <div style={{ paddingTop: 4 }}>
                                                    <Space.Compact style={{ width: '100%', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
                                                        <Button
                                                            icon={<FastBackwardOutlined />}
                                                            onClick={() => goToPage(1)}
                                                            style={{ borderRight: 'none', borderRadius: '8px 0 0 8px' }}
                                                        />
                                                        <Button
                                                            icon={<LeftOutlined />}
                                                            onClick={() => goToPage(currentPage - 1)}
                                                            style={{ borderRight: 'none' }}
                                                        />
                                                        <div style={{
                                                            flex: 2,
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            borderTop: darkMode ? '1px solid #334155' : '1px solid #d9d9d9',
                                                            borderBottom: darkMode ? '1px solid #334155' : '1px solid #d9d9d9',
                                                            borderLeft: darkMode ? '1px solid #334155' : '1px solid #d9d9d9',
                                                            borderRight: darkMode ? '1px solid #334155' : '1px solid #d9d9d9',
                                                            background: darkMode ? '#1e293b' : '#fff',
                                                            padding: '0 8px',
                                                            minWidth: 120
                                                        }}>
                                                            <span style={{ fontSize: 13, color: darkMode ? '#94a3b8' : '#64748b', marginRight: 4, fontWeight: 600 }}>Trang</span>
                                                            <input
                                                                type="text"
                                                                value={pageInput}
                                                                onChange={(e) => {
                                                                    const val = e.target.value;
                                                                    if (val === '' || /^\d+$/.test(val)) {
                                                                        setPageInput(val);
                                                                    }
                                                                }}
                                                                onBlur={() => {
                                                                    if (pageInput === '') {
                                                                        setPageInput(String(currentPage));
                                                                        return;
                                                                    }
                                                                    const val = parseInt(pageInput, 10);
                                                                    if (!isNaN(val)) goToPage(val);
                                                                    else setPageInput(String(currentPage));
                                                                }}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter') {
                                                                        (e.target as HTMLInputElement).blur();
                                                                    }
                                                                }}
                                                                style={{
                                                                    width: '100%',
                                                                    maxWidth: '32px',
                                                                    border: 'none',
                                                                    background: 'transparent',
                                                                    textAlign: 'center',
                                                                    fontSize: 13,
                                                                    fontWeight: 800,
                                                                    color: '#14b8a6',
                                                                    outline: 'none',
                                                                    padding: 0,
                                                                    height: '100%',
                                                                    fontFamily: 'inherit'
                                                                }}
                                                            />
                                                            <span style={{ fontSize: 13, color: darkMode ? '#475569' : '#94a3b8', margin: '0 2px', fontWeight: 500 }}>/</span>
                                                            <span style={{
                                                                fontSize: 13,
                                                                fontWeight: 700,
                                                                color: darkMode ? '#cbd5e1' : '#64748b',
                                                                minWidth: '24px',
                                                                textAlign: 'center'
                                                            }}>
                                                                {numPages}
                                                            </span>
                                                        </div>
                                                        <Button
                                                            icon={<RightOutlined />}
                                                            onClick={() => goToPage(currentPage + 1)}
                                                            style={{ borderLeft: 'none' }}
                                                        />
                                                        <Button
                                                            icon={<FastForwardOutlined />}
                                                            onClick={() => goToPage(numPages)}
                                                            style={{ borderLeft: 'none', borderRadius: '0 8px 8px 0' }}
                                                        />
                                                    </Space.Compact>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'zoom',
                                            label: (
                                                <Typography.Text style={{ fontSize: isSidebarCompact ? 12 : 13, fontWeight: 700, color: darkMode ? '#cbd5e1' : '#475569' }}>
                                                    Thu phóng tài liệu
                                                </Typography.Text>
                                            ),
                                            children: (
                                                <div style={{ paddingTop: 4 }}>
                                                    <Space size={8} style={{ width: '100%', justifyContent: 'space-between', background: darkMode ? 'rgba(30,41,59,0.7)' : 'rgba(255,255,255,0.7)', padding: '8px 12px', borderRadius: 10, border: darkMode ? '1px solid #334155' : '1px solid #f1f5f9' }}>
                                                        <Button size="small" icon={<ZoomOutOutlined />} onClick={() => setZoom((z) => clamp(Number((z - 0.1).toFixed(2)), 0.7, 1.6))} />
                                                        <Typography.Text style={{ minWidth: 40, textAlign: 'center', fontSize: 13, fontWeight: 700, color: darkMode ? '#e2e8f0' : '#111827' }}>
                                                            {Math.round(zoom * 100)}%
                                                        </Typography.Text>
                                                        <Button size="small" icon={<ZoomInOutlined />} onClick={() => setZoom((z) => clamp(Number((z + 0.1).toFixed(2)), 0.7, 1.6))} />
                                                    </Space>
                                                </div>
                                            ),
                                        },
                                        {
                                            key: 'signatures',
                                            label: (
                                                    <Typography.Text style={{ fontSize: isSidebarCompact ? 12 : 13, fontWeight: 700, color: darkMode ? '#cbd5e1' : '#475569' }}>
                                                    Danh sách chữ ký
                                                </Typography.Text>
                                            ),
                                            children: (
                                                <>
                                                    <div style={{ display: 'grid', gap: 12 }}>
                                                        {!initialSignOnly ? (
                                                        <div style={{ marginBottom: 4 }}>
                                                            <div style={{ fontSize: 11, color: darkMode ? '#94a3b8' : '#64748b', marginBottom: 6, fontWeight: 600 }}>Loại chữ ký:</div>
                                                            <Segmented
                                                                block
                                                                value={signatureType}
                                                                onChange={(val) => {
                                                                    const newType = val as 'INTERNAL' | 'INITIAL';
                                                                    setSignatureType(newType);
                                                                    if (selectedSignatureId) {
                                                                        setSignatures(prev => prev.map(sig => {
                                                                            if (sig.id === selectedSignatureId) {
                                                                                const pageEl = pageRefs.current[sig.page];
                                                                                const w = pageEl?.clientWidth || 860;
                                                                                const h = pageEl?.clientHeight || 1216;
                                                                                const baseSize = getBoxSize(newType);
                                                                                const sizePx = { w: baseSize.w * zoom, h: baseSize.h * zoom };
                                                                                const boxW = sizePx.w * (w / 860);
                                                                                const boxH = sizePx.h * (h / 1216);
                                                                                return {
                                                                                    ...sig,
                                                                                    type: newType,
                                                                                    w: boxW / w,
                                                                                    h: boxH / h,
                                                                                };
                                                                            }
                                                                            return sig;
                                                                        }));
                                                                    }
                                                                }}
                                                                options={[
                                                                    { label: 'Ký nội bộ', value: 'INTERNAL' },
                                                                    { label: 'Ký nháy', value: 'INITIAL' },
                                                                ]}
                                                                style={{ 
                                                                    background: darkMode ? 'rgba(30,41,59,0.5)' : 'rgba(0,0,0,0.05)',
                                                                    padding: 2,
                                                                    borderRadius: 8
                                                                }}
                                                            />
                                                        </div>
                                                        ) : (
                                                            <Tag color="gold" style={{ marginBottom: 8 }}>Chế độ ký nháy</Tag>
                                                        )}
                                                {/* Real user signature from backend */}
                                                {mySignatureSrc ? (
                                                    (() => {
                                                        const sigsOnPage = signatures.filter(s => s.page === currentPage && s.src === mySignatureSrc && s.type === signatureType);
                                                        const isPlaced = sigsOnPage.length > 0;
                                                        const isMainSignature = signatureType === 'INTERNAL';
                                                        return (
                                                            <div
                                                                key="my-signature"
                                                                style={{
                                                                    borderRadius: 14,
                                                                    border: isPlaced
                                                                        ? '2px solid #14b8a6'
                                                                        : (darkMode ? '1px solid rgba(51,65,85,0.5)' : '1px solid rgba(226,232,240,0.8)'),
                                                                    background: isPlaced
                                                                        ? (darkMode ? 'linear-gradient(135deg, #1e293b, rgba(20,184,166,0.15))' : 'linear-gradient(135deg, #ffffff, rgba(20,184,166,0.1))')
                                                                        : (darkMode ? 'rgba(30,41,59,0.4)' : 'rgba(255,255,255,0.4)'),
                                                                    padding: '12px 14px',
                                                                    cursor: 'pointer',
                                                                    position: 'relative',
                                                                    overflow: 'hidden',
                                                                }}
                                                                onClick={() => {
                                                                    if (isMainSignature && isPlaced) {
                                                                        removeSignature(sigsOnPage[0].id);
                                                                    } else {
                                                                        placeSignatureOnCurrentPage(mySignatureSrc);
                                                                    }
                                                                }}
                                                            >
                                                                {isPlaced && (
                                                                    <div style={{ position: 'absolute', top: -1, right: -1, background: '#14b8a6', color: 'white', padding: '2px 8px', fontSize: 9, fontWeight: 800, borderRadius: '0 0 0 8px', textTransform: 'uppercase' }}>
                                                                        {isMainSignature ? 'Đã ký' : `Đã ký (${sigsOnPage.length})`}
                                                                    </div>
                                                                )}
                                                                <div style={{
                                                                    height: 72,
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    marginBottom: 8,
                                                                    background: darkMode ? '#cbd5e1' : 'transparent',
                                                                    borderRadius: 8,
                                                                    border: '1px dashed rgba(0,0,0,0.1)'
                                                                }}>
                                                                    <img
                                                                        src={mySignatureSrc}
                                                                        alt="Chữ ký của tôi"
                                                                        style={{ 
                                                                            width: signatureType === 'INTERNAL' ? 180 : 100, 
                                                                            height: signatureType === 'INTERNAL' ? 72 : 48,
                                                                            objectFit: 'contain', 
                                                                            mixBlendMode: 'multiply' 
                                                                        }}
                                                                    />
                                                                </div>
                                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                                                                    <Typography.Text 
                                                                        ellipsis 
                                                                        style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: darkMode ? '#94a3b8' : '#475569' }}
                                                                    >
                                                                        Chữ ký của tôi
                                                                    </Typography.Text>
                                                                    <Button size="small" type={isPlaced ? 'primary' : 'default'}
                                                                        onClick={(e) => { 
                                                                            e.stopPropagation(); 
                                                                            if (isMainSignature && isPlaced) {
                                                                                removeSignature(sigsOnPage[0].id);
                                                                            } else {
                                                                                placeSignatureOnCurrentPage(mySignatureSrc);
                                                                            }
                                                                        }}
                                                                        style={{ 
                                                                            flexShrink: 0, 
                                                                            fontSize: 11, 
                                                                            height: 24, 
                                                                            borderRadius: 6, 
                                                                            background: (isMainSignature && isPlaced) ? '#ef4444' : '#14b8a6', 
                                                                            borderColor: (isMainSignature && isPlaced) ? '#ef4444' : '#14b8a6', 
                                                                            color: 'white' 
                                                                        }}
                                                                    >
                                                                        {(isMainSignature && isPlaced) ? 'Bỏ chọn' : 'Thêm vào'}
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        );
                                                    })()
                                                ) : (
                                                    <div style={{ padding: '12px', borderRadius: 12, background: 'rgba(255,237,213,0.6)', border: '1px solid rgba(254,215,170,0.8)', color: '#92400e', fontSize: 12 }}>
                                                        ⚠️ Bạn chưa tải ảnh chữ ký cá nhân. Vui lòng đóng modal và tải ảnh PNG chữ ký của bạn trước.
                                                    </div>
                                                )}
                                                {/* Keep mock templates for demo/fallback only if no real signature */}
                                                {!mySignatureUrl && SIGNATURE_TEMPLATES.map((item) => {
                                                    const sigOnPage = signatures.find(s => s.page === currentPage && s.src === item.url && s.type === signatureType);
                                                    const isPlaced = !!sigOnPage;
                                                    return (
                                                        <div
                                                            key={item.id}
                                                            style={{
                                                                borderRadius: 14,
                                                                border: isPlaced
                                                                    ? '2px solid #14b8a6'
                                                                    : (darkMode ? '1px solid rgba(51,65,85,0.5)' : '1px solid rgba(226,232,240,0.8)'),
                                                                background: isPlaced
                                                                    ? (darkMode ? 'linear-gradient(135deg, #1e293b, rgba(20,184,166,0.15))' : 'linear-gradient(135deg, #ffffff, rgba(20,184,166,0.1))')
                                                                    : (darkMode ? 'rgba(30,41,59,0.4)' : 'rgba(255,255,255,0.4)'),
                                                                padding: '12px 14px',
                                                                cursor: 'pointer',
                                                                position: 'relative',
                                                                overflow: 'hidden',
                                                            }}
                                                            onClick={() => {
                                                                if (isPlaced) {
                                                                    removeSignature(sigOnPage!.id);
                                                                } else {
                                                                    placeSignatureOnCurrentPage(item.url);
                                                                }
                                                            }}
                                                        >
                                                            {isPlaced && (
                                                                <div style={{
                                                                    position: 'absolute',
                                                                    top: -1,
                                                                    right: -1,
                                                                    background: '#14b8a6',
                                                                    color: 'white',
                                                                    padding: '2px 8px',
                                                                    fontSize: 9,
                                                                    fontWeight: 800,
                                                                    borderRadius: '0 0 0 8px',
                                                                    textTransform: 'uppercase'
                                                                }}>
                                                                    Đang chọn
                                                                </div>
                                                            )}
                                                            <div
                                                                style={{
                                                                    height: 72,
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    marginBottom: 8,
                                                                    background: darkMode ? '#cbd5e1' : 'transparent',
                                                                    borderRadius: 8,
                                                                    border: '1px dashed rgba(0,0,0,0.1)'
                                                                }}
                                                            >
                                                                <img
                                                                    src={item.url}
                                                                    alt={item.name}
                                                                    style={{
                                                                        width: signatureType === 'INTERNAL' ? 180 : 100,
                                                                        height: signatureType === 'INTERNAL' ? 72 : 48,
                                                                        mixBlendMode: 'multiply',
                                                                        filter: isPlaced ? 'drop-shadow(0 2px 4px rgba(20,184,166,0.2))' : 'none'
                                                                    }}
                                                                />
                                                            </div>
                                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                                                                <Typography.Text 
                                                                    ellipsis 
                                                                    style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: darkMode ? '#94a3b8' : '#475569' }}
                                                                >
                                                                    {item.name}
                                                                </Typography.Text>
                                                                <Button
                                                                    size="small"
                                                                    type={isPlaced ? 'primary' : 'default'}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        if (isPlaced) {
                                                                            removeSignature(sigOnPage!.id);
                                                                        } else {
                                                                            placeSignatureOnCurrentPage(item.url);
                                                                        }
                                                                    }}
                                                                    style={{
                                                                        flexShrink: 0,
                                                                        fontSize: 11,
                                                                        height: 24,
                                                                        borderRadius: 6,
                                                                        background: isPlaced ? '#ef4444' : '#14b8a6',
                                                                        borderColor: isPlaced ? '#ef4444' : '#14b8a6',
                                                                        color: 'white'
                                                                    }}
                                                                >
                                                                    {isPlaced ? 'Bỏ chọn' : 'Chọn'}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            {!initialSignOnly ? (
                                            <div style={{
                                                marginTop: 16,
                                                padding: '14px 16px',
                                                borderRadius: 14,
                                                background: darkMode ? 'rgba(30, 41, 59, 0.4)' : 'rgba(255, 255, 255, 0.7)',
                                                border: darkMode ? '1px solid rgba(51, 65, 85, 0.5)' : '1px solid rgba(226, 232, 240, 0.8)',
                                                transition: 'all 0.3s ease'
                                            }}>
                                                <Typography.Text style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 12, color: darkMode ? '#cbd5e1' : '#475569' }}>
                                                    Loại chữ ký
                                                </Typography.Text>
                                                {isSidebarCompact ? (
                                                    <Space direction="vertical" size={8} style={{ width: '100%' }}>
                                                        <Button
                                                            type={signatureType === 'INTERNAL' ? 'primary' : 'default'}
                                                            block
                                                            size="middle"
                                                            onClick={() => {
                                                                const newType: 'INTERNAL' = 'INTERNAL';
                                                                setSignatureType(newType);
                                                                if (selectedSignatureId) {
                                                                    setSignatures(prev => prev.map(sig => {
                                                                        if (sig.id !== selectedSignatureId) return sig;
                                                                        const pageEl = pageRefs.current[sig.page];
                                                                        const w = pageEl?.clientWidth || 860;
                                                                        const h = pageEl?.clientHeight || 1216;
                                                                        const baseSize = getBoxSize(newType);
                                                                        const sizePx = { w: baseSize.w * zoom, h: baseSize.h * zoom };
                                                                        const boxW = sizePx.w * (w / 860);
                                                                        const boxH = sizePx.h * (h / 1216);
                                                                        return { ...sig, type: newType, w: boxW / w, h: boxH / h };
                                                                    }));
                                                                }
                                                            }}
                                                            style={{ background: signatureType === 'INTERNAL' ? '#14b8a6' : undefined, borderColor: signatureType === 'INTERNAL' ? '#14b8a6' : undefined }}
                                                        >
                                                            Ký nội bộ
                                                        </Button>
                                                        <Button
                                                            type={signatureType === 'INITIAL' ? 'primary' : 'default'}
                                                            block
                                                            size="middle"
                                                            onClick={() => {
                                                                const newType: 'INITIAL' = 'INITIAL';
                                                                setSignatureType(newType);
                                                                if (selectedSignatureId) {
                                                                    setSignatures(prev => prev.map(sig => {
                                                                        if (sig.id !== selectedSignatureId) return sig;
                                                                        const pageEl = pageRefs.current[sig.page];
                                                                        const w = pageEl?.clientWidth || 860;
                                                                        const h = pageEl?.clientHeight || 1216;
                                                                        const baseSize = getBoxSize(newType);
                                                                        const sizePx = { w: baseSize.w * zoom, h: baseSize.h * zoom };
                                                                        const boxW = sizePx.w * (w / 860);
                                                                        const boxH = sizePx.h * (h / 1216);
                                                                        return { ...sig, type: newType, w: boxW / w, h: boxH / h };
                                                                    }));
                                                                }
                                                            }}
                                                            style={{ background: signatureType === 'INITIAL' ? '#6366f1' : undefined, borderColor: signatureType === 'INITIAL' ? '#6366f1' : undefined, color: signatureType === 'INITIAL' ? '#fff' : undefined }}
                                                        >
                                                            Ký nháy
                                                        </Button>
                                                    </Space>
                                                ) : (
                                                    <Segmented
                                                        block
                                                        size="middle"
                                                        value={signatureType}
                                                        onChange={(val) => {
                                                            const newType = val as 'INTERNAL' | 'INITIAL';
                                                            setSignatureType(newType);
                                                            if (selectedSignatureId) {
                                                                setSignatures(prev => prev.map(sig => {
                                                                    if (sig.id === selectedSignatureId) {
                                                                        const pageEl = pageRefs.current[sig.page];
                                                                        const w = pageEl?.clientWidth || 860;
                                                                        const h = pageEl?.clientHeight || 1216;
                                                                        const baseSize = getBoxSize(newType);
                                                                        const sizePx = { w: baseSize.w * zoom, h: baseSize.h * zoom };
                                                                        const boxW = sizePx.w * (w / 860);
                                                                        const boxH = sizePx.h * (h / 1216);
                                                                        return {
                                                                            ...sig,
                                                                            type: newType,
                                                                            w: boxW / w,
                                                                            h: boxH / h,
                                                                        };
                                                                    }
                                                                    return sig;
                                                                }));
                                                            }
                                                        }}
                                                        options={[
                                                            { label: 'Ký nội bộ', value: 'INTERNAL' },
                                                            { label: 'Ký nháy', value: 'INITIAL' },
                                                        ]}
                                                        style={{
                                                            background: darkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
                                                            padding: 2,
                                                            borderRadius: 10
                                                        }}
                                                    />
                                                )}
                                                <style>{`
                                                    .pdf-signing-modal .ant-segmented-item-selected {
                                                        background: #14b8a6 !important;
                                                        color: white !important;
                                                        box-shadow: 0 2px 8px rgba(20,184,166,0.25) !important;
                                                        border-radius: 8px !important;
                                                    }
                                                    .pdf-signing-modal .ant-segmented-item {
                                                        transition: all 0.3s ease;
                                                        font-weight: 600;
                                                    }
                                                    
                                                        /* Custom Scrollbar for PDF Signing Panel */
                                                        .pdf-signing-modal *::-webkit-scrollbar {
                                                            width: 14px;
                                                            height: 14px;
                                                        }
                                                        .pdf-signing-modal *::-webkit-scrollbar-track {
                                                            background: rgba(0, 0, 0, 0.08);
                                                            border-radius: 10px;
                                                        }
                                                        .pdf-signing-modal *::-webkit-scrollbar-thumb {
                                                            background: #64748b;
                                                            border-radius: 10px;
                                                            border: 3px solid transparent;
                                                            background-clip: content-box;
                                                        }
                                                        .pdf-signing-modal *::-webkit-scrollbar-thumb:hover {
                                                            background: #14b8a6;
                                                            border: 2px solid transparent;
                                                            background-clip: content-box;
                                                        }
                                                `}</style>

                                                    </div>
                                            ) : null}

                                                    {!isSidebarCompact && currentSignatures.length > 0 && (
                                                        <div style={{ marginTop: 16 }}>
                                                            <Typography.Text strong style={{ fontSize: 13, display: 'block', marginBottom: 10, color: darkMode ? '#cbd5e1' : '#475569' }}>
                                                                Tọa độ hiện tại
                                                            </Typography.Text>
                                                            <div style={{
                                                                background: darkMode ? 'rgba(30,41,59,0.8)' : 'rgba(255,255,255,0.8)',
                                                                padding: '12px 16px',
                                                                borderRadius: 10,
                                                                border: darkMode ? '1px solid #334155' : '1px solid #f1f5f9',
                                                                display: 'flex',
                                                                gap: 24
                                                            }}>
                                                                {(() => {
                                                                    const selected = signatures.find(s => s.id === selectedSignatureId) || signatures[0];
                                                                    return (
                                                                        <>
                                                                            <div style={{ flex: 1 }}>
                                                                                <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>Trục X</Typography.Text>
                                                                                <Typography.Text style={{ fontSize: 14, fontWeight: 800, color: darkMode ? '#e2e8f0' : '#111827' }}>
                                                                                    {(selected.x * 100).toFixed(1)}%
                                                                                </Typography.Text>
                                                                            </div>
                                                                            <div style={{ flex: 1, borderLeft: '1px solid #f1f5f9', paddingLeft: 24 }}>
                                                                                <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>Trục Y</Typography.Text>
                                                                                <Typography.Text style={{ fontSize: 14, fontWeight: 800, color: darkMode ? '#e2e8f0' : '#111827' }}>
                                                                                    {(selected.y * 100).toFixed(1)}%
                                                                                </Typography.Text>
                                                                            </div>
                                                                        </>
                                                                    );
                                                                })()}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Removed Digital Signature and Template buttons as requested */}
                                                </>
                                            ),
                                        },
                                    ]}
                                />

                        {/* No more coordinate lists here */}
                    </div>
                )}
            </div>
        </div>
    </div>
            <Modal
                open={rejectOpen}
                title="Từ chối và gửi lại"
                onCancel={() => {
                    if (submittingReject) return;
                    setRejectOpen(false);
                }}
                onOk={handleReject}
                okText="Xác nhận từ chối"
                okButtonProps={{ danger: true, loading: submittingReject }}
                cancelText="Hủy"
                destroyOnHidden
            >
                <Typography.Text type="secondary">
                    Văn bản sẽ được gửi lại về bước đã được cấu hình trong quy trình.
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
                onOk={handleDelegate}
                okText="Chuyển ký hộ"
                okButtonProps={{ loading: submittingDelegate }}
                cancelText="Hủy"
                destroyOnHidden
            >
                <Typography.Text type="secondary">
                    Chỉ được chuyển cho người cùng vai trò trong cùng đơn vị.
                </Typography.Text>
                <Select
                    style={{ width: '100%', marginTop: 12 }}
                    placeholder="Chọn người nhận ký hộ"
                    value={delegateUserId}
                    onChange={(val) => setDelegateUserId(val)}
                    options={(delegateCandidates ?? []).map((u) => ({
                        value: u.id,
                        label: `${u.fullName}${u.roleName ? ` (${u.roleName})` : ''}`,
                    }))}
                    showSearch
                    optionFilterProp="label"
                />
            </Modal>
        </Modal>
    );
}

