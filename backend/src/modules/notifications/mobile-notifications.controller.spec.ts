import {
  Controller,
  INestApplication,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { MobilePush } from './mobile-push.interceptor';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { MobileNotificationsController } from './mobile-notifications.controller';
import { MobileNotificationsService } from './mobile-notifications.service';
import { NotificationsService } from './notifications.service';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter';

@Controller('approvals')
class PushRouteStub {
  @Post(':documentId/approve')
  @MobilePush()
  approve() {
    return {};
  }
}

describe('MobileNotificationsController errors (mục 3.6)', () => {
  let app: INestApplication;
  const service = { unreadCounts: jest.fn(), list: jest.fn() };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [MobileNotificationsController, PushRouteStub],
      providers: [
        { provide: MobileNotificationsService, useValue: service },
        { provide: NotificationsService, useValue: { markAsRead: jest.fn() } },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { sub: 'me' };
      next();
    });
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });
  afterAll(() => app.close());

  it('builds Swagger document (startup crashes otherwise)', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(Object.keys(doc.paths)).toContain('/mobile/notifications');
  });

  it.each([
    [{ user_ids: [] }],
    [{ user_ids: ['501', '501'] }],
    [{ user_ids: ['0'] }],
    [{ user_ids: ['abc'] }],
    [{ user_ids: '501' }],
    [{}],
  ])('400 VALIDATION_ERROR for %j', async (body) => {
    const res = await request(app.getHttpServer())
      .post('/mobile/notifications/unread-counts')
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      data: null,
      code: 'VALIDATION_ERROR',
    });
  });

  it('404 NOTIFICATION_NOT_FOUND for malformed id', async () => {
    const res = await request(app.getHttpServer()).put(
      '/mobile/notifications/abc/read',
    );
    expect(res.status).toBe(404);
    expect((res.body as { code?: string }).code).toBe('NOTIFICATION_NOT_FOUND');
  });

  it('429 RATE_LIMITED with Retry-After', async () => {
    const real = new MobileNotificationsService(
      {} as never,
      {} as never,
      {} as never,
    );
    for (let i = 0; i < 60; i++) {
      try {
        await real.unreadCounts('me', []);
      } catch {
        /* quota consumed; Supplier mock missing */
      }
    }
    service.unreadCounts.mockImplementation((c: string, ids: string[]) =>
      real.unreadCounts(c, ids),
    );
    const res = await request(app.getHttpServer())
      .post('/mobile/notifications/unread-counts')
      .send({ user_ids: ['501'] });
    expect(res.status).toBe(429);
    expect((res.body as { code?: string }).code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});
