import type { SignatureZone } from '@/components/pdf-signing/types';

export type ParsedSignatureZone = SignatureZone & {
  signatureType?: 'INTERNAL' | 'INITIAL';
};

function extractZonesArray(raw: unknown): unknown[] {
  if (raw == null || raw === '') return [];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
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
  return extractZonesArray(raw).map((zone: any, idx: number) => {
    const assigneeName =
      typeof zone?.assigneeName === 'string' ? zone.assigneeName : undefined;
    const signatureType =
      zone?.signatureType === 'INITIAL' ||
      String(assigneeName ?? '').includes('Ký nháy')
        ? 'INITIAL'
        : 'INTERNAL';
    return {
      id: String(zone?.id ?? `zone-${idx}`),
      page: Number(zone?.page) > 0 ? Number(zone.page) : 1,
      xPercent: Number(zone?.xPercent ?? 0),
      yPercent: Number(zone?.yPercent ?? 0),
      wPercent: Number(zone?.wPercent ?? 0.2),
      hPercent: Number(zone?.hPercent ?? 0.1),
      assigneeName,
      signatureType,
    };
  });
}

export function isInitialSignatureZone(
  zone: Pick<ParsedSignatureZone, 'assigneeName' | 'signatureType'>,
): boolean {
  if (zone.signatureType === 'INITIAL') return true;
  return String(zone.assigneeName ?? '').includes('Ký nháy');
}

export function isInternalSignatureZone(
  zone: Pick<ParsedSignatureZone, 'assigneeName' | 'signatureType'>,
): boolean {
  if (zone.signatureType === 'INTERNAL') return true;
  if (isInitialSignatureZone(zone)) return false;
  return !String(zone.assigneeName ?? '').includes('Ký nháy');
}

export function zoneMatchesSignerSequence(
  zone: Pick<ParsedSignatureZone, 'assigneeName'>,
  signerSequence?: number | null,
): boolean {
  if (signerSequence === undefined || signerSequence === null) return true;
  const name = zone.assigneeName || '';
  const match = name.match(/\d+/);
  if (name.includes('Ký nháy')) {
    if (match) return match[0] === String(signerSequence);
    return signerSequence === 1;
  }
  if (!match) return true;
  return match[0] === String(signerSequence);
}

export function filterZonesForSignerSequence(
  zones: ParsedSignatureZone[],
  signerSequence?: number | null,
  kind?: 'initial' | 'internal',
): ParsedSignatureZone[] {
  let pool = zones;
  if (kind === 'initial') pool = zones.filter(isInitialSignatureZone);
  else if (kind === 'internal') pool = zones.filter(isInternalSignatureZone);

  if (
    signerSequence === undefined ||
    signerSequence === null ||
    pool.length === 0
  ) {
    return pool;
  }

  const filtered = pool.filter((z) =>
    zoneMatchesSignerSequence(z, signerSequence),
  );
  return filtered.length > 0 ? filtered : pool;
}

export function attachmentRequiresInternalSign(
  zones: ParsedSignatureZone[] | undefined,
  signerSequence?: number | null,
): boolean {
  if (!zones?.length) return false;
  return (
    filterZonesForSignerSequence(zones, signerSequence, 'internal').length > 0
  );
}

export function attachmentRequiresInitialSign(
  zones: ParsedSignatureZone[] | undefined,
  signerSequence?: number | null,
): boolean {
  if (!zones?.length) return false;
  return (
    filterZonesForSignerSequence(zones, signerSequence, 'initial').length > 0
  );
}

export function resolveSignerSequence(
  workflowSteps: Array<{ id: number; actionType?: string }> | undefined | null,
  currentStepId?: number | null,
): number | undefined {
  if (!workflowSteps?.length || currentStepId == null) return undefined;
  const activeSteps = workflowSteps.filter((s) =>
    ['sign', 'review', 'initial_sign', 'approve'].includes(s.actionType ?? ''),
  );
  const idx = activeSteps.findIndex((s) => s.id === currentStepId);
  return idx >= 0 ? idx + 1 : undefined;
}
