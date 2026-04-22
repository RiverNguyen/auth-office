import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async getSmsSettings(branchId?: number) {
    const settings = await this.prisma.systemSetting.findMany({
      where: { group: 'sms', ...(branchId ? { branchId } : {}) },
    });
    const map: Record<string, string> = {};
    settings.forEach((s) => {
      if (s.value) map[s.key] = s.value;
    });
    return map;
  }

  async sendSms(
    phone: string,
    message: string,
    branchId?: number,
  ): Promise<boolean> {
    try {
      const sms = await this.getSmsSettings(branchId);
      const provider = sms.provider || 'esms';

      if (provider === 'esms') {
        return this.sendViaEsms(phone, message, sms);
      } else if (provider === 'speedsms') {
        return this.sendViaSpeedSms(phone, message, sms);
      } else if (provider === 'twilio') {
        return this.sendViaTwilio(phone, message, sms);
      }

      this.logger.warn(`SMS provider "${provider}" không được hỗ trợ`);
      return false;
    } catch (err) {
      this.logger.error(
        `Failed to send SMS to ${phone}: ${(err as Error).message}`,
      );
      return false;
    }
  }

  /**
   * eSMS.vn — Vietnamese SMS gateway
   * Settings: api_key, secret_key, brand_name, sms_type
   */
  private async sendViaEsms(
    phone: string,
    message: string,
    cfg: Record<string, string>,
  ): Promise<boolean> {
    if (!cfg.api_key || !cfg.secret_key) {
      this.logger.warn('eSMS chưa được cấu hình (api_key, secret_key), bỏ qua');
      return false;
    }

    const params = new URLSearchParams({
      Phone: this.normalizePhone(phone),
      Content: message,
      ApiKey: cfg.api_key,
      SecretKey: cfg.secret_key,
      SmsType: cfg.sms_type || '2',
      Brandname: cfg.brand_name || 'Verify',
    });

    const res = await fetch(
      `http://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_get?${params}`,
    );
    const data = await res.json();

    if (data.CodeResult === '100') {
      this.logger.log(`eSMS sent to ${phone}: ${message.substring(0, 50)}...`);
      return true;
    }
    this.logger.error(`eSMS error: ${JSON.stringify(data)}`);
    return false;
  }

  /**
   * SpeedSMS.vn
   * Settings: access_token, sms_type (2=notify, 3=brand)
   */
  private async sendViaSpeedSms(
    phone: string,
    message: string,
    cfg: Record<string, string>,
  ): Promise<boolean> {
    if (!cfg.access_token) {
      this.logger.warn('SpeedSMS chưa được cấu hình (access_token), bỏ qua');
      return false;
    }

    const res = await fetch('https://api.speedsms.vn/index.php/sms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.access_token}`,
      },
      body: JSON.stringify({
        to: [this.normalizePhone(phone)],
        content: message,
        sms_type: Number(cfg.sms_type) || 2,
        sender: cfg.brand_name || '',
      }),
    });
    const data = await res.json();

    if (data.status === 'success') {
      this.logger.log(`SpeedSMS sent to ${phone}`);
      return true;
    }
    this.logger.error(`SpeedSMS error: ${JSON.stringify(data)}`);
    return false;
  }

  /**
   * Twilio (international)
   * Settings: account_sid, auth_token, from_number
   */
  private async sendViaTwilio(
    phone: string,
    message: string,
    cfg: Record<string, string>,
  ): Promise<boolean> {
    if (!cfg.account_sid || !cfg.auth_token || !cfg.from_number) {
      this.logger.warn('Twilio chưa được cấu hình, bỏ qua');
      return false;
    }

    const url = `https://api.twilio.com/2010-04-01/Accounts/${cfg.account_sid}/Messages.json`;
    const auth = Buffer.from(`${cfg.account_sid}:${cfg.auth_token}`).toString(
      'base64',
    );
    const body = new URLSearchParams({
      To: this.normalizePhone(phone, '+84'),
      From: cfg.from_number,
      Body: message,
    });

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const data = await res.json();

    if (data.sid) {
      this.logger.log(`Twilio SMS sent to ${phone}, SID: ${data.sid}`);
      return true;
    }
    this.logger.error(`Twilio error: ${JSON.stringify(data)}`);
    return false;
  }

  private normalizePhone(phone: string, prefix = '84'): string {
    let cleaned = phone.replace(/[^0-9+]/g, '');
    if (cleaned.startsWith('0')) {
      cleaned = prefix + cleaned.substring(1);
    }
    if (!cleaned.startsWith('+') && !cleaned.startsWith('84')) {
      cleaned = prefix + cleaned;
    }
    return cleaned;
  }
}
