import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  statusCode: number;
  message: string;
  data: T;
  metadata?: Record<string, any>;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const httpCtx = context.switchToHttp();
    const request = httpCtx.getRequest();
    const response = httpCtx.getResponse();
    const originalUrl = String(request?.originalUrl ?? request?.url ?? '');

    if (
      /\/sso\/callback$/i.test(originalUrl) ||
      /\/office-template\/callback$/i.test(originalUrl) ||
      /\/office-draft\/[^/]+\/callback$/i.test(originalUrl) ||
      // API nội bộ cho Portal trả JSON trần theo hợp đồng, không bọc { statusCode, data }
      /\/api\/v1\/internal\//i.test(originalUrl) ||
      // Push Guide v5 A7/A8: body trần { items, next_cursor, unread } / { items }
      /\/api\/v1\/mobile\/notifications/i.test(originalUrl)
    ) {
      return next.handle() as any;
    }

    return next.handle().pipe(
      map((data) => {
        // ZIP/stream đã ghi thẳng vào res (vd. hr-files/zip, signatures download-all)
        if (response.headersSent || data instanceof StreamableFile) {
          return data as any;
        }

        // Recursive function to handle BigInt serialization
        const cleanData = (obj: any): any => {
          if (obj === null || obj === undefined) return obj;
          if (typeof obj === 'bigint') return Number(obj);
          if (obj instanceof Date) return obj;
          if (Array.isArray(obj)) return obj.map(cleanData);
          if (typeof obj === 'object') {
            const newObj: any = {};
            for (const key in obj) {
              if (Object.prototype.hasOwnProperty.call(obj, key)) {
                newObj[key] = cleanData(obj[key]);
              }
            }
            return newObj;
          }
          return obj;
        };

        const processedData = cleanData(data);

        // The service already returns { message, data, metadata? }
        if (
          processedData &&
          typeof processedData === 'object' &&
          'data' in processedData
        ) {
          return {
            statusCode: response.statusCode,
            message: processedData.message ?? 'Thành công',
            data: processedData.data,
            ...(processedData.metadata
              ? { metadata: processedData.metadata }
              : {}),
            // Khoá push cho app mobile (MobilePushInterceptor), nằm cạnh data
            ...(processedData.push ? { push: processedData.push } : {}),
          };
        }
        return {
          statusCode: response.statusCode,
          message: 'Thành công',
          data: processedData,
        };
      }),
    );
  }
}
