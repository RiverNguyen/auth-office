import type { UploadItem } from "./folderUpload";

export type BulkEmployee = { username: string; fullName: string | null; code?: string | null };

export type BulkRow = {
  key: string;
  file: File;
  path: string;
  employee: string | null;
  /** Thư mục con trong hồ sơ nhân viên ("" = gốc hồ sơ), vd "CCCD" hoặc "Hợp đồng/2024". */
  folder: string;
  matchedBy: "folder" | "name" | null;
  /** Lý do không tự gắn, vd trùng họ tên. */
  note?: string;
};

const norm = (s: string) => s.trim().toLowerCase();

/** "Đinh_Huy-Tuân" → "dinh huy tuan": bỏ dấu, gộp _ - . khoảng trắng. */
export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[_\-.\s]+/g, " ")
    .trim();

type Hit = { employee: string | null; note?: string };

/** Tìm nhân viên theo username / mã NV / "Họ tên (username)" (khớp đúng), rồi theo họ tên (bỏ dấu, nằm trong chuỗi). */
export const employeeIndex = (employees: BulkEmployee[]) => {
  const exact = new Map<string, string>();
  const byName = new Map<string, string[]>(); // "dinh huy tuan" → [username…]
  for (const e of employees) {
    exact.set(norm(e.username), e.username);
    if (e.code) exact.set(norm(e.code), e.username);
    const n = e.fullName ? plain(e.fullName) : "";
    // Tên 1 chữ dễ khớp nhầm (vd "An" trong "Bản cam kết") nên không dùng
    if (n.includes(" ")) byName.set(n, [...(byName.get(n) ?? []), e.username]);
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length); // tên dài trước: "nguyen van an" thắng "van an"

  const byExact = (token: string) => {
    const t = norm(token);
    return exact.get(t) ?? exact.get(norm(/\(([^()]+)\)\s*$/.exec(t)?.[1] ?? "")) ?? null;
  };
  const byFullName = (text: string): Hit | null => {
    const t = ` ${plain(text)} `;
    const name = names.find((n) => t.includes(` ${n} `));
    if (!name) return null;
    const users = byName.get(name)!;
    return users.length === 1 ? { employee: users[0] } : { employee: null, note: `Trùng họ tên: ${users.join(", ")}` };
  };
  return { byExact, byFullName };
};

/**
 * Gắn file với nhân viên theo thứ tự:
 * 1. thư mục trên cùng khớp nhân viên: "tuandh/CCCD/a.pdf" hoặc "Đinh Huy Tuân/CCCD/a.pdf" → tuandh, thư mục con "CCCD";
 * 2. tên file chứa username/mã NV/họ tên: "Gom/CCCD/tuandh_cccd.pdf", "CCCD - Dinh Huy Tuan.pdf" → tuandh.
 *    Thư mục ngoài cùng là thư mục HR chọn/kéo vào để gom file nên bỏ khỏi đường dẫn con.
 * Trùng họ tên thì không tự gắn (để HR chọn tay).
 */
export const matchBulk = (items: UploadItem[], employees: BulkEmployee[]): BulkRow[] => {
  const { byExact, byFullName } = employeeIndex(employees);
  return items.map(({ file, path }, i) => {
    const parts = path.split("/").filter(Boolean);
    const name = parts.pop() ?? file.name;
    const row = { key: `${i}:${path}`, file, path };
    let note: string | undefined;
    for (let d = 0; d < parts.length; d++) {
      const hit = byExact(parts[d]) ? { employee: byExact(parts[d]) } : byFullName(parts[d]);
      if (hit?.employee) return { ...row, employee: hit.employee, folder: parts.slice(d + 1).join("/"), matchedBy: "folder" as const };
      note ??= hit?.note;
    }
    const base = name.replace(/\.[^.]+$/, "");
    // Từ < 3 ký tự ("An", "Ho") dễ trùng username ngắn nên chỉ khớp khi là cả tên file
    const tokens = base.split(/[_\-\s]+/).filter((t) => t.length >= 3);
    const exact = [base, ...tokens].map(byExact).find(Boolean);
    const hit = exact ? { employee: exact } : byFullName(base);
    const employee = hit?.employee ?? null;
    return {
      ...row,
      employee,
      folder: parts.slice(1).join("/"),
      matchedBy: employee ? ("name" as const) : null,
      note: employee ? undefined : (hit?.note ?? note),
    };
  });
};

export const cleanFolder = (f: string) =>
  f
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("/");

/** Khoá đích upload: "username|Thư mục/con" ("" = gốc hồ sơ). */
export const targetOf = (r: Pick<BulkRow, "employee" | "folder">) => `${r.employee}|${cleanFolder(r.folder)}`;

const sameName = (s: string) => s.trim().toLowerCase();

/**
 * File sẽ thành bản sao "x (1).pdf" nếu upload: đã có file cùng tên ở đích, hoặc trùng với file đứng trước trong đợt này.
 * `existing`: đích → tên file đang có (đích chưa tải xong thì không có khoá → chưa đánh dấu).
 */
export const duplicateKeys = (rows: BulkRow[], existing: Map<string, string[]>, skip: Set<string> = new Set()) => {
  const seen = new Map<string, Set<string>>();
  const dup = new Set<string>();
  for (const r of rows) {
    if (!r.employee || skip.has(r.key)) continue;
    const target = targetOf(r);
    const name = sameName(r.file.name);
    const inBatch = seen.get(target) ?? new Set<string>();
    if (inBatch.has(name) || existing.get(target)?.some((n) => sameName(n) === name)) dup.add(r.key);
    inBatch.add(name);
    seen.set(target, inBatch);
  }
  return dup;
};
