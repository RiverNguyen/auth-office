import { BadRequestException } from '@nestjs/common';
import { unlinkSync } from 'fs';
import { open } from 'fs/promises';
import type { VirusScanService } from './virus-scan.service';

/** Đuôi nguy hiểm — chặn cả khi nằm cuối hoặc giữa tên (double extension: app.exe.jpg, app.jpg.exe). */
export const BLOCKED_EXTS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.scr',
  '.ps1',
  '.ps2',
  '.psc1',
  '.vbs',
  '.vbe',
  '.vb',
  '.wsf',
  '.wsh',
  '.hta',
  '.js',
  '.jse',
  '.mjs',
  '.cjs',
  '.msi',
  '.msp',
  '.mst',
  '.dll',
  '.sys',
  '.drv',
  '.cpl',
  '.ocx',
  '.jar',
  '.war',
  '.ear',
  '.class',
  '.sh',
  '.bash',
  '.zsh',
  '.csh',
  '.ksh',
  '.fish',
  '.php',
  '.phtml',
  '.php3',
  '.php4',
  '.php5',
  '.php7',
  '.phar',
  '.asp',
  '.aspx',
  '.asa',
  '.asax',
  '.ashx',
  '.asmx',
  '.jsp',
  '.jspx',
  '.cgi',
  '.pl',
  '.py',
  '.pyw',
  '.rb',
  '.reg',
  '.lnk',
  '.inf',
  '.pif',
  '.scf',
  '.url',
  '.chm',
  '.msc',
  '.cab',
  '.apk',
  '.dmg',
  '.pkg',
  '.deb',
  '.rpm',
  '.app',
  '.bin',
  '.run',
  '.elf',
  '.out',
  '.htm',
  '.html',
  '.xhtml',
  '.shtml',
  '.shtm',
  '.docm',
  '.xlsm',
  '.pptm',
  '.dotm',
  '.xltm',
  '.potm',
  '.htaccess',
  '.htpasswd',
]);

/** Đuôi phổ biến nếu xuất hiện ở vị trí trung gian thì coi là double extension (vd: app.pdf.jpg, app.jpg.txt). */
const KNOWN_DOUBLE_EXTS = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'bmp',
  'svg',
  'ico',
  'tif',
  'tiff',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'odp',
  'rtf',
  'txt',
  'csv',
  'zip',
  'rar',
  '7z',
  'gz',
  'bz2',
  'xz',
  'xml',
  'json',
  'mp3',
  'mp4',
  'avi',
  'mov',
  'mkv',
  'wav',
  'sql',
  'iso',
  'img',
]);

/** Loại file-type nhận diện theo nội dung (bắt cả khi đổi đuôi hiển thị). */
export const BLOCKED_DETECTED_EXTS = new Set([
  'exe',
  'elf',
  'macho',
  'msi',
  'dll',
  'cab',
  'deb',
  'rpm',
  'crx',
  'xpi',
  'swf',
  'wasm',
]);

// Ký tự điều hướng Unicode (RLO) dùng để giả mạo đuôi file trên Windows/macOS
const BIDI_OR_NULL_RE = /[\u0000\u202A-\u202E\u2066-\u2069]/;
const VALID_FINAL_EXT_RE = /^[a-z0-9]{1,12}$/;

/**
 * Chặn đuôi nguy hiểm, double extension (app.exe.jpg, app.bat.jpg, app.sh.jpg, app.jpg.exe, app.pdf.jpg),
 * ký tự giả mạo (app.jpg.(exe), RLO Unicode), và trailing "." / khoảng trắng kiểu Windows ẩn đuôi.
 */
export function assertSafeUploadFilename(rawName: string) {
  const raw = String(rawName ?? '');
  if (BIDI_OR_NULL_RE.test(raw)) {
    throw new BadRequestException('Tên file chứa ký tự không hợp lệ');
  }
  const base = raw
    .split(/[/\\]/)
    .pop()
    ?.trim();
  if (!base) throw new BadRequestException('Tên file không hợp lệ');

  // Windows: "file.jpg." / "file.jpg " vẫn được coi là .jpg khi ẩn đuôi
  const cleaned = base.replace(/[.\s]+$/g, '').toLowerCase();
  const parts = cleaned.split('.').filter((p) => p.length > 0);

  if (parts.length < 2) {
    throw new BadRequestException(
      'File phải có phần mở rộng hợp lệ (không nhận file không đuôi)',
    );
  }

  const last = parts[parts.length - 1];
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    const stripped = seg.replace(/^[(\[{]+|[)\]}]+$/g, '');
    if (BLOCKED_EXTS.has(`.${seg}`) || (stripped && BLOCKED_EXTS.has(`.${stripped}`))) {
      throw new BadRequestException(
        `Định dạng không được phép: phát hiện ".${stripped || seg}" trong tên file (kể cả double extension).`,
      );
    }
  }

  if (!VALID_FINAL_EXT_RE.test(last)) {
    throw new BadRequestException(
      `Phần mở rộng ".${last}" không hợp lệ.`,
    );
  }

  for (let i = 1; i < parts.length - 1; i++) {
    const seg = parts[i];
    const isTarArchive =
      i === parts.length - 2 &&
      seg === 'tar' &&
      (last === 'gz' || last === 'bz2' || last === 'xz');
    if (!isTarArchive && KNOWN_DOUBLE_EXTS.has(seg)) {
      throw new BadRequestException(
        `Không cho phép tệp có double extension (".${seg}.${last}").`,
      );
    }
  }
}

function getFinalExt(fileName?: string): string {
  if (!fileName) return '';
  const base = String(fileName)
    .split(/[/\\]/)
    .pop()
    ?.trim()
    .replace(/[.\s]+$/g, '')
    .toLowerCase();
  if (!base) return '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot) : '';
}

function assertMagicMatchesExtension(head: Buffer, ext: string) {
  switch (ext) {
    case '.pdf': {
      const sample = head.subarray(0, 1024).toString('latin1');
      if (!sample.includes('%PDF-')) {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng PDF thực tế',
        );
      }
      return;
    }
    case '.jpg':
    case '.jpeg':
      if (head.length < 3 || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng ảnh JPEG thực tế',
        );
      }
      return;
    case '.png':
      if (
        head.length < 8 ||
        head[0] !== 0x89 ||
        head[1] !== 0x50 ||
        head[2] !== 0x4e ||
        head[3] !== 0x47 ||
        head[4] !== 0x0d ||
        head[5] !== 0x0a ||
        head[6] !== 0x1a ||
        head[7] !== 0x0a
      ) {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng ảnh PNG thực tế',
        );
      }
      return;
    case '.gif': {
      const sig = head.subarray(0, 6).toString('ascii');
      if (sig !== 'GIF87a' && sig !== 'GIF89a') {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng ảnh GIF thực tế',
        );
      }
      return;
    }
    case '.webp':
      if (
        head.length < 12 ||
        head.subarray(0, 4).toString('ascii') !== 'RIFF' ||
        head.subarray(8, 12).toString('ascii') !== 'WEBP'
      ) {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng ảnh WebP thực tế',
        );
      }
      return;
    case '.docx':
    case '.xlsx':
    case '.pptx':
    case '.zip':
      if (
        head.length < 4 ||
        head[0] !== 0x50 ||
        head[1] !== 0x4b ||
        (head[2] !== 0x03 && head[2] !== 0x05 && head[2] !== 0x07)
      ) {
        throw new BadRequestException(
          `Nội dung file không khớp định dạng ${ext} thực tế`,
        );
      }
      return;
    case '.svg': {
      const text = head.toString('utf8').toLowerCase();
      if (!text.includes('<svg')) {
        throw new BadRequestException(
          'Nội dung file không khớp định dạng ảnh SVG thực tế',
        );
      }
      if (/<script\b/i.test(text) || /javascript:/i.test(text)) {
        throw new BadRequestException(
          'File SVG chứa script không được phép upload',
        );
      }
      return;
    }
    default:
      return;
  }
}

/**
 * Kiểm tra nội dung thật (magic bytes + file-type + đối chiếu đuôi khai báo).
 * Bắt PE/ELF/Mach-O/script kể cả khi OS ẩn đuôi cuối hoặc đổi tên thành .jpg/.pdf.
 */
export async function assertSafeUploadContent(
  head: Buffer,
  fallbackMime?: string | null,
  fileName?: string,
) {
  if (!head?.length) {
    throw new BadRequestException('Không đọc được nội dung file');
  }

  // PE / DOS MZ
  if (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) {
    throw new BadRequestException(
      'Nội dung file là chương trình thực thi Windows, không được phép upload',
    );
  }
  // ELF
  if (
    head.length >= 4 &&
    head[0] === 0x7f &&
    head[1] === 0x45 &&
    head[2] === 0x4c &&
    head[3] === 0x46
  ) {
    throw new BadRequestException(
      'Nội dung file là chương trình thực thi Linux, không được phép upload',
    );
  }
  // Mach-O / Java class
  if (head.length >= 4) {
    const magic = head.readUInt32BE(0);
    if (
      magic === 0xfeedface ||
      magic === 0xfeedfacf ||
      magic === 0xcefaedfe ||
      magic === 0xcffaedfe ||
      magic === 0xcafebabe
    ) {
      throw new BadRequestException(
        'Nội dung file là chương trình thực thi, không được phép upload',
      );
    }
  }
  // Windows Shortcut (.lnk)
  if (
    head.length >= 8 &&
    head[0] === 0x4c &&
    head[1] === 0x00 &&
    head[2] === 0x00 &&
    head[3] === 0x00 &&
    head[4] === 0x01 &&
    head[5] === 0x14 &&
    head[6] === 0x02 &&
    head[7] === 0x00
  ) {
    throw new BadRequestException(
      'Nội dung file là shortcut hệ thống (.lnk), không được phép upload',
    );
  }
  // Shebang scripts #!
  if (head.length >= 2 && head[0] === 0x23 && head[1] === 0x21) {
    throw new BadRequestException(
      'Nội dung file là script thực thi, không được phép upload',
    );
  }

  const ext = getFinalExt(fileName);
  if (ext) {
    assertMagicMatchesExtension(head, ext);
  }

  try {
    const { fileTypeFromBuffer } = await import('file-type');
    const detected = await fileTypeFromBuffer(head);
    if (detected && BLOCKED_DETECTED_EXTS.has(detected.ext)) {
      throw new BadRequestException(
        'Nội dung file là file thực thi, không được phép upload',
      );
    }
    return detected?.mime ?? fallbackMime ?? null;
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    // Môi trường test / thiếu ESM: đã chặn bằng magic bytes ở trên
    return fallbackMime ?? null;
  }
}

export async function readFileHead(filePath: string, maxBytes = 4100): Promise<Buffer> {
  const fh = await open(filePath, 'r');
  try {
    const buf = Buffer.alloc(maxBytes);
    const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

function safeUnlink(filePath: string) {
  try {
    unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

/** Kiểm tra toàn diện file đã ghi ra đĩa (tên + magic bytes + ClamAV), tự xoá nếu không an toàn. */
export async function assertSafeDiskUpload(
  filePath: string,
  originalName: string,
  fallbackMime?: string | null,
  virusScan?: Pick<VirusScanService, 'scanFile'>,
) {
  try {
    assertSafeUploadFilename(originalName);
    const head = await readFileHead(filePath);
    const mime = await assertSafeUploadContent(head, fallbackMime, originalName);
    if (virusScan) {
      await virusScan.scanFile(filePath, originalName);
    }
    return mime;
  } catch (error) {
    safeUnlink(filePath);
    throw error;
  }
}

/** Kiểm tra toàn diện file trong bộ nhớ (tên + magic bytes + ClamAV). */
export async function assertSafeBufferUpload(
  buffer: Buffer,
  originalName: string,
  fallbackMime?: string | null,
  virusScan?: Pick<VirusScanService, 'scanBuffer'>,
) {
  assertSafeUploadFilename(originalName);
  const mime = await assertSafeUploadContent(
    buffer.subarray(0, 4100),
    fallbackMime,
    originalName,
  );
  if (virusScan) {
    await virusScan.scanBuffer(buffer, originalName);
  }
  return mime;
}
