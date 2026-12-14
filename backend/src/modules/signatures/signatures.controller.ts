import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiConsumes,
  ApiQuery,
} from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { extname, join } from 'path';
import { randomBytes } from 'crypto';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import {
  assertSafeDiskUpload,
  assertSafeUploadFilename,
} from '../fs/upload-safety.util';
import { VirusScanService } from '../fs/virus-scan.service';
import { SignaturesService } from './signatures.service';
import { SignDocumentDto } from './dto/sign-document.dto';
import { RejectSignDto } from './dto/reject-sign.dto';
import { SaveDraftDto } from './dto/save-draft.dto';
import { InitSigningDto } from './dto/init-signing.dto';
import { FinalizeSigningDto } from './dto/finalize-signing.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { MobilePush } from '../notifications/mobile-push.interceptor';

const SUPPORTING_UPLOAD_DIR = join(process.cwd(), 'uploads', 'documents');
const SUPPORTING_EXTS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.zip',
  '.rar',
  '.txt',
]);

@ApiTags('Chữ ký số')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('signatures')
export class SignaturesController {
  constructor(
    private readonly service: SignaturesService,
    private readonly virusScan: VirusScanService,
  ) {}

  @Get('pending')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Danh sách văn bản chờ user hiện tại ký số' })
  findPending(@CurrentUser() user: JwtUser) {
    return this.service.findPending(user.sub);
  }

  @Get('signed')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Danh sách văn bản user hiện tại đã ký' })
  findSigned(@CurrentUser() user: JwtUser) {
    return this.service.findSignedByUser(user.sub);
  }

  @Get('providers')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Danh sách nhà cung cấp ký số động cho mobile' })
  getProviders(@CurrentUser() user: JwtUser) {
    return this.service.getSigningProviders(user.branchId ?? null);
  }

  @Post('init')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Khởi tạo deep link ký số theo nhà cung cấp' })
  initSigning(@Body() dto: InitSigningDto, @CurrentUser() user: JwtUser) {
    return this.service.initSigning(
      dto,
      user.sub,
      user.branchId ?? 0,
      user.supplierUserId != null && String(user.supplierUserId).trim()
        ? String(user.supplierUserId)
        : user.sub,
    );
  }

  // ─── 2-Step Commit Endpoints ───

  @Post(':documentId/save-draft')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Lưu tạm tọa độ chữ ký (Draft)' })
  saveDraft(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: SaveDraftDto,
    @Req() req: any,
    @CurrentUser() user: JwtUser,
  ) {
    const ipAddress = req.ip || '127.0.0.1';
    return this.service.saveDraft(
      documentId,
      user.sub,
      user.branchId ?? 0,
      dto,
      ipAddress,
    );
  }

  @Get(':documentId/coords')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Lấy danh sách tọa độ chữ ký và trạng thái file' })
  getCoords(
    @Param('documentId', ParseIntPipe) documentId: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.getCoords(documentId, user.sub);
  }

  @Post(':documentId/finalize')
  @MobilePush()
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({
    summary: 'Chốt ký số (Final Commit) và chuyển luồng trình ký',
  })
  finalize(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: FinalizeSigningDto,
    @Req() req: any,
    @CurrentUser() user: JwtUser,
  ) {
    const ipAddress = req.ip || '127.0.0.1';
    return this.service.finalize(
      documentId,
      user.sub,
      user.branchId ?? 0,
      ipAddress,
      dto,
    );
  }

  @Post(':documentId/send-otp')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Gửi mã OTP xác thực ký số qua email' })
  sendOtp(
    @Param('documentId', ParseIntPipe) documentId: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.sendOtp(documentId, user.sub);
  }

  @Post(':documentId/finalize-otp')
  @MobilePush()
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Xác thực mã OTP và hoàn tất ký số văn bản' })
  finalizeWithOtp(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: { otp: string },
    @Req() req: any,
    @CurrentUser() user: JwtUser,
  ) {
    const ipAddress = req.ip || '127.0.0.1';
    return this.service.finalizeWithOtp(
      documentId,
      user.sub,
      user.branchId ?? 0,
      dto.otp,
      ipAddress,
    );
  }

  @Get('sessions/active')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({
    summary:
      'Phiên ký CA đã xác nhận trong ngày (tái sử dụng, không cần mở app lại)',
  })
  @ApiQuery({ name: 'provider', required: false, type: String })
  getActiveSigningSession(
    @Query('provider') provider: string | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.getActiveSigningSession(
      user.sub,
      user.branchId ?? 0,
      provider,
    );
  }

  @Get('sessions/:sessionId')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Lấy trạng thái phiên ký số CA' })
  getSigningSession(
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.getSigningSession(
      sessionId,
      user.sub,
      user.branchId ?? 0,
    );
  }

  @Post('sessions/:sessionId/complete')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({
    summary:
      'Đánh dấu phiên ký CA đã hoàn tất (dùng khi chưa tích hợp callback tự động)',
  })
  completeSigningSession(
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.completeSigningSession(
      sessionId,
      user.sub,
      user.branchId ?? 0,
    );
  }

  @Post(':documentId/confirm/:attachmentId')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Xác nhận tọa độ chữ ký' })
  confirm(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @CurrentUser() user: JwtUser,
    @Req() req: any,
  ) {
    const ipAddress = req.ip || '127.0.0.1';
    return this.service.confirmSignature(
      documentId,
      attachmentId,
      user.sub,
      user.branchId ?? 0,
      ipAddress,
    );
  }

  @Post(':documentId/supporting-attachments')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({
    summary: 'Người ký tải tệp bổ sung khi đang xử lý bước ký/duyệt',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(SUPPORTING_UPLOAD_DIR)) {
            mkdirSync(SUPPORTING_UPLOAD_DIR, { recursive: true });
          }
          cb(null, SUPPORTING_UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `${unique}${ext}`);
        },
      }),
      limits: { fileSize: 100 * 1024 * 1024 },
      fileFilter: (_req: any, file: any, cb: any) => {
        const originalName = decodeUploadedFileName(String(file.originalname));
        try {
          assertSafeUploadFilename(originalName);
        } catch (error) {
          return cb(error, false);
        }
        const ext = extname(originalName).toLowerCase();
        if (!SUPPORTING_EXTS.has(ext)) {
          return cb(
            new BadRequestException(
              `Định dạng ${ext || '(không rõ)'} không được phép. Cho phép: ${Array.from(SUPPORTING_EXTS).join(', ')}`,
            ),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async uploadSupportingAttachments(
    @Param('documentId', ParseIntPipe) documentId: number,
    @UploadedFiles() files: any[],
    @CurrentUser() user: JwtUser,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất 1 file');
    }
    try {
      for (const file of files) {
        await assertSafeDiskUpload(
          file.path,
          decodeUploadedFileName(String(file.originalname)),
          file.mimetype,
          this.virusScan,
        );
      }
    } catch (error) {
      for (const file of files) {
        try {
          unlinkSync(file.path);
        } catch {
          /* ignore */
        }
      }
      throw error;
    }
    return this.service.uploadSupportingAttachments(
      documentId,
      files,
      user.sub,
      user.branchId ?? 0,
    );
  }

  @Delete(':documentId/supporting-attachments/:attachmentId')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({
    summary: 'Người ký xóa tệp bổ sung đã tải lên ở bước hiện tại',
  })
  deleteSupportingAttachment(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.deleteSupportingAttachment(
      documentId,
      attachmentId,
      user.sub,
    );
  }

  // ─── Legacy Endpoints ───

  @Post(':documentId/sign')
  @MobilePush()
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Thực hiện ký số bằng CA / Token' })
  sign(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: SignDocumentDto,
    @Req() req: any,
    @CurrentUser() user: JwtUser,
  ) {
    const ipAddress = req.ip || '127.0.0.1';
    return this.service.sign(
      documentId,
      user.sub,
      user.branchId ?? 0,
      dto,
      ipAddress,
    );
  }

  @Post(':documentId/reject')
  @MobilePush()
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Từ chối ký số' })
  reject(
    @Param('documentId', ParseIntPipe) id: number,
    @Body() dto: RejectSignDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reject(id, user.sub, dto);
  }

  @Get(':documentId/download-all')
  @RequirePermissions('DOC_SIGN')
  @ApiOperation({ summary: 'Tải về toàn bộ tệp tin đã ký (ZIP)' })
  async downloadAll(
    @Param('documentId', ParseIntPipe) documentId: number,
    @CurrentUser() user: JwtUser,
    @Req() req: any,
  ) {
    const res = req.res;
    return this.service.downloadAllAttachments(documentId, user.sub, res);
  }
}
