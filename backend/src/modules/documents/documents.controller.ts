import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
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
      limits: { fileSize: 1024 * 1024 * 1024 }, // 1GB
    }),
  )
  uploadAttachments(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: any[],
    @CurrentUser() user: JwtUser,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất 1 file');
    }
    return this.service.uploadAttachments(
      id,
      files,
      user.sub,
      user.branchId ?? 0,
    );
  }
}
