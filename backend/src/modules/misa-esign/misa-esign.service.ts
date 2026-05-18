import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { PDFDocument } from 'pdf-lib';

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

@Injectable()
export class MisaEsignService {
  private readonly logger = new Logger(MisaEsignService.name);
  private tokenCache: Map<string, { token: string; expiresAt: number }> = new Map();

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
      throw new BadRequestException('MISA eSign chưa được cấu hình hoặc chưa được kích hoạt.');
    }
    const apiConfig = (app.apiConfig || {}) as any;

    // 1. Base URL (Init API URL field trong Admin UI)
    const baseURL = (apiConfig.initApiUrl || 'https://testesignappv1.misa.vn').replace(/\/+$/, '');

    // 2. Client ID/Secret (Ưu tiên dùng key chuẩn từ form Admin)
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey = apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    // 3. Tự động suy luận endpoints nếu không có custom field (Field tùy chỉnh ở cuối form)
    // Tự động điều chỉnh linh hoạt dựa trên Sandbox (testesignapp) hay Production (esignapp.misa.vn)
    const isSandbox = baseURL.toLowerCase().includes('testesignapp');
    
    // authApiUrl: URL prefix cho authentication (mặc định trỏ vào webdev/api/auth cho test, /api/auth cho prod)
    const defaultAuthPrefix = isSandbox ? '/webdev/api/auth' : '/api/auth';
    const authApiUrl = (apiConfig.authApiUrl || `${baseURL}${defaultAuthPrefix}`).replace(/\/+$/, '');
    
    // esrmApiUrl: URL prefix cho Remote Signing (mặc định trỏ vào /external/esrm/service/general cho cả Sandbox và Prod)
    const defaultEsrmPrefix = '/external/esrm/service/general';
    const esrmApiUrl = (apiConfig.esrmApiUrl || `${baseURL}${defaultEsrmPrefix}`).replace(/\/+$/, '');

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
      apiConfig 
    };
  }

  private isOtpRequired(payload: any) {
    const code = payload?.status?.errorCode ?? payload?.errorCode ?? payload?.status?.code ?? payload?.code;
    if (Number(code) === 122) return true;
    const message = String(payload?.status?.message || payload?.userMsg || payload?.error || '').toLowerCase();
    return message.includes('2fa') || message.includes('two-factor') || message.includes('otp');
  }

  private storeToken(cacheKey: string, rawExpiresIn: number, token?: string) {
    if (!token) return;
    const expiresInSec = Math.min(rawExpiresIn || 3600, 86400);
    this.tokenCache.set(cacheKey, {
      token,
      expiresAt: Date.now() + expiresInSec * 1000,
    });
  }

  private formatMisaError(data: any, fallback: string) {
    const base = data?.userMsg || data?.status?.message || data?.error || fallback;
    const failures = data?.validationFailures;
    if (Array.isArray(failures) && failures.length > 0) {
      const detail = failures
        .map((f: any) => {
          if (typeof f === 'string') return f;
          return [f?.field, f?.message, f?.errorMessage].filter(Boolean).join(': ');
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
    signerId: number,
    overrideBase64?: string,
  ): Promise<string> {
    const cleaned = (overrideBase64 || '').replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
    if (cleaned) return cleaned;

    const misaImages = await this.usersService.listMisaSignatureImages(signerId);
    const firstMisa = misaImages.data?.[0]?.imageBase64;
    if (firstMisa) return firstMisa;

    throw new BadRequestException(
      'Chưa có ảnh chữ ký MISA. Vào Hồ sơ → Cấu hình Ký số → Ảnh chữ ký MISA eSign, hoặc chọn ảnh khi ký.',
    );
  }

  private resolveLogoImageBase64(apiConfig: Record<string, unknown>) {
    const fromConfig =
      (typeof apiConfig.logoImageBase64 === 'string' && apiConfig.logoImageBase64) ||
      (typeof apiConfig.LogoImage === 'string' && apiConfig.LogoImage) ||
      '';
    return fromConfig.replace(/^data:image\/[a-z+]+;base64,/i, '').trim() || TRANSPARENT_PNG_BASE64;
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
    userId?: number,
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
    else if (userId) {
      try {
        const userConfig = await this.usersService.getSignatureConfig(userId, true);
        if (userConfig.data.provider === 'MISA_ESIGN' && userConfig.data.username) {
          finalUserName = userConfig.data.username;
          finalPassword = (userConfig.data as any).password || undefined;
        }
      } catch (e) {
        this.logger.warn(`getAccessToken: Không tìm thấy cấu hình chữ ký số của userId=${userId}`);
      }
    }

    // 3. Ưu tiên 3: Nếu vẫn chưa có, lấy từ tham số đơn lẻ truyền vào hoặc fallback về admin config
    if (!finalUserName || !finalPassword) {
      finalUserName = finalUserName || userName || config.apiConfig?.userName || undefined;
      finalPassword = finalPassword || password || config.apiConfig?.password || undefined;
    }

    if (!finalUserName || !finalPassword) {
      throw new BadRequestException(
        'MISA eSign yêu cầu userName và password để lấy access token. ' +
          'Vui lòng cấu hình trong trang Thông tin cá nhân > Cấu hình Ký số.',
      );
    }

    // Dùng token cache để tránh gọi lại API liên tục
    const cacheKey = `${finalClientId}_${finalUserName}`;
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
      this.logger.debug(`getAccessToken: Dùng cached token cho ${finalUserName}`);
      return cached.token;
    }

    if (!config.authApiUrl) {
      throw new BadRequestException(
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    // CONFIRMED: login endpoint mặc định = /api/v1/auth/login-api
    const loginUrl = `${config.authApiUrl}${config.loginEndpoint}`;
    this.logger.log(`[MISA] getAccessToken → POST ${loginUrl} | user=${finalUserName}`);

    try {
      const response = await fetch(loginUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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
        throw new BadRequestException(
          `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
            `Preview: ${rawText.slice(0, 300)}`,
        );
      }

      if (!response.ok || data?.status?.error) {
        if (this.isOtpRequired(data)) {
          throw new BadRequestException(
            'MISA eSign yêu cầu xác thực OTP. Vui lòng đăng nhập qua luồng OTP SMS.',
          );
        }
        const errMsg = data?.userMsg || data?.status?.message || data?.error || response.statusText;
        throw new BadRequestException(
          `MISA eSign đăng nhập thất bại (HTTP ${response.status}): ${errMsg}`,
        );
      }

      // MISA trả về accessToken (cho luồng quản lý chung) và remoteSigningAccessToken (dành riêng cho việc ký số/lấy chứng thư)
      // Để các API của ESRM (/Certificates/by-userId, /Signing/hash, /status) hoạt động thành công không bị lỗi 401,
      // chúng ta BẮT BUỘC phải ưu tiên sử dụng remoteSigningAccessToken (chứa claim "remote_signing": "access").
      const finalToken = data.data?.remoteSigningAccessToken || data.data?.accessToken || data.accessToken;

      // MISA trả expiresIn hoặc expires_in trong data.data hoặc data trực tiếp
      const rawExpiresIn = 
        data.data?.expiresIn || 
        data.data?.expires_in || 
        data.expiresIn || 
        data.expires_in || 
        3600;

      // Hạn chế giữ token quá lâu: Tối đa 1 ngày (86400 giây) sẽ lấy lại token 1 lần theo yêu cầu của user
      const expiresInSec = Math.min(rawExpiresIn, 86400);

      if (finalToken) {
        this.storeToken(cacheKey, rawExpiresIn, finalToken);
        const isRemoteToken = !!data.data?.remoteSigningAccessToken;
        this.logger.log(
          `[MISA] ✅ getAccessToken thành công (Loại: ${isRemoteToken ? 'remoteSigningAccessToken' : 'accessToken'}), ` +
          `cached ${expiresInSec}s (MISA gốc trả: ${rawExpiresIn}s)`
        );
      } else {
        this.logger.warn(`[MISA] Phản hồi OK nhưng không có token hợp lệ. Body: ${rawText.slice(0, 400)}`);
      }

      return finalToken;
    } catch (error) {
      this.logger.error(`[MISA] getAccessToken Error: ${error.message}`);
      throw error;
    }
  }

  async loginWithPassword(params: {
    userName?: string;
    password?: string;
    userId?: number;
  }) {
    const { userName, password, userId } = params;
    let finalUserName = userName;
    let finalPassword = password;

    const config = await this.getMisaAppConfig();

    if ((!finalUserName || !finalPassword) && userId) {
      try {
        const userConfig = await this.usersService.getSignatureConfig(userId, true);
        if (userConfig.data.provider === 'MISA_ESIGN' && userConfig.data.username) {
          finalUserName = finalUserName || userConfig.data.username;
          finalPassword = finalPassword || (userConfig.data as any).password || undefined;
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
      throw new BadRequestException(
        'MISA eSign yêu cầu userName và password để đăng nhập. ' +
          'Vui lòng cấu hình trong trang Thông tin cá nhân > Cấu hình Ký số.',
      );
    }

    if (!config.authApiUrl) {
      throw new BadRequestException(
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    const loginUrl = `${config.authApiUrl}${config.loginEndpoint}`;
    this.logger.log(`[MISA] loginWithPassword → POST ${loginUrl} | user=${finalUserName}`);

    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: finalUserName, password: finalPassword }),
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new BadRequestException(
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      if (this.isOtpRequired(data)) {
        return {
          requiresOtp: true,
          userName: finalUserName,
        };
      }
      const errMsg = data?.userMsg || data?.status?.message || data?.error || response.statusText;
      throw new BadRequestException(
        `MISA eSign đăng nhập thất bại (HTTP ${response.status}): ${errMsg}`,
      );
    }

    const finalToken = data.data?.remoteSigningAccessToken || data.data?.accessToken || data.accessToken;
    const rawExpiresIn =
      data.data?.expiresIn ||
      data.data?.expires_in ||
      data.expiresIn ||
      data.expires_in ||
      3600;
    const cacheKey = `${config.clientId}_${finalUserName}`;
    this.storeToken(cacheKey, rawExpiresIn, finalToken);

    return {
      requiresOtp: false,
      userName: finalUserName,
      accessToken: finalToken,
      refreshToken: data.data?.refreshToken || data.refreshToken,
      expiresIn: rawExpiresIn,
      user: data.data?.user || null,
    };
  }

  async verifyOtp(params: { userName: string; code: string; otpType?: number }) {
    const config = await this.getMisaAppConfig();
    if (!config.authApiUrl) {
      throw new BadRequestException(
        'MISA eSign: Chưa cấu hình Auth API URL trong trang Admin > Ứng dụng ký số.',
      );
    }

    const url = `${config.authApiUrl}/api/v1/auth/two-factor-auth`;
    this.logger.log(`[MISA] verifyOtp → POST ${url} | user=${params.userName}`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.clientId ? { clientId: config.clientId, 'x-clientId': config.clientId } : {}),
        ...(config.clientKey ? { clientKey: config.clientKey, 'x-clientKey': config.clientKey } : {}),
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
      throw new BadRequestException(
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      const errMsg = data?.userMsg || data?.status?.message || data?.error || response.statusText;
      throw new BadRequestException(`Xác thực OTP thất bại: ${errMsg}`);
    }

    const finalToken = data.data?.remoteSigningAccessToken || data.data?.accessToken || data.accessToken;
    const rawExpiresIn =
      data.data?.expiresIn ||
      data.data?.expires_in ||
      data.expiresIn ||
      data.expires_in ||
      3600;
    const cacheKey = `${config.clientId}_${params.userName}`;
    this.storeToken(cacheKey, rawExpiresIn, finalToken);

    return {
      accessToken: finalToken,
      refreshToken: data.data?.refreshToken || data.refreshToken,
      expiresIn: rawExpiresIn,
      user: data.data?.user || null,
    };
  }

  async resendOtp(params: { userName: string; language?: string }) {
    const config = await this.getMisaAppConfig();
    if (!config.authApiUrl) {
      throw new BadRequestException(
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
      throw new BadRequestException(
        `MISA eSign trả về phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok || data?.status?.error) {
      const errMsg = data?.userMsg || data?.status?.message || data?.error || response.statusText;
      throw new BadRequestException(`Gửi lại OTP thất bại: ${errMsg}`);
    }

    return { message: 'Đã gửi lại OTP thành công' };
  }

  /**
   * Lấy danh sách chứng thư số của người dùng
   * Endpoint ESRM cần clientId trong header
   */
  async getUserCertificates(clientId?: string, clientKey?: string, accessToken?: string) {
    const config = await this.getMisaAppConfig();
    const finalClientId = clientId || config.clientId;
    const finalClientKey = clientKey || config.clientKey;

    const url = `${config.esrmApiUrl}/api/v1/Certificates/by-userId`;
    this.logger.log(`[MISA] getUserCertificates → GET ${url}`);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-clientId': finalClientId,
          'x-clientKey': finalClientKey,
          AuthorizationRM: accessToken 
            ? (accessToken.startsWith('Bearer ') ? accessToken : `Bearer ${accessToken}`) 
            : '',
        },
      });

      const rawText = await response.text();
      this.logger.log(`[MISA] getUserCertificates HTTP ${response.status}`);
      this.logger.debug(`[MISA] raw: ${rawText.slice(0, 600)}`);

      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new BadRequestException(
          `MISA eSign trả về dữ liệu không hợp lệ: ${rawText.slice(0, 200)}`,
        );
      }

      if (!response.ok) {
        const errMsg = data?.userMsg || data?.status?.message || response.statusText;
        throw new BadRequestException(`Lỗi lấy danh sách chứng thư MISA: ${errMsg}`);
      }

      const certs = Array.isArray(data) ? data : (data?.data || []);
      return certs.filter((c: any) => {
        const status = String(c?.keyStatus || c?.certStatus || 'ACTIVE').toUpperCase();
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
  ) {
    const config = await this.getMisaAppConfig();
    const url = `${config.esrmApiUrl}/api/v1/Certificates/by-certId?certAlias=${encodeURIComponent(certAlias)}`;
    this.logger.log(`[MISA] getCertificateByAlias → GET ${url}`);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-clientId': clientId,
        'x-clientKey': clientKey,
        AuthorizationRM: accessToken.startsWith('Bearer ') ? accessToken : `Bearer ${accessToken}`,
      },
    });

    const rawText = await response.text();
    let data: any;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      throw new BadRequestException(
        `MISA eSign trả về dữ liệu không hợp lệ: ${rawText.slice(0, 200)}`,
      );
    }

    if (!response.ok) {
      throw new BadRequestException(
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
    signerId: number,
  ) {
    const images: Array<{ id: string; name: string; imageBase64: string; source: string }> = [];

    try {
      const cert = await this.getCertificateByAlias(clientId, clientKey, accessToken, certAlias);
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
        const cleaned = String(b64).replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
        if (!cleaned) return;
        images.push({
          id: String(item?.id || item?.signatureId || `misa-${index}`),
          name: String(item?.name || item?.signatureName || `Ảnh chữ ký ${index + 1}`),
          imageBase64: cleaned,
          source: 'misa',
        });
      });

      const single =
        cert?.signatureImage || cert?.defaultSignatureImage || cert?.sampleSignatureImage;
      if (single && typeof single === 'string') {
        const cleaned = single.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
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
      this.logger.warn(`[MISA] getCertificateSignatureImages cert detail: ${err.message}`);
    }

    const stored = await this.usersService.listMisaSignatureImages(signerId, certAlias);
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
      const user = await this.prisma.user.findUnique({
        where: { id: signerId, deletedAt: null },
        select: { signatureImage: true },
      });
      if (user?.signatureImage) {
        const imageBase64 = this.usersService.readSignatureFileBase64(user.signatureImage);
        if (imageBase64) {
          images.push({
            id: 'eoffice-default',
            name: 'Chữ ký E-Office',
            imageBase64,
            source: 'misa_profile' as any,
          });
        }
      }
    }

    if (images.length === 0) {
      throw new BadRequestException(
        'Chưa có ảnh chữ ký MISA hay chữ ký E-Office. Vui lòng vào Hồ sơ cá nhân để cấu hình ảnh chữ ký trước.',
      );
    }

    return images;
  }

  private async buildSignatureInfo(params: {
    documentId: number;
    attachmentId: number;
    signerId: number;
    filePath: string;
    signatureImageBase64?: string;
    logoImageBase64?: string;
  }) {
    const signer = await this.prisma.user.findUnique({
      where: { id: params.signerId },
      select: { fullName: true, email: true, phone: true },
    });

    const drafts = await this.prisma.docSignature.findMany({
      where: {
        documentId: params.documentId,
        attachmentId: params.attachmentId,
        signerId: params.signerId,
        isDraft: true,
      },
      orderBy: { id: 'asc' },
    });

    if (drafts.length === 0) {
      throw new BadRequestException('Chưa có tọa độ chữ ký nháp để gửi MISA.');
    }

    const pdfPath = join(process.cwd(), params.filePath.replace(/^\/+/, ''));
    const pdfBytes = readFileSync(pdfPath);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const pages = pdfDoc.getPages();

    const toPosInfo = (draft: any) => {
      const pageIndex = (draft.page ?? 1) - 1;
      const page = pages[pageIndex];
      if (!page) return null;
      const size = page.getSize();
      const isInitial = draft.signatureType === 'INITIAL';
      const clientSource = String(draft.clientSource ?? 'web');

      let width: number;
      let height: number;
      if (clientSource === 'mobile') {
        const wPercent = draft.wPercent || (isInitial ? 100 / 800 : 180 / 800);
        const hPercent = draft.hPercent || (isInitial ? 48 / 1100 : 72 / 1100);
        width = wPercent * size.width;
        height = hPercent * size.height;
      } else {
        width = isInitial ? 100 : 180;
        height = isInitial ? 48 : 72;
      }

      const x = (draft.xPercent ?? 0) * size.width;
      const y = size.height - (draft.yPercent ?? 0) * size.height - height;

      return {
        positionX: Math.round(x),
        positionY: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
        page: draft.page ?? 1,
      };
    };

    const positions = drafts.map(toPosInfo).filter(Boolean) as Array<{
      positionX: number;
      positionY: number;
      width: number;
      height: number;
      page: number;
    }>;

    if (positions.length === 0) {
      throw new BadRequestException('Tọa độ chữ ký nháp không hợp lệ.');
    }

    const primary = positions[0];
    const config = await this.getMisaAppConfig();
    const signatureImage = await this.resolveSignatureImageBase64(
      params.signerId,
      params.signatureImageBase64,
    );
    const logoImage = params.logoImageBase64 || this.resolveLogoImageBase64(config.apiConfig);

    return {
      TextColor: 0,
      PositionX: primary.positionX,
      PositionY: primary.positionY,
      Width: primary.width,
      Height: primary.height,
      FontSize: 12,
      Page: primary.page,
      SignatureName: signer?.fullName || 'Nguoi ky',
      HashAlgorithm: 'SHA256',
      SignatureImage: signatureImage,
      LogoImage: logoImage,
      RenderingMode: 2,
      SignatureDescription: {
        SignedBy: signer?.fullName || 'Nguoi ky',
        ShowSignedDate: true,
        Location: 'E-Office',
        Reason: 'Ky van ban E-Office',
        Contact: signer?.email || signer?.phone || 'N/A',
      },
      SignaturePosInfos: positions.slice(1).map((pos) => ({
        positionX: pos.positionX,
        positionY: pos.positionY,
        width: pos.width,
        height: pos.height,
        page: pos.page,
      })),
    };
  }

  private async hashPdfWithMisa(params: {
    clientId: string;
    clientKey: string;
    certificate: string;
    certificateChain: string[];
    filePath: string;
    documentId: number;
    attachmentId: number;
    signerId: number;
    signatureImageBase64?: string;
  }) {
    const config = await this.getMisaAppConfig();
    const esrmDocumentUrl = config.esrmApiUrl.replace(/\/general\/?$/i, '/document');
    const url = `${esrmDocumentUrl}/api/v1/documents/hash`;
    this.logger.log(`[MISA] hashPdfWithMisa → POST ${url}`);

    const signatureInfo = await this.buildSignatureInfo({
      documentId: params.documentId,
      attachmentId: params.attachmentId,
      signerId: params.signerId,
      filePath: params.filePath,
      signatureImageBase64: params.signatureImageBase64,
    });

    const fullPath = join(process.cwd(), params.filePath.replace(/^\/+/, ''));
    const fileBytes = readFileSync(fullPath);
    const fileBase64 = fileBytes.toString('base64');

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
      throw new BadRequestException(
        `MISA hash phản hồi không hợp lệ (HTTP ${response.status}). ` +
          `Preview: ${rawText.slice(0, 300)}`,
      );
    }

    if (!response.ok) {
      throw new BadRequestException(
        `MISA hash thất bại: ${this.formatMisaError(data, response.statusText)}`,
      );
    }

    const pdfDocs = data?.pdfDocs || data?.data?.pdfDocs || [];
    const hashDoc = pdfDocs[0];
    const digest = hashDoc?.digest || hashDoc?.Digest;
    if (!hashDoc || !digest) {
      throw new BadRequestException('MISA hash không trả về digest hợp lệ.');
    }

    return {
      ...hashDoc,
      documentId: hashDoc.documentId || hashDoc.DocumentId,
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
    userId: string;
    documentId: number;
    attachmentId: number;
    filePath: string;
    fileName: string;
    certificate: string;
    certificateChain: string[];
    reason?: string;
    signerId: number;
    signatureImageBase64?: string;
  }) {
    const { clientId, clientKey, accessToken, certAlias, userId, documentId, attachmentId, filePath, fileName, certificate, certificateChain, reason, signerId, signatureImageBase64 } = params;
    const config = await this.getMisaAppConfig();
    const esrmSigningUrl = config.esrmApiUrl.replace(/\/general\/?$/i, '/signing');
    const url = `${esrmSigningUrl}/api/v1/Signing/hash`;
    this.logger.log(`[MISA] initiateSigning → POST ${url}`);

    const hashDoc = await this.hashPdfWithMisa({
      clientId,
      clientKey,
      certificate,
      certificateChain,
      filePath,
      documentId,
      attachmentId,
      signerId,
      signatureImageBase64,
    });

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'x-clientId': clientId,
          'x-clientKey': clientKey,
          AuthorizationRM: accessToken
            ? (accessToken.startsWith('Bearer ') ? accessToken : `Bearer ${accessToken}`)
            : '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          DataToBeDisplayed: reason || 'Ky van ban E-Office',
          UserId: userId,
          CertAlias: certAlias,
          Documents: [
            {
              DocumentId: hashDoc.documentId,
              FileToSign: hashDoc.digest,
              DocumentName: fileName,
            },
          ],
        }),
      });

      const rawText = await response.text();
      this.logger.log(`[MISA] initiateSigning HTTP ${response.status}`);

      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new BadRequestException(
          `MISA eSign phản hồi không hợp lệ: ${rawText.slice(0, 200)}`,
        );
      }

      if (!response.ok) {
        throw new BadRequestException(
          `Lỗi khởi tạo giao dịch ký MISA: ${data?.userMsg || data?.status?.message || response.statusText}`,
        );
      }

      return data.transactionId || data.data?.transactionId || data.data?.transaction_id;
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
  ) {
    const config = await this.getMisaAppConfig();
    const esrmSigningUrl = config.esrmApiUrl.replace(/\/general\/?$/i, '/signing');
    const url = `${esrmSigningUrl}/api/v1/Signing/status/${transactionId}`;
    this.logger.log(`[MISA] checkStatus → GET ${url}`);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'x-clientId': clientId,
          'x-clientKey': clientKey,
          AuthorizationRM: accessToken 
            ? (accessToken.startsWith('Bearer ') ? accessToken : `Bearer ${accessToken}`) 
            : '',
        },
      });

      const rawText = await response.text();
      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new BadRequestException(`MISA eSign phản hồi không hợp lệ: ${rawText.slice(0, 200)}`);
      }

      if (!response.ok) {
        throw new BadRequestException(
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
        if (['success', 'succeeded', 'completed'].includes(s)) normalizedStatus = 'success';
        else if (['pending', 'processing', 'waiting'].includes(s)) normalizedStatus = 'pending';
        else if (['rejected', 'reject'].includes(s)) normalizedStatus = 'rejected';
        else if (['expired', 'timeout'].includes(s)) normalizedStatus = 'expired';
        else if (['failed', 'fail', 'error'].includes(s)) normalizedStatus = 'failed';
      }

      const sigPayload = data.data?.signatures?.[0] || data.signatures?.[0];

      return {
        status: normalizedStatus,
        signature: data.data?.signature || sigPayload?.signature,
        signatureHash:
          data.data?.signature ||
          data.data?.signatureValue ||
          data.data?.signatureHash ||
          sigPayload?.signature,
        certSerial: data.data?.certSerial || data.data?.serialNumber || data.data?.certificateSerial,
        certSubject: data.data?.certSubject || data.data?.subjectName || data.data?.certificateSubject,
        transactionId,
      };
    } catch (error) {
      this.logger.error(`[MISA] checkStatus Error: ${error.message}`);
      throw error;
    }
  }
}
