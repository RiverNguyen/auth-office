import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';

/**
 * IP gọi tới. nginx của Office luôn ghi đè X-Real-IP bằng $remote_addr và backend không mở cổng ra ngoài,
 * nên header này tin được. shortcut: nếu mở thẳng cổng backend ra LAN thì X-Real-IP giả được, khi đó bỏ header.
 */
export function clientIp(req: Request) {
  const raw = String(
    req.headers['x-real-ip'] ?? req.socket?.remoteAddress ?? '',
  );
  return raw.trim().replace(/^::ffff:/, '');
}

export function tokenMatches(given: unknown, expected: string | undefined) {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** API nội bộ Portal → Office: chỉ IP trong INTERNAL_ALLOWED_IPS và đúng X-Internal-Token. Chưa cấu hình = chặn hết. */
@Injectable()
export class InternalApiGuard implements CanActivate {
  private readonly logger = new Logger('InternalApi');

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    const allowed = String(this.config.get('INTERNAL_ALLOWED_IPS') ?? '')
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean);
    const ip = clientIp(req);
    if (!allowed.includes(ip)) {
      // Portal cần biết IP thật Office nhìn thấy (NAT/proxy) để thêm vào INTERNAL_ALLOWED_IPS
      this.logger.warn(`Từ chối IP ${ip} (${req.method} ${req.originalUrl})`);
      throw new ForbiddenException({
        code: 'IP_NOT_ALLOWED',
        message: 'Địa chỉ gọi không nằm trong danh sách cho phép.',
      });
    }
    if (
      !tokenMatches(
        req.headers['x-internal-token'],
        this.config.get<string>('INTERNAL_API_TOKEN')?.trim(),
      )
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Token nội bộ không hợp lệ.',
      });
    }
    return true;
  }
}
