import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, Button, Dropdown, Input, Modal, Progress, Segmented, Table, Tooltip, Tree, message } from "antd";
import type { MenuProps, TableColumnsType } from "antd";
import type { DataNode } from "antd/es/tree";
import {
  AppstoreOutlined,
  BarsOutlined,
  CheckOutlined,
  CloseOutlined,
  CloudOutlined,
  CloudUploadOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  DragOutlined,
  EditOutlined,
  ExportOutlined,
  EyeOutlined,
  FolderAddOutlined,
  FolderFilled,
  FolderOpenOutlined,
  HomeFilled,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  UploadOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { FsNode } from "@/services/fsService";
import fsService, { isHrId } from "./drive";
import { useAuthStore } from "@/store/authStore";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { FileIcon, errorText, formatSize, visualOf } from "./fileVisuals";
import UploadPanel, { type UploadTask } from "./UploadPanel";
import FilePreviewModal, { previewKind } from "./FilePreviewModal";
import ImageThumb from "./ImageThumb";
import BulkHrUploadModal from "./BulkHrUploadModal";
import {
  batchFromEntries,
  batchFromFiles,
  entriesFromDrop,
  runPool,
  type UploadBatch,
  type UploadItem,
} from "./folderUpload";
import { getUnsafeUploadFilenameError } from "@/utils/allowedFileExtensions";
import "./FileManagerPage.css";

const ROOT = "root";
// Ổ dùng chung cả chi nhánh, không phải file riêng của từng người
const ROOT_NAME = "File chung";
const VIEW_KEY = "fm-view";
const SIDE_W_KEY = "fm-side-width";
const SIDE_HIDE_KEY = "fm-side-hidden";
const SIDE_W_DEFAULT = 300;
const SIDE_W_MIN = 200;
const SIDE_W_MAX = 480;
const DND_TYPE = "application/x-fm-nodes";
const keyOf = (id: string | null) => id ?? ROOT;

type View = "grid" | "list";
type SortKey = "name" | "updatedAt" | "size";
type NameDialog = { mode: "create" } | { mode: "rename"; node: FsNode };
type TargetDialog = { mode: "move" | "copy"; nodes: FsNode[] };

const SORT_LABELS: Record<SortKey, string> = { name: "Tên", updatedAt: "Ngày sửa", size: "Dung lượng" };

const readView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
};

const formatDate = (iso: string) => {
  const d = dayjs(iso);
  if (!iso || !d.isValid()) return "—"; // folder ảo (Hồ sơ nhân sự) không có ngày
  if (d.isSame(dayjs(), "day")) return d.format("HH:mm");
  return d.isSame(dayjs(), "year") ? d.format("DD [thg] M") : d.format("DD/MM/YYYY");
};

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"];
const avatarColor = (s: string) => AVATAR_COLORS[[...s].reduce((h, c) => h + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

// Menu chuột phải cho từng dòng của Table (antd không có prop riêng cho việc này)
const RowMenuContext = createContext<(id: string) => MenuProps["items"] | undefined>(() => undefined);
const ContextRow: React.FC<React.HTMLAttributes<HTMLTableRowElement> & { "data-row-key"?: string }> = (props) => {
  const menuFor = useContext(RowMenuContext);
  const items = props["data-row-key"] ? menuFor(props["data-row-key"]) : undefined;
  const row = (
    <tr
      {...props}
      onContextMenu={(e) => {
        e.stopPropagation();
        props.onContextMenu?.(e);
      }}
    />
  );
  return items ? (
    <Dropdown menu={{ items }} trigger={["contextMenu"]}>
      {row}
    </Dropdown>
  ) : (
    row
  );
};

const FileManagerPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const [messageApi, messageHolder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  // React chưa có kiểu cho webkitdirectory nên gắn thuộc tính trực tiếp
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  // Cache nội dung từng thư mục đã mở: key = id thư mục (ROOT = gốc)
  const [children, setChildren] = useState<Record<string, FsNode[]>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([ROOT]);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>(readView);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "name", desc: false });
  const [loading, setLoading] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [drive, setDrive] = useState<{ used: number; total: number; system?: { fs: number; hr: number } }>();
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [nameValue, setNameValue] = useState("");
  const [targetDialog, setTargetDialog] = useState<TargetDialog | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [dragging, setDragging] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [sideWidth, setSideWidth] = useState(() => {
    const n = Number(localStorage.getItem(SIDE_W_KEY));
    return Number.isFinite(n) && n >= SIDE_W_MIN && n <= SIDE_W_MAX ? n : SIDE_W_DEFAULT;
  });
  const [sideHidden, setSideHidden] = useState(() => localStorage.getItem(SIDE_HIDE_KEY) === "1");
  const sideWidthRef = useRef(sideWidth);
  sideWidthRef.current = sideWidth;
  const dragIds = useRef<string[]>([]);

  // Màn cảm ứng không có double-click: chạm 1 lần là mở, đang chọn thì chạm để chọn thêm
  const isTouch = useMediaQuery("(hover: none)");
  const me = (user?.username ?? user?.id ?? "").toLowerCase();
  const canManageAll = !!user?.permissions?.includes("FS_MANAGE");
  // Backend cũng kiểm tra; ở đây chỉ để khoá thao tác người dùng không được làm
  const perms = user?.permissions ?? [];
  const isHrManager = perms.includes("HR_FILES_MANAGE");
  // Hồ sơ nhân sự: chỉ HR được ghi (nhân viên chỉ xem/tải); ổ chung: cần FS_VIEW. Backend vẫn kiểm lại.
  const canModify = (n: FsNode) =>
    isHrId(n.id) ? isHrManager : canManageAll || n.ownerId.toLowerCase() === me;
  // Gốc "hr" của HR chỉ chứa folder nhân viên, không ghi trực tiếp vào đó
  const canWriteIn = (folderId: string | null) =>
    isHrId(folderId) ? isHrManager && folderId !== "hr" : perms.includes("FS_VIEW");
  const canWriteHere = canWriteIn(current);
  // Gốc "Hồ sơ nhân sự": HR không upload thẳng vào đây, chỉ upload hàng loạt (tự gắn từng nhân viên)
  const isHrRoot = current === "hr" && isHrManager;
  // Không dùng ổ chung, không phải HR: gốc chính là hồ sơ của mình (drive.ts trả thẳng file ra gốc)
  const rootName = !perms.includes("FS_VIEW") && !isHrManager ? "File cá nhân" : ROOT_NAME;

  const load = useCallback(
    async (parentId: string | null) => {
      try {
        const nodes = await fsService.list(parentId);
        setChildren((prev) => ({ ...prev, [keyOf(parentId)]: nodes }));
      } catch (error) {
        messageApi.error(errorText(error, "Không tải được thư mục"));
      }
    },
    [messageApi],
  );

  const refreshDrive = useCallback(() => {
    fsService.info().then(setDrive).catch(() => undefined);
  }, []);

  useEffect(() => {
    load(null).finally(() => setLoading(false));
    refreshDrive();
  }, [load, refreshDrive]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* chỉ là tuỳ chọn hiển thị */
    }
  }, [view]);

  const nodesById = useMemo(() => {
    const map = new Map<string, FsNode>();
    Object.values(children).forEach((list) => list.forEach((n) => map.set(n.id, n)));
    return map;
  }, [children]);

  const ancestors = useCallback(
    (id: string | null) => {
      const chain: FsNode[] = [];
      for (let n = id ? nodesById.get(id) : undefined; n; n = n.parentId ? nodesById.get(n.parentId) : undefined) {
        chain.unshift(n);
      }
      return chain;
    },
    [nodesById],
  );

  // ── Dữ liệu đang hiển thị ──────────────────────────────────────────────────

  const list = children[keyOf(current)] ?? [];
  const keyword = search.trim().toLowerCase();
  const rows = useMemo(() => {
    const filtered = keyword ? list.filter((n) => n.name.toLowerCase().includes(keyword)) : list;
    const dir = sort.desc ? -1 : 1;
    const cmp = (a: FsNode, b: FsNode) =>
      sort.key === "name"
        ? a.name.localeCompare(b.name, "vi", { numeric: true })
        : sort.key === "size"
          ? a.size - b.size
          : dayjs(a.updatedAt).valueOf() - dayjs(b.updatedAt).valueOf();
    // Thư mục luôn đứng trước, giống Explorer/Drive
    return [...filtered].sort((a, b) => (a.type === b.type ? cmp(a, b) * dir : a.type === "folder" ? -1 : 1));
  }, [list, keyword, sort]);
  const folders = rows.filter((n) => n.type === "folder");
  const files = rows.filter((n) => n.type === "file");
  const selectedNodes = rows.filter((n) => selected.includes(n.id));
  const crumbs = ancestors(current);
  const currentName = crumbs[crumbs.length - 1]?.name ?? rootName;

  // ── Điều hướng / chọn ──────────────────────────────────────────────────────

  const openFolder = (id: string | null) => {
    setCurrent(id);
    setSelected([]);
    setAnchor(null);
    setSearch("");
    setExpandedKeys((prev) => [...new Set([...prev, ROOT, ...ancestors(id).map((n) => n.id)])]);
    if (!children[keyOf(id)]) {
      setLoading(true);
      load(id).finally(() => setLoading(false));
    }
  };

  const reload = () => {
    setLoading(true);
    load(current).finally(() => setLoading(false));
    refreshDrive();
  };

  // Click = chọn thêm/bỏ (không cần Ctrl); Shift = chọn dải; Esc / click nền = bỏ chọn
  const select = (id: string, e: { shiftKey: boolean }) => {
    if (e.shiftKey && anchor) {
      const ids = rows.map((n) => n.id);
      const [from, to] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b);
      setSelected(ids.slice(from, to + 1));
      return;
    }
    setAnchor(id);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAll = () => {
    setSelected(rows.map((n) => n.id));
    setAnchor(rows[0]?.id ?? null);
  };

  const toggleSide = () => {
    setSideHidden((h) => {
      const next = !h;
      localStorage.setItem(SIDE_HIDE_KEY, next ? "1" : "0");
      return next;
    });
  };

  const startSideResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sideWidthRef.current;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture?.(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      const w = Math.min(SIDE_W_MAX, Math.max(SIDE_W_MIN, startW + ev.clientX - startX));
      sideWidthRef.current = w;
      setSideWidth(w);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      localStorage.setItem(SIDE_W_KEY, String(sideWidthRef.current));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Chuột phải vào mục chưa chọn thì chọn riêng mục đó (như Drive)
  const selectForMenu = (id: string) => {
    if (!selected.includes(id)) {
      setSelected([id]);
      setAnchor(id);
    }
  };

  // ── Thao tác ───────────────────────────────────────────────────────────────

  const run = async (fallback: string, action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      if (success) messageApi.success(success);
      return true;
    } catch (error) {
      messageApi.error(errorText(error, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /**
   * Upload file và cả thư mục: mỗi thư mục cấp cao nhất là một dòng trong panel.
   * Tạo cây thư mục trên server trước (cha trước con), rồi upload file vào đúng thư mục, 3 file song song.
   */
  const uploadBatch = async (batch: UploadBatch, parentId: string | null = current) => {
    const top = (path: string) => path.split("/")[0];
    const groups = new Map<string, { isFolder: boolean; files: UploadItem[]; dirs: string[] }>();
    for (const dir of batch.dirs) {
      const g = groups.get(top(dir)) ?? { isFolder: true, files: [], dirs: [] };
      g.dirs.push(dir);
      groups.set(top(dir), g);
    }
    for (const item of batch.files) {
      const isFolder = item.path.includes("/");
      const key = isFolder ? top(item.path) : item.path;
      const g = groups.get(key) ?? { isFolder, files: [], dirs: [] };
      g.files.push(item);
      groups.set(key, g);
    }
    if (!groups.size) return;

    const stamp = Date.now();
    const tasks = [...groups.entries()].map(([name, g], i) => ({
      id: `${stamp}-${i}-${name}`,
      name,
      isFolder: g.isFolder,
      percent: 0,
      status: "uploading" as const,
    }));
    setUploads((prev) => [...prev.filter((t) => t.status === "uploading"), ...tasks]);
    const patch = (id: string, p: Partial<UploadTask>) =>
      setUploads((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));

    for (const [i, [, g]] of [...groups.entries()].entries()) {
      const { id } = tasks[i];
      try {
        const failed: string[] = [];
        let lastError = "";
        const safeFiles: UploadItem[] = [];
        for (const item of g.files) {
          const err = getUnsafeUploadFilenameError(item.file.name);
          if (err) {
            failed.push(item.path);
            lastError = err;
          } else {
            safeFiles.push(item);
          }
        }
        // Không tạo thư mục rỗng nếu toàn bộ file trong nhóm đều không hợp lệ
        if (g.files.length > 0 && safeFiles.length === 0) {
          patch(id, {
            status: "error",
            error: g.isFolder ? `${failed.length}/${g.files.length} file lỗi: ${lastError}` : lastError,
          });
          continue;
        }

        // Đường dẫn tương đối → id thư mục đã tạo (server tự đổi tên nếu trùng, vd. "A (1)")
        const folderIds = new Map<string, string | null>([["", parentId]]);
        for (const dir of g.dirs) {
          const slash = dir.lastIndexOf("/");
          const parentDir = slash < 0 ? "" : dir.slice(0, slash);
          const created = await fsService.createFolder(folderIds.get(parentDir) ?? null, dir.slice(slash + 1));
          folderIds.set(dir, created.id);
        }

        const total = safeFiles.reduce((s, f) => s + f.file.size, 0) || 1;
        const sent = new Map<string, number>();
        await runPool(safeFiles, 3, async ({ file, path }) => {
          const dir = path.slice(0, Math.max(0, path.lastIndexOf("/")));
          try {
            await fsService.upload(folderIds.get(dir) ?? null, file, (percent) => {
              sent.set(path, (file.size * percent) / 100);
              const done = [...sent.values()].reduce((a, b) => a + b, 0);
              patch(id, { percent: Math.min(99, Math.round((done / total) * 100)) });
            });
            sent.set(path, file.size);
          } catch (error) {
            failed.push(path);
            lastError = errorText(error, "Upload thất bại");
          }
        });
        if (failed.length) {
          patch(id, {
            status: "error",
            error: g.isFolder ? `${failed.length}/${g.files.length} file lỗi: ${lastError}` : lastError,
          });
        } else {
          patch(id, { status: "done", percent: 100 });
        }
      } catch (error) {
        patch(id, { status: "error", error: errorText(error, "Không tạo được thư mục") });
      }
    }
    if (children[keyOf(parentId)]) await load(parentId);
    refreshDrive();
  };

  const uploadFiles = (files: File[], parentId: string | null = current) =>
    uploadBatch(batchFromFiles(files), parentId);

  /** Drop từ máy: duyệt cả thư mục nếu trình duyệt hỗ trợ. Phải đọc DataTransfer ngay trong sự kiện. */
  const uploadDropped = (dt: DataTransfer, parentId: string | null = current) => {
    const entries = entriesFromDrop(dt);
    if (!entries) return void uploadFiles(Array.from(dt.files), parentId);
    batchFromEntries(entries)
      .then((batch) => uploadBatch(batch, parentId))
      .catch((error) => messageApi.error(errorText(error, "Không đọc được thư mục kéo vào")));
  };

  const canDownloadNodes = (nodes: FsNode[]) => {
    if (!nodes.length) return false;
    if (nodes.length === 1 && nodes[0].type === "file") return true;
    // Folder / nhiều mục: chỉ ZIP trong Hồ sơ nhân sự (không gồm gốc "hr")
    return nodes.every((n) => isHrId(n.id) && n.id !== "hr");
  };

  const download = (nodes: FsNode | FsNode[]) => {
    const list = Array.isArray(nodes) ? nodes : [nodes];
    if (!canDownloadNodes(list)) return;
    run(list.length === 1 && list[0].type === "file" ? "Không tải được file" : "Không tải được ZIP", () =>
      fsService.downloadNodes(list),
    );
  };

  const openInNewTab = (n: FsNode) => {
    // Mở tab ngay trong sự kiện click để không bị chặn popup, rồi mới gán URL
    const tab = window.open("", "_blank");
    fsService
      .downloadUrl(n.id, true)
      .then((url) => {
        if (tab) tab.location.href = url;
      })
      .catch((error) => {
        tab?.close();
        messageApi.error(errorText(error, "Không mở được file"));
      });
  };

  const preview = (n: FsNode) => setPreviewId(n.id);

  const openNode = (n: FsNode) => (n.type === "folder" ? openFolder(n.id) : preview(n));

  const startCreate = () => {
    setNameValue("Thư mục mới");
    setNameDialog({ mode: "create" });
  };

  const startRename = (n: FsNode) => {
    setNameValue(n.name);
    setNameDialog({ mode: "rename", node: n });
  };

  const startTarget = (mode: "move" | "copy", nodes: FsNode[]) => {
    setTarget(current);
    setTargetDialog({ mode, nodes });
  };

  const confirmDelete = (nodes: FsNode[]) =>
    modal.confirm({
      title: nodes.length === 1 ? `Xoá "${nodes[0].name}"?` : `Xoá ${nodes.length} mục đã chọn?`,
      content: nodes.some((n) => n.type === "folder") ? "Toàn bộ nội dung bên trong thư mục cũng sẽ bị xoá." : undefined,
      okText: "Xoá",
      okButtonProps: { danger: true },
      cancelText: "Huỷ",
      onOk: async () => {
        await run(
          "Xoá thất bại",
          async () => {
            for (const n of nodes) await fsService.remove(n.id);
          },
          nodes.length === 1 ? `Đã xoá "${nodes[0].name}"` : `Đã xoá ${nodes.length} mục`,
        );
        setSelected([]);
        await load(current);
        refreshDrive();
      },
    });

  const submitName = async () => {
    if (!nameDialog) return;
    const name = nameValue.trim();
    if (!name) return messageApi.warning("Vui lòng nhập tên");
    const ok =
      nameDialog.mode === "create"
        ? await run("Tạo thư mục thất bại", () => fsService.createFolder(current, name))
        : await run("Đổi tên thất bại", () => fsService.update(nameDialog.node.id, { name }));
    if (ok) {
      setNameDialog(null);
      await load(current);
    }
  };

  /** Di chuyển/sao chép vào thư mục đích; dùng chung cho hộp chọn thư mục và kéo thả. */
  const moveInto = async (nodes: FsNode[], targetId: string | null, copy: boolean) => {
    if (!copy && !nodes.every(canModify)) {
      messageApi.warning("Bạn chỉ được di chuyển file, thư mục do mình tạo");
      return false;
    }
    const targetName = targetId ? (nodesById.get(targetId)?.name ?? "thư mục") : rootName;
    const what = nodes.length === 1 ? `"${nodes[0].name}"` : `${nodes.length} mục`;
    const ok = await run(
      copy ? "Sao chép thất bại" : "Di chuyển thất bại",
      async () => {
        for (const n of nodes) {
          if (copy) await fsService.copy(n.id, targetId);
          else await fsService.update(n.id, { parentId: targetId });
        }
      },
      `${copy ? "Đã sao chép" : "Đã chuyển"} ${what} tới "${targetName}"`,
    );
    if (ok) setSelected([]);
    // Nạp lại thư mục nguồn + đích nếu đã từng mở (cây bên trái cập nhật theo)
    const affected = new Set([current, targetId, ...nodes.map((n) => n.parentId)]);
    await Promise.all([...affected].filter((p) => children[keyOf(p)]).map((p) => load(p)));
    refreshDrive();
    return ok;
  };

  const submitTarget = async () => {
    if (!targetDialog) return;
    if (await moveInto(targetDialog.nodes, target, targetDialog.mode === "copy")) setTargetDialog(null);
  };

  // ── Kéo thả: mục trong trang → thư mục (di chuyển, giữ Ctrl/Alt để sao chép); file từ máy → upload ──

  const draggedNodes = () => dragIds.current.map((id) => nodesById.get(id)).filter((n): n is FsNode => !!n);

  const canDropInto = (targetId: string | null) => {
    if (!canWriteIn(targetId)) return false;
    const nodes = draggedNodes();
    if (!nodes.length) return true;
    if (nodes.every((n) => n.parentId === targetId)) return false;
    const blocked = new Set(nodes.map((n) => n.id));
    return !(targetId && blocked.has(targetId)) && !ancestors(targetId).some((a) => blocked.has(a.id));
  };

  const dragProps = (n: FsNode) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      const ids = selected.includes(n.id) ? selected : [n.id];
      if (!selected.includes(n.id)) {
        setSelected([n.id]);
        setAnchor(n.id);
      }
      dragIds.current = ids;
      setDragging(ids);
      e.dataTransfer.setData(DND_TYPE, ids.join(","));
      e.dataTransfer.effectAllowed = "copyMove";
      const ghost = document.createElement("div");
      ghost.className = "fm-drag-ghost";
      ghost.textContent = ids.length === 1 ? n.name : `${ids.length} mục`;
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(ghost, 12, 12);
      setTimeout(() => ghost.remove());
    },
    onDragEnd: () => {
      dragIds.current = [];
      setDragging([]);
      setDropTarget(null);
    },
  });

  const dropProps = (targetId: string | null) => {
    const key = keyOf(targetId);
    const accepts = (e: React.DragEvent) =>
      (e.dataTransfer.types.includes(DND_TYPE) || e.dataTransfer.types.includes("Files")) && canDropInto(targetId);
    return {
      isTarget: dropTarget === key,
      handlers: {
        onDragOver: (e: React.DragEvent) => {
          if (!accepts(e)) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = dragIds.current.length && !(e.ctrlKey || e.altKey) ? "move" : "copy";
          if (dropTarget !== key) setDropTarget(key);
        },
        onDragLeave: (e: React.DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget((t) => (t === key ? null : t));
        },
        onDrop: (e: React.DragEvent) => {
          if (!accepts(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setDropTarget(null);
          setDragOver(false);
          const nodes = draggedNodes();
          if (nodes.length) void moveInto(nodes, targetId, e.ctrlKey || e.altKey);
          else {
            uploadDropped(e.dataTransfer, targetId);
          }
        },
      },
    };
  };

  // ── Menu ───────────────────────────────────────────────────────────────────

  const newMenu: MenuProps["items"] = [
    { key: "folder", icon: <FolderAddOutlined />, label: "Thư mục mới", onClick: startCreate },
    { type: "divider" },
    { key: "upload", icon: <UploadOutlined />, label: "Tải file lên", onClick: () => fileInput.current?.click() },
    {
      key: "upload-folder",
      icon: <FolderAddOutlined />,
      label: "Tải thư mục lên",
      onClick: () => folderInput.current?.click(),
    },
  ];

  const bulkItem = {
    key: "bulk-hr",
    icon: <TeamOutlined />,
    label: "Upload hồ sơ hàng loạt",
    onClick: () => setBulkOpen(true),
  };
  const createMenu: MenuProps["items"] = isHrRoot
    ? [bulkItem]
    : isHrManager
      ? [...newMenu, { type: "divider" }, bulkItem]
      : newMenu;
  const canCreate = canWriteHere || isHrRoot;

  const menuFor = (nodes: FsNode[]): MenuProps["items"] => {
    const editable = nodes.every(canModify);
    const one = nodes.length === 1 ? nodes[0] : null;
    return [
      ...(one
        ? [
            one.type === "file"
              ? { key: "preview", icon: <EyeOutlined />, label: "Xem", onClick: () => preview(one) }
              : { key: "open", icon: <FolderOpenOutlined />, label: "Mở", onClick: () => openFolder(one.id) },
            ...(one.type === "file"
              ? [
                  {
                    key: "new-tab",
                    icon: <ExportOutlined />,
                    label: "Mở trong tab mới",
                    onClick: () => openInNewTab(one),
                  },
                ]
              : []),
            ...(canDownloadNodes([one])
              ? [
                  {
                    key: "download",
                    icon: <DownloadOutlined />,
                    label: one.type === "folder" ? "Tải ZIP" : "Tải xuống",
                    onClick: () => download(one),
                  },
                ]
              : []),
            { type: "divider" as const },
            {
              key: "rename",
              icon: <EditOutlined />,
              label: "Đổi tên",
              extra: "F2",
              disabled: !editable,
              onClick: () => startRename(one),
            },
          ]
        : [
            ...(canDownloadNodes(nodes)
              ? [
                  {
                    key: "download",
                    icon: <DownloadOutlined />,
                    label: `Tải ZIP (${nodes.length} mục)`,
                    onClick: () => download(nodes),
                  },
                  { type: "divider" as const },
                ]
              : []),
          ]),
      {
        key: "move",
        icon: <DragOutlined />,
        label: "Di chuyển tới…",
        disabled: !editable,
        onClick: () => startTarget("move", nodes),
      },
      { key: "copy", icon: <CopyOutlined />, label: "Tạo bản sao tới…", onClick: () => startTarget("copy", nodes) },
      { type: "divider" as const },
      {
        key: "delete",
        icon: <DeleteOutlined />,
        label: nodes.length > 1 ? `Xoá ${nodes.length} mục` : "Xoá",
        extra: "Del",
        danger: true,
        disabled: !editable,
        onClick: () => confirmDelete(nodes),
      },
    ];
  };

  // Mục nằm trong vùng chọn thì menu áp dụng cho cả vùng chọn
  const menuForNode = (n: FsNode) => menuFor(selected.includes(n.id) ? selectedNodes : [n]);
  const rowMenuFor = (id: string) => {
    const n = rows.find((r) => r.id === id);
    return n ? menuForNode(n) : undefined;
  };

  const moreButton = (n: FsNode) => (
    <Dropdown menu={{ items: menuFor([n]) }} trigger={["click"]}>
      <Button
        className="fm-more"
        type="text"
        size="small"
        icon={<MoreOutlined />}
        aria-label={`Thao tác với ${n.name}`}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      />
    </Dropdown>
  );

  // ── Phím tắt ───────────────────────────────────────────────────────────────

  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, [contenteditable=true]")) return;
    if (e.key === "Escape") setSelected([]);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      selectAll();
    } else if (e.key === "Delete" && selectedNodes.length && selectedNodes.every(canModify)) {
      confirmDelete(selectedNodes);
    } else if (e.key === "F2" && selectedNodes.length === 1 && canModify(selectedNodes[0])) {
      e.preventDefault();
      startRename(selectedNodes[0]);
    } else if (e.key === "Enter" && selectedNodes.length === 1) {
      openNode(selectedNodes[0]);
    }
  };

  // ── Cây thư mục ────────────────────────────────────────────────────────────

  const buildTree = useCallback(
    (key: string, disabledIds?: Set<string>): DataNode[] | undefined =>
      children[key]
        ?.filter((n) => n.type === "folder")
        .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true }))
        .map((n) => {
          const loaded = children[keyOf(n.id)] !== undefined;
          const kids = buildTree(n.id, disabledIds);
          return {
            key: n.id,
            title: n.name,
            icon: <FolderFilled style={{ color: "#f5b400" }} />,
            disabled: disabledIds?.has(n.id),
            // Tree chỉ hiện thư mục con — đã load mà không có folder thì bỏ mũi tên (tránh bấm ra trống)
            isLeaf: loaded ? !kids?.length : false,
            children: kids,
          };
        }),
    [children],
  );

  const treeData = (disabledIds?: Set<string>): DataNode[] => [
    { key: ROOT, title: rootName, icon: <HomeFilled />, children: buildTree(ROOT, disabledIds) },
  ];

  const loadTreeNode = async ({ key }: { key: React.Key }) => {
    const id = key === ROOT ? null : String(key);
    const k = keyOf(id);
    if (children[k]) return;
    try {
      const nodes = await fsService.list(id);
      setChildren((prev) => ({ ...prev, [k]: nodes }));
      // Không có thư mục con → thu lại, bỏ mũi tên (tree chỉ hiện folder)
      if (!nodes.some((n) => n.type === "folder")) {
        setExpandedKeys((prev) => prev.filter((x) => x !== key));
      }
    } catch (error) {
      messageApi.error(errorText(error, "Không tải được thư mục"));
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const ownerCell = (ownerId: string) => {
    const mine = ownerId.toLowerCase() === me;
    return (
      <span className="fm-owner">
        <Avatar size={24} style={{ background: avatarColor(ownerId), fontSize: 12 }}>
          {ownerId.charAt(0).toUpperCase()}
        </Avatar>
        {mine ? "Tôi" : ownerId}
      </span>
    );
  };

  const columns: TableColumnsType<FsNode> = [
    {
      title: "Tên",
      dataIndex: "name",
      ellipsis: true,
      render: (_, n) => {
        const { color } = visualOf(n);
        return (
          <span className="fm-name-cell">
            <span className="fm-name-icon" style={{ background: `${color}1f` }}>
              <FileIcon node={n} size={18} />
            </span>
            <span className="fm-name-text" title={n.name}>
              {n.name}
            </span>
          </span>
        );
      },
    },
    { title: "Chủ sở hữu", dataIndex: "ownerId", width: 180, responsive: ["lg"], render: ownerCell },
    {
      title: "Ngày sửa",
      dataIndex: "updatedAt",
      width: 140,
      responsive: ["md"],
      render: (v: string) => <span title={v ? dayjs(v).format("DD/MM/YYYY HH:mm") : undefined}>{formatDate(v)}</span>,
    },
    {
      title: "Dung lượng",
      dataIndex: "size",
      width: 120,
      responsive: ["sm"],
      // Folder thường không tính dung lượng; folder nhân viên (Hồ sơ nhân sự) có tổng dung lượng hồ sơ
      render: (_, n) => (n.type === "folder" ? (n.size ? formatSize(n.size) : "—") : formatSize(n.size)),
    },
    { key: "actions", width: 56, align: "right", render: (_, n) => moreButton(n) },
  ];

  const card = (n: FsNode) => {
    const isSel = selected.includes(n.id);
    const drop = n.type === "folder" ? dropProps(n.id) : null;
    const common = {
      tabIndex: 0,
      role: "button",
      "aria-pressed": isSel,
      "aria-label": n.name,
      className: `fm-card${isSel ? " is-selected" : ""}${drop?.isTarget ? " is-drop-target" : ""}${
        dragging.includes(n.id) ? " is-dragging" : ""
      }`,
      ...dragProps(n),
      ...drop?.handlers,
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        // Touch lần đầu: mở luôn; còn lại click = chọn thêm/bỏ (double-click vẫn mở)
        if (isTouch && !selected.length) openNode(n);
        else select(n.id, { shiftKey: e.shiftKey });
      },
      onDoubleClick: () => openNode(n),
      onContextMenu: (e: React.MouseEvent) => {
        e.stopPropagation();
        selectForMenu(n.id);
      },
    };
    const { label } = visualOf(n);
    const body =
      n.type === "folder" ? (
        <div {...common}>
          <div className="fm-card-folder">
            <FileIcon node={n} size={22} />
            <span className="fm-card-name" title={n.name}>
              {n.name}
            </span>
            {moreButton(n)}
          </div>
        </div>
      ) : (
        <div {...common}>
          {previewKind(n.name) === "image" ? (
            <ImageThumb node={n} />
          ) : (
            <div className="fm-card-thumb">
              <FileIcon node={n} size={56} />
            </div>
          )}
          <div className="fm-card-foot">
            <FileIcon node={n} size={16} />
            <span className="fm-card-name" title={n.name}>
              {n.name}
            </span>
            {moreButton(n)}
          </div>
          <div className="fm-card-meta">
            {label} · {formatSize(n.size)} · {formatDate(n.updatedAt)}
          </div>
        </div>
      );
    return (
      <Dropdown key={n.id} menu={{ items: menuForNode(n) }} trigger={["contextMenu"]}>
        {body}
      </Dropdown>
    );
  };

  const emptyState = keyword ? (
    <div className="fm-empty">
      <div className="fm-empty-art">
        <SearchOutlined />
      </div>
      <div className="fm-empty-title">Không tìm thấy kết quả</div>
      <div className="fm-empty-desc">Không có mục nào trong "{currentName}" khớp với "{search.trim()}".</div>
      <Button onClick={() => setSearch("")}>Xoá bộ lọc</Button>
    </div>
  ) : (
    <div className="fm-empty">
      <div className="fm-empty-art">
        <CloudUploadOutlined />
      </div>
      <div className="fm-empty-title">Thư mục này đang trống</div>
      <div className="fm-empty-desc">
        {canWriteHere
          ? "Kéo thả file vào đây hoặc dùng nút bên dưới để tải lên và sắp xếp tài liệu."
          : "Chưa có tài liệu nào."}
      </div>
      <div style={{ display: canWriteHere ? "flex" : "none", gap: 8 }}>
        <Button type="primary" icon={<UploadOutlined />} onClick={() => fileInput.current?.click()}>
          Tải file lên
        </Button>
        <Button icon={<FolderAddOutlined />} onClick={startCreate}>
          Tạo thư mục
        </Button>
      </div>
    </div>
  );

  const totalSize = files.reduce((s, n) => s + n.size, 0);
  const movingIds = new Set(targetDialog?.mode === "move" ? targetDialog.nodes.map((n) => n.id) : []);
  const sortMenu: MenuProps["items"] = [
    ...(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({
      key,
      label: SORT_LABELS[key],
      icon: sort.key === key ? <CheckOutlined /> : <span style={{ width: 14 }} />,
      onClick: () => setSort((s) => ({ ...s, key })),
    })),
    { type: "divider" as const },
    {
      key: "dir",
      label: sort.desc ? "Giảm dần" : "Tăng dần",
      onClick: () => setSort((s) => ({ ...s, desc: !s.desc })),
    },
  ];

  return (
    <div className="fm-page">
      {messageHolder}
      {modalHolder}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) void uploadFiles(picked);
        }}
      />
      <input
        ref={folderInput}
        type="file"
        hidden
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) void uploadFiles(picked);
        }}
      />

      <div className="fm" tabIndex={-1} onKeyDown={onKeyDown}>
        {!sideHidden && (
          <aside className="fm-side" style={{ width: sideWidth }}>
            <div className="fm-side-top">
              <Dropdown menu={{ items: createMenu }} trigger={["click"]} disabled={!canCreate}>
                <Button className="fm-new-btn" type="primary" icon={<PlusOutlined />} disabled={!canCreate}>
                  Mới
                </Button>
              </Dropdown>
              <Tooltip title="Ẩn thanh thư mục">
                <Button
                  type="text"
                  shape="circle"
                  icon={<MenuFoldOutlined />}
                  onClick={toggleSide}
                  aria-label="Ẩn thanh thư mục"
                />
              </Tooltip>
            </div>

            <div className="fm-side-label">Thư mục</div>
            <div className="fm-tree">
              <Tree
                showIcon
                blockNode
                treeData={treeData()}
                loadData={loadTreeNode}
                expandedKeys={expandedKeys}
                onExpand={(keys) => setExpandedKeys(keys)}
                selectedKeys={[keyOf(current)]}
                onSelect={(keys) => keys.length && openFolder(keys[0] === ROOT ? null : String(keys[0]))}
                titleRender={(node) => {
                  const drop = dropProps(node.key === ROOT ? null : String(node.key));
                  return (
                    <span
                      className={`fm-tree-title${drop.isTarget ? " is-drop-target" : ""}`}
                      title={String(node.title)}
                      {...drop.handlers}
                    >
                      {node.title as React.ReactNode}
                    </span>
                  );
                }}
              />
            </div>

            {drive && (
              <div className="fm-storage">
                <div className="fm-storage-title">
                  <CloudOutlined /> Hạn mức của bạn
                </div>
                <Progress
                  percent={Math.min(100, (drive.used / drive.total) * 100)}
                  showInfo={false}
                  size="small"
                  strokeColor={drive.used / drive.total > 0.9 ? "#ef4444" : { from: "#4f46e5", to: "#7c3aed" }}
                />
                <div className="fm-storage-text">
                  {/* Hạn mức tính theo file do chính mình tải lên, không phải cả ổ dùng chung của chi nhánh */}
                  Bạn đã tải lên {formatSize(drive.used)} / {formatSize(drive.total)}
                </div>
                {drive.system && (
                  <Tooltip
                    title={`File chung ${formatSize(drive.system.fs)} · Hồ sơ nhân sự ${formatSize(drive.system.hr)}`}
                  >
                    <div className="fm-storage-text">
                      Toàn hệ thống: {formatSize(drive.system.fs + drive.system.hr)}
                    </div>
                  </Tooltip>
                )}
              </div>
            )}
          </aside>
        )}

        {!sideHidden && (
          <div
            className="fm-side-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Kéo để đổi độ rộng thanh thư mục"
            onPointerDown={startSideResize}
          />
        )}

        <main
          className="fm-main"
          onDragOver={(e) => {
            if (!canWriteHere || !e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (canWriteHere) uploadDropped(e.dataTransfer);
          }}
        >
          <div className="fm-header">
            <nav className="fm-crumbs" aria-label="Đường dẫn">
              {[{ id: null as string | null, name: rootName }, ...crumbs].map((c, i, all) => (
                <React.Fragment key={c.id ?? ROOT}>
                  {i > 0 && <RightOutlined className="fm-crumb-sep" />}
                  <button
                    type="button"
                    {...dropProps(c.id).handlers}
                    className={`fm-crumb${i === all.length - 1 ? " is-current" : ""}${
                      dropTarget === keyOf(c.id) ? " is-drop-target" : ""
                    }`}
                    onClick={() => i < all.length - 1 && openFolder(c.id)}
                    title={c.name}
                  >
                    {c.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
            <Input
              className="fm-search"
              allowClear
              prefix={<SearchOutlined />}
              placeholder={`Tìm trong "${currentName}"`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="fm-toolbar">
            {selectedNodes.length > 0 ? (
              <div className="fm-selbar">
                <Tooltip title="Bỏ chọn (Esc)">
                  <Button type="text" shape="circle" icon={<CloseOutlined />} onClick={() => setSelected([])} />
                </Tooltip>
                <span className="fm-selbar-count">Đã chọn {selectedNodes.length}</span>
                {canDownloadNodes(selectedNodes) && (
                  <Tooltip
                    title={
                      selectedNodes.length === 1 && selectedNodes[0].type === "file"
                        ? "Tải xuống"
                        : "Tải ZIP"
                    }
                  >
                    <Button
                      type="text"
                      shape="circle"
                      icon={<DownloadOutlined />}
                      onClick={() => download(selectedNodes)}
                    />
                  </Tooltip>
                )}
                <Tooltip title="Di chuyển tới…">
                  <Button
                    type="text"
                    shape="circle"
                    icon={<DragOutlined />}
                    disabled={!selectedNodes.every(canModify)}
                    onClick={() => startTarget("move", selectedNodes)}
                  />
                </Tooltip>
                <Tooltip title="Tạo bản sao tới…">
                  <Button
                    type="text"
                    shape="circle"
                    icon={<CopyOutlined />}
                    onClick={() => startTarget("copy", selectedNodes)}
                  />
                </Tooltip>
                {selectedNodes.length === 1 && (
                  <Tooltip title="Đổi tên (F2)">
                    <Button
                      type="text"
                      shape="circle"
                      icon={<EditOutlined />}
                      disabled={!canModify(selectedNodes[0])}
                      onClick={() => startRename(selectedNodes[0])}
                    />
                  </Tooltip>
                )}
                <Tooltip title="Xoá (Del)">
                  <Button
                    type="text"
                    shape="circle"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={!selectedNodes.every(canModify)}
                    onClick={() => confirmDelete(selectedNodes)}
                  />
                </Tooltip>
              </div>
            ) : (
              <span className="fm-summary">
                {rows.length
                  ? [
                      folders.length && `${folders.length} thư mục`,
                      files.length && `${files.length} file`,
                      files.length && formatSize(totalSize),
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : ""}
              </span>
            )}
            {rows.length > 0 && selectedNodes.length < rows.length && (
              <Button type="link" size="small" onClick={selectAll}>
                Chọn tất cả
              </Button>
            )}
            <span style={{ flex: 1 }} />
            {sideHidden && (
              <Tooltip title="Hiện thanh thư mục">
                <Button
                  type="text"
                  shape="circle"
                  icon={<MenuUnfoldOutlined />}
                  onClick={toggleSide}
                  aria-label="Hiện thanh thư mục"
                />
              </Tooltip>
            )}
            {canWriteHere && (
              <Dropdown menu={{ items: newMenu }} trigger={["click"]}>
                <Button className="fm-new-inline" type="primary" icon={<PlusOutlined />} aria-label="Mới" />
              </Dropdown>
            )}
            <Dropdown menu={{ items: sortMenu }} trigger={["click"]}>
              <Button type="text" icon={<SortAscendingOutlined />}>
                {SORT_LABELS[sort.key]}
              </Button>
            </Dropdown>
            <Tooltip title="Làm mới">
              <Button type="text" shape="circle" icon={<ReloadOutlined />} onClick={reload} aria-label="Làm mới" />
            </Tooltip>
            <Segmented<View>
              value={view}
              onChange={setView}
              options={[
                { value: "grid", icon: <AppstoreOutlined />, title: "Dạng lưới" },
                { value: "list", icon: <BarsOutlined />, title: "Dạng danh sách" },
              ]}
            />
          </div>

          <Dropdown menu={{ items: createMenu }} trigger={["contextMenu"]} disabled={!canCreate}>
            <div className="fm-content" onClick={() => setSelected([])}>
              {!loading && rows.length === 0 ? (
                emptyState
              ) : view === "grid" ? (
                <>
                  {folders.length > 0 && (
                    <>
                      <div className="fm-section-title">Thư mục</div>
                      <div className="fm-grid">{folders.map(card)}</div>
                    </>
                  )}
                  {files.length > 0 && (
                    <>
                      <div className="fm-section-title">File</div>
                      <div className="fm-grid">{files.map(card)}</div>
                    </>
                  )}
                </>
              ) : (
                <RowMenuContext.Provider value={rowMenuFor}>
                  <Table<FsNode>
                    className="fm-table"
                    rowKey="id"
                    loading={loading}
                    columns={columns}
                    dataSource={rows}
                    pagination={false}
                    components={{ body: { row: ContextRow } }}
                    rowSelection={{
                      selectedRowKeys: selected,
                      onChange: (keys) => setSelected(keys.map(String)),
                    }}
                    rowClassName={(n) =>
                      [
                        n.type === "folder" && dropTarget === n.id ? "is-drop-target" : "",
                        dragging.includes(n.id) ? "is-dragging" : "",
                      ].join(" ")
                    }
                    onRow={(n) => ({
                      ...dragProps(n),
                      ...(n.type === "folder" ? dropProps(n.id).handlers : {}),
                      onClick: (e) => {
                        e.stopPropagation();
                        // Checkbox tự xử lý qua rowSelection.onChange
                        if ((e.target as HTMLElement).closest(".ant-table-selection-column")) return;
                        if (isTouch && !selected.length) openNode(n);
                        else select(n.id, { shiftKey: e.shiftKey });
                      },
                      onDoubleClick: () => openNode(n),
                      onContextMenu: () => selectForMenu(n.id),
                    })}
                  />
                </RowMenuContext.Provider>
              )}
            </div>
          </Dropdown>

          {dragOver && !dropTarget && (
            <div className="fm-drop">
              <CloudUploadOutlined />
              Thả file để tải lên "{currentName}"
            </div>
          )}
        </main>

        <UploadPanel tasks={uploads} onClose={() => setUploads([])} />
      </div>

      {/* Modal đặt ngoài .fm: sự kiện phím trong portal vẫn nổi lên .fm và kích hoạt phím tắt (Del…) */}
      <FilePreviewModal files={files} fileId={previewId} onChange={setPreviewId} onDownload={download} />
      <BulkHrUploadModal open={bulkOpen} onClose={() => setBulkOpen(false)} onDone={() => {
          void load(current);
          refreshDrive();
        }} />

      <Modal
        open={!!nameDialog}
        title={nameDialog?.mode === "rename" ? "Đổi tên" : "Thư mục mới"}
        okText={nameDialog?.mode === "rename" ? "Lưu" : "Tạo"}
        cancelText="Huỷ"
        confirmLoading={busy}
        onOk={submitName}
        onCancel={() => setNameDialog(null)}
        destroyOnHidden
        width={420}
      >
        <Input
          autoFocus
          value={nameValue}
          maxLength={255}
          onChange={(e) => setNameValue(e.target.value)}
          onPressEnter={submitName}
          onFocus={(e) => {
            // Chọn sẵn phần tên, bỏ đuôi file, giống Explorer
            const dot =
              nameDialog?.mode === "rename" && nameDialog.node.type === "file" ? e.target.value.lastIndexOf(".") : -1;
            e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
          }}
        />
      </Modal>

      <Modal
        open={!!targetDialog}
        title={`${targetDialog?.mode === "move" ? "Di chuyển" : "Tạo bản sao"} ${
          targetDialog?.nodes.length === 1 ? `"${targetDialog.nodes[0].name}"` : `${targetDialog?.nodes.length} mục`
        }`}
        okText={targetDialog?.mode === "move" ? "Di chuyển tới đây" : "Sao chép tới đây"}
        cancelText="Huỷ"
        confirmLoading={busy}
        onOk={submitTarget}
        onCancel={() => setTargetDialog(null)}
        destroyOnHidden
      >
        <div style={{ marginBottom: 8, color: "#64748b" }}>Chọn thư mục đích</div>
        <div className="fm-tree" style={{ maxHeight: 360, border: "1px solid rgba(100,116,139,0.25)", borderRadius: 12, padding: 8 }}>
          <Tree
            showIcon
            blockNode
            defaultExpandedKeys={expandedKeys}
            treeData={treeData(movingIds)}
            loadData={loadTreeNode}
            selectedKeys={[keyOf(target)]}
            onSelect={(keys) => keys.length && setTarget(keys[0] === ROOT ? null : String(keys[0]))}
          />
        </div>
      </Modal>
    </div>
  );
};

export default FileManagerPage;
