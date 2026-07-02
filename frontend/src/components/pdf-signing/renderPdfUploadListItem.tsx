import React from "react";
import { Button, Tag } from "antd";
import { EditOutlined } from "@ant-design/icons";
import type { UploadFile } from "antd/es/upload/interface";

export function renderPdfUploadListItem(
  originNode: React.ReactElement,
  file: UploadFile,
  opts: {
    zoneCount?: number;
    onDrawZones?: (file: UploadFile) => void;
  },
) {
  const isPdf = String(file.name ?? "").toLowerCase().endsWith(".pdf");
  if (!isPdf) return originNode;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        width: "100%",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>{originNode}</div>
      {opts.zoneCount != null && opts.zoneCount > 0 ? (
        <Tag color="green" style={{ margin: 0, flexShrink: 0 }}>
          {opts.zoneCount} vùng
        </Tag>
      ) : null}
      {opts.onDrawZones ? (
        <Button
          type="link"
          size="small"
          icon={<EditOutlined />}
          style={{ flexShrink: 0, paddingInline: 4 }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            opts.onDrawZones?.(file);
          }}
        >
          Vẽ vùng ký
        </Button>
      ) : null}
    </div>
  );
}
