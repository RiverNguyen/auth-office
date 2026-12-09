import apiClient from "./apiClient";

export interface HrFileNode {
  id: string;
  employeeUsername: string;
  parentId: string | null;
  type: "file" | "folder";
  name: string;
  mimeType: string | null;
  size: number;
  source: "portal" | "office" | null;
  note: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface HrFolderListing {
  employee: string;
  canManage: boolean;
  breadcrumb: { id: string; name: string }[];
  items: HrFileNode[];
}

const unwrap = <T,>(res: { data: any }): T => res.data?.data ?? res.data;
// employee bỏ trống = hồ sơ của chính mình
const who = (employee?: string) => (employee ? { employee } : {});

const hrFileService = {
  list: (employee?: string, parentId?: string | null) =>
    apiClient
      .get("/api/v1/hr-files", { params: { ...who(employee), ...(parentId ? { parentId } : {}) } })
      .then(unwrap<HrFolderListing>),

  folders: (employee?: string) =>
    apiClient
      .get("/api/v1/hr-files/folders", { params: who(employee) })
      .then(unwrap<{ id: string; parentId: string | null; path: string }[]>),

  employees: () =>
    apiClient
      .get("/api/v1/hr-files/employees")
      .then(unwrap<{ username: string; fullName: string | null; code?: string | null; fileCount: number; size?: number; updatedAt?: string | null }[]>),

  createFolder: (employee: string | undefined, parentId: string | null, name: string) =>
    apiClient.post("/api/v1/hr-files/folder", { ...who(employee), parentId, name }).then(unwrap<HrFileNode>),

  upload: (employee: string | undefined, parentId: string | null, file: File) => {
    const form = new FormData();
    form.append("file", file);
    if (employee) form.append("employee", employee);
    if (parentId) form.append("parentId", parentId);
    return apiClient.post("/api/v1/hr-files/upload", form, { timeout: 0 }).then(unwrap<HrFileNode>);
  },

  update: (id: string, payload: { name?: string; parentId?: string | null }) =>
    apiClient.patch(`/api/v1/hr-files/${id}`, payload).then(unwrap<HrFileNode>),

  remove: (id: string) => apiClient.delete(`/api/v1/hr-files/${id}`).then(unwrap<{ deleted: number }>),

  downloadUrl: (id: string, inline = false) =>
    apiClient
      .get(`/api/v1/hr-files/${id}/download`, { params: inline ? { inline: 1 } : {} })
      .then(unwrap<{ url: string }>)
      .then((r) => r.url),

  /** ZIP nhiều file/folder; `id` trống = cả hồ sơ nhân viên. */
  downloadZip: (items: { employee: string; id?: string }[]) =>
    apiClient.post("/api/v1/hr-files/zip", { items }, { responseType: "blob", timeout: 0 }),
};

export default hrFileService;
