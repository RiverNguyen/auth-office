import { BadRequestException, Controller, Get, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { extname } from 'path';
import { Roles } from '../../core/decorators/roles.decorator';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import { assertSafeBufferUpload } from '../fs/upload-safety.util';
import { VirusScanService } from '../fs/virus-scan.service';
import { TiptapConvertService } from './tiptap-convert.service';

@ApiTags('Chuyển đổi Tiptap')
@ApiBearerAuth()
@Controller('tiptap-convert')
export class TiptapConvertController {
  constructor(
    private readonly service: TiptapConvertService,
    private readonly virusScan: VirusScanService,
  ) {}

  @Get('import-docx-config')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Lấy cấu hình import DOCX Tiptap Pro' })
  getImportDocxConfig() {
    return this.service.getClientImportConfig();
  }

  @Post('import-docx')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Import DOCX bằng Tiptap Convert API' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async importDocx(@UploadedFile() file: any) {
    if (!file?.buffer) {
      throw new BadRequestException('Vui lòng tải lên file .docx');
    }
    const originalName = decodeUploadedFileName(String(file.originalname || ''));
    await assertSafeBufferUpload(file.buffer, originalName, file.mimetype, this.virusScan);
    if (extname(originalName).toLowerCase() !== '.docx') {
      throw new BadRequestException('Chỉ chấp nhận file định dạng .docx');
    }
    return this.service.importDocx(file);
  }
}
