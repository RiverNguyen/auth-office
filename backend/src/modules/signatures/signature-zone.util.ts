export type SignatureZoneType = 'INTERNAL' | 'INITIAL' | 'APPROVAL';

export type SignatureZoneLite = {
  assigneeName?: string;
  signatureType?: SignatureZoneType;
  signerSequence?: number;
  page?: number;
  xPercent?: number;
  yPercent?: number;
};

function sortZonesByVisualOrder<T extends SignatureZoneLite>(zones: T[]) {
  return [...zones].sort(
    (a, b) =>
      (a.page ?? 1) - (b.page ?? 1) ||
      (a.yPercent ?? 0) - (b.yPercent ?? 0) ||
      (a.xPercent ?? 0) - (b.xPercent ?? 0),
  );
}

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

function resolveZoneSignatureType(zone: {
  signatureType?: string;
  assigneeName?: string;
}): SignatureZoneType {
  const assigneeName =
    typeof zone?.assigneeName === 'string' ? zone.assigneeName : '';
  if (
    zone?.signatureType === 'INITIAL' ||
    assigneeName.includes('Ký nháy')
  ) {
    return 'INITIAL';
  }
  if (
    zone?.signatureType === 'APPROVAL' ||
    assigneeName.includes('Ký duyệt')
  ) {
    return 'APPROVAL';
  }
  return 'INTERNAL';
}

export function parseAttachmentSignatureZones(raw: unknown): SignatureZoneLite[] {
  const zones = extractZonesArray(raw).map((zone: any) => {
    const assigneeName =
      typeof zone?.assigneeName === 'string' ? zone.assigneeName : undefined;
    const signatureType = resolveZoneSignatureType({
      signatureType: zone?.signatureType,
      assigneeName,
    });
    const nameSequence = assigneeName?.match(/\d+/)?.[0];
    const explicitSequence = Number(zone?.signerSequence);
    const signerSequence =
      Number.isFinite(explicitSequence) && explicitSequence > 0
        ? explicitSequence
        : nameSequence
          ? Number(nameSequence)
          : undefined;
    return {
      assigneeName,
      signatureType,
      signerSequence,
      page: Number(zone?.page) > 0 ? Number(zone.page) : 1,
      xPercent: Number(zone?.xPercent ?? 0),
      yPercent: Number(zone?.yPercent ?? 0),
    };
  });

  (['INITIAL', 'APPROVAL'] as SignatureZoneType[]).forEach((type) => {
    sortZonesByVisualOrder(zones.filter((zone) => zone.signatureType === type)).forEach(
      (zone, index) => {
        if (zone.signerSequence == null) zone.signerSequence = index + 1;
      },
    );
  });

  return zones;
}

export function isInitialSignatureZone(zone: SignatureZoneLite): boolean {
  if (zone.signatureType === 'INITIAL') return true;
  return String(zone.assigneeName ?? '').includes('Ký nháy');
}

export function isApprovalSignatureZone(zone: SignatureZoneLite): boolean {
  if (zone.signatureType === 'APPROVAL') return true;
  return String(zone.assigneeName ?? '').includes('Ký duyệt');
}

export function isInternalSignatureZone(zone: SignatureZoneLite): boolean {
  if (isInitialSignatureZone(zone) || isApprovalSignatureZone(zone)) {
    return false;
  }
  if (zone.signatureType === 'INTERNAL') return true;
  return true;
}

export function zoneMatchesSignerSequence(
  zone: SignatureZoneLite,
  signerSequence?: number | null,
): boolean {
  if (signerSequence === undefined || signerSequence === null) return true;
  if (zone.signerSequence != null) {
    return Number(zone.signerSequence) === Number(signerSequence);
  }
  const name = zone.assigneeName || '';
  const match = name.match(/\d+/);
  if (name.includes('Ký nháy') || name.includes('Ký duyệt')) {
    if (match) return match[0] === String(signerSequence);
    return signerSequence === 1;
  }
  if (!match) return true;
  return match[0] === String(signerSequence);
}

/** Lọc theo thứ tự người ký. Ký nháy/ký duyệt phải khớp đúng sequence. */
export function filterZonesForSignerSequence(
  zones: SignatureZoneLite[],
  signerSequence?: number | null,
  kind?: 'initial' | 'internal' | 'approval',
): SignatureZoneLite[] {
  let pool = zones;
  if (kind === 'initial') pool = zones.filter(isInitialSignatureZone);
  else if (kind === 'approval') pool = zones.filter(isApprovalSignatureZone);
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
  if (kind === 'initial' || kind === 'approval') return filtered;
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

export function attachmentRequiresApprovalSign(
  attachment: { signatureZones?: unknown },
  signerSequence?: number | null,
): boolean {
  const zones = parseAttachmentSignatureZones(attachment.signatureZones);
  return (
    filterZonesForSignerSequence(zones, signerSequence, 'approval').length > 0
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

export function getApprovalSignRequiredAttachmentIds(
  attachments: Array<{ id: number; signatureZones?: unknown }>,
  signerSequence?: number | null,
): number[] {
  return attachments
    .filter((a) => attachmentRequiresApprovalSign(a, signerSequence))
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
  signKind: 'initial' | 'internal' | 'approval';
  signerSequence?: number | null;
}): number[] {
  const { attachments, signKind, signerSequence } = params;
  if (signKind === 'initial') {
    return getInitialSignRequiredAttachmentIds(attachments, signerSequence);
  }
  if (signKind === 'approval') {
    return getApprovalSignRequiredAttachmentIds(attachments, signerSequence);
  }
  return getInternalSignRequiredAttachmentIds(attachments, signerSequence);
}

/** Tệp bổ sung khi ký (không thuộc tệp trình ký). */
export function isSupportingAttachment(att: {
  isSupporting?: boolean | null;
  signatureZones?: unknown;
}): boolean {
  if (att.isSupporting !== true) return false;
  // Backfill từng gắn nhầm theo tên file trùng — file đã có vùng ký = tệp trình ký.
  const zones = parseAttachmentSignatureZones(att.signatureZones);
  if (zones.length > 0) return false;
  return true;
}

/**
 * Nếu không có vùng ký khớp bước hiện tại → fallback mọi PDF trình ký
 * (loại trừ tệp bổ sung isSupporting).
 */
export function resolveRequiredAttachmentIdsWithFallback(params: {
  attachments: Array<{
    id: number;
    signatureZones?: unknown;
    isSupporting?: boolean | null;
    fileType?: string | null;
  }>;
  signKind: 'initial' | 'internal' | 'approval';
  signerSequence?: number | null;
}): number[] {
  const fromZones = resolveRequiredAttachmentIds(params);
  if (fromZones.length > 0) return fromZones;

  return params.attachments
    .filter((a) => {
      if (isSupportingAttachment(a)) return false;
      const ft = String(a.fileType ?? 'pdf').toLowerCase();
      return !ft || ft === 'pdf';
    })
    .map((a) => a.id)
    .filter((id) => typeof id === 'number');
}
