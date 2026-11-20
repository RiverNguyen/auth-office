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

type GatewayToken = { token: string; platform: 'ios' | 'android' };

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

  async list(username: string, limit: number, cursor?: string) {
    const after = decodeCursor(cursor);
    const where: Prisma.NotificationWhereInput = {
      username,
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

    const docIds = this.documentIdsOf(page);
    const [confidentiality, pending] = await Promise.all([
      this.confidentialityOf(docIds),
      this.prisma.docApproval.findMany({
        where: {
          approverUsername: username,
          status: 'waiting',
          action: 'pending',
          documentId: { in: docIds },
        },
        select: {
          documentId: true,
          WorkflowStep: { select: { actionType: true } },
        },
      }),
    ]);
    const stepByDoc = new Map<number, string>(
      pending.map((p) => [p.documentId, String(p.WorkflowStep.actionType)]),
    );

    return {
      items: page.map((n) =>
        toMobileItem(
          n,
          n.referenceType === 'document' && n.referenceId != null
            ? stepByDoc.get(n.referenceId)
            : undefined,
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

  async unreadCounts(callerUsername: string, userIds: string[]) {
    this.consumeUnreadQuota(callerUsername);
    const ids = [...new Set(userIds)];
    this.logger.log(`unread-counts caller=${callerUsername} n=${ids.length}`);

    let users: Awaited<ReturnType<SupplierUsersRepository['findManyByIds']>>;
    try {
      users = await this.supplierUsers.findManyByIds(
        ids.filter((id) => /^\d+$/.test(id)).map(Number),
        true,
      );
    } catch {
      // Không trả 0 giả: app cần biết nguồn lỗi để bỏ badge (A6).
      throw new ServiceUnavailableException(
        'Không tra được người dùng Supplier',
      );
    }

    const usernames = [...users.values()].map((u) => u.username);
    const grouped = usernames.length
      ? await this.prisma.notification.groupBy({
          by: ['username'],
          where: { username: { in: usernames }, isRead: false },
          _count: { _all: true },
        })
      : [];
    const unreadByUsername = new Map(
      grouped.map((g) => [g.username, g._count._all]),
    );

    return {
      items: ids.map((id) => {
        const user = /^\d+$/.test(id) ? users.get(Number(id)) : undefined;
        return {
          user_id: id,
          unread: user ? (unreadByUsername.get(user.username) ?? 0) : 0,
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
  ): Promise<PushEnvelope | null> {
    try {
      const gatewayUrl = this.config.get<string>('PUSH_GATEWAY_URL')?.trim();
      const serviceKey = this.config
        .get<string>('PUSH_GATEWAY_SERVICE_KEY')
        ?.trim();
      if (!gatewayUrl || !serviceKey) return null;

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
          item: toMobileItem(n, undefined, doc.confidentiality),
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
      const userIdOf = (username: string) => {
        const u = supplier.get(username.toLowerCase());
        return u ? String(u.id) : null;
      };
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
        serviceKey,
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

  private async lookupTokens(
    gatewayUrl: string,
    serviceKey: string,
    userIds: string[],
  ): Promise<Map<string, GatewayToken[]> | null> {
    const res = await fetch(
      `${gatewayUrl.replace(/\/+$/, '')}/internal/device-tokens/lookup`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Key': serviceKey,
        },
        body: JSON.stringify({ user_ids: userIds }),
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      this.logger.warn(`device-tokens/lookup HTTP ${res.status}`);
      return null;
    }
    const body = (await res.json()) as {
      items?: unknown;
      data?: { items?: unknown };
    };
    const raw = Array.isArray(body.items) ? body.items : body.data?.items;
    if (!Array.isArray(raw)) return null;

    const map = new Map<string, GatewayToken[]>();
    for (const entry of raw as Array<{ user_id?: unknown; tokens?: unknown }>) {
      if (typeof entry?.user_id !== 'string' || !Array.isArray(entry.tokens))
        continue;
      const tokens = (entry.tokens as Array<Partial<GatewayToken>>).filter(
        (t): t is GatewayToken =>
          typeof t?.token === 'string' &&
          (t.platform === 'ios' || t.platform === 'android'),
      );
      if (tokens.length) map.set(entry.user_id, tokens);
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
        'Quá 60 request mỗi phút',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
