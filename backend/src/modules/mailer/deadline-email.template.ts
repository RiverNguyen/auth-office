import { emailLogoUrl, emailPublicBaseUrl } from '../../utils/email-public-url.util';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import { formatDateTimeVi } from '../../utils/datetime-vi.util';

export type DeadlineEmailVariant =
  | 'approaching_approver'
  | 'approaching_creator'
  | 'manual_reminder'
  | 'overdue_approver'
  | 'overdue_creator';

export type DeadlineEmailParams = {
  variant: DeadlineEmailVariant;
  recipientName: string;
  documentId: number;
  documentNumber: string;
  documentTitle: string;
  stepName?: string;
  /** Đã format vi-VN, vd. 29/06/2026, 14:30:00 */
  deadline?: string;
  hoursLeft?: number;
  approverName?: string;
  remindedByName?: string;
};

type EmailTheme = {
  accent: string;
  accentLight: string;
  badge: string;
  badgeColor: string;
  badgeBg: string;
  category: string;
};

type DocContext = {
  theme: EmailTheme;
  recipient: string;
  docNumber: string;
  docTitle: string;
  sentAt: string;
  viewUrl: string;
};

type EmailContent = {
  subject: string;
  headlineHtml: string;
  introHtml: string;
  actionLabel: string;
  infoRows: Array<{ label: string; value: string }>;
};

const THEMES: Record<DeadlineEmailVariant, EmailTheme> = {
  approaching_approver: {
    accent: '#d97706',
    accentLight: '#fffbeb',
    badge: 'Sắp hết hạn',
    badgeColor: '#b45309',
    badgeBg: '#fef3c7',
    category: 'Nhắc hạn xử lý',
  },
  approaching_creator: {
    accent: '#0891b2',
    accentLight: '#ecfeff',
    badge: 'Theo dõi',
    badgeColor: '#0e7490',
    badgeBg: '#cffafe',
    category: 'Thông báo hạn xử lý',
  },
  manual_reminder: {
    accent: '#6366f1',
    accentLight: '#eef2ff',
    badge: 'Nhắc nhở',
    badgeColor: '#4f46e5',
    badgeBg: '#e0e7ff',
    category: 'Nhắc nhở thủ công',
  },
  overdue_approver: {
    accent: '#dc2626',
    accentLight: '#fef2f2',
    badge: 'Quá hạn',
    badgeColor: '#b91c1c',
    badgeBg: '#fee2e2',
    category: 'Cảnh báo quá hạn',
  },
  overdue_creator: {
    accent: '#dc2626',
    accentLight: '#fef2f2',
    badge: 'Quá hạn',
    badgeColor: '#b91c1c',
    badgeBg: '#fee2e2',
    category: 'Thông báo quá hạn',
  },
};

function escapeHtml(value: string | null | undefined) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNowVi() {
  return formatDateTimeVi();
}

function buildDocContext(params: DeadlineEmailParams): DocContext {
  return {
    theme: THEMES[params.variant],
    recipient: escapeHtml(params.recipientName || 'Anh/Chị'),
    docNumber: escapeHtml(params.documentNumber || 'Chưa có số'),
    docTitle: escapeHtml(params.documentTitle),
    sentAt: escapeHtml(formatNowVi()),
    viewUrl: `${emailPublicBaseUrl()}/documents/${params.documentId}`,
  };
}

function greeting(recipient: string) {
  return paragraph(`Kính gửi <strong style="color:#0f172a">${recipient}</strong>,`);
}

function logoBlock() {
  const logoUrl = emailLogoUrl();
  if (!logoUrl) {
    return `<div style="color:#0077ee;font-size:22px;font-weight:800;letter-spacing:-0.03em;line-height:1.2;text-align:center">BATECO GROUP</div>`;
  }
  const safeUrl = escapeHtml(logoUrl);
  return `<img src="${safeUrl}" alt="BATECO GROUP" width="168" style="display:block;margin:0 auto;border:0;outline:none;text-decoration:none;max-width:180px;height:auto" />`;
}

function paragraph(html: string) {
  return `<p style="margin:0 0 14px;color:#475569;font-size:15px;line-height:24px">${html}</p>`;
}

function infoCard(rows: Array<{ label: string; value: string }>) {
  const body = rows
    .map(
      (row, i) => `
      <tr>
        <td style="padding:${i === 0 ? '14px' : '10px'} 16px ${i === rows.length - 1 ? '14px' : '10px'} 16px;border-bottom:${i === rows.length - 1 ? 'none' : '1px solid #e8edf3'};vertical-align:top">
          <div style="color:#94a3b8;font-size:11px;font-weight:700;line-height:16px;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:4px">${escapeHtml(row.label)}</div>
          <div style="color:#1e293b;font-size:14px;line-height:22px;font-weight:${row.label === 'Số/Ký hiệu' ? '700' : '500'}">${row.value}</div>
        </td>
      </tr>`,
    )
    .join('');

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border:1px solid #e8edf3;border-radius:10px;background:#f8fafc;overflow:hidden">
      ${body}
    </table>`;
}

function renderLayout(
  ctx: DocContext,
  content: Omit<EmailContent, 'subject'> & { actionUrl: string },
) {
  const { theme } = ctx;
  const safeUrl = escapeHtml(content.actionUrl);
  const button = content.actionUrl
    ? `
      <a href="${safeUrl}" style="display:inline-block;background:${theme.accent};color:#ffffff;font-size:15px;font-weight:700;line-height:20px;text-align:center;text-decoration:none;padding:14px 32px;border-radius:8px;box-shadow:0 4px 14px ${theme.accent}40">
        ${escapeHtml(content.actionLabel)}
      </a>
      <p style="margin:14px 0 0;font-size:12px;line-height:18px;color:#94a3b8">
        Hoặc mở link: <a href="${safeUrl}" style="color:${theme.accent};text-decoration:none;word-break:break-all">${safeUrl}</a>
      </p>`
    : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#eef2f6">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef2f6;margin:0;padding:0">
    <tr>
      <td align="center" style="padding:24px 16px 40px">
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,0.08)">
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,${theme.accent} 0%,${theme.accent}cc 100%);font-size:0;line-height:0">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 40px 20px;background:${theme.accentLight};text-align:center">
              ${logoBlock()}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px 8px">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="padding-right:8px">
                    <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${theme.badgeBg};color:${theme.badgeColor};font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase">${theme.badge}</span>
                  </td>
                  <td style="color:#94a3b8;font-size:12px;font-weight:600">${theme.category}</td>
                </tr>
              </table>
              <h1 style="margin:14px 0 0;color:#0f172a;font-size:20px;font-weight:700;line-height:30px;letter-spacing:-0.02em">${content.headlineHtml}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 40px 4px">${content.introHtml}</td>
          </tr>
          <tr>
            <td align="center" style="padding:8px 40px 28px">${button}</td>
          </tr>
          <tr>
            <td style="padding:0 40px 28px">
              <p style="margin:0 0 12px;color:#334155;font-size:14px;font-weight:700">Chi tiết văn bản</p>
              ${infoCard(content.infoRows)}
            </td>
          </tr>
          <tr>
            <td style="padding:0 40px 28px">
              <p style="margin:0;color:#64748b;font-size:14px;line-height:22px">
                Trân trọng,<br/>
                <strong style="color:#334155">Bateco E-Office</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 40px 24px;background:#f8fafc;border-top:1px solid #e8edf3;color:#94a3b8;font-size:11px;line-height:18px;text-align:center">
              Email tự động từ hệ thống Bateco E-Office · Vui lòng không trả lời trực tiếp
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildApproachingApproverContent(
  ctx: DocContext,
  params: DeadlineEmailParams,
): EmailContent {
  const stepName = escapeHtml(params.stepName || 'Xử lý văn bản');
  const deadline = escapeHtml(params.deadline || '—');
  const hoursLeft =
    Number.isFinite(params.hoursLeft) && params.hoursLeft! >= 0
      ? `<strong style="color:#b45309">${params.hoursLeft} giờ</strong>`
      : '—';

  return {
    subject: buildDocumentEmailSubject(
      'SẮP HẾT HẠN',
      params.documentNumber,
      `sắp hết hạn tại bước ${params.stepName || 'xử lý'}`,
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> sắp hết hạn`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `Văn bản đang chờ anh/chị thực hiện bước <strong style="color:#0f172a">${stepName}</strong>. Thời gian còn lại không nhiều — vui lòng xử lý kịp thời để tránh quá hạn.`,
      ),
    ].join(''),
    actionLabel: 'Xử lý ngay',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Bước xử lý', value: stepName },
      { label: 'Hạn chót', value: deadline },
      { label: 'Thời gian còn lại', value: hoursLeft },
      { label: 'Thời gian gửi', value: ctx.sentAt },
    ],
  };
}

function buildApproachingCreatorContent(
  ctx: DocContext,
  params: DeadlineEmailParams,
): EmailContent {
  const stepName = escapeHtml(params.stepName || 'Xử lý văn bản');
  const approver = escapeHtml(params.approverName || 'Người phụ trách');
  const deadline = escapeHtml(params.deadline || '—');

  return {
    subject: buildDocumentEmailSubject(
      'THÔNG BÁO',
      params.documentNumber,
      'sắp hết hạn xử lý',
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> sắp đến hạn`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `Văn bản anh/chị trình đang chờ <strong style="color:#0f172a">${approver}</strong> thực hiện bước <strong style="color:#0f172a">${stepName}</strong> và sắp đến hạn xử lý.`,
      ),
      paragraph(`Anh/chị có thể theo dõi tiến độ trên hệ thống E-Office.`),
    ].join(''),
    actionLabel: 'Xem văn bản',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Người phụ trách', value: approver },
      { label: 'Bước xử lý', value: stepName },
      { label: 'Hạn chót', value: deadline },
      { label: 'Thời gian gửi', value: ctx.sentAt },
    ],
  };
}

function buildManualReminderContent(
  ctx: DocContext,
  params: DeadlineEmailParams,
): EmailContent {
  const stepName = escapeHtml(params.stepName || 'Xử lý văn bản');
  const remindedBy = escapeHtml(params.remindedByName || 'Cấp trên');

  return {
    subject: buildDocumentEmailSubject(
      'NHẮC NHỞ',
      params.documentNumber,
      'cần xử lý',
    ),
    headlineHtml: `<span style="color:${ctx.theme.accent}">${remindedBy}</span> nhắc anh/chị xử lý văn bản`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `<strong style="color:#0f172a">${remindedBy}</strong> đã gửi nhắc nhở xử lý văn bản <strong style="color:#0f172a">${ctx.docTitle}</strong> tại bước <strong style="color:#0f172a">${stepName}</strong>.`,
      ),
      paragraph(`Vui lòng truy cập hệ thống và hoàn tất thao tác sớm nhất có thể.`),
    ].join(''),
    actionLabel: 'Xử lý ngay',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Bước xử lý', value: stepName },
      { label: 'Người nhắc', value: remindedBy },
      { label: 'Thời gian gửi', value: ctx.sentAt },
    ],
  };
}

function buildOverdueApproverContent(
  ctx: DocContext,
  params: DeadlineEmailParams,
): EmailContent {
  const stepName = escapeHtml(params.stepName || 'Xử lý văn bản');
  const deadline = escapeHtml(params.deadline || '—');

  return {
    subject: buildDocumentEmailSubject(
      'QUÁ HẠN',
      params.documentNumber,
      'cần xử lý ngay',
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> đã quá hạn`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `Văn bản đã <strong style="color:#b91c1c">quá hạn</strong> tại bước <strong style="color:#0f172a">${stepName}</strong>. Vui lòng xử lý ngay để tránh ảnh hưởng tiến độ luồng trình ký.`,
      ),
    ].join(''),
    actionLabel: 'Xử lý ngay',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Bước quá hạn', value: stepName },
      { label: 'Hạn chót', value: deadline },
      { label: 'Trạng thái', value: '<span style="color:#b91c1c;font-weight:700">Quá hạn</span>' },
      { label: 'Thời gian gửi', value: ctx.sentAt },
    ],
  };
}

function buildOverdueCreatorContent(
  ctx: DocContext,
  params: DeadlineEmailParams,
): EmailContent {
  const stepName = escapeHtml(params.stepName || 'Xử lý văn bản');
  const approver = escapeHtml(params.approverName || 'Người phụ trách');
  const deadline = escapeHtml(params.deadline || '—');

  return {
    subject: buildDocumentEmailSubject(
      'QUÁ HẠN',
      params.documentNumber,
      'đã quá hạn xử lý',
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> đã quá hạn xử lý`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `Văn bản anh/chị trình đã <strong style="color:#b91c1c">quá hạn</strong> tại bước <strong style="color:#0f172a">${stepName}</strong>, do <strong style="color:#0f172a">${approver}</strong> phụ trách.`,
      ),
      paragraph(`Anh/chị có thể theo dõi hoặc liên hệ người phụ trách để đôn đốc xử lý.`),
    ].join(''),
    actionLabel: 'Xem văn bản',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Người phụ trách', value: approver },
      { label: 'Bước quá hạn', value: stepName },
      { label: 'Hạn chót', value: deadline },
      { label: 'Trạng thái', value: '<span style="color:#b91c1c;font-weight:700">Quá hạn</span>' },
    ],
  };
}

const CONTENT_BUILDERS: Record<
  DeadlineEmailVariant,
  (ctx: DocContext, params: DeadlineEmailParams) => EmailContent
> = {
  approaching_approver: buildApproachingApproverContent,
  approaching_creator: buildApproachingCreatorContent,
  manual_reminder: buildManualReminderContent,
  overdue_approver: buildOverdueApproverContent,
  overdue_creator: buildOverdueCreatorContent,
};

export function buildDeadlineEmail(params: DeadlineEmailParams): {
  subject: string;
  html: string;
} {
  const ctx = buildDocContext(params);
  const content = CONTENT_BUILDERS[params.variant](ctx, params);

  return {
    subject: content.subject,
    html: renderLayout(ctx, {
      headlineHtml: content.headlineHtml,
      introHtml: content.introHtml,
      actionLabel: content.actionLabel,
      actionUrl: ctx.viewUrl,
      infoRows: content.infoRows,
    }),
  };
}
