import { BravoEmployeeService } from '../sync/bravo-employee.service';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SignDocumentDto } from './dto/sign-document.dto';
import { RejectSignDto } from './dto/reject-sign.dto';
import { SaveDraftDto } from './dto/save-draft.dto';
import { InitSigningDto } from './dto/init-signing.dto';
import { FinalizeSigningDto } from './dto/finalize-signing.dto';
import { SystemLogService } from '../system-log/system-log.service';
import {
  ApprovalsService,
  STATUS_MAP,
  FINAL_STATUS_MAP,
  NOTIF_TYPE_MAP,
} from '../approvals/approvals.service';
import {
  getDocumentStepInitialSignOverrides,
  resolveDocumentStepInitialSignOnly,
  resolveSigningStatusKey,
} from '../workflows/workflow-step-signing.util';
import { WorkflowStepMailService } from '../mailer/workflow-step-mail.service';
import { MailerService } from '../mailer/mailer.service';
import { appendSigningTimeToSignaturePng } from '../../utils/signature-signing-time.util';
import {
  resolveRequiredAttachmentIds,
  resolveRequiredAttachmentIdsWithFallback,
  isSupportingAttachment,
  resolveSignerSequence,
} from './signature-zone.util';
import { PDFDocument } from 'pdf-lib';
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  copyFileSync,
} from 'fs';
import { join, extname } from 'path';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import { createHash } from 'crypto';
import archiver from 'archiver';
import { MisaEsignService } from '../misa-esign/misa-esign.service';

@Injectable()
export class SignaturesService {
  private readonly logger = new Logger(SignaturesService.name);
  private readonly signOtps = new Map<
    string,
    { otp: string; expiresAt: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly systemLog: SystemLogService,
    private readonly approvalsService: ApprovalsService,
    private readonly workflowStepMail: WorkflowStepMailService,
    private readonly mailerService: MailerService,
    private readonly misaEsignService: MisaEsignService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  private autoPublishIfWorkflowCompleted(
    isCompleted: boolean,
    documentId: number,
    actorUsername: string,
    branchId: number,
  ) {
    if (!isCompleted) return;
    void this.approvalsService.completeWithAutoPublish(
      documentId,
      actorUsername,
      branchId,
    );
  }

  private readonly defaultProviderMap: Record<string, string> = {
    VNPT_SMARTCA:
      'vnptsmartca://sign?documentId={documentId}&callback={callbackUrl}',
    VIETTEL_CA:
      'viettelca://sign?documentId={documentId}&callback={callbackUrl}',
    FPT_CA: 'fptca://sign?documentId={documentId}&callback={callbackUrl}',
    BKAV_CA: 'bkavca://sign?documentId={documentId}&callback={callbackUrl}',
    MISA_ESIGN:
      'misaesign://sign?documentId={documentId}&callback={callbackUrl}',
  };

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
        `${fieldName} còn thiếu biến cấu hình: ${[...new Set(unresolved)].join(', ')}`,
      );
    }
    return output;
  }

  private isProviderSessionRequired(appConfig: Record<string, unknown>) {
    return (
      appConfig.requireFinalizeSession === true ||
      appConfig.enforceProviderSession === true ||
      appConfig.requireProviderConfirmation === true
    );
  }

  private normalizeSessionStatus(value: unknown) {
    const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (['success', 'ok', 'completed', 'done', 'verified'].includes(text)) {
      return 'success';
    }
    if (
      ['failed', 'error', 'cancelled', 'canceled', 'timeout'].includes(text)
    ) {
      return 'failed';
    }
    return 'pending';
  }

  private pickProviderTxId(payload: Record<string, unknown> | null) {
    if (!payload) return null;
    const keys = ['tranId', 'transactionId', 'txId', 'requestId', 'sessionId'];
    for (const key of keys) {
      const value = payload[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
      }
    }
    return null;
  }

  /** 00:00:00 hôm nay (server local). */
  private startOfLocalDay(): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  /** 23:59:59.999 hôm nay — phiên CA có hiệu lực cả ngày sau lần xác nhận đầu. */
  private endOfLocalDay(): Date {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d;
  }

  /**
   * Phiên CA đã xác nhận thành công trong ngày — dùng lại cho các văn bản khác,
   * không cần mở app CA lại (web + mobile).
   */
  private async findReusableSigningSession(
    username: string,
    branchId: number,
    provider: string,
  ) {
    return (this.prisma as any).signingSession.findFirst({
      where: {
        username,
        branchId,
        provider,
        status: 'success',
        expiresAt: { gt: new Date() },
        createdAt: { gte: this.startOfLocalDay() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getActiveSigningSession(
    username: string,
    branchId: number,
    provider?: string,
  ) {
    const where: Record<string, unknown> = {
      username,
      branchId,
      status: 'success',
      expiresAt: { gt: new Date() },
      createdAt: { gte: this.startOfLocalDay() },
    };
    if (provider?.trim()) {
      where.provider = provider.trim().toUpperCase();
    }
    const session = await (this.prisma as any).signingSession.findFirst({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        documentId: true,
        provider: true,
        status: true,
        requireFinalizeSession: true,
        signingUrl: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    return {
      message: session
        ? 'Đã có phiên ký số trong ngày'
        : 'Chưa có phiên ký số trong ngày',
      data: session,
    };
  }

  private async ensureSessionForFinalize(
    sessionId: string | undefined,
    documentId: number,
    username: string,
    branchId: number,
  ) {
    if (!sessionId) return null;

    const now = new Date();
    const session = await (this.prisma as any).signingSession.findFirst({
      where: {
        id: sessionId,
        username,
        branchId,
      },
    });

    if (!session) {
      throw new BadRequestException(
        'Không tìm thấy phiên ký số hợp lệ cho văn bản này',
      );
    }
    if (new Date(session.expiresAt).getTime() <= now.getTime()) {
      throw new BadRequestException(
        'Phiên ký số đã hết hạn, vui lòng thực hiện lại thao tác ký',
      );
    }

    const status = this.normalizeSessionStatus(session.status);
    if (status === 'failed') {
      throw new BadRequestException('Phiên ký số bị lỗi hoặc đã bị hủy');
    }

    if (status !== 'success') {
      // Không được tự động "auto confirm" phiên ký chỉ vì provider không yêu cầu finalize.
      // Phiên chỉ được coi là success khi:
      // - provider callback cập nhật trạng thái, hoặc
      // - người dùng chủ động bấm "Tôi đã ký xong" (sessions/:id/complete).
      throw new BadRequestException(
        'Phiên ký số chưa được xác nhận thành công. Vui lòng hoàn tất ký trên phần mềm CA và nhấn "Tôi đã ký xong" để xác nhận.',
      );
    }

    return session;
  }

  async getSigningSession(
    sessionId: string,
    username: string,
    branchId: number,
  ) {
    const session = await (this.prisma as any).signingSession.findFirst({
      where: { id: sessionId, username, branchId },
      select: {
        id: true,
        documentId: true,
        provider: true,
        status: true,
        requireFinalizeSession: true,
        providerTxId: true,
        signingUrl: true,
        expiresAt: true,
        createdAt: true,
        consumedAt: true,
      },
    });
    if (!session) {
      throw new NotFoundException('Không tìm thấy phiên ký số');
    }
    return {
      message: 'Lấy trạng thái phiên ký số thành công',
      data: session,
    };
  }

  async completeSigningSession(
    sessionId: string,
    username: string,
    branchId: number,
  ) {
    const session = await (this.prisma as any).signingSession.findFirst({
      where: { id: sessionId, username, branchId },
    });
    if (!session) {
      throw new NotFoundException('Không tìm thấy phiên ký số');
    }
    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('Phiên ký số đã hết hạn');
    }

    const updated = await (this.prisma as any).signingSession.update({
      where: { id: sessionId },
      data: {
        status: 'success',
        expiresAt: this.endOfLocalDay(),
        callbackPayload: {
          confirmedFromClient: true,
          confirmedAt: new Date().toISOString(),
        },
      },
    });

    return {
      message: 'Đã xác nhận phiên ký số thành công',
      data: {
        id: updated.id,
        status: updated.status,
      },
    };
  }

  private async callProviderInitApi(
    apiConfig: Record<string, unknown>,
    vars: Record<string, string>,
  ) {
    const initApiUrlRaw = apiConfig.initApiUrl;
    const initApiUrl =
      typeof initApiUrlRaw === 'string' ? initApiUrlRaw.trim() : '';
    if (!initApiUrl) return null;

    const timeoutMsRaw = Number(apiConfig.timeoutMs ?? 10000);
    const timeoutMs = Number.isFinite(timeoutMsRaw)
      ? Math.max(1000, timeoutMsRaw)
      : 10000;

    const methodRawInput = apiConfig.initApiMethod;
    const methodRaw =
      typeof methodRawInput === 'string' ? methodRawInput : 'POST';
    const methodNormalized = methodRaw.toUpperCase();
    const method = ['GET', 'POST', 'PUT', 'PATCH'].includes(methodNormalized)
      ? methodNormalized
      : 'POST';

    const headersRaw = apiConfig.initApiHeaders;
    const headersObj =
      headersRaw && typeof headersRaw === 'object'
        ? (headersRaw as Record<string, unknown>)
        : {};
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(headersObj)) {
      const raw =
        typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
          ? String(v)
          : '';
      headers[k] = this.renderTemplate(raw, vars, `initApiHeaders.${k}`);
    }
    if (!headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const bodyRaw = apiConfig.initApiBody;
    const bodyObj =
      bodyRaw && typeof bodyRaw === 'object'
        ? (bodyRaw as Record<string, unknown>)
        : {
            documentId: '{documentId}',
            username: '{username}',
            provider: '{provider}',
            callbackUrl: '{callbackUrl}',
          };
    const body = JSON.parse(
      this.renderTemplate(JSON.stringify(bodyObj), vars, 'initApiBody'),
    ) as Record<string, unknown>;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(initApiUrl, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      const text = await res.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      } catch {
        // Provider may return plain text.
      }

      if (!res.ok) {
        throw new BadRequestException(
          `Nhà cung cấp CA trả lỗi (${res.status}): ${text || 'Không có nội dung'}`,
        );
      }

      return parsed;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Không gọi được API nhà cung cấp CA: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async getCaSettings(branchId: number | null) {
    const globalRows = await this.prisma.systemSetting.findMany({
      where: { group: 'ca', branchId: null },
    });
    const branchRows = branchId
      ? await this.prisma.systemSetting.findMany({
          where: { group: 'ca', branchId },
        })
      : [];

    const out: Record<string, string> = {};
    for (const row of globalRows) out[row.key] = row.value ?? '';
    for (const row of branchRows) out[row.key] = row.value ?? '';
    return out;
  }

  async getSigningProviders(branchId: number | null) {
    const apps = await this.prisma.digitalSignatureApp.findMany({
      where: {
        OR: [{ branchId: null }, branchId ? { branchId } : { id: -1 }],
        isEnabled: true,
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });

    if (apps.length === 0) {
      return {
        message:
          'Chưa có phần mềm ký số nào được bật trong cấu hình Admin. Vui lòng cấu hình tại trang Admin > Cài đặt ký số.',
        data: { defaultProvider: null, providers: [] },
      };
    }

    const providers = apps.map((app) => ({
      name: app.name,
      code: app.code,
      label: app.label,
      enabled: app.isEnabled,
      urlTemplate: app.urlTemplate,
    }));

    const defaultApp = apps.find((a) => a.isDefault) || apps[0];

    return {
      message: 'Lấy danh sách nhà cung cấp ký số thành công',
      data: { defaultProvider: defaultApp.code, providers },
    };
  }

  async initSigning(
    dto: InitSigningDto,
    username: string,
    branchId: number,
    userId?: string,
  ) {
    const { documentId } = dto;
    // Không gửi provider → dùng mặc định trong Admin (giống GET signatures/providers)
    const defaultProvider = dto.provider
      ? null
      : (await this.getSigningProviders(branchId || null)).data.defaultProvider;
    if (!dto.provider && !defaultProvider) {
      throw new BadRequestException(
        'Chưa có phần mềm ký số nào được bật trong cấu hình Admin.',
      );
    }
    const initProvider = String(dto.provider || defaultProvider).toUpperCase();
    const resolvedUserId =
      userId != null && String(userId).trim()
        ? String(userId).trim()
        : String(username);

    await this.checkSignPermission(documentId, username);

    const reusable = await this.findReusableSigningSession(
      username,
      branchId,
      initProvider,
    );
    if (reusable) {
      return {
        message:
          'Đã có phiên ký số trong ngày. Các lần ký sau không cần mở lại phần mềm CA.',
        data: {
          provider: initProvider,
          signingUrl: reusable.signingUrl,
          callbackUrl: reusable.callbackUrl,
          sessionId: reusable.id,
          sessionStatus: 'success',
          requireFinalizeSession: false,
          reusedSession: true,
          expiresAt: reusable.expiresAt,
          integrationMode: 'reused_daily_session',
          providerSession: reusable.initPayload ?? null,
        },
      };
    }

    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: {
        code: initProvider,
        OR: [{ branchId: null }, { branchId }],
        isEnabled: true,
      },
      orderBy: [{ branchId: 'desc' }],
    });

    let urlTemplate = '';
    let callbackTemplate = '';
    let appConfig: Record<string, unknown> = {};

    if (app) {
      urlTemplate = app.urlTemplate;
      appConfig =
        app.apiConfig && typeof app.apiConfig === 'object'
          ? (app.apiConfig as Record<string, unknown>)
          : {};
      // Get callback from settings
      const ca = await this.getCaSettings(branchId || null);
      const callbackTemplateFromConfig =
        typeof appConfig.callbackUrlTemplate === 'string'
          ? appConfig.callbackUrlTemplate
          : '';
      callbackTemplate =
        callbackTemplateFromConfig ||
        ca.mobile_signing_callback_url ||
        'eoffice-bateco://signature-success?documentId={documentId}&provider={provider}';
    } else {
      throw new BadRequestException(
        `Nhà cung cấp ${initProvider} chưa được cấu hình hoặc chưa bật trong trang Admin`,
      );
    }

    if (!urlTemplate) {
      throw new BadRequestException(
        `Chưa cấu hình URL template cho nhà cung cấp ${initProvider}`,
      );
    }

    const baseVars: Record<string, string> = {
      documentId: String(documentId),
      provider: initProvider,
      username: String(username),
      // Admin CA config dùng {userId} trong initApiBody / URL template
      userId: resolvedUserId,
    };
    const configVars = Object.fromEntries(
      Object.entries(appConfig).map(([k, v]) => {
        if (
          typeof v === 'string' ||
          typeof v === 'number' ||
          typeof v === 'boolean'
        ) {
          return [k, String(v)];
        }
        return [k, ''];
      }),
    );

    const callbackUrl = this.renderTemplate(
      callbackTemplate,
      { ...baseVars, ...configVars },
      'Callback URL',
    );
    const encodedCallbackUrl = encodeURIComponent(callbackUrl);
    const allVars = {
      ...baseVars,
      ...configVars,
      callbackUrl,
      encodedCallbackUrl,
    };

    const initApiRes = await this.callProviderInitApi(appConfig, allVars);
    const initApiSigningUrl =
      initApiRes && typeof initApiRes.signingUrl === 'string'
        ? initApiRes.signingUrl
        : null;

    const signingUrl = initApiSigningUrl
      ? initApiSigningUrl
      : this.renderTemplate(
          urlTemplate,
          {
            ...allVars,
            callbackUrl: encodedCallbackUrl,
          },
          'URL template',
        );

    const requireFinalizeSession = this.isProviderSessionRequired(appConfig);
    const sessionStatusFromProvider = this.normalizeSessionStatus(
      (initApiRes as any)?.status,
    );
    const sessionStatus =
      sessionStatusFromProvider === 'failed'
        ? 'failed'
        : sessionStatusFromProvider === 'success'
          ? 'success'
          : requireFinalizeSession
            ? 'pending'
            : 'success';

    let sessionId: string | null = null;
    try {
      const createdSession = await (this.prisma as any).signingSession.create({
        data: {
          branchId,
          documentId,
          username,
          provider: initProvider,
          status: sessionStatus,
          signingUrl,
          callbackUrl,
          requireFinalizeSession,
          providerTxId: this.pickProviderTxId(initApiRes),
          initPayload: (initApiRes as any) ?? null,
          expiresAt: this.endOfLocalDay(),
        },
      });
      sessionId = createdSession.id;
    } catch (err) {
      this.logger.warn(
        `Không thể tạo signing session (có thể chưa migrate DB): ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return {
      message: 'Khởi tạo ký số thành công',
      data: {
        provider: initProvider,
        signingUrl,
        callbackUrl,
        sessionId,
        sessionStatus,
        requireFinalizeSession,
        integrationMode: initApiRes ? 'api+deeplink' : 'deeplink',
        providerSession: initApiRes,
      },
    };
  }

  async findPending(signerUsername: string) {
    // Dùng DocApproval waiting theo người được gán thực tế (approverUsername),
    // để hỗ trợ đầy đủ case override specificAssignees (chọn người đích danh).
    const approvals = await this.prisma.docApproval.findMany({
      where: {
        approverUsername: signerUsername,
        status: 'waiting',
        Document: {
          status: { not: 'overdue' },
        },
      },
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            urgency: true,
            status: true,
            currentStep: true,
            createdAt: true,
            stepInitialSignOverrides: true,
            createdByUsername: true,
            DocumentType: { select: { id: true, name: true } },
            DocAttachments: {
              where: { fileType: 'pdf', deletedAt: null },
              select: { id: true, signatureZones: true, isSupporting: true },
            },
            DocSignatures: {
              where: { signerUsername },
              select: { attachmentId: true, isConfirmed: true, isDraft: true },
            },
            Workflow: {
              include: {
                WorkflowSteps: {
                  where: { stepOrder: { gt: 0 } },
                  orderBy: { stepOrder: 'asc' },
                  select: { id: true, actionType: true },
                },
              },
            },
          },
        },
        WorkflowStep: {
          select: { id: true, stepOrder: true, actionType: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // `approve` là ký duyệt, nên đi qua màn ký; `review` mới là xét duyệt thuần.
    const SIGN_ACTION_TYPES = ['sign', 'initial_sign', 'approve'];
    const SIGN_STATUSES = ['initial_signing', 'signing'];

    const docs = approvals
      .filter((a) => {
        const actionType = a.WorkflowStep.actionType;
        if (SIGN_ACTION_TYPES.includes(actionType)) return true;
        if (actionType !== 'review') return false;
        return SIGN_STATUSES.includes(a.Document.status);
      })
      .map((a) => {
        const doc = a.Document;
        const totalPdfCount = doc.DocAttachments.length;
        const signKind = this.resolveSignKind(a.WorkflowStep, doc);
        const isInitialSignStep = signKind === 'initial';
        const signerSequence = this.resolveSignerSequenceForKind(
          doc,
          a.WorkflowStep,
          signKind,
        );
        const requiredPdfIds = resolveRequiredAttachmentIdsWithFallback({
          attachments: doc.DocAttachments,
          signKind,
          signerSequence,
        }).filter((id) => {
          const att = doc.DocAttachments.find((a) => a.id === id);
          return att ? !isSupportingAttachment(att) : false;
        });
        const requiredPdfCount = requiredPdfIds.length;
        const requiredPdfIdSet = new Set(requiredPdfIds);
        const signedRequiredIds = new Set(
          doc.DocSignatures.filter(
            (s) =>
              typeof s.attachmentId === 'number' &&
              requiredPdfIdSet.has(s.attachmentId) &&
              (s.isConfirmed || s.isDraft),
          ).map((s) => s.attachmentId),
        );
        const signedCount = signedRequiredIds.size;

        return {
          ...doc,
          processingActionType: isInitialSignStep
            ? 'initial_sign'
            : a.WorkflowStep.actionType,
          totalPdfCount,
          requiredPdfCount,
          signedCount,
          allSigned:
            totalPdfCount === 0
              ? true
              : requiredPdfCount > 0 && signedCount >= requiredPdfCount,
        };
      });

    // Dedupe by document ID
    const seen = new Set<number>();
    return this.approvalsService.withCreator(
      docs.filter((d) => {
        if (seen.has(d.id)) return false;
        seen.add(d.id);
        return true;
      }),
    );
  }

  async findSignedByUser(signerUsername: string) {
    const rows = (await this.prisma.docSignature.findMany({
      where: {
        signerUsername,
        isConfirmed: true,
        isDraft: false,
        Document: {
          deletedAt: null,
        },
      },
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            urgency: true,
            status: true,
            currentStep: true,
            createdAt: true,
            createdByUsername: true,
            DocumentType: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: { signTime: 'desc' },
      take: 200,
    })) as Array<{
      signTime: Date | null;
      createdAt: Date;
      Document: {
        id: number;
        title: string;
        documentNumber: string;
        urgency: string;
        status: string;
        currentStep: number | null;
        createdAt: Date;
        createdByUsername: string;
        DocumentType: { id: number; name: string; code: string } | null;
      } | null;
    }>;

    const map = new Map<
      number,
      {
        id: number;
        title: string;
        documentNumber: string;
        urgency: string;
        status: string;
        currentStep: number | null;
        createdAt: Date;
        createdByUsername: string;
        Creator: { username: string; fullName: string } | null;
        DocumentType: { id: number; name: string; code: string } | null;
        signedAt: Date | null;
      }
    >();
    for (const row of rows) {
      const doc = row.Document;
      if (!doc || map.has(doc.id)) continue;
      map.set(doc.id, {
        ...doc,
        Creator: doc.createdByUsername
          ? { username: doc.createdByUsername, fullName: doc.createdByUsername }
          : null,
        signedAt: row.signTime ?? row.createdAt,
      });
    }

    return this.approvalsService.withCreator(Array.from(map.values()));
  }

  async sign(
    documentId: number,
    signerUsername: string,
    branchId: number,
    dto: SignDocumentDto,
    ipAddress: string,
  ) {
    const signerName = await this.bravoEmployees.displayName(signerUsername);
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);
    if (doc.status !== 'signing') {
      throw new BadRequestException('Văn bản không ở trạng thái chờ ký số');
    }

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const currentSignStep = steps.find(
      (s) => s.stepOrder === doc.currentStep && s.actionType === 'sign',
    );
    if (!currentSignStep) {
      throw new BadRequestException('Không tìm thấy bước ký số hiện tại');
    }

    const currentApproval = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        stepId: currentSignStep.id,
        approverUsername: signerUsername,
        status: 'waiting',
      },
      select: { id: true },
    });
    if (!currentApproval) {
      throw new BadRequestException(
        'Bạn không được phân công ký ở bước hiện tại',
      );
    }

    const nextStep = currentSignStep
      ? await this.approvalsService.findNextStepSkippingSubmitterDuplicates(
          steps,
          currentSignStep.stepOrder,
          doc,
        )
      : null;

    const nextStatus = nextStep
      ? (STATUS_MAP[
          resolveSigningStatusKey(
            nextStep.actionType,
            nextStep.conditions,
            getDocumentStepInitialSignOverrides(doc),
            nextStep.id,
          )
        ] ?? 'approved')
      : (FINAL_STATUS_MAP[currentSignStep?.actionType ?? ''] ?? 'approved');
    const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;

    let stepArrivalAssigneeId: string | null = null;
    const txOps: any[] = [
      this.prisma.docSignature.create({
        data: {
          branchId,
          documentId,
          signerUsername,
          signMethod: dto.signMethod || 'soft_cert',
          signatureHash: dto.signatureHash,
          ipAddress,
          status: 'success',
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: { status: nextStatus, currentStep: nextStepOrder },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: signerUsername,
          action: 'sign',
          description: `Ký số văn bản thành công${nextStep ? `, chuyển sang bước "${nextStep.stepName}"` : ''}`,
        },
      }),
      this.prisma.docApproval.update({
        where: { id: currentApproval.id },
        data: {
          action: 'approved',
          status: 'done',
          actedAt: new Date(),
        },
      }),
    ];

    if (nextStep) {
      stepArrivalAssigneeId = await this.approvalsService.createApprovalForStep(
        txOps,
        nextStep,
        doc,
      );
    }

    txOps.push(
      this.prisma.notification.create({
        data: {
          branchId,
          username: doc.createdByUsername,
          title: `Văn bản đã được ký số: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" đã được ${signerName} ký số thành công.`,
          type: 'signature',
          referenceType: 'document',
          referenceId: documentId,
        },
      }),
    );

    await this.prisma.$transaction(txOps);

    if (stepArrivalAssigneeId && nextStep) {
      void this.approvalsService.notifyAssigneeStepArrival(
        stepArrivalAssigneeId,
        doc,
        nextStep,
      );
    }

    if (!nextStep && currentSignStep) {
      this.autoPublishIfWorkflowCompleted(
        true,
        documentId,
        signerUsername,
        branchId,
      );
      void this.workflowStepMail.sendForWorkflowStep({
        documentId,
        documentNumber: doc.documentNumber,
        title: doc.title,
        branchId: doc.branchId,
        stepConditions: currentSignStep.conditions,
        subject: `Văn bản đã hoàn tất bước ký: ${doc.documentNumber}`,
        template: 'default',
      });
    }

    void this.systemLog
      .createLog({
        username: signerUsername,
        branchId,
        action: 'DOC_SIGN',
        module: 'signatures',
        description: `Ký số văn bản #${documentId} thành công`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/signatures/${documentId}/sign`,
        ipAddress,
      })
      .catch(() => undefined);

    return { message: 'Ký số văn bản thành công' };
  }

  async reject(documentId: number, signerUsername: string, dto: RejectSignDto) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const activeActions = ['sign', 'approve', 'review', 'initial_sign'];
    const currentStep = steps.find(
      (s) =>
        s.stepOrder === doc.currentStep && activeActions.includes(s.actionType),
    );
    if (!currentStep) {
      throw new BadRequestException('Không tìm thấy bước ký số hiện tại');
    }

    const currentApproval = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        stepId: currentStep.id,
        approverUsername: signerUsername,
        status: 'waiting',
      },
      select: { id: true },
    });
    if (!currentApproval) {
      throw new BadRequestException(
        'Bạn không được phân công ký ở bước hiện tại',
      );
    }

    const previousStep = currentStep
      ? steps
          .filter((s) => s.stepOrder < currentStep.stepOrder)
          .sort((a, b) => b.stepOrder - a.stepOrder)[0]
      : null;

    let sendBackToUserId = doc.createdByUsername;
    if (previousStep) {
      const prevApproval = await this.prisma.docApproval.findFirst({
        where: { documentId, stepId: previousStep.id, status: 'done' },
        orderBy: { actedAt: 'desc' },
        select: { approverUsername: true },
      });
      if (prevApproval) sendBackToUserId = prevApproval.approverUsername;
    }

    const rejectMeta =
      currentStep.actionType === 'initial_sign'
        ? {
            action: 'reject_initial',
            label: 'Từ chối ký nháy',
            notificationLabel: 'từ chối ký nháy',
          }
        : currentStep.actionType === 'approve' ||
            currentStep.actionType === 'review'
          ? {
              action: 'reject_approve',
              label: 'Từ chối ký duyệt',
              notificationLabel: 'từ chối ký duyệt',
            }
          : {
              action: 'reject_sign',
              label: 'Từ chối ký số',
              notificationLabel: 'từ chối ký số',
            };

    const reason = dto.reason || rejectMeta.label;
    if (currentStep.sendBackToStep) {
      const res = await this.approvalsService.sendBack(
        documentId,
        signerUsername,
        {
          comment: reason,
        },
      );

      void this.systemLog
        .createLog({
          username: signerUsername,
          branchId: doc.branchId ?? undefined,
          action: 'DOC_SIGN_REJECT',
          module: 'signatures',
          description: `Từ chối và gửi lại văn bản #${documentId}: ${reason}`,
          severity: 'warning',
          requestMethod: 'POST',
          requestUrl: `/api/v1/signatures/${documentId}/reject`,
        })
        .catch(() => undefined);

      return {
        message: res.message ?? 'Đã từ chối và gửi lại văn bản',
        sendBackToStep: currentStep.sendBackToStep,
      };
    }

    const signerName = await this.bravoEmployees.displayName(signerUsername);
    const txOps: any[] = [
      this.prisma.document.update({
        where: { id: documentId },
        data: { status: 'rejected', rejectionReason: reason },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: signerUsername,
          action: rejectMeta.action,
          description: `${rejectMeta.label} tại bước "${currentStep?.stepName ?? ''}": ${reason}`,
        },
      }),
      this.prisma.docApproval.update({
        where: { id: currentApproval.id },
        data: {
          action: 'rejected',
          status: 'done',
          actedAt: new Date(),
          comment: reason,
        },
      }),
      this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: sendBackToUserId,
          title: `Văn bản bị ${rejectMeta.notificationLabel}: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" đã bị ${signerName} ${rejectMeta.notificationLabel} tại bước "${currentStep?.stepName ?? ''}". Lý do: ${reason}`,
          type: 'rejection',
          referenceType: 'document',
          referenceId: documentId,
        },
      }),
    ];

    if (sendBackToUserId !== doc.createdByUsername) {
      txOps.push(
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: doc.createdByUsername,
            title: `Văn bản bị ${rejectMeta.notificationLabel}: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã bị ${rejectMeta.notificationLabel} tại bước "${currentStep?.stepName ?? ''}". Lý do: ${reason}`,
            type: 'rejection',
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      );
    }

    await this.prisma.$transaction(txOps);
    this.approvalsService.notifyRejected(
      [sendBackToUserId, doc.createdByUsername],
      doc,
      `Văn bản bị ${rejectMeta.notificationLabel}: ${doc.documentNumber}`,
      `Văn bản "${doc.title}" đã bị ${signerName} ${rejectMeta.notificationLabel} tại bước "${currentStep?.stepName ?? ''}". Lý do: ${reason}`,
    );

    void this.systemLog
      .createLog({
        username: signerUsername,
        branchId: doc.branchId ?? undefined,
        action: 'DOC_SIGN_REJECT',
        module: 'signatures',
        description: `${rejectMeta.label} văn bản #${documentId}: ${reason}`,
        severity: 'warning',
        requestMethod: 'POST',
        requestUrl: `/api/v1/signatures/${documentId}/reject`,
      })
      .catch(() => undefined);

    return { message: `${rejectMeta.label} thành công` };
  }

  async downloadAllAttachments(documentId: number, username: string, res: any) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        DocAttachments: { where: { fileType: 'pdf', deletedAt: null } },
      },
    });

    if (!doc)
      throw new NotFoundException(`Văn bản #${documentId} không tồn tại`);

    const attachments = doc.DocAttachments;
    if (attachments.length === 0) {
      throw new BadRequestException('Văn bản không có tệp PDF nào để tải về');
    }

    const archive = archiver('zip', {
      zlib: { level: 9 }, // Maximum compression
    });

    // Set headers
    const zipFileName = `Bateco_Signed_${doc.documentNumber || documentId}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename=${zipFileName}`);

    // Catch errors
    archive.on('error', (err) => {
      console.error('[SignaturesService] ZIP Error:', err);
      throw new BadRequestException('Lỗi trong quá trình nén file ZIP');
    });

    // Pipe archive data to the response
    archive.pipe(res);

    for (const att of attachments) {
      const filePath = join(process.cwd(), att.filePath);
      if (existsSync(filePath)) {
        // Add file to zip with its original fileName (which might be the signed version)
        archive.file(filePath, { name: att.fileName });
      }
    }

    await archive.finalize();

    void this.systemLog
      .createLog({
        username,
        branchId: doc.branchId ?? 0,
        action: 'DOC_DOWNLOAD_ZIP',
        module: 'signatures',
        description: `Tải về toàn bộ tệp tin đã ký (ZIP) cho văn bản #${documentId}`,
        severity: 'info',
        requestMethod: 'GET',
        requestUrl: `/api/v1/signatures/${documentId}/download-all`,
      })
      .catch(() => undefined);
  }

  // ─────────────── 2-Step Commit: Draft & Finalize ───────────────

  private async checkSignPermission(documentId: number, username: string) {
    const doc: any = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        DocAttachments: { where: { fileType: 'pdf', deletedAt: null } },
        Workflow: {
          include: {
            WorkflowSteps: {
              orderBy: { stepOrder: 'asc' },
              include: { Assignees: true },
            },
          },
        },
        DocApprovals: {
          where: { approverUsername: username, status: 'waiting' },
        },
      },
    });

    // We need to ensure scalar fields like receiverDepartmentId, specificAssignees, createdByUsername
    // are present. findUnique returns them by default if we don't use `select`.
    // The `include` above adds the relations.

    if (!doc)
      throw new NotFoundException(`Văn bản #${documentId} không tồn tại`);

    const currentStep = doc.Workflow?.WorkflowSteps.find(
      (s) => s.stepOrder === doc.currentStep,
    );
    const validActions = ['sign', 'approve', 'review', 'initial_sign'];
    if (!currentStep || !validActions.includes(currentStep.actionType)) {
      throw new BadRequestException(
        `Văn bản hiện không ở bước ký hoặc phê duyệt (Bước hiện tại: ${currentStep?.stepName ?? 'Không xác định'})`,
      );
    }

    const activeApproval = doc.DocApprovals.find(
      (a) => a.stepId === currentStep.id,
    );
    if (!activeApproval) {
      throw new ForbiddenException(
        'Bạn không có quyền ký số cho văn bản này tại bước hiện tại',
      );
    }

    return doc;
  }

  private isInitialSignStep(step: any, doc: any) {
    if (!step) return false;
    // Chỉ dựa cấu hình bước / override — không suy từ status (tránh ép nhầm ký duyệt → ký nháy).
    return this.isInitialSignConfiguredStep(step, doc);
  }

  private isInitialSignConfiguredStep(step: any, doc: any) {
    if (!step) return false;
    return (
      step.actionType === 'initial_sign' ||
      resolveDocumentStepInitialSignOnly(
        step,
        getDocumentStepInitialSignOverrides(doc),
      )
    );
  }

  private isApprovalSignStep(step: any, doc: any) {
    if (!step) return false;
    if (!['approve', 'review'].includes(step.actionType)) return false;
    return !this.isInitialSignStep(step, doc);
  }

  private resolveSignKind(
    step: any,
    doc: any,
  ): 'initial' | 'approval' | 'internal' {
    if (this.isInitialSignStep(step, doc)) return 'initial';
    if (this.isApprovalSignStep(step, doc)) return 'approval';
    return 'internal';
  }

  private draftSignatureTypeFilter(
    signKind: 'initial' | 'approval' | 'internal',
  ) {
    if (signKind === 'initial') return { signatureType: 'INITIAL' };
    if (signKind === 'approval') return { signatureType: 'APPROVAL' };
    return { signatureType: 'INTERNAL' };
  }

  private containImageInBox(
    box: { x: number; y: number; width: number; height: number },
    image: { width?: number; height?: number },
  ) {
    const imageWidth = image.width || box.width;
    const imageHeight = image.height || box.height;
    const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
    const width = imageWidth * scale;
    const height = imageHeight * scale;
    return {
      x: box.x + (box.width - width) / 2,
      y: box.y + (box.height - height) / 2,
      width,
      height,
    };
  }

  private getPageRotationAngle(page: any): number {
    return ((((page.getRotation?.().angle ?? 0) as number) % 360) + 360) % 360;
  }

  /**
   * Frontend stores draft percents against the *displayed* page (pdf.js applies
   * /Rotate). pdf-lib draws in unrotated media space, so map viewer top-left
   * percents → media-box rect. Also pre-rotate the PNG (sharp CW) so the stamp
   * reads upright after the viewer applies page rotation.
   */
  private async embedSignatureForPageRotation(
    pdfDoc: PDFDocument,
    sigBytes: Buffer,
    pageRotation: number,
  ) {
    const sharp = require('sharp');
    let bytes: Buffer = sigBytes;
    if (pageRotation === 90) {
      bytes = await sharp(sigBytes).rotate(270).png().toBuffer();
    } else if (pageRotation === 180) {
      bytes = await sharp(sigBytes).rotate(180).png().toBuffer();
    } else if (pageRotation === 270) {
      bytes = await sharp(sigBytes).rotate(90).png().toBuffer();
    }
    return pdfDoc.embedPng(bytes);
  }

  private resolveDraftSignatureBox(params: {
    page: any;
    draft: {
      xPercent?: number | null;
      yPercent?: number | null;
      wPercent?: number | null;
      hPercent?: number | null;
      signatureType?: string | null;
      clientSource?: string | null;
    };
  }) {
    const { page, draft } = params;
    const media = page.getSize();
    const clientSource = String(draft.clientSource ?? 'web');
    const isInitial = draft.signatureType === 'INITIAL';

    let box = { x: 0, y: 0, width: media.width, height: media.height };
    if (clientSource === 'mobile') {
      try {
        const crop = page.getCropBox?.();
        if (
          crop &&
          typeof crop.width === 'number' &&
          typeof crop.height === 'number' &&
          typeof crop.x === 'number' &&
          typeof crop.y === 'number' &&
          crop.width > 0 &&
          crop.height > 0
        ) {
          box = {
            x: crop.x,
            y: crop.y,
            width: crop.width,
            height: crop.height,
          };
        }
      } catch {}
    }

    const rotation = this.getPageRotationAngle(page);
    const xPercent = draft.xPercent ?? 0;
    const yPercent = draft.yPercent ?? 0;
    const wPercent = draft.wPercent || (isInitial ? 0.14 : 0.55);
    const hPercent =
      draft.hPercent ||
      (isInitial ? 0.14 * (48 / 100) : 0.55 * (112 / 280));

    // Viewer size after /Rotate (matches pdf.js viewport).
    // Map top-left viewer percents → unrotated media-box AABB for drawImage.
    if (rotation === 90) {
      return {
        x: box.x + yPercent * box.width,
        y: box.y + xPercent * box.height,
        width: hPercent * box.width,
        height: wPercent * box.height,
      };
    }

    if (rotation === 180) {
      return {
        x: box.x + box.width * (1 - xPercent - wPercent),
        y: box.y + yPercent * box.height,
        width: wPercent * box.width,
        height: hPercent * box.height,
      };
    }

    if (rotation === 270) {
      return {
        x: box.x + box.width * (1 - yPercent - hPercent),
        y: box.y + box.height * (1 - xPercent - wPercent),
        width: hPercent * box.width,
        height: wPercent * box.height,
      };
    }

    return {
      x: box.x + xPercent * box.width,
      y: box.y + box.height * (1 - yPercent - hPercent),
      width: wPercent * box.width,
      height: hPercent * box.height,
    };
  }

  private getSigningScope(doc: any, signatureCurrentStep: any) {
    const signatureSteps = doc.Workflow?.WorkflowSteps ?? [];
    const signKind = this.resolveSignKind(signatureCurrentStep, doc);
    const isInitialSignStep = signKind === 'initial';
    const isApprovalSignStep = signKind === 'approval';
    const signerSequence = this.resolveSignerSequenceForKind(
      doc,
      signatureCurrentStep,
      signKind,
    );
    const requiredPdfIds = resolveRequiredAttachmentIdsWithFallback({
      attachments: doc.DocAttachments ?? [],
      signKind,
      signerSequence,
    }).filter((id) => {
      const att = (doc.DocAttachments ?? []).find(
        (a: { id: number }) => a.id === id,
      );
      return att ? !isSupportingAttachment(att) : false;
    });
    return {
      isInitialSignStep,
      isApprovalSignStep,
      signKind,
      signerSequence,
      requiredPdfIds,
    };
  }

  private resolveSignerSequenceForKind(
    doc: any,
    currentStep: any,
    signKind: 'initial' | 'approval' | 'internal',
  ) {
    const signatureSteps = doc.Workflow?.WorkflowSteps ?? [];
    const scopedSteps =
      signKind === 'initial'
        ? signatureSteps.filter((step) =>
            this.isInitialSignConfiguredStep(step, doc),
          )
        : signKind === 'approval'
          ? signatureSteps.filter(
              (step) =>
                ['approve', 'review'].includes(step.actionType) &&
                !this.isInitialSignConfiguredStep(step, doc),
            )
          : signatureSteps.filter((step) => step.actionType === 'sign');

    return resolveSignerSequence(scopedSteps, currentStep?.id);
  }

  private async assertRequiredAttachmentsSigned(params: {
    documentId: number;
    signerUsername: string;
    doc: any;
    signatureCurrentStep: any;
    signKind: 'initial' | 'approval' | 'internal';
    requiredPdfIds: number[];
    isDelegatedToUser?: boolean;
    delegatedFromApprovalId?: number | null;
  }) {
    const {
      documentId,
      signerUsername,
      signKind,
      requiredPdfIds,
      isDelegatedToUser,
      delegatedFromApprovalId,
    } = params;

    const totalPdfCount = Array.isArray(params.doc?.DocAttachments)
      ? params.doc.DocAttachments.length
      : 0;

    const zoneHint =
      signKind === 'initial'
        ? 'vùng ký nháy'
        : signKind === 'approval'
          ? 'vùng ký duyệt'
          : 'vùng ký nội bộ';
    const actionLabel =
      signKind === 'initial'
        ? 'ký nháy'
        : signKind === 'approval'
          ? 'ký duyệt'
          : 'ký';

    const draftSignatures = await this.prisma.docSignature.findMany({
      where: {
        documentId,
        signerUsername,
        isDraft: true,
        attachmentId: { not: null },
        ...this.draftSignatureTypeFilter(signKind),
      },
      select: { attachmentId: true },
    });
    const signedAttachmentIds = new Set(
      draftSignatures.map((s) => s.attachmentId),
    );
    const effectiveRequiredPdfIds =
      requiredPdfIds.length > 0
        ? requiredPdfIds
        : Array.from(signedAttachmentIds).filter(
            (id): id is number => typeof id === 'number',
          );

    if (totalPdfCount > 0 && effectiveRequiredPdfIds.length === 0) {
      const presentationCount = (
        Array.isArray(params.doc?.DocAttachments)
          ? params.doc.DocAttachments
          : []
      ).filter((a: { isSupporting?: boolean }) => a?.isSupporting !== true)
        .length;
      throw new BadRequestException(
        presentationCount === 0
          ? `Chưa có file PDF trình ký để ${actionLabel}.`
          : `Chưa đặt chữ ký trên file PDF trình ký. Vui lòng mở Xem & Ký, đặt chữ ký (${zoneHint}) rồi hoàn tất.`,
      );
    }

    if (effectiveRequiredPdfIds.length === 0) return;

    let unsignedFiles: number[] = [];

    if (isDelegatedToUser && delegatedFromApprovalId) {
      const delegatorApproval = await this.prisma.docApproval.findUnique({
        where: { id: delegatedFromApprovalId },
        select: { approverUsername: true },
      });
      const delegatorUsername = delegatorApproval?.approverUsername;
      const delegatorPreparedIds = new Set<number>();
      if (delegatorUsername) {
        const delegatorPrepared = await this.prisma.docSignature.findMany({
          where: {
            documentId,
            signerUsername: delegatorUsername,
            attachmentId: { not: null },
            isDraft: true,
          },
          select: { attachmentId: true },
        });
        delegatorPrepared.forEach((s) => {
          if (typeof s.attachmentId === 'number') {
            delegatorPreparedIds.add(s.attachmentId);
          }
        });
      }
      const requiredByDelegate = effectiveRequiredPdfIds.filter(
        (id) => !delegatorPreparedIds.has(id),
      );
      unsignedFiles = requiredByDelegate.filter(
        (id) => !signedAttachmentIds.has(id),
      );
    } else {
      unsignedFiles = effectiveRequiredPdfIds.filter(
        (id) => !signedAttachmentIds.has(id),
      );
    }

    if (unsignedFiles.length > 0) {
      throw new BadRequestException(
        `Chưa ${actionLabel} đủ file PDF. Còn ${unsignedFiles.length}/${effectiveRequiredPdfIds.length} file chưa hoàn tất.`,
      );
    }
  }

  async saveDraft(
    documentId: number,
    signerUsername: string,
    branchId: number,
    dto: SaveDraftDto,
    ipAddress: string,
  ) {
    const doc = await this.checkSignPermission(documentId, signerUsername);

    const attachments = await this.prisma.docAttachment.findMany({
      where: { documentId, fileType: 'pdf', deletedAt: null },
    });

    const currentStep = doc.Workflow?.WorkflowSteps.find(
      (s) => s.stepOrder === doc.currentStep,
    );
    if (this.isInitialSignStep(currentStep, doc)) {
      const hasNonInitial = dto.signatures.some(
        (sig) => sig.signatureType !== 'INITIAL',
      );
      if (hasNonInitial) {
        throw new BadRequestException(
          'Bước ký nháy chỉ được lưu chữ ký nháy, không được lưu vùng ký nội bộ.',
        );
      }
    }

    const validIds = new Set(attachments.map((a) => a.id));
    for (const sig of dto.signatures) {
      if (!validIds.has(sig.attachmentId)) {
        throw new BadRequestException(
          `Tệp đính kèm #${sig.attachmentId} không thuộc văn bản này hoặc không phải PDF`,
        );
      }
    }

    // Determine target attachmentIds to clear
    const targetAttachmentIds = new Set<number>();
    if (dto.attachmentId) targetAttachmentIds.add(dto.attachmentId);
    dto.signatures.forEach((s) => targetAttachmentIds.add(s.attachmentId));

    const txOps: any[] = [];

    // 1. Clear existing drafts for target attachments
    if (targetAttachmentIds.size > 0) {
      txOps.push(
        this.prisma.docSignature.deleteMany({
          where: {
            documentId,
            signerUsername,
            attachmentId: { in: Array.from(targetAttachmentIds) },
          },
        }),
      );
    }

    // 2. Add new signatures (if any)
    const signatureOps = dto.signatures.map((sig) => {
      return this.prisma.docSignature.create({
        data: {
          branchId: doc.branchId,
          documentId,
          attachmentId: sig.attachmentId,
          signerUsername,
          page: sig.page,
          xPercent: sig.xPercent,
          yPercent: sig.yPercent,
          wPercent: sig.wPercent,
          hPercent: sig.hPercent,
          signatureType: sig.signatureType,
          isDraft: true,
          isConfirmed: sig.isConfirmed || false,
          signMethod: 'coordinate',
          clientSource: dto.clientSource ?? 'web',
          signatureHash: '',
          ipAddress,
        },
      });
    });

    await this.prisma.$transaction([...txOps, ...signatureOps]);

    void this.systemLog
      .createLog({
        username: signerUsername,
        branchId,
        action: 'DOC_SIGN_DRAFT',
        module: 'signatures',
        description: `Lưu tạm tọa độ chữ ký cho văn bản #${documentId} (${dto.signatures.length} file)`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/signatures/${documentId}/save-draft`,
        ipAddress,
      })
      .catch(() => undefined);

    return {
      message: `Lưu tạm thành công ${dto.signatures.length} tọa độ chữ ký`,
      signedCount: dto.signatures.length,
    };
  }

  async confirmSignature(
    documentId: number,
    attachmentId: number,
    signerUsername: string,
    branchId: number,
    ipAddress: string,
  ) {
    await this.checkSignPermission(documentId, signerUsername);

    const signatures = await this.prisma.docSignature.findMany({
      where: {
        documentId,
        attachmentId,
        signerUsername,
      },
      select: { isConfirmed: true, id: true },
    });

    if (signatures.length === 0) {
      throw new NotFoundException('Không tìm thấy tọa độ chữ ký cho tệp này');
    }

    const unconfirmed = signatures.filter((s) => !s.isConfirmed);

    const updated = await this.prisma.docSignature.updateMany({
      where: {
        documentId,
        attachmentId,
        signerUsername,
      },
      data: { isConfirmed: true, signTime: new Date() },
    });

    // For "ký hộ": when delegator confirms coordinates, delegate must see it
    // immediately in history/roadmap. So we create DocHistory on first confirm.
    if (unconfirmed.length > 0) {
      await this.prisma.docHistory.create({
        data: {
          branchId,
          documentId,
          username: signerUsername,
          action: 'confirm_coords',
          description: `Xác nhận ${unconfirmed.length} tọa độ chữ ký cho file #${attachmentId} của văn bản #${documentId}`,
        },
      });
    }

    void this.systemLog
      .createLog({
        username: signerUsername,
        branchId,
        action: 'DOC_SIGN_CONFIRM',
        module: 'signatures',
        description: `Xác nhận tọa độ chữ ký cho file #${attachmentId} của văn bản #${documentId}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/signatures/${documentId}/confirm/${attachmentId}`,
        ipAddress,
      })
      .catch(() => undefined);

    return {
      message: 'Xác nhận tọa độ chữ ký thành công',
      count: updated.count,
    };
  }

  /**
   * Signature bytes: client base64/data-URL, or local upload path under /uploads.
   * UserRole is role-only — images live on Supplier / payload when signing.
   */
  private async resolveSignerSignatureBytes(
    _signerUsername: string,
    overrideImageBase64?: string,
    _preferredSignatureType?: string,
  ): Promise<Buffer | null> {
    const raw = overrideImageBase64?.trim();
    if (!raw) return null;

    // Path từ Hồ sơ / Supplier (vd. /uploads/signatures/sig_xxx.png)
    const looksLikePath =
      (raw.startsWith('/') ||
        raw.startsWith('uploads/') ||
        raw.includes('/uploads/')) &&
      !raw.startsWith('data:') &&
      raw.length < 800 &&
      !/^[A-Za-z0-9+/=\r\n]+$/.test(
        raw.replace(/^data:image\/[a-z+]+;base64,/i, ''),
      );

    if (looksLikePath || /\.(png|jpe?g|webp)(\?|$)/i.test(raw)) {
      const fromFile = this.readSignatureFileBytes(raw);
      if (fromFile?.length) return fromFile;
    }

    try {
      const b64 = raw.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
      if (b64) return Buffer.from(b64, 'base64');
    } catch {
      return null;
    }
    return null;
  }

  private readSignatureFileBytes(filePath: string): Buffer | null {
    const normalized = String(filePath || '')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/+/, '')
      .trim();
    if (!normalized) return null;
    const candidates = normalized.startsWith('uploads/')
      ? [normalized]
      : [
          normalized,
          `uploads/signatures/${normalized}`,
          `uploads/misa-signatures/${normalized}`,
          `uploads/${normalized}`,
        ];
    for (const rel of candidates) {
      const full = join(process.cwd(), rel);
      if (!existsSync(full)) continue;
      try {
        return readFileSync(full);
      } catch {
        return null;
      }
    }
    return null;
  }

  /**
   * Lưu phiên bản PDF đã ký (PAdES hoặc stamp ảnh) vào uploads/signed.
   */
  private persistSignedPdfVersion(
    attachment: { id: number; fileName: string; filePath?: string | null },
    signedBytes: Buffer,
    signerUsername: string,
  ) {
    const signedDir = join(process.cwd(), 'uploads', 'signed');
    if (!existsSync(signedDir)) {
      mkdirSync(signedDir, { recursive: true });
    }

    const originalPath = join(
      process.cwd(),
      (attachment.filePath ?? '').replace(/^\/+/, ''),
    );

    const currentFileName = attachment.fileName;
    let newFileName = '';
    const signedRegex = /^(.*)_signed_(\d+)\.pdf$/i;
    const match = currentFileName.match(signedRegex);

    if (match) {
      const baseName = match[1];
      const currentNum = parseInt(match[2], 10);
      const nextNum = (currentNum + 1).toString().padStart(2, '0');
      newFileName = `${baseName}_signed_${nextNum}.pdf`;
    } else {
      const baseName = currentFileName.endsWith('.pdf')
        ? currentFileName.slice(0, -4)
        : currentFileName;
      newFileName = `${baseName}_signed_01.pdf`;

      const docsDir = join(process.cwd(), 'uploads', 'documents');
      if (!existsSync(docsDir)) mkdirSync(docsDir, { recursive: true });
      const originalCopyPath = join(docsDir, `${baseName}.pdf`);
      try {
        if (!existsSync(originalCopyPath) && existsSync(originalPath)) {
          copyFileSync(originalPath, originalCopyPath);
        }
      } catch {
        // ignore copy error
      }
    }

    const signedPath = join(signedDir, newFileName);
    writeFileSync(signedPath, signedBytes);
    const fileHash = createHash('sha256').update(signedBytes).digest('hex');

    return this.prisma.docAttachment.update({
      where: { id: attachment.id },
      data: {
        uploadedByUsername: signerUsername,
        fileName: newFileName,
        filePath: `/uploads/signed/${newFileName}`,
        fileSize: BigInt(signedBytes.length),
        fileHash,
      },
    });
  }

  /**
   * Gắn chữ ký PAdES từ MISA vào mọi PDF trong giao dịch; các file PDF khác vẫn stamp ảnh nếu có draft.
   */
  private async applyMisaPadesSignedPdf(
    doc: any,
    signerUsername: string,
    misaData: NonNullable<FinalizeSigningDto['misaData']>,
    draftSignatures: any[],
  ) {
    const transactionId = misaData.transactionId;
    if (!transactionId) {
      throw new BadRequestException(
        'Thiếu transactionId MISA để gắn chữ ký PAdES.',
      );
    }

    const { files } = await this.misaEsignService.finalizePadesPdf({
      signerUsername,
      transactionId,
      accessToken: misaData.accessToken,
      signature: misaData.signatureHash,
      documentId: doc.id,
    });

    // Mọi file trong giao dịch MISA đều có PAdES; file khác vẫn chỉ đóng ảnh nếu có draft
    const ops: any[] = files.map(({ attachmentId, signedPdf }) => {
      const attachment = (doc.DocAttachments ?? []).find(
        (item: any) => item.id === attachmentId,
      );
      if (!attachment) {
        throw new BadRequestException(
          `Không tìm thấy file PDF #${attachmentId} sau khi ký PAdES.`,
        );
      }
      return this.persistSignedPdfVersion(attachment, signedPdf, signerUsername);
    });

    const signedIds = new Set(files.map((f) => f.attachmentId));
    const remainingDrafts = draftSignatures.filter(
      (draft) => !signedIds.has(draft.attachmentId),
    );
    if (remainingDrafts.length > 0) {
      const stampOps = await this.stampDraftSignaturesToPdf(
        doc,
        signerUsername,
        remainingDrafts,
        misaData.signatureImageBase64,
      );
      ops.push(...stampOps);
    }

    return ops;
  }

  /**
   * Stamp PDF for a signer using their confirmed draft signatures.
   * Only stamps attachments present in `draftSignatures`.
   */
  private async stampDraftSignaturesToPdf(
    doc: any,
    signerUsername: string,
    draftSignatures: any[],
    overrideImageBase64?: string,
    signedAt: Date = new Date(),
  ) {
    const preferredSignatureType =
      draftSignatures.find((s) => s.signatureType)?.signatureType ?? undefined;
    const sigImageBytes = await this.resolveSignerSignatureBytes(
      signerUsername,
      overrideImageBase64,
      preferredSignatureType,
    );
    if (!sigImageBytes) {
      throw new BadRequestException(
        'Chưa có ảnh chữ ký. Ảnh chữ ký lấy từ Supplier / payload khi ký — UserRole không còn lưu signatureImage.',
      );
    }

    // Normalize signature image to PNG (and remove background) before embedding into PDF.
    const sigHeader = sigImageBytes.slice(0, 12);
    const isPng =
      sigHeader.length >= 8 &&
      sigHeader[0] === 0x89 &&
      sigHeader[1] === 0x50 &&
      sigHeader[2] === 0x4e &&
      sigHeader[3] === 0x47 &&
      sigHeader[4] === 0x0d &&
      sigHeader[5] === 0x0a &&
      sigHeader[6] === 0x1a &&
      sigHeader[7] === 0x0a;
    const isJpeg =
      sigHeader.length >= 3 && sigHeader[0] === 0xff && sigHeader[1] === 0xd8;
    const isWebp =
      sigHeader.length >= 12 &&
      sigHeader.toString('ascii', 0, 4) === 'RIFF' &&
      sigHeader.toString('ascii', 8, 12) === 'WEBP';

    let normalizedSigBytes = sigImageBytes;
    const sharp = require('sharp');
    if (!isPng && !isJpeg && !isWebp) {
      throw new BadRequestException(
        'File ảnh chữ ký không hợp lệ. Hỗ trợ PNG/JPG/WEBP.',
      );
    }

    if (isJpeg || isWebp) {
      try {
        normalizedSigBytes = await sharp(sigImageBytes).png().toBuffer();
      } catch {
        throw new BadRequestException(
          'Không thể chuyển đổi ảnh chữ ký sang PNG.',
        );
      }
    }

    // Remove background using dynamic thresholding on pixel luminance.
    const { data, info } = await sharp(normalizedSigBytes)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const lum = (r: number, g: number, b: number) =>
      0.2126 * r + 0.7152 * g + 0.0722 * b;
    const w = info.width;
    const h = info.height;
    const step = Math.max(2, Math.floor(Math.min(w, h) / 80));
    const lums: number[] = [];

    const pushSample = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 20) return;
      const L = lum(r, g, b);
      if (L > 180) lums.push(L);
    };

    for (let x = 0; x < w; x += step) {
      pushSample(x, 0);
      pushSample(x, h - 1);
    }
    for (let y = 0; y < h; y += step) {
      pushSample(0, y);
      pushSample(w - 1, y);
    }

    lums.sort((a, b) => a - b);
    const bgLum = lums.length ? lums[Math.floor(lums.length * 0.5)] : 245;
    const hard = Math.max(0, bgLum - 5);
    const soft = Math.max(0, bgLum - 25);

    for (let p = 0; p < w * h; p++) {
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (a < 20) {
        data[i + 3] = 0;
        continue;
      }

      const L = lum(r, g, b);
      if (L >= hard) {
        data[i + 3] = 0;
        continue;
      }
      if (L <= soft) {
        data[i + 3] = a;
        continue;
      }

      const t = (hard - L) / (hard - soft); // 0..1
      data[i + 3] = Math.round(t * a);
    }

    normalizedSigBytes = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer();

    if (preferredSignatureType === 'INTERNAL') {
      normalizedSigBytes = await appendSigningTimeToSignaturePng(
        normalizedSigBytes,
        signedAt,
      );
    }

    const signedDir = join(process.cwd(), 'uploads', 'signed');
    if (!existsSync(signedDir)) {
      mkdirSync(signedDir, { recursive: true });
    }

    const signedAttachmentOps: any[] = [];
    for (const attachment of doc.DocAttachments) {
      const draftsForAttachment = draftSignatures.filter(
        (s) => s.attachmentId === attachment.id,
      );
      if (draftsForAttachment.length === 0) continue;

      const originalPath = join(
        process.cwd(),
        (attachment.filePath ?? '').replace(/^\/+/, ''),
      );
      if (!existsSync(originalPath)) continue;

      const pdfBytes = readFileSync(originalPath);
      const pdfDoc = await PDFDocument.load(pdfBytes, {
        ignoreEncryption: true,
      });
      const embeddedByRotation = new Map<number, any>();

      for (const draft of draftsForAttachment) {
        const pageIndex = (draft.page ?? 1) - 1;
        const pages = pdfDoc.getPages();
        if (pageIndex < 0 || pageIndex >= pages.length) continue;

        const page = pages[pageIndex];
        const pageRotation = this.getPageRotationAngle(page);
        let embeddedSig = embeddedByRotation.get(pageRotation);
        if (!embeddedSig) {
          embeddedSig = await this.embedSignatureForPageRotation(
            pdfDoc,
            normalizedSigBytes,
            pageRotation,
          );
          embeddedByRotation.set(pageRotation, embeddedSig);
        }
        const resolvedBox = this.resolveDraftSignatureBox({
          page,
          draft: draft,
        });
        const contained = this.containImageInBox(resolvedBox, embeddedSig);
        page.drawImage(embeddedSig, contained);
      }

      const stampedBytes = await pdfDoc.save();

      const currentFileName = attachment.fileName;
      let newFileName = '';
      const signedRegex = /^(.*)_signed_(\d+)\.pdf$/i;
      const match = currentFileName.match(signedRegex);

      if (match) {
        const baseName = match[1];
        const currentNum = parseInt(match[2], 10);
        const nextNum = (currentNum + 1).toString().padStart(2, '0');
        newFileName = `${baseName}_signed_${nextNum}.pdf`;
      } else {
        const baseName = currentFileName.endsWith('.pdf')
          ? currentFileName.slice(0, -4)
          : currentFileName;
        newFileName = `${baseName}_signed_01.pdf`;

        // Save a copy of the original file with the predictable baseName so we can revert to it later
        const docsDir = join(process.cwd(), 'uploads', 'documents');
        if (!existsSync(docsDir)) mkdirSync(docsDir, { recursive: true });
        const originalCopyPath = join(docsDir, `${baseName}.pdf`);

        try {
          if (!existsSync(originalCopyPath) && existsSync(originalPath)) {
            copyFileSync(originalPath, originalCopyPath);
          }
        } catch (copyErr: any) {
          // silently ignore copy error
        }
      }

      const signedPath = join(signedDir, newFileName);
      writeFileSync(signedPath, stampedBytes);

      signedAttachmentOps.push(
        this.prisma.docAttachment.update({
          where: { id: attachment.id },
          data: {
            uploadedByUsername: signerUsername,
            fileName: newFileName,
            filePath: `/uploads/signed/${newFileName}`,
            fileSize: BigInt(stampedBytes.length),
            fileHash: 'signed',
          },
        }),
      );
    }

    return signedAttachmentOps;
  }

  async getCoords(documentId: number, currentUsername: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        DocAttachments: {
          where: { fileType: 'pdf', deletedAt: null },
          select: {
            id: true,
            fileName: true,
            filePath: true,
            signatureZones: true,
            uploadedByUsername: true,
            isSupporting: true,
          },
        },
        Workflow: {
          include: {
            WorkflowSteps: {
              orderBy: { stepOrder: 'asc' },
            },
          },
        },
        DocApprovals: {
          where: { approverUsername: currentUsername, status: 'waiting' },
          select: {
            stepId: true,
            action: true,
            delegatedFromApprovalId: true,
            delegatedToUsername: true,
          },
        },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const signatures: any[] = await this.prisma.docSignature.findMany({
      where: { documentId, attachmentId: { not: null } },
      orderBy: { signTime: 'asc' },
    });

    const totalPdfCount = doc.DocAttachments.length;

    const signatureSignedActions = [
      'sign',
      'approve',
      'review',
      'initial_sign',
    ];
    const signatureCurrentStep = (doc.Workflow?.WorkflowSteps ?? []).find(
      (s) =>
        s.stepOrder === doc.currentStep &&
        signatureSignedActions.includes(s.actionType),
    );

    const isInitialSignStep = this.isInitialSignStep(signatureCurrentStep, doc);
    const { requiredPdfIds } = this.getSigningScope(doc, signatureCurrentStep);
    const requiredPdfIdSet = new Set(requiredPdfIds);
    const requiredPdfCount = requiredPdfIds.length;

    const currentApproval = (doc.DocApprovals ?? []).find(
      (a) => a.stepId === signatureCurrentStep?.id,
    );

    // Satisfaction set for THIS step:
    // - normal signer: only their own confirmed
    // - delegate (ký hộ): confirmed by delegate OR by delegator (delegator's drafts are considered "ready" and will be stamped on delegate_confirm)
    // - delegate_confirm: confirmed by delegator OR by delegate (delegate stamps already exist; delegator drafts will be stamped now)
    const satisfactionSignerIds = new Set<string>([currentUsername]);

    if (currentApproval?.action === 'delegate_confirm') {
      if (signatureCurrentStep?.id) {
        const delegated = await this.prisma.docApproval.findFirst({
          where: {
            documentId,
            stepId: signatureCurrentStep.id,
            approverUsername: currentUsername,
            delegatedToUsername: { not: null },
          },
          select: { delegatedToUsername: true },
          orderBy: { createdAt: 'desc' },
        });

        if (delegated?.delegatedToUsername) {
          satisfactionSignerIds.add(delegated.delegatedToUsername);
        }
      }
    } else if (currentApproval?.delegatedFromApprovalId) {
      const delegatorApproval = await this.prisma.docApproval.findUnique({
        where: { id: currentApproval.delegatedFromApprovalId },
        select: { approverUsername: true },
      });
      if (delegatorApproval?.approverUsername) {
        satisfactionSignerIds.add(delegatorApproval.approverUsername);
      }
    }

    // "Sẵn sàng" cho UI/roadmap/ký hộ:
    // - Trước khi người dùng bấm "finalize", chữ ký đang ở trạng thái isDraft=true
    // - Nhưng tọa độ đã được xác nhận (isConfirmed=true) phải được tính là đã xử lý để:
    //   + tránh người tiếp theo phải ký lại file đã được chuẩn bị
    //   + enable "finalize" sau khi xác nhận đủ các file
    const satisfiedRequiredAttachmentIds = new Set(
      signatures
        .filter(
          (s) =>
            satisfactionSignerIds.has(s.signerUsername) &&
            (s.isConfirmed || s.isDraft || Boolean(s.signTime)) &&
            typeof s.attachmentId === 'number' &&
            requiredPdfIdSet.has(s.attachmentId),
        )
        .map((s) => s.attachmentId),
    );

    const confirmedAttachmentIds = new Set(
      signatures
        .filter((s) => s.isConfirmed || Boolean(s.signTime))
        .map((s) => s.attachmentId),
    );

    const currentUserRequiredSignedIds = new Set(
      signatures
        .filter(
          (s) =>
            s.signerUsername === currentUsername &&
            (s.isConfirmed || s.isDraft || Boolean(s.signTime)) &&
            typeof s.attachmentId === 'number' &&
            requiredPdfIdSet.has(s.attachmentId),
        )
        .map((s) => s.attachmentId),
    );

    return {
      totalPdfCount,
      requiredPdfCount,
      signedByCurrentUser: currentUserRequiredSignedIds.size,
      allSigned:
        totalPdfCount === 0
          ? true
          : requiredPdfCount > 0 &&
            satisfiedRequiredAttachmentIds.size >= requiredPdfCount,
      attachments: doc.DocAttachments.map((att) => ({
        id: att.id,
        fileName: att.fileName,
        filePath: att.filePath,
        fileUrl: att.filePath,
        signatureZones: att.signatureZones ?? null,
        uploadedByUsername: att.uploadedByUsername,
        // Effective flag (bỏ qua cờ DB nếu file vẫn có vùng ký trình ký)
        isSupporting: isSupportingAttachment(att),
        isConfirmed: confirmedAttachmentIds.has(att.id),
        requiresSigning:
          requiredPdfIdSet.has(att.id) && !isSupportingAttachment(att),
      })),
      signatures: signatures.map((s) => ({
        id: s.id,
        attachmentId: s.attachmentId,
        page: s.page,
        xPercent: s.xPercent,
        yPercent: s.yPercent,
        wPercent: s.wPercent,
        hPercent: s.hPercent,
        signatureType: s.signatureType,
        isDraft: s.isDraft,
        isConfirmed: s.isConfirmed || Boolean(s.signTime),
        signerUsername: s.signerUsername,
        signerName: s.signerUsername ?? '',
        isCurrentUser: s.signerUsername === currentUsername,
        signedAt: s.signTime,
      })),
    };
  }

  async finalize(
    documentId: number,
    signerUsername: string,
    branchId: number,
    ipAddress: string,
    dto?: FinalizeSigningDto,
  ) {
    const doc = await this.checkSignPermission(documentId, signerUsername);
    const signerName = await this.bravoEmployees.displayName(signerUsername);

    const verifiedSession = await this.ensureSessionForFinalize(
      dto?.sessionId?.trim() || undefined,
      documentId,
      signerUsername,
      branchId,
    );
    const useRealProviderFlow = Boolean(verifiedSession);

    const signatureSteps = doc.Workflow?.WorkflowSteps ?? [];
    const signatureSignedActions = [
      'sign',
      'approve',
      'review',
      'initial_sign',
    ];
    const signatureCurrentStep = signatureSteps.find(
      (s) =>
        s.stepOrder === doc.currentStep &&
        signatureSignedActions.includes(s.actionType),
    );

    const stepWaitingApprovals = (doc.DocApprovals ?? []).filter(
      (a) => a.stepId === signatureCurrentStep?.id && a.status === 'waiting',
    );
    // Prefer delegate_confirm over delegate, and delegate over normal signer.
    const activeSignatureApproval =
      stepWaitingApprovals.find((a) => a.action === 'delegate_confirm') ??
      stepWaitingApprovals.find((a) => Boolean(a.delegatedFromApprovalId)) ??
      stepWaitingApprovals[0];

    if (!activeSignatureApproval) {
      throw new BadRequestException(
        'Bạn không có quyền xác nhận ký cho văn bản này tại thời điểm hiện tại',
      );
    }

    const signerComment = String(dto?.comment ?? '').trim() || undefined;
    if (signerComment) {
      await this.prisma.docApproval.update({
        where: { id: activeSignatureApproval.id },
        data: { comment: signerComment },
      });
    }

    const persistSignerCommentHistory = async () => {
      if (!signerComment) return;
      await this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: signerUsername,
          action: 'comment',
          description: `Nhận xét khi ký: ${signerComment}`,
        },
      });
    };

    const isDelegatedToUser = Boolean(
      activeSignatureApproval.delegatedFromApprovalId,
    );
    const signingScope = this.getSigningScope(doc, signatureCurrentStep);

    // MISA ESIGN FLOW
    if (dto?.misaData) {
      const rawCertSerial = dto.misaData.certSerial;
      const rawCertSubject = dto.misaData.certSubject;
      const rawSignatureHash = dto.misaData.signatureHash;
      const transactionId = dto.misaData.transactionId;

      const certSerial = rawCertSerial
        ? String(rawCertSerial).slice(0, 100)
        : null;
      const certSubject = rawCertSubject
        ? String(rawCertSubject).slice(0, 200)
        : null;
      const signatureHash = rawSignatureHash
        ? String(rawSignatureHash).slice(0, 128)
        : '';

      const steps = doc.Workflow?.WorkflowSteps ?? [];
      const currentSignStep = signatureCurrentStep;
      if (!currentSignStep) {
        throw new BadRequestException('Không tìm thấy bước ký số hiện tại');
      }

      await this.assertRequiredAttachmentsSigned({
        documentId,
        signerUsername,
        doc,
        signatureCurrentStep: currentSignStep,
        signKind: signingScope.signKind,
        requiredPdfIds: signingScope.requiredPdfIds,
        isDelegatedToUser,
        delegatedFromApprovalId:
          activeSignatureApproval.delegatedFromApprovalId,
      });

      const draftSignatures: any[] = await this.prisma.docSignature.findMany({
        where: {
          documentId,
          signerUsername,
          isDraft: true,
          attachmentId: { not: null },
          ...this.draftSignatureTypeFilter(signingScope.signKind),
        },
      });

      const signedAttachmentOps = await this.applyMisaPadesSignedPdf(
        doc,
        signerUsername,
        dto.misaData,
        draftSignatures,
      );

      const nextStep =
        await this.approvalsService.findNextStepSkippingSubmitterDuplicates(
          steps,
          currentSignStep.stepOrder,
          doc,
        );
      const isCompleted = !nextStep;
      const nextStatus = nextStep
        ? (STATUS_MAP[
            resolveSigningStatusKey(
              nextStep.actionType,
              nextStep.conditions,
              getDocumentStepInitialSignOverrides(doc),
              nextStep.id,
            )
          ] ?? 'approved')
        : (FINAL_STATUS_MAP[currentSignStep.actionType] ?? 'approved');
      const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;

      const txOps: any[] = [
        ...signedAttachmentOps,
        this.prisma.docSignature.create({
          data: {
            branchId,
            documentId,
            signerUsername,
            signMethod: 'MISA_ESIGN',
            certSerial,
            certSubject,
            signatureHash,
            ipAddress,
            status: 'success',
            signTime: new Date(),
            isDraft: false,
            isConfirmed: true,
            deviceInfo: `MISA Transaction: ${transactionId}`,
          },
        }),
        this.prisma.docSignature.updateMany({
          where: {
            documentId,
            signerUsername,
            isDraft: true,
            attachmentId: { not: null },
          },
          data: {
            isDraft: false,
            isConfirmed: true,
            signTime: new Date(),
            signatureHash: 'finalized',
          },
        }),
        this.prisma.docApproval.updateMany({
          where: {
            documentId,
            stepId: currentSignStep.id,
            approverUsername: signerUsername,
            status: 'waiting',
          },
          data: {
            status: 'done',
            action:
              currentSignStep.actionType === 'sign' ? 'signed' : 'approved',
            actedAt: new Date(),
          },
        }),
        this.prisma.document.update({
          where: { id: documentId },
          data: {
            status: nextStatus,
            currentStep: nextStepOrder,
            ...(isCompleted ? { completedAt: new Date() } : {}),
          },
        }),
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId,
            username: signerUsername,
            action: 'sign',
            description: isCompleted
              ? 'Ký số PAdES bằng MISA eSign thành công, văn bản đã hoàn tất luồng xử lý.'
              : `Ký số PAdES bằng MISA eSign thành công, chuyển sang bước "${nextStep?.stepName}"`,
            newData: dto.misaData as any,
          },
        }),
      ];

      let stepArrivalAssigneeId: string | null = null;
      if (nextStep) {
        stepArrivalAssigneeId =
          await this.approvalsService.createApprovalForStep(
            txOps,
            nextStep,
            doc,
          );
      }

      await this.prisma.$transaction(txOps);

      if (stepArrivalAssigneeId && nextStep) {
        void this.approvalsService.notifyAssigneeStepArrival(
          stepArrivalAssigneeId,
          doc,
          nextStep,
        );
      }

      this.autoPublishIfWorkflowCompleted(
        isCompleted,
        documentId,
        signerUsername,
        doc.branchId,
      );

      await persistSignerCommentHistory();

      return {
        message: isCompleted
          ? 'Ký số bằng MISA eSign thành công, văn bản đã được ban hành'
          : `Ký số bằng MISA eSign thành công, chuyển sang bước "${nextStep?.stepName}"`,
        data: { mode: 'MISA_ESIGN', transactionId },
      };
    }

    const lockResult = await this.prisma.docApproval.updateMany({
      where: { id: activeSignatureApproval.id, status: 'waiting' },
      data: { status: 'processing' },
    });

    if (lockResult.count === 0) {
      throw new BadRequestException(
        'Yêu cầu đang được xử lý hoặc đã hoàn tất.',
      );
    }

    try {
      const isDelegatorConfirm =
        activeSignatureApproval.action === 'delegate_confirm';

      // Confirm stage (người ký chính xác nhận sau khi ký hộ)
      if (isDelegatorConfirm) {
        const steps = doc.Workflow?.WorkflowSteps ?? [];
        const currentSignStep = signatureCurrentStep;
        if (!currentSignStep) {
          throw new BadRequestException('Không tìm thấy bước ký số hiện tại');
        }

        const nextStep =
          await this.approvalsService.findNextStepSkippingSubmitterDuplicates(
            steps,
            currentSignStep.stepOrder,
            doc,
          );
        const isCompleted = !nextStep;
        const totalPdfCount = doc.DocAttachments.length;
        const nextStatus = nextStep
          ? (STATUS_MAP[
              resolveSigningStatusKey(
                nextStep.actionType,
                nextStep.conditions,
                getDocumentStepInitialSignOverrides(doc),
                nextStep.id,
              )
            ] ?? 'approved')
          : (FINAL_STATUS_MAP[currentSignStep.actionType] ?? 'approved');
        const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;

        const txOps: any[] = [
          this.prisma.docApproval.updateMany({
            where: {
              documentId,
              stepId: currentSignStep.id,
              approverUsername: signerUsername,
              status: 'processing',
            },
            data: {
              status: 'done',
              action:
                currentSignStep.actionType === 'sign' ? 'signed' : 'approved',
              actedAt: new Date(),
            },
          }),
          this.prisma.document.update({
            where: { id: documentId },
            data: {
              status: nextStatus,
              currentStep: nextStepOrder,
              ...(isCompleted ? { completedAt: new Date() } : {}),
            },
          }),
        ];

        let stepArrivalAssigneeId: string | null = null;
        if (nextStep) {
          stepArrivalAssigneeId =
            await this.approvalsService.createApprovalForStep(
              txOps,
              nextStep,
              doc,
            );
        }

        txOps.push(
          this.prisma.docHistory.create({
            data: {
              branchId: doc.branchId,
              documentId,
              username: signerUsername,
              action: 'sign',
              description: isCompleted
                ? `Xác nhận ký hộ thành công (${totalPdfCount} file PDF). Văn bản đã hoàn tất luồng xử lý.`
                : `Xác nhận ký hộ thành công (${totalPdfCount} file PDF), chuyển sang bước "${nextStep.stepName}"`,
            },
          }),
          this.prisma.notification.create({
            data: {
              branchId: doc.branchId,
              username: doc.createdByUsername,
              title: `Văn bản đã được xác nhận ký hộ: ${doc.documentNumber}`,
              message: `Văn bản "${doc.title}" đã được ${signerName} xác nhận ký hộ thành công (${totalPdfCount} file).`,
              type: 'signature',
              referenceType: 'document',
              referenceId: documentId,
            },
          }),
        );

        if (isCompleted) {
          txOps.push(
            this.prisma.notification.create({
              data: {
                branchId: doc.branchId,
                username: doc.createdByUsername,
                title: 'Văn bản đã hoàn tất quá trình ký/phê duyệt',
                message: `Văn bản "${doc.title}" đã hoàn tất tất cả các bước.`,
                type: 'success',
                referenceType: 'document',
                referenceId: documentId,
              },
            }),
          );
        }

        await this.prisma.$transaction(txOps);

        if (stepArrivalAssigneeId && nextStep) {
          void this.approvalsService.notifyAssigneeStepArrival(
            stepArrivalAssigneeId,
            doc,
            nextStep,
          );
        }

        this.autoPublishIfWorkflowCompleted(
          isCompleted,
          documentId,
          signerUsername,
          doc.branchId,
        );

        if (isCompleted && currentSignStep) {
          void this.workflowStepMail.sendForWorkflowStep({
            documentId,
            documentNumber: doc.documentNumber,
            title: doc.title,
            branchId: doc.branchId,
            stepConditions: currentSignStep.conditions,
            subject: `Văn bản đã hoàn tất bước ký: ${doc.documentNumber}`,
            template: 'default',
          });
        }

        void this.systemLog
          .createLog({
            username: signerUsername,
            branchId: doc.branchId ?? undefined,
            action: 'DOC_SIGN_FINALIZE',
            module: 'signatures',
            description: `Xác nhận ký hộ văn bản #${documentId} (${totalPdfCount} file)`,
            severity: 'info',
            requestMethod: 'POST',
            requestUrl: `/api/v1/signatures/${documentId}/finalize`,
            ipAddress,
          })
          .catch(() => undefined);

        await persistSignerCommentHistory();

        return {
          message: isCompleted
            ? `Xác nhận ký hộ thành công ${totalPdfCount} file PDF`
            : `Xác nhận ký hộ thành công ${totalPdfCount} file PDF, chuyển sang bước "${nextStep.stepName}"`,
        };
      }

      if (useRealProviderFlow) {
        const steps = doc.Workflow?.WorkflowSteps ?? [];
        const currentSignStep = signatureCurrentStep;
        if (!currentSignStep) {
          throw new BadRequestException('Không tìm thấy bước ký số hiện tại');
        }

        const nextStep =
          await this.approvalsService.findNextStepSkippingSubmitterDuplicates(
            steps,
            currentSignStep.stepOrder,
            doc,
          );
        const isCompleted = !nextStep;
        const nextStatus = nextStep
          ? (STATUS_MAP[
              resolveSigningStatusKey(
                nextStep.actionType,
                nextStep.conditions,
                getDocumentStepInitialSignOverrides(doc),
                nextStep.id,
              )
            ] ?? 'approved')
          : (FINAL_STATUS_MAP[currentSignStep.actionType] ?? 'approved');
        const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;

        const txOps: any[] = [
          this.prisma.docSignature.create({
            data: {
              branchId,
              documentId,
              signerUsername,
              signMethod: 'provider_ca',
              signatureHash:
                verifiedSession.providerTxId ||
                verifiedSession.id ||
                'provider_ca',
              ipAddress,
              status: 'success',
              signTime: new Date(),
              isDraft: false,
              isConfirmed: true,
            },
          }),
          this.prisma.docApproval.updateMany({
            where: {
              documentId,
              stepId: currentSignStep.id,
              approverUsername: signerUsername,
              status: 'processing',
            },
            data: {
              status: 'done',
              action:
                currentSignStep.actionType === 'sign' ? 'signed' : 'approved',
              actedAt: new Date(),
            },
          }),
          this.prisma.document.update({
            where: { id: documentId },
            data: {
              status: nextStatus,
              currentStep: nextStepOrder,
              ...(isCompleted ? { completedAt: new Date() } : {}),
            },
          }),
          this.prisma.docHistory.create({
            data: {
              branchId: doc.branchId,
              documentId,
              username: signerUsername,
              action: 'sign',
              description: isCompleted
                ? 'Ký số bằng phần mềm CA thành công, văn bản đã hoàn tất luồng xử lý.'
                : `Ký số bằng phần mềm CA thành công, chuyển sang bước "${nextStep?.stepName}"`,
              newData: {
                provider: verifiedSession.provider,
                sessionId: verifiedSession.id,
                providerTxId: verifiedSession.providerTxId,
              } as any,
            },
          }),
          this.prisma.notification.create({
            data: {
              branchId: doc.branchId,
              username: doc.createdByUsername,
              title: `Văn bản đã được ký số: ${doc.documentNumber}`,
              message: `Văn bản "${doc.title}" đã được ${signerName} ký số thành công bằng phần mềm CA.`,
              type: 'signature',
              referenceType: 'document',
              referenceId: documentId,
            },
          }),
        ];

        let stepArrivalAssigneeId: string | null = null;
        if (nextStep) {
          stepArrivalAssigneeId =
            await this.approvalsService.createApprovalForStep(
              txOps,
              nextStep,
              doc,
            );
        }

        // Phiên CA trong ngày: không đánh consumedAt để tái sử dụng cho văn bản khác.

        await this.prisma.$transaction(txOps);

        if (stepArrivalAssigneeId && nextStep) {
          void this.approvalsService.notifyAssigneeStepArrival(
            stepArrivalAssigneeId,
            doc,
            nextStep,
          );
        }

        this.autoPublishIfWorkflowCompleted(
          isCompleted,
          documentId,
          signerUsername,
          doc.branchId,
        );

        if (isCompleted && currentSignStep) {
          void this.workflowStepMail.sendForWorkflowStep({
            documentId,
            documentNumber: doc.documentNumber,
            title: doc.title,
            branchId: doc.branchId,
            stepConditions: currentSignStep.conditions,
            subject: `Văn bản đã hoàn tất bước ký: ${doc.documentNumber}`,
            template: 'default',
          });
        }

        await persistSignerCommentHistory();

        return {
          message: isCompleted
            ? 'Ký số bằng phần mềm CA thành công, văn bản đã được ban hành'
            : `Ký số bằng phần mềm CA thành công, chuyển sang bước "${nextStep?.stepName}"`,
          data: {
            mode: 'provider_ca',
            sessionId: verifiedSession.id,
            provider: verifiedSession.provider,
          },
        };
      }

      const totalPdfCount = doc.DocAttachments.length;
      const { signKind, requiredPdfIds } = signingScope;
      const currentDraftTypes = await this.prisma.docSignature.findMany({
        where: {
          documentId,
          signerUsername,
          isDraft: true,
          attachmentId: { not: null },
        },
        select: { signatureType: true },
      });
      const hasInternalDraft = currentDraftTypes.some(
        (s) => s.signatureType === 'INTERNAL',
      );
      const hasApprovalDraft = currentDraftTypes.some(
        (s) => s.signatureType === 'APPROVAL',
      );
      const hasInitialDraft = currentDraftTypes.some(
        (s) => s.signatureType === 'INITIAL',
      );
      const effectiveSignKind =
        hasInitialDraft &&
        ((signKind === 'internal' && !hasInternalDraft) ||
          (signKind === 'approval' && !hasApprovalDraft))
          ? 'initial'
          : signKind;
      // Ký số bắt buộc chứng thư (MISA/CA). Nhánh này chỉ dán ảnh — ảnh mẫu có sẵn dòng
      // chứng thư nên trông như ký số thật nhưng PDF không có chữ ký kiểm chứng được.
      if (effectiveSignKind === 'internal') {
        throw new BadRequestException(
          'Bước Ký số yêu cầu chữ ký số (MISA eSign hoặc CA). Không thể ký bằng ảnh chữ ký.',
        );
      }
      const effectiveRequiredPdfIds =
        effectiveSignKind === signKind
          ? requiredPdfIds
          : resolveRequiredAttachmentIdsWithFallback({
              attachments: doc.DocAttachments ?? [],
              signKind: effectiveSignKind,
              signerSequence: signingScope.signerSequence,
            });

      await this.assertRequiredAttachmentsSigned({
        documentId,
        signerUsername,
        doc,
        signatureCurrentStep,
        signKind: effectiveSignKind,
        requiredPdfIds: effectiveRequiredPdfIds,
        isDelegatedToUser,
        delegatedFromApprovalId:
          activeSignatureApproval.delegatedFromApprovalId,
      });

      const draftSignatures: any[] = await this.prisma.docSignature.findMany({
        where: {
          documentId,
          signerUsername,
          isDraft: true,
          attachmentId: { not: null },
          ...this.draftSignatureTypeFilter(effectiveSignKind),
        },
      });

      const sigImageBytes = await this.resolveSignerSignatureBytes(
        signerUsername,
        dto?.signatureImageBase64 ?? dto?.misaData?.signatureImageBase64,
        effectiveSignKind === 'initial'
          ? 'INITIAL'
          : effectiveSignKind === 'approval'
            ? 'APPROVAL'
            : 'INTERNAL',
      );
      if (!sigImageBytes) {
        throw new BadRequestException(
          'Bạn chưa có ảnh chữ ký trên hệ thống. Vui lòng cấu hình chữ ký số (MISA) hoặc tải ảnh chữ ký trong Hồ sơ.',
        );
      }

      // Chuẩn hóa ảnh chữ ký:
      // - PNG/JPG/WEBP -> chuyển về PNG
      // - Tách nền (giữ lại phần chữ ký) để không đóng dấu bị “vuông nền”
      const sigHeader = sigImageBytes.slice(0, 12);
      const isPng =
        sigHeader.length >= 8 &&
        sigHeader[0] === 0x89 &&
        sigHeader[1] === 0x50 && // P
        sigHeader[2] === 0x4e && // N
        sigHeader[3] === 0x47 && // G
        sigHeader[4] === 0x0d &&
        sigHeader[5] === 0x0a &&
        sigHeader[6] === 0x1a &&
        sigHeader[7] === 0x0a;
      const isJpeg =
        sigHeader.length >= 3 && sigHeader[0] === 0xff && sigHeader[1] === 0xd8;
      const isWebp =
        sigHeader.length >= 12 &&
        sigHeader.toString('ascii', 0, 4) === 'RIFF' &&
        sigHeader.toString('ascii', 8, 12) === 'WEBP';

      let normalizedSigBytes = sigImageBytes;

      const sharp = require('sharp');
      if (!isPng && !isJpeg && !isWebp) {
        throw new BadRequestException(
          'File ảnh chữ ký không hợp lệ. Hỗ trợ PNG/JPG/WEBP.',
        );
      }

      if (isJpeg || isWebp) {
        try {
          normalizedSigBytes = await sharp(sigImageBytes).png().toBuffer();
        } catch {
          throw new BadRequestException(
            'Không thể chuyển đổi ảnh chữ ký sang PNG.',
          );
        }
      }

      // Tách nền theo ngưỡng động dựa trên độ sáng viền ảnh,
      // giúp ảnh upload mới (nền hơi xám do nén) vẫn bị xoá nền tốt.
      const { data, info } = await sharp(normalizedSigBytes)
        .ensureAlpha()
        .raw()
        .toBuffer({
          resolveWithObject: true,
        });

      const lum = (r: number, g: number, b: number) =>
        0.2126 * r + 0.7152 * g + 0.0722 * b;
      const w = info.width;
      const h = info.height;
      const step = Math.max(2, Math.floor(Math.min(w, h) / 80));
      const lums: number[] = [];

      const pushSample = (x: number, y: number) => {
        const i = (y * w + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a < 20) return;
        const L = lum(r, g, b);
        if (L > 180) lums.push(L);
      };

      for (let x = 0; x < w; x += step) {
        pushSample(x, 0);
        pushSample(x, h - 1);
      }
      for (let y = 0; y < h; y += step) {
        pushSample(0, y);
        pushSample(w - 1, y);
      }

      lums.sort((a, b) => a - b);
      const bgLum = lums.length ? lums[Math.floor(lums.length * 0.5)] : 245;
      const hard = Math.max(0, bgLum - 5);
      const soft = Math.max(0, bgLum - 25);

      for (let p = 0; p < w * h; p++) {
        const i = p * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];

        if (a < 20) {
          data[i + 3] = 0;
          continue;
        }

        const L = lum(r, g, b);
        if (L >= hard) {
          data[i + 3] = 0;
          continue;
        }
        if (L <= soft) {
          data[i + 3] = a;
          continue;
        }

        const t = (hard - L) / (hard - soft); // 0..1
        data[i + 3] = Math.round(t * a);
      }

      normalizedSigBytes = await sharp(data, {
        raw: { width: info.width, height: info.height, channels: 4 },
      })
        .png()
        .toBuffer();

      const signedDir = join(process.cwd(), 'uploads', 'signed');
      if (!existsSync(signedDir)) {
        mkdirSync(signedDir, { recursive: true });
      }

      const signedAttachmentOps: any[] = [];
      for (const attachment of doc.DocAttachments) {
        const draftsForAttachment = draftSignatures.filter(
          (s) => s.attachmentId === attachment.id,
        );
        if (draftsForAttachment.length === 0) continue;

        const originalPath = join(
          process.cwd(),
          (attachment.filePath ?? '').replace(/^\/+/, ''),
        );
        if (!existsSync(originalPath)) continue;

        const pdfBytes = readFileSync(originalPath);
        const pdfDoc = await PDFDocument.load(pdfBytes, {
          ignoreEncryption: true,
        });
        const embeddedByRotation = new Map<number, any>();

        for (const draft of draftsForAttachment) {
          const pageIndex = (draft.page ?? 1) - 1;
          const pages = pdfDoc.getPages();
          if (pageIndex < 0 || pageIndex >= pages.length) continue;

          const page = pages[pageIndex];
          const pageRotation = this.getPageRotationAngle(page);
          let embeddedSig = embeddedByRotation.get(pageRotation);
          if (!embeddedSig) {
            embeddedSig = await this.embedSignatureForPageRotation(
              pdfDoc,
              normalizedSigBytes,
              pageRotation,
            );
            embeddedByRotation.set(pageRotation, embeddedSig);
          }
          const resolvedBox = this.resolveDraftSignatureBox({
            page,
            draft: draft,
          });
          const contained = this.containImageInBox(resolvedBox, embeddedSig);
          page.drawImage(embeddedSig, contained);
        }

        const stampedBytes = await pdfDoc.save();
        const currentFileName = attachment.fileName;

        let newFileName = '';
        const signedRegex = /^(.*)_signed_(\d+)\.pdf$/i;
        const match = currentFileName.match(signedRegex);

        if (match) {
          const baseName = match[1];
          const currentNum = parseInt(match[2], 10);
          const nextNum = (currentNum + 1).toString().padStart(2, '0');
          newFileName = `${baseName}_signed_${nextNum}.pdf`;
        } else {
          const baseName = currentFileName.endsWith('.pdf')
            ? currentFileName.slice(0, -4)
            : currentFileName;
          newFileName = `${baseName}_signed_01.pdf`;

          // Save a copy of the original file with the predictable baseName so we can revert to it later
          const docsDir = join(process.cwd(), 'uploads', 'documents');
          if (!existsSync(docsDir)) mkdirSync(docsDir, { recursive: true });
          const originalCopyPath = join(docsDir, `${baseName}.pdf`);

          try {
            if (!existsSync(originalCopyPath) && existsSync(originalPath)) {
              copyFileSync(originalPath, originalCopyPath);
            }
          } catch (copyErr: any) {
            // silently ignore copy error
          }
        }

        const signedPath = join(signedDir, newFileName);
        writeFileSync(signedPath, stampedBytes);

        signedAttachmentOps.push(
          this.prisma.docAttachment.update({
            where: { id: attachment.id },
            data: {
              uploadedByUsername: signerUsername,
              fileName: newFileName,
              filePath: `/uploads/signed/${newFileName}`,
              // Prisma model `fileSize` là BigInt (file_size).
              // `stampedBytes.length` là number -> cần cast để tránh lỗi chuyển đổi kiểu.
              fileSize: BigInt(stampedBytes.length),
              fileHash: 'signed',
            },
          }),
        );
      }

      // If this is a delegation flow, the delegator may have confirmed drafts already
      // (e.g. đã xác nhận tọa độ cho file 1) but didn't finalize.
      // When delegate finalizes, stamp those delegator-confirmed drafts too, so files
      // are fully signed and show up in history, then advance workflow.
      let delegatorUsernameToFinalize: string | null = null;
      if (
        isDelegatedToUser &&
        activeSignatureApproval?.delegatedFromApprovalId
      ) {
        const delegatorApprovalId =
          activeSignatureApproval.delegatedFromApprovalId;
        const delegatorApproval = await this.prisma.docApproval.findUnique({
          where: { id: delegatorApprovalId },
          select: { approverUsername: true },
        });
        delegatorUsernameToFinalize =
          delegatorApproval?.approverUsername ?? null;

        if (delegatorUsernameToFinalize) {
          const delegatorDraftSignatures: any[] =
            await this.prisma.docSignature.findMany({
              where: {
                documentId,
                signerUsername: delegatorUsernameToFinalize,
                isDraft: true,
                isConfirmed: true,
                attachmentId: { not: null },
              },
            });

          if (delegatorDraftSignatures.length) {
            const delegatorSignedAttachmentOps =
              await this.stampDraftSignaturesToPdf(
                doc,
                delegatorUsernameToFinalize,
                delegatorDraftSignatures,
              );
            signedAttachmentOps.push(...delegatorSignedAttachmentOps);
          }
        }
      }

      const steps = doc.Workflow?.WorkflowSteps ?? [];
      const currentSignStep = steps.find(
        (s) => s.stepOrder === doc.currentStep,
      );

      const signedActions = ['sign', 'approve', 'review'];
      if (
        !currentSignStep ||
        !signedActions.includes(currentSignStep.actionType)
      ) {
        throw new BadRequestException(
          'Bước hiện tại không hỗ trợ chốt kết quả qua module ký số',
        );
      }

      const nextStep =
        await this.approvalsService.findNextStepSkippingSubmitterDuplicates(
          steps,
          currentSignStep.stepOrder,
          doc,
        );

      const isCompleted = !nextStep;
      const nextStatus = nextStep
        ? (STATUS_MAP[
            resolveSigningStatusKey(
              nextStep.actionType,
              nextStep.conditions,
              getDocumentStepInitialSignOverrides(doc),
              nextStep.id,
            )
          ] ?? 'approved')
        : (FINAL_STATUS_MAP[currentSignStep.actionType] ?? 'approved');
      const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;

      // New behavior: delegated signing should advance workflow directly
      // (no delegator confirmation step).
      const canAdvanceWorkflow = true;

      const txOps: any[] = [
        ...signedAttachmentOps,
        this.prisma.docSignature.updateMany({
          where: { documentId, signerUsername, isDraft: true },
          data: {
            isDraft: false,
            isConfirmed: true,
            signTime: new Date(),
            signatureHash: 'finalized',
          },
        }),
      ];

      if (delegatorUsernameToFinalize) {
        txOps.push(
          this.prisma.docSignature.updateMany({
            where: {
              documentId,
              signerUsername: delegatorUsernameToFinalize,
              isDraft: true,
              isConfirmed: true,
            },
            data: {
              isDraft: false,
              isConfirmed: true,
              signTime: new Date(),
              signatureHash: 'finalized',
            },
          }),
        );
      }

      if (canAdvanceWorkflow) {
        txOps.push(
          this.prisma.document.update({
            where: { id: documentId },
            data: {
              status: nextStatus,
              currentStep: nextStepOrder,
              ...(isCompleted ? { completedAt: new Date() } : {}),
            },
          }),
        );
      }

      let stepArrivalAssigneeId: string | null = null;
      if (nextStep && canAdvanceWorkflow) {
        stepArrivalAssigneeId =
          await this.approvalsService.createApprovalForStep(
            txOps,
            nextStep,
            doc,
          );
      }

      if (currentSignStep) {
        txOps.push(
          this.prisma.docApproval.updateMany({
            where: {
              documentId,
              stepId: currentSignStep.id,
              approverUsername: signerUsername,
              status: 'processing',
            },
            data: {
              status: 'done',
              action:
                currentSignStep.actionType === 'sign' ? 'signed' : 'approved',
              actedAt: new Date(),
            },
          }),
        );
      }

      // Note: delegate_confirm is intentionally NOT created anymore.
      // Delegated signer advances the workflow directly.

      const stepWasInitialOnly =
        resolveDocumentStepInitialSignOnly(
          currentSignStep,
          getDocumentStepInitialSignOverrides(doc),
        ) || effectiveSignKind === 'initial';
      const stepWasApproval = effectiveSignKind === 'approval';
      const historyAction = stepWasInitialOnly
        ? 'initial_sign'
        : stepWasApproval
          ? 'approve'
          : 'sign';
      const successVerb = stepWasInitialOnly
        ? 'Ký nháy'
        : stepWasApproval
          ? 'Ký duyệt'
          : 'Ký số';

      txOps.push(
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId,
            username: signerUsername,
            action: historyAction,
            description: isDelegatedToUser
              ? isCompleted
                ? `Ký hộ văn bản thành công (${totalPdfCount} file PDF). Văn bản đã hoàn tất luồng xử lý.`
                : `Ký hộ văn bản thành công (${totalPdfCount} file PDF), chuyển sang bước "${nextStep?.stepName}"`
              : canAdvanceWorkflow
                ? isCompleted
                  ? `${successVerb} thành công (${totalPdfCount} file PDF). Văn bản đã hoàn tất luồng xử lý.`
                  : `${successVerb} thành công (${totalPdfCount} file PDF), chuyển sang bước "${nextStep?.stepName}"`
                : `Ký hộ thành công (${totalPdfCount} file PDF).`,
            newData: {
              signatures: draftSignatures.map((s) => ({
                id: s.id,
                attachmentId: s.attachmentId,
                page: s.page,
                xPercent: s.xPercent,
                yPercent: s.yPercent,
                signatureType: s.signatureType,
                signTime: new Date(),
              })),
              delegatorSignatures: delegatorUsernameToFinalize
                ? (
                    await this.prisma.docSignature.findMany({
                      where: {
                        documentId,
                        signerUsername: delegatorUsernameToFinalize,
                        isConfirmed: true,
                      },
                    })
                  ).map((s) => ({
                    id: s.id,
                    attachmentId: s.attachmentId,
                    page: s.page,
                    xPercent: s.xPercent,
                    yPercent: s.yPercent,
                    signatureType: s.signatureType,
                    signTime: s.signTime,
                  }))
                : undefined,
            } as any,
          },
        }),
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: doc.createdByUsername,
            title: isDelegatedToUser
              ? `Văn bản đã được ký hộ: ${doc.documentNumber}`
              : stepWasInitialOnly
                ? `Văn bản đã được ký nháy: ${doc.documentNumber}`
                : stepWasApproval
                  ? `Văn bản đã được ký duyệt: ${doc.documentNumber}`
                  : `Văn bản đã được ký số: ${doc.documentNumber}`,
            message: isDelegatedToUser
              ? `Văn bản "${doc.title}" đã được ${signerName} ký hộ thành công (${totalPdfCount} file). Chuyển sang bước tiếp theo.`
              : stepWasInitialOnly
                ? `Văn bản "${doc.title}" đã được ${signerName} ký nháy thành công (${totalPdfCount} file).`
                : stepWasApproval
                  ? `Văn bản "${doc.title}" đã được ${signerName} ký duyệt thành công (${totalPdfCount} file).`
                  : `Văn bản "${doc.title}" đã được ${signerName} ký số thành công (${totalPdfCount} file).`,
            type: 'signature',
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      );

      if (canAdvanceWorkflow && isCompleted) {
        txOps.push(
          this.prisma.notification.create({
            data: {
              branchId: doc.branchId,
              username: doc.createdByUsername,
              title: 'Văn bản đã hoàn tất quá trình ký/phê duyệt',
              message: `Văn bản "${doc.title}" đã hoàn tất tất cả các bước.`,
              type: 'success',
              referenceType: 'document',
              referenceId: documentId,
            },
          }),
        );
      }

      await this.prisma.$transaction(txOps);

      if (stepArrivalAssigneeId && nextStep) {
        void this.approvalsService.notifyAssigneeStepArrival(
          stepArrivalAssigneeId,
          doc,
          nextStep,
        );
      }

      this.autoPublishIfWorkflowCompleted(
        canAdvanceWorkflow && isCompleted,
        documentId,
        signerUsername,
        branchId,
      );

      if (canAdvanceWorkflow && isCompleted && currentSignStep) {
        void this.workflowStepMail.sendForWorkflowStep({
          documentId,
          documentNumber: doc.documentNumber,
          title: doc.title,
          branchId: doc.branchId,
          stepConditions: currentSignStep.conditions,
          subject: `Văn bản đã hoàn tất bước ký: ${doc.documentNumber}`,
          template: 'default',
        });
      }

      void this.systemLog
        .createLog({
          username: signerUsername,
          branchId,
          action: 'DOC_SIGN_FINALIZE',
          module: 'signatures',
          description: `Chốt ký số văn bản #${documentId} (${totalPdfCount} file)`,
          severity: 'info',
          requestMethod: 'POST',
          requestUrl: `/api/v1/signatures/${documentId}/finalize`,
          ipAddress,
        })
        .catch(() => undefined);

      await persistSignerCommentHistory();

      return isDelegatedToUser
        ? { message: `Ký hộ thành công ${totalPdfCount} file PDF` }
        : {
            message: stepWasInitialOnly
              ? `Ký nháy thành công ${totalPdfCount} file PDF`
              : stepWasApproval
                ? `Ký duyệt thành công ${totalPdfCount} file PDF`
                : `Ký số thành công ${totalPdfCount} file PDF`,
            // Nhánh này chỉ đóng dấu ảnh (không có phiên CA/misaData) — không gọi là 'digital'.
            signingMode: stepWasInitialOnly
              ? 'initial'
              : stepWasApproval
                ? 'approval'
                : 'image',
          };
    } catch (err) {
      await this.prisma.docApproval.update({
        where: { id: activeSignatureApproval.id },
        data: { status: 'waiting' },
      });
      throw err;
    }
  }

  async uploadSupportingAttachments(
    documentId: number,
    files: any[],
    username: string,
    branchId: number,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        branchId: true,
        status: true,
        documentNumber: true,
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const signingStatuses = [
      'submitted',
      'reviewing',
      'initial_signing',
      'signing',
      'publishing',
      'overdue',
    ];
    if (!signingStatuses.includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ được tải tệp bổ sung khi văn bản đang trong luồng xử lý',
      );
    }

    const waitingApproval = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        approverUsername: username,
        status: 'waiting',
      },
      select: { id: true },
    });
    if (!waitingApproval) {
      throw new BadRequestException(
        'Chỉ người đang được phân công xử lý bước hiện tại mới được tải tệp bổ sung',
      );
    }

    const attachments = files.map((file) => {
      const fileName = decodeUploadedFileName(file.originalname);
      return {
        branchId: doc.branchId,
        documentId,
        fileName,
        filePath: `/uploads/documents/${file.filename}`,
        fileSize: BigInt(file.size),
        fileType: extname(fileName).substring(1).toLowerCase() || 'unknown',
        mimeType: file.mimetype,
        fileHash: file.filename,
        uploadedByUsername: username,
        isSupporting: true,
      };
    });

    const created = await Promise.all(
      attachments.map((data) =>
        this.prisma.docAttachment.create({
          data,
          select: {
            id: true,
            fileName: true,
            filePath: true,
            fileType: true,
            isSupporting: true,
          },
        }),
      ),
    );

    await this.prisma.docHistory.create({
      data: {
        branchId: doc.branchId,
        documentId,
        username,
        action: 'upload_attachment',
        description: `Tải lên ${files.length} tệp bổ sung khi ký: ${created
          .map((a) => a.fileName)
          .join(', ')}`,
      },
    });

    void this.systemLog
      .createLog({
        username,
        branchId: branchId || doc.branchId,
        action: 'DOC_UPLOAD_SUPPORTING_ATTACHMENTS',
        module: 'signatures',
        description: `Người ký tải lên ${files.length} tệp bổ sung cho văn bản #${documentId}`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: `/api/v1/signatures/${documentId}/supporting-attachments`,
      })
      .catch(() => undefined);

    return {
      message: 'Tải tệp bổ sung thành công',
      count: created.length,
      files: created,
    };
  }

  async deleteSupportingAttachment(
    documentId: number,
    attachmentId: number,
    username: string,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, branchId: true, status: true },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const signingStatuses = [
      'submitted',
      'reviewing',
      'initial_signing',
      'signing',
      'publishing',
      'overdue',
    ];
    if (!signingStatuses.includes(doc.status)) {
      throw new BadRequestException(
        'Chỉ được xóa tệp bổ sung khi văn bản đang trong luồng xử lý',
      );
    }

    const waitingApproval = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        approverUsername: username,
        status: 'waiting',
      },
      select: { id: true },
    });
    if (!waitingApproval) {
      throw new BadRequestException(
        'Chỉ người đang được phân công xử lý bước hiện tại mới được xóa tệp bổ sung',
      );
    }

    const attachment = await this.prisma.docAttachment.findFirst({
      where: { id: attachmentId, documentId, deletedAt: null },
    });
    if (!attachment) {
      throw new NotFoundException(`Attachment #${attachmentId} not found`);
    }
    if (attachment.uploadedByUsername !== username) {
      throw new ForbiddenException(
        'Chỉ được xóa tệp do chính bạn tải lên ở bước này',
      );
    }

    const hasSignature = await this.prisma.docSignature.findFirst({
      where: {
        documentId,
        attachmentId,
        OR: [{ isConfirmed: true }, { isDraft: false }],
      },
      select: { id: true },
    });
    if (hasSignature) {
      throw new BadRequestException(
        'Không thể xóa tệp đã có chữ ký. Chỉ xóa được tệp bổ sung chưa ký.',
      );
    }

    await this.prisma.docAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: new Date() },
    });

    await this.prisma.docHistory.create({
      data: {
        branchId: doc.branchId,
        documentId,
        username,
        action: 'delete_attachment',
        description: `Xóa tệp bổ sung: ${attachment.fileName}`,
      },
    });

    return { id: attachmentId, deleted: true };
  }

  async sendOtp(documentId: number, username: string) {
    await this.checkSignPermission(documentId, username);
    // Email/fullName live on Supplier identity, not role-only UserRole.
    throw new BadRequestException(
      'Email nhận OTP lấy từ Supplier SSO. UserRole cục bộ không còn lưu email — chưa gửi được OTP từ hồ sơ local.',
    );
  }

  async finalizeWithOtp(
    documentId: number,
    username: string,
    branchId: number,
    otp: string,
    ipAddress: string,
  ) {
    const key = `${documentId}_${username}`;
    const stored = this.signOtps.get(key);

    if (!stored) {
      throw new BadRequestException(
        'Không tìm thấy phiên yêu cầu OTP hoặc mã đã hết hạn. Vui lòng gửi lại OTP.',
      );
    }

    if (stored.expiresAt < Date.now()) {
      this.signOtps.delete(key);
      throw new BadRequestException(
        'Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi lại OTP mới.',
      );
    }

    if (stored.otp !== otp) {
      throw new BadRequestException(
        'Mã xác thực OTP không chính xác. Vui lòng thử lại.',
      );
    }

    this.signOtps.delete(key);
    return this.finalize(documentId, username, branchId, ipAddress);
  }
}
