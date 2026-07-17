import {
  emailLogoUrl,
  emailPublicBaseUrl,
} from '../../utils/email-public-url.util';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import { formatDateTimeVi } from '../../utils/datetime-vi.util';

export type SigningEmailVariant =
  | 'action_required'
  | 'submitted_in_flow'
  | 'custom';

export type SigningEmailParams = {
  variant: SigningEmailVariant;
  recipientName: string;
  documentId: number;
  documentNumber: string;
  documentTitle: string;
  stepName?: string;
  actionLabel?: string;
  politeTone?: boolean;
  submitterName?: string;
  headline?: string;
  subject?: string;
  introParagraphs?: string[];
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

const THEMES: Record<SigningEmailVariant, EmailTheme> = {
  action_required: {
    accent: '#0077ee',
    accentLight: '#eff6ff',
    badge: 'Cần xử lý',
    badgeColor: '#1d4ed8',
    badgeBg: '#dbeafe',
    category: 'Yêu cầu ký / duyệt',
  },
  submitted_in_flow: {
    accent: '#0891b2',
    accentLight: '#ecfeff',
    badge: 'Trình ký',
    badgeColor: '#0e7490',
    badgeBg: '#cffafe',
    category: 'Luồng trình ký',
  },
  custom: {
    accent: '#6366f1',
    accentLight: '#eef2ff',
    badge: 'Thông báo',
    badgeColor: '#4f46e5',
    badgeBg: '#e0e7ff',
    category: 'E-Office',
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

function frontendBaseUrl() {
  return emailPublicBaseUrl();
}

function formatNowVi() {
  return formatDateTimeVi();
}

function buildDocContext(params: SigningEmailParams): DocContext {
  const theme = THEMES[params.variant];
  return {
    theme,
    recipient: escapeHtml(params.recipientName || 'Anh/Chị'),
    docNumber: escapeHtml(params.documentNumber || 'Chưa có số'),
    docTitle: escapeHtml(params.documentTitle),
    sentAt: escapeHtml(formatNowVi()),
    viewUrl: `${frontendBaseUrl()}/documents/${params.documentId}`,
  };
}

function greeting(recipient: string) {
  return paragraph(
    `Kính gửi <strong style="color:#0f172a">${recipient}</strong>,`,
  );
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

function resolveActionEmailMeta(actionLabel: string) {
  const normalized = actionLabel.trim().toLowerCase();
  if (normalized.includes('ký duyệt')) {
    return {
      prefix: 'KÝ DUYỆT',
      subjectMessage: 'cần ký duyệt',
      actionLabel: 'Xem và ký duyệt',
      actionPhrase: 'xem và ký duyệt',
    };
  }
  if (normalized.includes('ký nháy')) {
    return {
      prefix: 'KÝ NHÁY',
      subjectMessage: 'cần ký nháy',
      actionLabel: 'Xem và ký nháy',
      actionPhrase: 'xem và ký nháy',
    };
  }
  if (normalized.includes('ký số')) {
    return {
      prefix: 'KÝ SỐ',
      subjectMessage: 'cần ký số',
      actionLabel: 'Xem và ký số',
      actionPhrase: 'xem và ký số',
    };
  }
  if (normalized.includes('xét duyệt')) {
    return {
      prefix: 'XÉT DUYỆT',
      subjectMessage: 'cần xét duyệt',
      actionLabel: 'Xem và xét duyệt',
      actionPhrase: 'xem và xét duyệt',
    };
  }
  return {
    prefix: 'XỬ LÝ',
    subjectMessage: 'cần xử lý',
    actionLabel: 'Xem và xử lý',
    actionPhrase: 'xem và xử lý',
  };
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

function buildActionRequiredContent(
  ctx: DocContext,
  params: SigningEmailParams,
): EmailContent {
  const stepName = params.stepName || 'Xử lý văn bản';
  const actionLabel = params.actionLabel || 'xử lý';
  const polite = params.politeTone !== false;
  const pronoun = polite ? 'anh/chị' : 'bạn';
  const safeStep = escapeHtml(stepName);
  const safeAction = escapeHtml(actionLabel);
  const submitter = escapeHtml(params.submitterName || 'Người trình ký');
  const meta = resolveActionEmailMeta(actionLabel);

  return {
    subject: buildDocumentEmailSubject(
      meta.prefix,
      params.documentNumber,
      meta.subjectMessage,
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> đang chờ ${escapeHtml(pronoun)} ${safeAction}`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `Có văn bản do <strong style="color:#0f172a">${submitter}</strong> trình ký gửi đến cần <strong style="color:#0f172a">${safeAction}</strong>. Bấm vào đường dẫn để ${meta.actionPhrase}.`,
      ),
    ].join(''),
    actionLabel: meta.actionLabel,
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Người trình ký', value: submitter },
      { label: 'Bước xử lý', value: safeStep },
      { label: 'Yêu cầu', value: safeAction },
      { label: 'Thời gian', value: ctx.sentAt },
    ],
  };
}

function buildSubmittedInFlowContent(
  ctx: DocContext,
  params: SigningEmailParams,
): EmailContent {
  const submitter = escapeHtml(params.submitterName || 'Người trình ký');

  return {
    subject: buildDocumentEmailSubject(
      'TRÌNH KÝ',
      params.documentNumber,
      'vừa được trình ký',
    ),
    headlineHtml: `Văn bản <span style="color:${ctx.theme.accent}">${ctx.docNumber}</span> vừa được trình ký`,
    introHtml: [
      greeting(ctx.recipient),
      paragraph(
        `<strong style="color:#0f172a">${submitter}</strong> đã trình ký văn bản <strong style="color:#0f172a">${ctx.docTitle}</strong> và đưa vào luồng xử lý.`,
      ),
      paragraph(
        `Anh/chị nằm trong danh sách người xử lý. Hệ thống sẽ gửi email riêng khi đến lượt thực hiện.`,
      ),
    ].join(''),
    actionLabel: 'Xem văn bản',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      { label: 'Người trình ký', value: submitter },
      { label: 'Thời gian trình', value: ctx.sentAt },
      { label: 'Trạng thái', value: 'Đang trong luồng xử lý' },
    ],
  };
}

function buildCustomContent(
  ctx: DocContext,
  params: SigningEmailParams,
): EmailContent {
  const headline = escapeHtml(params.headline || 'Thông báo văn bản');
  const intro = (params.introParagraphs ?? []).map((p) =>
    paragraph(escapeHtml(p)),
  );
  const submitter = params.submitterName?.trim()
    ? escapeHtml(params.submitterName.trim())
    : null;

  return {
    subject:
      params.subject ??
      buildDocumentEmailSubject(
        'THÔNG BÁO',
        params.documentNumber,
        params.headline || 'có thông báo mới',
      ),
    headlineHtml: headline,
    introHtml: [greeting(ctx.recipient), ...intro].join(''),
    actionLabel: 'Xem văn bản',
    infoRows: [
      { label: 'Số/Ký hiệu', value: ctx.docNumber },
      { label: 'Tiêu đề', value: ctx.docTitle },
      ...(submitter ? [{ label: 'Người trình', value: submitter }] : []),
      { label: 'Thời gian', value: ctx.sentAt },
    ],
  };
}

const CONTENT_BUILDERS: Record<
  SigningEmailVariant,
  (ctx: DocContext, params: SigningEmailParams) => EmailContent
> = {
  action_required: buildActionRequiredContent,
  submitted_in_flow: buildSubmittedInFlowContent,
  custom: buildCustomContent,
};

export function buildSigningEmail(params: SigningEmailParams): {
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
