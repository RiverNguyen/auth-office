import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync } from 'fs';
import { extname, join } from 'path';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
} from '@nestjs/swagger';
import { DocumentTypesService } from './document-types.service';
import { CreateDocumentTypeDto } from './dto/create-document-type.dto';
import { UpdateDocumentTypeDto } from './dto/update-document-type.dto';
import { QueryDocumentTypeDto } from './dto/query-document-type.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { Public } from '../../core/decorators/public.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import {
  assertSafeDiskUpload,
  assertSafeUploadFilename,
} from '../fs/upload-safety.util';
import { VirusScanService } from '../fs/virus-scan.service';

const OFFICE_TEMPLATE_DIR = join(process.cwd(), 'uploads', 'office-templates');

@ApiTags('Loại văn bản')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('document-types')
export class DocumentTypesController {
  constructor(
    private readonly service: DocumentTypesService,
    private readonly virusScan: VirusScanService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách loại văn bản' })
  findAll(@Query() query: QueryDocumentTypeDto, @CurrentUser() user: JwtUser) {
    return this.service.findAll(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết loại văn bản' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.findOne(id, user);
  }

  @Post(':id/office-template')
  @RequirePermissions('DOC_TYPE_UPDATE')
  @ApiOperation({ summary: 'Upload biểu mẫu DOCX để chỉnh bằng ONLYOFFICE' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!existsSync(OFFICE_TEMPLATE_DIR))
            mkdirSync(OFFICE_TEMPLATE_DIR, { recursive: true });
          cb(null, OFFICE_TEMPLATE_DIR);
        },
        filename: (req, file, cb) => {
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `document-type-${req.params.id}${ext}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        const originalName = decodeUploadedFileName(String(file.originalname));
        try {
          assertSafeUploadFilename(originalName);
        } catch (error) {
          return cb(error as BadRequestException, false);
        }
        const ext = extname(originalName).toLowerCase();
        if (ext !== '.docx') {
          return cb(
            new BadRequestException('ONLYOFFICE chỉ hỗ trợ biểu mẫu .docx'),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 100 * 1024 * 1024 },
    }),
  )
  async uploadOfficeTemplate(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: any,
    @CurrentUser() user: JwtUser,
  ) {
    if (!file) throw new BadRequestException('Vui lòng chọn file .docx');
    const originalName = decodeUploadedFileName(String(file.originalname));
    await assertSafeDiskUpload(file.path, originalName, file.mimetype, this.virusScan);
    return this.service.getOfficeTemplateConfig(id, originalName, user);
  }

  @Get(':id/office-template/config')
  @RequirePermissions('DOC_TYPE_UPDATE')
  @ApiOperation({ summary: 'Lấy cấu hình ONLYOFFICE cho biểu mẫu DOCX' })
  getOfficeTemplateConfig(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.getOfficeTemplateConfig(id, undefined, user);
  }

  @Post(':id/office-template/callback')
  @HttpCode(200)
  @Public()
  @ApiOperation({ summary: 'ONLYOFFICE callback lưu biểu mẫu DOCX' })
  officeTemplateCallback(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    return this.service.handleOfficeTemplateCallback(id, body);
  }

  @Post(':id/office-template/forcesave')
  @RequirePermissions('DOC_TYPE_UPDATE')
  @ApiOperation({ summary: 'Yêu cầu ONLYOFFICE lưu ngay biểu mẫu DOCX' })
  forceSaveOfficeTemplate(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.forceSaveOfficeTemplate(id, user);
  }

  @Post()
  @RequirePermissions('DOC_TYPE_CREATE')
  @ApiOperation({ summary: 'Tạo mới loại văn bản' })
  create(@Body() dto: CreateDocumentTypeDto, @CurrentUser() user: JwtUser) {
    return this.service.create(dto, user);
  }

  @Put(':id')
  @RequirePermissions('DOC_TYPE_UPDATE')
  @ApiOperation({ summary: 'Cập nhật loại văn bản (chỉ người tạo)' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateDocumentTypeDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermissions('DOC_TYPE_DELETE')
  @ApiOperation({ summary: 'Xóa loại văn bản (chỉ người tạo)' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user);
  }
}
