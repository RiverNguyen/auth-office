import { BadRequestException } from '@nestjs/common';
import { existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  assertSafeDiskUpload,
  assertSafeUploadContent,
  assertSafeUploadFilename,
} from './upload-safety.util';

describe('upload-safety.util', () => {
  it('chặn double extension nguy hiểm và biến thể ẩn đuôi', () => {
    for (const name of [
      'app.exe.jpg',
      'app.bat.jpg',
      'app.sh.jpg',
      'malware.jpg.exe',
      'app.jpg.(exe)',
      'app.(exe).jpg',
      'x.CMD.png',
      'a.ps1.pdf',
      'shell.php.jpg',
      'app.html.jpg',
      'macro.docm.pdf',
      'fake.pdf.jpg',
      'fake.jpg.pdf',
      'app\u202Egpj.exe',
      'noextension',
    ]) {
      expect(() => assertSafeUploadFilename(name)).toThrow(BadRequestException);
    }
  });

  it('cho phép tên bình thường / nhiều chấm vô hại', () => {
    for (const name of [
      'anh.jpg',
      'hop-dong.pdf',
      'report.final.docx',
      'archive.tar.gz',
      'v1.0.notes.txt',
      'hop-dong.2026.pdf',
    ]) {
      expect(() => assertSafeUploadFilename(name)).not.toThrow();
    }
  });

  it('chặn trailing chấm/khoảng trắng kiểu Windows', () => {
    expect(() => assertSafeUploadFilename('evil.exe.jpg.')).toThrow(
      BadRequestException,
    );
    expect(() => assertSafeUploadFilename('ok.pdf ')).not.toThrow();
  });

  it('chặn nội dung PE (MZ), ELF, Mach-O, script, .lnk dù đuôi là jpg', async () => {
    const samples = [
      Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]), // PE
      Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]), // ELF
      Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01]), // Mach-O
      Buffer.from('#!/bin/sh\nrm -rf /\n'), // Shebang
      Buffer.from([0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00]), // .lnk
    ];
    for (const buf of samples) {
      await expect(
        assertSafeUploadContent(buf, 'image/jpeg', 'app.jpg'),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('chặn file đổi đuôi giả (bat/text giả jpg, pdf, docx, svg chứa script)', async () => {
    await expect(
      assertSafeUploadContent(Buffer.from('@echo off\r\ncalc.exe\r\n'), 'image/jpeg', 'app.jpg'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      assertSafeUploadContent(Buffer.from('not a pdf'), 'application/pdf', 'doc.pdf'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      assertSafeUploadContent(Buffer.from('not a zip'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      assertSafeUploadContent(Buffer.from('<svg><script>alert(1)</script></svg>'), 'image/svg+xml', 'logo.svg'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cho phép JPEG, PDF, DOCX thật', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    await expect(assertSafeUploadContent(jpeg, 'image/jpeg', 'ok.jpg')).resolves.toBe(
      'image/jpeg',
    );
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
    await expect(assertSafeUploadContent(pdf, 'application/pdf', 'ok.pdf')).resolves.toBe(
      'application/pdf',
    );
    const docx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    await expect(assertSafeUploadContent(docx, 'application/octet-stream', 'ok.docx')).resolves.toBe(
      'application/octet-stream',
    );
  });

  it('assertSafeDiskUpload tự xoá file tạm khi nội dung không hợp lệ', async () => {
    const tmp = join(tmpdir(), `upload-safety-${Date.now()}.jpg`);
    writeFileSync(tmp, Buffer.from([0x4d, 0x5a, 0x90, 0x00]));
    await expect(assertSafeDiskUpload(tmp, 'fake.jpg', 'image/jpeg')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(existsSync(tmp)).toBe(false);
  });
});
