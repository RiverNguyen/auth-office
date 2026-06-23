export type ParsedSignatureZone = {
  id: string;
  page: number;
  xPercent: number;
  yPercent: number;
  wPercent: number;
  hPercent: number;
  signatureType: 'INTERNAL' | 'INITIAL';
  assigneeName?: string;
};

function normPercent(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n > 1 && n <= 100) return n / 100;
  return Math.max(0, Math.min(1, n));
}

function extractZonesArray(raw: unknown): unknown[] {
  if (raw == null || raw === '') return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return extractZonesArray(parsed);
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'object' && raw !== null) {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.zones)) return o.zones;
    if (Array.isArray(o.signatureZones)) return o.signatureZones;
  }
  return [];
}

export function parseAttachmentSignatureZones(raw: unknown): ParsedSignatureZone[] {
  const arr = extractZonesArray(raw);
  if (!arr.length) return [];
  return arr.map((zone: any, idx: number) => ({
    id: String(zone?.id ?? `zone-${idx}`),
    page: Number(zone?.page) > 0 ? Number(zone.page) : 1,
    xPercent: normPercent(zone?.xPercent ?? zone?.x, 0),
    yPercent: normPercent(zone?.yPercent ?? zone?.y, 0),
    wPercent: normPercent(zone?.wPercent ?? zone?.w, 0.2),
    hPercent: normPercent(zone?.hPercent ?? zone?.h, 0.1),
    signatureType: zone?.signatureType === 'INITIAL' || String(zone?.assigneeName ?? '').includes('Ký nháy') ? 'INITIAL' : 'INTERNAL',
    assigneeName: typeof zone?.assigneeName === 'string' ? zone.assigneeName : undefined,
  }));
}

/** Lọc vùng ký theo thứ tự người ký (giống web PDFSigningModal). */
export function filterZonesForSignerSequence(
  zones: ParsedSignatureZone[],
  signerSequence?: number | null,
): ParsedSignatureZone[] {
  if (signerSequence === undefined || signerSequence === null || zones.length === 0) return zones;
  const seqStr = String(signerSequence);
  const filtered = zones.filter((z) => {
    const name = z.assigneeName || '';
    const match = name.match(/\d+/);
    if (name.includes('Ký nháy')) {
      if (match) return match[0] === seqStr;
      return seqStr === '1';
    }
    if (!match) return true;
    return match[0] === seqStr;
  });
  // Nếu lọc hết vùng nhưng file vẫn có vùng → hiển thị tất cả (tránh mất vùng ký trên mobile).
  return filtered.length > 0 ? filtered : zones;
}
