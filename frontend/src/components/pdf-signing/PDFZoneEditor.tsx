import React, { useRef, useState, useCallback, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Button, Space, message, Segmented, Tooltip } from "antd";
import {
  DeleteOutlined,
  ClearOutlined,
  SaveOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
  EditOutlined,
  SelectOutlined,
  HighlightOutlined,
  CheckOutlined,
  AuditOutlined,
} from "@ant-design/icons";
import type { SignatureZoneType } from "./types";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface SignatureZone {
  id: string;
  page: number;
  xPercent: number;
  yPercent: number;
  wPercent: number;
  hPercent: number;
  assigneeName?: string;
  signatureType?: SignatureZoneType;
  signerSequence?: number;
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
  /** Chỉ vẽ vùng ký nháy (ẩn Ký số). */
  initialSignOnly?: boolean;
};

type ResizeHandle = "tl" | "tr" | "bl" | "br";
type ZoneInteraction = {
  type: "move" | "resize";
  page: number;
  zoneId: string;
  startX: number;
  startY: number;
  original: SignatureZone;
  handle?: ResizeHandle;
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
  const [mode, setMode] = useState<"select" | "draw">("select");
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState<{
    page: number;
    x: number;
    y: number;
  } | null>(null);
  const [zones, setZones] = useState<SignatureZone[]>(initialZones);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drawType, setDrawType] = useState<
    "signature" | "approval" | "initial"
  >(initialSignOnly ? "initial" : "approval");
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null);
  const [zoneInteraction, setZoneInteraction] =
    useState<ZoneInteraction | null>(null);

  useEffect(() => {
    setDrawType(initialSignOnly ? "initial" : "approval");
  }, [initialSignOnly]);

  const containerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const canvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});

  // Generate unique zone ID
  const generateZoneId = () =>
    `zone-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

  // Get zones for current page
  const currentPageZones = zones.filter((z) => z.page === currentPage);

  const getCanvasPoint = (
    canvas: HTMLCanvasElement,
    e: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const getZoneRect = (zone: SignatureZone, canvas: HTMLCanvasElement) => ({
    x: zone.xPercent * canvas.width,
    y: zone.yPercent * canvas.height,
    w: zone.wPercent * canvas.width,
    h: zone.hPercent * canvas.height,
  });

  const hitResizeHandle = (
    zone: SignatureZone,
    canvas: HTMLCanvasElement,
    x: number,
    y: number,
  ): ResizeHandle | null => {
    const rect = getZoneRect(zone, canvas);
    const handles: Array<{ handle: ResizeHandle; x: number; y: number }> = [
      { handle: "tl", x: rect.x, y: rect.y },
      { handle: "tr", x: rect.x + rect.w, y: rect.y },
      { handle: "bl", x: rect.x, y: rect.y + rect.h },
      { handle: "br", x: rect.x + rect.w, y: rect.y + rect.h },
    ];
    const size = 10;
    return (
      handles.find(
        (h) => Math.abs(x - h.x) <= size && Math.abs(y - h.y) <= size,
      )?.handle ?? null
    );
  };

  const hitZone = (
    pageNumber: number,
    canvas: HTMLCanvasElement,
    x: number,
    y: number,
  ) => {
    return [...zones]
      .reverse()
      .filter((zone) => zone.page === pageNumber)
      .find((zone) => {
        const rect = getZoneRect(zone, canvas);
        return (
          x >= rect.x &&
          x <= rect.x + rect.w &&
          y >= rect.y &&
          y <= rect.y + rect.h
        );
      });
  };

  // Handle mouse down for drawing/selecting zones
  const handleCanvasMouseDown = (
    pageNumber: number,
    e: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRefs.current[pageNumber];
    if (!canvas) return;

    const { x, y } = getCanvasPoint(canvas, e);

    setCurrentPage(pageNumber);

    if (mode === "select") {
      const selectedZone = selectedZoneId
        ? zones.find(
            (zone) => zone.id === selectedZoneId && zone.page === pageNumber,
          )
        : undefined;
      const handle = selectedZone
        ? hitResizeHandle(selectedZone, canvas, x, y)
        : null;
      const hit =
        selectedZone && handle
          ? selectedZone
          : hitZone(pageNumber, canvas, x, y);

      setSelectedZoneId(hit?.id ?? null);
      if (hit) {
        setZoneInteraction({
          type: handle ? "resize" : "move",
          page: pageNumber,
          zoneId: hit.id,
          startX: x,
          startY: y,
          original: { ...hit },
          handle: handle ?? undefined,
        });
      }
      return;
    }

    if (mode !== "draw") return;
    setStartPos({ page: pageNumber, x, y });

    if (drawType === "signature") {
      const hasExistingSignature = zones.some(
        (z) =>
          z.signatureType === "INTERNAL" ||
          z.assigneeName?.includes("Ký số") ||
          z.assigneeName?.includes("Ký nội bộ") ||
          z.assigneeName === "Vùng ký",
      );
      if (hasExistingSignature) {
        message.warning("Mỗi văn bản chỉ cho phép có 01 vùng Ký số.");
        return;
      }
    }

    setIsDrawing(true);
  };

  // Redraw canvas with zones
  const redrawCanvas = useCallback(
    (pageNumber: number) => {
      const canvas = canvasRefs.current[pageNumber];
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Xóa thật — fill trong suốt không clear được, kéo sẽ loang chồng khung preview
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      zones
        .filter((zone) => zone.page === pageNumber)
        .forEach((zone) => {
          const isSelected = zone.id === selectedZoneId;
          const x = zone.xPercent * canvas.width;
          const y = zone.yPercent * canvas.height;
          const w = zone.wPercent * canvas.width;
          const h = zone.hPercent * canvas.height;

          const label = zone.assigneeName || "Vùng ký";
          const zoneColor =
            zone.signatureType === "INITIAL" || label.includes("Ký nháy")
              ? "#52c41a"
              : zone.signatureType === "APPROVAL" || label.includes("Ký duyệt")
                ? "#1677ff"
                : "#7c3aed";
          ctx.strokeStyle = isSelected ? "#ff7a45" : zoneColor;
          ctx.lineWidth = isSelected ? 3 : 2;
          ctx.strokeRect(x, y, w, h);

          ctx.fillStyle = isSelected ? "#ff7a45" : zoneColor;
          ctx.font = "bold 12px sans-serif";
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillText(label, x + 5, y + 5);

          // Draw selection handles if selected
          if (isSelected) {
            const handles = [
              { x: x - 5, y: y - 5 }, // top-left
              { x: x + w + 5, y: y - 5 }, // top-right
              { x: x - 5, y: y + h + 5 }, // bottom-left
              { x: x + w + 5, y: y + h + 5 }, // bottom-right
            ];
            ctx.fillStyle = "#ff7a45";
            handles.forEach((handle) => {
              ctx.fillRect(handle.x - 3, handle.y - 3, 6, 6);
            });
          }
        });
    },
    [selectedZoneId, zones],
  );

  const redrawAllCanvases = useCallback(() => {
    for (let page = 1; page <= numPages; page += 1) {
      redrawCanvas(page);
    }
  }, [numPages, redrawCanvas]);

  // Redraw when zones/selection changes
  useEffect(() => {
    redrawAllCanvases();
  }, [redrawAllCanvases]);

  // Handle canvas resize
  const resizeCanvas = useCallback(
    (pageNumber: number) => {
      const pageRef = pageRefs.current[pageNumber];
      const overlayCanvas = canvasRefs.current[pageNumber];
      if (!pageRef || !overlayCanvas) return;

      const pageElement = pageRef.querySelector(
        ".react-pdf__Page__canvas",
      ) as HTMLCanvasElement | null;
      if (!pageElement) return;

      const rect = pageElement.getBoundingClientRect();

      overlayCanvas.width = rect.width;
      overlayCanvas.height = rect.height;
      overlayCanvas.style.position = "absolute";
      overlayCanvas.style.left = "0px";
      overlayCanvas.style.top = "0px";
      overlayCanvas.style.width = `${rect.width}px`;
      overlayCanvas.style.height = `${rect.height}px`;

      redrawCanvas(pageNumber);
    },
    [redrawCanvas],
  );

  const resizeAllCanvases = useCallback(() => {
    for (let page = 1; page <= numPages; page += 1) {
      resizeCanvas(page);
    }
  }, [numPages, resizeCanvas]);

  // Handle page load
  const onDocumentLoadSuccess = (pdf: any) => {
    setPdfLoadError(null);
    setNumPages(pdf.numPages);
    setTimeout(resizeAllCanvases, 100);
  };

  const onDocumentLoadError = (error: Error) => {
    console.error("Failed to load PDF in zone editor", { pdfUrl, error });
    setPdfLoadError(error.message || "Không tải được file PDF");
  };

  // Handle page render completion
  useEffect(() => {
    resizeAllCanvases();
    window.addEventListener("resize", resizeAllCanvases);
    return () => window.removeEventListener("resize", resizeAllCanvases);
  }, [resizeAllCanvases, zoom]);

  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const centerY = containerRect.top + containerRect.height / 2;
    let closestPage = currentPage;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (let page = 1; page <= numPages; page += 1) {
      const el = pageRefs.current[page];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const pageCenter = rect.top + rect.height / 2;
      const distance = Math.abs(pageCenter - centerY);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestPage = page;
      }
    }
    if (closestPage !== currentPage) setCurrentPage(closestPage);
  }, [currentPage, numPages]);

  // Handle mouse move for live preview
  const handleCanvasMouseMove = (
    pageNumber: number,
    e: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRefs.current[pageNumber];
    if (!canvas) return;

    if (zoneInteraction && zoneInteraction.page === pageNumber) {
      const { x: currentX, y: currentY } = getCanvasPoint(canvas, e);
      const dx = currentX - zoneInteraction.startX;
      const dy = currentY - zoneInteraction.startY;
      const original = getZoneRect(zoneInteraction.original, canvas);
      const minSize = 20;
      let nextX = original.x;
      let nextY = original.y;
      let nextW = original.w;
      let nextH = original.h;

      if (zoneInteraction.type === "move") {
        nextX = Math.min(
          Math.max(0, original.x + dx),
          canvas.width - original.w,
        );
        nextY = Math.min(
          Math.max(0, original.y + dy),
          canvas.height - original.h,
        );
      } else {
        const handle = zoneInteraction.handle;
        if (handle?.includes("l")) {
          nextX = Math.min(original.x + dx, original.x + original.w - minSize);
          nextW = original.x + original.w - nextX;
        }
        if (handle?.includes("r")) {
          nextW = Math.max(minSize, original.w + dx);
        }
        if (handle?.includes("t")) {
          nextY = Math.min(original.y + dy, original.y + original.h - minSize);
          nextH = original.y + original.h - nextY;
        }
        if (handle?.includes("b")) {
          nextH = Math.max(minSize, original.h + dy);
        }
        if (nextX + nextW > canvas.width) nextW = canvas.width - nextX;
        if (nextY + nextH > canvas.height) nextH = canvas.height - nextY;
        nextX = Math.max(0, nextX);
        nextY = Math.max(0, nextY);
      }

      setZones((prev) =>
        prev.map((zone) =>
          zone.id === zoneInteraction.zoneId
            ? {
                ...zone,
                xPercent: nextX / canvas.width,
                yPercent: nextY / canvas.height,
                wPercent: nextW / canvas.width,
                hPercent: nextH / canvas.height,
              }
            : zone,
        ),
      );
      return;
    }

    if (!isDrawing || !startPos || mode !== "draw") return;
    if (startPos.page !== pageNumber) return;

    const { x: currentX, y: currentY } = getCanvasPoint(canvas, e);

    // Redraw and show live preview
    redrawCanvas(pageNumber);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const x = Math.min(startPos.x, currentX);
    const y = Math.min(startPos.y, currentY);
    const w = Math.abs(currentX - startPos.x);
    const h = Math.abs(currentY - startPos.y);

    ctx.strokeStyle =
      drawType === "initial"
        ? "#52c41a"
        : drawType === "approval"
          ? "#1677ff"
          : "#7c3aed";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(124, 58, 237, 0.08)";
    if (drawType === "initial") ctx.fillStyle = "rgba(82, 196, 26, 0.08)";
    if (drawType === "approval") ctx.fillStyle = "rgba(22, 119, 255, 0.08)";
    ctx.fillRect(x, y, w, h);
  };

  // Handle mouse up
  const handleCanvasMouseUp = (
    pageNumber: number,
    e: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    if (zoneInteraction) {
      setZoneInteraction(null);
      return;
    }

    if (!isDrawing || !startPos || mode !== "draw") return;
    if (startPos.page !== pageNumber) return;

    const canvas = canvasRefs.current[pageNumber];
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
      const allInitials = zones.filter((z) =>
        z.assigneeName?.includes("Ký nháy"),
      );
      const allApprovals = zones.filter((z) =>
        z.assigneeName?.includes("Ký duyệt"),
      );
      const initCount = allInitials.length;
      const approvalCount = allApprovals.length;
      const signerSequence =
        drawType === "initial"
          ? initCount + 1
          : drawType === "approval"
            ? approvalCount + 1
            : undefined;

      const label =
        drawType === "initial"
          ? `Ký nháy ${signerSequence}`
          : drawType === "approval"
            ? `Ký duyệt ${signerSequence}`
            : "Ký số";

      const signatureType: SignatureZoneType =
        drawType === "initial"
          ? "INITIAL"
          : drawType === "approval"
            ? "APPROVAL"
            : "INTERNAL";

      const newZone: SignatureZone = {
        id: generateZoneId(),
        page: pageNumber,
        xPercent: x / canvas.width,
        yPercent: y / canvas.height,
        wPercent: w / canvas.width,
        hPercent: h / canvas.height,
        assigneeName: label,
        signatureType,
        signerSequence,
      };

      setZones([...zones, newZone]);
      setSelectedZoneId(newZone.id);
      // After drawing, switch to select mode to allow moving/renaming
      setMode("select");
    }

    setIsDrawing(false);
    setStartPos(null);
  };

  // Delete selected zone
  const deleteSelectedZone = () => {
    if (!selectedZoneId) return;
    setZones(zones.filter((z) => z.id !== selectedZoneId));
    setSelectedZoneId(null);
  };

  // Clear all zones in current page
  const clearPageZones = () => {
    setZones(zones.filter((z) => z.page !== currentPage));
    setSelectedZoneId(null);
  };

  // Save zones
  const handleSaveZones = async () => {
    if (zones.length === 0) {
      message.warning("Vui lòng vẽ ít nhất 1 vùng ký");
      return;
    }

    setSaving(true);
    try {
      if (onSaveZones) {
        await onSaveZones(zones);
      } else {
        message.success("Đã lưu vùng ký thành công");
      }
      onClose?.();
    } catch (err: any) {
      message.error(err?.message || "Lưu vùng ký thất bại");
    } finally {
      setSaving(false);
    }
  };

  // Rename zone
  const renameZone = () => {
    if (!selectedZoneId) return;

    const zone = zones.find((z) => z.id === selectedZoneId);
    if (!zone) return;

    const newName = prompt(
      `Nhập tên vùng ký (hiện tại: "${zone.assigneeName || "Không có tên"}"):`,
    );
    if (newName !== null) {
      setZones(
        zones.map((z) =>
          z.id === selectedZoneId
            ? { ...z, assigneeName: newName || undefined }
            : z,
        ),
      );
    }
  };

  const resolvedPageWidth = pageWidth ?? (embedded ? 520 : 600);
  const pageNumbers = Array.from({ length: numPages }, (_, index) => index + 1);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: embedded ? 8 : 12,
        height: embedded ? "auto" : "100%",
        minHeight: embedded ? 0 : undefined,
        padding: embedded ? "8px" : "12px",
        background: "var(--bg-container)",
        borderRadius: "8px",
      }}
    >
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          position: embedded ? "relative" : "sticky",
          top: 0,
          zIndex: 5,
          paddingBottom: 4,
          paddingTop: embedded ? 0 : 4,
          background: "var(--bg-container)",
        }}
      >
        <div className="pdf-zone-toolbar-group">
          <Segmented
            className="pdf-zone-segmented"
            value={mode}
            onChange={(value) => setMode(value as any)}
            options={[
              { label: "Chọn", value: "select", icon: <SelectOutlined /> },
              { label: "Vẽ vùng", value: "draw", icon: <EditOutlined /> },
            ]}
          />
        </div>

        {mode === "draw" && !initialSignOnly && (
          <div className="pdf-zone-toolbar-group pdf-zone-toolbar-group-accent">
            <Segmented
              className="pdf-zone-segmented pdf-zone-type-segmented"
              value={drawType}
              onChange={(value) => setDrawType(value as any)}
              options={[
                { label: "Ký nháy", value: "initial", icon: <CheckOutlined /> },
                {
                  label: "Ký duyệt",
                  value: "approval",
                  icon: <AuditOutlined />,
                },
                {
                  label: "Ký số",
                  value: "signature",
                  icon: <HighlightOutlined />,
                },
              ]}
            />
          </div>
        )}
        {mode === "draw" && initialSignOnly && (
          <span style={{ fontSize: 12, fontWeight: 600, color: "#6366f1" }}>
            Loại vùng: Ký nháy
          </span>
        )}

        <Space split={<span style={{ color: "var(--border-color)" }}>|</span>}>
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
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {Math.round(zoom * 100)}%
          </span>
        </Space>

        <Space split={<span style={{ color: "var(--border-color)" }}>|</span>}>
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
          <Button
            type="primary"
            onClick={handleSaveZones}
            loading={saving}
            icon={<SaveOutlined />}
          >
            Lưu vùng ký
          </Button>
        </Space>
      </div>

      {/* Page info */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 12,
          color: "var(--text-secondary)",
          padding: "0 8px",
        }}
      >
        <span>
          Trang đang xem {currentPage} / {numPages}
        </span>
        <span>Vùng ký: {currentPageZones.length}</span>
      </div>

      {/* PDF Viewer with Canvas Overlay */}
      <div
        className="pdf-zone-editor-viewer"
        ref={containerRef}
        onScroll={handleScroll}
        style={{
          flex: embedded ? "none" : 1,
          position: "relative",
          overflow: "auto",
          border: "1px solid var(--border-color)",
          borderRadius: "6px",
          background: "#f5f5f5",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          maxHeight: embedded ? "min(52vh, 480px)" : undefined,
          minHeight: embedded ? 280 : undefined,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
            padding: 18,
            minWidth: resolvedPageWidth * zoom + 36,
          }}
        >
          {pdfLoadError ? (
            <div style={{ padding: 16, color: "#cf1322", fontSize: 13 }}>
              Không tải được PDF: {pdfLoadError}
            </div>
          ) : null}
          <Document
            file={pdfUrl}
            onLoadSuccess={onDocumentLoadSuccess}
            onLoadError={onDocumentLoadError}
          >
            {pageNumbers.map((pageNumber) => (
              <div
                key={pageNumber}
                ref={(el) => {
                  pageRefs.current[pageNumber] = el;
                }}
                style={{
                  position: "relative",
                  background: "#fff",
                  marginBottom: pageNumber < numPages ? 32 : 0,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    zIndex: 3,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(255, 255, 255, 0.92)",
                    border: "1px solid #dbeafe",
                    color: "#2563eb",
                    fontSize: 11,
                    fontWeight: 700,
                    boxShadow: "0 2px 8px rgba(15, 23, 42, 0.08)",
                    pointerEvents: "none",
                  }}
                >
                  Trang {pageNumber}
                </div>
                <Page
                  pageNumber={pageNumber}
                  width={resolvedPageWidth * zoom}
                  renderTextLayer={false}
                  renderAnnotationLayer={false}
                  onRenderSuccess={() => {
                    setTimeout(() => resizeCanvas(pageNumber), 0);
                  }}
                />
                <canvas
                  ref={(el) => {
                    canvasRefs.current[pageNumber] = el;
                  }}
                  onMouseDown={(e) => handleCanvasMouseDown(pageNumber, e)}
                  onMouseMove={(e) => handleCanvasMouseMove(pageNumber, e)}
                  onMouseUp={(e) => handleCanvasMouseUp(pageNumber, e)}
                  onMouseLeave={() => {
                    if (zoneInteraction?.page === pageNumber) {
                      setZoneInteraction(null);
                    }
                    if (isDrawing && startPos?.page === pageNumber) {
                      setIsDrawing(false);
                      setStartPos(null);
                      redrawCanvas(pageNumber);
                    }
                  }}
                  onClick={(e) => {
                    setCurrentPage(pageNumber);
                    if (mode === "select") {
                      const canvas = canvasRefs.current[pageNumber];
                      if (!canvas) return;
                      const rect = canvas.getBoundingClientRect();
                      const x = (e.clientX - rect.left) / canvas.width;
                      const y = (e.clientY - rect.top) / canvas.height;

                      const clicked = zones
                        .filter((zone) => zone.page === pageNumber)
                        .find((zone) => {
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
                    cursor:
                      mode === "draw"
                        ? "crosshair"
                        : zoneInteraction
                          ? "grabbing"
                          : "pointer",
                    display: "block",
                    position: "absolute",
                    left: 0,
                    top: 0,
                  }}
                />
              </div>
            ))}
          </Document>
        </div>
      </div>

      {/* Zone List */}
      {zones.length > 0 && (
        <div
          style={{
            maxHeight: "120px",
            overflowY: "auto",
            padding: "8px",
            background: "var(--bg-elevated)",
            borderRadius: "6px",
            fontSize: 12,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 8 }}>
            Danh sách vùng ký ({zones.length}):
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {zones.map((zone) => (
              <div
                key={zone.id}
                onClick={() => {
                  setSelectedZoneId(zone.id);
                  setCurrentPage(zone.page);
                  pageRefs.current[zone.page]?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  });
                }}
                style={{
                  padding: "4px 8px",
                  background:
                    zone.id === selectedZoneId
                      ? "#fff7e6"
                      : "var(--bg-container)",
                  border:
                    zone.id === selectedZoneId
                      ? "1px solid var(--primary)"
                      : "1px solid var(--border-color)",
                  borderRadius: "4px",
                  cursor: "pointer",
                  transition: "all 0.2s",
                }}
              >
                Trang {zone.page}: {zone.assigneeName || "Vùng ký"}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default PDFZoneEditor;
