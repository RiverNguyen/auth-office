import { MobileNotificationsService } from './mobile-notifications.service';

const row = (id: number, username: string, mobileType: string | null) => ({
  id,
  username,
  title: `T${id}`,
  message: `M${id}`,
  referenceType: 'document',
  referenceId: 10,
  mobileType,
  isRead: false,
  createdAt: new Date('2026-11-12T01:00:00Z'),
});

function setup(gatewayItems: unknown, env = true) {
  const prisma = {
    notification: {
      findMany: jest.fn().mockResolvedValue([
        row(1, 'actor', 'document.pending_sign'), // người thao tác: bỏ
        row(2, 'signer', 'document.pending_sign'),
        row(3, 'creator', null), // status_changed cho người tạo: giữ
        row(4, 'someone', null), // status_changed cho người khác (ban hành): bỏ
        row(5, 'notoken', 'document.pending_review'),
      ]),
    },
    document: {
      findUnique: jest.fn().mockResolvedValue({
        createdByUsername: 'Creator',
        confidentiality: 'mat',
      }),
    },
  };
  const supplier = {
    findManyByUsernames: jest.fn().mockResolvedValue(
      new Map([
        ['signer', { id: 11, username: 'signer' }],
        ['creator', { id: 12, username: 'creator' }],
        ['notoken', { id: 13, username: 'notoken' }],
      ]),
    ),
  };
  const config = {
    get: (k: string) =>
      env
        ? (
            {
              LOGIN_URL: 'http://gw/',
            } as Record<string, string>
          )[k]
        : undefined,
  };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ items: gatewayItems }),
  }) as never;
  const svc = new MobileNotificationsService(
    prisma as never,
    supplier as never,
    config as never,
  );
  return { svc, supplier, prisma };
}

describe('MobileNotificationsService.buildPush', () => {
  it('builds A4 envelope for recipients with tokens only', async () => {
    const { svc } = setup([
      {
        user_id: '11',
        tokens: [
          {
            mobile_notification_token: 'ExponentPushToken[a]',
            platform: 'iOS',
          },
          {
            mobile_notification_token: 'ExponentPushToken[a]',
            platform: 'ios',
          }, // trùng: bỏ
          { mobile_notification_token: 'fcm-raw', platform: 'android' }, // sai định dạng: bỏ
          {
            mobile_notification_token: 'ExponentPushToken[c]',
            platform: 'web',
          },
        ],
      },
      {
        user_id: 12, // Gateway có thể trả số
        tokens: [
          { mobile_notification_token: 'ExponentPushToken[b]', platform: null },
        ],
      },
    ]);
    const push = await svc.buildPush(10, 'ACTOR', 0, 'mobile-token');
    expect(push?.v).toBe(1);
    expect(push?.notifications.map((n) => n.id)).toEqual(['2', '3']);
    expect(push?.notifications[0]).toMatchObject({
      source: 'boffice',
      type: 'document.pending_sign',
      url: '/system/signing/10',
      channel: 'approvals',
      title: 'Văn bản cần ký', // văn bản không công khai
      body: 'Bạn có văn bản mới cần xử lý.',
      actions: [],
      recipients: [
        {
          user_id: '11',
          tokens: [
            { token: 'ExponentPushToken[a]', platform: 'ios' },
            { token: 'ExponentPushToken[c]', platform: null },
          ],
        },
      ],
    });
    expect(push?.notifications[1].recipients[0]).toEqual({
      user_id: '12',
      tokens: [{ token: 'ExponentPushToken[b]', platform: null }],
    });
    const calls = (global.fetch as jest.Mock).mock.calls as Array<
      [string, { body: string; headers: Record<string, string> }]
    >;
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0];
    expect(url).toBe('http://gw/mobile/auth/notification-tokens');
    expect(init.headers.Authorization).toBe('Bearer mobile-token');
    expect(JSON.parse(init.body)).toEqual({ user_ids: ['11', '12', '13'] });
  });

  it('returns null when gateway not configured, fails, or no tokens', async () => {
    expect(
      await setup([], false).svc.buildPush(10, 'actor', 0, 'mobile-token'),
    ).toBeNull();
    expect(
      await setup([]).svc.buildPush(10, 'actor', 0, 'mobile-token'),
    ).toBeNull();
    const { svc } = setup([]);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('timeout'));
    expect(await svc.buildPush(10, 'actor', 0, 'mobile-token')).toBeNull();
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 401 });
    expect(await svc.buildPush(10, 'actor', 0, 'mobile-token')).toBeNull();
  });
});

describe('MobileNotificationsService.unreadCounts', () => {
  it('counts case-insensitively by Supplier username, keeps order, 0 for unknown', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ k: 'giang.nguyen', n: 143 }]),
    };
    const supplier = {
      findManyByIds: jest
        .fn()
        .mockResolvedValue(
          new Map([[501, { id: 501, username: 'Giang.Nguyen ' }]]),
        ),
    };
    const svc = new MobileNotificationsService(
      prisma as never,
      supplier as never,
      { get: () => undefined } as never,
    );
    expect(await svc.unreadCounts('caller', ['502', '501'])).toEqual({
      items: [
        { user_id: '502', unread: 0 },
        { user_id: '501', unread: 143 },
      ],
    });
    // tham số SQL là username đã trim + lowercase
    expect((prisma.$queryRaw.mock.calls[0] as unknown[]).slice(1)).toEqual([
      ['giang.nguyen'],
    ]);
  });

  it('503 with UNREAD_COUNT_UNAVAILABLE when Supplier lookup fails', async () => {
    const svc = new MobileNotificationsService(
      {} as never,
      { findManyByIds: jest.fn().mockRejectedValue(new Error('x')) } as never,
      { get: () => undefined } as never,
    );
    await expect(svc.unreadCounts('c', ['1'])).rejects.toMatchObject({
      status: 503,
      response: { code: 'UNREAD_COUNT_UNAVAILABLE' },
    });
  });
});
