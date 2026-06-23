import type { SignatureZone } from '@/components/pdf-signing/types';
import { parseAttachmentSignatureZones } from '@/utils/signatureZoneRequirements';

/** Chuẩn hóa JSON từ DocAttachment (Prisma Json / API) → mảng vùng ký cho PDFSigningModal. */
export function parseDocAttachmentSignatureZones(
  raw: unknown,
): SignatureZone[] | undefined {
  const zones = parseAttachmentSignatureZones(raw);
  if (!zones.length) return undefined;
  return zones;
}
