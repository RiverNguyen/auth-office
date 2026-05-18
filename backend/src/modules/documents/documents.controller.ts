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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentDto } from './dto/query-document.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import {
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { randomBytes } from 'crypto';
import { ApiConsumes } from '@nestjs/swagger';

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'documents');

@ApiTags('Documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get()
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Lấy danh sách văn bản (phân trang, filter)' })
  findAll(@Query() query: QueryDocumentDto, @CurrentUser() user: JwtUser) {
    return this.service.findAll(query, user.sub, user.roleCode, user.branchId);
  }

  @Get(':id')
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Lấy chi tiết một văn bản' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({ summary: 'Tạo văn bản mới (Draft)' })
  create(@Body() dto: CreateDocumentDto, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user.sub, user.branchId ?? 0);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Cập nhật văn bản (chỉ sửa khi draft/rejected)' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa văn bản (Soft delete, chỉ khi draft)' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Trình ký văn bản (chuyển từ draft → submitted)' })
  submit(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.submit(id, user.sub);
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
        const ext = extname(String(file.originalname)).toLowerCase();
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
  uploadAttachments(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: any[],
    @Req() req: any,
    @CurrentUser() user: JwtUser,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất 1 file');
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
      userId: user.sub,
      branchId: user.branchId ?? 0,
      htmlOverride: body?.html,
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
      userId: user.sub,
      zones: Array.isArray(body?.zones) ? body.zones : [],
    });
  }
}
