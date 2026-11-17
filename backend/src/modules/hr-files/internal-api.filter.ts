import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { HrFilesService } from './hr-files.service';

const DEFAULT_CODES: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  401: 'INVALID_TOKEN',
  403: 'IP_NOT_ALLOWED',
  404: 'FILE_NOT_FOUND',
  409: 'NOT_PORTAL_FILE',
  413: 'FILE_TOO_LARGE',
};
const INTERNAL_ERROR = 'Lỗi hệ thống Office, vui lòng thử lại.';

/** Lỗi API nội bộ theo hợp đồng với Portal: { error_code, detail }. */
@Catch()
export class InternalApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('InternalApi');

  constructor(private readonly hrFiles: HrFilesService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;

    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : exception,
      );
      res
        .status(500)
        .json({ error_code: 'INTERNAL_ERROR', detail: INTERNAL_ERROR });
      return;
    }

    const body = (exception as HttpException).getResponse();
    const obj = (
      typeof body === 'object' && body ? body : { message: body }
    ) as {
      code?: string;
      message?: string | string[];
    };
    let detail = Array.isArray(obj.message)
      ? `Dữ liệu không hợp lệ: ${obj.message.join('; ')}.`
      : String(obj.message ?? '');
    // Multer tự ném 413 "File too large" trước khi vào service
    if (status === 413 && !obj.code) {
      detail = `Tệp vượt quá dung lượng cho phép (${this.hrFiles.maxFileBytes() / 1024 / 1024} MB).`;
    }
    res.status(status).json({
      error_code: obj.code ?? DEFAULT_CODES[status] ?? 'VALIDATION_ERROR',
      detail,
    });
  }
}
