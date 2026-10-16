import React, { useEffect, useState } from "react";
import {
  Table,
  Button,
  Input,
  Space,
  Modal,
  Avatar,
  Dropdown,
  message,
  Form,
  Descriptions,
  Spin,
  Select,
  Card,
  Pagination,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  UserOutlined,
  MoreOutlined,
  KeyOutlined,
  EyeOutlined,
  UserAddOutlined,
  FileExcelOutlined,
} from "@ant-design/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Workbook } from "exceljs";
import { saveAs } from "file-saver";
import JSZip from "jszip";
import { resolveSupplierBaseUrl } from "@/services/supplierAuthClient";
import { getSupplierAccessToken } from "@/utils/authTokenStorage";
import internalUserService, {
  employeeLookupLabel,
  employeeLookupValue,
} from "@/services/internalUserService";
import type {
  InternalUserDetail,
  InternalUserListItem,
} from "@/services/internalUserService";
import { useMediaQuery } from "@/hooks/useMediaQuery";

type RowUser = InternalUserListItem;

function accountBadge(item: InternalUserListItem) {
  if (item.id == null) {
    return <span className="status-badge inactive">Chưa có TK</span>;
  }
  return <span className="status-badge active">Đã có TK</span>;
}

/** Absolute URL, or supplier-host + relative path. Empty when there is no file. */
export function resolveProfileImageUrl(
  raw: string | null | undefined,
): string {
  const value = String(raw ?? "").trim();
  if (!value || value.startsWith("data:") || decodeProfileImage(value)) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const base = resolveSupplierBaseUrl().replace(/\/$/, "");
  const path = value.replace(/^\//, "");
  return base ? `${base}/${path}` : `/${path}`;
}

function sniffImageType(bytes: Uint8Array): string {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    return "image/webp";
  }
  return "";
}

/** Lossless decode of a data-URL or raw base64 avatar. Null when the value is a path/URL. */
export function decodeProfileImage(
  raw: string | null | undefined,
): { bytes: Uint8Array; contentType: string } | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const data = value.match(/^data:([^;,]+);base64,([\s\S]+)$/i);
  let contentType = "";
  let b64 = value;
  if (data) {
    contentType = data[1].trim().toLowerCase();
    b64 = data[2];
  } else if (/^https?:\/\//i.test(value)) {
    return null;
  } else if (value.startsWith("/") && !value.startsWith("/9j/")) {
    return null;
  } else if (!value.startsWith("/9j/") && /\/.+\.[a-z0-9]{2,5}(\?|$)/i.test(value)) {
    return null;
  }
  b64 = b64.replace(/\s/g, "");
  if (b64.length < 32 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  let bytes: Uint8Array;
  try {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return null;
  }
  const sniffed = sniffImageType(bytes);
  if (!data && !sniffed) return null;
  return { bytes, contentType: sniffed || contentType || "image/jpeg" };
}

const PROFILE_IMAGE_KEYS = [
  "image",
  "image_url",
  "avatar",
  "avatar_url",
  "avatarUrl",
] as const;

function readProfileImages(detail?: InternalUserDetail): string[] {
  const found: string[] = [];
  const sources = [detail?.profile, detail].filter(Boolean) as Record<
    string,
    unknown
  >[];
  for (const source of sources) {
    for (const key of PROFILE_IMAGE_KEYS) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) found.push(value.trim());
    }
  }
  return [...new Set(found)];
}

const AVATAR_EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
};

/** Zip path only. Bytes stay as downloaded — no re-encode. */
export function avatarZipPath(
  username: string,
  contentType: string,
  url: string,
): string {
  const type = contentType.split(";")[0].trim().toLowerCase();
  let ext = AVATAR_EXT_BY_TYPE[type];
  if (!ext) {
    const fromUrl = url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
    ext =
      fromUrl === "jpeg"
        ? "jpg"
        : fromUrl && ["png", "jpg", "webp", "gif"].includes(fromUrl)
          ? fromUrl
          : "jpg";
  }
  const base = (username.trim() || "user").replace(/[^\w.-]+/g, "_");
  return `avatars/${base}.${ext}`;
}

function avatarNeedsAuth(url: string): boolean {
  if (url.startsWith("/")) return true;
  const base = resolveSupplierBaseUrl();
  return Boolean(base) && url.startsWith(base);
}

async function fetchOriginalAvatar(
  url: string,
): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  try {
    const headers: HeadersInit = {};
    const token = getSupplierAccessToken();
    if (token && avatarNeedsAuth(url)) {
      headers.Authorization = `Bearer ${token}`;
    }
    const sendCookies =
      (import.meta as ImportMeta & { env: Record<string, string> }).env
        .VITE_AUTH_WITH_CREDENTIALS === "true";
    const res = await fetch(url, {
      headers,
      credentials: sendCookies && avatarNeedsAuth(url) ? "include" : "same-origin",
    });
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    if (!bytes.byteLength) return null;
    return { bytes, contentType: res.headers.get("content-type") || "" };
  } catch {
    return null;
  }
}

function formatGenderLabel(raw: string | null | undefined): string {
  if (raw == null || raw === "") return "";
  const g = String(raw).trim().toLowerCase();
  if (g === "1" || g === "male" || g === "nam" || g === "m") return "Nam";
  if (g === "2" || g === "female" || g === "nữ" || g === "nu" || g === "f")
    return "Nữ";
  if (g === "0" || g === "3" || g === "other" || g === "khác" || g === "khac")
    return "Khác";
  return String(raw).trim();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

function resolveEmployeeLabel(
  raw: string | null | undefined,
  labelById: Record<string, string>,
): string {
  if (raw == null || raw === "") return "—";
  const key = String(raw);
  return labelById[key] || key;
}

const UserListPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 20;
  const search = searchParams.get("q") || "";
  const sort =
    (searchParams.get("sort") as
      | "username"
      | "full_name"
      | "tel"
      | "email"
      | "dept_name") || "full_name";
  const order = (searchParams.get("order") as "asc" | "desc") || "asc";

  const [users, setUsers] = useState<RowUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetUser, setResetUser] = useState<InternalUserListItem | null>(null);
  const [resetForm] = Form.useForm();
  const [viewing, setViewing] = useState<InternalUserDetail | null>(null);
  const [employeeLabels, setEmployeeLabels] = useState<Record<string, string>>(
    {},
  );
  const [viewLoading, setViewLoading] = useState(false);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkCount, setBulkCount] = useState(0);
  const [exportLoading, setExportLoading] = useState(false);
  const [bulkForm] = Form.useForm();

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        value === "" ||
        (key === "page" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const fetchUsers = async (
    p = page,
    ps = pageSize,
    q = search,
    s = sort,
    o = order,
  ) => {
    try {
      setLoading(true);
      const res = await internalUserService.getUsers({
        page: p,
        per_page: ps,
        search: q || undefined,
        sort: s,
        order: o,
      });

      setUsers(res.items);
      setTotal(res.pagination?.total ?? res.items.length);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      if (status === 403) {
        message.error("Bạn không có quyền quản lý tài khoản nội bộ.");
      } else {
        message.error(
          internalUserService.errorMessage(
            err,
            "Không thể tải danh sách người dùng",
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers(page, pageSize, search, sort, order);
  }, [page, pageSize, search, sort, order]);

  useEffect(() => {
    if (!isSearchComposing) {
      setSearchInput(search);
    }
  }, [search, isSearchComposing]);

  const commitSearch = (value: string) => {
    updateParams({ q: value, page: 1 });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    if (!isSearchComposing) {
      commitSearch(value);
    }
  };

  const openResetPassword = (user: InternalUserListItem) => {
    setResetUser(user);
    resetForm.resetFields();
    setResetOpen(true);
  };

  const collectAllUsers = async (): Promise<InternalUserListItem[]> => {
    const all: InternalUserListItem[] = [];
    let pageNo = 1;
    let lastPage = 1;
    const perPage = 100;

    do {
      const res = await internalUserService.getUsers({
        page: pageNo,
        per_page: perPage,
        search: search || undefined,
        sort,
        order,
      });
      all.push(...res.items);
      lastPage = res.pagination?.last_page ?? 1;
      pageNo += 1;
    } while (pageNo <= lastPage);

    return all;
  };

  const collectUsersWithoutAccount = async (): Promise<
    InternalUserListItem[]
  > => {
    const all = await collectAllUsers();
    return all.filter((item) => item.id == null && item.username?.trim());
  };

  const handleExportExcel = async () => {
    const msgKey = "export-users-excel";
    try {
      setExportLoading(true);
      message.loading({
        content: "Đang tải danh sách người dùng...",
        key: msgKey,
        duration: 0,
      });

      const allUsers = await collectAllUsers();
      if (allUsers.length === 0) {
        message.warning({
          content: search
            ? "Không có người dùng nào trong kết quả tìm kiếm để xuất."
            : "Không có người dùng nào để xuất.",
          key: msgKey,
        });
        return;
      }

      message.loading({
        content: "Đang lấy giới tính & chi tiết...",
        key: msgKey,
        duration: 0,
      });

      const needDetail = allUsers.filter((u) => u.id != null);
      const detailById = new Map<number, InternalUserDetail>();
      await mapWithConcurrency(needDetail, 8, async (u) => {
        try {
          const detail = await internalUserService.getUser(u.id!);
          detailById.set(u.id!, detail);
        } catch {
          // bỏ qua lỗi từng user — vẫn xuất các cột còn lại
        }
        return null;
      });

      message.loading({
        content: "Đang tải ảnh đại diện...",
        key: msgKey,
        duration: 0,
      });

      const avatarById = new Map<
        number,
        { path: string; bytes: ArrayBuffer | Uint8Array }
      >();
      const usedAvatarPaths = new Set<string>();
      await mapWithConcurrency(needDetail, 8, async (u) => {
        // shortcut: largest payload wins; Supplier often stores a small base64 next to the file URL
        let file: { bytes: ArrayBuffer | Uint8Array; contentType: string } | null =
          null;
        for (const raw of readProfileImages(detailById.get(u.id!))) {
          const embedded = decodeProfileImage(raw);
          const candidate = embedded
            ? { bytes: embedded.bytes, contentType: embedded.contentType }
            : await fetchOriginalAvatar(resolveProfileImageUrl(raw));
          if (!candidate) continue;
          if (!file || candidate.bytes.byteLength > file.bytes.byteLength) {
            file = candidate;
          }
        }
        if (!file) return null;
        let path = avatarZipPath(u.username || String(u.id), file.contentType, "");
        if (usedAvatarPaths.has(path)) {
          const dot = path.lastIndexOf(".");
          path = `${path.slice(0, dot)}-${u.id}${path.slice(dot)}`;
        }
        usedAvatarPaths.add(path);
        avatarById.set(u.id!, { path, bytes: file.bytes });
        return null;
      });

      const rows = allUsers.map((u, index) => {
        const detail = u.id != null ? detailById.get(u.id) : undefined;
        const gender =
          formatGenderLabel(u.gender) ||
          formatGenderLabel(detail?.profile?.gender) ||
          "";
        const jobTitle =
          u.job_position_name || detail?.profile?.job_position_name || "";
        return {
          stt: index + 1,
          username: u.username || "",
          fullName: u.full_name || "",
          gender,
          email: u.email || detail?.profile?.email || "",
          tel: u.tel || detail?.profile?.tel || "",
          dept: u.dept_name || detail?.profile?.dept_name || "",
          jobTitle,
          account: u.id == null ? "Chưa có TK" : "Đã có TK",
          avatar: u.id != null ? (avatarById.get(u.id)?.path ?? "") : "",
        };
      });

      message.loading({
        content: "Đang tạo file Excel...",
        key: msgKey,
        duration: 0,
      });

      const workbook = new Workbook();
      workbook.creator = "E-Office";
      workbook.created = new Date();
      const sheet = workbook.addWorksheet("Danh sách người dùng", {
        views: [{ state: "frozen", ySplit: 3 }],
      });

      const colCount = 10;
      sheet.mergeCells(1, 1, 1, colCount);
      const titleCell = sheet.getCell(1, 1);
      titleCell.value = "DANH SÁCH NGƯỜI DÙNG";
      titleCell.font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
      titleCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF5B21B6" },
      };
      titleCell.alignment = { horizontal: "center", vertical: "middle" };
      sheet.getRow(1).height = 32;

      sheet.mergeCells(2, 1, 2, colCount);
      const metaCell = sheet.getCell(2, 1);
      const exportedAt = new Date().toLocaleString("vi-VN");
      metaCell.value = search
        ? `Xuất lúc ${exportedAt} · Bộ lọc: "${search}" · Tổng ${rows.length} người dùng`
        : `Xuất lúc ${exportedAt} · Tổng ${rows.length} người dùng`;
      metaCell.font = { italic: true, size: 10, color: { argb: "FF64748B" } };
      metaCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
      metaCell.alignment = { horizontal: "left", vertical: "middle" };
      sheet.getRow(2).height = 22;

      const headers = [
        "STT",
        "Tên đăng nhập",
        "Tên người dùng",
        "Giới tính",
        "Email",
        "SĐT",
        "Phòng ban",
        "Chức danh",
        "Tài khoản",
        "Avatar",
      ];
      const headerRow = sheet.getRow(3);
      headers.forEach((header, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = header;
        cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF7C3AED" },
        };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };
        cell.border = {
          top: { style: "thin", color: { argb: "FFDDD6FE" } },
          left: { style: "thin", color: { argb: "FFDDD6FE" } },
          bottom: { style: "thin", color: { argb: "FFDDD6FE" } },
          right: { style: "thin", color: { argb: "FFDDD6FE" } },
        };
      });
      headerRow.height = 24;

      rows.forEach((row, index) => {
        const excelRow = sheet.getRow(4 + index);
        const values = [
          row.stt,
          row.username,
          row.fullName,
          row.gender,
          row.email,
          row.tel,
          row.dept,
          row.jobTitle,
          row.account,
          row.avatar,
        ];
        const isAlt = index % 2 === 1;
        values.forEach((value, colIndex) => {
          const cell = excelRow.getCell(colIndex + 1);
          cell.value = value;
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: isAlt ? "FFF8FAFC" : "FFFFFFFF" },
          };
          cell.alignment = {
            vertical: "middle",
            horizontal:
              colIndex === 0 || colIndex === 3 || colIndex === 8
                ? "center"
                : "left",
          };
          if (colIndex === 1) {
            cell.font = { color: { argb: "FF5B21B6" }, bold: true };
          }
          if (colIndex === 8) {
            const hasAccount = row.account === "Đã có TK";
            cell.font = {
              bold: true,
              color: { argb: hasAccount ? "FF15803D" : "FFBE123C" },
            };
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: hasAccount ? "FFDCFCE7" : "FFFFE4E6" },
            };
          }
        });
        excelRow.height = 20;
      });

      sheet.columns = [
        { width: 6 },
        { width: 18 },
        { width: 28 },
        { width: 12 },
        { width: 32 },
        { width: 14 },
        { width: 26 },
        { width: 22 },
        { width: 14 },
        { width: 28 },
      ];
      sheet.autoFilter = {
        from: { row: 3, column: 1 },
        to: { row: 3 + rows.length, column: colCount },
      };

      const buffer = await workbook.xlsx.writeBuffer();
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const xlsxName = `Danh_sach_nguoi_dung_${stamp}.xlsx`;
      const zip = new JSZip();
      zip.file(xlsxName, buffer);
      avatarById.forEach((file) => {
        zip.file(file.path, file.bytes);
      });
      const zipBlob = await zip.generateAsync({ type: "blob" });
      saveAs(zipBlob, `Danh_sach_nguoi_dung_${stamp}.zip`);

      message.success({
        content: `Đã xuất ${rows.length} người dùng, ${avatarById.size} ảnh`,
        key: msgKey,
      });
    } catch (err: unknown) {
      message.error({
        content: internalUserService.errorMessage(
          err,
          "Xuất file Excel thất bại",
        ),
        key: msgKey,
      });
    } finally {
      setExportLoading(false);
    }
  };

  const openBulkCreate = async () => {
    try {
      setBulkLoading(true);
      const without = await collectUsersWithoutAccount();
      if (without.length === 0) {
        message.info(
          search
            ? "Không có nhân sự nào chưa có tài khoản trong kết quả tìm kiếm."
            : "Tất cả nhân sự đã có tài khoản.",
        );
        return;
      }
      setBulkCount(without.length);
      bulkForm.setFieldsValue({
        password: "Bateco@123",
        language: "vi",
      });
      setBulkOpen(true);
    } catch (err: unknown) {
      message.error(
        internalUserService.errorMessage(
          err,
          "Không thể tải danh sách chưa có tài khoản",
        ),
      );
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkCreate = async () => {
    try {
      const vals = await bulkForm.validateFields();
      setBulkLoading(true);
      const without = await collectUsersWithoutAccount();
      if (without.length === 0) {
        message.info("Không còn nhân sự chưa có tài khoản.");
        setBulkOpen(false);
        return;
      }

      const password = String(vals.password);
      const language = (vals.language as "vi" | "en") || "vi";
      const batchSize = 20;
      let created = 0;
      const failures: string[] = [];

      for (let i = 0; i < without.length; i += batchSize) {
        const chunk = without.slice(i, i + batchSize);
        try {
          const result = await internalUserService.createUsers(
            chunk.map((u) => ({
              username: u.username.trim(),
              password,
              language,
              can_login_boffice: true,
              can_login_portal: true,
              can_login_supplier: true,
            })),
          );
          created += result.length || chunk.length;
        } catch (err: unknown) {
          // fallback: tạo từng user trong batch nếu API batch fail
          for (const u of chunk) {
            try {
              await internalUserService.createUsers([
                {
                  username: u.username.trim(),
                  password,
                  language,
                  can_login_boffice: true,
                  can_login_portal: true,
                  can_login_supplier: true,
                },
              ]);
              created += 1;
            } catch (oneErr: unknown) {
              failures.push(
                `${u.username}: ${internalUserService.errorMessage(oneErr, "thất bại")}`,
              );
            }
          }
        }
      }

      setBulkOpen(false);
      if (failures.length === 0) {
        message.success(
          `Đã tạo ${created} tài khoản. User phải đổi mật khẩu khi đăng nhập.`,
        );
      } else {
        Modal.warning({
          title: `Đã tạo ${created}/${without.length} tài khoản`,
          content: (
            <div style={{ maxHeight: 240, overflow: "auto" }}>
              <p>Một số tài khoản tạo thất bại:</p>
              <ul style={{ paddingLeft: 18, marginBottom: 0 }}>
                {failures.slice(0, 20).map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              {failures.length > 20 ? (
                <p>...và {failures.length - 20} lỗi khác</p>
              ) : null}
            </div>
          ),
          centered: true,
          okText: "Đóng",
        });
      }
      fetchUsers();
    } catch (err: unknown) {
      if ((err as { errorFields?: unknown })?.errorFields) return;
      message.error(
        internalUserService.errorMessage(
          err,
          "Tạo tài khoản hàng loạt thất bại",
        ),
      );
    } finally {
      setBulkLoading(false);
    }
  };

  const handleResetPassword = () => {
    resetForm.validateFields().then(async (vals) => {
      if (resetUser?.id == null) return;
      try {
        await internalUserService.updateUser(resetUser.id, {
          password: vals.newPassword,
        });
        message.success("Đã đổi mật khẩu. User sẽ phải đổi lại khi đăng nhập.");
        setResetOpen(false);
      } catch (err: unknown) {
        message.error(
          internalUserService.errorMessage(err, "Đổi mật khẩu thất bại"),
        );
      }
    });
  };

  const handleView = async (user: InternalUserListItem) => {
    if (user.id == null) {
      Modal.info({
        title: user.full_name || user.username,
        content:
          "Nhân sự này chưa có tài khoản trên Supplier. Hãy tạo tài khoản trước.",
        okText: "Tạo tài khoản",
        onOk: () =>
          navigate("/admin/users/create", {
            state: { username: user.username, fullName: user.full_name },
          }),
        cancelText: "Đóng",
        okCancel: true,
      });
      return;
    }
    try {
      setViewLoading(true);
      setViewing(null);
      const [detail, employees] = await Promise.all([
        internalUserService.getUser(user.id),
        internalUserService.getEmployees(user.id).catch(() => []),
      ]);
      const labels: Record<string, string> = {};
      for (const emp of employees) {
        const value = employeeLookupValue(emp);
        if (value) labels[value] = employeeLookupLabel(emp);
        if (emp.id != null) labels[String(emp.id)] = employeeLookupLabel(emp);
      }
      setEmployeeLabels(labels);
      setViewing(detail);
    } catch (err: unknown) {
      message.error(
        internalUserService.errorMessage(err, "Không thể tải chi tiết"),
      );
    } finally {
      setViewLoading(false);
    }
  };

  const handleDelete = (record: InternalUserListItem) => {
    if (record.id == null) return;
    Modal.confirm({
      title: "Xóa tài khoản nội bộ?",
      content: `Bạn có chắc muốn xóa "${record.full_name || record.username}"? Hành động này không thể hoàn tác.`,
      okText: "Xóa",
      okType: "danger",
      cancelText: "Hủy",
      onOk: async () => {
        try {
          await internalUserService.deleteUser(record.id!);
          message.success("Đã xóa tài khoản nội bộ");
          fetchUsers();
        } catch (err: unknown) {
          Modal.error({
            title: "Không thể xóa",
            content: internalUserService.errorMessage(err, "Xóa thất bại"),
            centered: true,
            okText: "Đóng",
          });
        }
      },
    });
  };

  const actionMenuItems = (record: InternalUserListItem) => {
    const hasAccount = record.id != null;
    if (!hasAccount) {
      return [
        {
          key: "create",
          icon: <PlusOutlined />,
          label: "Tạo tài khoản",
          onClick: () =>
            navigate("/admin/users/create", {
              state: { username: record.username, fullName: record.full_name },
            }),
        },
      ];
    }
    return [
      {
        key: "view",
        icon: <EyeOutlined />,
        label: "Xem chi tiết",
        onClick: () => handleView(record),
      },
      {
        key: "edit",
        icon: <EditOutlined />,
        label: "Sửa",
        onClick: () =>
          navigate(`/admin/users/${encodeURIComponent(record.username)}/edit`),
      },
      {
        key: "reset",
        icon: <KeyOutlined />,
        label: "Đặt lại mật khẩu",
        onClick: () => openResetPassword(record),
      },
      { type: "divider" as const },
      {
        key: "delete",
        icon: <DeleteOutlined />,
        label: "Xóa",
        danger: true,
        onClick: () => handleDelete(record),
      },
    ];
  };

  const columns: ColumnsType<RowUser> = [
    {
      title: "STT",
      width: 64,
      align: "center",
      fixed: "left",
      render: (_: unknown, __: RowUser, index: number) =>
        (page - 1) * pageSize + index + 1,
    },
    {
      title: "Tên đăng nhập",
      dataIndex: "username",
      width: 140,
      fixed: "left",
      render: (t: string) => (
        <span style={{ color: "var(--primary)", fontWeight: 700 }}>
          {t || "—"}
        </span>
      ),
    },
    {
      title: "Tên người dùng",
      width: 220,
      render: (_: unknown, r: RowUser) => (
        <Button
          type="text"
          style={{ padding: 0, height: "auto" }}
          onClick={() => handleView(r)}
        >
          <Space size={8}>
            <Avatar
              size="small"
              icon={<UserOutlined />}
              style={{ background: "var(--primary)", flexShrink: 0 }}
            />
            <span
              className="text-clamp-1 font-semibold text-gray-800"
              title={r.full_name || undefined}
            >
              {r.full_name || r.username}
            </span>
          </Space>
        </Button>
      ),
    },
    {
      title: "Email",
      dataIndex: "email",
      width: 220,
      ellipsis: true,
      render: (v: string | null) => (
        <span className="text-clamp-1" title={v || undefined}>
          {v || "—"}
        </span>
      ),
    },
    {
      title: "SĐT",
      width: 130,
      dataIndex: "tel",
      render: (v: string | null) => v || "—",
    },
    {
      title: "Phòng ban",
      width: 200,
      ellipsis: true,
      render: (_: unknown, r: RowUser) => (
        <span className="text-clamp-1" title={r.dept_name || undefined}>
          {r.dept_name || "—"}
        </span>
      ),
    },
    {
      title: "Tài khoản",
      width: 120,
      render: (_: unknown, r: RowUser) => accountBadge(r),
    },
    {
      title: "Thao tác",
      width: 72,
      fixed: "right",
      align: "center",
      render: (_: unknown, record: RowUser) => (
        <Dropdown menu={{ items: actionMenuItems(record) }} trigger={["click"]}>
          <Button type="text" icon={<MoreOutlined />} />
        </Dropdown>
      ),
    },
  ];

  return (
    <div className="content-card">
      <div
        style={{
          padding: isCompact ? "12px 12px" : "16px 24px",
          borderBottom: "1px solid var(--border-light)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: isCompact ? "stretch" : "center",
          flexDirection: isCompact ? "column" : "row",
          gap: isCompact ? 12 : 0,
        }}
      >
        <Space
          direction={isCompact ? "vertical" : "horizontal"}
          style={isCompact ? { width: "100%" } : undefined}
        >
          <Input
            placeholder="Tìm kiếm theo tên, email..."
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={handleSearchChange}
            onCompositionStart={() => setIsSearchComposing(true)}
            onCompositionEnd={(e) => {
              const value = e.currentTarget.value;
              setIsSearchComposing(false);
              setSearchInput(value);
              commitSearch(value);
            }}
            style={{ width: isCompact ? "100%" : 280 }}
            allowClear
          />
          <Select
            style={{ width: isCompact ? "100%" : 180 }}
            value={`${sort}:${order}`}
            onChange={(val) => {
              const [s, o] = String(val).split(":");
              updateParams({ sort: s, order: o, page: 1 });
            }}
            options={[
              { value: "full_name:asc", label: "Tên A→Z" },
              { value: "full_name:desc", label: "Tên Z→A" },
              { value: "username:asc", label: "Username A→Z" },
              { value: "email:asc", label: "Email A→Z" },
              { value: "dept_name:asc", label: "Phòng ban A→Z" },
            ]}
          />
        </Space>
        <Space
          direction={isCompact ? "vertical" : "horizontal"}
          style={isCompact ? { width: "100%" } : undefined}
        >
          <Button
            icon={<FileExcelOutlined />}
            block={isCompact}
            loading={exportLoading}
            onClick={() => void handleExportExcel()}
          >
            Xuất Excel
          </Button>
          <Button
            icon={<UserAddOutlined />}
            block={isCompact}
            loading={bulkLoading && !bulkOpen}
            onClick={() => void openBulkCreate()}
          >
            Tạo TK hàng loạt
          </Button>
          <Button
            className="btn-premium-add"
            type="primary"
            icon={<PlusOutlined />}
            block={isCompact}
            onClick={() => navigate("/admin/users/create")}
          >
            Thêm người dùng
          </Button>
        </Space>
      </div>

      <Spin spinning={loading || viewLoading}>
        {isCompact ? (
          <div style={{ padding: "12px 12px 16px" }}>
            {users.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  textAlign: "center",
                  color: "var(--gray-400)",
                }}
              >
                Không có người dùng nào
              </div>
            ) : (
              <>
                {users.map((u) => (
                  <Card
                    key={`${u.username}-${u.id ?? "none"}`}
                    size="small"
                    style={{ marginBottom: 12 }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <Avatar
                            size="small"
                            icon={<UserOutlined />}
                            style={{
                              background: "var(--primary)",
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 800,
                                color: "var(--gray-800)",
                              }}
                              className="text-clamp-1"
                            >
                              {u.full_name || u.username}
                            </div>
                            <div
                              style={{ color: "var(--gray-500)", fontSize: 12 }}
                              className="text-clamp-1"
                            >
                              {u.email || "—"}
                            </div>
                          </div>
                        </div>
                        <div
                          style={{
                            marginTop: 10,
                            color: "var(--gray-500)",
                            fontSize: 13,
                          }}
                        >
                          Username:{" "}
                          <span
                            style={{
                              color: "var(--gray-800)",
                              fontWeight: 700,
                            }}
                          >
                            {u.username}
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 6,
                            color: "var(--gray-500)",
                            fontSize: 13,
                          }}
                        >
                          {u.dept_name || "—"} • {u.tel || "—"}
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-end",
                          gap: 8,
                        }}
                      >
                        {accountBadge(u)}
                        <Dropdown
                          menu={{ items: actionMenuItems(u) }}
                          trigger={["click"]}
                        >
                          <Button
                            type="text"
                            icon={<MoreOutlined />}
                            aria-label="Thao tác"
                          />
                        </Dropdown>
                      </div>
                    </div>
                  </Card>
                ))}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    paddingTop: 4,
                  }}
                >
                  <Pagination
                    current={page}
                    pageSize={pageSize}
                    total={total}
                    onChange={(p, ps) => updateParams({ page: p, limit: ps })}
                    showSizeChanger
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <Table
            columns={columns}
            dataSource={users}
            rowKey={(r) => `${r.username}-${r.id ?? "none"}`}
            size="middle"
            sticky
            pagination={{
              current: page,
              pageSize,
              total,
              size: "default",
              onChange: (p, ps) => updateParams({ page: p, limit: ps }),
              showSizeChanger: true,
              pageSizeOptions: ["10", "20", "30", "50", "100"],
              showQuickJumper: true,
              showTotal: (t) => `Tổng ${t} người dùng`,
            }}
            className="responsive-table"
            scroll={{ x: 1100, y: "calc(100vh - 280px)" }}
          />
        )}
      </Spin>

      <Modal
        title="Tạo tài khoản hàng loạt"
        open={bulkOpen}
        onOk={() => void handleBulkCreate()}
        onCancel={() => setBulkOpen(false)}
        okText={`Tạo ${bulkCount} tài khoản`}
        cancelText="Hủy"
        confirmLoading={bulkLoading}
        width={480}
        destroyOnClose
      >
        <p style={{ marginBottom: 12 }}>
          Sẽ tạo tài khoản Supplier cho <strong>{bulkCount}</strong> nhân sự
          đang <span className="status-badge inactive">Chưa có TK</span>
          {search ? " trong kết quả tìm kiếm hiện tại" : ""}.
        </p>
        <p style={{ marginBottom: 16, color: "var(--gray-500)", fontSize: 13 }}>
          Tất cả dùng chung mật khẩu tạm bên dưới. User phải đổi mật khẩu khi
          đăng nhập lần đầu.
        </p>
        <Form form={bulkForm} layout="vertical">
          <Form.Item
            name="password"
            label="Mật khẩu tạm"
            rules={[
              { required: true, message: "Nhập mật khẩu tạm" },
              { min: 6, message: "Tối thiểu 6 ký tự" },
            ]}
          >
            <Input.Password placeholder="Tối thiểu 6 ký tự" />
          </Form.Item>
          <Form.Item
            name="language"
            label="Ngôn ngữ"
            rules={[{ required: true, message: "Chọn ngôn ngữ" }]}
          >
            <Select
              options={[
                { value: "vi", label: "Tiếng Việt" },
                { value: "en", label: "English" },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          resetUser
            ? `Đặt lại mật khẩu — ${resetUser.full_name || resetUser.username}`
            : ""
        }
        open={resetOpen}
        onOk={handleResetPassword}
        onCancel={() => setResetOpen(false)}
        okText="Đặt lại mật khẩu"
        cancelText="Hủy"
        width={440}
      >
        <Form form={resetForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item
            name="newPassword"
            label="Mật khẩu mới"
            rules={[
              { required: true, message: "Nhập mật khẩu mới" },
              { min: 6, message: "Tối thiểu 6 ký tự" },
            ]}
          >
            <Input.Password placeholder="Tối thiểu 6 ký tự" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="Xác nhận mật khẩu"
            dependencies={["newPassword"]}
            rules={[
              { required: true, message: "Xác nhận mật khẩu" },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue("newPassword") === value)
                    return Promise.resolve();
                  return Promise.reject(new Error("Mật khẩu không khớp"));
                },
              }),
            ]}
          >
            <Input.Password placeholder="Nhập lại mật khẩu mới" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          viewing
            ? `Chi tiết — ${viewing.profile?.name || viewing.username}`
            : "Chi tiết người dùng"
        }
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={
          viewing
            ? [
                <Button
                  key="edit"
                  type="primary"
                  onClick={() =>
                    navigate(
                      `/admin/users/${encodeURIComponent(viewing.username)}/edit`,
                    )
                  }
                >
                  Sửa
                </Button>,
                <Button key="close" onClick={() => setViewing(null)}>
                  Đóng
                </Button>,
              ]
            : null
        }
        width={720}
      >
        {viewing && (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="Username">
              {viewing.username}
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <span
                className={`status-badge ${viewing.status === "active" ? "active" : "inactive"}`}
              >
                {viewing.status === "active" ? "Hoạt động" : "Ngừng hoạt động"}
              </span>
            </Descriptions.Item>
            <Descriptions.Item label="Họ và tên" span={2}>
              {viewing.profile?.name || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Email">
              {viewing.profile?.email || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="SĐT">
              {viewing.profile?.tel || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Vai trò">
              {viewing.role?.name || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Ngôn ngữ">
              {viewing.language || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Phòng ban">
              {viewing.profile?.dept_name || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Chức danh">
              {viewing.profile?.job_position_name || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Giới tính">
              {(() => {
                const g = String(viewing.profile?.gender ?? "")
                  .trim()
                  .toLowerCase();
                if (g === "1" || g === "male" || g === "nam") return "Nam";
                if (g === "2" || g === "female" || g === "nữ" || g === "nu")
                  return "Nữ";
                if (
                  g === "0" ||
                  g === "3" ||
                  g === "other" ||
                  g === "khác" ||
                  g === "khac"
                )
                  return "Khác";
                return viewing.profile?.gender || "—";
              })()}
            </Descriptions.Item>
            <Descriptions.Item label="QL trực tiếp">
              {resolveEmployeeLabel(
                viewing.profile?.employee_id_qltt,
                employeeLabels,
              )}
            </Descriptions.Item>
            <Descriptions.Item label="QL gián tiếp">
              {resolveEmployeeLabel(
                viewing.profile?.employee_id_qlgt,
                employeeLabels,
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Đổi MK bắt buộc" span={2}>
              {viewing.must_change_password ? "Có" : "Không"}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default UserListPage;
