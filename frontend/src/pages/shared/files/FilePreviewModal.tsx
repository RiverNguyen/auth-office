import React, { useEffect, useState } from "react";
import { Button, Modal, Result, Spin, Tooltip } from "antd";
import { CloseOutlined, DownloadOutlined, LeftOutlined, RightOutlined } from "@ant-design/icons";
import { OnlyOfficeEditorFrame } from "@/components/editor/OnlyOfficeEditorModal";
import type { FsNode } from "@/services/fsService";
import fsService from "./drive";
import { FileIcon, errorText, extOf, formatSize } from "./fileVisuals";

type Kind = "image" | "pdf" | "video" | "audio" | "text" | "office" | "none";

const KINDS: [RegExp, Kind][] = [
  [/^(png|jpe?g|gif|webp|svg|bmp|avif)$/, "image"],
  [/^pdf$/, "pdf"],
  [/^(mp4|webm|mov|ogv)$/, "video"],
  [/^(mp3|wav|m4a|ogg|oga|flac)$/, "audio"],
  [/^(txt|md|json|xml|log|csv|yml|yaml|ini|sql)$/, "text"],
  [/^(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$/, "office"],
];

export const previewKind = (name: string): Kind => KINDS.find(([re]) => re.test(extOf(name)))?.[1] ?? "none";

const TEXT_LIMIT = 1024 * 1024;

type Content =
  | { kind: "url"; url: string }
  | { kind: "text"; text: string; truncated: boolean }
  | { kind: "office"; onlyOffice: { documentServerUrl: string; config: Record<string, unknown> } };

/** Xem trước file ngay trong trang, chuyển file trước/sau bằng nút hoặc phím ←/→ (kiểu Google Drive). */
const FilePreviewModal: React.FC<{
  files: FsNode[];
  fileId: string | null;
  onChange: (id: string | null) => void;
  onDownload: (n: FsNode) => void;
}> = ({ files, fileId, onChange, onDownload }) => {
  const index = files.findIndex((f) => f.id === fileId);
  const file = index >= 0 ? files[index] : null;
  const kind = file ? previewKind(file.name) : "none";
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!file || kind === "none") return;
    let cancelled = false;
    setContent(null);
    setError(null);
    setLoading(true);
    const load = async (): Promise<Content> => {
      if (kind === "office") return { kind: "office", onlyOffice: await fsService.onlyOfficeConfig(file.id) };
      const url = await fsService.downloadUrl(file.id, true);
      if (kind !== "text") return { kind: "url", url };
      const res = await fetch(url, { headers: { Range: `bytes=0-${TEXT_LIMIT - 1}` } });
      return { kind: "text", text: await res.text(), truncated: file.size > TEXT_LIMIT };
    };
    load()
      .then((c) => !cancelled && setContent(c))
      .catch((e) => !cancelled && setError(errorText(e, "Không tải được nội dung file")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [file?.id, file?.updatedAt, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "ArrowLeft" && index > 0) onChange(files[index - 1].id);
      if (e.key === "ArrowRight" && index < files.length - 1) onChange(files[index + 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [file, files, index, onChange]);

  const bodyHeight = "calc(100vh - 150px)";

  const body = () => {
    if (!file) return null;
    if (kind === "none") {
      return (
        <Result
          icon={<FileIcon node={file} size={72} />}
          title="Chưa hỗ trợ xem trước loại file này"
          subTitle={`${file.name} · ${formatSize(file.size)}`}
          extra={
            <Button type="primary" icon={<DownloadOutlined />} onClick={() => onDownload(file)}>
              Tải xuống
            </Button>
          }
        />
      );
    }
    if (error) return <Result status="warning" title="Không xem trước được" subTitle={error} />;
    if (loading || !content) return <Spin size="large" />;
    if (content.kind === "office") {
      return (
        <div style={{ width: "100%", alignSelf: "stretch" }}>
          <OnlyOfficeEditorFrame
            onlyOffice={content.onlyOffice}
            height={Math.max(700, window.innerHeight - 170)}
            emptyText="Không mở được file bằng ONLYOFFICE."
          />
        </div>
      );
    }
    if (content.kind === "text") {
      return (
        <pre className="fm-preview-text">
          {content.text}
          {content.truncated && "\n\n… (chỉ hiển thị 1 MB đầu, tải xuống để xem đầy đủ)"}
        </pre>
      );
    }
    if (kind === "image") return <img className="fm-preview-media" src={content.url} alt={file.name} />;
    if (kind === "video") return <video className="fm-preview-media" src={content.url} controls autoPlay />;
    if (kind === "audio") return <audio src={content.url} controls autoPlay />;
    return <iframe className="fm-preview-frame" title={file.name} src={content.url} />;
  };

  return (
    <Modal
      open={!!file}
      onCancel={() => onChange(null)}
      footer={null}
      closable={false}
      width="96vw"
      style={{ top: 16, maxWidth: 1600 }}
      styles={{ body: { padding: 0 } }}
      destroyOnHidden
    >
      {file && (
        <div className="fm-preview">
          <div className="fm-preview-head">
            <FileIcon node={file} size={20} />
            <span className="fm-preview-name" title={file.name}>
              {file.name}
            </span>
            <span className="fm-preview-count">
              {index + 1} / {files.length}
            </span>
            <Tooltip title="Tải xuống">
              <Button type="text" icon={<DownloadOutlined />} onClick={() => onDownload(file)} aria-label="Tải xuống" />
            </Tooltip>
            <Tooltip title="Đóng (Esc)">
              <Button type="text" icon={<CloseOutlined />} onClick={() => onChange(null)} aria-label="Đóng" />
            </Tooltip>
          </div>
          <div className="fm-preview-body" style={{ height: bodyHeight }}>
            {index > 0 && (
              <Button
                className="fm-preview-nav is-prev"
                shape="circle"
                size="large"
                icon={<LeftOutlined />}
                onClick={() => onChange(files[index - 1].id)}
                aria-label="File trước"
              />
            )}
            {body()}
            {index < files.length - 1 && (
              <Button
                className="fm-preview-nav is-next"
                shape="circle"
                size="large"
                icon={<RightOutlined />}
                onClick={() => onChange(files[index + 1].id)}
                aria-label="File sau"
              />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};

export default FilePreviewModal;
