import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  404: 'NOTIFICATION_NOT_FOUND',
  429: 'RATE_LIMITED',
  503: 'UNREAD_COUNT_UNAVAILABLE',
};

/** 4 route thông báo mobile: giữ envelope lỗi, thêm `code` (mục 3.6), 429 kèm Retry-After. */
@Catch()
export class MobileNotificationsExceptionFilter extends HttpExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      const obj: Record<string, unknown> =
        typeof res === 'object' && res !== null
          ? { ...(res as Record<string, unknown>) }
          : { message: res };
      if (typeof obj.retryAfter === 'number') {
        host
          .switchToHttp()
          .getResponse<Response>()
          .setHeader('Retry-After', String(obj.retryAfter));
      }
      if (typeof obj.code !== 'string' && CODE_BY_STATUS[status]) {
        obj.code = CODE_BY_STATUS[status];
      }
      exception = new HttpException(obj, status);
    }
    super.catch(exception, host);
  }
}
