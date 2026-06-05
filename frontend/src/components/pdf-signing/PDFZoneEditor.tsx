import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { Button, Space, message, Segmented, Tooltip } from 'antd';
import {
    DeleteOutlined,
    ClearOutlined,
    SaveOutlined,
    LeftOutlined,
    RightOutlined,
    ZoomInOutlined,
    ZoomOutOutlined,
    EditOutlined,
    SelectOutlined,
    HighlightOutlined,
    CheckOutlined,
} from '@ant-design/icons';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface SignatureZone {
    id: string;
    page: number;
    xPercent: number;
    yPercent: number;
    wPercent: number;
    hPercent: number;
    assigneeName?: string;
}

type Props = {
    pdfUrl: string;
    onSaveZones?: (zones: SignatureZone[]) => Promise<void>;
    initialZones?: SignatureZone[];
    onClose?: () => void;
    /** Gọn trong tab soạn thảo — khu vực cuộn cao cố định, không gọi onClose sau lưu. */
    embedded?: boolean;
    /** Độ rộng hiển thị trang PDF (px). Mặc định embedded 520, full 600. */
    pageWidth?: number;
    /** Chỉ vẽ vùng ký nháy (ẩn Ký nội bộ). */
    initialSignOnly?: boolean;
};

const PDFZoneEditor: React.FC<Props> = ({
    pdfUrl,
    onSaveZones,
    initialZones = [],
    onClose,
    embedded = false,
    pageWidth,
    initialSignOnly = false,
}) => {
    const [numPages, setNumPages] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);
    const [zoom, setZoom] = useState(1);
    const [mode, setMode] = useState<'select' | 'draw'>('select');
    const [isDrawing, setIsDrawing] = useState(false);
    const [startPos, setStartPos] = useState<{ x: number; y: number } | null>(null);
    const [zones, setZones] = useState<SignatureZone[]>(initialZones);
    const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [drawType, setDrawType] = useState<'signature' | 'initial'>('initial');

    useEffect(() => {
        if (initialSignOnly) setDrawType('initial');
    }, [initialSignOnly]);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const pageRef = useRef<HTMLDivElement>(null);

    // Generate unique zone ID
    const generateZoneId = () => `zone-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Get zones for current page
    const currentPageZones = zones.filter(z => z.page === currentPage);

    // Handle mouse down for drawing
    const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
        if (mode !== 'draw') return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        setStartPos({ x, y });
        
        if (drawType === 'signature') {
            const hasExistingSignature = zones.some(z => z.assigneeName?.includes('Ký nội bộ') || z.assigneeName === 'Vùng ký');
            if (hasExistingSignature) {
                message.warning('Mỗi văn bản chỉ cho phép có 01 vùng Ký nội bộ.');
                return;
            }
        }

        setIsDrawing(true);
    };

    // Redraw canvas with zones
    const redrawCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Clear canvas
        ctx.fillStyle = 'rgba(255, 255, 255, 0)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw zones for current page
        currentPageZones.forEach(zone => {
            if (zone.page !== currentPage) return;

            const x = zone.xPercent * canvas.width;
            const y = zone.yPercent * canvas.height;
            const w = zone.wPercent * canvas.width;
            const h = zone.hPercent * canvas.height;

            // Draw rectangle
            const isSelected = zone.id === selectedZoneId;
            ctx.strokeStyle = isSelected ? '#ff7a45' : '#52c41a';
            ctx.lineWidth = isSelected ? 3 : 2;
            ctx.strokeRect(x, y, w, h);

            // Draw label
            ctx.fillStyle = isSelected ? '#ff7a45' : '#52c41a';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            const label = zone.assigneeName || 'Vùng ký';
            ctx.fillText(label, x + 5, y + 5);

            // Draw selection handles if selected
            if (isSelected) {
                const handles = [
                    { x: x - 5, y: y - 5 }, // top-left
                    { x: x + w + 5, y: y - 5 }, // top-right
                    { x: x - 5, y: y + h + 5 }, // bottom-left
                    { x: x + w + 5, y: y + h + 5 }, // bottom-right
                ];
                ctx.fillStyle = '#ff7a45';
                handles.forEach(handle => {
                    ctx.fillRect(handle.x - 3, handle.y - 3, 6, 6);
                });
            }
        });
    }, [currentPageZones, currentPage, selectedZoneId]);

    // Redraw when zones/selection changes
    useEffect(() => {
        redrawCanvas();
    }, [redrawCanvas]);

    // Handle canvas resize
    const resizeCanvas = useCallback(() => {
        if (!pageRef.current || !canvasRef.current) return;

        const pageElement = pageRef.current.querySelector('canvas');
        if (!pageElement) return;

        const rect = pageElement.getBoundingClientRect();
        const canvas = canvasRef.current;

        canvas.width = rect.width;
        canvas.height = rect.height;
        canvas.style.position = 'absolute';
        canvas.style.left = rect.left - pageElement.getBoundingClientRect().left + 'px';
        canvas.style.top = '0px';

        redrawCanvas();
    }, [redrawCanvas]);

    // Handle page load
    const onDocumentLoadSuccess = (pdf: any) => {
        setNumPages(pdf.numPages);
        setTimeout(resizeCanvas, 100);
    };

    // Handle page render completion
    useEffect(() => {
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
        return () => window.removeEventListener('resize', resizeCanvas);
    }, [currentPage, zoom, resizeCanvas]);

    // Handle mouse move for live preview
    const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!isDrawing || !startPos || mode !== 'draw') return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const currentX = e.clientX - rect.left;
        const currentY = e.clientY - rect.top;

        // Redraw and show live preview
        redrawCanvas();

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.strokeStyle = 'rgba(82, 196, 26, 0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(
            startPos.x,
            startPos.y,
            currentX - startPos.x,
            currentY - startPos.y
        );
    };

    // Handle mouse up
    const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
        if (!isDrawing || !startPos || mode !== 'draw') return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;

        const x = Math.min(startPos.x, endX);
        const y = Math.min(startPos.y, endY);
        const w = Math.abs(endX - startPos.x);
        const h = Math.abs(endY - startPos.y);

        // Only create zone if it has minimum size
        if (w > 20 && h > 20) {
            // Count existing zones for naming
            const allInitials = zones.filter(z => z.assigneeName?.includes('Ký nháy'));
            const initCount = allInitials.length;

            const label = drawType === 'initial' 
                ? `Ký nháy ${initCount + 1}` 
                : `Ký nội bộ`;

            const newZone: SignatureZone = {
                id: generateZoneId(),
                page: currentPage,
                xPercent: x / canvas.width,
                yPercent: y / canvas.height,
                wPercent: w / canvas.width,
                hPercent: h / canvas.height,
                assigneeName: label,
            };

            setZones([...zones, newZone]);
            setSelectedZoneId(newZone.id);
            // After drawing, switch to select mode to allow moving/renaming
            setMode('select');
        }

        setIsDrawing(false);
        setStartPos(null);
    };

    // Delete selected zone
    const deleteSelectedZone = () => {
        if (!selectedZoneId) return;
        setZones(zones.filter(z => z.id !== selectedZoneId));
        setSelectedZoneId(null);
    };

    // Clear all zones in current page
    const clearPageZones = () => {
        setZones(zones.filter(z => z.page !== currentPage));
        setSelectedZoneId(null);
    };

    // Save zones
    const handleSaveZones = async () => {
        if (zones.length === 0) {
            message.warning('Vui lòng vẽ ít nhất 1 vùng ký');
            return;
        }

        setSaving(true);
        try {
            if (onSaveZones) {
                await onSaveZones(zones);
            } else {
                message.success('Đã lưu vùng ký thành công');
            }
            onClose?.();
        } catch (err: any) {
            message.error(err?.message || 'Lưu vùng ký thất bại');
        } finally {
            setSaving(false);
        }
    };

    // Rename zone
    const renameZone = () => {
        if (!selectedZoneId) return;

        const zone = zones.find(z => z.id === selectedZoneId);
        if (!zone) return;

        const newName = prompt(`Nhập tên vùng ký (hiện tại: "${zone.assigneeName || 'Không có tên'}"):`);
        if (newName !== null) {
            setZones(
                zones.map(z =>
                    z.id === selectedZoneId ? { ...z, assigneeName: newName || undefined } : z
                )
            );
        }
    };

    const resolvedPageWidth = pageWidth ?? (embedded ? 520 : 600);

    return (
        <div
            ref={containerRef}
            style={{
                display: 'flex',
                flexDirection: 'column',
                gap: embedded ? 8 : 12,
                height: embedded ? 'auto' : '100%',
                minHeight: embedded ? 0 : undefined,
                padding: embedded ? '8px' : '12px',
                background: 'var(--bg-container)',
                borderRadius: '8px',
            }}
        >
            {/* Toolbar */}
            <div
                style={{
                    display: 'flex',
                    gap: 12,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    position: embedded ? 'relative' : 'sticky',
                    top: 0,
                    zIndex: 5,
                    paddingBottom: 4,
                    paddingTop: embedded ? 0 : 4,
                    background: 'var(--bg-container)',
                }}
            >
                <Segmented
                    value={mode}
                    onChange={(value) => setMode(value as any)}
                    options={[
                        { label: 'Chọn', value: 'select', icon: <SelectOutlined /> },
                        { label: 'Vẽ', value: 'draw', icon: <EditOutlined /> },
                    ]}
                />

                {mode === 'draw' && !initialSignOnly && (
                    <Segmented
                        size="small"
                        value={drawType}
                        onChange={(value) => setDrawType(value as any)}
                        options={[
                            { label: 'Ký nội bộ', value: 'signature', icon: <HighlightOutlined /> },
                            { label: 'Ký nháy', value: 'initial', icon: <CheckOutlined /> },
                        ]}
                    />
                )}
                {mode === 'draw' && initialSignOnly && (
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#6366f1' }}>
                        Loại vùng: Ký nháy
                    </span>
                )}

                <Space split={<span style={{ color: 'var(--border-color)' }}>|</span>}>
                    <Tooltip title="Phóng to">
                        <Button
                            type="text"
                            size="small"
                            icon={<ZoomInOutlined />}
                            onClick={() => setZoom(Math.min(zoom + 0.1, 3))}
                        />
                    </Tooltip>
                    <Tooltip title="Thu nhỏ">
                        <Button
                            type="text"
                            size="small"
                            icon={<ZoomOutOutlined />}
                            onClick={() => setZoom(Math.max(zoom - 0.1, 0.5))}
                        />
                    </Tooltip>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {Math.round(zoom * 100)}%
                    </span>
                </Space>

                <Space split={<span style={{ color: 'var(--border-color)' }}>|</span>}>
                    <Tooltip title="Đổi tên vùng">
                        <Button
                            type="text"
                            size="small"
                            disabled={!selectedZoneId}
                            onClick={renameZone}
                        >
                            Tên
                        </Button>
                    </Tooltip>
                    <Tooltip title="Xóa vùng">
                        <Button
                            type="text"
                            size="small"
                            danger
                            disabled={!selectedZoneId}
                            icon={<DeleteOutlined />}
                            onClick={deleteSelectedZone}
                        />
                    </Tooltip>
                    <Tooltip title="Xóa tất cả vùng trong trang">
                        <Button
                            type="text"
                            size="small"
                            danger
                            disabled={currentPageZones.length === 0}
                            icon={<ClearOutlined />}
                            onClick={clearPageZones}
                        />
                    </Tooltip>
                </Space>

                <div style={{ flex: 1 }} />

                <Space>
                    <Button type="primary" onClick={handleSaveZones} loading={saving} icon={<SaveOutlined />}>
                        Lưu vùng ký
                    </Button>
                </Space>
            </div>

            {/* Page info */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    padding: '0 8px',
                }}
            >
                <Space>
                    <Button
                        type="text"
                        size="small"
                        icon={<LeftOutlined />}
                        disabled={currentPage <= 1}
                        onClick={() => setCurrentPage(currentPage - 1)}
                    />
                    <span>Trang {currentPage} / {numPages}</span>
                    <Button
                        type="text"
                        size="small"
                        icon={<RightOutlined />}
                        disabled={currentPage >= numPages}
                        onClick={() => setCurrentPage(currentPage + 1)}
                    />
                </Space>
                <span>Vùng ký: {currentPageZones.length}</span>
            </div>

            {/* PDF Viewer with Canvas Overlay */}
            <div
                ref={pageRef}
                style={{
                    flex: embedded ? 'none' : 1,
                    position: 'relative',
                    overflow: 'auto',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    background: '#f5f5f5',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'center',
                    maxHeight: embedded ? 'min(52vh, 480px)' : undefined,
                    minHeight: embedded ? 280 : undefined,
                }}
            >
                <div style={{ position: 'relative' }}>
                    <Document file={pdfUrl} onLoadSuccess={onDocumentLoadSuccess}>
                        <Page
                            pageNumber={currentPage}
                            width={resolvedPageWidth * zoom}
                            renderTextLayer={false}
                            renderAnnotationLayer={false}
                        />
                    </Document>
                    <canvas
                        ref={canvasRef}
                        onMouseDown={handleCanvasMouseDown}
                        onMouseMove={handleCanvasMouseMove}
                        onMouseUp={handleCanvasMouseUp}
                        onMouseLeave={() => {
                            if (isDrawing) {
                                setIsDrawing(false);
                                setStartPos(null);
                                redrawCanvas();
                            }
                        }}
                        onClick={(e) => {
                            if (mode === 'select') {
                                const canvas = canvasRef.current;
                                if (!canvas) return;
                                const rect = canvas.getBoundingClientRect();
                                const x = (e.clientX - rect.left) / canvas.width;
                                const y = (e.clientY - rect.top) / canvas.height;

                                // Find clicked zone
                                const clicked = currentPageZones.find(zone => {
                                    return (
                                        x >= zone.xPercent &&
                                        x <= zone.xPercent + zone.wPercent &&
                                        y >= zone.yPercent &&
                                        y <= zone.yPercent + zone.hPercent
                                    );
                                });

                                setSelectedZoneId(clicked?.id ?? null);
                            }
                        }}
                        style={{
                            cursor: mode === 'draw' ? 'crosshair' : 'pointer',
                            display: 'block',
                        }}
                    />
                </div>
            </div>

            {/* Zone List */}
            {zones.length > 0 && (
                <div
                    style={{
                        maxHeight: '120px',
                        overflowY: 'auto',
                        padding: '8px',
                        background: 'var(--bg-elevated)',
                        borderRadius: '6px',
                        fontSize: 12,
                    }}
                >
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>Danh sách vùng ký ({zones.length}):</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {zones.map(zone => (
                            <div
                                key={zone.id}
                                onClick={() => {
                                    setSelectedZoneId(zone.id);
                                    setCurrentPage(zone.page);
                                }}
                                style={{
                                    padding: '4px 8px',
                                    background: zone.id === selectedZoneId ? '#fff7e6' : 'var(--bg-container)',
                                    border:
                                        zone.id === selectedZoneId
                                            ? '1px solid var(--primary)'
                                            : '1px solid var(--border-color)',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                }}
                            >
                                Trang {zone.page}: {zone.assigneeName || 'Vùng ký'}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default PDFZoneEditor;
