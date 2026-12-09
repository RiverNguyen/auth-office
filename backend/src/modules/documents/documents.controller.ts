import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  ParseIntPipe,
  Req,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentDto } from './dto/query-document.dto';
import { RecallDocumentDto } from './dto/recall-document.dto';
import { ExtendDeadlineDto } from './dto/extend-deadline.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import {
  UseInterceptors,
  UploadedFiles,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { randomBytes } from 'crypto';
import { ApiConsumes } from '@nestjs/swagger';
import { Public } from '../../core/decorators/public.decorator';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import {
  assertSafeDiskUpload,
  assertSafeUploadFilename,
} from '../fs/upload-safety.util';
import { VirusScanService } from '../fs/virus-scan.service';

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'documents');

@ApiTags('Văn bản')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly service: DocumentsService,
    private readonly virusScan: VirusScanService,
  ) {}

  @Get()
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Lấy danh sách văn bản (phân trang, filter)' })
  findAll(@Query() query: QueryDocumentDto, @CurrentUser() user: JwtUser) {
    return this.service.findAll(query, user.sub, user.roleCode, user.branchId);
  }

  @Post('validate-info')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Kiểm tra thông tin cơ bản trước khi tạo văn bản' })
  validateInfo(
    @Body() body: { title?: string; documentTypeId?: number; documentNumber?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.validateCreateInfo(
      {
        title: body?.title,
        documentTypeId: body?.documentTypeId,
        documentNumber: body?.documentNumber,
      },
      user.branchId ?? 0,
    );
  }

  @Get(':id')
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Lấy chi tiết một văn bản' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.findOne(id, { username: user.sub, roleCode: user.roleCode });
  }

  @Post()
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo văn bản mới (Draft)' })
  create(@Body() dto: CreateDocumentDto, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user.sub, user.branchId ?? 0, {
      departmentName: user.departmentName,
    });
  }

  @Post('office-draft')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo file DOCX nháp từ biểu mẫu để sửa bằng ONLYOFFICE' })
  createOfficeDraft(
    @Body() body: { documentTypeId?: number; documentNumber?: string; title?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createOfficeDraft({
      documentTypeId: Number(body?.documentTypeId),
      branchId: user.branchId ?? 0,
      documentNumber: body?.documentNumber,
      title: body?.title,
      user,
    });
  }

  @Post('office-draft/blank')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo file DOCX trắng để soạn bằng ONLYOFFICE' })
  createBlankOfficeDraft(
    @Body() body: { documentTypeId?: number; documentNumber?: string; title?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createBlankOfficeDraft({
      branchId: user.branchId ?? 0,
      documentTypeId: body?.documentTypeId ? Number(body.documentTypeId) : undefined,
      documentNumber: body?.documentNumber,
      title: body?.title,
      user,
    });
  }

  @Post('office-draft/upload')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo file DOCX nháp từ file người dùng tải lên để sửa bằng ONLYOFFICE' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(UPLOAD_DIR)) {
            mkdirSync(UPLOAD_DIR, { recursive: true });
          }
          cb(null, UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          cb(null, `${unique}${extname(String(file.originalname)).toLowerCase()}`);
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
        if (ext !== '.docx') {
          return cb(
            new BadRequestException('Chỉ chấp nhận file biểu mẫu định dạng .docx'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async createOfficeDraftFromUpload(
    @UploadedFile() file: any,
    @Body() body: { documentTypeId?: number; documentNumber?: string; title?: string },
    @CurrentUser() user: JwtUser,
  ) {
    if (!file) throw new BadRequestException('Vui lòng chọn file DOCX');
    const originalName = decodeUploadedFileName(String(file.originalname));
    await assertSafeDiskUpload(file.path, originalName, file.mimetype, this.virusScan);
    return this.service.createOfficeDraftFromUpload({
      filePath: file.path,
      originalName: file.originalname,
      branchId: user.branchId ?? 0,
      documentTypeId: body?.documentTypeId ? Number(body.documentTypeId) : undefined,
      documentNumber: body?.documentNumber,
      title: body?.title,
      user,
    });
  }

  @Post(':id/office-draft')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo file DOCX nháp từ văn bản hiện có để sửa bằng ONLYOFFICE' })
  createOfficeDraftFromDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { title?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createOfficeDraftFromDocument({
      documentId: id,
      title: body?.title,
      user,
    });
  }

  @Post('office-draft/:key/callback')
  @HttpCode(200)
  @Public()
  @ApiOperation({ summary: 'ONLYOFFICE callback lưu file DOCX nháp văn bản' })
  officeDraftCallback(
    @Param('key') key: string,
    @Body() body: any,
  ) {
    return this.service.handleOfficeDraftCallback(key, body);
  }

  @Post('office-draft/:key/forcesave')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Yêu cầu ONLYOFFICE lưu ngay file DOCX nháp văn bản' })
  forceSaveOfficeDraft(
    @Param('key') key: string,
    @Body() body: { documentKey?: string },
  ) {
    return this.service.forceSaveOfficeDraft({
      officeDraftKey: key,
      documentKey: body?.documentKey,
      waitMs: 10000,
    });
  }

  @Put(':id')
  @ApiOperation({ summary: 'Cập nhật văn bản (chỉ sửa khi draft/rejected)' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user.sub);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa văn bản (Soft delete, chỉ khi draft)' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user.sub, user.roleCode);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Trình ký văn bản (chuyển từ draft → submitted)' })
  submit(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.submit(id, user.sub);
  }

  @Post(':id/recall')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({
    summary:
      'Thu hồi văn bản về một bước trong luồng (chỉ người trình, chưa phát hành)',
  })
  recall(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RecallDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.recall(id, user.sub, dto);
  }

  @Post(':id/approvals/:approvalId/extend-deadline')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({
    summary:
      'Gia hạn deadline cho bước ký/duyệt đang chờ xử lý (người trình hoặc admin)',
  })
  extendDeadline(
    @Param('id', ParseIntPipe) id: number,
    @Param('approvalId', ParseIntPipe) approvalId: number,
    @Body() dto: ExtendDeadlineDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.extendApprovalDeadline(
      id,
      approvalId,
      user.sub,
      user.roleCode,
      dto,
    );
  }

  @Post(':id/publish-directly')
  @ApiOperation({ summary: 'Ban hành trực tiếp văn bản (không qua luồng trình ký)' })
  publishDirectly(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.publishDirectly(id, user.sub, user.branchId ?? 0);
  }

  @Post(':id/attachments')
  @ApiOperation({ summary: 'Tải lên các tệp đính kèm cho văn bản' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      storage: diskStorage({
        destination: (_req: any, _file: any, cb: any) => {
          if (!existsSync(UPLOAD_DIR)) {
            mkdirSync(UPLOAD_DIR, { recursive: true });
          }
          cb(null, UPLOAD_DIR);
        },
        filename: (_req: any, file: any, cb: any) => {
          const unique = randomBytes(8).toString('hex');
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `${unique}${ext}`);
        },
      }),
      limits: { fileSize: 2048 * 1024 * 1024 }, // 2GB (Max supported range)
      fileFilter: (_req: any, file: any, cb: any) => {
        const originalName = decodeUploadedFileName(String(file.originalname));
        try {
          assertSafeUploadFilename(originalName);
        } catch (error) {
          return cb(error, false);
        }
        const ext = extname(originalName).toLowerCase();
        if (ext !== '.pdf') {
          return cb(
            new BadRequestException(
              'Hệ thống chỉ chấp nhận tệp trình ký có định dạng .pdf',
            ),
            false,
          );
        }
        const { PrismaClient } = require('@prisma/client');
        const prisma = new PrismaClient();
        prisma.systemSetting.findFirst({
          where: { branchId: null, group: 'general', key: 'allowedExts' },
        })
          .then((setting: any) => {
            const allowedExts = setting?.value
              ? setting.value.split(',').map((s: string) => s.trim().toLowerCase())
              : ['.pdf'];
            if (allowedExts.includes('.pdf')) {
              cb(null, true);
            } else {
              cb(
                new BadRequestException(
                  'Định dạng .pdf không được cấu hình cho phép tải lên trong cài đặt chung của hệ thống',
                ),
                false,
              );
            }
          })
          .catch(() => {
            cb(null, true);
          })
          .finally(() => {
            prisma.$disconnect().catch(() => {});
          });
      },
    }),
  )
  async uploadAttachments(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: any[],
    @Req() req: any,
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
    
    // Extract zones metadata from form fields (zones_${fileName})
    const zonesMap: Record<string, any[]> = {};
    Object.keys(req.body || {}).forEach(key => {
      if (key.startsWith('zones_')) {
        const fileName = key.substring(6); // Remove 'zones_' prefix
        try {
          zonesMap[fileName] = JSON.parse(req.body[key]);
        } catch {
          // Ignore invalid JSON
        }
      }
    });
    
    return this.service.uploadAttachments(
      id,
      files,
      user.sub,
      user.branchId ?? 0,
      zonesMap,
    );
  }

  @Post(':id/notify-upload')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Gửi thông báo/email sau khi upload văn bản' })
  notifyUploadedDocument(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.notifyUploadedDocument(id, user.sub);
  }

  @Post(':id/mark-uploaded')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Đánh dấu văn bản upload đã lưu chính thức' })
  markUploaded(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.markUploadedDocument(id, user.sub);
  }

  @Delete(':id/attachments/:attachmentId')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Xóa tệp đính kèm khỏi văn bản upload/nháp' })
  deleteAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.deleteAttachment(id, attachmentId, user.sub);
  }

  @Post(':id/ensure-html-pdf')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({
    summary:
      'Tạo/đảm bảo PDF attachment từ nội dung HTML (dùng cho soạn thảo theo template)',
  })
  ensureHtmlPdfAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { html?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.ensureHtmlPdfAttachment({
      documentId: id,
      username: user.sub,
      branchId: user.branchId ?? 0,
      htmlOverride: body?.html,
    });
  }

  @Post(':id/ensure-office-draft-pdf')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({
    summary:
      'Tạo PDF attachment từ DOCX nháp bằng ONLYOFFICE để vẽ vùng ký',
  })
  ensureOfficeDraftPdfAttachment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { officeDraftKey?: string; documentKey?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.ensureOfficeDraftPdfAttachment({
      documentId: id,
      username: user.sub,
      branchId: user.branchId ?? 0,
      officeDraftKey: body?.officeDraftKey ?? '',
      documentKey: body?.documentKey,
    });
  }

  @Patch(':id/attachments/:attachmentId/signature-zones')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Cập nhật vùng ký cho 1 file đính kèm PDF' })
  updateAttachmentSignatureZones(
    @Param('id', ParseIntPipe) id: number,
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Body() body: { zones: any[] },
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.updateAttachmentSignatureZones({
      documentId: id,
      attachmentId,
      username: user.sub,
      zones: Array.isArray(body?.zones) ? body.zones : [],
    });
  }
}
