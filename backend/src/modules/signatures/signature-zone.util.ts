export type SignatureZoneLite = {
  assigneeName?: string;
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

export function parseAttachmentSignatureZones(raw: unknown): SignatureZoneLite[] {
  return extractZonesArray(raw).map((zone: any) => {
    const assigneeName =
      typeof zone?.assigneeName === 'string' ? zone.assigneeName : undefined;
    const signatureType =
      zone?.signatureType === 'INITIAL' ||
      String(assigneeName ?? '').includes('Ký nháy')
        ? 'INITIAL'
        : 'INTERNAL';
    return { assigneeName, signatureType };
  });
}

export function isInitialSignatureZone(zone: SignatureZoneLite): boolean {
  if (zone.signatureType === 'INITIAL') return true;
  return String(zone.assigneeName ?? '').includes('Ký nháy');
}

export function isInternalSignatureZone(zone: SignatureZoneLite): boolean {
  if (zone.signatureType === 'INTERNAL') return true;
  if (isInitialSignatureZone(zone)) return false;
  const name = String(zone.assigneeName ?? '');
  if (name.includes('Ký nháy')) return false;
  return true;
}

export function zoneMatchesSignerSequence(
  zone: SignatureZoneLite,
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

/** Giống mobile/web: lọc theo thứ tự người ký, fallback về toàn bộ vùng nếu lọc hết. */
export function filterZonesForSignerSequence(
  zones: SignatureZoneLite[],
  signerSequence?: number | null,
  kind?: 'initial' | 'internal',
): SignatureZoneLite[] {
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

export function attachmentRequiresInitialSign(
  attachment: { signatureZones?: unknown },
  signerSequence?: number | null,
): boolean {
  const zones = parseAttachmentSignatureZones(attachment.signatureZones);
  return (
    filterZonesForSignerSequence(zones, signerSequence, 'initial').length > 0
  );
}

export function attachmentRequiresInternalSign(
  attachment: { signatureZones?: unknown },
  signerSequence?: number | null,
): boolean {
  const zones = parseAttachmentSignatureZones(attachment.signatureZones);
  return (
    filterZonesForSignerSequence(zones, signerSequence, 'internal').length > 0
  );
}

export function getInitialSignRequiredAttachmentIds(
  attachments: Array<{ id: number; signatureZones?: unknown }>,
  signerSequence?: number | null,
): number[] {
  return attachments
    .filter((a) => attachmentRequiresInitialSign(a, signerSequence))
    .map((a) => a.id)
    .filter((id) => typeof id === 'number');
}

export function getInternalSignRequiredAttachmentIds(
  attachments: Array<{ id: number; signatureZones?: unknown }>,
  signerSequence?: number | null,
): number[] {
  return attachments
    .filter((a) => attachmentRequiresInternalSign(a, signerSequence))
    .map((a) => a.id)
    .filter((id) => typeof id === 'number');
}

const SIGN_ACTION_TYPES = ['sign', 'review', 'initial_sign', 'approve'];

export function resolveSignerSequence(
  workflowSteps: Array<{ id: number; actionType: string }> | undefined | null,
  currentStepId?: number | null,
): number | undefined {
  if (!workflowSteps?.length || currentStepId == null) return undefined;
  const activeSteps = workflowSteps.filter((s) =>
    SIGN_ACTION_TYPES.includes(s.actionType),
  );
  const idx = activeSteps.findIndex((s) => s.id === currentStepId);
  return idx >= 0 ? idx + 1 : undefined;
}

export function resolveRequiredAttachmentIds(params: {
  attachments: Array<{ id: number; signatureZones?: unknown }>;
  isInitialSignStep: boolean;
  signerSequence?: number | null;
}): number[] {
  const { attachments, isInitialSignStep, signerSequence } = params;
  return isInitialSignStep
    ? getInitialSignRequiredAttachmentIds(attachments, signerSequence)
    : getInternalSignRequiredAttachmentIds(attachments, signerSequence);
}
