import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/fsService", () => ({
  default: {
    list: vi.fn(async () => [{ id: "f1", name: "a.pdf", type: "file", parentId: null }]),
    update: vi.fn(async () => ({})),
    copy: vi.fn(async () => ({})),
  },
}));
vi.mock("@/services/hrFileService", () => ({
  default: {
    list: vi.fn(),
    employees: vi.fn(async () => [{ username: "nv.a", fullName: "Nguyễn A", fileCount: 2 }]),
    update: vi.fn(async (id: string) => ({ id, employeeUsername: "nv.a", parentId: null, type: "file", name: "x" })),
    remove: vi.fn(async () => ({ deleted: 1 })),
    upload: vi.fn(async () => ({ id: "u9", employeeUsername: "nv.b", parentId: null, type: "file", name: "y" })),
  },
}));

import fsService from "@/services/fsService";
import hrFileService from "@/services/hrFileService";
import drive, { parseHrId } from "./drive";

const hr = vi.mocked(hrFileService);
const asHr = { employee: "hr", canManage: true, breadcrumb: [], items: [] };
const ownFile = { id: "u2", employeeUsername: "nv.b", parentId: null, type: "file", name: "cccd.pdf" } as any;
const asStaff = { employee: "nv.b", canManage: false, breadcrumb: [], items: [ownFile] };

describe("drive (file manager + hồ sơ nhân sự)", () => {
  beforeEach(async () => {
    hr.list.mockResolvedValue(asHr);
    await drive.list(null); // drive giữ trạng thái người xem → đưa về HR có ổ chung
    vi.clearAllMocks();
  });

  it("gốc có thêm folder Hồ sơ nhân sự (HR) / File cá nhân (người khác)", async () => {
    expect((await drive.list(null)).map((n) => [n.id, n.name])).toEqual([["f1", "a.pdf"], ["hr", "Hồ sơ nhân sự"]]);
    hr.list.mockResolvedValue(asStaff);
    expect((await drive.list(null)).at(-1)?.name).toBe("File cá nhân");
  });

  it("không có FS_VIEW (403) vẫn thấy folder Hồ sơ nhân sự", async () => {
    vi.mocked(fsService.list).mockRejectedValueOnce({ response: { status: 403 } });
    expect((await drive.list(null)).map((n) => n.id)).toEqual(["hr"]);
    vi.mocked(fsService.list).mockRejectedValueOnce({ response: { status: 500 } });
    await expect(drive.list(null)).rejects.toBeTruthy();
  });

  it("HR thấy folder từng nhân viên; người khác thấy luôn file của mình, không qua folder", async () => {
    expect((await drive.list("hr")).map((n) => [n.id, n.name])).toEqual([["hr:nv.a", "Nguyễn A (nv.a)"]]);

    hr.list.mockResolvedValue(asStaff);
    expect((await drive.list("hr")).map((n) => [n.id, n.parentId])).toEqual([["hr:nv.b:u2", "hr"]]);
    expect(hr.employees).toHaveBeenCalledTimes(1);

    // Upload/tạo ở gốc "File cá nhân" ghi vào hồ sơ của chính mình
    await drive.upload("hr", new File(["x"], "y.pdf"));
    expect(hr.upload).toHaveBeenCalledWith("nv.b", null, expect.any(File));
    await drive.update("hr:nv.b:u2", { parentId: "hr" });
    expect(hr.update).toHaveBeenCalledWith("u2", { name: undefined, parentId: null });
  });

  it("file trong hồ sơ mang id hr:<username>:<uuid>, parent đúng", async () => {
    await drive.list("hr"); // người xem là HR
    hr.list.mockResolvedValueOnce({
      employee: "nv.a",
      canManage: true,
      breadcrumb: [],
      items: [{ id: "u1", employeeUsername: "nv.a", parentId: null, type: "file", name: "cccd.pdf" } as any],
    });
    const [node] = await drive.list("hr:nv.a");
    expect(hr.list).toHaveBeenCalledWith("nv.a", null);
    expect(node).toMatchObject({ id: "hr:nv.a:u1", parentId: "hr:nv.a" });
    expect(parseHrId(node.id)).toEqual({ employee: "nv.a", nodeId: "u1" });
  });

  it("chỉ chuyển trong hồ sơ cùng nhân viên; không trộn với ổ chung", async () => {
    await drive.list("hr"); // người xem là HR
    await drive.update("hr:nv.a:u1", { parentId: "hr:nv.a:dir" });
    expect(hr.update).toHaveBeenCalledWith("u1", { name: undefined, parentId: "dir" });

    await expect(drive.update("hr:nv.a:u1", { parentId: "hr:nv.b" })).rejects.toThrow();
    await expect(drive.update("hr:nv.a:u1", { parentId: null })).rejects.toThrow();
    await expect(drive.update("f1", { parentId: "hr:nv.a" })).rejects.toThrow();
    await expect(drive.copy("hr:nv.a:u1", null)).rejects.toThrow();
    await expect(drive.remove("hr:nv.a")).rejects.toThrow();
    expect(fsService.update).not.toHaveBeenCalled();
  });

  it("không có ổ chung và không phải HR: file của mình nằm thẳng ở gốc", async () => {
    vi.mocked(fsService.list).mockRejectedValueOnce({ response: { status: 403 } });
    hr.list.mockResolvedValue(asStaff);
    expect((await drive.list(null)).map((n) => [n.id, n.parentId])).toEqual([["hr:nv.b:u2", null]]);
  });
});
