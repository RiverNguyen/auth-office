import apiClient from "./apiClient";

export interface RepositoryFileViewer {
  id: number;
  User: { id: number; fullName: string; username: string };
}

export interface RepositoryFile {
  id: number;
  title: string;
  description?: string | null;
  originalName: string;
  fileName: string;
  filePath: string;
  mimeType?: string | null;
  fileSize: number;
  visibility: "public" | "private";
  uploadedBy: number;
  createdAt: string;
  Uploader?: { id: number; fullName: string; username: string };
  Viewers?: RepositoryFileViewer[];
}

export interface RepositoryFileListResponse {
  data: RepositoryFile[];
  metadata: { page: number; limit: number; total: number; totalPages: number };
}

export interface RepositoryOnlyOfficeConfig {
  documentServerUrl: string;
  config: Record<string, unknown>;
}

const repositoryFileService = {
  getFiles: (params?: {
    page?: number;
    limit?: number;
    keyword?: string;
    visibility?: "all" | "public" | "private" | "mine";
  }) =>
    apiClient
      .get<RepositoryFileListResponse>("/api/v1/repository-files", { params })
      .then((res) => res.data),

  getFile: (id: number) =>
    apiClient
      .get<RepositoryFile>(`/api/v1/repository-files/${id}`)
      .then((res: any) => res.data?.data ?? res.data),

  getFileBlob: async (id: number) => {
    const response = await apiClient.get(`/api/v1/repository-files/${id}/download`, {
      responseType: "blob",
      timeout: 0,
    });
    const blob = response.data as Blob;
    if (blob.type.includes("application/json") || blob.type.includes("text/html")) {
      const text = await blob.text();
      try {
        throw new Error(JSON.parse(text)?.message ?? "Không tải được file");
      } catch (error) {
        if (error instanceof Error && error.message !== text) throw error;
        throw new Error(text || "Không tải được file");
      }
    }
    return blob;
  },

  getOnlyOfficeConfig: (id: number) =>
    apiClient
      .get<RepositoryOnlyOfficeConfig>(`/api/v1/repository-files/${id}/onlyoffice-config`)
      .then((res: any) => res.data?.data ?? res.data),

  getStoredFileBlob: async (file: RepositoryFile) => {
    const apiBase =
      (import.meta as ImportMeta & { env: Record<string, string> }).env
        .VITE_API_URL || "/api";
    const uploadBase = apiBase
      .replace(/\/api\/v1\/?$/i, "")
      .replace(/\/api\/?$/i, "")
      .replace(/\/$/, "");
    const response = await fetch(`${uploadBase}${file.filePath}`);
    if (!response.ok) throw new Error("Không tải được file từ kho văn bản");
    return response.blob();
  },

  uploadFile: (payload: {
    file: File;
    title: string;
    description?: string;
    visibility: "public" | "private";
    viewerUserIds?: number[];
  }) => {
    const formData = new FormData();
    formData.append("file", payload.file);
    formData.append("title", payload.title);
    formData.append("visibility", payload.visibility);
    if (payload.description) formData.append("description", payload.description);
    formData.append("viewerUserIds", JSON.stringify(payload.viewerUserIds ?? []));
    return apiClient
      .post("/api/v1/repository-files", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((res) => res.data);
  },

  updateFile: (
    id: number,
    payload: {
      title: string;
      description?: string;
      visibility: "public" | "private";
      viewerUserIds?: number[];
    },
  ) => apiClient.put(`/api/v1/repository-files/${id}`, payload).then((res) => res.data),

  downloadFile: async (file: RepositoryFile) => {
    const response = await apiClient.get(
      `/api/v1/repository-files/${file.id}/download`,
      { responseType: "blob", timeout: 0 },
    );
    const blob = response.data as Blob;
    if (blob.type.includes("application/json")) {
      const text = await blob.text();
      try {
        throw new Error(JSON.parse(text)?.message ?? "Không tải được file");
      } catch (error) {
        if (error instanceof Error && error.message !== text) throw error;
        throw new Error(text || "Không tải được file");
      }
    }

    const disposition = response.headers?.["content-disposition"] as
      | string
      | undefined;
    const encodedName = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    const fallbackName = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
    const downloadName = encodedName
      ? decodeURIComponent(encodedName)
      : fallbackName || file.originalName || file.fileName;

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  deleteFile: (id: number) =>
    apiClient.delete(`/api/v1/repository-files/${id}`).then((res) => res.data),
};

export default repositoryFileService;
