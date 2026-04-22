import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  constructor(private readonly prisma: PrismaService) {}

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

    return map;
  }

  async sendMail(
    to: string,
    subject: string,
    html: string,
    branchId?: number,
  ): Promise<boolean> {
    try {
      const smtp = await this.getSmtpSettings(branchId);
      if (!smtp.host || !smtp.user || !smtp.pass) {
        this.logger.warn('SMTP chưa được cấu hình, bỏ qua gửi email');
        return false;
      }

      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: Number(smtp.port) || 587,
        secure: smtp.secure === 'true',
        auth: { user: smtp.user, pass: smtp.pass },
      });

      await transporter.sendMail({
        from: smtp.from || smtp.user,
        to,
        subject,
        html,
      });

      this.logger.log(`Email sent to ${to}: ${subject}`);
      return true;
    } catch (err) {
      this.logger.error(
        `Failed to send email to ${to}: ${(err as Error).message}`,
      );
      return false;
    }
  }
}
