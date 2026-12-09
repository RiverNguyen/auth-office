import fsService, { type FsNode } from "@/services/fsService";
import hrFileService, { type HrFileNode } from "@/services/hrFileService";

/**
 * File manager dùng chung cho ổ chi nhánh (/fs) và Hồ sơ nhân sự (/hr-files).
 * Hồ sơ là folder ảo ở gốc; id dạng "hr" (gốc), "hr:<username>" (folder nhân viên),
 * "hr:<username>:<uuid>" (file/thư mục trong hồ sơ). Quyền do API hr-files quyết định.
 * HR thấy "Hồ sơ nhân sự" → folder từng nhân viên; người khác thấy "File cá nhân" = chính hồ sơ của mình.
 */
const HR = "hr";

/** Username của người đang xem khi KHÔNG có quyền HR: gốc "hr" chính là hồ sơ của họ. */
let self: string | null = null;
/** Không có ổ chung (FS_VIEW) và không phải HR: file của mình nằm thẳng ở gốc, không qua folder "hr". */
let flat = false;

export const isHrId = (id?: string | null) => !!id && (id === HR || id.startsWith(`${HR}:`));

/** "hr:u:id" → { employee: "u", nodeId: "id" }; "hr:u" → { employee: "u", nodeId: null }; "hr" → employee null. */
export const parseHrId = (id: string) => {
  const [, employee = null, nodeId = null] = id.split(":");
  return { employee, nodeId };
};

const blocked = (msg: string) => Promise.reject(new Error(msg));

/** Đánh dấu "không có quyền ổ chung" (khác với ổ chung đang trống). */
const NO_SHARED: FsNode[] = [];

/** Như parseHrId, nhưng gốc "hr" của người không có quyền HR trỏ vào hồ sơ của chính họ. */
const resolve = (id: string) => (id === HR && self ? { employee: self, nodeId: null } : parseHrId(id));

const rootOf = (employee: string) => (employee === self ? (flat ? null : HR) : `${HR}:${employee}`);

const folder = (id: string, name: string, parentId: string | null, ownerId = "", size = 0, updatedAt = ""): FsNode => ({
  id,
  name,
  type: "folder",
  parentId,
  path: "",
  mimeType: null,
  size,
  ownerId,
  createdAt: "",
  updatedAt,
});

const fromHr = (n: HrFileNode): FsNode => ({
  id: `${HR}:${n.employeeUsername}:${n.id}`,
  name: n.name,
  type: n.type,
  parentId: n.parentId ? `${HR}:${n.employeeUsername}:${n.parentId}` : rootOf(n.employeeUsername),
  path: "",
  mimeType: n.mimeType,
  size: n.size,
  ownerId: n.createdBy,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

/** Hồ sơ của chính mình; đồng thời biết người xem có quyền HR không. */
const loadOwn = async () => {
  const own = await hrFileService.list(undefined, null);
  self = own.canManage ? null : own.employee;
  return own;
};

/** HR thấy folder của mọi nhân viên đã có hồ sơ; người khác thấy luôn file của mình. */
const listHrRoot = async (): Promise<FsNode[]> => {
  const own = await loadOwn();
  if (!own.canManage) return own.items.map(fromHr);
  // shortcut: chỉ liệt kê nhân viên đã có file; folder nhân viên mới xuất hiện sau lần upload đầu từ Portal
  const staff = await hrFileService.employees();
  return staff.map((s) =>
    folder(
      `${HR}:${s.username}`,
      s.fullName ? `${s.fullName} (${s.username})` : s.username,
      HR,
      s.username,
      s.size ?? 0,
      s.updatedAt ?? "",
    ),
  );
};

const drive = {
  ...fsService,

  list: async (parentId?: string | null) => {
    if (!parentId) {
      // Không có FS_VIEW (403) vẫn vào được để xem hồ sơ của mình, chỉ không thấy ổ chung
      const shared = await fsService.list(null).catch((e) => {
        if (e?.response?.status === 403) return NO_SHARED;
        throw e;
      });
      const own = await loadOwn().catch(() => null);
      flat = !!own && !own.canManage && shared === NO_SHARED;
      if (flat) return own!.items.map(fromHr);
      return [...shared, folder(HR, own && !own.canManage ? "File cá nhân" : "Hồ sơ nhân sự", null)];
    }
    if (!isHrId(parentId)) return fsService.list(parentId);
    if (parentId === HR) return listHrRoot();
    const { employee, nodeId } = parseHrId(parentId);
    return (await hrFileService.list(employee === self ? undefined : employee!, nodeId)).items.map(fromHr);
  },

  createFolder: async (parentId: string | null, name: string) => {
    if (!isHrId(parentId)) return fsService.createFolder(parentId, name);
    const { employee, nodeId } = resolve(parentId!);
    if (!employee) return blocked("Hãy mở folder của một nhân viên trước");
    return fromHr(await hrFileService.createFolder(employee, nodeId, name));
  },

  upload: async (parentId: string | null, file: File, onProgress?: (percent: number) => void) => {
    if (!isHrId(parentId)) return fsService.upload(parentId, file, onProgress);
    const { employee, nodeId } = resolve(parentId!);
    if (!employee) return blocked("Hãy mở folder của một nhân viên trước");
    const node = fromHr(await hrFileService.upload(employee, nodeId, file));
    onProgress?.(100);
    return node;
  },

  update: async (id: string, payload: { name?: string; parentId?: string | null }) => {
    if (!isHrId(id)) {
      if (isHrId(payload.parentId)) return blocked("Không chuyển file vào Hồ sơ nhân sự");
      return fsService.update(id, payload);
    }
    const { employee, nodeId } = parseHrId(id);
    if (!nodeId) return blocked("Không đổi được folder hệ thống của Hồ sơ nhân sự");
    let parent: string | null | undefined;
    if (payload.parentId !== undefined) {
      const target = isHrId(payload.parentId) ? resolve(payload.parentId!) : null;
      if (target?.employee !== employee) return blocked("Chỉ chuyển trong hồ sơ của cùng nhân viên");
      parent = target.nodeId;
    }
    return fromHr(await hrFileService.update(nodeId, { name: payload.name, parentId: parent }));
  },

  copy: (id: string, targetParentId: string | null) =>
    isHrId(id) || isHrId(targetParentId)
      ? blocked("Không sao chép được hồ sơ nhân sự")
      : fsService.copy(id, targetParentId),

  remove: async (id: string) => {
    if (!isHrId(id)) return fsService.remove(id);
    const { nodeId } = parseHrId(id);
    if (!nodeId) return blocked("Không xoá được folder hệ thống của Hồ sơ nhân sự");
    return hrFileService.remove(nodeId);
  },

  onlyOfficeConfig: (id: string) =>
    isHrId(id) ? blocked("Hồ sơ nhân sự: tải file về để xem") : fsService.onlyOfficeConfig(id),

  downloadUrl: (id: string, inline = false) =>
    isHrId(id) ? hrFileService.downloadUrl(parseHrId(id).nodeId!, inline) : fsService.downloadUrl(id, inline),

  /** Tải 1 file qua presign; folder / nhiều mục hồ sơ → ZIP. */
  downloadNodes: async (nodes: { id: string; type: string }[]) => {
    if (!nodes.length) return blocked("Chưa chọn mục nào");
    if (nodes.length === 1 && nodes[0].type === "file") {
      window.location.href = await drive.downloadUrl(nodes[0].id);
      return;
    }
    if (!nodes.every((n) => isHrId(n.id) && n.id !== HR)) {
      return blocked("Chỉ tải hàng loạt được trong Hồ sơ nhân sự");
    }
    const items = nodes.map((n) => {
      const { employee, nodeId } = resolve(n.id);
      if (!employee) throw new Error("Thiếu nhân viên");
      return nodeId ? { employee, id: nodeId } : { employee };
    });
    try {
      const res = await hrFileService.downloadZip(items);
      const blob = new Blob([res.data], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ho-so-nhan-su_${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error: any) {
      // responseType blob → body lỗi là Blob; đọc lại message JSON
      const data = error?.response?.data;
      if (data instanceof Blob) {
        try {
          const json = JSON.parse(await data.text());
          throw new Error(json?.message || json?.data?.message || "Không tải được ZIP");
        } catch (parsed) {
          if (parsed instanceof Error && parsed.message !== "Không tải được ZIP") throw parsed;
        }
      }
      throw error;
    }
  },
};

export default drive;
