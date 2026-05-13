import type { SignatureZone } from '@/components/pdf-signing/types';

/** Chuẩn hóa JSON từ DocAttachment (Prisma Json / API) → mảng vùng ký cho PDFSigningModal. */
export function parseDocAttachmentSignatureZones(raw: unknown): SignatureZone[] | undefined {
    if (raw == null || raw === '') return undefined;
    let arr: unknown[] = [];
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw) as unknown;
            arr = Array.isArray(parsed) ? parsed : [];
        } catch {
            return undefined;
        }
    } else if (Array.isArray(raw)) {
        arr = raw;
    } else {
        return undefined;
    }
    if (arr.length === 0) return undefined;
    return arr.map((zone: any, idx: number) => ({
        id: String(zone?.id ?? `zone-${idx}`),
        page: Number(zone?.page) > 0 ? Number(zone.page) : 1,
        xPercent: Number(zone?.xPercent ?? 0),
        yPercent: Number(zone?.yPercent ?? 0),
        wPercent: Number(zone?.wPercent ?? 0.2),
        hPercent: Number(zone?.hPercent ?? 0.1),
        assigneeName: typeof zone?.assigneeName === 'string' ? zone.assigneeName : undefined,
    }));
}
