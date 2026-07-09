/**
 * Chuẩn subject email văn bản:
 * [PHVB] - Văn bản [QD/2026/LD/002] đã được phát hành.
 */
export function buildDocumentEmailSubject(
  prefix: string,
  documentNumber: string | null | undefined,
  message: string,
): string {
  const code = String(prefix ?? '').trim() || 'THÔNG BÁO';
  const number = String(documentNumber ?? '').trim() || 'Chưa có số';
  const text = String(message ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '');
  return `[${code}] - Văn bản [${number}] ${text}.`;
}

export function buildSystemEmailSubject(prefix: string, message: string): string {
  const code = String(prefix ?? '').trim() || 'E-OFFICE';
  const text = String(message ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '');
  return `[${code}] - ${text}.`;
}
