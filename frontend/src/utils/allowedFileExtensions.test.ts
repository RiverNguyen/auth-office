import { describe, expect, it } from "vitest";
import { getUnsafeUploadFilenameError, validateUploadFile } from "./allowedFileExtensions";

describe("upload safety (frontend)", () => {
  it("chặn double extension và biến thể ẩn đuôi", () => {
    for (const name of [
      "app.exe.jpg",
      "app.bat.jpg",
      "app.sh.jpg",
      "malware.jpg.exe",
      "app.jpg.(exe)",
      "app.(exe).jpg",
      "fake.pdf.jpg",
      "app\u202Egpj.exe",
      "noext",
    ]) {
      expect(getUnsafeUploadFilenameError(name)).not.toBeNull();
    }
  });

  it("cho phép tên hợp lệ", () => {
    for (const name of ["avatar.png", "logo.webp", "report.final.docx", "archive.tar.gz", "v1.0.notes.txt"]) {
      expect(getUnsafeUploadFilenameError(name)).toBeNull();
    }
  });

  it("validateUploadFile chặn PE/script giả đuôi ảnh và cho phép PNG/JPEG thật", async () => {
    const fakePe = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], "avatar.jpg", { type: "image/jpeg" });
    expect(await validateUploadFile(fakePe)).not.toBeNull();

    const fakeBat = new File(["@echo off\r\ncalc.exe"], "logo.png", { type: "image/png" });
    expect(await validateUploadFile(fakeBat)).not.toBeNull();

    const realJpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], "avatar.jpg", {
      type: "image/jpeg",
    });
    expect(await validateUploadFile(realJpg)).toBeNull();
  });
});
