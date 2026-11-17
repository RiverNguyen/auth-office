import apiClient from "./apiClient";

export interface FsNode {
  id: string;
  name: string;
  type: "file" | "folder";
  parentId: string | null;
  path: string;
  mimeType: string | null;
  size: number;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

// Server upload trực tiếp tối đa 50MB (DIRECT_UPLOAD_LIMIT ở backend), lớn hơn thì PUT thẳng lên MinIO
const DIRECT_UPLOAD_LIMIT = 50 * 1024 * 1024;

const unwrap = <T,>(res: { data: any }): T => res.data?.data ?? res.data;

const fsService = {
  list: (parentId?: string | null) =>
    apiClient
      .get("/api/v1/fs", { params: parentId ? { parentId } : {} })
      .then(unwrap<FsNode[]>),

  info: () => apiClient.get("/api/v1/fs/info").then(unwrap<{ used: number; total: number; system?: { fs: number; hr: number } }>),

  createFolder: (parentId: string | null, name: string) =>
    apiClient.post("/api/v1/fs/folder", { parentId, name }).then(unwrap<FsNode>),

  upload: async (parentId: string | null, file: File, onProgress?: (percent: number) => void) => {
    if (file.size <= DIRECT_UPLOAD_LIMIT) {
      const form = new FormData();
      form.append("file", file);
      if (parentId) form.append("parentId", parentId);
      return apiClient
        .post("/api/v1/fs/upload", form, {
          timeout: 0,
          onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
        })
        .then(unwrap<FsNode>);
    }
    const { uploadUrl, storageKey } = await apiClient
      .post("/api/v1/fs/presign", {
        parentId,
        name: file.name,
        size: file.size,
        mimeType: file.type || undefined,
      })
      .then(unwrap<{ uploadUrl: string; storageKey: string }>);
    // XHR thay vì fetch vì fetch không báo tiến trình upload
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      if (file.type) xhr.setRequestHeader("Content-Type", file.type);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () =>
        xhr.status < 300 ? resolve() : reject(new Error(`Upload lên storage thất bại (${xhr.status})`));
      xhr.onerror = () => reject(new Error("Mất kết nối khi upload lên storage"));
      xhr.send(file);
    });
    return apiClient
      .post("/api/v1/fs/confirm", { parentId, name: file.name, storageKey })
      .then(unwrap<FsNode>);
  },

  update: (id: string, payload: { name?: string; parentId?: string | null }) =>
    apiClient.patch(`/api/v1/fs/${id}`, payload).then(unwrap<FsNode>),

  copy: (id: string, targetParentId: string | null) =>
    apiClient.post(`/api/v1/fs/${id}/copy`, { targetParentId }).then(unwrap<FsNode>),

  remove: (id: string) => apiClient.delete(`/api/v1/fs/${id}`).then(unwrap<{ deleted: number }>),

  onlyOfficeConfig: (id: string) =>
    apiClient
      .get(`/api/v1/fs/${id}/onlyoffice-config`)
      .then(unwrap<{ documentServerUrl: string; config: Record<string, unknown> }>),

  downloadUrl: (id: string, inline = false) =>
    apiClient
      .get(`/api/v1/fs/${id}/download`, { params: inline ? { inline: 1 } : {} })
      .then(unwrap<{ url: string }>)
      .then((r) => r.url),
};

export default fsService;
