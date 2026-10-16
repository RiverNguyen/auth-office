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

  it('skips a second check while one is running', async () => {
    (service as any).running = true;
    await expect((service as any).executeCheck('manual')).resolves.toBe(false);
    (service as any).running = false;
  });
});
