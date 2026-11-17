import { describe, expect, it } from "vitest";
import { batchFromEntries, batchFromFiles, runPool } from "./folderUpload";

const fileEntry = (name: string) =>
  ({ name, isFile: true, isDirectory: false, file: (ok: (f: File) => void) => ok(new File(["x"], name)) }) as any;

// readEntries trả theo đợt `chunk` mục, đợt cuối rỗng — giống trình duyệt
const dirEntry = (name: string, children: any[], chunk = 2) =>
  ({
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      let i = 0;
      return {
        readEntries: (ok: (e: any[]) => void) => {
          ok(children.slice(i, i + chunk));
          i += chunk;
        },
      };
    },
  }) as any;

describe("folderUpload", () => {
  it("duyệt thư mục lồng nhau, đọc nhiều đợt, giữ thư mục rỗng", async () => {
    const tree = dirEntry("A", [
      fileEntry("1.pdf"),
      fileEntry("2.pdf"),
      fileEntry("3.pdf"),
      dirEntry("B", [fileEntry("c.docx")]),
      dirEntry("Empty", []),
    ]);
    const batch = await batchFromEntries([tree, fileEntry("loose.txt")]);
    expect(batch.files.map((f) => f.path).sort()).toEqual(
      ["A/1.pdf", "A/2.pdf", "A/3.pdf", "A/B/c.docx", "loose.txt"].sort(),
    );
    expect(batch.dirs).toEqual(["A", "A/B", "A/Empty"]);
  });

  it("chọn thư mục bằng input webkitdirectory: suy ra thư mục cha, cha trước con", () => {
    const f = (path: string) => Object.assign(new File(["x"], path.split("/").pop()!), { webkitRelativePath: path });
    const batch = batchFromFiles([f("A/B/C/x.pdf"), f("A/y.pdf")]);
    expect(batch.dirs).toEqual(["A", "A/B", "A/B/C"]);
    expect(batchFromFiles([new File(["x"], "a.pdf")]).dirs).toEqual([]);
  });

  it("runPool không chạy quá giới hạn song song", async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      done.push(n);
    });
    expect(peak).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
