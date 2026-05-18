/** Chuẩn hóa object chứng thư từ API MISA (field names khác nhau theo phiên bản). */
export function normalizeMisaCertificate(raw: any) {
  const certAlias = String(
    raw?.keyAlias ?? raw?.certAlias ?? raw?.certificateId ?? raw?.certKey ?? raw?.id ?? '',
  ).trim();
  const subjectName =
    raw?.subjectName ??
    raw?.ownerName ??
    raw?.certName ??
    raw?.commonName ??
    raw?.name ??
    raw?.KeyOwnerName ??
    raw?.userName ??
    'Chứng thư số';
  const issuerName =
    raw?.issuerName ?? raw?.issuer ?? raw?.organizationName ?? raw?.orgName ?? '';
  const validFrom =
    raw?.validFrom ??
    raw?.effectiveDate ??
    raw?.notBefore ??
    raw?.valid_from ??
    raw?.fromDate;
  const validTo =
    raw?.validTo ??
    raw?.expirationDate ??
    raw?.expiredDate ??
    raw?.notAfter ??
    raw?.valid_to ??
    raw?.expireDate ??
    raw?.toDate;
  return {
    ...raw,
    certificateId: certAlias,
    certAlias,
    subjectName: String(subjectName),
    issuerName: String(issuerName),
    validFrom,
    validTo,
  };
}

function formatCertDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('vi-VN');
}

/** Một dòng hiển thị hạn chứng thư (giống web SignatureDetailPage). */
export function formatMisaCertValidity(cert: {
  validFrom?: unknown;
  validTo?: unknown;
}): string | null {
  const from = formatCertDate(cert.validFrom);
  const to = formatCertDate(cert.validTo);
  if (from && to) return `${from} – ${to}`;
  if (to) return to;
  if (from) return `Từ ${from}`;
  return null;
}

export function formatMisaCertExpiry(validTo: unknown): string | null {
  return formatCertDate(validTo);
}
