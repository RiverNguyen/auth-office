/** Ảnh đại diện, logo công ty — khớp upload.controller.ts */
export const AVATAR_LOGO_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp'] as const;

/** Ảnh chữ ký cá nhân / MISA — khớp users.controller.ts (tách nền → PNG) */
export const SIGNATURE_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

/** PDF trình ký / đính kèm văn bản */
export const SIGNING_DOCUMENT_EXTENSIONS = ['.pdf'] as const;

/** Word biểu mẫu (template loại văn bản) */
export const TEMPLATE_WORD_EXTENSIONS = ['.doc', '.docx'] as const;

/** Bảng tính Office (nếu được bật trong cài đặt chung) */
export const SPREADSHEET_EXTENSIONS = ['.xls', '.xlsx'] as const;

/** Hợp nhất mọi định dạng ảnh mà backend có endpoint xử lý */
export const ALL_IMAGE_EXTENSIONS = [
    ...new Set([...AVATAR_LOGO_IMAGE_EXTENSIONS, ...SIGNATURE_IMAGE_EXTENSIONS]),
] as string[];

export const DEFAULT_ALLOWED_EXTS_STRING =
    '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp';

function intersectWithCaps(configured: string[], caps: readonly string[]): string[] {
    const capSet = new Set(caps);
    return configured.filter((ext) => capSet.has(ext));
}

export function parseAllowedExts(raw?: string | null): string[] {
    if (!raw?.trim()) return [];
    return raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.startsWith('.'));
}

/** Định dạng ảnh hiệu lực cho avatar / logo (cấu hình ∩ khả năng API upload/image) */
export function getAllowedAvatarExtensions(raw?: string | null): string[] {
    const configured = parseAllowedExts(raw);
    if (configured.length === 0) return [...AVATAR_LOGO_IMAGE_EXTENSIONS];
    return intersectWithCaps(configured, AVATAR_LOGO_IMAGE_EXTENSIONS);
}

/** Định dạng ảnh hiệu lực cho chữ ký (cấu hình ∩ khả năng API users/me/signature) */
export function getAllowedSignatureExtensions(raw?: string | null): string[] {
    const configured = parseAllowedExts(raw);
    if (configured.length === 0) return [...SIGNATURE_IMAGE_EXTENSIONS];
    return intersectWithCaps(configured, SIGNATURE_IMAGE_EXTENSIONS);
}

/** @deprecated Dùng getAllowedAvatarExtensions hoặc getAllowedSignatureExtensions */
export function getAllowedImageExtensions(raw?: string | null): string[] {
    return getAllowedAvatarExtensions(raw);
}

export function getAllowedTemplateExtensions(raw?: string | null): string[] {
    const all = parseAllowedExts(raw);
    if (all.length === 0) return [...TEMPLATE_WORD_EXTENSIONS];
    return all.filter((ext) => (TEMPLATE_WORD_EXTENSIONS as readonly string[]).includes(ext));
}

export function getAllowedSigningPdfAccept(raw?: string | null): string {
    const all = parseAllowedExts(raw);
    const pdfs = all.filter((ext) => ext === '.pdf');
    return pdfs.length > 0 ? pdfs.join(',') : '.pdf';
}

export type AllowedExtensionCategories = {
    signingDocuments: string[];
    templates: string[];
    spreadsheets: string[];
    avatarImages: string[];
    signatureImages: string[];
    other: string[];
};

/** Phân loại theo mục đích — chỉ hiển thị định dạng thực sự dùng được (cấu hình ∩ giới hạn backend) */
export function categorizeAllowedExts(raw?: string | null): AllowedExtensionCategories {
    const configured = parseAllowedExts(raw);
    const signingDocuments = intersectWithCaps(configured, SIGNING_DOCUMENT_EXTENSIONS);
    const templates = intersectWithCaps(configured, TEMPLATE_WORD_EXTENSIONS);
    const spreadsheets = intersectWithCaps(configured, SPREADSHEET_EXTENSIONS);
    const avatarImages = intersectWithCaps(configured, AVATAR_LOGO_IMAGE_EXTENSIONS);
    const signatureImages = intersectWithCaps(configured, SIGNATURE_IMAGE_EXTENSIONS);
    const known = new Set([
        ...signingDocuments,
        ...templates,
        ...spreadsheets,
        ...avatarImages,
        ...signatureImages,
    ]);
    const other = configured.filter((ext) => !known.has(ext));
    return { signingDocuments, templates, spreadsheets, avatarImages, signatureImages, other };
}

export function formatExtList(exts: string[], emptyLabel = '—'): string {
    return exts.length > 0 ? exts.join(', ') : emptyLabel;
}

const BLOCKED_UPLOAD_EXTS = new Set([
    '.exe', '.bat', '.cmd', '.com', '.scr', '.ps1', '.ps2', '.psc1',
    '.vbs', '.vbe', '.vb', '.wsf', '.wsh', '.hta', '.js', '.jse', '.mjs', '.cjs',
    '.msi', '.msp', '.mst', '.dll', '.sys', '.drv', '.cpl', '.ocx',
    '.jar', '.war', '.ear', '.class', '.sh', '.bash', '.zsh', '.csh', '.ksh', '.fish',
    '.php', '.phtml', '.php3', '.php4', '.php5', '.php7', '.phar',
    '.asp', '.aspx', '.asa', '.asax', '.ashx', '.asmx', '.jsp', '.jspx',
    '.cgi', '.pl', '.py', '.pyw', '.rb', '.reg', '.lnk', '.inf', '.pif',
    '.scf', '.url', '.chm', '.msc', '.cab', '.apk', '.dmg', '.pkg', '.deb', '.rpm',
    '.app', '.bin', '.run', '.elf', '.out', '.htm', '.html', '.xhtml', '.shtml', '.shtm',
    '.docm', '.xlsm', '.pptm', '.dotm', '.xltm', '.potm', '.htaccess', '.htpasswd',
]);

const KNOWN_DOUBLE_EXTS = new Set([
    'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'tif', 'tiff',
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'txt', 'csv',
    'zip', 'rar', '7z', 'gz', 'bz2', 'xz', 'xml', 'json',
    'mp3', 'mp4', 'avi', 'mov', 'mkv', 'wav', 'sql', 'iso', 'img',
]);

const BIDI_OR_NULL_RE = /[\u0000\u202A-\u202E\u2066-\u2069]/;
const VALID_FINAL_EXT_RE = /^[a-z0-9]{1,12}$/;

/** Kiểm tra tên file phía client (khớp backend assertSafeUploadFilename) trước khi tạo thư mục / gửi request. */
export function getUnsafeUploadFilenameError(rawName: string): string | null {
    const raw = String(rawName ?? '');
    if (BIDI_OR_NULL_RE.test(raw)) return 'Tên file chứa ký tự không hợp lệ';
    const base = raw.split(/[/\\]/).pop()?.trim();
    if (!base) return 'Tên file không hợp lệ';

    const cleaned = base.replace(/[.\s]+$/g, '').toLowerCase();
    const parts = cleaned.split('.').filter((p) => p.length > 0);
    if (parts.length < 2) {
        return 'File phải có phần mở rộng hợp lệ (không nhận file không đuôi)';
    }

    const last = parts[parts.length - 1];
    for (let i = 1; i < parts.length; i++) {
        const seg = parts[i];
        const stripped = seg.replace(/^[(\[{]+|[)\]}]+$/g, '');
        if (BLOCKED_UPLOAD_EXTS.has(`.${seg}`) || (stripped && BLOCKED_UPLOAD_EXTS.has(`.${stripped}`))) {
            return `Định dạng không được phép: phát hiện ".${stripped || seg}" trong tên file (kể cả double extension).`;
        }
    }

    if (!VALID_FINAL_EXT_RE.test(last)) {
        return `Phần mở rộng ".${last}" không hợp lệ.`;
    }

    for (let i = 1; i < parts.length - 1; i++) {
        const seg = parts[i];
        const isTarArchive =
            i === parts.length - 2 && seg === 'tar' && (last === 'gz' || last === 'bz2' || last === 'xz');
        if (!isTarArchive && KNOWN_DOUBLE_EXTS.has(seg)) {
            return `Không cho phép tệp có double extension (".${seg}.${last}").`;
        }
    }
    return null;
}

/** Kiểm tra cả tên file (double extension, đuôi nguy hiểm) lẫn magic bytes thực tế phía client. */
export async function validateUploadFile(file: File): Promise<string | null> {
    const nameErr = getUnsafeUploadFilenameError(file.name);
    if (nameErr) return nameErr;

    try {
        const buf = await file.slice(0, 4100).arrayBuffer();
        const head = new Uint8Array(buf);
        if (!head.length) return 'Không đọc được nội dung file';

        // PE / DOS MZ
        if (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) {
            return 'Nội dung file là chương trình thực thi Windows, không được phép upload';
        }
        // ELF
        if (head.length >= 4 && head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) {
            return 'Nội dung file là chương trình thực thi Linux, không được phép upload';
        }
        // Mach-O / Java class
        if (head.length >= 4) {
            const magic = ((head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
            if (
                magic === 0xfeedface ||
                magic === 0xfeedfacf ||
                magic === 0xcefaedfe ||
                magic === 0xcffaedfe ||
                magic === 0xcafebabe
            ) {
                return 'Nội dung file là chương trình thực thi, không được phép upload';
            }
        }
        // Windows Shortcut (.lnk)
        if (
            head.length >= 8 &&
            head[0] === 0x4c && head[1] === 0x00 && head[2] === 0x00 && head[3] === 0x00 &&
            head[4] === 0x01 && head[5] === 0x14 && head[6] === 0x02 && head[7] === 0x00
        ) {
            return 'Nội dung file là shortcut hệ thống (.lnk), không được phép upload';
        }
        // Shebang #!
        if (head.length >= 2 && head[0] === 0x23 && head[1] === 0x21) {
            return 'Nội dung file là script thực thi, không được phép upload';
        }

        const cleaned = file.name.split(/[/\\]/).pop()?.trim().replace(/[.\s]+$/g, '').toLowerCase() ?? '';
        const dot = cleaned.lastIndexOf('.');
        const ext = dot > 0 ? cleaned.slice(dot) : '';
        const ascii = (start: number, end: number) =>
            String.fromCharCode(...head.slice(start, Math.min(end, head.length)));

        switch (ext) {
            case '.pdf':
                if (!ascii(0, 1024).includes('%PDF-')) return 'Nội dung file không khớp định dạng PDF thực tế';
                break;
            case '.jpg':
            case '.jpeg':
                if (head.length < 3 || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) {
                    return 'Nội dung file không khớp định dạng ảnh JPEG thực tế';
                }
                break;
            case '.png':
                if (
                    head.length < 8 ||
                    head[0] !== 0x89 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47 ||
                    head[4] !== 0x0d || head[5] !== 0x0a || head[6] !== 0x1a || head[7] !== 0x0a
                ) {
                    return 'Nội dung file không khớp định dạng ảnh PNG thực tế';
                }
                break;
            case '.gif': {
                const sig = ascii(0, 6);
                if (sig !== 'GIF87a' && sig !== 'GIF89a') {
                    return 'Nội dung file không khớp định dạng ảnh GIF thực tế';
                }
                break;
            }
            case '.webp':
                if (head.length < 12 || ascii(0, 4) !== 'RIFF' || ascii(8, 12) !== 'WEBP') {
                    return 'Nội dung file không khớp định dạng ảnh WebP thực tế';
                }
                break;
            case '.docx':
            case '.xlsx':
            case '.pptx':
            case '.zip':
                if (head.length < 4 || head[0] !== 0x50 || head[1] !== 0x4b || (head[2] !== 0x03 && head[2] !== 0x05 && head[2] !== 0x07)) {
                    return `Nội dung file không khớp định dạng ${ext} thực tế`;
                }
                break;
            case '.svg': {
                const text = new TextDecoder('utf-8', { fatal: false }).decode(head).toLowerCase();
                if (!text.includes('<svg')) return 'Nội dung file không khớp định dạng ảnh SVG thực tế';
                if (/<script\b/i.test(text) || /javascript:/i.test(text)) {
                    return 'File SVG chứa script không được phép upload';
                }
                break;
            }
        }
    } catch {
        return null;
    }
    return null;
}
