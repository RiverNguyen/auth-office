import { Controller, Get, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../core/decorators/roles.decorator';
import { TiptapConvertService } from './tiptap-convert.service';

@ApiTags('Chuyển đổi Tiptap')
@ApiBearerAuth()
@Controller('tiptap-convert')
export class TiptapConvertController {
  constructor(private readonly service: TiptapConvertService) {}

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
  importDocx(@UploadedFile() file: any) {
    return this.service.importDocx(file);
  }
}
