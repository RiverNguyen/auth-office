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
  Req,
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
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import type { UploadedMemoryFile } from '../fs/fs.service';
import {
  HrCreateFolderDto,
  HrEmployeeDto,
  HrListDto,
  HrUpdateDto,
  HrUploadDto,
  HrZipDto,
} from './dto/hr-files.dto';
import { HrFilesService } from './hr-files.service';

const MULTER_LIMIT = (Number(process.env.HR_FILE_MAX_MB) || 50) * 1024 * 1024;

/** Hồ sơ nhân sự trên Office: nhân viên xem folder của mình, HR (HR_FILES_MANAGE) xem/sửa của mọi người. */
@ApiTags('Hồ sơ nhân sự')
@ApiBearerAuth()
@Controller('hr-files')
export class HrFilesController {
  constructor(private readonly service: HrFilesService) {}

  @Get()
  @ApiOperation({
    summary: 'Nội dung một thư mục trong hồ sơ (bỏ trống employee = của mình)',
  })
  async list(@Query() q: HrListDto, @CurrentUser() user: JwtUser) {
    return this.service.list(
      await this.service.actor(user),
      q.employee,
      q.parentId,
    );
  }

  @Get('folders')
  @ApiOperation({ summary: 'Mọi thư mục trong hồ sơ, để chọn đích khi chuyển' })
  async folders(@Query() q: HrEmployeeDto, @CurrentUser() user: JwtUser) {
    return this.service.folders(await this.service.actor(user), q.employee);
  }

  @Get('employees')
  @ApiOperation({ summary: 'HR: nhân viên đã có hồ sơ' })
  async employees(@CurrentUser() user: JwtUser) {
    return this.service.employees(await this.service.actor(user));
  }

  @Post('folder')
  @ApiOperation({ summary: 'Tạo thư mục con' })
  async createFolder(
    @Body() dto: HrCreateFolderDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.createFolder(
      await this.service.actor(user),
      dto.employee,
      dto.parentId,
      dto.name,
    );
  }

  @Post('upload')
  @ApiOperation({ summary: 'HR upload file vào hồ sơ nhân viên' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MULTER_LIMIT },
    }),
  )
  async upload(
    @Body() dto: HrUploadDto,
    @UploadedFile() file: UploadedMemoryFile | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    if (file) file.originalname = decodeUploadedFileName(file.originalname);
    return this.service.upload(
      await this.service.actor(user),
      dto.employee,
      dto.parentId,
      file,
    );
  }

  @Post('zip')
  @ApiOperation({
    summary: 'Tải ZIP nhiều file/folder hồ sơ (bỏ id = cả hồ sơ nhân viên)',
  })
  async zip(
    @Body() dto: HrZipDto,
    @CurrentUser() user: JwtUser,
    @Req() req: { res: any },
  ) {
    return this.service.zipDownload(
      await this.service.actor(user),
      dto.items,
      req.res,
    );
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Presigned URL tải file (inline=1 để xem)' })
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('inline') inline: string | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.downloadUrl(
      await this.service.actor(user),
      id,
      inline === '1',
    );
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Đổi tên (file: chỉ HR) và/hoặc chuyển thư mục' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HrUpdateDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.update(await this.service.actor(user), id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Ẩn file (chỉ HR) hoặc xoá thư mục trống' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.remove(await this.service.actor(user), id);
  }
}
