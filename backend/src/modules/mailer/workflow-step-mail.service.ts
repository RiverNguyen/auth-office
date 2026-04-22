import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MailerService } from './mailer.service';

const EMAIL_LINE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function normalizeConditionsJson(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      const o = JSON.parse(raw) as unknown;
      return typeof o === 'object' && o !== null
        ? (o as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  return null;
}

/**
 * Gửi email theo `workflow_steps.conditions.notifications.email.recipients`
 * khi hoàn thành bước (ban hành / phê duyệt / ký — bước cuối).
 */
@Injectable()
export class WorkflowStepMailService {
  private readonly logger = new Logger(WorkflowStepMailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
  ) {}

  private async resolveRecipientEmails(
    tokens: unknown[],
    branchId: number,
  ): Promise<string[]> {
    const out = new Set<string>();

    for (const raw of tokens) {
      if (typeof raw !== 'string') continue;
      const t = raw.trim();
      if (!t) continue;

      if (EMAIL_LINE.test(t)) {
        out.add(t.toLowerCase());
        continue;
      }

      const colon = t.indexOf(':');
      if (colon <= 0) continue;
      const kind = t.slice(0, colon).trim().toLowerCase();
      const id = Number(t.slice(colon + 1).trim());
      if (Number.isNaN(id)) continue;

      switch (kind) {
        case 'user': {
          // Không khóa cứng branchId: tránh mất email khi user/ tài liệu lệch chi nhánh cấu hình;
          // vẫn chỉ lấy tài khoản đang active.
          const u = await this.prisma.user.findFirst({
            where: { id, status: 'active', deletedAt: null },
            select: { email: true },
          });
          if (u?.email) out.add(u.email.toLowerCase());
          else
            this.logger.warn(
              `Không tìm thấy email cho token user:${id} (inactive hoặc không tồn tại)`,
            );
          break;
        }
        case 'customer': {
          const u = await this.prisma.user.findFirst({
            where: {
              id,
              status: 'active',
              deletedAt: null,
              Role: { code: 'ROLE_CUSTOMER' },
            },
            select: { email: true },
          });
          if (u?.email) {
            out.add(u.email.toLowerCase());
            break;
          }
          const c = await this.prisma.customer.findFirst({
            where: {
              id,
              deletedAt: null,
              OR: [{ branchId }, { branchId: null }],
            },
            select: { email: true },
          });
          if (c?.email) out.add(c.email.toLowerCase());
          break;
        }
        case 'crm':
        case 'crm_customer': {
          const c = await this.prisma.customer.findFirst({
            where: {
              id,
              deletedAt: null,
              OR: [{ branchId }, { branchId: null }],
            },
            select: { email: true },
          });
          if (c?.email) out.add(c.email.toLowerCase());
          break;
        }
        case 'department': {
          const users = await this.prisma.user.findMany({
            where: {
              departmentId: id,
              status: 'active',
              deletedAt: null,
              branchId,
            },
            select: { email: true },
          });
          for (const u of users) {
            if (u.email) out.add(u.email.toLowerCase());
          }
          break;
        }
        default:
          this.logger.warn(`Token nhận email không hỗ trợ: ${t}`);
      }
    }

    return [...out];
  }

  /**
   * @returns danh sách email đã gửi thành công
   */
  async sendForWorkflowStep(params: {
    documentId: number;
    documentNumber: string;
    title: string;
    branchId: number;
    stepConditions: unknown;
    /** Tiêu đề email */
    subject: string;
    /** publish = nội dung ban hành; mặc định = hoàn thành bước */
    template?: 'publish' | 'default';
  }): Promise<string[]> {
    const cond = normalizeConditionsJson(params.stepConditions);
    const raw = cond?.notifications as
      | { email?: { recipients?: unknown } }
      | undefined;
    const emailTokens = raw?.email?.recipients;
    if (!Array.isArray(emailTokens) || emailTokens.length === 0) return [];

    const addresses = await this.resolveRecipientEmails(
      emailTokens,
      params.branchId,
    );
    if (addresses.length === 0) {
      this.logger.warn(
        `Document #${params.documentId}: có cấu hình nhận email nhưng không giải mã được địa chỉ`,
      );
      return [];
    }

    const frontend = process.env.FRONTEND_URL?.replace(/\/$/, '') || '';
    const linkLine = frontend
      ? `<p><a href="${frontend}/documents/${params.documentId}">Xem văn bản trên hệ thống</a></p>`
      : '';
    const mid =
      params.template === 'publish'
        ? `đã được <strong>ban hành</strong>`
        : `đã <strong>hoàn thành bước xử lý</strong> trong luồng`;
    const html = `
        <p>Xin chào,</p>
        <p>Văn bản <strong>${params.title}</strong> (số: <strong>${params.documentNumber}</strong>) ${mid}.</p>
        ${linkLine}
        <p>Trân trọng,<br/>Hệ thống E-Office</p>
      `;

    const sent: string[] = [];
    for (const to of addresses) {
      const ok = await this.mailer.sendMail(
        to,
        params.subject,
        html,
        params.branchId,
      );
      if (ok) sent.push(to);
    }

    if (addresses.length > 0 && sent.length === 0) {
      this.logger.warn(
        `Document #${params.documentId}: ${addresses.length} địa chỉ nhưng gửi mail thất bại (SMTP?)`,
      );
    }

    return sent;
  }
}
