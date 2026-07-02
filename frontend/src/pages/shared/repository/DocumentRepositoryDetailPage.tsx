import React, { useEffect, useState } from "react";
import { Button, Card, Descriptions, Result, Space, Spin, Tag, message } from "antd";
import { ArrowLeftOutlined, DownloadOutlined, FileProtectOutlined } from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import dayjs from "dayjs";
import repositoryFileService, {
  RepositoryFile,
  RepositoryOnlyOfficeConfig,
} from "@/services/repositoryFileService";
import { OnlyOfficeEditorFrame } from "@/components/editor/OnlyOfficeEditorModal";

const formatSize = (bytes: number) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

const DocumentRepositoryDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [messageApi, contextHolder] = message.useMessage();
  const [file, setFile] = useState<RepositoryFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [onlyOffice, setOnlyOffice] = useState<RepositoryOnlyOfficeConfig | null>(null);
  const [onlyOfficeLoading, setOnlyOfficeLoading] = useState(false);

  useEffect(() => {
    const fileId = Number(id);
    if (!Number.isFinite(fileId) || fileId <= 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    repositoryFileService
      .getFile(fileId)
      .then(setFile)
      .catch((error: any) => {
        messageApi.error(error?.response?.data?.message ?? "Không tải được chi tiết file");
        setFile(null);
      })
      .finally(() => setLoading(false));
  }, [id, messageApi]);

  useEffect(() => {
    if (!file) return;
    const mime = String(file.mimeType ?? "").toLowerCase();
    const name = String(file.originalName || file.fileName || "").toLowerCase();
    const canOnlyOfficePreview = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|csv)$/.test(name);
    const canPreview =
      mime.includes("pdf") ||
      mime.startsWith("image/") ||
      name.endsWith(".pdf") ||
      /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name);

    setOnlyOffice(null);
    if (canOnlyOfficePreview) {
      setPreviewUrl(null);
      setPreviewLoading(false);
      setOnlyOfficeLoading(true);
      repositoryFileService
        .getOnlyOfficeConfig(file.id)
        .then(setOnlyOffice)
        .catch(() => setOnlyOffice(null))
        .finally(() => setOnlyOfficeLoading(false));
      return;
    }

    if (!canPreview) {
      setPreviewUrl(null);
      return;
    }

    let objectUrl: string | null = null;
    let cancelled = false;
    setPreviewLoading(true);
    repositoryFileService
      .getFileBlob(file.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => setPreviewUrl(null))
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const handleDownload = async () => {
    if (!file) return;
    setDownloading(true);
    try {
      await repositoryFileService.downloadFile(file);
    } catch (error: any) {
      messageApi.error(error?.response?.data?.message ?? error?.message ?? "Không tải được file");
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: 360, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {contextHolder}
        <Spin size="large" />
      </div>
    );
  }

  if (!file) {
    return (
      <div style={{ padding: 24 }}>
        {contextHolder}
        <Result
          status="404"
          title="Không tìm thấy file"
          subTitle="File không tồn tại hoặc bạn không có quyền xem."
          extra={<Button onClick={() => navigate("/repository")}>Quay lại kho văn bản</Button>}
        />
      </div>
    );
  }

  return (
    <div style={{ padding: 24 }}>
      {contextHolder}
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/repository")} />
          <div>
            <h1 className="page-title" style={{ marginBottom: 4 }}>{file.title}</h1>
            <div className="page-subtitle">{file.originalName}</div>
          </div>
        </div>
        <Button type="primary" icon={<DownloadOutlined />} loading={downloading} onClick={handleDownload}>
          Tải xuống
        </Button>
      </div>

      <Card
        title={
          <Space>
            <FileProtectOutlined />
            <span>Chi tiết file kho văn bản</span>
          </Space>
        }
      >
        <Descriptions bordered column={1} size="middle">
          <Descriptions.Item label="Tên hiển thị">{file.title}</Descriptions.Item>
          <Descriptions.Item label="Tên file gốc">{file.originalName}</Descriptions.Item>
          <Descriptions.Item label="Mô tả">{file.description || "—"}</Descriptions.Item>
          <Descriptions.Item label="Chế độ">
            {file.visibility === "public" ? <Tag color="green">Public</Tag> : <Tag color="purple">Private</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Người upload">{file.Uploader?.fullName ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Dung lượng">{formatSize(file.fileSize)}</Descriptions.Item>
          <Descriptions.Item label="Ngày upload">
            {file.createdAt ? dayjs(file.createdAt).format("DD/MM/YYYY HH:mm") : "—"}
          </Descriptions.Item>
          {file.visibility === "private" && (
            <Descriptions.Item label="Người được xem">
              {file.Viewers?.length ? (
                <Space wrap>
                  {file.Viewers.map((viewer) => (
                    <Tag key={viewer.User.id}>{viewer.User.fullName}</Tag>
                  ))}
                </Space>
              ) : (
                "Chỉ người upload"
              )}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <Card title="Xem trước" style={{ marginTop: 16 }}>
        {onlyOfficeLoading ? (
          <div style={{ height: 720, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Spin tip="Đang mở ONLYOFFICE..." />
          </div>
        ) : onlyOffice ? (
          <OnlyOfficeEditorFrame
            onlyOffice={onlyOffice}
            height={1100}
            emptyText="Không mở được file bằng ONLYOFFICE."
          />
        ) : previewLoading ? (
          <div style={{ height: 360, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Spin />
          </div>
        ) : previewUrl ? (
          String(file.mimeType ?? "").toLowerCase().startsWith("image/") ||
          /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.originalName || file.fileName) ? (
            <div style={{ textAlign: "center", background: "#0f172a0a", borderRadius: 12, padding: 16 }}>
              <img src={previewUrl} alt={file.title} style={{ maxWidth: "100%", maxHeight: 720, objectFit: "contain" }} />
            </div>
          ) : (
            <iframe
              title={file.title}
              src={previewUrl}
              style={{ width: "100%", height: 1100, border: 0, borderRadius: 12, background: "#111827" }}
            />
          )
        ) : (
          <Result
            status="info"
            title="File này chưa hỗ trợ xem trước"
            subTitle="Bạn có thể tải file xuống để xem trên máy. Hiện hệ thống hỗ trợ preview PDF và ảnh."
            extra={<Button type="primary" icon={<DownloadOutlined />} onClick={handleDownload}>Tải xuống</Button>}
          />
        )}
      </Card>
    </div>
  );
};

export default DocumentRepositoryDetailPage;
