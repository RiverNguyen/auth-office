import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { MailerService } from '../src/modules/mailer/mailer.service';
import { buildSigningEmail } from '../src/modules/mailer/signing-email.template';
import {
  buildDeadlineEmail,
  DeadlineEmailVariant,
} from '../src/modules/mailer/deadline-email.template';
import {
  buildDocumentEmailSubject,
  buildSystemEmailSubject,
} from '../src/utils/email-subject.util';
import { formatDateTimeVi, formatDateVi } from '../src/utils/datetime-vi.util';
import { emailLogoUrl, emailPublicBaseUrl } from '../src/utils/email-public-url.util';

const SAMPLE_DOC = {
  id: 53,
  number: 'MSKC-KC/CN3/01',
  title: 'Phiếu yêu cầu mua sắm khẩn cấp/ngoại lệ',
};

const RECIPIENT_NAME = 'Nguyễn Đình Giang';

function buildPublishSampleHtml() {
  const documentNumber = SAMPLE_DOC.number;
  const title = SAMPLE_DOC.title;
  const publishDate = formatDateVi(new Date());
  const frontend = emailPublicBaseUrl();
  const viewUrl = `${frontend}/archive/incoming/${SAMPLE_DOC.id}`;
  const logoUrl = emailLogoUrl();
  const logoHeader = logoUrl
    ? `<img src="${logoUrl}" alt="BATECO GROUP" width="168" style="display:block;margin:0 auto;border:0;outline:none;text-decoration:none;max-width:180px;height:auto" />`
    : `<div style="color:#0077ee;font-size:22px;font-weight:800;text-align:center">BATECO GROUP</div>`;
  const actionButton = frontend
    ? `<a href="${viewUrl}" style="display:inline-block;background:#0077ee;color:#ffffff;font-size:16px;font-weight:700;line-height:20px;text-align:center;text-decoration:none;padding:13px 24px;border-radius:4px">Mở văn bản trên E-Office</a>`
    : '';

  return `
    <div style="margin:0;padding:0;background:#f6f9fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#334e68">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#f6f9fc;margin:0;padding:0">
        <tr><td align="center" style="padding:10px 16px 36px">
          <table role="presentation" width="552" cellspacing="0" cellpadding="0" style="width:100%;max-width:552px;background:#ffffff;margin:0 auto">
            <tr><td align="center" style="padding:26px 48px 20px">${logoHeader}</td></tr>
            <tr><td style="padding:22px 48px 0">
              <h1 style="color:#32325d;font-size:18px;font-weight:500;line-height:28px;margin:0 0 18px">[PHVB] - Văn bản <strong style="font-weight:700">[${documentNumber}]</strong> đã được phát hành.</h1>
              <p style="color:#525f7f;font-size:16px;line-height:26px;margin:0 0 24px">Bấm vào đường dẫn để xem chi tiết văn bản.</p>
            </td></tr>
            <tr><td align="center" style="padding:0 48px 24px">${actionButton}</td></tr>
            <tr><td style="padding:0 48px 18px">
              <p style="color:#525f7f;font-size:16px;line-height:26px;margin:0 0 18px">Thông tin văn bản:</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">
                <tr><td style="width:35%;color:#8898aa;font-size:13px;font-weight:700;padding:0 12px 10px 0">Số/Ký hiệu</td><td style="color:#32325d;font-size:14px;font-weight:700;padding:0 0 10px">${documentNumber}</td></tr>
                <tr><td style="color:#8898aa;font-size:13px;font-weight:700;padding:0 12px 10px 0">Tiêu đề</td><td style="color:#32325d;font-size:14px;padding:0 0 10px">${title}</td></tr>
                <tr><td style="color:#8898aa;font-size:13px;font-weight:700;padding:0 12px 10px 0">Ngày ban hành</td><td style="color:#32325d;font-size:14px;padding:0 0 10px">${publishDate}</td></tr>
              </table>
            </td></tr>
            <tr><td style="padding:0 48px 24px"><p style="color:#525f7f;font-size:16px;margin:0">Trân trọng,<br/>Bateco E-Office</p></td></tr>
          </table>
        </td></tr>
      </table>
    </div>`;
}

function buildRepositorySampleHtml() {
  const frontend = emailPublicBaseUrl();
  const safeUrl = `${frontend}/repository-files/1`;
  return `<!DOCTYPE html><html lang="vi"><body style="margin:0;padding:0;background:#eef2f6;font-family:Arial,sans-serif">
  <table width="100%" cellspacing="0" cellpadding="0" style="background:#eef2f6"><tr><td align="center" style="padding:24px 16px">
    <table width="560" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:12px;overflow:hidden">
      <tr><td style="padding:28px 36px 12px"><h1 style="margin:0;color:#0f172a;font-size:20px">File mới trong kho văn bản</h1></td></tr>
      <tr><td style="padding:0 36px 20px;color:#475569;font-size:15px">Kính gửi <strong>${RECIPIENT_NAME}</strong>, Lê Huỳnh Em đã upload file mẫu vào kho văn bản.</td></tr>
      <tr><td align="center" style="padding:4px 36px 28px"><a href="${safeUrl}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;padding:13px 28px;border-radius:8px">Mở chi tiết file</a></td></tr>
    </table>
  </td></tr></table></body></html>`;
}

function buildOtpSampleHtml() {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #334155;">
      <h2 style="color: #4f46e5;">Xác thực ký số văn bản</h2>
      <p>Kính chào <strong>${RECIPIENT_NAME}</strong>,</p>
      <p>Mã OTP mẫu cho văn bản <strong>${SAMPLE_DOC.number}</strong>:</p>
      <div style="background: #f1f5f9; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; margin: 24px 0;">
        <span style="font-size: 28px; font-weight: bold; letter-spacing: 8px; color: #4f46e5;">123456</span>
      </div>
      <p style="color: #64748b; font-size: 13px; text-align: center;">Mã xác thực có hiệu lực trong vòng <strong>5 phút</strong>.</p>
    </div>`;
}

async function main() {
  const to = process.argv[2]?.trim() || 'giang.nguyen@bateco.com.vn';
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const mailer = app.get(MailerService);

  const baseSigning = {
    recipientName: RECIPIENT_NAME,
    documentId: SAMPLE_DOC.id,
    documentNumber: SAMPLE_DOC.number,
    documentTitle: SAMPLE_DOC.title,
  };

  const deadlineBase = {
    recipientName: RECIPIENT_NAME,
    documentId: SAMPLE_DOC.id,
    documentNumber: SAMPLE_DOC.number,
    documentTitle: SAMPLE_DOC.title,
    stepName: 'Trưởng phòng duyệt',
    deadline: formatDateTimeVi(new Date(Date.now() + 24 * 60 * 60 * 1000)),
    hoursLeft: 24,
    approverName: 'Nguyễn Văn A',
    remindedByName: 'Trần Văn B',
  };

  const samples: Array<{ label: string; subject: string; html: string }> = [
    {
      label: 'Ký duyệt',
      ...buildSigningEmail({
        variant: 'action_required',
        ...baseSigning,
        stepName: 'Trưởng phòng duyệt',
        actionLabel: 'phê duyệt',
        submitterName: 'Lê Huỳnh Em',
      }),
    },
    {
      label: 'Trình ký',
      ...buildSigningEmail({
        variant: 'submitted_in_flow',
        ...baseSigning,
        submitterName: 'Lê Huỳnh Em',
      }),
    },
    {
      label: 'Upload',
      ...buildSigningEmail({
        variant: 'custom',
        ...baseSigning,
        subject: buildDocumentEmailSubject('TẢI LÊN', SAMPLE_DOC.number, 'mới được upload'),
        headline: buildDocumentEmailSubject('TẢI LÊN', SAMPLE_DOC.number, 'mới được upload'),
        introParagraphs: [
          'Lê Huỳnh Em đã upload văn bản lên hệ thống.',
          'Bạn có thể mở liên kết bên dưới để xem chi tiết văn bản.',
        ],
      }),
    },
    {
      label: 'Thu hồi',
      ...buildSigningEmail({
        variant: 'custom',
        ...baseSigning,
        subject: buildDocumentEmailSubject('THU HỒI', SAMPLE_DOC.number, 'đã được thu hồi'),
        headline: buildDocumentEmailSubject('THU HỒI', SAMPLE_DOC.number, 'đã được thu hồi'),
        introParagraphs: ['Văn bản đã được thu hồi về trạng thái nháp.'],
      }),
    },
    {
      label: 'Ban hành (PHVB)',
      subject: buildDocumentEmailSubject('PHVB', SAMPLE_DOC.number, 'đã được phát hành'),
      html: buildPublishSampleHtml(),
    },
    {
      label: 'Kết quả trình ký',
      ...buildSigningEmail({
        variant: 'custom',
        ...baseSigning,
        subject: buildDocumentEmailSubject('KQ TRÌNH KÝ', SAMPLE_DOC.number, 'đã được ký nháy/ký duyệt'),
        headline: buildDocumentEmailSubject('KQ TRÌNH KÝ', SAMPLE_DOC.number, 'đã được ký nháy/ký duyệt'),
        introParagraphs: ['Văn bản đã được ký nháy/ký duyệt.'],
      }),
    },
    ...(
      [
        'approaching_approver',
        'approaching_creator',
        'manual_reminder',
        'overdue_approver',
        'overdue_creator',
      ] as DeadlineEmailVariant[]
    ).map((variant) => ({
      label: `Hạn xử lý: ${variant}`,
      ...buildDeadlineEmail({ variant, ...deadlineBase }),
    })),
    {
      label: 'Kho văn bản',
      subject: buildSystemEmailSubject('KHO VĂN BẢN', 'Tài liệu "File mẫu" mới được tải lên'),
      html: buildRepositorySampleHtml(),
    },
    {
      label: 'OTP ký số',
      subject: buildDocumentEmailSubject('OTP KÝ SỐ', SAMPLE_DOC.number, 'cần mã xác thực'),
      html: buildOtpSampleHtml(),
    },
    {
      label: 'Khôi phục mật khẩu',
      subject: buildSystemEmailSubject('E-OFFICE', 'Mã xác thực khôi phục mật khẩu'),
      html: `<h3>Khôi phục mật khẩu</h3><p>Mã xác thực khôi phục mật khẩu E-Office của bạn là: <strong>123456</strong>. Mã có hiệu lực trong 5 phút.</p>`,
    },
    {
      label: 'Báo cáo tháng',
      subject: buildSystemEmailSubject('BÁO CÁO', `Thống kê văn bản tháng ${formatDateVi(new Date()).slice(3)}`),
      html: `<p>Kính gửi ${RECIPIENT_NAME},</p><p>Đây là email mẫu thống kê văn bản tháng.</p>`,
    },
  ];

  console.log(`Gửi ${samples.length} email mẫu tới ${to}...`);
  let sent = 0;
  let failed = 0;

  for (const sample of samples) {
    const ok = await mailer.sendMail(to, `[MẪU] ${sample.subject}`, sample.html);
    if (ok) {
      sent += 1;
      console.log(`✓ ${sample.label}`);
    } else {
      failed += 1;
      console.error(`✗ ${sample.label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }

  console.log(`\nHoàn tất: ${sent}/${samples.length} email thành công, ${failed} thất bại.`);
  await app.close();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
