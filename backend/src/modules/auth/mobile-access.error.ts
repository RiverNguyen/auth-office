import { HttpException, HttpStatus } from '@nestjs/common';

export const MOBILE_AUTH_CODES = {
  MOBILE_TOKEN_MISSING: HttpStatus.UNAUTHORIZED,
  MOBILE_TOKEN_INVALID: HttpStatus.UNAUTHORIZED,
  MOBILE_TOKEN_EXPIRED: HttpStatus.UNAUTHORIZED,
  MOBILE_SESSION_REVOKED: HttpStatus.UNAUTHORIZED,
  MOBILE_APP_NOT_ALLOWED: HttpStatus.FORBIDDEN,
  TOKEN_APP_MISMATCH: HttpStatus.FORBIDDEN,
  MOBILE_APP_SESSION_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  PASSWORD_CHANGE_REQUIRED: HttpStatus.FORBIDDEN,
} as const;

export type MobileAuthCode = keyof typeof MOBILE_AUTH_CODES;

const MESSAGES: Record<MobileAuthCode, string> = {
  MOBILE_TOKEN_MISSING: 'Thiếu token đăng nhập mobile',
  MOBILE_TOKEN_INVALID: 'Token đăng nhập mobile không hợp lệ',
  MOBILE_TOKEN_EXPIRED: 'Token đăng nhập mobile đã hết hạn',
  MOBILE_SESSION_REVOKED: 'Phiên đăng nhập mobile đã bị thu hồi',
  MOBILE_APP_NOT_ALLOWED: 'Tài khoản không được vào B-Office',
  TOKEN_APP_MISMATCH: 'Phiên không có quyền Portal/B-Office',
  MOBILE_APP_SESSION_UNAVAILABLE: 'Phiên B-Office chưa sẵn sàng',
  PASSWORD_CHANGE_REQUIRED: 'Tài khoản phải đổi mật khẩu trước khi tiếp tục',
};

export class MobileAuthException extends HttpException {
  readonly code: MobileAuthCode;

  constructor(code: MobileAuthCode) {
    const error = MESSAGES[code];
    super({ error, code, message: error }, MOBILE_AUTH_CODES[code]);
    this.code = code;
  }
}
