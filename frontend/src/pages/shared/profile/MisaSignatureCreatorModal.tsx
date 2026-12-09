import React, { useEffect, useRef, useState } from 'react';
import {
    Modal, Tabs, Form, Radio, Checkbox, Input, Slider, Button,
    Upload, Row, Col, message, Typography, Select, Divider, Tag,
} from 'antd';
import { PlusOutlined, UndoOutlined, SafetyCertificateOutlined, DeleteOutlined } from '@ant-design/icons';
import { processSignatureBackground } from '@/utils/imageUtils';
import { validateUploadFile } from '@/utils/allowedFileExtensions';
import signatureService from '@/services/signatureService';
import { unwrapMisaCertList } from '@/utils/misaSigningToken';
import companyLogo from '@/assets/logo.png';
import greenTickIcon from '@/assets/green-tick-mark-icon-transparent-background-7017516950512374lahsvx00q.png';

interface MisaSignatureCreatorModalProps {
    visible: boolean;
    onCancel: () => void;
    onSave: (file: File, name: string, certId?: string) => Promise<void>;
    userFullName: string;
    mode?: 'create' | 'edit';
    initialName?: string;
}

const FONTS = [
    { name: 'Dancing Script', label: 'Dancing Script (Mềm mại)' },
    { name: 'Great Vibes', label: 'Great Vibes (Mềm mại cổ điển)' },
    { name: 'Pacifico', label: 'Pacifico (Hiện đại/Đậm nét)' },
    { name: 'Alex Brush', label: 'Alex Brush (Tinh tế/Mảnh)' },
    { name: 'Caveat', label: 'Caveat (Viết tay thân thiện)' },
];

const DEFAULT_SIGNATURE_OFFSET_Y = -40;
/** Canvas logic coords — export 2x để ảnh ký số sắc nét hơn khi đóng dấu PDF. */
const PREVIEW_BASE_W = 800;
const PREVIEW_BASE_H = 340;
const PREVIEW_EXPORT_SCALE = 2;

/** Normalise cert date fields that MISA API returns with various names */
function pickCertDate(raw: any, prefer: 'from' | 'to'): string | undefined {
    if (prefer === 'from') {
        return raw?.effectiveDate ?? raw?.validFrom ?? raw?.notBefore ?? raw?.fromDate;
    }
    return raw?.expirationDate ?? raw?.expiredDate ?? raw?.validTo ?? raw?.notAfter ?? raw?.toDate ?? raw?.expireDate;
}

function pickTaxCode(raw: any): string | undefined {
    // MISA API sometimes puts the tax code in subjectDN / subjectName as "T=..." or separate field
    const direct = raw?.taxCode ?? raw?.taxId ?? raw?.mst ?? raw?.organizationCode;
    if (direct) return String(direct);
    // Try to parse from CN=.../T=... pattern in subjectName / certName
    const dn: string = raw?.subjectName ?? raw?.certName ?? raw?.subjectDN ?? '';
    const m = /(?:^|,\s*)T=([^,/]+)/i.exec(dn) || /(?:^|,\s*)MST=([^,/]+)/i.exec(dn);
    return m?.[1]?.trim() || undefined;
}

function pickOrganization(raw: any): string | undefined {
    // Tổ chức xác thực = nhà cung cấp CA (issuer), không phải O= của người ký
    const fromIssuer =
        raw?.issuerOrganization ??
        raw?.issuerOrg ??
        raw?.caName ??
        raw?.providerName ??
        raw?.tspName;
    if (fromIssuer) return String(fromIssuer).trim() || undefined;

    const issuerDn: string =
        raw?.issuerName ?? raw?.issuerDN ?? raw?.issuer ?? '';
    if (issuerDn) {
        const m = /(?:^|,\s*)O=([^,/]+)/i.exec(issuerDn);
        if (m?.[1]?.trim()) return m[1].trim();
        // Một số API chỉ trả tên issuer dạng "MISA eSign CA"
        const plain = issuerDn.trim();
        if (plain && !plain.includes('=')) return plain;
    }

    return undefined;
}

const DEFAULT_AUTH_ORG = 'MISA eSign';

function formatCertDate(raw: string | undefined): string {
    if (!raw) return '';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('vi-VN');
}

export const MisaSignatureCreatorModal: React.FC<MisaSignatureCreatorModalProps> = ({
    visible,
    onCancel,
    onSave,
    userFullName,
    mode = 'create',
    initialName,
}) => {
    const [activeTab, setActiveTab] = useState<'draw' | 'type' | 'upload'>('draw');
    const [layout, setLayout] = useState<'horizontal' | 'vertical'>('horizontal');
    const [lang, setLang] = useState<'vi' | 'en'>('vi');

    // Draw state
    const [penColor, setPenColor] = useState<string>('#1D4ED8');
    const [penThickness, setPenThickness] = useState<number>(3);

    // Type state
    const [typedText, setTypedText] = useState<string>(userFullName || '');
    const [selectedFont, setSelectedFont] = useState<string>('Dancing Script');

    // Upload state
    const [uploadedImgSrc, setUploadedImgSrc] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);

    // Content state
    const [showLabel, setShowLabel] = useState<boolean>(true);
    const [labelText, setLabelText] = useState<string>('Ký bởi:');
    const [showOwner, setShowOwner] = useState<boolean>(true);
    const [ownerText, setOwnerText] = useState<string>(userFullName || '');
    const [showTime, setShowTime] = useState<boolean>(true);
    const [timeText, setTimeText] = useState<string>('');
    const [showCert, setShowCert] = useState<boolean>(true);
    const [certText, setCertText] = useState<string>(`CN=${userFullName || 'User'}, O=BATECO, C=VN`);
    const [showOrg, setShowOrg] = useState<boolean>(true);
    const [orgText, setOrgText] = useState<string>(DEFAULT_AUTH_ORG);

    // Watermark: 'misa' | 'tick' | 'none' — chọn 1 trong 2 (mutual exclusive)
    const [watermarkMode, setWatermarkMode] = useState<'misa' | 'tick' | 'none'>('misa');

    // Scale and font settings
    const [fontSize, setFontSize] = useState<number>(14);
    const [sigScale, setSigScale] = useState<number>(1.3);
    const [sigOffsetX, setSigOffsetX] = useState<number>(0);
    const [sigOffsetY, setSigOffsetY] = useState<number>(DEFAULT_SIGNATURE_OFFSET_Y);
    const [contentOffsetX, setContentOffsetX] = useState<number>(0);
    const [contentOffsetY, setContentOffsetY] = useState<number>(0);
    const [imageName, setImageName] = useState<string>(initialName || 'Chữ ký MISA eSign');

    const [saving, setSaving] = useState(false);

    // Certificate loading state
    const [certs, setCerts] = useState<any[]>([]);
    const [selectedCertId, setSelectedCertId] = useState<string | undefined>();
    const [selectedCertMeta, setSelectedCertMeta] = useState<{ validFrom?: string; validTo?: string; taxCode?: string } | null>(null);
    const [loadingCerts, setLoadingCerts] = useState(false);

    // Pre-loaded images for canvas watermark
    const [misaLogoImg, setMisaLogoImg] = useState<HTMLImageElement | null>(null);
    const [greenTickImg, setGreenTickImg] = useState<HTMLImageElement | null>(null);

    // Canvas references
    const drawCanvasRef = useRef<HTMLCanvasElement>(null);
    const previewCanvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const lastPosRef = useRef({ x: 0, y: 0 });

    // ─── Pre-load watermark images ───
    useEffect(() => {
        const misa = new Image();
        misa.onload = () => setMisaLogoImg(misa);
        misa.src = companyLogo;
    }, []);

    useEffect(() => {
        const tick = new Image();
        tick.onload = () => setGreenTickImg(tick);
        tick.src = greenTickIcon;
    }, []);

    // ─── Load Google Fonts ───
    useEffect(() => {
        const link = document.createElement('link');
        link.href =
            'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&family=Great+Vibes&family=Pacifico&family=Alex+Brush&family=Caveat:wght@700&family=Inter:wght@400;600;700&display=swap';
        link.rel = 'stylesheet';
        document.head.appendChild(link);
        return () => { document.head.removeChild(link); };
    }, []);

    // ─── Dynamic clock ───
    useEffect(() => {
        const update = () => {
            const now = new Date();
            const pad = (n: number) => String(n).padStart(2, '0');
            const d = pad(now.getDate()), m = pad(now.getMonth() + 1), y = now.getFullYear();
            const hh = pad(now.getHours()), mm = pad(now.getMinutes()), ss = pad(now.getSeconds());
            const off = -now.getTimezoneOffset();
            const sign = off >= 0 ? '+' : '-';
            const oh = pad(Math.floor(Math.abs(off) / 60)), om = pad(Math.abs(off) % 60);
            setTimeText(`${d}/${m}/${y} ${hh}:${mm}:${ss} ${sign}${oh}:${om}`);
        };
        update();
        const iv = setInterval(update, 1000);
        return () => clearInterval(iv);
    }, []);

    // ─── Sync label by language ───
    useEffect(() => {
        setLabelText(lang === 'vi' ? 'Ký bởi:' : 'Signed by:');
    }, [lang]);

    // ─── Load certificates ───
    useEffect(() => {
        if (!visible) return;
        setImageName(initialName || 'Chữ ký MISA eSign');
        setSigOffsetX(0);
        setSigOffsetY(DEFAULT_SIGNATURE_OFFSET_Y);
        setContentOffsetX(0);
        setContentOffsetY(0);
        const load = async () => {
            setLoadingCerts(true);
            try {
                const res = await signatureService.getMisaCertificates();
                const list = unwrapMisaCertList(res) as any[];
                setCerts(list);
                if (list.length > 0) {
                    const cert = list[0];
                    applySelectedCert(cert);
                }
            } catch (err) {
                console.error('Lấy chứng thư số MISA thất bại:', err);
            } finally {
                setLoadingCerts(false);
            }
        };
        void load();
    }, [visible, userFullName, initialName]);

    const applySelectedCert = (cert: any) => {
        const key = cert.keyAlias ?? cert.certAlias ?? cert.serialNumber ?? cert.id;
        setSelectedCertId(String(key));

        const subject = cert.certName ?? cert.subjectName ?? cert.subjectDN ?? userFullName;
        setTypedText(subject);
        setOwnerText(subject);
        const serial = cert.serialNumber ?? cert.certSerial ?? '';
        const taxCode = pickTaxCode(cert);
        const validFrom = pickCertDate(cert, 'from');
        const validTo = pickCertDate(cert, 'to');

        setSelectedCertMeta({ validFrom, validTo, taxCode });

        const org = pickOrganization(cert);
        setOrgText(org || DEFAULT_AUTH_ORG);

        // Build cert text for canvas
        let text = `CN=${subject}`;
        if (serial) text += `, S/N=${serial}`;
        if (taxCode) text += `, MST=${taxCode}`;
        if (validFrom || validTo) {
            const from = formatCertDate(validFrom);
            const to = formatCertDate(validTo);
            if (from && to) text += ` | HH: ${from}–${to}`;
            else if (to) text += ` | HH đến: ${to}`;
        }
        setCertText(text);
    };

    const handleCertChange = (value: string) => {
        setSelectedCertId(value);
        const cert = certs.find((c: any) => String(c.keyAlias ?? c.certAlias ?? c.serialNumber ?? c.id) === value);
        if (cert) applySelectedCert(cert);
    };

    // ─── Trigger preview redraw ───
    useEffect(() => {
        if (visible) void updateCombinedPreview();
    }, [
        visible, activeTab, layout, lang, penColor, typedText, selectedFont, uploadedImgSrc,
        showLabel, labelText, showOwner, ownerText, showTime, timeText, showCert, certText,
        showOrg, orgText, watermarkMode, fontSize, sigScale, sigOffsetX, sigOffsetY,
        contentOffsetX, contentOffsetY, misaLogoImg, greenTickImg,
    ]);

    // ─── Init draw canvas (độ phân giải cao hơn để nét khi đưa vào preview) ───
    useEffect(() => {
        if (visible && activeTab === 'draw') {
            const canvas = drawCanvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    const cssW = canvas.offsetWidth || 400;
                    const cssH = canvas.offsetHeight || 180;
                    const dpr = Math.min(window.devicePixelRatio || 2, 2);
                    canvas.width = Math.round(cssW * dpr);
                    canvas.height = Math.round(cssH * dpr);
                    canvas.style.width = `${cssW}px`;
                    canvas.style.height = `${cssH}px`;
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                    ctx.clearRect(0, 0, cssW, cssH);
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                }
            }
        }
    }, [visible, activeTab]);

    // ─── Drawing canvas operations ───
    const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
        const canvas = drawCanvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        let clientX = 0, clientY = 0;
        if ('touches' in e) {
            if (e.touches.length === 0) return null;
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else {
            clientX = e.clientX;
            clientY = e.clientY;
        }
        // Canvas dùng setTransform(dpr) → tọa độ CSS, không nhân theo pixel buffer
        return {
            x: clientX - rect.left,
            y: clientY - rect.top,
        };
    };

    const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
        e.preventDefault();
        const pos = getCoordinates(e);
        if (!pos) return;
        isDrawingRef.current = true;
        lastPosRef.current = pos;
        const ctx = drawCanvasRef.current?.getContext('2d');
        if (ctx) { ctx.beginPath(); ctx.moveTo(pos.x, pos.y); }
    };

    const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
        if (!isDrawingRef.current) return;
        e.preventDefault();
        const pos = getCoordinates(e);
        if (!pos) return;
        const canvas = drawCanvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.lineTo(pos.x, pos.y);
                ctx.strokeStyle = penColor;
                ctx.lineWidth = penThickness;
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(pos.x, pos.y, penThickness / 2, 0, 2 * Math.PI);
                ctx.fillStyle = penColor;
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(pos.x, pos.y);
            }
        }
        lastPosRef.current = pos;
    };

    const stopDrawing = () => {
        if (isDrawingRef.current) {
            isDrawingRef.current = false;
            void updateCombinedPreview();
        }
    };

    const clearDrawing = () => {
        const canvas = drawCanvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, canvas.width, canvas.height);
            void updateCombinedPreview();
        }
    };

    // ─── Main preview rendering ───
    const updateCombinedPreview = async (options?: { forSave?: boolean }) => {
        const includeSigningTime = !options?.forSave && showTime;
        const previewCanvas = previewCanvasRef.current;
        if (!previewCanvas) return;
        const ctx = previewCanvas.getContext('2d');
        if (!ctx) return;

        const W = PREVIEW_BASE_W;
        const H = PREVIEW_BASE_H;
        const exportScale = PREVIEW_EXPORT_SCALE;
        previewCanvas.width = W * exportScale;
        previewCanvas.height = H * exportScale;
        previewCanvas.style.width = '100%';
        previewCanvas.style.maxWidth = `${W}px`;
        previewCanvas.style.height = 'auto';
        ctx.setTransform(exportScale, 0, 0, exportScale, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, W, H);

        // Build signature image
        let sigImg: HTMLCanvasElement | HTMLImageElement | null = null;
        if (activeTab === 'draw') {
            const dCanvas = drawCanvasRef.current;
            if (dCanvas) {
                const isEmpty = !dCanvas.getContext('2d')?.getImageData(0, 0, dCanvas.width, dCanvas.height).data.some(v => v !== 0);
                if (!isEmpty) sigImg = dCanvas;
            }
        } else if (activeTab === 'type') {
            const off = document.createElement('canvas');
            const typeScale = 2;
            const logicalH = 140;
            const offCtx = off.getContext('2d');
            if (offCtx) {
                offCtx.font = `italic 48px '${selectedFont}', cursive`;
                const signatureText = typedText || userFullName;
                const textWidth = Math.ceil(offCtx.measureText(signatureText).width);
                const logicalW = Math.max(360, textWidth + 100);
                off.width = logicalW * typeScale;
                off.height = logicalH * typeScale;
                offCtx.setTransform(typeScale, 0, 0, typeScale, 0, 0);
                offCtx.imageSmoothingEnabled = true;
                offCtx.imageSmoothingQuality = 'high';
                offCtx.font = `italic 48px '${selectedFont}', cursive`;
                offCtx.fillStyle = penColor;
                offCtx.textAlign = 'center';
                offCtx.textBaseline = 'middle';
                offCtx.clearRect(0, 0, logicalW, logicalH);
                offCtx.fillText(signatureText, logicalW / 2, logicalH / 2);
                sigImg = off;
            }
        } else if (activeTab === 'upload' && uploadedImgSrc) {
            sigImg = await new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('Lỗi load ảnh upload'));
                img.src = uploadedImgSrc;
            }).catch(() => null);
        }

        // Helper: draw watermark image (MISA logo or green tick)
        const drawWatermark = (img: HTMLImageElement | null, x: number, y: number, size: number, alpha = 0.18) => {
            if (!img) return;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
            ctx.restore();
        };

        /** Vẽ chữ ký/ảnh trong khung maxW×maxH, giữ nguyên tỷ lệ (không méo). */
        const drawSignatureContained = (
            img: HTMLCanvasElement | HTMLImageElement,
            centerX: number,
            centerY: number,
            maxW: number,
            maxH: number,
        ) => {
            const natW =
                'naturalWidth' in img && img.naturalWidth
                    ? img.naturalWidth
                    : img.width;
            const natH =
                'naturalHeight' in img && img.naturalHeight
                    ? img.naturalHeight
                    : img.height;
            const srcW = Math.max(1, natW);
            const srcH = Math.max(1, natH);
            const scale = Math.min(maxW / srcW, maxH / srcH);
            const dw = srcW * scale;
            const dh = srcH * scale;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, centerX - dw / 2, centerY - dh / 2, dw, dh);
        };

        if (layout === 'horizontal') {
            const splitX = Math.round(W * 0.42);
            const leftCx = Math.round(splitX / 2);
            const midY = Math.round(H / 2);
            const textAreaLeft = splitX + 20;
            const textAreaRight = W - 24;
            const textAreaW = Math.max(180, textAreaRight - textAreaLeft);

            if (sigImg) {
                ctx.save();
                drawSignatureContained(
                    sigImg,
                    leftCx + sigOffsetX,
                    midY + sigOffsetY,
                    Math.round(splitX * 0.9) * sigScale,
                    Math.round(H * 0.8) * sigScale,
                );
                ctx.restore();
            } else {
                ctx.save();
                ctx.fillStyle = '#94A3B8';
                ctx.font = "italic 13px 'Inter', sans-serif";
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('[ Vẽ / Nhập / Tải chữ ký ]', leftCx, midY);
                ctx.restore();
            }

            ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(splitX, Math.round(H * 0.12));
            ctx.lineTo(splitX, Math.round(H * 0.88));
            ctx.stroke();

            const wX = Math.round((splitX + W) / 2);
            const wY = midY;
            const wSz = Math.round(H * 0.43);
            if (watermarkMode === 'misa') drawWatermark(misaLogoImg, wX, wY, wSz);
            else if (watermarkMode === 'tick') drawWatermark(greenTickImg, wX, wY, wSz);

            const ls = fontSize + 8;
            type TextLine = { text: string; font: string; color: string; gapAfter: number };
            const lines: TextLine[] = [];
            if (showLabel || showOwner) {
                let s = '';
                if (showLabel) s += labelText + ' ';
                if (showOwner) s += ownerText;
                lines.push({
                    text: s,
                    font: `600 ${fontSize}px 'Inter', sans-serif`,
                    color: '#334155',
                    gapAfter: ls,
                });
            }
            if (showOrg && orgText.trim()) {
                lines.push({
                    text: `${lang === 'vi' ? 'Tổ chức xác thực:' : 'Organization:'} ${orgText}`,
                    font: `${fontSize - 1}px 'Inter', sans-serif`,
                    color: '#475569',
                    gapAfter: ls,
                });
            }
            if (includeSigningTime) {
                lines.push({
                    text: `${lang === 'vi' ? 'Thời gian ký:' : 'Signing time:'} ${timeText}`,
                    font: `${fontSize - 1}px 'Inter', sans-serif`,
                    color: '#334155',
                    gapAfter: ls,
                });
            } else if (showTime) {
                lines.push({ text: '', font: '', color: '', gapAfter: ls });
            }
            if (showCert) {
                ctx.save();
                ctx.font = `${fontSize - 1}px 'Inter', sans-serif`;
                const words = certText.split(', ');
                let line = '';
                for (let i = 0; i < words.length; i++) {
                    const test = line + (line ? ', ' : '') + words[i];
                    if (ctx.measureText(test).width > textAreaW && i > 0) {
                        lines.push({
                            text: line,
                            font: `${fontSize - 1}px 'Inter', sans-serif`,
                            color: '#64748B',
                            gapAfter: ls - 2,
                        });
                        line = words[i];
                    } else {
                        line = test;
                    }
                }
                if (line) {
                    lines.push({
                        text: line,
                        font: `${fontSize - 1}px 'Inter', sans-serif`,
                        color: '#64748B',
                        gapAfter: ls - 2,
                    });
                }
                ctx.restore();
            }

            const blockH = lines.reduce((sum, l, i) => {
                if (!l.text && !l.font) return sum + l.gapAfter;
                return sum + (i === lines.length - 1 ? fontSize : l.gapAfter);
            }, 0);
            let cY = Math.round((H - blockH) / 2) + contentOffsetY;
            const textX = textAreaLeft + contentOffsetX;

            ctx.save();
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            for (const l of lines) {
                if (l.text) {
                    ctx.font = l.font;
                    ctx.fillStyle = l.color;
                    ctx.fillText(l.text, textX, cY);
                }
                cY += l.gapAfter;
            }
            ctx.restore();

        } else {
            // Top: signature | Bottom: text — toạ độ theo W/H để căn giữa
            const midX = Math.round(W / 2);
            const topCy = Math.round(H * 0.23);
            const dividerY = Math.round(H * 0.44);
            const bottomTop = dividerY + 14;
            const bottomBottom = H - 18;
            const bottomMidY = Math.round((bottomTop + bottomBottom) / 2);

            if (sigImg) {
                ctx.save();
                drawSignatureContained(
                    sigImg,
                    midX + sigOffsetX,
                    topCy + sigOffsetY,
                    Math.round(W * 0.5) * sigScale,
                    Math.round(H * 0.38) * sigScale,
                );
                ctx.restore();
            } else {
                ctx.save();
                ctx.fillStyle = '#94A3B8';
                ctx.font = "italic 13px 'Inter', sans-serif";
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('[ Vẽ / Nhập / Tải chữ ký ]', midX, topCy);
                ctx.restore();
            }

            // Không vẽ đường kẻ ngang — dễ cắt xuyên ảnh chữ ký/con dấu khi layout dọc.

            const wSz = Math.round(H * 0.3);
            if (watermarkMode === 'misa') drawWatermark(misaLogoImg, midX, bottomMidY, wSz);
            else if (watermarkMode === 'tick') drawWatermark(greenTickImg, midX, bottomMidY, wSz);

            const ls = fontSize + 6;
            type TextLine = { text: string; font: string; color: string; gapAfter: number };
            const lines: TextLine[] = [];
            if (showLabel || showOwner) {
                let s = '';
                if (showLabel) s += labelText + ' ';
                if (showOwner) s += ownerText;
                lines.push({
                    text: s,
                    font: `600 ${fontSize}px 'Inter', sans-serif`,
                    color: '#334155',
                    gapAfter: ls,
                });
            }
            if (showOrg && orgText.trim()) {
                lines.push({
                    text: `${lang === 'vi' ? 'Tổ chức xác thực:' : 'Organization:'} ${orgText}`,
                    font: `${fontSize - 1}px 'Inter', sans-serif`,
                    color: '#475569',
                    gapAfter: ls,
                });
            }
            if (includeSigningTime) {
                lines.push({
                    text: `${lang === 'vi' ? 'Thời gian ký:' : 'Signing time:'} ${timeText}`,
                    font: `${fontSize - 1}px 'Inter', sans-serif`,
                    color: '#334155',
                    gapAfter: ls,
                });
            } else if (showTime) {
                lines.push({ text: '', font: '', color: '', gapAfter: ls });
            }
            if (showCert) {
                lines.push({
                    text: certText,
                    font: `${fontSize - 2}px 'Inter', sans-serif`,
                    color: '#64748B',
                    gapAfter: ls,
                });
            }

            const blockH = lines.reduce((sum, l, i) => {
                if (!l.text && !l.font) return sum + l.gapAfter;
                return sum + (i === lines.length - 1 ? fontSize : l.gapAfter);
            }, 0);
            let cY = Math.round(bottomMidY - blockH / 2) + contentOffsetY;
            const textX = midX + contentOffsetX;

            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (const l of lines) {
                if (l.text) {
                    ctx.font = l.font;
                    ctx.fillStyle = l.color;
                    ctx.fillText(l.text, textX, cY);
                }
                cY += l.gapAfter;
            }
            ctx.restore();
        }

        // Marker 1px góc dưới-trái: lúc ký nhận đúng layout (1=ngang, 2=dọc).
        if (options?.forSave) {
            const py = previewCanvas.height;
            const marker = ctx.createImageData(1, 1);
            marker.data[0] = layout === 'vertical' ? 2 : 1;
            marker.data[1] = 0x4d;
            marker.data[2] = 0x53;
            marker.data[3] = 255;
            ctx.putImageData(marker, 0, py - 1);
        }
    };

    // ─── Upload handler ───
    const handleImageUpload = async (file: File) => {
        const unsafeErr = await validateUploadFile(file);
        if (unsafeErr) {
            message.error(unsafeErr);
            return false;
        }
        setUploading(true);
        try {
            const { blob: cleanBlob, removedBackground } =
                await processSignatureBackground(file);
            const reader = new FileReader();
            reader.onload = (e) => {
                setUploadedImgSrc(e.target?.result as string);
                message.success(
                    removedBackground
                        ? '✓ Đã xóa nền & tải ảnh thành công!'
                        : '✓ Ảnh đã có nền trong suốt — giữ nguyên chữ ký',
                );
            };
            reader.readAsDataURL(cleanBlob);
        } catch {
            message.error('Không thể lọc nền ảnh chữ ký. Vui lòng chọn ảnh rõ nét.');
        } finally {
            setUploading(false);
        }
        return false;
    };

    // ─── Save handler ───
    const handleSave = async () => {
        setSaving(true);
        try {
            await updateCombinedPreview({ forSave: true });
            const previewCanvas = previewCanvasRef.current;
            if (!previewCanvas) return;
            const blob = await new Promise<Blob | null>((resolve) =>
                previewCanvas.toBlob((b) => resolve(b), 'image/png'),
            );
            if (!blob) throw new Error('Lỗi tạo ảnh chữ ký');
            const finalFile = new File([blob], `${imageName.trim().replace(/\s+/g, '_')}.png`, { type: 'image/png' });
            await onSave(finalFile, imageName.trim(), selectedCertId !== 'default' ? selectedCertId : undefined);
            message.success('Đã lưu và đồng bộ chữ ký số MISA eSign!');
            void updateCombinedPreview();
        } catch (e: any) {
            message.error(e?.message || 'Có lỗi xảy ra khi lưu chữ ký');
        } finally {
            setSaving(false);
        }
    };

    // ─── Cert meta display ───
    const certMetaDisplay = selectedCertMeta && (
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {selectedCertMeta.taxCode && (
                <Tag color="blue" icon={<SafetyCertificateOutlined />}>
                    MST: {selectedCertMeta.taxCode}
                </Tag>
            )}
            {(selectedCertMeta.validFrom || selectedCertMeta.validTo) && (
                <Tag color="green">
                    HH: {formatCertDate(selectedCertMeta.validFrom) || '?'} – {formatCertDate(selectedCertMeta.validTo) || '?'}
                </Tag>
            )}
        </div>
    );

    return (
        <Modal
            title={<Typography.Title level={4} style={{ margin: 0 }}>{mode === 'edit' ? 'Sửa ảnh Chữ ký số MISA eSign' : 'Thiết lập & Thiết kế Chữ ký số MISA eSign'}</Typography.Title>}
            open={visible}
            onCancel={onCancel}
            width={1100}
            style={{ top: 12 }}
            destroyOnHidden
            styles={{
                content: { maxHeight: '96vh', display: 'flex', flexDirection: 'column' },
                body: { overflowY: 'auto', flex: 1, minHeight: 0, paddingRight: 8, paddingBottom: 18 },
                footer: { marginTop: 0, paddingTop: 12, borderTop: '1px solid #f1f5f9' },
            }}
            footer={[
                <Button key="back" onClick={onCancel} size="large">Hủy</Button>,
                <Button key="submit" type="primary" size="large" loading={saving} onClick={handleSave}>
                    {mode === 'edit' ? 'Lưu thay thế chữ ký' : 'Lưu & Đồng bộ chữ ký'}
                </Button>,
            ]}
        >
            {/* ── 2-column settings ── */}
            <Row gutter={[28, 0]} align="top">
                {/* ── LEFT COLUMN: Preview (sticky) + Nhập chữ ký + bố cục/ngôn ngữ/kích thước ── */}
                <Col xs={24} lg={12}>
                    {/* Preview canvas – sticky inside left column */}
                    <div style={{ position: 'sticky', top: 0, zIndex: 10, background: '#fff', paddingBottom: 12 }}>
                        <Typography.Text strong style={{ display: 'block', marginBottom: 6, fontSize: 12, color: '#475569' }}>
                            Xem trước chữ ký số:
                        </Typography.Text>
                        <div style={{
                            width: '100%',
                            border: '1px dashed #cbd5e1', borderRadius: 10, padding: 8,
                            background: '#f8fafc',
                            backgroundImage: 'conic-gradient(#e2e8f0 25%, transparent 25% 50%, #e2e8f0 50% 75%, transparent 75%)',
                            backgroundSize: '18px 18px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            minHeight: 240, boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.03)',
                        }}>
                            <canvas
                                ref={previewCanvasRef}
                                style={{ maxWidth: '100%', width: '100%', height: 'auto', minHeight: 220, borderRadius: 4, background: 'transparent', display: 'block' }}
                            />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 }}>
                            <Typography.Text type="secondary" style={{ fontSize: 10 }}>
                                * PNG trong suốt – chèn vào văn bản PDF.
                            </Typography.Text>
                            {activeTab === 'draw' && (
                                <Button size="small" type="dashed" danger icon={<UndoOutlined />} onClick={clearDrawing}>
                                    Xóa nét vẽ
                                </Button>
                            )}
                        </div>
                        <Divider style={{ margin: '10px 0 0' }} />
                    </div>

                    <Tabs
                        activeKey={activeTab}
                        onChange={(k) => setActiveTab(k as any)}
                        size="middle"
                        style={{ marginBottom: 12 }}
                        items={[
                            {
                                key: 'draw',
                                label: '✏️ Vẽ chữ ký',
                                children: (
                                    <div>
                                        <div style={{
                                            width: '100%', height: 200,
                                            border: '1px solid #cbd5e1', borderRadius: 8,
                                            background: '#ffffff', position: 'relative',
                                            cursor: 'crosshair', touchAction: 'none',
                                        }}>
                                            <canvas
                                                ref={drawCanvasRef}
                                                style={{ width: '100%', height: '100%', display: 'block' }}
                                                onMouseDown={startDrawing} onMouseMove={draw}
                                                onMouseUp={stopDrawing} onMouseLeave={stopDrawing}
                                                onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing}
                                            />
                                            <div style={{ position: 'absolute', bottom: 6, left: 8, fontSize: 10, color: '#94a3b8', pointerEvents: 'none' }}>
                                                Dùng chuột hoặc màn hình cảm ứng để vẽ chữ ký
                                            </div>
                                        </div>
                                        <Row gutter={12} style={{ marginTop: 10 }}>
                                            <Col span={14}>
                                                <Form.Item label="Màu mực" style={{ marginBottom: 0 }} labelCol={{ span: 8 }} wrapperCol={{ span: 16 }}>
                                                    <Radio.Group value={penColor} onChange={(e) => setPenColor(e.target.value)} size="small">
                                                        <Radio.Button value="#1D4ED8" style={{ color: '#1D4ED8', fontWeight: 700 }}>Xanh</Radio.Button>
                                                        <Radio.Button value="#000000" style={{ color: '#000000', fontWeight: 700 }}>Đen</Radio.Button>
                                                        <Radio.Button value="#EF4444" style={{ color: '#EF4444', fontWeight: 700 }}>Đỏ</Radio.Button>
                                                    </Radio.Group>
                                                </Form.Item>
                                            </Col>
                                            <Col span={10}>
                                                <Form.Item label="Độ dày" style={{ marginBottom: 0 }}>
                                                    <Slider min={2} max={6} value={penThickness} onChange={setPenThickness} tooltip={{ formatter: v => `${v}px` }} />
                                                </Form.Item>
                                            </Col>
                                        </Row>
                                    </div>
                                ),
                            },
                            {
                                key: 'type',
                                label: '🔤 Nhập tên',
                                children: (
                                    <div>
                                        <Form.Item label="Tên chữ ký" style={{ marginBottom: 10 }}>
                                            <Input size="large" value={typedText} onChange={(e) => setTypedText(e.target.value)} placeholder="Nhập tên của bạn" />
                                        </Form.Item>
                                        <Form.Item label="Kiểu chữ" style={{ marginBottom: 10 }}>
                                            <Radio.Group value={selectedFont} onChange={(e) => setSelectedFont(e.target.value)}
                                                style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                {FONTS.map((font) => (
                                                    <Radio key={font.name} value={font.name} style={{ display: 'flex', alignItems: 'center' }}>
                                                        <span style={{
                                                            fontFamily: `'${font.name}', cursive`,
                                                            fontSize: font.name === 'Pacifico' ? 18 : 22,
                                                            color: penColor, marginLeft: 8, display: 'inline-block', minWidth: 195, lineHeight: 1.4,
                                                        }}>{typedText || userFullName}</span>
                                                        <span style={{ fontSize: 10, color: '#94a3b8', marginLeft: 6 }}>({font.label})</span>
                                                    </Radio>
                                                ))}
                                            </Radio.Group>
                                        </Form.Item>
                                        <Form.Item label="Màu chữ" style={{ marginBottom: 0 }}>
                                            <Radio.Group value={penColor} onChange={(e) => setPenColor(e.target.value)} size="small">
                                                <Radio.Button value="#1D4ED8" style={{ color: '#1D4ED8', fontWeight: 700 }}>Xanh</Radio.Button>
                                                <Radio.Button value="#000000" style={{ color: '#000000', fontWeight: 700 }}>Đen</Radio.Button>
                                                <Radio.Button value="#EF4444" style={{ color: '#EF4444', fontWeight: 700 }}>Đỏ</Radio.Button>
                                            </Radio.Group>
                                        </Form.Item>
                                    </div>
                                ),
                            },
                            {
                                key: 'upload',
                                label: '🖼️ Tải ảnh',
                                children: (
                                    <div style={{ textAlign: 'center', padding: '16px 0' }}>
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
                                            <Upload beforeUpload={handleImageUpload} showUploadList={false} accept="image/*">
                                                <Button icon={<PlusOutlined />} size="large" loading={uploading}>Chọn ảnh chữ ký</Button>
                                            </Upload>
                                            {uploadedImgSrc && (
                                                <Button 
                                                    danger 
                                                    type="dashed" 
                                                    icon={<DeleteOutlined />} 
                                                    size="large" 
                                                    onClick={() => setUploadedImgSrc(null)}
                                                >
                                                    Xóa ảnh
                                                </Button>
                                            )}
                                        </div>
                                        <Typography.Paragraph type="secondary" style={{ marginTop: 10, fontSize: 12, marginBottom: 0 }}>
                                            Ảnh có dấu/mực màu: chỉ tách nền giấy trắng, giữ nguyên nét. Ảnh chữ ký đen trắng: tự xóa nền bằng AI.
                                        </Typography.Paragraph>
                                        {uploadedImgSrc && (
                                            <div style={{ marginTop: 10, display: 'inline-block', padding: 8, border: '1px solid #cbd5e1', borderRadius: 8, background: '#f8fafc' }}>
                                                <img src={uploadedImgSrc} alt="Uploaded preview" style={{ maxHeight: 140, maxWidth: '100%', objectFit: 'contain' }} />
                                            </div>
                                        )}
                                    </div>
                                ),
                            },
                        ]}
                    />

                    <Divider style={{ margin: '8px 0 12px' }} />

                    {/* Bố cục & ngôn ngữ */}
                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item label="Bố cục" style={{ marginBottom: 10 }}>
                                <Radio.Group value={layout} onChange={(e) => setLayout(e.target.value)} size="middle">
                                    <Radio.Button value="horizontal">Ngang</Radio.Button>
                                    <Radio.Button value="vertical">Dọc</Radio.Button>
                                </Radio.Group>
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item label="Ngôn ngữ" style={{ marginBottom: 10 }}>
                                <Radio.Group value={lang} onChange={(e) => setLang(e.target.value)} size="middle">
                                    <Radio.Button value="vi">Tiếng Việt</Radio.Button>
                                    <Radio.Button value="en">English</Radio.Button>
                                </Radio.Group>
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item label="Cỡ hình vẽ" style={{ marginBottom: 10 }}>
                                <Slider min={0.8} max={2.5} step={0.1} value={sigScale} onChange={setSigScale}
                                    tooltip={{ formatter: v => `${Math.round((v || 0) * 100)}%` }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item label="Cỡ chữ" style={{ marginBottom: 10 }}>
                                <Slider min={12} max={22} value={fontSize} onChange={setFontSize}
                                    tooltip={{ formatter: v => `${v || 0}px` }} />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item label="Vị trí chữ ký X" style={{ marginBottom: 10 }}>
                                <Slider
                                    min={-90}
                                    max={90}
                                    step={1}
                                    value={sigOffsetX}
                                    onChange={setSigOffsetX}
                                    tooltip={{ formatter: v => `${v || 0}px` }}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item label="Vị trí chữ ký Y" style={{ marginBottom: 10 }}>
                                <Slider
                                    min={-100}
                                    max={60}
                                    step={1}
                                    value={sigOffsetY}
                                    onChange={setSigOffsetY}
                                    tooltip={{ formatter: v => `${v || 0}px` }}
                                />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item label="Vị trí nội dung X" style={{ marginBottom: 10 }}>
                                <Slider
                                    min={-80}
                                    max={120}
                                    step={1}
                                    value={contentOffsetX}
                                    onChange={setContentOffsetX}
                                    tooltip={{ formatter: v => `${v || 0}px` }}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item label="Vị trí nội dung Y" style={{ marginBottom: 10 }}>
                                <Slider
                                    min={-60}
                                    max={80}
                                    step={1}
                                    value={contentOffsetY}
                                    onChange={setContentOffsetY}
                                    tooltip={{ formatter: v => `${v || 0}px` }}
                                />
                            </Form.Item>
                        </Col>
                    </Row>

                    {(sigOffsetX !== 0 ||
                        sigOffsetY !== DEFAULT_SIGNATURE_OFFSET_Y ||
                        contentOffsetX !== 0 ||
                        contentOffsetY !== 0) && (
                        <Button
                            size="small"
                            type="link"
                            onClick={() => {
                                setSigOffsetX(0);
                                setSigOffsetY(DEFAULT_SIGNATURE_OFFSET_Y);
                                setContentOffsetX(0);
                                setContentOffsetY(0);
                            }}
                            style={{ padding: 0, marginTop: -4, marginBottom: 8 }}
                        >
                            Đưa chữ ký & nội dung về vị trí mặc định
                        </Button>
                    )}

                    <Form.Item label="Tên mẫu chữ ký" style={{ marginBottom: 0 }}>
                        <Input size="middle" value={imageName} onChange={(e) => setImageName(e.target.value)} placeholder="Nhập tên nhận diện chữ ký" />
                    </Form.Item>
                </Col>

                {/* ── RIGHT COLUMN: Chứng thư số + Nội dung + Watermark ── */}
                <Col xs={24} lg={12} style={{ borderLeft: '1px solid #f1f5f9', paddingLeft: 24 }}>

                    {/* Chứng thư số */}
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, color: '#1e293b' }}>
                        <SafetyCertificateOutlined style={{ marginRight: 6, color: '#4f46e5' }} />
                        Chứng thư số MISA eSign
                    </Typography.Text>
                    <Select
                        style={{ width: '100%' }}
                        loading={loadingCerts}
                        placeholder="Chọn chứng thư số"
                        value={selectedCertId}
                        onChange={handleCertChange}
                        options={
                            certs.length > 0
                                ? certs.map((c: any) => ({
                                    value: String(c.keyAlias ?? c.certAlias ?? c.serialNumber ?? c.id),
                                    label: `${c.certName ?? c.subjectName ?? 'Chứng thư số'} (S/N: ${c.serialNumber ?? 'N/A'})`,
                                }))
                                : [{ value: 'default', label: `Chứng thư mặc định (${userFullName})` }]
                        }
                    />
                    {certMetaDisplay}
                    <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 6, marginBottom: 16 }}>
                        Chứng thư số hoạt động được tự động tải từ tài khoản MISA eSign của bạn.
                    </Typography.Text>

                    <Divider style={{ margin: '0 0 12px' }} />

                    {/* Nội dung hiển thị */}
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 12, color: '#475569' }}>
                        Nội dung hiển thị trên chữ ký:
                    </Typography.Text>
                    <Typography.Paragraph type="secondary" style={{ margin: '0 0 10px', fontSize: 12 }}>
                        Thời gian ký thực tế được hệ thống tự thêm khi bạn ký văn bản, không lưu cố định trong mẫu.
                    </Typography.Paragraph>
                    <Row gutter={[8, 8]} style={{ marginBottom: 14 }}>
                        <Col span={12}><Checkbox checked={showLabel} onChange={e => setShowLabel(e.target.checked)}>Nhãn ("Ký bởi:")</Checkbox></Col>
                        <Col span={12}><Checkbox checked={showOwner} onChange={e => setShowOwner(e.target.checked)}>Tên người ký</Checkbox></Col>
                        <Col span={12}>
                            <Checkbox checked={showOrg} onChange={e => setShowOrg(e.target.checked)}>
                                Tổ chức xác thực
                            </Checkbox>
                        </Col>
                        <Col span={12}>
                            <Checkbox checked={showTime} onChange={e => setShowTime(e.target.checked)}>
                                Thời gian ký (xem trước)
                            </Checkbox>
                        </Col>
                        <Col span={12}><Checkbox checked={showCert} onChange={e => setShowCert(e.target.checked)}>Thông tin chứng thư</Checkbox></Col>
                    </Row>

                    {/* Watermark: chọn 1 trong 2 (mutual exclusive) */}
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 12, color: '#475569' }}>
                        Hình mờ phía dưới nền (chọn 1):
                    </Typography.Text>
                    <Radio.Group
                        value={watermarkMode}
                        onChange={e => setWatermarkMode(e.target.value)}
                        style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}
                    >
                        <Radio value="misa" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <img src={companyLogo} alt="Logo" style={{ width: 20, height: 20, objectFit: 'contain', marginRight: 4 }} />
                            Logo công ty
                        </Radio>
                        <Radio value="tick" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <img src={greenTickIcon} alt="Tick" style={{ width: 20, height: 20, objectFit: 'contain', marginRight: 4 }} />
                            Tích xanh xác thực
                        </Radio>
                        <Radio value="none">Không có</Radio>
                    </Radio.Group>

                    <Divider style={{ margin: '0 0 12px' }} />

                    {/* Tùy chỉnh text chi tiết */}
                    {(showLabel || showOwner || showOrg || showCert) && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                            <Typography.Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8, color: '#475569' }}>
                                Chỉnh nội dung văn bản chi tiết:
                            </Typography.Text>
                            {showLabel && (
                                <Form.Item label="Nhãn ký" style={{ marginBottom: 8 }} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }}>
                                    <Input size="small" value={labelText} onChange={e => setLabelText(e.target.value)} />
                                </Form.Item>
                            )}
                            {showOwner && (
                                <Form.Item label="Họ tên ký" style={{ marginBottom: 8 }} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }}>
                                    <Input size="small" value={ownerText} onChange={e => setOwnerText(e.target.value)} />
                                </Form.Item>
                            )}
                            {showOrg && (
                                <Form.Item label="Tổ chức XT" style={{ marginBottom: 8 }} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }}>
                                    <Input
                                        size="small"
                                        value={orgText}
                                        onChange={e => setOrgText(e.target.value)}
                                        placeholder="VD: MISA eSign"
                                    />
                                </Form.Item>
                            )}
                            {showOrg && (
                                <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: -4, marginBottom: 8 }}>
                                    Nhà cung cấp dịch vụ chứng thực chữ ký số (CA), ví dụ MISA eSign — không phải đơn vị người ký.
                                </Typography.Text>
                            )}
                            {showCert && (
                                <Form.Item label="Thông tin CTS" style={{ marginBottom: 0 }} labelCol={{ span: 7 }} wrapperCol={{ span: 17 }}>
                                    <Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} size="small" value={certText} onChange={e => setCertText(e.target.value)} />
                                </Form.Item>
                            )}
                        </div>
                    )}
                </Col>
            </Row>
        </Modal>
    );
};
