import { describe, expect, it } from "vitest";
import { duplicateKeys, matchBulk, type BulkRow } from "./bulkMatch";

const employees = [
  { username: "tuandh", fullName: "Đinh Huy Tuân", code: "NV001" },
  { username: "nv.a", fullName: "Nguyễn A", code: null },
  { username: "lanpt", fullName: "Phạm Thị Lan", code: null },
  { username: "lanpt2", fullName: "Phạm Thị Lan", code: null },
  { username: "an", fullName: "An", code: null },
];
const item = (path: string) => ({ file: new File(["x"], path.split("/").pop()!), path });
const pick = (paths: string[]) => matchBulk(paths.map(item), employees).map((r) => [r.employee, r.folder, r.matchedBy]);

describe("matchBulk", () => {
  it("thư mục theo nhân viên: phần sau là thư mục con trong hồ sơ", () => {
    expect(pick(["Ho so T11/tuandh/CCCD/mat-truoc.jpg", "TUANDH/hop-dong.pdf", "Ho so/Đinh Huy Tuân (tuandh)/a.pdf"])).toEqual([
      ["tuandh", "CCCD", "folder"],
      ["tuandh", "", "folder"],
      ["tuandh", "", "folder"],
    ]);
  });

  it("tên file chứa username hoặc mã NV; username có dấu chấm vẫn khớp", () => {
    expect(pick(["tuandh_cccd.pdf", "cccd - NV001.pdf", "nv.a.pdf", "Gom/CCCD/nv.a_cccd.pdf"])).toEqual([
      ["tuandh", "", "name"],
      ["tuandh", "", "name"],
      ["nv.a", "", "name"],
      ["nv.a", "CCCD", "name"],
    ]);
  });

  it("họ tên đầy đủ ở thư mục hoặc tên file, không phân biệt dấu", () => {
    expect(pick(["Ho so T11/Đinh Huy Tuân/CCCD/mat-truoc.jpg", "CCCD - Dinh_Huy_Tuan.pdf", "dinh huy tuan.PDF"])).toEqual([
      ["tuandh", "CCCD", "folder"],
      ["tuandh", "", "name"],
      ["tuandh", "", "name"],
    ]);
  });

  it("trùng họ tên hoặc tên 1 chữ thì không tự gắn", () => {
    const rows = matchBulk([item("Phạm Thị Lan/cccd.pdf"), item("Bản cam kết An.pdf")], employees);
    expect(rows.map((r) => r.employee)).toEqual([null, null]);
    expect(rows[0].note).toContain("lanpt, lanpt2");
  });

  it("không khớp ai thì để HR chọn tay", () => {
    expect(pick(["scan_001.pdf", "Gom/khac/x.pdf"])).toEqual([
      [null, "", null],
      [null, "khac", null],
    ]);
  });
});

describe("duplicateKeys", () => {
  const row = (key: string, employee: string | null, folder: string, name: string) =>
    ({ key, employee, folder, path: name, file: new File(["x"], name), matchedBy: null }) as BulkRow;

  it("đánh dấu file đã có ở đích (không phân biệt hoa thường) và file trùng trong cùng đợt", () => {
    const rows = [
      row("a", "tuandh", "CCCD", "CCCD.pdf"),
      row("b", "tuandh", " CCCD/ ", "moi.pdf"),
      row("c", "tuandh", "CCCD", "moi.pdf"),
      row("d", "giangdg", "CCCD", "moi.pdf"),
      row("e", null, "", "moi.pdf"),
    ];
    const existing = new Map([["tuandh|CCCD", ["cccd.pdf"]]]);
    expect([...duplicateKeys(rows, existing)]).toEqual(["a", "c"]);
    // File đã upload xong trong đợt không tính là trùng với chính nó
    expect([...duplicateKeys(rows, existing, new Set(["a", "b"]))]).toEqual([]);
  });
});
