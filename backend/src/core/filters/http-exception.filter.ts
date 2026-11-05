import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Lỗi hệ thống, vui lòng thử lại';
    let code: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, any>;
        message = resObj.message ?? resObj.error ?? 'Lỗi không xác định';
        if (typeof resObj.code === 'string') code = resObj.code;
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    if (response.headersSent) {
      return;
    }

    response.status(status).json({
      statusCode: status,
      message,
      ...(code ? { code } : {}),
      data: null,
    });
  }
}
