import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MisaEsignService } from './misa-esign.service';
import { MisaInitDto } from './dto/misa-init.dto';
import { MisaLoginDto } from './dto/misa-login.dto';
import { MisaOtpDto } from './dto/misa-otp.dto';
import { MisaResendOtpDto } from './dto/misa-resend-otp.dto';
import { MisaAccessTokenDto, MisaCertsDto } from './dto/misa-certs.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { misaError } from './misa-errors';

@ApiTags('MISA eSign')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('misa-esign')
export class MisaEsignController {
  constructor(
    private readonly service: MisaEsignService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('certificates')
  @ApiOperation({ summary: 'Lấy danh sách chứng thư số từ MISA' })
  async getCertificates(@CurrentUser() user: JwtUser) {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình',
      );
    }

    const apiConfig = (app.apiConfig || {}) as any;
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    const token = await this.service.resolveSigningAccessToken({
      clientId,
      clientKey,
      userName: apiConfig.userName,
      password: apiConfig.password,
      username: user.sub,
    });

    return this.service.getUserCertificates(
      clientId,
      clientKey,
      token,
      user.sub,
    );
  }

  @Post('certificates')
  @ApiOperation({
    summary: 'Lấy danh sách chứng thư số từ MISA (dùng access token)',
  })
  async getCertificatesWithToken(
    @CurrentUser() user: JwtUser,
    @Body() dto: MisaCertsDto,
  ) {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình',
      );
    }

    const apiConfig = (app.apiConfig || {}) as any;
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    const token = await this.service.resolveSigningAccessToken({
      clientId,
      clientKey,
      accessToken: dto.accessToken,
      userName: dto.userName || apiConfig.userName,
      password: dto.password || apiConfig.password,
      username: user.sub,
    });

    return this.service.getUserCertificates(
      clientId,
      clientKey,
      token,
      user.sub,
    );
  }

  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập MISA eSign và kiểm tra yêu cầu OTP' })
  async login(@CurrentUser() user: JwtUser, @Body() dto: MisaLoginDto) {
    return this.service.loginWithPassword({
      userName: dto.userName,
      password: dto.password,
      username: user.sub,
    });
  }

  @Post('verify-otp')
  @ApiOperation({ summary: 'Xác thực OTP MISA eSign (SMS/Email)' })
  async verifyOtp(@Body() dto: MisaOtpDto) {
    return this.service.verifyOtp({
      userName: dto.userName,
      code: dto.code,
      otpType: dto.otpType ?? 1,
    });
  }

  @Post('resend-otp')
  @ApiOperation({ summary: 'Gửi lại OTP MISA eSign (SMS/Email)' })
  async resendOtp(@Body() dto: MisaResendOtpDto) {
    return this.service.resendOtp({
      userName: dto.userName,
      language: dto.language,
    });
  }

  @Post('certificates/:certAlias/signature-images')
  @ApiOperation({
    summary: 'Lấy danh sách ảnh chữ ký mẫu gắn với chứng thư MISA',
  })
  async getCertificateSignatureImages(
    @CurrentUser() user: JwtUser,
    @Param('certAlias') certAlias: string,
    @Body() dto: MisaAccessTokenDto,
  ) {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });
    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình',
      );
    }

    const apiConfig = (app.apiConfig || {}) as any;
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    const token = await this.service.resolveSigningAccessToken({
      clientId,
      clientKey,
      accessToken: dto.accessToken,
      userName: apiConfig.userName,
      password: apiConfig.password,
      username: user.sub,
    });

    return this.service.getCertificateSignatureImages(
      clientId,
      clientKey,
      token,
      certAlias,
      user.sub,
    );
  }

  @Post('initiate')
  @ApiOperation({ summary: 'Khởi tạo giao dịch ký số MISA' })
  async initiate(@CurrentUser() user: JwtUser, @Body() dto: MisaInitDto) {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình',
      );
    }

    const apiConfig = (app.apiConfig || {}) as any;
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    const token = await this.service.resolveSigningAccessToken({
      clientId,
      clientKey,
      accessToken: dto.accessToken,
      userName: dto.userName || apiConfig.userName,
      password: dto.password || apiConfig.password,
      username: user.sub,
    });

    const document = await this.prisma.document.findUnique({
      where: { id: dto.documentId },
      include: {
        DocAttachments: { where: { fileType: 'pdf', deletedAt: null } },
      },
    });

    if (!document || document.DocAttachments.length === 0) {
      throw misaError('MISA_FILE_NOT_FOUND', 'Văn bản không có file PDF để ký');
    }

    const attachments = await this.pickAttachments(
      document.DocAttachments,
      dto,
      dto.documentId,
      user.sub,
    );

    const certs = await this.service.getUserCertificates(
      clientId,
      clientKey,
      token,
    );
    const certIdNorm = String(dto.certificateId || '').toLowerCase();
    const targetCert = certs.find((c: any) => {
      const aliases = [
        c?.keyAlias,
        c?.certAlias,
        c?.certificateId,
        c?.id,
        c?.certKey,
      ]
        .filter(Boolean)
        .map((v: string) => String(v).toLowerCase());
      return aliases.includes(certIdNorm);
    });

    if (!targetCert) {
      throw misaError(
        'MISA_CERT_NOT_FOUND',
        'Không tìm thấy chứng thư số tương ứng.',
      );
    }

    const certAlias = String(
      targetCert.keyAlias ||
        targetCert.certAlias ||
        targetCert.certKey ||
        dto.certificateId ||
        '',
    );
    const certUserId = String(
      targetCert.userId ||
        targetCert.username ||
        targetCert.userName ||
        targetCert.cspUserId ||
        '',
    );
    const certValue =
      targetCert.certificate ||
      targetCert.certValue ||
      targetCert.certData ||
      targetCert.publicKey ||
      null;
    const certChainRaw =
      targetCert.certificateChain ||
      targetCert.certiticateChain ||
      targetCert.chain ||
      [];
    const certChain = Array.isArray(certChainRaw)
      ? certChainRaw.filter(Boolean)
      : [certChainRaw].filter(Boolean);

    if (!certAlias || !certUserId || !certValue) {
      throw misaError(
        'MISA_CERT_NOT_FOUND',
        `Chứng thư số thiếu dữ liệu bắt buộc (alias=${Boolean(certAlias)}, userId=${Boolean(certUserId)}, certificate=${Boolean(certValue)}).`,
      );
    }

    const transaction = await this.service.initiateSigning({
      clientId,
      clientKey,
      accessToken: token,
      certAlias,
      username: certUserId,
      documentId: dto.documentId,
      branchId: document.branchId,
      attachments: attachments.map((a) => ({
        id: a.id,
        filePath: a.filePath,
        fileName: a.fileName,
      })),
      certificate: certValue,
      certificateChain: certChain,
      signerUsername: user.sub,
      signatureImageBase64: dto.signatureImageBase64,
      reason: document.title?.trim()
        ? `Xác nhận ký: ${document.title.trim()}`
        : undefined,
    });

    return {
      transactionId: transaction.transactionId,
      attachmentIds: transaction.attachmentIds,
      misaDocumentIds: transaction.misaDocumentIds,
      // Giữ cho client cũ (web) đọc 1 file
      attachmentId: transaction.attachmentIds[0],
      misaDocumentId: transaction.misaDocumentIds[0],
      accessToken: token,
    };
  }

  /**
   * File ký trong giao dịch: attachmentIds → attachmentId (cũ) → mọi PDF có vị trí chữ ký nháp
   * của người ký (không có thì file PDF đầu tiên, như trước).
   */
  private async pickAttachments<T extends { id: number }>(
    pdfs: T[],
    dto: MisaInitDto,
    documentId: number,
    signer: string,
  ): Promise<T[]> {
    const requested = dto.attachmentIds?.length
      ? [...new Set(dto.attachmentIds)]
      : dto.attachmentId
        ? [dto.attachmentId]
        : null;
    if (requested) {
      const missing = requested.filter((id) => !pdfs.some((a) => a.id === id));
      if (missing.length) {
        throw misaError(
          'MISA_FILE_NOT_FOUND',
          `Không tìm thấy file PDF cần ký: #${missing.join(', #')}.`,
        );
      }
      return requested.map((id) => pdfs.find((a) => a.id === id)!);
    }
    const drafts = await this.prisma.docSignature.findMany({
      where: {
        documentId,
        signerUsername: signer,
        isDraft: true,
        attachmentId: { not: null },
      },
      select: { attachmentId: true },
    });
    const withDraft = pdfs.filter((a) =>
      drafts.some((d) => d.attachmentId === a.id),
    );
    return withDraft.length ? withDraft : [pdfs[0]];
  }

  @Post('status/:txId')
  @ApiOperation({ summary: 'Kiểm tra trạng thái giao dịch ký MISA' })
  async getStatus(
    @Param('txId') txId: string,
    @Body() dto: MisaAccessTokenDto,
    @CurrentUser() user: JwtUser,
  ) {
    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      throw misaError(
        'MISA_APP_NOT_CONFIGURED',
        'MISA eSign chưa được cấu hình',
      );
    }

    const apiConfig = (app.apiConfig || {}) as any;
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey =
      apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;

    const token = await this.service.resolveSigningAccessToken({
      clientId,
      clientKey,
      accessToken: dto.accessToken,
      username: user.sub,
    });

    return this.service.checkStatus(clientId, clientKey, token, txId, user.sub);
  }
}
