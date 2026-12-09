import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { existsSync, mkdirSync } from 'fs';
import { extname, join } from 'path';
import { randomBytes } from 'crypto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateRepositoryFileDto } from './dto/create-repository-file.dto';
import { QueryRepositoryFilesDto } from './dto/query-repository-files.dto';
import { UpdateRepositoryFileDto } from './dto/update-repository-file.dto';
import { RepositoryFilesService } from './repository-files.service';
import { assertSafeUploadFilename } from '../fs/upload-safety.util';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'repository');

@ApiTags('Kho tài liệu')
@ApiBearerAuth()
@Controller('repository-files')
export class RepositoryFilesController {
  constructor(private readonly service: RepositoryFilesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách file trong kho văn bản' })
  findAll(@Query() query: QueryRepositoryFilesDto, @CurrentUser() user: JwtUser) {
    return this.service.findAll(query, user.sub, user.branchId ?? 0);
  }

  @Post()
  @ApiOperation({ summary: 'Upload file vào kho văn bản' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
          cb(null, UPLOAD_DIR);
        },
        filename: (_req, file, cb) => {
          const ext = extname(String(file.originalname)).toLowerCase();
          cb(null, `${Date.now()}-${randomBytes(8).toString('hex')}${ext}`);
        },
      }),
      limits: { fileSize: 2048 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        try {
          assertSafeUploadFilename(decodeUploadedFileName(String(file.originalname)));
          cb(null, true);
        } catch (error) {
          cb(error as BadRequestException, false);
        }
      },
    }),
  )
  create(
    @Body() dto: CreateRepositoryFileDto,
    @UploadedFile() file: any,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.create(dto, file, user.sub, user.branchId ?? 0);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Tải file trong kho văn bản' })
  download(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
    @Res({ passthrough: true }) res: any,
  ) {
    return this.service.download(id, user.sub, user.branchId ?? 0).then(({ file, stream }) => {
      res.set({
        'Content-Type': file.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      });
      return new StreamableFile(stream);
    });
  }

  @Get(':id/onlyoffice-config')
  @ApiOperation({ summary: 'Lấy cấu hình ONLYOFFICE xem file kho văn bản' })
  onlyOfficeConfig(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.getOnlyOfficeConfig(id, user.sub, user.branchId ?? 0);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết file trong kho văn bản' })
  findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.findOne(id, user.sub, user.branchId ?? 0);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Chỉnh sửa thông tin/quyền xem file kho văn bản' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRepositoryFileDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, user.sub, user.branchId ?? 0);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa file do mình upload' })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, user.sub, user.branchId ?? 0);
  }
}
