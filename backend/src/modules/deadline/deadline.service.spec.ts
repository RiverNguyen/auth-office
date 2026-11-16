import { DeadlineService } from './deadline.service';

describe('DeadlineService status', () => {
  const service = new DeadlineService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

  it('reports idle until a check has run', () => {
    expect(service.getStatus()).toEqual({
      scheduled: true,
      running: false,
      lastRunAt: null,
      lastError: null,
      reminderHours: 2,
      cronInterval: 'EVERY_30_MINUTES',
    });
  });

  it('emails each recipient once per approaching deadline across cron runs', async () => {
    const notifications: Array<{ username: string; referenceId: number; createdAt: Date }> = [];
    const prisma = {
      docApproval: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 7,
            approverUsername: 'approver',
            deadline: new Date(Date.now() + 60 * 60 * 1000),
            Document: {
              id: 1,
              title: 'VB',
              documentNumber: 'VB-1',
              branchId: 1,
              createdByUsername: 'creator',
            },
            WorkflowStep: { stepName: 'Duyệt' },
          },
        ]),
      },
      userRole: { findMany: jest.fn().mockResolvedValue([]) },
      notification: {
        findFirst: jest.fn(({ where }) =>
          Promise.resolve(
            notifications.find(
              (n) =>
                n.username === where.username &&
                n.referenceId === where.referenceId &&
                n.createdAt > where.createdAt.gt,
            ) ?? null,
          ),
        ),
        create: jest.fn(({ data }) => {
          notifications.push({ ...data, createdAt: new Date() });
          return Promise.resolve(data);
        }),
      },
    };
    const mailer = { sendMail: jest.fn().mockResolvedValue(true) };
    const bravo = {
      findContactsByUsernames: jest.fn().mockResolvedValue(
        new Map([
          ['approver', { email: 'approver@bateco.com.vn', fullName: 'A' }],
          ['creator', { email: 'creator@bateco.com.vn', fullName: 'C' }],
        ]),
      ),
    };
    const svc = new DeadlineService(prisma as any, mailer as any, {} as any, bravo as any);

    await (svc as any).sendReminders();
    await (svc as any).sendReminders();

    expect(mailer.sendMail).toHaveBeenCalledTimes(2); // approver + creator, lần chạy 2 không gửi lại
    expect(notifications).toHaveLength(2);
  });

  it('skips a second check while one is running', async () => {
    (service as any).running = true;
    await expect((service as any).executeCheck('manual')).resolves.toBe(false);
    (service as any).running = false;
  });
});
