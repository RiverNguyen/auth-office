import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Notification, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SupplierUsersRepository } from '../sync/supplier-users.repository';
import {
  decodeCursor,
  DOCUMENT_REF_TYPES,
  encodeCursor,
  toMobileChannel,
  toMobileItem,
} from './mobile-notification.mapper';

const UNREAD_LIMIT_PER_MIN = 60;
const PUSH_MAX_NOTIFICATIONS = 20;
const PUSH_MAX_RECIPIENTS = 200;
const PUSH_MAX_TOKENS = 500;
const GATEWAY_TIMEOUT_MS = 2000;

const EXPO_TOKEN_RE = /^ExponentPushToken\[[^\]]+\]$/;
// dbo.users.id là INT: id lớn hơn chắc chắn không có user (tránh tràn tham số SQL).
const SUPPLIER_ID_MAX = 2_147_483_647;

type GatewayToken = { token: string; platform: 'ios' | 'android' | null };

export type PushEnvelope = {
  v: 1;
  notifications: Array<{
    id: string;
    source: 'boffice';
    type: string;
    title: string;
    body: string;
    url: string | null;
    channel: string;
    created_at: string;
    actions: never[];
    recipients: Array<{ user_id: string; tokens: GatewayToken[] }>;
  }>;
};

@Injectable()
export class MobileNotificationsService {
  private readonly logger = new Logger(MobileNotificationsService.name);
  // shortcut: đếm giới hạn trong bộ nhớ từng process; chạy nhiều instance thì chuyển sang Redis.
  private readonly unreadWindows = new Map<
    string,
    { start: number; count: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly supplierUsers: SupplierUsersRepository,
    private readonly config: ConfigService,
  ) {}

  async list(
    username: string,
    limit: number,
    cursor?: string,
    unreadOnly = false,
  ) {
    const after = decodeCursor(cursor);
    const where: Prisma.NotificationWhereInput = {
      username,
      ...(unreadOnly ? { isRead: false } : {}),
      ...(after
        ? {
            OR: [
              { createdAt: { lt: after.t } },
              { createdAt: after.t, id: { lt: after.i } },
            ],
          }
        : {}),
    };

    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      this.prisma.notification.count({ where: { username, isRead: false } }),
    ]);
    const page = rows.slice(0, limit);

    const confidentiality = await this.confidentialityOf(
      this.documentIdsOf(page),
    );

    return {
      items: page.map((n) =>
        toMobileItem(
          n,
          n.referenceId != null
            ? confidentiality.get(n.referenceId)
            : undefined,
        ),
      ),
      next_cursor:
        rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
      unread,
    };
  }

  /** `userIds` đã qua DTO: 1–100, không trùng, đúng ^[1-9]\d{0,17}$. */
  async unreadCounts(callerUsername: string, userIds: string[]) {
    this.consumeUnreadQuota(callerUsername);
    this.logger.log(
      `unread-counts caller=${callerUsername} n=${userIds.length}`,
    );

    let users: Awaited<ReturnType<SupplierUsersRepository['findManyByIds']>>;
    try {
      users = await this.supplierUsers.findManyByIds(
        userIds.map(Number).filter((id) => id <= SUPPLIER_ID_MAX),
        true,
      );
    } catch {
      // Không trả 0 giả: app cần biết nguồn lỗi để bỏ badge.
      throw new ServiceUnavailableException({
        message: 'Không tra được người dùng Supplier',
        code: 'UNREAD_COUNT_UNAVAILABLE',
      });
    }

    // notifications.username là username local B-Office, có thể khác hoa/thường hoặc khoảng trắng
    // so với dbo.users.username → so khớp không phân biệt hoa thường (nguyên nhân unread-counts = 0).
    const keyOf = (u: string) => u.trim().toLowerCase();
    const keys = [
      ...new Set([...users.values()].map((u) => keyOf(u.username))),
    ];
    const grouped = keys.length
      ? await this.prisma.$queryRaw<Array<{ k: string; n: number }>>`
          SELECT LOWER(TRIM(username)) AS k, COUNT(*)::int AS n
          FROM notifications
          WHERE is_read = false AND LOWER(TRIM(username)) = ANY(${keys})
          GROUP BY 1`
      : [];
    const unreadByKey = new Map(grouped.map((g) => [g.k, Number(g.n)]));

    return {
      items: userIds.map((id) => {
        const user = users.get(Number(id));
        return {
          user_id: id,
          unread: user ? (unreadByKey.get(keyOf(user.username)) ?? 0) : 0,
        };
      }),
    };
  }

  /** Mốc id trước khi chạy route nghiệp vụ, để lấy đúng thông báo route đó vừa tạo. */
  async lastNotificationId(): Promise<number> {
    const agg = await this.prisma.notification.aggregate({
      _max: { id: true },
    });
    return agg._max.id ?? 0;
  }

  /**
   * Khoá push (A4) cho thông báo văn bản `documentId` tạo sau `sinceId`.
   * Mọi lỗi (Supplier, Gateway, quá giới hạn) trả null: push không được làm hỏng nghiệp vụ.
   */
  async buildPush(
    documentId: number,
    actorUsername: string,
    sinceId: number,
    gatewayToken: string,
  ): Promise<PushEnvelope | null> {
    try {
      const gatewayUrl = this.config
        .get<string>('LOGIN_URL')
        ?.trim()
        .replace(/\/+$/, '');
      if (!gatewayUrl || !gatewayToken) return null;

      const [rows, doc] = await Promise.all([
        this.prisma.notification.findMany({
          where: {
            id: { gt: sinceId },
            referenceType: 'document',
            referenceId: documentId,
          },
          orderBy: { id: 'asc' },
          take: 500,
        }),
        this.prisma.document.findUnique({
          where: { id: documentId },
          select: { createdByUsername: true, confidentiality: true },
        }),
      ]);
      if (!doc) return null;

      const actor = actorUsername.toLowerCase();
      const creator = String(doc.createdByUsername ?? '').toLowerCase();
      const items = rows
        .filter((n) => n.username.toLowerCase() !== actor)
        .map((n) => ({
          row: n,
          item: toMobileItem(n, doc.confidentiality),
        }))
        // A3: status_changed chỉ gửi người tạo văn bản (thông báo ban hành cho cả công ty không push).
        .filter(
          ({ row, item }) =>
            item.type !== 'system.announcement' &&
            (item.type !== 'document.status_changed' ||
              row.username.toLowerCase() === creator),
        );
      if (!items.length) return null;

      const supplier = await this.supplierUsers.findManyByUsernames(
        items.map(({ row }) => row.username),
      );
      // Khớp như unread-counts: bỏ khoảng trắng + không phân biệt hoa thường.
      const idByKey = new Map(
        [...supplier.values()].map((u) => [
          u.username.trim().toLowerCase(),
          String(u.id),
        ]),
      );
      const userIdOf = (username: string) =>
        idByKey.get(username.trim().toLowerCase()) ?? null;
      const userIds = [
        ...new Set(
          items
            .map(({ row }) => userIdOf(row.username))
            .filter((id): id is string => !!id),
        ),
      ];
      if (!userIds.length || userIds.length > PUSH_MAX_RECIPIENTS) return null;

      const tokensByUser = await this.lookupTokens(
        gatewayUrl,
        gatewayToken,
        userIds,
      );
      if (!tokensByUser) return null;

      const notifications: PushEnvelope['notifications'] = [];
      let totalTokens = 0;
      for (const { row, item } of items) {
        const userId = userIdOf(row.username);
        const tokens = userId ? tokensByUser.get(userId) : undefined;
        if (!userId || !tokens?.length) continue;
        totalTokens += tokens.length;
        notifications.push({
          id: item.id,
          source: item.source,
          type: item.type,
          title: item.title,
          body: item.body,
          url: item.url,
          channel: toMobileChannel(item.type),
          created_at: item.created_at,
          actions: [],
          recipients: [{ user_id: userId, tokens }],
        });
      }
      if (!notifications.length) return null;
      if (
        notifications.length > PUSH_MAX_NOTIFICATIONS ||
        totalTokens > PUSH_MAX_TOKENS
      ) {
        return null;
      }
      return { v: 1, notifications };
    } catch (err) {
      this.logger.warn(
        `buildPush(${documentId}) failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  private async postTokens(base: string, token: string, userIds: string[]) {
    return fetch(`${base}/mobile/auth/notification-tokens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ user_ids: userIds }),
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    }).catch((err: unknown) => {
      this.logger.warn(
        `notification-tokens failed (${err instanceof Error ? err.name : 'error'}) ids=${userIds.length}`,
      );
      return null;
    });
  }

  /**
   * Gateway: POST {LOGIN_URL}/mobile/auth/notification-tokens (mục 3.5), gọi 1 lần, không thử lại.
   * Lỗi HTTP/timeout/JSON sai → null (bỏ khoá push), log warn chỉ status và số id, không log token.
   */
  private async lookupTokens(
    gatewayUrl: string,
    gatewayToken: string,
    userIds: string[],
  ): Promise<Map<string, GatewayToken[]> | null> {
    const res = await this.postTokens(gatewayUrl, gatewayToken, userIds);
    if (!res) return null;
    if (!res.ok) {
      this.logger.warn(
        `notification-tokens HTTP ${res.status} ids=${userIds.length}`,
      );
      return null;
    }
    const body = (await res.json().catch(() => null)) as {
      items?: unknown;
    } | null;
    if (!Array.isArray(body?.items)) {
      this.logger.warn(
        `notification-tokens invalid JSON ids=${userIds.length}`,
      );
      return null;
    }

    const map = new Map<string, GatewayToken[]>();
    for (const entry of body.items as Array<{
      user_id?: unknown;
      tokens?: unknown;
    }>) {
      const userId = entry?.user_id;
      if (
        (typeof userId !== 'string' && typeof userId !== 'number') ||
        !Array.isArray(entry.tokens)
      )
        continue;
      const seen = new Set<string>();
      const tokens: GatewayToken[] = [];
      for (const t of entry.tokens as Array<{
        mobile_notification_token?: unknown;
        platform?: unknown;
      }>) {
        const token = t?.mobile_notification_token;
        if (typeof token !== 'string' || !EXPO_TOKEN_RE.test(token)) continue;
        if (seen.has(token)) continue;
        seen.add(token);
        const p =
          typeof t.platform === 'string' ? t.platform.toLowerCase() : null;
        tokens.push({
          token,
          platform: p === 'ios' || p === 'android' ? p : null,
        });
      }
      if (tokens.length) map.set(String(userId), tokens);
    }
    return map;
  }

  private documentIdsOf(rows: Notification[]) {
    return [
      ...new Set(
        rows
          .filter(
            (n) =>
              n.referenceType != null &&
              DOCUMENT_REF_TYPES.has(n.referenceType) &&
              n.referenceId != null,
          )
          .map((n) => n.referenceId!),
      ),
    ];
  }

  private async confidentialityOf(docIds: number[]) {
    if (!docIds.length) return new Map<number, string>();
    const docs = await this.prisma.document.findMany({
      where: { id: { in: docIds } },
      select: { id: true, confidentiality: true },
    });
    return new Map(docs.map((d) => [d.id, d.confidentiality]));
  }

  private consumeUnreadQuota(caller: string) {
    const now = Date.now();
    const win = this.unreadWindows.get(caller);
    if (!win || now - win.start >= 60_000) {
      this.unreadWindows.set(caller, { start: now, count: 1 });
      return;
    }
    if (++win.count > UNREAD_LIMIT_PER_MIN) {
      throw new HttpException(
        {
          message: 'Quá 60 request mỗi phút',
          code: 'RATE_LIMITED',
          retryAfter: Math.ceil((win.start + 60_000 - now) / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
