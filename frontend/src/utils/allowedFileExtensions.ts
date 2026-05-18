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
