/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { PDFDocument, degrees, type PDFPage } from 'pdf-lib';
import {
  appendSigningTimeToSignaturePng,
  layoutSignatureImageContainCentered,
} from '../../utils/signature-signing-time.util';
import { misaError, misaTxErrorCode } from './misa-errors';

export type MisaHashDocPayload = {
  documentId?: string;
  DocumentId?: string;
  documentBytes?: string;
  documentHash?: string;
  sh?: string;
  signatureName?: string;
  SignatureName?: string;
  digest?: string;
  Digest?: string;
  [key: string]: unknown;
};

export type MisaSigningInitPayload = {
  /** File đầu tiên (giữ để đọc được phiên cũ chỉ có 1 file). */
  attachmentId: number;
  hashDoc: MisaHashDocPayload;
  certificate: string;
  certificateChain: string[];
  /** Mọi file trong cùng giao dịch (1 lần xác nhận trên app MISA ký nhiều PDF). */
  files?: Array<{ attachmentId: number; hashDoc: MisaHashDocPayload }>;
};

/** Danh sách file của phiên; phiên cũ chỉ có attachmentId + hashDoc. */
export const misaSessionFiles = (p: MisaSigningInitPayload) =>
  p.files?.length
    ? p.files
    : [{ attachmentId: p.attachmentId, hashDoc: p.hashDoc }];

/** Chữ ký MISA trả về cho đúng file (theo DocumentId); 1 file thì lấy chữ ký duy nhất / chữ ký client gửi. */
export function pickMisaSignature(
  hashDoc: MisaHashDocPayload,
  status: { signatures?: any[]; signatureHash?: string; signature?: string },
  single: boolean,
  clientSignature?: string,
): string | undefined {
  const id = String(hashDoc.documentId || hashDoc.DocumentId || '');
  const matched = status.signatures?.find(
    (item: any) => String(item?.documentId || item?.DocumentId || '') === id,
  );
  if (matched?.signature) return String(matched.signature);
  // Nhiều file mà không khớp DocumentId thì không đoán: gắn nhầm chữ ký sẽ làm PDF hỏng chữ ký
  if (!single) return undefined;
  const fallback =
    clientSignature ||
    status.signatures?.[0]?.signature ||
    status.signatureHash ||
    status.signature;
  return fallback ? String(fallback) : undefined;
}

/** 1x1 PNG trong suốt — dùng làm LogoImage tối thiểu khi chưa cấu hình logo MISA */
const TRANSPARENT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/**
 * CONFIRMED từ test ngày 18/05/2026:
 * - Login URL: {baseURL}/webdev/api/auth/api/v1/auth/login-api
 *   + Không bắt buộc truyền clientID và clientKey (chỉ cần userName + password trong body)
 * - Certificates: {baseURL}/esrm/service/public/general/api/v1/Certificates/by-userId
 *   + Cần x-clientId và x-clientKey trong header
 */

type MisaTokenSession = {
  token: string;
  refreshToken?: string;
  userName: string;
  clientId: string;
  clientKey: string;
  expiresAt: number;
};

@Injectable()
export class MisaEsignService {
  private readonly logger = new Logger(MisaEsignService.name);
  private tokenCache = new Map<string, MisaTokenSession>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Lấy cấu hình MISA từ DB (baseURL, clientId, clientKey do admin cấu hình)
   */
  private async getMisaAppConfig() {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });
    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình hoặc chưa được kích hoạt.',
      );
    }
    const apiConfig = (app.apiConfig || {}) as any;

    // 1. Base URL (Init API URL field trong Admin UI)
    const baseURL = (
      apiConfig.initApiUrl || 'https://testesignappv1.misa.vn'
    ).replace(/\/+$/, '');

    // 2. Client ID/Secret (Ưu tiên dùng key chuẩn từ form Admin)
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    // 3. Tự động suy luận endpoints nếu không có custom field (Field tùy chỉnh ở cuối form)
    // Tự động điều chỉnh linh hoạt dựa trên Sandbox (testesignapp) hay Production (esignapp.misa.vn)
    const isSandbox = baseURL.toLowerCase().includes('testesignapp');

    // authApiUrl: URL prefix cho authentication (mặc định trỏ vào webdev/api/auth cho test, /api/auth cho prod)
    const defaultAuthPrefix = isSandbox ? '/webdev/api/auth' : '/api/auth';
    const authApiUrl = (
      apiConfig.authApiUrl || `${baseURL}${defaultAuthPrefix}`
    ).replace(/\/+$/, '');

    // esrmApiUrl: URL prefix cho Remote Signing (mặc định trỏ vào /external/esrm/service/general cho cả Sandbox và Prod)
    const defaultEsrmPrefix = '/external/esrm/service/general';
    const esrmApiUrl = (
      apiConfig.esrmApiUrl || `${baseURL}${defaultEsrmPrefix}`
    ).replace(/\/+$/, '');

    // 4. Các cấu hình bổ sung
    const loginEndpoint = apiConfig.loginEndpoint || '/api/v1/auth/login-api';
    const credentialMode = apiConfig.credentialMode || 'body';

    return {
      baseURL,
      authApiUrl,
      esrmApiUrl,
      clientId,
      clientKey,
      loginEndpoint,
      credentialMode,
      apiConfig,
    };
  }

  private isOtpRequired(payload: any) {
    const code =
      payload?.status?.errorCode ??
      payload?.errorCode ??
      payload?.status?.code ??
      payload?.code;
    if (Number(code) === 122) return true;
    const message = String(
      payload?.status?.message || payload?.userMsg || payload?.error || '',
    ).toLowerCase();
    return (
      message.includes('2fa') ||
      message.includes('two-factor') ||
      message.includes('otp')
    );
  }

  private cacheKey(clientId: string, userName: string) {
    return `${clientId}_${userName}`.toLowerCase();
  }

  private formatAuthHeader(token: string) {
    return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }

  /** Header clientId/clientKey — Postman/MISA trả đủ accessToken + remoteSigningAccessToken khi có. */
  private buildMisaClientHeaders(clientId?: string, clientKey?: string) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientId) {
      headers['x-clientId'] = clientId;
      headers['clientId'] = clientId;
    }
    if (clientKey) {
      headers['x-clientKey'] = clientKey;
      headers['clientKey'] = clientKey;
    }
    return headers;
  }

  private sessionTtlSeconds(rawExpiresIn: number) {
    const n = Number(rawExpiresIn) || 3600;
    return Math.min(Math.max(n, 60), 86400 * 30);
  }

  private storeTokenSession(
    clientId: string,
    clientKey: string,
    userName: string,
    token: string,
    rawExpiresIn: number,
    refreshToken?: string,
  ) {
    if (!token || !userName) return;
    const expiresInSec = this.sessionTtlSeconds(rawExpiresIn);
    const key = this.cacheKey(clientId, userName);
    const prev = this.tokenCache.get(key);
    this.tokenCache.set(key, {
      token,
      refreshToken: refreshToken || prev?.refreshToken,
      userName,
      clientId,
      clientKey,
      expiresAt: Date.now() + expiresInSec * 1000,
    });
    this.logger.debug(
      `[MISA] token session cached for ${userName}, TTL ${expiresInSec}s` +
        (refreshToken ? ', có refreshToken' : ''),
    );
  }

  private async resolveMisaUserName(
    username?: string,
  ): Promise<string | undefined> {
    if (!username) return undefined;
    try {
      const cfg = await this.usersService.getSignatureConfig(username, false);
      if (cfg.data.provider === 'MISA_ESIGN' && cfg.data.username) {
        return String(cfg.data.username);
      }
    } catch {
      // ignore
    }
    return undefined;
  }

  /**
   * Làm mới remoteSigningAccessToken (MISA Open API §2.1 refresh token).
   */
  async refreshAccessToken(
    clientId: string,
    userName: string,
  ): Promise<string> {
    const config = await this.getMisaAppConfig();
    const key = this.cacheKey(clientId, userName);
    const entry = this.tokenCache.get(key);
    if (!entry?.refreshToken) {
      throw misaError(
        'MISA_AUTH_FAILED',
        'Phiên MISA đã hết hạn. Vui lòng đăng nhập MISA lại (OTP nếu được yêu cầu).',
      );
    }

    const url = `${config.authApiUrl}/api/v1/auth/refreshtoken`;
    this.logger.log(
      `[MISA] refreshAccessToken → POST ${url} | user=${userName}`,
    );

    const response = await fetch(url, {
      method: 'POST',
      headers: this.buildMisaClientHeaders(clientId, entry.clientKey),
      body: JSON.stringify({ refreshToken: entry.refreshToken }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw misaError(
        'MISA_AUTH_FAILED',
        `MISA refresh token phản hồi không hợp lệ (HTTP ${response.status}).`,
      );
    }

    if (!response.ok) {
      this.tokenCache.delete(key);
      const errMsg =
        data?.userMsg ||
        data?.status?.message ||
        data?.error ||
        response.statusText;
      throw misaError(
        'MISA_AUTH_FAILED',
        `Làm mới phiên MISA thất bại: ${errMsg}. Vui lòng đăng nhập lại.`,
      );
    }

    const tokens = this.extractLoginTokens(data);
    const newRefresh =
      data.refreshToken || data.data?.refreshToken || entry.refreshToken;
    const rawExpiresIn =
      data.expiresIn ||
      data.data?.expiresIn ||
      data.data?.expires_in ||
      data.expires_in ||
      3600;

    if (!tokens.tokenForSigning) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        'MISA refresh không trả về access token.',
      );
    }

    this.storeTokenSession(
      clientId,
      entry.clientKey,
      userName,
      tokens.tokenForSigning,
      rawExpiresIn,
      newRefresh,
    );
    this.logger.log(
      `[MISA] ✅ refreshAccessToken thành công cho ${userName} (${tokens.tokenSource})`,
    );
    return tokens.tokenForSigning;
  }

  /**
   * Gọi API MISA có AuthorizationRM; tự refresh và thử lại 1 lần khi HTTP 401.
   */
  private async misaAuthorizedFetch(
    url: string,
    init: RequestInit & {
      clientId: string;
      clientKey: string;
      accessToken: string;
      userName?: string;
      username?: string;
    },
  ): Promise<{
    response: Response;
    rawText: string;
    data: any;
    accessToken: string;
  }> {
    const buildHeaders = (token: string) => {
      const headers = new Headers(init.headers as HeadersInit);
      headers.set('x-clientId', init.clientId);
      headers.set('x-clientKey', init.clientKey);
      if (token) {
        headers.set('AuthorizationRM', this.formatAuthHeader(token));
      }
      return headers;
    };

    let token = init.accessToken;
    let response = await fetch(url, { ...init, headers: buildHeaders(token) });
    let rawText = await response.text();
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }

    if (
      init.userName?.trim() &&
      this.isInvalidMisaTokenResponse(response.status, data, rawText)
    ) {
      this.logger.warn(
        `[MISA] ${response.status} ${url} — refresh token cho ${init.userName}`,
      );
      try {
        token = await this.refreshAccessToken(
          init.clientId,
          init.userName.trim(),
        );
      } catch {
        token = await this.getAccessToken(
          init.clientId,
          init.clientKey,
          init.userName.trim(),
          undefined,
          init.username,
        );
      }
      response = await fetch(url, { ...init, headers: buildHeaders(token) });
      rawText = await response.text();
    }

    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }

    return { response, rawText, data, accessToken: token };
  }

  /** JWT MISA ký số thường có claim remote_signing=access (kể cả khi field tên là accessToken). */
  private jwtPayload(token?: string): Record<string, unknown> | null {
    if (!token || typeof token !== 'string') return null;
    try {
      const part = token.split('.')[1];
      if (!part) return null;
      const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
      const json = Buffer.from(normalized, 'base64').toString('utf8');
      return JSON.parse(json) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private isRemoteSigningJwt(token?: string) {
    const payload = this.jwtPayload(token);
    if (!payload) return false;
    if (payload.remote_signing === 'access') return true;
    const scope = payload.scope;
    if (
      Array.isArray(scope) &&
      scope.some((s) => String(s).toLowerCase().includes('remote'))
    ) {
      return true;
    }
    return false;
  }

  /**
   * Chuẩn hóa token login/OTP/refresh theo tài liệu MISA.
   * Một số môi trường test chỉ trả accessToken nhưng JWT đã chứa remote_signing.
   */
  private extractLoginTokens(data: any) {
    const inner = data?.data ?? data;
    const remoteSigningAccessToken =
      inner?.remoteSigningAccessToken ||
      inner?.remote_signing_access_token ||
      null;
    const generalAccessToken =
      inner?.accessToken || inner?.access_token || data?.accessToken || null;

    let tokenForSigning = remoteSigningAccessToken || generalAccessToken;
    let tokenSource:
      | 'remoteSigningAccessToken'
      | 'accessToken_as_remote_signing'
      | 'accessToken'
      | 'none' = 'none';

    if (remoteSigningAccessToken) {
      tokenSource = 'remoteSigningAccessToken';
    } else if (
      generalAccessToken &&
      this.isRemoteSigningJwt(generalAccessToken)
    ) {
      tokenSource = 'accessToken_as_remote_signing';
      tokenForSigning = generalAccessToken;
    } else if (generalAccessToken) {
      tokenSource = 'accessToken';
      tokenForSigning = generalAccessToken;
    }

    return {
      remoteSigningAccessToken: remoteSigningAccessToken || null,
      generalAccessToken,
      tokenForSigning,
      tokenSource,
    };
  }

  /**
   * Token hợp lệ cho ESRM (Certificates / Signing): ưu tiên remote_signing JWT.
   * Bỏ qua accessToken client nếu không đúng loại và lấy lại từ phiên server.
   */
  async resolveSigningAccessToken(params: {
    clientId: string;
    clientKey: string;
    accessToken?: string | null;
    userName?: string;
    password?: string;
    username?: string;
  }): Promise<string> {
    const { clientId, clientKey, userName, password, username } = params;
    const raw = params.accessToken?.trim().replace(/^Bearer\s+/i, '');
    if (raw && this.isRemoteSigningJwt(raw)) {
      return raw;
    }
    if (raw) {
      this.logger.warn(
        '[MISA] accessToken client không phải JWT remote_signing — dùng đăng nhập server (profile/refresh)',
      );
    }
    return this.getAccessToken(
      clientId,
      clientKey,
      userName,
      password,
      username,
    );
  }

  private isInvalidMisaTokenResponse(
    status: number,
    data: any,
    rawText: string,
  ) {
    if (status === 401) return true;
    const msg = String(
      data?.userMsg || data?.status?.message || data?.error || rawText || '',
    ).toLowerCase();
    return (
      msg.includes('access token') ||
      msg.includes('token không hợp lệ') ||
      msg.includes('invalid token') ||
      msg.includes('unauthorized')
    );
  }

  /**
   * Response hiển thị giống Postman (status + data) kèm field tiện ích cho app Bateco.
   */
  private buildMisaLoginClientView(
    misaRaw: any,
    tokens: ReturnType<typeof this.extractLoginTokens>,
    extras: { requiresOtp: boolean; userName: string },
  ) {
    const inner = misaRaw?.data ?? {};
    const misaDataBlock = extras.requiresOtp
      ? null
      : {
          accessToken: inner.accessToken ?? tokens.generalAccessToken ?? null,
          remoteSigningAccessToken:
            inner.remoteSigningAccessToken ??
            tokens.remoteSigningAccessToken ??
            null,
          tokenType: inner.tokenType ?? 'Bearer',
          expiresIn: inner.expiresIn ?? inner.expires_in ?? null,
          refreshToken: inner.refreshToken ?? null,
          user: inner.user ?? null,
          default: inner.default ?? null,
          verifyUser: inner.verifyUser ?? null,
          cspUserId: inner.cspUserId ?? null,
        };

    return {
      requiresOtp: extras.requiresOtp,
      userName: extras.userName,
      /** Token dùng cho API ký (AuthorizationRM) — ưu tiên remoteSigningAccessToken */
      accessToken: extras.requiresOtp ? null : tokens.tokenForSigning,
      tokenSource: extras.requiresOtp ? null : tokens.tokenSource,
      /** Khối giống Postman: status + data */
      status: misaRaw?.status ?? null,
      data: misaDataBlock,
    };
  }

  private formatMisaError(data: any, fallback: string) {
    const base =
      data?.userMsg || data?.status?.message || data?.error || fallback;
    const failures = data?.validationFailures;
    if (Array.isArray(failures) && failures.length > 0) {
      const detail = failures
        .map((f: any) => {
          if (typeof f === 'string') return f;
          return [f?.field, f?.message, f?.errorMessage]
            .filter(Boolean)
            .join(': ');
        })
        .filter(Boolean)
        .join('; ');
      return `${base}. ValidationFailures: ${detail}`;
    }
    if (failures && typeof failures === 'object') {
      return `${base}. ValidationFailures: ${JSON.stringify(failures)}`;
    }
    return base;
  }

  private readImageBase64(filePath?: string | null): string | null {
    if (!filePath) return null;
    const fullPath = join(process.cwd(), String(filePath).replace(/^\/+/, ''));
    if (!existsSync(fullPath)) return null;
    try {
      const buf = readFileSync(fullPath);
      return buf.toString('base64');
    } catch {
      return null;
    }
  }

  private async resolveSignatureImageBase64(
    signerUsername: string,
    overrideBase64?: string,
  ): Promise<string> {
    const cleaned = (overrideBase64 || '')
      .replace(/^data:image\/[a-z+]+;base64,/i, '')
      .trim();
    let rawBase64 = cleaned;
    if (!rawBase64) {
      const misaImages =
        await this.usersService.listMisaSignatureImages(signerUsername);
      rawBase64 = misaImages.data?.[0]?.imageBase64 || '';
    }
    if (!rawBase64) {
      throw misaError(
        'MISA_NO_SIGNATURE_IMAGE',
        'Chưa có ảnh chữ ký MISA. Vào Hồ sơ → Cấu hình Ký số → Ảnh chữ ký MISA eSign, hoặc chọn ảnh khi ký.',
      );
    }

    const withTime = await appendSigningTimeToSignaturePng(
      Buffer.from(rawBase64, 'base64'),
      new Date(),
    );
    return withTime.toString('base64');
  }

  private resolveLogoImageBase64(apiConfig: Record<string, unknown>) {
    const fromConfig =
      (typeof apiConfig.logoImageBase64 === 'string' &&
        apiConfig.logoImageBase64) ||
      (typeof apiConfig.LogoImage === 'string' && apiConfig.LogoImage) ||
      '';
    return (
      fromConfig.replace(/^data:image\/[a-z+]+;base64,/i, '').trim() ||
      TRANSPARENT_PNG_BASE64
    );
  }

  /**
   * Lấy access token từ MISA eSign
   * CONFIRMED: Chỉ cần userName + password trong body, không cần truyền clientID/clientKey
   */
  async getAccessToken(
    clientId?: string,
    clientKey?: string,
    userName?: string,
    password?: string,
    username?: string,
  ) {
    let finalUserName: string | undefined = undefined;
    let finalPassword: string | undefined = undefined;

    // Đọc config từ DB trước để có clientId/key mặc định nếu không truyền
    const config = await this.getMisaAppConfig();
    const finalClientId = clientId || config.clientId;
    const finalClientKey = clientKey || config.clientKey;

    // 1. Ưu tiên 1: Lấy từ tham số truyền vào trực tiếp (nếu có đủ cả 2)
    if (userName && password) {
      finalUserName = userName;
      finalPassword = password;
    }
    // 2. Ưu tiên 2: Tự động lấy cấu hình ký số cá nhân của user
    else if (username) {
      try {
        const userConfig = await this.usersService.getSignatureConfig(
          username,
          true,
        );
        if (
          userConfig.data.provider === 'MISA_ESIGN' &&
          userConfig.data.username
        ) {
          finalUserName = userConfig.data.username;
          finalPassword = (userConfig.data as any).password || undefined;
        }
      } catch (e) {
        this.logger.warn(
          `getAccessToken: Không tìm thấy cấu hình chữ ký số của username=${username}`,
        );
      }
    }

    // 3. Ưu tiên 3: Nếu vẫn chưa có, lấy từ tham số đơn lẻ truyền vào hoặc fallback về admin config
    if (!finalUserName || !finalPassword) {
      finalUserName =
        finalUserName || userName || config.apiConfig?.userName || undefined;
      finalPassword =
        finalPassword || password || config.apiConfig?.password || undefined;
    }

    if (!finalUserName || !finalPassword) {
      throw misaError(
        'MISA_NOT_CONFIGURED',
        'MISA eSign yêu cầu userName và password để lấy access token. ' +
          'Vui lòng cấu hình trong trang Thông tin cá nhân > Cấu hình Ký số.',
      );
    }

    const cacheKey = this.cacheKey(finalClientId, finalUserName);
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
      this.logger.debug(
        `getAccessToken: Dùng cached token cho ${finalUserName}`,
      );
      return cached.token;
    }
    if (cached?.refreshToken) {
      try {
        return await this.refreshAccessToken(finalClientId, finalUserName);
      } catch (err) {
        this.logger.warn(
          `getAccessToken: refresh thất bại (${err instanceof Error ? err.message : err}), đăng nhập lại`,
        );
      }
    }

    if (!config.authApiUrl) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    // CONFIRMED: login endpoint mặc định = /api/v1/auth/login-api
    const loginUrl = `${config.authApiUrl}${config.loginEndpoint}`;
    this.logger.log(
      `[MISA] getAccessToken → POST ${loginUrl} | user=${finalUserName}`,
    );

    try {
      const response = await fetch(loginUrl, {
        method: 'POST',
        headers: this.buildMisaClientHeaders(finalClientId, finalClientKey),
        body: JSON.stringify({
          userName: finalUserName,
          password: finalPassword,
        }),
      });

      const rawText = await response.text();
      this.logger.log(`[MISA] getAccessToken HTTP ${response.status}`);
      this.logger.debug(`[MISA] raw: ${rawText.slice(0, 600)}`);

      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw misaError(
          'MISA_PROVIDER_ERROR',
          `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
            `Preview: ${rawText.slice(0, 300)}`,
        );
      }

      if (!response.ok || data?.status?.error) {
        if (this.isOtpRequired(data)) {
          throw misaError(
            'MISA_OTP_REQUIRED',
            'MISA eSign yêu cầu xác thực OTP. Vui lòng đăng nhập qua luồng OTP SMS.',
          );
        }
        const errMsg =
          data?.userMsg ||
          data?.status?.message ||
          data?.error ||
          response.statusText;
        throw misaError(
          'MISA_AUTH_FAILED',
          `MISA eSign đăng nhập thất bại (HTTP ${response.status}): ${errMsg}`,
        );
      }

      const tokens = this.extractLoginTokens(data);
      const rawExpiresIn =
        data.data?.expiresIn ||
        data.data?.expires_in ||
        data.expiresIn ||
        data.expires_in ||
        3600;
      const refreshToken = data.data?.refreshToken || data.refreshToken;

      if (tokens.tokenForSigning) {
        this.storeTokenSession(
          finalClientId,
          finalClientKey,
          finalUserName,
          tokens.tokenForSigning,
          rawExpiresIn,
          refreshToken,
        );
        this.logger.log(
          `[MISA] ✅ getAccessToken thành công (${tokens.tokenSource}), ` +
            `TTL ${this.sessionTtlSeconds(rawExpiresIn)}s (MISA expiresIn: ${rawExpiresIn}s)`,
        );
      } else {
        this.logger.warn(
          `[MISA] Phản hồi OK nhưng không có token hợp lệ. Body: ${rawText.slice(0, 400)}`,
        );
      }

      return tokens.tokenForSigning;
    } catch (error) {
      this.logger.error(`[MISA] getAccessToken Error: ${error.message}`);
      throw error;
    }
  }

  async loginWithPassword(params: {
    userName?: string;
    password?: string;
    username?: string;
  }) {
    const { userName, password, username } = params;
    let finalUserName = userName;
    let finalPassword = password;

    const config = await this.getMisaAppConfig();

    if ((!finalUserName || !finalPassword) && username) {
      try {
        const userConfig = await this.usersService.getSignatureConfig(
          username,
          true,
        );
        if (
          userConfig.data.provider === 'MISA_ESIGN' &&
          userConfig.data.username
        ) {
          finalUserName = finalUserName || userConfig.data.username;
          finalPassword =
            finalPassword || (userConfig.data as any).password || undefined;
        }
      } catch {
        // Ignore and fallback
      }
    }

    if (!finalUserName || !finalPassword) {
      finalUserName = finalUserName || config.apiConfig?.userName || undefined;
      finalPassword = finalPassword || config.apiConfig?.password || undefined;
    }

    if (!finalUserName || !finalPassword) {
      throw misaError(
        'MISA_NOT_CONFIGURED',
        'MISA eSign yêu cầu userName và password để đăng nhập. ' +
          'Vui lòng cấu hình trong trang Thông tin cá nhân > Cấu hình Ký số.',
      );
    }

    if (!config.authApiUrl) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    const loginUrl = `${config.authApiUrl}${config.loginEndpoint}`;
    this.logger.log(
      `[MISA] loginWithPassword → POST ${loginUrl} | user=${finalUserName}`,
    );

    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: this.buildMisaClientHeaders(config.clientId, config.clientKey),
      body: JSON.stringify({
        userName: finalUserName,
        password: finalPassword,
      }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      if (this.isOtpRequired(data)) {
        return this.buildMisaLoginClientView(
          data,
          {
            remoteSigningAccessToken: null,
            generalAccessToken: null,
            tokenForSigning: null,
            tokenSource: 'none',
          },
          { requiresOtp: true, userName: finalUserName },
        );
      }
      const errMsg =
        data?.userMsg ||
        data?.status?.message ||
        data?.error ||
        response.statusText;
      throw misaError(
        'MISA_AUTH_FAILED',
        `MISA eSign đăng nhập thất bại (HTTP ${response.status}): ${errMsg}`,
      );
    }

    const tokens = this.extractLoginTokens(data);
    const rawExpiresIn =
      data.data?.expiresIn ||
      data.data?.expires_in ||
      data.expiresIn ||
      data.expires_in ||
      3600;
    const refreshToken = data.data?.refreshToken || data.refreshToken;
    this.storeTokenSession(
      config.clientId,
      config.clientKey,
      finalUserName,
      tokens.tokenForSigning,
      rawExpiresIn,
      refreshToken,
    );

    return this.buildMisaLoginClientView(data, tokens, {
      requiresOtp: false,
      userName: finalUserName,
    });
  }

  async verifyOtp(params: {
    userName: string;
    code: string;
    otpType?: number;
  }) {
    const config = await this.getMisaAppConfig();
    if (!config.authApiUrl) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    const url = `${config.authApiUrl}/api/v1/auth/two-factor-auth`;
    this.logger.log(`[MISA] verifyOtp → POST ${url} | user=${params.userName}`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.clientId
          ? { clientId: config.clientId, 'x-clientId': config.clientId }
          : {}),
        ...(config.clientKey
          ? { clientKey: config.clientKey, 'x-clientKey': config.clientKey }
          : {}),
      },
      body: JSON.stringify({
        userName: params.userName,
        code: params.code,
        otpType: params.otpType ?? 1,
        remember: true,
      }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      const errMsg =
        data?.userMsg ||
        data?.status?.message ||
        data?.error ||
        response.statusText;
      throw misaError('MISA_AUTH_FAILED', `Xác thực OTP thất bại: ${errMsg}`);
    }

    const tokens = this.extractLoginTokens(data);
    const rawExpiresIn =
      data.data?.expiresIn ||
      data.data?.expires_in ||
      data.expiresIn ||
      data.expires_in ||
      3600;
    const refreshToken = data.data?.refreshToken || data.refreshToken;
    this.storeTokenSession(
      config.clientId,
      config.clientKey,
      params.userName,
      tokens.tokenForSigning,
      rawExpiresIn,
      refreshToken,
    );

    return this.buildMisaLoginClientView(data, tokens, {
      requiresOtp: false,
      userName: params.userName,
    });
  }

  async resendOtp(params: { userName: string; language?: string }) {
    const config = await this.getMisaAppConfig();
    if (!config.authApiUrl) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    const url = `${config.authApiUrl}/api/v1/auth/resend-otp-auth`;
    this.logger.log(`[MISA] resendOtp → POST ${url} | user=${params.userName}`);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userName: params.userName,
        language: params.language || 'vi-VN',
      }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      const errMsg =
        data?.userMsg ||
        data?.status?.message ||
        data?.error ||
        response.statusText;
      throw misaError('MISA_AUTH_FAILED', `Gửi lại OTP thất bại: ${errMsg}`);
    }

    return { message: 'Đã gửi lại OTP thành công' };
  }

  /**
   * Lấy danh sách chứng thư số của người dùng
   * Endpoint ESRM cần clientId trong header
   */
  async getUserCertificates(
    clientId?: string,
    clientKey?: string,
    accessToken?: string,
    username?: string,
  ) {
    const config = await this.getMisaAppConfig();
    const finalClientId = clientId || config.clientId;
    const finalClientKey = clientKey || config.clientKey;
    const userName = await this.resolveMisaUserName(username);

    let token = accessToken;
    if (!token && username) {
      token = await this.getAccessToken(
        finalClientId,
        finalClientKey,
        undefined,
        undefined,
        username,
      );
    }
    if (!token) {
      throw misaError(
        'MISA_AUTH_FAILED',
        'Thiếu access token MISA để lấy chứng thư.',
      );
    }

    const url = `${config.esrmApiUrl}/api/v1/Certificates/by-userId`;
    this.logger.log(`[MISA] getUserCertificates → GET ${url}`);

    try {
      const { response, data } = await this.misaAuthorizedFetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        clientId: finalClientId,
        clientKey: finalClientKey,
        accessToken: token,
        userName,
        username,
      });

      this.logger.log(`[MISA] getUserCertificates HTTP ${response.status}`);

      if (!response.ok) {
        const errMsg =
          data?.userMsg || data?.status?.message || response.statusText;
        throw misaError(
          'MISA_PROVIDER_ERROR',
          `Lỗi lấy danh sách chứng thư MISA: ${errMsg}`,
        );
      }

      const certs = Array.isArray(data) ? data : data?.data || [];
      return certs.filter((c: any) => {
        const status = String(
          c?.keyStatus || c?.certStatus || 'ACTIVE',
        ).toUpperCase();
        return status === 'ACTIVE';
      });
    } catch (error) {
      this.logger.error(`[MISA] getUserCertificates Error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Lấy chi tiết CTS theo keyAlias (MISA: Certificates/by-certId?certAlias=)
   */
  async getCertificateByAlias(
    clientId: string,
    clientKey: string,
    accessToken: string,
    certAlias: string,
    userName?: string,
  ) {
    const config = await this.getMisaAppConfig();
    const url = `${config.esrmApiUrl}/api/v1/Certificates/by-certId?certAlias=${encodeURIComponent(certAlias)}`;
    this.logger.log(`[MISA] getCertificateByAlias → GET ${url}`);

    const { response, data } = await this.misaAuthorizedFetch(url, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      clientId,
      clientKey,
      accessToken,
      userName,
    });

    if (!response.ok) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `Lỗi lấy chi tiết chứng thư MISA: ${this.formatMisaError(data, response.statusText)}`,
      );
    }

    return data?.data ?? data;
  }

  /**
   * Ảnh chữ ký mẫu cho hash MISA: API chứng thư (nếu có) + ảnh đã lưu trong mục MISA eSign hồ sơ (không dùng signature_image E-Office).
   */
  async getCertificateSignatureImages(
    clientId: string,
    clientKey: string,
    accessToken: string,
    certAlias: string,
    signerUsername: string,
  ) {
    const images: Array<{
      id: string;
      name: string;
      imageBase64: string;
      source: string;
    }> = [];

    const misaUserName = await this.resolveMisaUserName(signerUsername);
    try {
      const cert = await this.getCertificateByAlias(
        clientId,
        clientKey,
        accessToken,
        certAlias,
        misaUserName,
      );
      // Chẩn đoán MISA_NO_SIGNATURE_IMAGE: xem MISA trả field nào (không in giá trị).
      this.logger.log(
        `[MISA] cert detail keys: ${Object.keys(cert || {}).join(',')}`,
      );
      const rawList =
        cert?.signatureImages ||
        cert?.signatures ||
        cert?.signatureSamples ||
        cert?.listSignatureImage ||
        [];
      const list = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];

      list.forEach((item: any, index: number) => {
        const b64 =
          item?.imageBase64 ||
          item?.signatureImage ||
          item?.image ||
          item?.base64 ||
          (typeof item === 'string' ? item : '');
        const cleaned = String(b64)
          .replace(/^data:image\/[a-z+]+;base64,/i, '')
          .trim();
        if (!cleaned) return;
        images.push({
          id: String(item?.id || item?.signatureId || `misa-${index}`),
          name: String(
            item?.name || item?.signatureName || `Ảnh chữ ký ${index + 1}`,
          ),
          imageBase64: cleaned,
          source: 'misa',
        });
      });

      const single =
        cert?.signatureImage ||
        cert?.defaultSignatureImage ||
        cert?.sampleSignatureImage;
      if (single && typeof single === 'string') {
        const cleaned = single
          .replace(/^data:image\/[a-z+]+;base64,/i, '')
          .trim();
        if (cleaned && !images.some((i) => i.imageBase64 === cleaned)) {
          images.unshift({
            id: 'misa-default',
            name: 'Ảnh chữ ký MISA',
            imageBase64: cleaned,
            source: 'misa',
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `[MISA] getCertificateSignatureImages cert detail: ${err.message}`,
      );
    }

    const stored = await this.usersService.listMisaSignatureImages(
      signerUsername,
      certAlias,
    );
    for (const img of stored.data || []) {
      if (images.some((i) => i.imageBase64 === img.imageBase64)) continue;
      images.push({
        id: img.id,
        name: img.name,
        imageBase64: img.imageBase64,
        source: img.source,
      });
    }

    if (images.length === 0) {
      throw misaError(
        'MISA_NO_SIGNATURE_IMAGE',
        'Chưa có ảnh chữ ký MISA. Ảnh chữ ký lấy từ chứng thư MISA / payload khi ký — UserRole không còn lưu signatureImage.',
      );
    }

    return images;
  }

  private async buildSignatureInfo(params: {
    documentId: number;
    attachmentId: number;
    signerUsername: string;
    filePath: string;
    signatureImageBase64?: string;
    logoImageBase64?: string;
    reason?: string;
  }) {
    const drafts = await this.prisma.docSignature.findMany({
      where: {
        documentId: params.documentId,
        attachmentId: params.attachmentId,
        signerUsername: params.signerUsername,
        isDraft: true,
      },
      orderBy: { id: 'asc' },
    });

    if (drafts.length === 0) {
      throw misaError(
        'MISA_NO_SIGNATURE_POSITION',
        'Chưa có tọa độ chữ ký nháp để gửi MISA.',
      );
    }

    const primaryPage = drafts[0]?.page ?? 1;
    const signerDisplay = params.signerUsername || 'Nguoi ky';
    const reasonText =
      String(params.reason || '').trim() ||
      'Xác nhận ký văn bản trên hệ thống E-Office';

    // Ảnh chữ ký thật đóng bằng pdf-lib trước hash (overlayDraftSignatureVisuals).
    // Appearance MISA: PNG trong suốt + ô 12×12 góc trang — chỉ gắn PAdES, không vẽ lại chữ ký.
    // Tránh full-size trong suốt → PDF viewer tô xanh đè lên chữ ký thật.
    return {
      TextColor: 0,
      PositionX: 0,
      PositionY: 0,
      Width: 12,
      Height: 12,
      FontSize: 12,
      Page: primaryPage,
      SignatureName: signerDisplay,
      HashAlgorithm: 'SHA256',
      SignatureImage: TRANSPARENT_PNG_BASE64,
      LogoImage: TRANSPARENT_PNG_BASE64,
      RenderingMode: 2,
      SignatureDescription: {
        SignedBy: signerDisplay,
        ShowSignedDate: false,
        Location: 'E-Office',
        Reason: reasonText,
        Contact: 'N/A',
      },
      SignaturePosInfos: [],
    };
  }

  /**
   * Đóng dấu ảnh chữ ký đúng % preview lên PDF (trước khi hash MISA).
   * Appearance MISA dùng ảnh trong suốt — visual lấy từ bước này, khớp preview.
   */
  private async overlayDraftSignatureVisuals(params: {
    signedPdfBytes: Buffer;
    documentId: number;
    attachmentId: number;
    signerUsername: string;
    signatureImageBase64?: string | null;
  }): Promise<Buffer> {
    const drafts = await this.prisma.docSignature.findMany({
      where: {
        documentId: params.documentId,
        attachmentId: params.attachmentId,
        signerUsername: params.signerUsername,
        isDraft: true,
      },
      orderBy: { id: 'asc' },
    });
    if (drafts.length === 0) {
      this.logger.warn(
        `[MISA] overlay: không có nháp cho attachment #${params.attachmentId}`,
      );
      return params.signedPdfBytes;
    }

    const imageBase64 = await this.resolveSignatureImageBase64(
      params.signerUsername,
      params.signatureImageBase64 || undefined,
    );
    const pngBytes = Buffer.from(imageBase64, 'base64');

    const pdfDoc = await PDFDocument.load(params.signedPdfBytes, {
      ignoreEncryption: true,
    });
    const pages = pdfDoc.getPages();

    const getPageRotationAngle = (page: PDFPage) => {
      const raw = page.getRotation()?.angle ?? 0;
      return (((Math.round(raw / 90) * 90) % 360) + 360) % 360;
    };
    const getVisualPageSize = (page: PDFPage) => {
      const media = page.getSize();
      const angle = getPageRotationAngle(page);
      if (angle === 90 || angle === 270) {
        return {
          media,
          angle,
          visualWidth: media.height,
          visualHeight: media.width,
        };
      }
      return {
        media,
        angle,
        visualWidth: media.width,
        visualHeight: media.height,
      };
    };
    const visualBoxToDrawOptions = (
      page: PDFPage,
      box: { x: number; y: number; width: number; height: number },
    ) => {
      const { media, angle } = getVisualPageSize(page);
      let x = box.x;
      let y = media.height - box.height - box.y;
      let imgRotation = 0;
      if (angle === 90) {
        x = box.height + box.y;
        y = box.x;
        imgRotation = 90;
      } else if (angle === 180) {
        x = media.width - box.x;
        y = box.height + box.y;
        imgRotation = 180;
      } else if (angle === 270) {
        x = media.width - box.height - box.y;
        y = media.height - box.x;
        imgRotation = -90;
      }
      return {
        x,
        y,
        width: box.width,
        height: box.height,
        rotate: degrees(imgRotation),
      };
    };

    for (const draft of drafts) {
      const pageIndex = (draft.page ?? 1) - 1;
      const page = pages[pageIndex];
      if (!page) continue;

      const { visualWidth, visualHeight } = getVisualPageSize(page);
      const isInitial = draft.signatureType === 'INITIAL';
      const isInternal =
        String(draft.signatureType ?? 'INTERNAL').toUpperCase() === 'INTERNAL';
      const defaultW = isInitial ? 0.14 : isInternal ? 0.55 : 0.28;
      const defaultH = isInitial
        ? 0.14 * (48 / 100)
        : isInternal
          ? 0.55 * (112 / 280) // ~22% cao — khớp INTERNAL_PAGE_FRAC FE
          : 0.28 * (72 / 180);
      const wPercent =
        Number(draft.wPercent) > 0 && Number(draft.wPercent) <= 1
          ? Number(draft.wPercent)
          : defaultW;
      const hPercent =
        Number(draft.hPercent) > 0 && Number(draft.hPercent) <= 1
          ? Number(draft.hPercent)
          : defaultH;
      const xPercent = Math.max(0, Math.min(1, Number(draft.xPercent) || 0));
      const yPercent = Math.max(0, Math.min(1, Number(draft.yPercent) || 0));

      const visualBox = {
        x: xPercent * visualWidth,
        y: yPercent * visualHeight,
        width: Math.min(wPercent, Math.max(0.01, 1 - xPercent)) * visualWidth,
        height: Math.min(hPercent, Math.max(0.01, 1 - yPercent)) * visualHeight,
      };

      const layout = await layoutSignatureImageContainCentered(
        pngBytes,
        visualBox.width,
        visualBox.height,
      );
      const embedded = await pdfDoc.embedPng(layout.png);
      page.drawImage(
        embedded,
        visualBoxToDrawOptions(page, {
          x: visualBox.x + layout.offsetX,
          y: visualBox.y + layout.offsetY,
          width: layout.drawWidth,
          height: layout.drawHeight,
        }),
      );

      this.logger.log(
        `[MISA] overlay visual page=${draft.page} ` +
          `pct=(${xPercent.toFixed(3)},${yPercent.toFixed(3)},${wPercent.toFixed(3)},${hPercent.toFixed(3)}) ` +
          `box=${visualBox.width.toFixed(1)}x${visualBox.height.toFixed(1)}`,
      );
    }

    return Buffer.from(await pdfDoc.save());
  }

  private async hashPdfWithMisa(params: {
    clientId: string;
    clientKey: string;
    certificate: string;
    certificateChain: string[];
    filePath: string;
    documentId: number;
    attachmentId: number;
    signerUsername: string;
    signatureImageBase64?: string;
    reason?: string;
  }) {
    const config = await this.getMisaAppConfig();
    const esrmDocumentUrl = config.esrmApiUrl.replace(
      /\/general\/?$/i,
      '/document',
    );
    const url = `${esrmDocumentUrl}/api/v1/documents/hash`;
    this.logger.log(`[MISA] hashPdfWithMisa → POST ${url}`);

    const signatureInfo = await this.buildSignatureInfo({
      documentId: params.documentId,
      attachmentId: params.attachmentId,
      signerUsername: params.signerUsername,
      filePath: params.filePath,
      signatureImageBase64: params.signatureImageBase64,
      reason: params.reason,
    });

    const fullPath = join(process.cwd(), params.filePath.replace(/^\/+/, ''));
    const originalBytes = readFileSync(fullPath);
    // Đóng dấu ảnh đúng % preview TRƯỚC khi hash — MISA chỉ gắn PAdES (appearance trong suốt).
    const stampedBytes = await this.overlayDraftSignatureVisuals({
      signedPdfBytes: originalBytes,
      documentId: params.documentId,
      attachmentId: params.attachmentId,
      signerUsername: params.signerUsername,
      signatureImageBase64: params.signatureImageBase64,
    });
    const fileBase64 = stampedBytes.toString('base64');

    const chain = (params.certificateChain || []).filter(
      (c) => typeof c === 'string' && c.trim().length > 0,
    );

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'x-clientId': params.clientId,
        'x-clientKey': params.clientKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        certificate: params.certificate,
        certificateChain: chain,
        pdfDocs: [
          {
            DocumentId: `DOC-${params.documentId}-${params.attachmentId}`,
            FileToSign: fileBase64,
            SignatureInfo: signatureInfo,
          },
        ],
      }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA hash phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA hash thất bại: ${this.formatMisaError(data, response.statusText)}`,
      );
    }

    const pdfDocs = data?.pdfDocs || data?.data?.pdfDocs || [];
    const hashDoc = pdfDocs[0];
    const digest = hashDoc?.digest || hashDoc?.Digest;
    if (!hashDoc || !digest) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        'MISA hash không trả về digest hợp lệ.',
      );
    }

    // Luôn giữ PDF đã overlay (ảnh chữ ký thật) để bước attachment PAdES khớp hash.
    const documentBytes =
      String(hashDoc.documentBytes || hashDoc.DocumentBytes || '').trim() ||
      fileBase64;

    return {
      ...hashDoc,
      documentId: hashDoc.documentId || hashDoc.DocumentId,
      documentBytes,
      digest,
    };
  }

  /**
   * Khởi tạo giao dịch ký số (Remote Signing)
   */
  async initiateSigning(params: {
    clientId: string;
    clientKey: string;
    accessToken: string;
    certAlias: string;
    username: string;
    documentId: number;
    branchId: number;
    /** Các file PDF ký trong cùng 1 giao dịch MISA. */
    attachments: Array<{ id: number; filePath: string; fileName: string }>;
    certificate: string;
    certificateChain: string[];
    reason?: string;
    signerUsername: string;
    signatureImageBase64?: string;
  }) {
    const {
      clientId,
      clientKey,
      accessToken,
      certAlias,
      username,
      documentId,
      attachments,
      certificate,
      certificateChain,
      reason,
      signerUsername,
      signatureImageBase64,
    } = params;
    const config = await this.getMisaAppConfig();
    const esrmSigningUrl = config.esrmApiUrl.replace(
      /\/general\/?$/i,
      '/signing',
    );
    const url = `${esrmSigningUrl}/api/v1/Signing/hash`;
    this.logger.log(`[MISA] initiateSigning → POST ${url}`);

    const displayReason =
      String(reason || '').trim() ||
      'Xác nhận ký văn bản trên hệ thống E-Office';

    if (!attachments.length) {
      throw misaError('MISA_FILE_NOT_FOUND', 'Chưa chọn file PDF cần ký.');
    }
    // Hash tuần tự từng file (mỗi file có vị trí chữ ký nháp riêng)
    const files: Array<{
      attachmentId: number;
      fileName: string;
      hashDoc: MisaHashDocPayload & { digest: string };
    }> = [];
    for (const a of attachments) {
      files.push({
        attachmentId: a.id,
        fileName: a.fileName,
        hashDoc: await this.hashPdfWithMisa({
          clientId,
          clientKey,
          certificate,
          certificateChain,
          filePath: a.filePath,
          documentId,
          attachmentId: a.id,
          signerUsername,
          signatureImageBase64,
          reason: displayReason,
        }),
      });
    }

    const misaUserName = await this.resolveMisaUserName(signerUsername);
    try {
      const { response, data } = await this.misaAuthorizedFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        clientId,
        clientKey,
        accessToken,
        userName: misaUserName,
        body: JSON.stringify({
          DataToBeDisplayed: displayReason,
          UserId: username,
          CertAlias: certAlias,
          Documents: files.map((f) => ({
            DocumentId: f.hashDoc.documentId,
            FileToSign: f.hashDoc.digest,
            DocumentName: f.fileName,
          })),
        }),
      });

      this.logger.log(`[MISA] initiateSigning HTTP ${response.status}`);

      if (!response.ok) {
        throw misaError(
          'MISA_PROVIDER_ERROR',
          `Lỗi khởi tạo giao dịch ký MISA: ${data?.userMsg || data?.status?.message || response.statusText}`,
        );
      }

      const transactionId =
        data.transactionId ||
        data.data?.transactionId ||
        data.data?.transaction_id;
      if (!transactionId) {
        throw misaError(
          'MISA_PROVIDER_ERROR',
          'MISA không trả về transactionId sau khi khởi tạo ký.',
        );
      }

      const initPayload: MisaSigningInitPayload = {
        attachmentId: files[0].attachmentId,
        hashDoc: files[0].hashDoc,
        files: files.map((f) => ({
          attachmentId: f.attachmentId,
          hashDoc: f.hashDoc,
        })),
        certificate,
        certificateChain: (certificateChain || []).filter(
          (c) => typeof c === 'string' && c.trim().length > 0,
        ),
      };

      await this.prisma.signingSession.create({
        data: {
          id: randomUUID(),
          branchId: params.branchId,
          documentId,
          username: signerUsername,
          provider: 'MISA_ESIGN',
          status: 'pending',
          providerTxId: String(transactionId),
          initPayload: initPayload as any,
          expiresAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
        },
      });

      return {
        transactionId: String(transactionId),
        attachmentIds: files.map((f) => f.attachmentId),
        misaDocumentIds: files.map((f) => String(f.hashDoc.documentId)),
      };
    } catch (error) {
      this.logger.error(`[MISA] initiateSigning Error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Kiểm tra trạng thái giao dịch
   */
  async checkStatus(
    clientId: string,
    clientKey: string,
    accessToken: string,
    transactionId: string,
    username?: string,
  ) {
    const config = await this.getMisaAppConfig();
    const esrmSigningUrl = config.esrmApiUrl.replace(
      /\/general\/?$/i,
      '/signing',
    );
    const url = `${esrmSigningUrl}/api/v1/Signing/status/${transactionId}`;
    this.logger.log(`[MISA] checkStatus → GET ${url}`);
    const userName = await this.resolveMisaUserName(username);

    try {
      const { response, data } = await this.misaAuthorizedFetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        clientId,
        clientKey,
        accessToken,
        userName,
      });

      if (!response.ok) {
        throw misaError(
          'MISA_PROVIDER_ERROR',
          `Lỗi kiểm tra trạng thái MISA: ${data?.userMsg || response.statusText}`,
        );
      }

      const statusMap: Record<number, string> = {
        0: 'pending',
        1: 'success',
        2: 'rejected',
        3: 'expired',
        4: 'failed',
      };

      const rawStatus = data.data?.status ?? data.status;
      let normalizedStatus = 'unknown';
      if (typeof rawStatus === 'number') {
        normalizedStatus = statusMap[rawStatus] || 'unknown';
      } else if (typeof rawStatus === 'string') {
        const s = rawStatus.toLowerCase();
        if (['success', 'succeeded', 'completed'].includes(s))
          normalizedStatus = 'success';
        else if (['pending', 'processing', 'waiting'].includes(s))
          normalizedStatus = 'pending';
        else if (['rejected', 'reject'].includes(s))
          normalizedStatus = 'rejected';
        else if (['expired', 'timeout'].includes(s))
          normalizedStatus = 'expired';
        else if (['failed', 'fail', 'error'].includes(s))
          normalizedStatus = 'failed';
      }

      const signatures = Array.isArray(data.data?.signatures)
        ? data.data.signatures
        : Array.isArray(data.signatures)
          ? data.signatures
          : [];
      const sigPayload = signatures[0];

      return {
        status: normalizedStatus,
        signatures,
        signature: data.data?.signature || sigPayload?.signature,
        signatureHash:
          data.data?.signature ||
          data.data?.signatureValue ||
          data.data?.signatureHash ||
          sigPayload?.signature,
        certSerial:
          data.data?.certSerial ||
          data.data?.serialNumber ||
          data.data?.certificateSerial,
        certSubject:
          data.data?.certSubject ||
          data.data?.subjectName ||
          data.data?.certificateSubject,
        transactionId,
      };
    } catch (error) {
      this.logger.error(`[MISA] checkStatus Error: ${error.message}`);
      throw error;
    }
  }

  private buildPdfAttachmentRequest(
    hashDoc: MisaHashDocPayload,
    signature: string,
  ) {
    const documentId = String(
      hashDoc.documentId || hashDoc.DocumentId || '',
    ).trim();
    const documentBytes = hashDoc.documentBytes;
    const digest = hashDoc.digest || hashDoc.Digest;
    const documentHash = hashDoc.documentHash;
    const sh = hashDoc.sh;
    const signatureName =
      hashDoc.signatureName || hashDoc.SignatureName || 'Nguoi ky';

    if (
      !documentId ||
      !documentBytes ||
      !digest ||
      !documentHash ||
      !sh ||
      !signature
    ) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        'Thiếu dữ liệu hash/signature để gắn chữ ký PAdES vào PDF.',
      );
    }

    return {
      signature,
      documentId,
      documentBytes,
      digest,
      documentHash,
      sh,
      signatureName,
    };
  }

  /**
   * Gắn chữ ký số PKI vào PDF (PAdES) qua MISA documents/attachment.
   */
  async attachSignatureToPdf(params: {
    clientId: string;
    clientKey: string;
    accessToken: string;
    username?: string;
    certificate: string;
    certificateChain: string[];
    hashDoc: MisaHashDocPayload;
    signature: string;
  }): Promise<Buffer> {
    const config = await this.getMisaAppConfig();
    const esrmDocumentUrl = config.esrmApiUrl.replace(
      /\/general\/?$/i,
      '/document',
    );
    const url = `${esrmDocumentUrl}/api/v1/documents/attachment`;
    this.logger.log(`[MISA] attachSignatureToPdf → POST ${url}`);

    const chain = (params.certificateChain || []).filter(
      (c) => typeof c === 'string' && c.trim().length > 0,
    );
    const pdfDoc = this.buildPdfAttachmentRequest(
      params.hashDoc,
      params.signature,
    );
    const misaUserName = await this.resolveMisaUserName(params.username);

    const { response, data } = await this.misaAuthorizedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      clientId: params.clientId,
      clientKey: params.clientKey,
      accessToken: params.accessToken,
      userName: misaUserName,
      body: JSON.stringify({
        certificate: params.certificate,
        certificateChain: chain,
        pdfDocs: [pdfDoc],
      }),
    });

    if (!response.ok) {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        `MISA gắn chữ ký PAdES thất bại: ${this.formatMisaError(data, response.statusText)}`,
      );
    }

    const pdfDocs = data?.pdfDocs || data?.data?.pdfDocs || [];
    const attached = pdfDocs[0];
    const signedBase64 =
      attached?.document ||
      attached?.Document ||
      attached?.signedFile ||
      attached?.SignedFile;
    if (!signedBase64 || typeof signedBase64 !== 'string') {
      throw misaError(
        'MISA_PROVIDER_ERROR',
        'MISA attachment không trả về file PDF đã ký.',
      );
    }

    return Buffer.from(signedBase64, 'base64');
  }

  async getSigningInitPayload(
    transactionId: string,
    documentId: number,
    username: string,
  ): Promise<MisaSigningInitPayload | null> {
    const session = await this.prisma.signingSession.findFirst({
      where: {
        provider: 'MISA_ESIGN',
        providerTxId: transactionId,
        documentId,
        username,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!session?.initPayload || typeof session.initPayload !== 'object') {
      return null;
    }
    const payload = session.initPayload as MisaSigningInitPayload;
    if (!payload.hashDoc || !payload.attachmentId) return null;
    return payload;
  }

  async finalizePadesPdf(params: {
    signerUsername: string;
    transactionId: string;
    accessToken?: string;
    signature?: string;
    documentId: number;
  }): Promise<{
    files: Array<{ attachmentId: number; signedPdf: Buffer }>;
    sessionId?: string;
  }> {
    const initPayload = await this.getSigningInitPayload(
      params.transactionId,
      params.documentId,
      params.signerUsername,
    );
    if (!initPayload) {
      throw misaError(
        'MISA_SESSION_NOT_FOUND',
        'Không tìm thấy phiên hash MISA. Vui lòng khởi tạo ký lại.',
      );
    }

    const config = await this.getMisaAppConfig();
    const clientId = config.clientId;
    const clientKey = config.clientKey;
    const token = await this.resolveSigningAccessToken({
      clientId,
      clientKey,
      accessToken: params.accessToken,
      username: params.signerUsername,
    });

    const status = await this.checkStatus(
      clientId,
      clientKey,
      token,
      params.transactionId,
      params.signerUsername,
    );
    if (status.status !== 'success') {
      throw misaError(
        misaTxErrorCode(status.status),
        `Giao dịch MISA chưa hoàn tất (trạng thái: ${status.status}).`,
      );
    }

    const sessionFiles = misaSessionFiles(initPayload);
    const single = sessionFiles.length === 1;
    const files: Array<{ attachmentId: number; signedPdf: Buffer }> = [];
    for (const f of sessionFiles) {
      const signature = pickMisaSignature(
        f.hashDoc,
        status,
        single,
        params.signature,
      );
      if (!signature) {
        throw misaError(
          'MISA_PROVIDER_ERROR',
          `MISA chưa trả về dữ liệu chữ ký cho file PDF #${f.attachmentId}.`,
        );
      }
      files.push({
        attachmentId: f.attachmentId,
        signedPdf: await this.attachSignatureToPdf({
          clientId,
          clientKey,
          accessToken: token,
          username: params.signerUsername,
          certificate: initPayload.certificate,
          certificateChain: initPayload.certificateChain,
          hashDoc: f.hashDoc,
          signature,
        }),
      });
    }

    const session = await this.prisma.signingSession.findFirst({
      where: {
        provider: 'MISA_ESIGN',
        providerTxId: params.transactionId,
        documentId: params.documentId,
        username: params.signerUsername,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (session) {
      await this.prisma.signingSession.update({
        where: { id: session.id },
        data: {
          status: 'completed',
          consumedAt: new Date(),
          callbackPayload: {
            attachmentId: initPayload.attachmentId,
            attachmentIds: files.map((f) => f.attachmentId),
            pades: true,
          },
        },
      });
    }

    return { files, sessionId: session?.id };
  }
}
