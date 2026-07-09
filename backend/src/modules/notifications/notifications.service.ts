import { isSqlServer } from '../../utils/prisma-db.util';
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SmsService } from '../mailer/sms.service';
import { MailerService } from '../mailer/mailer.service';
import {
  buildSigningEmail,
  SigningEmailParams,
} from '../mailer/signing-email.template';
import {
  buildDocumentEmailSubject,
  buildSystemEmailSubject,
} from '../../utils/email-subject.util';
import { isValidInternalEmailRecipient } from '../../utils/email-recipient.util';

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly profilePrefGroup = 'profile_notifications';
  private readonly systemNotifTypes = ['info', 'warning', 'success', 'error'];
  private readonly documentStatusNotifTypes = ['publish'];
  private readonly signingApprovalNotifTypes = [
    'approval',
    'signature',
    'rejection',
    'overdue',
  ];
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
    private readonly mailer: MailerService,
  ) {}
  private readonly expoPushUrl = 'https://exp.host/--/api/v2/push/send';

  private parseBool(value: string | null | undefined, defaultValue: boolean) {
    if (value == null) return defaultValue;
    const normalized = String(value).trim().toLowerCase();
    if (!normalized) return defaultValue;
    if (['1', 'true', 'yes', 'on', 'enabled'].includes(normalized)) {
      return true;
    }
    if (['0', 'false', 'no', 'off', 'disabled'].includes(normalized)) {
      return false;
    }
    return defaultValue;
  }

  private prefKey(
    userId: number,
    channel:
      | 'email'
      | 'sms'
      | 'inApp'
      | 'typeSystem'
      | 'typeDocumentStatus'
      | 'typeSignApprove',
  ) {
    return `user:${userId}:${channel}Enabled`;
  }

  private buildNotificationTypeVisibilityWhere(prefs: {
    systemNotificationsEnabled: boolean;
    documentStatusNotificationsEnabled: boolean;
    signingApprovalNotificationsEnabled: boolean;
  }): Prisma.NotificationWhereInput | undefined {
    const or: Prisma.NotificationWhereInput[] = [];

    if (prefs.systemNotificationsEnabled) {
      or.push({ type: { in: this.systemNotifTypes as any } });
    }
    if (prefs.documentStatusNotificationsEnabled) {
      or.push({ type: { in: this.documentStatusNotifTypes as any } });
    }
    if (prefs.signingApprovalNotificationsEnabled) {
      or.push({ type: { in: this.signingApprovalNotifTypes as any } });
    }

    if (or.length === 0) {
      return { id: -1 };
    }
    if (or.length === 3) {
      return undefined;
    }
    return { OR: or };
  }

  private async resolveBranchId(userId: number, branchId: number) {
    if (Number.isFinite(branchId) && branchId > 0) {
      return branchId;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { branchId: true },
    });
    return user?.branchId ?? null;
  }

  async getUserNotificationPreferences(userId: number, branchId: number) {
    const effectiveBranchId = await this.resolveBranchId(userId, branchId);

    const keys = [
      this.prefKey(userId, 'email'),
      this.prefKey(userId, 'sms'),
      this.prefKey(userId, 'inApp'),
      this.prefKey(userId, 'typeSystem'),
      this.prefKey(userId, 'typeDocumentStatus'),
      this.prefKey(userId, 'typeSignApprove'),
    ];

    const [globalRows, branchRows] = await Promise.all([
      this.prisma.systemSetting.findMany({
        where: {
          branchId: null,
          group: this.profilePrefGroup,
          key: { in: keys },
        },
        select: { key: true, value: true },
      }),
      this.prisma.systemSetting.findMany({
        where: {
          branchId: effectiveBranchId ?? undefined,
          group: this.profilePrefGroup,
          key: { in: keys },
        },
        select: { key: true, value: true },
      }),
    ]);

    const map = new Map<string, string | null>();
    for (const row of globalRows) map.set(row.key, row.value);
    for (const row of branchRows) map.set(row.key, row.value);

    return {
      emailEnabled: this.parseBool(
        map.get(this.prefKey(userId, 'email')),
        true,
      ),
      smsEnabled: this.parseBool(map.get(this.prefKey(userId, 'sms')), false),
      inAppEnabled: this.parseBool(
        map.get(this.prefKey(userId, 'inApp')),
        true,
      ),
      systemNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(userId, 'typeSystem')),
        true,
      ),
      documentStatusNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(userId, 'typeDocumentStatus')),
        true,
      ),
      signingApprovalNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(userId, 'typeSignApprove')),
        true,
      ),
    };
  }

  async updateUserNotificationPreferences(
    userId: number,
    branchId: number,
    prefs: {
      emailEnabled?: boolean;
      smsEnabled?: boolean;
      inAppEnabled?: boolean;
      systemNotificationsEnabled?: boolean;
      documentStatusNotificationsEnabled?: boolean;
      signingApprovalNotificationsEnabled?: boolean;
    },
  ) {
    const effectiveBranchId = await this.resolveBranchId(userId, branchId);
    if (!effectiveBranchId) {
      return this.getUserNotificationPreferences(userId, branchId);
    }

    const updates: Array<[string, boolean | undefined]> = [
      [this.prefKey(userId, 'email'), prefs.emailEnabled],
      [this.prefKey(userId, 'sms'), prefs.smsEnabled],
      [this.prefKey(userId, 'inApp'), prefs.inAppEnabled],
      [this.prefKey(userId, 'typeSystem'), prefs.systemNotificationsEnabled],
      [
        this.prefKey(userId, 'typeDocumentStatus'),
        prefs.documentStatusNotificationsEnabled,
      ],
      [
        this.prefKey(userId, 'typeSignApprove'),
        prefs.signingApprovalNotificationsEnabled,
      ],
    ];

    const ops = updates
      .filter(([, value]) => typeof value === 'boolean')
      .map(([key, value]) =>
        this.prisma.systemSetting.upsert({
          where: {
            branchId_group_key: {
              branchId: effectiveBranchId,
              group: this.profilePrefGroup,
              key,
            },
          },
          create: {
            branchId: effectiveBranchId,
            group: this.profilePrefGroup,
            key,
            value: value ? 'true' : 'false',
          },
          update: { value: value ? 'true' : 'false' },
        }),
      );

    if (ops.length > 0) {
      await this.prisma.$transaction(ops);
    }

    return this.getUserNotificationPreferences(userId, branchId);
  }

  async isStepArrivalInAppEnabled(userId: number, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(userId, branchId);
    return prefs.inAppEnabled;
  }

  async isStepArrivalSmsEnabled(userId: number, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(userId, branchId);
    return prefs.smsEnabled;
  }

  async isStepArrivalEmailEnabled(userId: number, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(userId, branchId);
    return prefs.emailEnabled;
  }

  /**
   * Gửi email trình ký / luồng ký với template HTML chuẩn Bateco.
   */
  async dispatchSigningEmailForUsers(
    userIds: number[],
    branchId: number,
    baseParams: Omit<SigningEmailParams, 'recipientName'>,
  ) {
    try {
      const distinctIds = [...new Set(userIds)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.user.findMany({
        where: { id: { in: distinctIds }, deletedAt: null, status: 'active' },
        select: {
          id: true,
          email: true,
          fullName: true,
          branchId: true,
          Role: { select: { code: true } },
        },
      });

      for (const user of users) {
        if (!isValidInternalEmailRecipient(user)) continue;
        const effectiveBranchId = branchId || user.branchId;
        const emailEnabled = await this.isStepArrivalEmailEnabled(
          user.id,
          effectiveBranchId,
        );
        if (!emailEnabled) continue;

        const { subject, html } = buildSigningEmail({
          recipientName: user.fullName || 'Anh/Chị',
          ...baseParams,
        });

        await this.mailer.sendMail(
          user.email,
          subject,
          html,
          effectiveBranchId,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to dispatch signing email: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Gửi email cho danh sách user (fallback plain text khi không có documentId).
   */
  async dispatchEmailForUsers(
    userIds: number[],
    title: string,
    message: string,
    opts?: { documentId?: number; branchId?: number },
  ) {
    if (opts?.documentId) {
      const doc = await this.prisma.document.findUnique({
        where: { id: opts.documentId },
        select: { documentNumber: true, title: true },
      });
      if (doc) {
        await this.dispatchSigningEmailForUsers(
          userIds,
          opts.branchId ?? 0,
          {
            variant: 'custom',
            documentId: opts.documentId,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            subject: buildDocumentEmailSubject(
              'THÔNG BÁO',
              doc.documentNumber,
              title,
            ),
            headline: title,
            introParagraphs: [message.replace(/<[^>]+>/g, '')],
          },
        );
        return;
      }
    }

    try {
      const distinctIds = [...new Set(userIds)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.user.findMany({
        where: { id: { in: distinctIds }, deletedAt: null, status: 'active' },
        select: {
          id: true,
          email: true,
          fullName: true,
          branchId: true,
          Role: { select: { code: true } },
        },
      });

      const frontend = process.env.FRONTEND_URL?.replace(/\/$/, '') || '';
      const linkLine =
        opts?.documentId && frontend
          ? `<p><a href="${frontend}/documents/${opts.documentId}">Xem văn bản trên hệ thống</a></p>`
          : '';
      const html = `
        <p>Xin chào,</p>
        <p>${message}</p>
        ${linkLine}
        <p>Trân trọng,<br/>Hệ thống E-Office</p>
      `;

      for (const user of users) {
        if (!isValidInternalEmailRecipient(user)) continue;
        const emailEnabled = await this.isStepArrivalEmailEnabled(
          user.id,
          opts?.branchId ?? user.branchId,
        );
        if (!emailEnabled) continue;
        await this.mailer.sendMail(
          user.email,
          buildSystemEmailSubject('E-OFFICE', title),
          html.replace('Xin chào,', `Xin chào <strong>${user.fullName}</strong>,`),
          opts?.branchId ?? user.branchId,
        );
      }
    } catch (error) {
      this.logger.error(`Failed to dispatch email: ${(error as Error).message}`);
    }
  }

  /**
   * Gửi SMS cho danh sách User
   */
  async dispatchSmsForUsers(userIds: number[], title: string, message: string) {
    try {
      const distinctIds = [...new Set(userIds)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.user.findMany({
        where: { id: { in: distinctIds }, deletedAt: null, status: 'active' },
        select: { id: true, phone: true, branchId: true },
      });

      for (const user of users) {
        if (!user.phone) {
          continue;
        }
        const smsEnabled = await this.isStepArrivalSmsEnabled(
          user.id,
          user.branchId,
        );
        if (smsEnabled) {
          await this.sms.sendSms(user.phone, `${title}: ${message}`, user.branchId);
        }
      }
    } catch (error) {
      this.logger.error(`Failed to dispatch SMS: ${(error as Error).message}`);
    }
  }

  async onModuleInit() {
    if (isSqlServer()) return;
    await this.prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS user_device_tokens (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        branch_id INTEGER NOT NULL,
        token VARCHAR(255) NOT NULL,
        platform VARCHAR(20),
        app_version VARCHAR(50),
        device_name VARCHAR(120),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, token)
      )
    `);
  }

  async findAll(userId: number, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const prefs = await this.getUserNotificationPreferences(userId, 0);
    const visibilityWhere = this.buildNotificationTypeVisibilityWhere({
      systemNotificationsEnabled: prefs.systemNotificationsEnabled,
      documentStatusNotificationsEnabled:
        prefs.documentStatusNotificationsEnabled,
      signingApprovalNotificationsEnabled:
        prefs.signingApprovalNotificationsEnabled,
    });
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(visibilityWhere ?? {}),
    };

    const [data, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      data,
      metadata: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        unreadCount,
      },
    };
  }

  async markAsRead(id: number, userId: number) {
    const noti = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!noti) throw new NotFoundException(`Notification #${id} not found`);

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: number) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async deleteAllRead(userId: number) {
    return this.prisma.notification.deleteMany({
      where: { userId, isRead: true },
    });
  }

  async registerDeviceToken(
    userId: number,
    branchId: number,
    dto: {
      token: string;
      platform?: string;
      appVersion?: string;
      deviceName?: string;
    },
  ) {
    const token = dto?.token ?? '';
    const isExpoToken =
      token.startsWith('ExponentPushToken[') ||
      token.startsWith('ExpoPushToken[');
    if (!isExpoToken) {
      return { saved: false, reason: 'invalid_expo_token' };
    }
    if (isSqlServer()) {
      await this.prisma.user_device_tokens.upsert({
        where: {
          user_id_token: { user_id: userId, token: dto.token },
        },
        create: {
          user_id: userId,
          branch_id: branchId,
          token: dto.token,
          platform: dto.platform ?? null,
          app_version: dto.appVersion ?? null,
          device_name: dto.deviceName ?? null,
          is_active: true,
        },
        update: {
          branch_id: branchId,
          platform: dto.platform ?? null,
          app_version: dto.appVersion ?? null,
          device_name: dto.deviceName ?? null,
          is_active: true,
          last_seen_at: new Date(),
          updated_at: new Date(),
        },
      });
      return { saved: true };
    }
    await this.prisma.$executeRawUnsafe(
      `
      INSERT INTO user_device_tokens (user_id, branch_id, token, platform, app_version, device_name, is_active, last_seen_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
      ON CONFLICT (user_id, token)
      DO UPDATE SET
        branch_id = EXCLUDED.branch_id,
        platform = EXCLUDED.platform,
        app_version = EXCLUDED.app_version,
        device_name = EXCLUDED.device_name,
        is_active = TRUE,
        last_seen_at = NOW(),
        updated_at = NOW()
      `,
      userId,
      branchId,
      dto.token,
      dto.platform ?? null,
      dto.appVersion ?? null,
      dto.deviceName ?? null,
    );
    return { saved: true };
  }

  async unregisterDeviceToken(userId: number, token: string) {
    if (isSqlServer()) {
      await this.prisma.user_device_tokens.updateMany({
        where: { user_id: userId, token },
        data: { is_active: false, updated_at: new Date() },
      });
      return { removed: true };
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE user_device_tokens SET is_active = FALSE, updated_at = NOW() WHERE user_id = $1 AND token = $2`,
      userId,
      token,
    );
    return { removed: true };
  }

  async dispatchPushForUsers(userIds: number[]) {
    const distinctIds = [...new Set(userIds)].filter((x) => Number.isFinite(x));
    if (!distinctIds.length) return { sent: 0, users: 0 };

    const notifications = await this.prisma.notification.findMany({
      where: { userId: { in: distinctIds }, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: Math.min(300, distinctIds.length * 3),
    });
    if (!notifications.length) return { sent: 0, users: distinctIds.length };

    const rowsUnknown = await this.prisma.$queryRawUnsafe(
      `SELECT user_id as "userId", token FROM user_device_tokens WHERE is_active = TRUE AND user_id = ANY($1::int[])`,
      distinctIds,
    );
    const rows = rowsUnknown as Array<{ userId: number; token: string }>;
    if (!rows.length) return { sent: 0, users: distinctIds.length };

    const tokenByUser = new Map<number, string[]>();
    rows.forEach((r) => {
      if (!tokenByUser.has(r.userId)) tokenByUser.set(r.userId, []);
      tokenByUser.get(r.userId)!.push(r.token);
    });

    const messages: Array<{
      to: string;
      title: string;
      body: string;
      data?: any;
    }> = [];
    notifications.forEach((n) => {
      const tokens = tokenByUser.get(n.userId) ?? [];
      tokens.forEach((token) =>
        messages.push({
          to: token,
          title: n.title || 'E-Office',
          body: n.message || 'Bạn có thông báo mới',
          data: {
            notificationId: n.id,
            referenceType: n.referenceType,
            referenceId: n.referenceId,
            type: n.type,
          },
        }),
      );
    });
    if (!messages.length) return { sent: 0, users: distinctIds.length };

    try {
      const res = await fetch(this.expoPushUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messages.slice(0, 100)),
      });
      if (!res.ok) {
        const t = await res.text();
        this.logger.warn(`Push send failed: ${res.status} ${t}`);
      }
    } catch (e: any) {
      this.logger.warn(`Push send exception: ${e?.message ?? e}`);
    }
    return { sent: Math.min(messages.length, 100), users: distinctIds.length };
  }
}
