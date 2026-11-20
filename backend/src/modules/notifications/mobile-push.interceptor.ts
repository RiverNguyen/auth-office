import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { mergeMap, Observable } from 'rxjs';
import { MobileNotificationsService } from './mobile-notifications.service';

class PushTokenDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  token!: string;
  @ApiProperty({ enum: ['ios', 'android'] })
  platform!: string;
}

class PushRecipientDto {
  @ApiProperty({ example: '123', description: 'id user Bateco Supplier' })
  user_id!: string;
  @ApiProperty({ type: [PushTokenDto] })
  tokens!: PushTokenDto[];
}

class PushNotificationDto {
  @ApiProperty({
    example: '9876',
    description: 'Trùng id trong danh sách thông báo',
  })
  id!: string;
  @ApiProperty({ example: 'boffice' })
  source!: string;
  @ApiProperty({
    enum: [
      'document.pending_sign',
      'document.pending_review',
      'document.sent_back',
      'document.status_changed',
    ],
  })
  type!: string;
  @ApiProperty({ maxLength: 100 })
  title!: string;
  @ApiProperty({ maxLength: 240 })
  body!: string;
  @ApiProperty({ nullable: true, example: '/system/signing/5521' })
  url!: string | null;
  @ApiPropertyOptional({ enum: ['approvals', 'requests', 'default'] })
  channel?: string;
  @ApiProperty({ example: '2026-11-12T09:30:00+07:00' })
  created_at!: string;
  @ApiProperty({ type: [PushRecipientDto] })
  recipients!: PushRecipientDto[];
}

export class PushEnvelopeDto {
  @ApiProperty({ example: 1 })
  v!: number;
  @ApiProperty({ type: [PushNotificationDto], minItems: 1, maxItems: 20 })
  notifications!: PushNotificationDto[];
}

/**
 * Gọi từ app (/api/mobile/...): sau khi route nghiệp vụ thành công, thêm khoá `push` (A4) ở gốc body,
 * cạnh `data`. Route cần tham số `:documentId`. Không có thông báo/token thì không có khoá push.
 */
@Injectable()
export class MobilePushInterceptor implements NestInterceptor {
  constructor(private readonly mobile: MobileNotificationsService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<
      Request & { mobileAdapted?: boolean; user?: { sub?: string } }
    >();
    const documentId = Number(req.params?.documentId);
    const actor = req.user?.sub;
    if (!req.mobileAdapted || !actor || !Number.isInteger(documentId)) {
      return next.handle();
    }

    const sinceId = await this.mobile.lastNotificationId().catch(() => null);
    if (sinceId == null) return next.handle();

    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        const push = await this.mobile.buildPush(documentId, actor, sinceId);
        if (!push) return result;
        http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
        return result !== null && typeof result === 'object' && 'data' in result
          ? { ...result, push }
          : { data: result, push };
      }),
    );
  }
}

/** Gắn khoá push cho route nghiệp vụ văn bản khi gọi từ app. */
export const MobilePush = () =>
  applyDecorators(
    UseInterceptors(MobilePushInterceptor),
    ApiExtraModels(PushEnvelopeDto),
    ApiResponse({
      status: 201,
      description:
        'Gọi qua /api/mobile/...: body có thể kèm khoá `push` (PushEnvelope) cạnh `data`, header Cache-Control: no-store.',
      schema: {
        properties: {
          statusCode: { type: 'number' },
          message: { type: 'string' },
          data: { type: 'object' },
          push: { $ref: getSchemaPath(PushEnvelopeDto) },
        },
      },
    }),
  );
