import React from "react";
import {
  FileExcelFilled,
  FileFilled,
  FileImageFilled,
  FilePdfFilled,
  FilePptFilled,
  FileTextFilled,
  FileWordFilled,
  FileZipFilled,
  FolderFilled,
  PlaySquareFilled,
  SoundFilled,
} from "@ant-design/icons";
import type { FsNode } from "@/services/fsService";

type Visual = { icon: React.ComponentType<{ style?: React.CSSProperties }>; color: string; label: string };

const FOLDER: Visual = { icon: FolderFilled, color: "#f5b400", label: "Thư mục" };
const DEFAULT: Visual = { icon: FileFilled, color: "#94a3b8", label: "File" };

const BY_EXT: [RegExp, Visual][] = [
  [/^pdf$/, { icon: FilePdfFilled, color: "#ef4444", label: "PDF" }],
  [/^(docx?|odt|rtf)$/, { icon: FileWordFilled, color: "#2563eb", label: "Word" }],
  [/^(xlsx?|ods|csv)$/, { icon: FileExcelFilled, color: "#16a34a", label: "Excel" }],
  [/^(pptx?|odp)$/, { icon: FilePptFilled, color: "#ea580c", label: "PowerPoint" }],
  [/^(png|jpe?g|gif|webp|svg|bmp|heic)$/, { icon: FileImageFilled, color: "#9333ea", label: "Hình ảnh" }],
  [/^(zip|rar|7z|tar|gz)$/, { icon: FileZipFilled, color: "#a16207", label: "File nén" }],
  [/^(mp4|mov|avi|mkv|webm)$/, { icon: PlaySquareFilled, color: "#db2777", label: "Video" }],
  [/^(mp3|wav|m4a|ogg|flac)$/, { icon: SoundFilled, color: "#0891b2", label: "Âm thanh" }],
  [/^(txt|md|json|xml|log)$/, { icon: FileTextFilled, color: "#475569", label: "Văn bản" }],
];

export const extOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};

export const visualOf = (n: Pick<FsNode, "type" | "name">): Visual => {
  if (n.type === "folder") return FOLDER;
  const ext = extOf(n.name);
  return BY_EXT.find(([re]) => re.test(ext))?.[1] ?? DEFAULT;
};

export const FileIcon: React.FC<{ node: Pick<FsNode, "type" | "name">; size?: number }> = ({ node, size = 18 }) => {
  const { icon: Icon, color } = visualOf(node);
  return <Icon style={{ color, fontSize: size }} />;
};

export const formatSize = (bytes: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${i ? n.toFixed(1).replace(/\.0$/, "") : n} ${units[i]}`;
};

export const errorText = (error: any, fallback: string): string =>
  error?.response?.data?.message ?? error?.message ?? fallback;
