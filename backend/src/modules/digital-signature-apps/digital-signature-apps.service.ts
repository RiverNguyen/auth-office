import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDigitalSignatureAppDto } from './dto/create-ca-app.dto';
import { UpdateDigitalSignatureAppDto } from './dto/update-ca-app.dto';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@Injectable()
export class DigitalSignatureAppsService {
  constructor(private prisma: PrismaService) {}

  private readonly providerRequirements: Record<
    string,
    {
      displayName: string;
      requireInitApi: boolean;
      requireAuthWhenInit: boolean;
    }
  > = {
    VNPT_SMARTCA: {
      displayName: 'VNPT SmartCA',
      requireInitApi: true,
      requireAuthWhenInit: true,
    },
    VIETTEL_CA: {
      displayName: 'Viettel-CA',
      requireInitApi: false,
      requireAuthWhenInit: true,
    },
    FPT_CA: {
      displayName: 'FPT-CA',
      requireInitApi: false,
      requireAuthWhenInit: true,
    },
    BKAV_CA: {
      displayName: 'BKAV-CA',
      requireInitApi: false,
      requireAuthWhenInit: true,
    },
    MISA_ESIGN: {
      displayName: 'MISA eSign',
      requireInitApi: true,
      requireAuthWhenInit: true,
    },
  };

  private normalizeCode(code: string) {
    return code.trim().toUpperCase();
  }

  private normalizeApiConfig(apiConfig: unknown) {
    if (apiConfig && typeof apiConfig === 'object' && !Array.isArray(apiConfig)) {
      return apiConfig as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  }

  private validateActivationReadiness(params: {
    code: string;
    urlTemplate: string;
    apiConfig: unknown;
    isEnabled: boolean;
    isDefault: boolean;
  }) {
    const { code, isEnabled, isDefault } = params;
    const providerRule = this.providerRequirements[code];
    const providerName = providerRule?.displayName || code;
    const urlTemplate = String(params.urlTemplate || '').trim();
    const apiConfig = this.normalizeApiConfig(params.apiConfig);

    if (isDefault && !isEnabled) {
      throw new BadRequestException(
        'Không thể đặt mặc định cho ứng dụng đang tắt',
      );
    }

    if (!isEnabled) return;

    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(urlTemplate)) {
      throw new BadRequestException(
        'URL Template phải là deeplink hợp lệ (ví dụ: vnptsmartca://...)',
      );
    }

    if (!urlTemplate.includes('{documentId}') && !urlTemplate.includes('{tranId}')) {
      throw new BadRequestException(
        'URL Template cần có {documentId} hoặc {tranId}',
      );
    }

    if (!urlTemplate.includes('{callbackUrl}') && !urlTemplate.includes('{encodedCallbackUrl}')) {
      throw new BadRequestException(
        'URL Template cần có {callbackUrl} hoặc {encodedCallbackUrl}',
      );
    }

    const initApiUrl =
      typeof apiConfig.initApiUrl === 'string' ? apiConfig.initApiUrl.trim() : '';
    if (initApiUrl && !/^https?:\/\//i.test(initApiUrl)) {
      throw new BadRequestException(
        'initApiUrl phải bắt đầu bằng http:// hoặc https://',
      );
    }

    const clientId =
      typeof apiConfig.clientId === 'string' ? apiConfig.clientId.trim() : '';
    const clientSecret =
      typeof apiConfig.clientSecret === 'string'
        ? apiConfig.clientSecret.trim()
        : '';
    const apiKey =
      typeof apiConfig.apiKey === 'string' ? apiConfig.apiKey.trim() : '';
    const initHeaders =
      apiConfig.initApiHeaders && typeof apiConfig.initApiHeaders === 'object'
        ? (apiConfig.initApiHeaders as Record<string, unknown>)
        : {};
    const authorizationHeader =
      typeof initHeaders.Authorization === 'string'
        ? initHeaders.Authorization.trim()
        : '';
    const headerApiKey =
      typeof initHeaders['X-API-Key'] === 'string'
        ? initHeaders['X-API-Key'].trim()
        : typeof initHeaders['x-api-key'] === 'string'
          ? initHeaders['x-api-key'].trim()
          : '';

    const callbackTemplate =
      typeof apiConfig.callbackUrlTemplate === 'string'
        ? apiConfig.callbackUrlTemplate
        : '';
    if (callbackTemplate) {
      if (!callbackTemplate.includes('{documentId}')) {
        throw new BadRequestException(
          'callbackUrlTemplate cần chứa biến {documentId}',
        );
      }
      if (!callbackTemplate.includes('{provider}')) {
        throw new BadRequestException(
          'callbackUrlTemplate cần chứa biến {provider}',
        );
      }
    }

    if (providerRule?.requireInitApi && !initApiUrl) {
      throw new BadRequestException(
        `${providerName} cần initApiUrl để backend tạo giao dịch trước khi deeplink`,
      );
    }

    if (
      providerRule?.requireAuthWhenInit &&
      initApiUrl &&
      !(authorizationHeader || (clientId && clientSecret) || apiKey || headerApiKey)
    ) {
      throw new BadRequestException(
        `${providerName} cần thông tin xác thực khi dùng initApiUrl: clientId/clientSecret, apiKey hoặc Authorization`,
      );
    }
  }

  private renderTemplate(
    template: string,
    variables: Record<string, string>,
    fieldName: string,
  ) {
    let output = template;
    for (const [k, v] of Object.entries(variables)) {
      output = output.replaceAll(`{${k}}`, v);
    }
    const unresolved = output.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
    if (unresolved.length > 0) {
      throw new BadRequestException(
        `${fieldName} còn biến chưa khai báo: ${[...new Set(unresolved)].join(', ')}`,
      );
    }
    return output;
  }

  async findAll(branchId: number | null) {
    return (this.prisma as any).digitalSignatureApp.findMany({
      where: {
        OR: [{ branchId: null }, branchId ? { branchId } : { id: -1 }],
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async findOne(id: number) {
    const app = await (this.prisma as any).digitalSignatureApp.findUnique({
      where: { id },
    });
    if (!app)
      throw new NotFoundException(`Không tìm thấy ứng dụng ký số #${id}`);
    return app;
  }

  async create(dto: CreateDigitalSignatureAppDto, branchId: number | null) {
    const normalizedCode = this.normalizeCode(dto.code);
    const createData = {
      ...dto,
      name: dto.name.trim(),
      code: normalizedCode,
      label: dto.label.trim(),
      urlTemplate: dto.urlTemplate.trim(),
      apiConfig: this.normalizeApiConfig(dto.apiConfig),
    };

    this.validateActivationReadiness({
      code: createData.code,
      urlTemplate: createData.urlTemplate,
      apiConfig: createData.apiConfig,
      isEnabled: createData.isEnabled ?? true,
      isDefault: createData.isDefault ?? false,
    });

    const existing = await (this.prisma as any).digitalSignatureApp.findFirst({
      where: { branchId, code: normalizedCode },
    });
    if (existing) {
      throw new BadRequestException(
        `Mã ứng dụng '${normalizedCode}' đã tồn tại cho chi nhánh này`,
      );
    }

    if (createData.isDefault) {
      await (this.prisma as any).digitalSignatureApp.updateMany({
        where: { branchId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return (this.prisma as any).digitalSignatureApp.create({
      data: {
        ...createData,
        branchId,
      },
    });
  }

  async update(id: number, dto: UpdateDigitalSignatureAppDto) {
    const app = await this.findOne(id);

    const normalizedCode =
      typeof dto.code === 'string' ? this.normalizeCode(dto.code) : app.code;

    const merged = {
      code: normalizedCode,
      urlTemplate:
        typeof dto.urlTemplate === 'string' ? dto.urlTemplate.trim() : app.urlTemplate,
      apiConfig:
        dto.apiConfig !== undefined
          ? this.normalizeApiConfig(dto.apiConfig)
          : this.normalizeApiConfig(app.apiConfig),
      isEnabled:
        typeof dto.isEnabled === 'boolean' ? dto.isEnabled : app.isEnabled,
      isDefault:
        typeof dto.isDefault === 'boolean' ? dto.isDefault : app.isDefault,
    };

    this.validateActivationReadiness(merged);

    if (normalizedCode !== app.code) {
      const existed = await (this.prisma as any).digitalSignatureApp.findFirst({
        where: {
          branchId: app.branchId,
          code: normalizedCode,
          id: { not: id },
        },
      });
      if (existed) {
        throw new BadRequestException(
          `Mã ứng dụng '${normalizedCode}' đã tồn tại cho chi nhánh này`,
        );
      }
    }

    if (dto.isDefault) {
      await (this.prisma as any).digitalSignatureApp.updateMany({
        where: { branchId: app.branchId, isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
    }

    const updateData: Record<string, unknown> = { ...dto };
    if (typeof dto.name === 'string') updateData.name = dto.name.trim();
    if (typeof dto.code === 'string') updateData.code = normalizedCode;
    if (typeof dto.label === 'string') updateData.label = dto.label.trim();
    if (typeof dto.urlTemplate === 'string') {
      updateData.urlTemplate = dto.urlTemplate.trim();
    }
    if (dto.apiConfig !== undefined) {
      updateData.apiConfig = this.normalizeApiConfig(dto.apiConfig);
    }

    return (this.prisma as any).digitalSignatureApp.update({
      where: { id },
      data: updateData as any,
    });
  }

  async remove(id: number) {
    await this.findOne(id);
    return (this.prisma as any).digitalSignatureApp.delete({
      where: { id },
    });
  }

  async setDefault(id: number) {
    const app = await this.findOne(id);

    this.validateActivationReadiness({
      code: app.code,
      urlTemplate: app.urlTemplate,
      apiConfig: app.apiConfig,
      isEnabled: app.isEnabled,
      isDefault: true,
    });

    await (this.prisma as any).$transaction([
      (this.prisma as any).digitalSignatureApp.updateMany({
        where: { branchId: app.branchId, isDefault: true },
        data: { isDefault: false },
      }),
      (this.prisma as any).digitalSignatureApp.update({
        where: { id },
        data: { isDefault: true },
      }),
    ]);

    return { message: 'Đã đặt làm mặc định thành công' };
  }

  async migrateFromSettings(branchId: number | null) {
    const caSettings = await this.prisma.systemSetting.findMany({
      where: { group: 'ca', branchId },
    });

    const settings: Record<string, string> = {};
    caSettings.forEach((s) => {
      if (s.value !== null) settings[s.key] = s.value;
    });

    const enabledRaw = settings.mobile_signing_enabled_providers || '';
    const defaultProvider = settings.mobile_signing_default_provider || '';
    const providerMapRaw = settings.mobile_signing_provider_map || '{}';
    const providerLabelsRaw = settings.mobile_signing_provider_labels || '{}';

    const enabled = enabledRaw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    let providerMap: Record<string, string> = {};
    let providerLabels: Record<string, string> = {};

    try {
      providerMap = JSON.parse(providerMapRaw);
      providerLabels = JSON.parse(providerLabelsRaw);
    } catch {
      // Ignore errors
    }

    const createdApps: any[] = [];

    for (const code of enabled) {
      const existing = await (this.prisma as any).digitalSignatureApp.findFirst({
        where: { branchId, code },
      });
      if (existing) continue;

      const app = await (this.prisma as any).digitalSignatureApp.create({
        data: {
          branchId,
          code,
          name: providerLabels[code] || code,
          label: providerLabels[code] || code,
          urlTemplate: providerMap[code] || '',
          isDefault: code === defaultProvider,
          isEnabled: true,
        },
      });
      createdApps.push(app);
    }

    return {
      message: `Đã chuyển đổi thành công ${createdApps.length} ứng dụng`,
      data: createdApps,
    };
  }

  async testConnection(id: number) {
    const app = await this.findOne(id);
    const cfg =
      app.apiConfig && typeof app.apiConfig === 'object'
        ? (app.apiConfig as Record<string, unknown>)
        : {};
    const initApiUrl =
      typeof cfg.initApiUrl === 'string' ? cfg.initApiUrl.trim() : '';

    if (!initApiUrl) {
      throw new BadRequestException(
        'Chưa cấu hình initApiUrl trong API Config',
      );
    }

    const vars: Record<string, string> = {
      documentId: '1',
      username: '1',
      userId: '1',
      provider: app.code,
      callbackUrl:
        'eoffice-bateco://signature-success?documentId=1&provider=' + app.code,
    };

    for (const [k, v] of Object.entries(cfg)) {
      if (
        typeof v === 'string' ||
        typeof v === 'number' ||
        typeof v === 'boolean'
      ) {
        vars[k] = String(v);
      }
    }

    const methodRaw =
      typeof cfg.initApiMethod === 'string'
        ? cfg.initApiMethod.toUpperCase()
        : 'POST';
    const method = ['GET', 'POST', 'PUT', 'PATCH'].includes(methodRaw)
      ? methodRaw
      : 'POST';
    const timeoutMsRaw =
      typeof cfg.timeoutMs === 'number'
        ? cfg.timeoutMs
        : Number(cfg.timeoutMs ?? 10000);
    const timeoutMs = Number.isFinite(timeoutMsRaw)
      ? Math.max(1000, timeoutMsRaw)
      : 10000;

    const headersCfg =
      cfg.initApiHeaders && typeof cfg.initApiHeaders === 'object'
        ? (cfg.initApiHeaders as Record<string, unknown>)
        : {};
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(headersCfg)) {
      const raw =
        typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
          ? String(v)
          : '';
      headers[k] = this.renderTemplate(raw, vars, `initApiHeaders.${k}`);
    }
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';

    const bodyTemplate =
      cfg.initApiBody && typeof cfg.initApiBody === 'object'
        ? (cfg.initApiBody as Record<string, unknown>)
        : {
            documentId: '{documentId}',
            username: '{username}',
            provider: '{provider}',
            callbackUrl: '{callbackUrl}',
          };
    const body = JSON.parse(
      this.renderTemplate(JSON.stringify(bodyTemplate), vars, 'initApiBody'),
    );

    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(initApiUrl, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const rawText = await res.text();
      let parsed: unknown = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = rawText || null;
      }

      let friendlyMessage = 'Kết nối CA thành công';
      let success = res.ok;
      if (!res.ok) {
        if (res.status === 405) {
          friendlyMessage = `Kết nối CA thành công (Nhận phản hồi HTTP 405 từ máy chủ)`;
          success = true;
        } else if (res.status === 401 || res.status === 403) {
          friendlyMessage = `Kết nối thành công nhưng thông tin xác thực (Client ID, Secret, API Key hoặc Token) bị từ chối (HTTP ${res.status}).`;
        } else if (res.status === 404) {
          friendlyMessage = `Kết nối thành công nhưng đường dẫn API của CA không tồn tại (HTTP 404). Vui lòng kiểm tra lại URL.`;
        } else if (res.status >= 500) {
          friendlyMessage = `Kết nối thành công nhưng máy chủ CA gặp lỗi hệ thống (HTTP ${res.status}).`;
        } else {
          friendlyMessage = `Kết nối thành công nhưng CA trả lỗi HTTP ${res.status}`;
        }
      }

      return {
        success,
        statusCode: res.status,
        latencyMs: Date.now() - start,
        endpoint: initApiUrl,
        method,
        message: friendlyMessage,
        response: parsed,
      };
    } catch (err) {
      throw new BadRequestException(
        `Không thể kết nối API CA: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
