import { NestFactory } from '@nestjs/core';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './core/filters/http-exception.filter';
import { TransformInterceptor } from './core/interceptors/transform.interceptor';
import { BranchContextInterceptor } from './core/interceptors/branch-context.interceptor';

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

  // CORS
  app.enableCors();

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
  SwaggerModule.setup('api-docs', app, document);

  const port = process.env.PORT ?? 4000;
  await app.listen(port);
  console.log(`🚀 Server running at http://localhost:${port}/api/v1`);
  console.log(`📖 Swagger Docs: http://localhost:${port}/api-docs`);
}
bootstrap();
