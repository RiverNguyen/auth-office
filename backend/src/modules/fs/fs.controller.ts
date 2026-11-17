import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import {
  ConfirmUploadDto,
  CopyFsNodeDto,
  CreateFolderDto,
  ListFsDto,
  PresignUploadDto,
  UpdateFsNodeDto,
  UploadFsDto,
} from './dto/fs.dto';
import { FS_VIEW_PERMISSION, FsService } from './fs.service';
import type { UploadedMemoryFile } from './fs.service';

// File lớn hơn thì frontend dùng /fs/presign + /fs/confirm
const DIRECT_UPLOAD_LIMIT = 50 * 1024 * 1024;

@ApiTags('File manager')
@ApiBearerAuth()
@RequirePermissions(FS_VIEW_PERMISSION)
@Controller('fs')
export class FsController {
  constructor(private readonly service: FsService) {}

  @Get()
  @ApiOperation({
    summary: 'Liệt kê nội dung thư mục (bỏ trống parentId = thư mục gốc)',
  })
  list(@Query() query: ListFsDto, @CurrentUser() user: JwtUser) {
    return this.service.list(query.parentId, this.service.ctx(user));
  }

  @Get('info')
  @ApiOperation({ summary: 'Dung lượng đã dùng / hạn mức của user' })
  info(@CurrentUser() user: JwtUser) {
    return this.service.info(this.service.ctx(user));
  }

  @Post('folder')
  @ApiOperation({ summary: 'Tạo thư mục' })
  createFolder(@Body() dto: CreateFolderDto, @CurrentUser() user: JwtUser) {
    return this.service.createFolder(dto, this.service.ctx(user));
  }

  @Post('upload')
  @ApiOperation({ summary: 'Upload file nhỏ (≤ 50MB) qua server' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: DIRECT_UPLOAD_LIMIT },
    }),
  )
  upload(
    @Body() dto: UploadFsDto,
    @UploadedFile() file: UploadedMemoryFile,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.upload(dto.parentId, file, this.service.ctx(user));
  }

  @Post('presign')
  @ApiOperation({
    summary: 'Lấy presigned URL để upload file lớn thẳng lên MinIO/S3',
  })
  presign(@Body() dto: PresignUploadDto, @CurrentUser() user: JwtUser) {
    return this.service.presignUpload(dto, this.service.ctx(user));
  }

  @Post('confirm')
  @ApiOperation({
    summary: 'Xác nhận đã upload xong qua presigned URL, lưu metadata',
  })
  confirm(@Body() dto: ConfirmUploadDto, @CurrentUser() user: JwtUser) {
    return this.service.confirmUpload(dto, this.service.ctx(user));
  }

  @Get(':id/download')
  @ApiOperation({
    summary: 'Lấy presigned URL tải file (inline=1 để xem trực tiếp)',
  })
  download(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('inline') inline: string | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.downloadUrl(id, this.service.ctx(user), inline === '1');
  }

  @Get(':id/onlyoffice-config')
  @ApiOperation({
    summary: 'Cấu hình ONLYOFFICE để xem file Word/Excel/PowerPoint',
  })
  onlyOfficeConfig(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.onlyOfficeConfig(id, this.service.ctx(user));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết file/thư mục' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.findOne(id, this.service.ctx(user));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Đổi tên và/hoặc di chuyển (đổi parentId)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFsNodeDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(id, dto, this.service.ctx(user));
  }

  @Post(':id/copy')
  @ApiOperation({ summary: 'Sao chép file/thư mục (kèm cây con)' })
  copy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CopyFsNodeDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.copy(id, dto, this.service.ctx(user));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xoá mềm file/thư mục (kèm cây con)' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUser) {
    return this.service.remove(id, this.service.ctx(user));
  }
}
