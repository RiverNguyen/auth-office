import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  Input,
  Modal,
  Radio,
  Space,
  Tabs,
  Typography,
  Upload,
  message,
} from "antd";
import { DeleteOutlined, UploadOutlined } from "@ant-design/icons";

const FONTS = [
  { name: "Dancing Script", label: "Dancing Script (Mềm mại)" },
  { name: "Great Vibes", label: "Great Vibes (Mềm mại cổ điển)" },
  { name: "Pacifico", label: "Pacifico (Hiện đại/Đậm nét)" },
  { name: "Alex Brush", label: "Alex Brush (Tinh tế/Mảnh)" },
  { name: "Caveat", label: "Caveat (Viết tay thân thiện)" },
];

type Props = {
  visible: boolean;
  onCancel: () => void;
  onSave: (file: File) => Promise<void>;
  userFullName: string;
  initialDisplayName?: string;
};

function getLastName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] || value;
}

export const ApprovalSignatureCreatorModal: React.FC<Props> = ({
  visible,
  onCancel,
  onSave,
  userFullName,
  initialDisplayName,
}) => {
  const [activeTab, setActiveTab] = useState<"type" | "draw" | "upload">(
    "type",
  );
  const [displayName, setDisplayName] = useState(
    initialDisplayName || getLastName(userFullName),
  );
  const [fullName, setFullName] = useState(userFullName);
  const [font, setFont] = useState("Dancing Script");
  const [penColor, setPenColor] = useState("#1d4ed8");
  const [uploadedSrc, setUploadedSrc] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const link = document.createElement("link");
    link.href =
      "https://fonts.googleapis.com/css2?family=Alex+Brush&family=Caveat:wght@700&family=Dancing+Script:wght@700&family=Great+Vibes&family=Pacifico&family=Inter:wght@400;600;700&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    setDisplayName(initialDisplayName || getLastName(userFullName));
    setFullName(userFullName);
  }, [initialDisplayName, userFullName, visible]);

  useEffect(() => {
    if (!visible) return;
    const rafId = requestAnimationFrame(drawPreview);
    const timeoutId = window.setTimeout(drawPreview, 120);
    void document.fonts?.ready.then(drawPreview);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
    };
  }, [activeTab, displayName, fullName, font, penColor, uploadedSrc, visible]);

  useEffect(() => {
    if (!visible || activeTab !== "draw") return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const cssWidth = canvas.offsetWidth || 520;
    canvas.width = Math.round(cssWidth);
    canvas.height = 150;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = penColor;
  }, [activeTab, visible]);

  const canvasPoint = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const evt = "touches" in e ? e.touches[0] : e;
    if (!evt) return null;
    return {
      x: (evt.clientX - rect.left) * (canvas.width / rect.width),
      y: (evt.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    e.preventDefault();
    const p = canvasPoint(e);
    if (!p) return;
    drawingRef.current = true;
    lastPointRef.current = p;
    const ctx = drawCanvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    }
  };

  const draw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const p = canvasPoint(e);
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!p || !ctx) return;
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 3;
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = penColor;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    lastPointRef.current = p;
  };

  const stopDrawing = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    drawPreview();
  };

  const clearDrawCanvas = () => {
    const canvas = drawCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawPreview();
  };

  const drawImageContain = (
    ctx: CanvasRenderingContext2D,
    img: HTMLCanvasElement | HTMLImageElement,
    box: { x: number; y: number; w: number; h: number },
  ) => {
    const iw = img instanceof HTMLCanvasElement ? img.width : img.naturalWidth;
    const ih = img instanceof HTMLCanvasElement ? img.height : img.naturalHeight;
    const scale = Math.min(box.w / Math.max(iw, 1), box.h / Math.max(ih, 1));
    const w = iw * scale;
    const h = ih * scale;
    ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
  };

  const drawStrokeContent = (
    ctx: CanvasRenderingContext2D,
    source: HTMLCanvasElement,
    box: { x: number; y: number; w: number; h: number },
  ) => {
    const sourceCtx = source.getContext("2d");
    if (!sourceCtx) return;
    const { width, height } = source;
    const data = sourceCtx.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] > 0) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    if (minX > maxX || minY > maxY) return;
    const pad = 8;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(width, maxX + pad);
    maxY = Math.min(height, maxY + pad);
    const sw = Math.max(1, maxX - minX);
    const sh = Math.max(1, maxY - minY);
    const scale = Math.min(box.w / sw, box.h / sh, 1);
    const dw = sw * scale;
    const dh = sh * scale;

    ctx.drawImage(
      source,
      minX,
      minY,
      sw,
      sh,
      box.x + (box.w - dw) / 2,
      box.y + (box.h - dh) / 2,
      dw,
      dh,
    );
  };

  const drawPreview = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = 520;
    const H = 210;
    canvas.width = W;
    canvas.height = H;
    ctx.clearRect(0, 0, W, H);

    const drawTypedName = (topY = 82) => {
      ctx.fillStyle = penColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 66px "${font}", cursive`;
      ctx.fillText(displayName || getLastName(fullName || userFullName), W / 2, topY);
      ctx.font = `700 34px "${font}", cursive`;
      ctx.fillText(fullName || userFullName, W / 2, topY + 72);
    };

    const drawFullNameOnly = (y = 165) => {
      ctx.fillStyle = penColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 34px "${font}", cursive`;
      ctx.fillText(fullName || userFullName, W / 2, y);
    };

    if (activeTab === "type") {
      drawTypedName(74);
      return;
    }

    if (activeTab === "draw") {
      const drawing = drawCanvasRef.current;
      if (drawing) {
        drawStrokeContent(ctx, drawing, { x: 45, y: 18, w: 430, h: 105 });
      }
      drawFullNameOnly(165);
      return;
    }

    if (activeTab === "upload" && uploadedSrc) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, W, H);
        drawImageContain(ctx, img, { x: 45, y: 22, w: 430, h: 105 });
        drawFullNameOnly(165);
      };
      img.src = uploadedSrc;
      return;
    }

    drawTypedName(74);
  };

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => setUploadedSrc(String(e.target?.result || ""));
    reader.readAsDataURL(file);
    setActiveTab("upload");
    return false;
  };

  const handleSave = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("Không thể tạo ảnh ký duyệt");
      await onSave(new File([blob], "approval-signature.png", { type: "image/png" }));
      onCancel();
    } catch (err: any) {
      message.error(err?.message || "Không thể lưu ảnh ký duyệt");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Tạo ảnh ký duyệt"
      open={visible}
      onCancel={onCancel}
      width={760}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onCancel}>
          Hủy
        </Button>,
        <Button key="save" type="primary" loading={saving} onClick={handleSave}>
          Lưu ảnh ký duyệt
        </Button>,
      ]}
    >
      <Space direction="vertical" size={14} style={{ width: "100%" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <Typography.Text strong>Tên hiển thị</Typography.Text>
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ví dụ: Tuấn"
            />
          </div>
          <div>
            <Typography.Text strong>Họ và tên đầy đủ</Typography.Text>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ví dụ: Phạm Anh Tuấn"
            />
          </div>
        </div>

        <div>
          <Typography.Text strong>Kiểu chữ</Typography.Text>
          <Radio.Group
            value={font}
            onChange={(e) => setFont(e.target.value)}
            style={{ display: "block", marginTop: 8 }}
          >
            <Space direction="vertical" size={8} style={{ width: "100%" }}>
              {FONTS.map((item) => (
                <Radio key={item.name} value={item.name} style={{ width: "100%" }}>
                  <span
                    style={{
                      display: "inline-grid",
                      gridTemplateColumns: "190px 1fr",
                      alignItems: "center",
                      gap: 16,
                      minWidth: 520,
                    }}
                  >
                    <span
                      style={{
                        color: penColor,
                        fontFamily: `"${item.name}", cursive`,
                        fontSize: 27,
                        fontWeight: 700,
                        lineHeight: 1.05,
                      }}
                    >
                      {fullName || "Phạm Anh Tuấn"}
                    </span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      ({item.label})
                    </Typography.Text>
                  </span>
                </Radio>
              ))}
            </Space>
          </Radio.Group>
        </div>

        <div style={{ maxWidth: 160 }}>
          <Typography.Text strong>Màu bút</Typography.Text>
          <Input
            type="color"
            value={penColor}
            onChange={(e) => setPenColor(e.target.value)}
          />
        </div>

        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as typeof activeTab)}
          items={[
            {
              key: "type",
              label: "Nhập chữ",
              children: (
                <Typography.Text type="secondary">
                  Hệ thống tạo chữ ký từ tên hiển thị và font đã chọn.
                </Typography.Text>
              ),
            },
            {
              key: "draw",
              label: "Vẽ",
              children: (
                <div>
                  <canvas
                    ref={drawCanvasRef}
                    style={{
                      width: "100%",
                      height: 150,
                      border: "1px dashed #cbd5e1",
                      borderRadius: 10,
                      background: "#fff",
                      touchAction: "none",
                    }}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={stopDrawing}
                  />
                  <Button
                    size="small"
                    icon={<DeleteOutlined />}
                    onClick={clearDrawCanvas}
                    style={{ marginTop: 8 }}
                  >
                    Xóa nét vẽ
                  </Button>
                </div>
              ),
            },
            {
              key: "upload",
              label: "Tải ảnh",
              children: (
                <Upload
                  accept=".png,.jpg,.jpeg,.webp"
                  showUploadList={false}
                  beforeUpload={handleUpload}
                >
                  <Button icon={<UploadOutlined />}>Chọn ảnh chữ ký</Button>
                </Upload>
              ),
            },
          ]}
        />

        <div>
          <Typography.Text strong>Xem trước</Typography.Text>
          <div
            style={{
              marginTop: 8,
              padding: 14,
              borderRadius: 12,
              border: "1px solid #e2e8f0",
              background:
                "radial-gradient(#e5e7eb 0.5px, transparent 0.5px), #fff",
              backgroundSize: "16px 16px",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <canvas
              ref={previewCanvasRef}
              style={{ width: 520, maxWidth: "100%", height: "auto" }}
            />
          </div>
        </div>
      </Space>
    </Modal>
  );
};
