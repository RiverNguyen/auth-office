import { inIns } from '../../utils/prisma-db.util';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MailerService } from './mailer.service';
import { buildSigningEmail } from './signing-email.template';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import {
  isValidInternalEmailRecipient,
  normalizeRecipientEmail,
} from '../../utils/email-recipient.util';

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
        const email = t.toLowerCase();
        if (!email.endsWith('@bravo.local')) out.add(email);
        continue;
      }

      const colon = t.indexOf(':');
      if (colon <= 0) continue;
      const kind = t.slice(0, colon).trim().toLowerCase();
      const rawValue = t.slice(colon + 1).trim();

      switch (kind) {
        case 'user': {
          if (!rawValue) continue;
          // Không khóa cứng branchId: tránh mất email khi user/ tài liệu lệch chi nhánh cấu hình;
          // vẫn chỉ lấy tài khoản đang active.
          const u = await this.prisma.userOrg.findFirst({
            where: { username: rawValue, status: 'active', deletedAt: null },
            select: { email: true, Role: { select: { code: true } } },
          });
          if (u && isValidInternalEmailRecipient(u)) {
            out.add(normalizeRecipientEmail(u.email));
          }
          else
            this.logger.warn(
              `Không tìm thấy email cho token user:${rawValue} (inactive hoặc không tồn tại)`,
            );
          break;
        }
        case 'customer': {
          if (!rawValue) continue;
          const u = await this.prisma.userOrg.findFirst({
            where: {
              username: rawValue,
              status: 'active',
              deletedAt: null,
              Role: { code: 'ROLE_CUSTOMER' },
            },
            select: { email: true, Role: { select: { code: true } } },
          });
          if (u && isValidInternalEmailRecipient(u)) {
            out.add(normalizeRecipientEmail(u.email));
            break;
          }
          const customerId = Number(rawValue);
          if (Number.isNaN(customerId)) break;
          const c = await this.prisma.customer.findFirst({
            where: {
              id: customerId,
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
          const id = Number(rawValue);
          if (Number.isNaN(id)) continue;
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
          const id = Number(rawValue);
          if (Number.isNaN(id)) continue;
          const users = await this.prisma.userOrg.findMany({
            where: {
              departmentId: id,
              status: 'active',
              deletedAt: null,
              branchId,
            },
            select: { email: true, Role: { select: { code: true } } },
          });
          for (const u of users) {
            if (isValidInternalEmailRecipient(u)) {
              out.add(normalizeRecipientEmail(u.email));
            }
          }
          break;
        }
        default:
          this.logger.warn(`Token nhận email không hỗ trợ: ${t}`);
      }
    }

    return [...out];
  }

  private async resolveRecipientNames(
    emails: string[],
  ): Promise<Map<string, string>> {
    const users = await this.prisma.userOrg.findMany({
      where: {
        email: inIns(emails),
        deletedAt: null,
        status: 'active',
      },
        select: { email: true, fullName: true, Role: { select: { code: true } } },
    });

    const names = new Map<string, string>();
    for (const user of users) {
      if (!isValidInternalEmailRecipient(user)) continue;
      names.set(
        user.email.toLowerCase(),
        user.fullName?.trim() || 'Anh/Chị',
      );
    }
    return names;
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

    const isPublish = params.template === 'publish';
    const recipientNames = await this.resolveRecipientNames(addresses);
    const sent: string[] = [];

    for (const to of addresses) {
      const subject = isPublish
        ? buildDocumentEmailSubject(
            'PHVB',
            params.documentNumber,
            'đã được phát hành',
          )
        : buildDocumentEmailSubject(
            'KQ TRÌNH KÝ',
            params.documentNumber,
            'đã được ký nháy/ký duyệt',
          );
      const { html } = buildSigningEmail({
        variant: 'custom',
        recipientName: recipientNames.get(to) ?? 'Anh/Chị',
        documentId: params.documentId,
        documentNumber: params.documentNumber,
        documentTitle: params.title,
        subject,
        headline: isPublish
          ? `Văn bản ${params.documentNumber} đã được phát hành`
          : `Văn bản ${params.documentNumber} đã được ký nháy/ký duyệt`,
        introParagraphs: [
          isPublish
            ? `Văn bản [${params.documentNumber}] đã được phát hành. Bấm vào đường dẫn để xem chi tiết văn bản.`
            : `Văn bản [${params.documentNumber}] đã được ký nháy/ký duyệt. Bấm vào đường dẫn để theo dõi tiến độ.`,
        ],
      });
      const ok = await this.mailer.sendMail(
        to,
        subject,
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
