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
import { BravoEmployeeService } from '../sync/bravo-employee.service';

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
    private readonly bravoEmployees: BravoEmployeeService,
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
    username: string,
    channel:
      | 'email'
      | 'sms'
      | 'inApp'
      | 'typeSystem'
      | 'typeDocumentStatus'
      | 'typeSignApprove',
  ) {
    return `user:${username}:${channel}Enabled`;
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

  private async resolveBranchId(username: string, branchId: number) {
    if (Number.isFinite(branchId) && branchId > 0) {
      return branchId;
    }
    void username;
    return null;
  }

  async getUserNotificationPreferences(username: string, branchId: number) {
    const effectiveBranchId = await this.resolveBranchId(username, branchId);

    const keys = [
      this.prefKey(username, 'email'),
      this.prefKey(username, 'sms'),
      this.prefKey(username, 'inApp'),
      this.prefKey(username, 'typeSystem'),
      this.prefKey(username, 'typeDocumentStatus'),
      this.prefKey(username, 'typeSignApprove'),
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
        map.get(this.prefKey(username, 'email')),
        true,
      ),
      smsEnabled: this.parseBool(map.get(this.prefKey(username, 'sms')), false),
      inAppEnabled: this.parseBool(
        map.get(this.prefKey(username, 'inApp')),
        true,
      ),
      systemNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(username, 'typeSystem')),
        true,
      ),
      documentStatusNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(username, 'typeDocumentStatus')),
        true,
      ),
      signingApprovalNotificationsEnabled: this.parseBool(
        map.get(this.prefKey(username, 'typeSignApprove')),
        true,
      ),
    };
  }

  async updateUserNotificationPreferences(
    username: string,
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
    const effectiveBranchId = await this.resolveBranchId(username, branchId);
    if (!effectiveBranchId) {
      return this.getUserNotificationPreferences(username, branchId);
    }

    const updates: Array<[string, boolean | undefined]> = [
      [this.prefKey(username, 'email'), prefs.emailEnabled],
      [this.prefKey(username, 'sms'), prefs.smsEnabled],
      [this.prefKey(username, 'inApp'), prefs.inAppEnabled],
      [this.prefKey(username, 'typeSystem'), prefs.systemNotificationsEnabled],
      [
        this.prefKey(username, 'typeDocumentStatus'),
        prefs.documentStatusNotificationsEnabled,
      ],
      [
        this.prefKey(username, 'typeSignApprove'),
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

    return this.getUserNotificationPreferences(username, branchId);
  }

  async isStepArrivalInAppEnabled(username: string, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(username, branchId);
    return prefs.inAppEnabled;
  }

  async isStepArrivalSmsEnabled(username: string, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(username, branchId);
    return prefs.smsEnabled;
  }

  async isStepArrivalEmailEnabled(username: string, branchId: number) {
    const prefs = await this.getUserNotificationPreferences(username, branchId);
    return prefs.emailEnabled;
  }

  /**
   * Gửi email trình ký / luồng ký với template HTML chuẩn Bateco.
   */
  async dispatchSigningEmailForUsers(
    usernames: string[],
    branchId: number,
    baseParams: Omit<SigningEmailParams, 'recipientName'>,
  ) {
    try {
      const distinctIds = [...new Set(usernames)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.userRole.findMany({
        where: {
          username: { in: distinctIds },
          deletedAt: null,
          status: 'active',
        },
        select: {
          username: true,
          Role: { select: { code: true } },
        },
      });
      const bravoContacts =
        await this.bravoEmployees.findContactsByUsernames(distinctIds);

      for (const user of users) {
        const bravo = bravoContacts.get(user.username.toLowerCase());
        const email = bravo?.email?.trim() || null;
        if (!email) continue;
        if (user.Role?.code === 'ROLE_ADMIN') continue;
        const effectiveBranchId = branchId;
        const emailEnabled = await this.isStepArrivalEmailEnabled(
          user.username,
          effectiveBranchId,
        );
        if (!emailEnabled) continue;

        const { subject, html } = buildSigningEmail({
          recipientName:
            bravo?.fullName?.trim() || user.username || 'Anh/Chị',
          ...baseParams,
        });

        await this.mailer.sendMail(
          email,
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
    usernames: string[],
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
          usernames,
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
      const distinctIds = [...new Set(usernames)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.userRole.findMany({
        where: { username: { in: distinctIds }, deletedAt: null, status: 'active' },
        select: {
          username: true,
          Role: { select: { code: true } },
        },
      });
      const bravoContacts =
        await this.bravoEmployees.findContactsByUsernames(distinctIds);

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
        const bravo = bravoContacts.get(user.username.toLowerCase());
        const email = bravo?.email?.trim() || null;
        if (!email) continue;
        if (user.Role?.code === 'ROLE_ADMIN') continue;
        const emailEnabled = await this.isStepArrivalEmailEnabled(
          user.username,
          opts?.branchId ?? 0,
        );
        if (!emailEnabled) continue;
        const displayName =
          bravo?.fullName?.trim() || user.username || 'Anh/Chị';
        await this.mailer.sendMail(
          email,
          buildSystemEmailSubject('E-OFFICE', title),
          html.replace(
            'Xin chào,',
            `Xin chào <strong>${displayName}</strong>,`,
          ),
          opts?.branchId,
        );
      }
    } catch (error) {
      this.logger.error(`Failed to dispatch email: ${(error as Error).message}`);
    }
  }

  /**
   * Gửi SMS cho danh sách User
   */
  async dispatchSmsForUsers(usernames: string[], title: string, message: string) {
    try {
      const distinctIds = [...new Set(usernames)].filter((id) => !!id);
      if (distinctIds.length === 0) return;

      const users = await this.prisma.userRole.findMany({
        where: { username: { in: distinctIds }, deletedAt: null, status: 'active' },
        select: { username: true },
      });

      for (const user of users) {
        // phone no longer on UserRole
        const phone: string | null = null;
        if (!phone) continue;
        const smsEnabled = await this.isStepArrivalSmsEnabled(
          user.username,
          0,
        );
        if (smsEnabled) {
          await this.sms.sendSms(phone, `${title}: ${message}`);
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
        username VARCHAR(50) NOT NULL,
        branch_id INTEGER NOT NULL,
        token VARCHAR(255) NOT NULL,
        platform VARCHAR(20),
        app_version VARCHAR(50),
        device_name VARCHAR(120),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (username, token)
      )
    `);
  }

  async findAll(username: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const prefs = await this.getUserNotificationPreferences(username, 0);
    const visibilityWhere = this.buildNotificationTypeVisibilityWhere({
      systemNotificationsEnabled: prefs.systemNotificationsEnabled,
      documentStatusNotificationsEnabled:
        prefs.documentStatusNotificationsEnabled,
      signingApprovalNotificationsEnabled:
        prefs.signingApprovalNotificationsEnabled,
    });
    const where: Prisma.NotificationWhereInput = {
      username,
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
      this.prisma.notification.count({ where: { username, isRead: false } }),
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

  async markAsRead(id: number, username: string) {
    const noti = await this.prisma.notification.findFirst({
      where: { id, username },
    });
    if (!noti) throw new NotFoundException(`Notification #${id} not found`);

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(username: string) {
    return this.prisma.notification.updateMany({
      where: { username, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async deleteAllRead(username: string) {
    return this.prisma.notification.deleteMany({
      where: { username, isRead: true },
    });
  }

  async registerDeviceToken(
    username: string,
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
          username_token: { username, token: dto.token },
        },
        create: {
          username,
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
      INSERT INTO user_device_tokens (username, branch_id, token, platform, app_version, device_name, is_active, last_seen_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
      ON CONFLICT (username, token)
      DO UPDATE SET
        branch_id = EXCLUDED.branch_id,
        platform = EXCLUDED.platform,
        app_version = EXCLUDED.app_version,
        device_name = EXCLUDED.device_name,
        is_active = TRUE,
        last_seen_at = NOW(),
        updated_at = NOW()
      `,
      username,
      branchId,
      dto.token,
      dto.platform ?? null,
      dto.appVersion ?? null,
      dto.deviceName ?? null,
    );
    return { saved: true };
  }

  async unregisterDeviceToken(username: string, token: string) {
    if (isSqlServer()) {
      await this.prisma.user_device_tokens.updateMany({
        where: { username, token },
        data: { is_active: false, updated_at: new Date() },
      });
      return { removed: true };
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE user_device_tokens SET is_active = FALSE, updated_at = NOW() WHERE username = $1 AND token = $2`,
      username,
      token,
    );
    return { removed: true };
  }

  async dispatchPushForUsers(usernames: string[]) {
    const distinctIds = [...new Set(usernames)].filter((x) => typeof x === "string" && x.trim().length > 0);
    if (!distinctIds.length) return { sent: 0, users: 0 };

    const notifications = await this.prisma.notification.findMany({
      where: { username: { in: distinctIds }, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: Math.min(300, distinctIds.length * 3),
    });
    if (!notifications.length) return { sent: 0, users: distinctIds.length };

    const rowsUnknown = await this.prisma.$queryRawUnsafe(
      `SELECT username, token FROM user_device_tokens WHERE is_active = TRUE AND username = ANY($1::text[])`,
      distinctIds,
    );
    const rows = rowsUnknown as Array<{ username: string; token: string }>;
    if (!rows.length) return { sent: 0, users: distinctIds.length };

    const tokenByUser = new Map<string, string[]>();
    rows.forEach((r) => {
      if (!tokenByUser.has(r.username)) tokenByUser.set(r.username, []);
      tokenByUser.get(r.username)!.push(r.token);
    });

    const messages: Array<{
      to: string;
      title: string;
      body: string;
      data?: any;
    }> = [];
    notifications.forEach((n) => {
      const tokens = tokenByUser.get(n.username) ?? [];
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
