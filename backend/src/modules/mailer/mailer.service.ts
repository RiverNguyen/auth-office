import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as nodemailer from 'nodemailer';
import { BravoEmployeeService } from '../sync/bravo-employee.service';

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  private async getSmtpSettings(branchId?: number) {
    // Merge strategy:
    // 1) global SMTP (branchId = null)
    // 2) branch SMTP override (if provided)
    // This avoids "missing user/pass" when branch only sets partial keys.
    const [globalSettings, branchSettings] = await Promise.all([
      this.prisma.systemSetting.findMany({
        where: { group: 'smtp', branchId: null },
      }),
      typeof branchId === 'number'
        ? this.prisma.systemSetting.findMany({
            where: { group: 'smtp', branchId },
          })
        : Promise.resolve([]),
    ]);

    const map: Record<string, string> = {};
    globalSettings.forEach((s) => {
      if (s.value) map[s.key] = s.value;
    });
    branchSettings.forEach((s) => {
      if (s.value) map[s.key] = s.value;
    });

    // Backward/GUI compatibility:
    // Web settings screen may store keys as username/password/fromEmail/encryption.
    if (!map.user && map.username) map.user = map.username;
    if (!map.pass && map.password) map.pass = map.password;
    if (!map.from && map.fromEmail) map.from = map.fromEmail;
    if (!map.secure && map.encryption) {
      const enc = String(map.encryption).toLowerCase();
      map.secure = enc === 'ssl' || enc === 'true' ? 'true' : 'false';
    }
    if (!map.encryption && map.secure) {
      map.encryption = map.secure === 'true' ? 'ssl' : 'tls';
    }

    return map;
  }

  private buildFromAddress(smtp: Record<string, string>) {
    const address = (smtp.from || smtp.user || '').trim();
    const name = (smtp.fromName || smtp.senderName || '').trim();
    if (!name) return address;
    const safeName = name.replace(/"/g, "'");
    return `"${safeName}" <${address}>`;
  }

  private graphConfig() {
    const tenantId = process.env.MS_GRAPH_TENANT_ID?.trim();
    const clientId = process.env.MS_GRAPH_CLIENT_ID?.trim();
    const clientSecret = process.env.MS_GRAPH_CLIENT_SECRET?.trim();
    const fromEmail = process.env.MS_GRAPH_FROM_EMAIL?.trim();
    if (!tenantId || !clientId || !clientSecret || !fromEmail) return null;
    return { tenantId, clientId, clientSecret, fromEmail };
  }

  private async getGraphAccessToken(config: {
    tenantId: string;
    clientId: string;
    clientSecret: string;
  }) {
    const response = await fetch(
      `https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials',
        }),
      },
    );

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.access_token) {
      throw new Error(
        payload?.error_description ||
          payload?.error ||
          `Graph token request failed (${response.status})`,
      );
    }
    return String(payload.access_token);
  }

  private async sendViaGraph(
    to: string,
    subject: string,
    html: string,
    config: NonNullable<ReturnType<MailerService['graphConfig']>>,
    attachments?: MailAttachment[],
  ) {
    const token = await this.getGraphAccessToken(config);
    const response = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(
        config.fromEmail,
      )}/sendMail`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            subject,
            body: { contentType: 'HTML', content: html },
            toRecipients: [
              { emailAddress: { address: to } },
            ],
            attachments: attachments?.map((attachment) => ({
              '@odata.type': '#microsoft.graph.fileAttachment',
              name: attachment.filename,
              contentType: attachment.contentType || 'application/octet-stream',
              contentBytes: attachment.content.toString('base64'),
            })),
          },
          saveToSentItems: false,
        }),
      },
    );

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Graph sendMail failed (${response.status}): ${text || response.statusText}`,
      );
    }
  }

  async sendMailDetailed(
    to: string,
    subject: string,
    html: string,
    branchId?: number,
    attachments?: MailAttachment[],
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const graph = this.graphConfig();
      if (graph) {
        await this.sendViaGraph(to, subject, html, graph, attachments);
        this.logger.log(`Graph email sent to ${to}: ${subject}`);
        return { ok: true };
      }

      const smtp = await this.getSmtpSettings(branchId);
      if (!smtp.host || !smtp.user || !smtp.pass) {
        this.logger.warn('SMTP chưa được cấu hình, bỏ qua gửi email');
        return { ok: false, error: 'SMTP chưa được cấu hình đầy đủ' };
      }

      const host = smtp.host.trim();
      const encryption = String(smtp.encryption ?? '').toLowerCase();
      const secure = smtp.secure === 'true' || encryption === 'ssl';
      const requireTLS = !secure && ['tls', 'starttls', 'true'].includes(encryption);

      const transporter = nodemailer.createTransport({
        host,
        port: Number(smtp.port) || 587,
        secure,
        requireTLS,
        auth: { user: smtp.user, pass: smtp.pass },
        authMethod: 'LOGIN',
        tls: {
          servername: host,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      await transporter.sendMail({
        from: this.buildFromAddress(smtp),
        to,
        subject,
        html,
        attachments,
      });

      this.logger.log(`Email sent to ${to}: ${subject}`);
      return { ok: true };
    } catch (err: any) {
      const error = `${err?.code ? `[${err.code}] ` : ''}${err?.responseCode ? `[SMTP ${err.responseCode}] ` : ''}${err?.message ?? err}`;
      this.logger.error(
        `Failed to send email to ${to}: ${error}`,
      );
      return { ok: false, error };
    }
  }

  async sendMail(
    to: string,
    subject: string,
    html: string,
    branchId?: number,
    attachments?: MailAttachment[],
  ): Promise<boolean> {
    // Mọi mail nghiệp vụ đi qua đây: chặn người đã nghỉ việc (kể cả email gõ tay trong cấu hình bước).
    const resigned = await this.bravoEmployees.isResignedEmail(to).catch((err) => {
      this.logger.warn(`Không kiểm tra được trạng thái nghỉ việc của ${to}: ${err?.message ?? err}`);
      return false;
    });
    if (resigned) {
      this.logger.log(`Bỏ qua email tới ${to} (đã nghỉ việc): ${subject}`);
      return false;
    }
    const result = await this.sendMailDetailed(to, subject, html, branchId, attachments);
    return result.ok;
  }
}
