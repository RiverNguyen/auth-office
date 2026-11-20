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
              PUSH_GATEWAY_URL: 'http://gw/',
              PUSH_GATEWAY_SERVICE_KEY: 'k',
            } as Record<string, string>
          )[k]
        : undefined,
  };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ items: gatewayItems }),
  }) as never;
  const svc = new MobileNotificationsService(
    prisma as never,
    supplier as never,
    config as never,
  );
  return { svc, supplier };
}

describe('MobileNotificationsService.buildPush', () => {
  it('builds A4 envelope for recipients with tokens only', async () => {
    const { svc } = setup([
      {
        user_id: '11',
        tokens: [{ token: 'ExponentPushToken[a]', platform: 'ios' }],
      },
      {
        user_id: '12',
        tokens: [{ token: 'ExponentPushToken[b]', platform: 'android' }],
      },
    ]);
    const push = await svc.buildPush(10, 'ACTOR', 0);
    expect(push?.v).toBe(1);
    expect(push?.notifications.map((n) => n.id)).toEqual(['2', '3']);
    expect(push?.notifications[0]).toMatchObject({
      source: 'boffice',
      type: 'document.pending_sign',
      url: '/system/signing/10',
      channel: 'approvals',
      body: 'Bạn có văn bản mới cần xử lý.', // văn bản không công khai
      recipients: [
        {
          user_id: '11',
          tokens: [{ token: 'ExponentPushToken[a]', platform: 'ios' }],
        },
      ],
    });
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0] as [
      string,
      { body: string },
    ];
    expect(url).toBe('http://gw/internal/device-tokens/lookup');
    expect(JSON.parse(init.body)).toEqual({ user_ids: ['11', '12', '13'] });
  });

  it('returns null when gateway not configured, fails, or no tokens', async () => {
    expect(await setup([], false).svc.buildPush(10, 'actor', 0)).toBeNull();
    expect(await setup([]).svc.buildPush(10, 'actor', 0)).toBeNull();
    const { svc } = setup([]);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('timeout'));
    expect(await svc.buildPush(10, 'actor', 0)).toBeNull();
  });
});
