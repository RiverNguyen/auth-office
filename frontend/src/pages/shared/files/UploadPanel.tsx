import React, { useState } from "react";
import { Button, Progress, Tooltip } from "antd";
import { CheckCircleFilled, CloseCircleFilled, CloseOutlined, DownOutlined, UpOutlined } from "@ant-design/icons";
import { FileIcon } from "./fileVisuals";

export interface UploadTask {
  id: string;
  name: string;
  isFolder?: boolean;
  percent: number;
  status: "uploading" | "done" | "error";
  error?: string;
}

/** Bảng tiến trình upload ở góc dưới phải, kiểu Google Drive. */
const UploadPanel: React.FC<{ tasks: UploadTask[]; onClose: () => void }> = ({ tasks, onClose }) => {
  const [collapsed, setCollapsed] = useState(false);
  if (!tasks.length) return null;

  const running = tasks.filter((t) => t.status === "uploading").length;
  const failed = tasks.filter((t) => t.status === "error").length;
  const title = running
    ? `Đang tải lên ${running} mục`
    : `Đã tải lên ${tasks.length - failed} mục${failed ? `, ${failed} lỗi` : ""}`;

  return (
    <div className="fm-upload-panel" role="status" aria-live="polite">
      <div className="fm-upload-head">
        <span>{title}</span>
        <span>
          <Button
            type="text"
            size="small"
            icon={collapsed ? <UpOutlined /> : <DownOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Mở rộng" : "Thu gọn"}
          />
          <Button
            type="text"
            size="small"
            icon={<CloseOutlined />}
            onClick={onClose}
            disabled={running > 0}
            aria-label="Đóng"
          />
        </span>
      </div>
      {!collapsed && (
        <div className="fm-upload-list">
          {tasks.map((t) => (
            <div key={t.id} className="fm-upload-item">
              <FileIcon node={{ type: t.isFolder ? "folder" : "file", name: t.name }} size={20} />
              <span className="fm-upload-name" title={t.name}>
                {t.name}
              </span>
              {t.status === "uploading" && (
                <Progress type="circle" percent={t.percent} size={22} showInfo={false} strokeWidth={12} />
              )}
              {t.status === "done" && <CheckCircleFilled style={{ color: "#10b981", fontSize: 20 }} />}
              {t.status === "error" && (
                <Tooltip title={t.error}>
                  <CloseCircleFilled style={{ color: "#ef4444", fontSize: 20 }} />
                </Tooltip>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default UploadPanel;
