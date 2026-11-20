/** Map bản ghi notifications của B-Office sang format chuẩn A7 (Push Notification BE Guide v5). */

export type MobileNotificationType =
  | 'document.pending_sign'
  | 'document.pending_review'
  | 'document.sent_back'
  | 'document.status_changed'
  | 'system.announcement';

export type MobileAction = {
  key: 'approve' | 'reject' | 'sign' | 'view';
  ref: { kind: 'document'; id: string };
};

type NotificationRow = {
  id: number;
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: number | null;
  mobileType: string | null;
  isRead: boolean;
  createdAt: Date;
};

/** referenceType mà referenceId là id văn bản. deadline_reminder* trỏ id khác (approval) nên không mở văn bản. */
export const DOCUMENT_REF_TYPES = new Set([
  'document',
  'document_expiry_reminder',
]);
const SIGN_STEP_ACTIONS = new Set(['sign', 'approve', 'initial_sign']);
const STORED_TYPES = new Set<string>([
  'document.pending_sign',
  'document.pending_review',
  'document.sent_back',
]);

/** Giá trị cột mobile_type khi giao một bước cho người xử lý (actionType của WorkflowStep). */
export function mobileTypeForStep(
  actionType: string | null | undefined,
): MobileNotificationType {
  return SIGN_STEP_ACTIONS.has(String(actionType))
    ? 'document.pending_sign'
    : 'document.pending_review';
}

export function toMobileType(
  n: Pick<NotificationRow, 'referenceType' | 'referenceId' | 'mobileType'>,
): MobileNotificationType {
  if (
    !n.referenceType ||
    !DOCUMENT_REF_TYPES.has(n.referenceType) ||
    n.referenceId == null
  ) {
    return 'system.announcement';
  }
  if (n.mobileType && STORED_TYPES.has(n.mobileType)) {
    return n.mobileType as MobileNotificationType;
  }
  return 'document.status_changed';
}

export function toMobileChannel(type: MobileNotificationType) {
  if (type === 'document.pending_sign' || type === 'document.pending_review')
    return 'approvals';
  if (type === 'system.announcement') return 'default';
  return 'requests';
}

/** Văn bản không công khai: không đưa tiêu đề văn bản vào nội dung (A9). Message gốc có "${doc.title}". */
const SAFE_BODY: Record<MobileNotificationType, string> = {
  'document.pending_sign': 'Bạn có văn bản mới cần xử lý.',
  'document.pending_review': 'Bạn có văn bản mới cần xử lý.',
  'document.sent_back': 'Văn bản bị trả lại, cần bạn xử lý lại.',
  'document.status_changed': 'Văn bản của bạn có cập nhật trạng thái.',
  'system.announcement': 'Bạn có thông báo mới.',
};

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export function toMobileUrl(
  type: MobileNotificationType,
  referenceId: number | null,
): string | null {
  if (referenceId == null) return null;
  switch (type) {
    case 'document.pending_sign':
      return `/system/signing/${referenceId}`;
    case 'document.pending_review':
      return `/system/signing/${referenceId}?from=review`;
    case 'document.sent_back':
    case 'document.status_changed':
      return `/system/documents/${referenceId}`;
    default:
      return null;
  }
}

/** Action nhanh chỉ khi người gọi đang có bước chờ khớp loại thông báo (A7: quyền tại thời điểm trả). */
export function toMobileActions(
  type: MobileNotificationType,
  referenceId: number | null,
  pendingStepAction: string | undefined,
): MobileAction[] {
  if (referenceId == null || !pendingStepAction) return [];
  const ref = { kind: 'document' as const, id: String(referenceId) };
  const isSignStep = SIGN_STEP_ACTIONS.has(pendingStepAction);
  if (type === 'document.pending_sign' && isSignStep) {
    return [
      { key: 'sign', ref },
      { key: 'reject', ref },
    ];
  }
  if (type === 'document.pending_review' && !isSignStep) {
    return [
      { key: 'approve', ref },
      { key: 'reject', ref },
    ];
  }
  return [];
}

/** ISO 8601 theo giờ Việt Nam, ví dụ 2026-11-12T09:30:00+07:00. */
export function toVnIso(date: Date): string {
  return new Date(date.getTime() + 7 * 3600_000)
    .toISOString()
    .replace(/\.\d{3}Z$/, '+07:00');
}

export function encodeCursor(row: { id: number; createdAt: Date }): string {
  return Buffer.from(
    JSON.stringify({ t: row.createdAt.getTime(), i: row.id }),
  ).toString('base64url');
}

export function decodeCursor(
  cursor: string | undefined,
): { t: Date; i: number } | null {
  if (!cursor) return null;
  try {
    const raw = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as { t?: unknown; i?: unknown } | null;
    const { t, i } = raw ?? {};
    if (typeof t === 'number' && Number.isFinite(t) && Number.isInteger(i))
      return { t: new Date(t), i: i as number };
  } catch {
    // cursor hỏng: coi như không hợp lệ
  }
  return null;
}

/** `confidentiality` của văn bản liên quan; khác 'cong_khai' (hoặc không rõ) thì dùng nội dung chung. */
export function toMobileItem(
  n: NotificationRow,
  pendingStepAction: string | undefined,
  confidentiality: string | undefined,
) {
  const type = toMobileType(n);
  const isPublic =
    type === 'system.announcement' || confidentiality === 'cong_khai';
  return {
    id: String(n.id),
    source: 'boffice' as const,
    type,
    title: clip(n.title || 'B-Office', 100),
    body: clip(isPublic ? n.message || SAFE_BODY[type] : SAFE_BODY[type], 240),
    url: toMobileUrl(type, n.referenceId),
    read: n.isRead,
    created_at: toVnIso(n.createdAt),
    actions: toMobileActions(type, n.referenceId, pendingStepAction),
  };
}
