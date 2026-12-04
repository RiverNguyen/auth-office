import { NestFactory } from '@nestjs/core';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join, posix } from 'path';
import { json, urlencoded } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './core/filters/http-exception.filter';
import { TransformInterceptor } from './core/interceptors/transform.interceptor';
import { BranchContextInterceptor } from './core/interceptors/branch-context.interceptor';
import { MobileAccessService } from './modules/auth/mobile-access.service';
import { AuthService } from './modules/auth/auth.service';

// Fix BigInt serialization
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  app.use(json({ limit: '100mb' }));
  app.use(urlencoded({ limit: '100mb', extended: true }));

  const mobileAccess = app.get(MobileAccessService);
  app.use((req, res, next) => {
    void mobileAccess.handle(req, res, next);
  });

  // CORS
  app.enableCors();

  // File trong /uploads (văn bản, bản đã ký, chữ ký) bắt buộc đăng nhập:
  // Bearer hoặc cookie access_token (web cùng origin), hoặc phiên mobile qua /api/mobile/uploads/*.
  // Riêng file OnlyOffice tải server-to-server (không có cookie, key ngẫu nhiên) để mở.
  const auth = app.get(AuthService);
  const publicUploadDirs = ['/office-drafts/', '/office-templates/'];
  app.use('/uploads', (req: Request, res: Response, next: NextFunction) => {
    const r = req as Request & { mobileAdapted?: boolean; user?: unknown };
    if (r.mobileAdapted && r.user) return next();
    let safePath = '';
    try {
      // Chuẩn hoá trước khi so tiền tố: chặn /office-drafts/../documents/x.pdf
      safePath = posix.normalize(decodeURIComponent(req.path));
    } catch {
      return res.status(400).end();
    }
    if (publicUploadDirs.some((dir) => safePath.startsWith(dir))) return next();
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ')
      ? header.slice(7).trim()
      : auth.readSessionTokens(req).accessToken;
    const deny = () =>
      res
        .status(401)
        .json({ statusCode: 401, message: 'Vui lòng đăng nhập để tải file' });
    if (!token) return deny();
    auth.authenticateAccessToken(token).then(() => next(), deny);
  });

  // Serve uploaded files statically. CORS must be enabled before this so PDF.js
  // can fetch converted PDFs from the frontend dev origin.
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });
  app.useStaticAssets(join(process.cwd(), 'public'), { prefix: '/public/' });

  // Global prefix — SSO callback nằm ngoài /api/v1
  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'sso/callback', method: RequestMethod.GET }],
  });

  // Global exception filter — uniform error response
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global interceptors (order matters: BranchContext wraps outer, Transform wraps inner)
  app.useGlobalInterceptors(
    new BranchContextInterceptor(),
    new TransformInterceptor(),
  );

  // Global ValidationPipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('E-Office Bateco API')
    .setDescription(
      [
        'Hệ thống Quản lý và Ký số Văn bản Doanh nghiệp.',
        '',
        '`GET /sso/callback` nằm ngoài prefix `/api/v1`.',
        '',
        '## Mobile API (React Native)',
        '',
        'Các API nghiệp vụ cho mobile đổi prefix `/api/` → `/api/mobile/`.',
        'Ví dụ: `/api/v1/documents` → `/api/mobile/v1/documents`. Request/response giống bản web.',
        '',
        'Nhóm auth chỉ dùng mobile với:',
        '- `/api/mobile/v1/auth/profile` (get-information)',
        '- `/api/mobile/v1/auth/my-permissions` (permissions)',
        '- `/api/v1/roles` → `/api/mobile/v1/roles`',
        '',
        'Login / refresh / logout / 2FA / đổi mật khẩu: gọi **Auth Gateway** trực tiếp (không qua `/api/mobile/`).',
        '',
        '### Auth header',
        '',
        '- `Authorization: Bearer <MOBILE_ACCESS_TOKEN>`',
        '- Scheme: **MobileBearerAuth**',
        '- Cookie JWT web **không** hợp lệ dưới `/api/mobile/`',
        '- RBAC giống web',
        '',
        '### Lỗi mobile `{ "error": "...", "code": "..." }`',
        '',
        '| HTTP | code | Ý nghĩa | RN xử lý |',
        '| --- | --- | --- | --- |',
        '| 401 | `MOBILE_TOKEN_MISSING` | Thiếu Bearer | Relogin |',
        '| 401 | `MOBILE_TOKEN_INVALID` | Token sai | Relogin |',
        '| 401 | `MOBILE_TOKEN_EXPIRED` | Access hết hạn | Refresh Gateway rồi retry |',
        '| 401 | `MOBILE_SESSION_REVOKED` | Session bị thu hồi | Xóa token, relogin |',
        '| 403 | `MOBILE_APP_NOT_ALLOWED` | Không vào được Portal / bị khóa | Ẩn module Portal |',
        '| 403 | `TOKEN_APP_MISMATCH` | Session thiếu quyền Portal | Ẩn module Portal |',
        '| 503 | `MOBILE_APP_SESSION_UNAVAILABLE` | Phiên Portal chưa sẵn sàng | Gọi Gateway retry app portal |',
        '',
        'JSON thành công bọc trong `ApiEnvelope`: `{ statusCode, message, data, metadata? }`.',
        'Ngoài envelope: `/sso/callback`, callback ONLYOFFICE, và response file (Excel, ZIP, ảnh).',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    })
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'MOBILE_ACCESS_TOKEN',
        description:
          'Token mobile từ Auth Gateway. Dùng với prefix `/api/mobile/`. Cookie JWT web không hợp lệ.',
      },
      'MobileBearerAuth',
    )
    .addCookieAuth('refresh_token', {
      type: 'apiKey',
      in: 'cookie',
      name: 'refresh_token',
      description:
        'HttpOnly. Chỉ POST /api/v1/auth/refresh đọc cookie này. Không gửi trong body.',
    })
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ApiEnvelope = {
    type: 'object',
    required: ['statusCode', 'message', 'data'],
    properties: {
      statusCode: { type: 'number', example: 200 },
      message: { type: 'string', example: 'Thành công' },
      data: { nullable: true },
      metadata: { type: 'object', additionalProperties: true },
    },
  };
  // App gọi /api/mobile/v1/notifications*; handler thật ở /api/v1/mobile/notifications* (rewrite).
  for (const path of Object.keys(document.paths)) {
    if (path.startsWith('/api/v1/mobile/notifications')) {
      document.paths[path.replace('/api/v1/mobile/', '/api/mobile/v1/')] =
        document.paths[path];
      delete document.paths[path];
    }
  }
  SwaggerModule.setup('api-docs', app, document);

  const port = process.env.PORT ?? 4000;
  await app.listen(port);
  console.log(`🚀 Server running at http://localhost:${port}/api/v1`);
  console.log(`📖 Swagger Docs: http://localhost:${port}/api-docs`);
}
bootstrap();
