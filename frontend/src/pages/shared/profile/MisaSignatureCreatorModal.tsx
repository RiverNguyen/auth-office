import React, { useEffect, useRef, useState } from 'react';
import {
    Modal, Tabs, Form, Radio, Checkbox, Input, Slider, Button,
    Upload, Row, Col, message, Typography, Select, Divider, Tag,
} from 'antd';
import { PlusOutlined, UndoOutlined, SafetyCertificateOutlined, DeleteOutlined } from '@ant-design/icons';
import { processSignatureBackground } from '@/utils/imageUtils';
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

const DEFAULT_SIGNATURE_OFFSET_Y = -50;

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

    // Watermark: 'misa' | 'tick' | 'none' — chọn 1 trong 2 (mutual exclusive)
    const [watermarkMode, setWatermarkMode] = useState<'misa' | 'tick' | 'none'>('misa');

    // Scale and font settings
    const [fontSize, setFontSize] = useState<number>(12);
    const [sigScale, setSigScale] = useState<number>(1.0);
    const [sigOffsetX, setSigOffsetX] = useState<number>(0);
    const [sigOffsetY, setSigOffsetY] = useState<number>(DEFAULT_SIGNATURE_OFFSET_Y);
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
        watermarkMode, fontSize, sigScale, sigOffsetX, sigOffsetY, misaLogoImg, greenTickImg,
    ]);

    // ─── Init draw canvas ───
    useEffect(() => {
        if (visible && activeTab === 'draw') {
            const canvas = drawCanvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    canvas.width = canvas.offsetWidth || 400;
                    canvas.height = canvas.offsetHeight || 160;
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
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
        return {
            x: (clientX - rect.left) * (canvas.width / rect.width),
            y: (clientY - rect.top) * (canvas.height / rect.height),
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

        const W = 600, H = 240;
        previewCanvas.width = W;
        previewCanvas.height = H;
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
            off.height = 120;
            const offCtx = off.getContext('2d');
            if (offCtx) {
                offCtx.font = `italic 38px '${selectedFont}', cursive`;
                const signatureText = typedText || userFullName;
                const textWidth = Math.ceil(offCtx.measureText(signatureText).width);
                off.width = Math.max(300, textWidth + 80);
                offCtx.font = `italic 38px '${selectedFont}', cursive`;
                offCtx.fillStyle = penColor;
                offCtx.textAlign = 'center';
                offCtx.textBaseline = 'middle';
                offCtx.clearRect(0, 0, off.width, off.height);
                offCtx.fillText(signatureText, off.width / 2, 60);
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
            ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
            ctx.restore();
        };

        if (layout === 'horizontal') {
            // Left (0-240): signature | Right (240-600): text
            if (sigImg) {
                ctx.save();
                const sigW = 220 * sigScale, sigH = 100 * sigScale;
                ctx.drawImage(sigImg, 120 + sigOffsetX - sigW / 2, 120 + sigOffsetY - sigH / 2, sigW, sigH);
                ctx.restore();
            } else {
                ctx.save();
                ctx.fillStyle = '#94A3B8';
                ctx.font = "italic 13px 'Inter', sans-serif";
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('[ Vẽ / Nhập / Tải chữ ký ]', 120, 120);
                ctx.restore();
            }

            // Divider
            ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(240, 40); ctx.lineTo(240, 200); ctx.stroke();

            // Watermark behind text
            const wX = 420, wY = 120, wSz = 110;
            if (watermarkMode === 'misa') drawWatermark(misaLogoImg, wX, wY, wSz);
            else if (watermarkMode === 'tick') drawWatermark(greenTickImg, wX, wY, wSz);

            // Text details
            ctx.save();
            ctx.textAlign = 'left'; ctx.textBaseline = 'top';
            ctx.fillStyle = '#334155';
            let cY = 50;
            const ls = fontSize + 8;

            if (showLabel || showOwner) {
                ctx.font = `600 ${fontSize}px 'Inter', sans-serif`;
                let s = '';
                if (showLabel) s += labelText + ' ';
                if (showOwner) s += ownerText;
                ctx.fillText(s, 260, cY);
                cY += ls;
            }
            if (includeSigningTime) {
                ctx.font = `${fontSize - 1}px 'Inter', sans-serif`;
                ctx.fillText(`${lang === 'vi' ? 'Thời gian ký:' : 'Signing time:'} ${timeText}`, 260, cY);
                cY += ls;
            } else if (showTime) {
                // Khi lưu mẫu, chừa đúng dòng này để backend điền thời gian ký realtime.
                cY += ls;
            }
            if (showCert) {
                ctx.font = `${fontSize - 1}px 'Inter', sans-serif`;
                ctx.fillStyle = '#64748B';
                const maxW = 320;
                const words = certText.split(', ');
                let line = '';
                for (let i = 0; i < words.length; i++) {
                    const test = line + (line ? ', ' : '') + words[i];
                    if (ctx.measureText(test).width > maxW && i > 0) {
                        ctx.fillText(line, 260, cY);
                        cY += ls - 2;
                        line = words[i];
                    } else { line = test; }
                }
                if (line) ctx.fillText(line, 260, cY);
            }
            ctx.restore();

        } else {
            // Top (0-120): signature | Bottom (120-240): text
            if (sigImg) {
                ctx.save();
                const sigW = 260 * sigScale, sigH = 90 * sigScale;
                ctx.drawImage(sigImg, 300 + sigOffsetX - sigW / 2, 60 + sigOffsetY - sigH / 2, sigW, sigH);
                ctx.restore();
            } else {
                ctx.save();
                ctx.fillStyle = '#94A3B8';
                ctx.font = "italic 13px 'Inter', sans-serif";
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('[ Vẽ / Nhập / Tải chữ ký ]', 300, 60);
                ctx.restore();
            }

            ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(100, 120); ctx.lineTo(500, 120); ctx.stroke();

            const wX = 300, wY = 175, wSz = 80;
            if (watermarkMode === 'misa') drawWatermark(misaLogoImg, wX, wY, wSz);
            else if (watermarkMode === 'tick') drawWatermark(greenTickImg, wX, wY, wSz);

            ctx.save();
            ctx.textAlign = 'center'; ctx.textBaseline = 'top';
            ctx.fillStyle = '#334155';
            let cY = 135;
            const ls = fontSize + 6;

            if (showLabel || showOwner) {
                ctx.font = `600 ${fontSize}px 'Inter', sans-serif`;
                let s = '';
                if (showLabel) s += labelText + ' ';
                if (showOwner) s += ownerText;
                ctx.fillText(s, 300, cY);
                cY += ls;
            }
            if (includeSigningTime) {
                ctx.font = `${fontSize - 1}px 'Inter', sans-serif`;
                ctx.fillText(`${lang === 'vi' ? 'Thời gian ký:' : 'Signing time:'} ${timeText}`, 300, cY);
                cY += ls;
            } else if (showTime) {
                // Khi lưu mẫu, chừa đúng dòng này để backend điền thời gian ký realtime.
                cY += ls;
            }
            if (showCert) {
                ctx.font = `${fontSize - 2}px 'Inter', sans-serif`;
                ctx.fillStyle = '#64748B';
                ctx.fillText(certText, 300, cY);
            }
            ctx.restore();
        }
    };

    // ─── Upload handler ───
    const handleImageUpload = async (file: File) => {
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
            const blob = await new Promise<Blob | null>((resolve) => previewCanvas.toBlob(b => resolve(b), 'image/png'));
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
                            minHeight: 150, boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.03)',
                        }}>
                            <canvas
                                ref={previewCanvasRef}
                                style={{ maxWidth: '100%', height: 'auto', borderRadius: 4, background: 'transparent', display: 'block' }}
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
                                            width: '100%', height: 155,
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
                                            Hệ thống tự động tách nền trắng → trong suốt.
                                        </Typography.Paragraph>
                                        {uploadedImgSrc && (
                                            <div style={{ marginTop: 10, display: 'inline-block', padding: 8, border: '1px solid #cbd5e1', borderRadius: 8, background: '#f8fafc' }}>
                                                <img src={uploadedImgSrc} alt="Uploaded preview" style={{ maxHeight: 80, maxWidth: '100%', objectFit: 'contain' }} />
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
                                <Slider min={0.6} max={1.5} step={0.1} value={sigScale} onChange={setSigScale}
                                    tooltip={{ formatter: v => `${Math.round((v || 0) * 100)}%` }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item label="Cỡ chữ" style={{ marginBottom: 10 }}>
                                <Slider min={10} max={16} value={fontSize} onChange={setFontSize}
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

                    {(sigOffsetX !== 0 || sigOffsetY !== DEFAULT_SIGNATURE_OFFSET_Y) && (
                        <Button
                            size="small"
                            type="link"
                            onClick={() => {
                                setSigOffsetX(0);
                                setSigOffsetY(DEFAULT_SIGNATURE_OFFSET_Y);
                            }}
                            style={{ padding: 0, marginTop: -4, marginBottom: 8 }}
                        >
                            Đưa chữ ký về vị trí mặc định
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
                    {(showLabel || showOwner || showCert) && (
                        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}>
                            <Typography.Text strong style={{ fontSize: 11, display: 'block', marginBottom: 8, color: '#475569' }}>
                                Chỉnh nội dung văn bản chi tiết:
                            </Typography.Text>
                            {showLabel && (
                                <Form.Item label="Nhãn ký" style={{ marginBottom: 8 }} labelCol={{ span: 6 }} wrapperCol={{ span: 18 }}>
                                    <Input size="small" value={labelText} onChange={e => setLabelText(e.target.value)} />
                                </Form.Item>
                            )}
                            {showOwner && (
                                <Form.Item label="Họ tên ký" style={{ marginBottom: 8 }} labelCol={{ span: 6 }} wrapperCol={{ span: 18 }}>
                                    <Input size="small" value={ownerText} onChange={e => setOwnerText(e.target.value)} />
                                </Form.Item>
                            )}
                            {showCert && (
                                <Form.Item label="Thông tin CTS" style={{ marginBottom: 0 }} labelCol={{ span: 6 }} wrapperCol={{ span: 18 }}>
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
