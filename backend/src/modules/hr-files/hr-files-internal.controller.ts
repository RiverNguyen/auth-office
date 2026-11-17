import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiConsumes, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { HrFileNode } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { Public } from '../../core/decorators/public.decorator';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import type { UploadedMemoryFile } from '../fs/fs.service';
import {
  InternalDeleteDto,
  InternalListDto,
  InternalUploadDto,
} from './dto/hr-files.dto';
import { InternalApiExceptionFilter } from './internal-api.filter';
import { InternalApiGuard } from './internal-api.guard';
import { HrFilesService, hrErrors } from './hr-files.service';

// Decorator chạy lúc import nên đọc env trực tiếp; service kiểm tra lại theo ConfigService
const MULTER_LIMIT = (Number(process.env.HR_FILE_MAX_MB) || 50) * 1024 * 1024;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** API nội bộ cho Portal (mục 2 tài liệu tích hợp). Không dùng JWT; xác thực bằng IP + X-Internal-Token. */
@ApiTags('Internal — Portal hồ sơ nhân sự')
@ApiHeader({ name: 'X-Internal-Token', required: true })
@Public()
@UseGuards(InternalApiGuard)
@UseFilters(InternalApiExceptionFilter)
@Controller('internal/employee-files')
export class HrFilesInternalController {
  constructor(private readonly service: HrFilesService) {}

  @Post()
  @ApiOperation({
    summary:
      'Ghi file vào gốc folder nhân viên (201 tạo mới, 200 khi external_key đã có)',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MULTER_LIMIT },
    }),
  )
  async upload(
    @Body() dto: InternalUploadDto,
    @UploadedFile() file: UploadedMemoryFile | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!file) throw hrErrors.validation('file là bắt buộc');
    const createdAt = dto.created_at ? new Date(dto.created_at) : undefined;
    const employee = await this.service.requireEmployee(dto.supplier_user_id);

    if (dto.external_key) {
      const existing = await this.service.findByExternalKey(dto.external_key);
      if (existing) {
        if (existing.employeeUsername !== employee)
          throw hrErrors.validation('external_key đã dùng cho nhân viên khác');
        res.status(200);
        return this.toItem(existing);
      }
    }

    const uploader = await this.service.requireActor(
      dto.uploaded_by,
      'uploaded_by',
    );
    file.originalname =
      dto.original_name?.trim() || decodeUploadedFileName(file.originalname);
    const { node, created } = await this.service.storeFile(
      employee,
      null,
      file,
      {
        source: 'portal',
        createdBy: uploader,
        note: dto.note,
        externalKey: dto.external_key,
        createdAt,
      },
    );
    res.status(created ? 201 : 200);
    return this.toItem(node);
  }

  @Get()
  @ApiOperation({ summary: 'Liệt kê tài liệu đang hiển thị của nhân viên' })
  async list(@Query() query: InternalListDto) {
    const employee = await this.service.requireEmployee(query.supplier_user_id);
    const rows = await this.service.listEmployeeFiles(employee, query.source);
    const supplierId = await this.service.supplierIdsOf(
      rows.map((r) => r.node.createdBy),
    );
    return rows.map(({ node, folderPath }) => ({
      ...this.item(node, supplierId(node.createdBy)),
      folder_path: folderPath,
      updated_at: node.updatedAt,
    }));
  }

  @Get(':id/content')
  @ApiOperation({ summary: 'Stream nội dung file' })
  async content(@Param('id') id: string) {
    if (!UUID_RE.test(id)) throw hrErrors.fileNotFound();
    const node = await this.service.visibleFile(id);
    const stream = await this.service.openStream(node);
    return new StreamableFile(stream, {
      type: node.mimeType || 'application/octet-stream',
      length: Number(node.size),
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(node.name)}`,
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Ẩn tài liệu do Portal tải lên (gọi lại vẫn 204)' })
  async hide(@Param('id') id: string, @Query() query: InternalDeleteDto) {
    const deletedBy = await this.service.requireActor(
      query.deleted_by,
      'deleted_by',
    );
    if (!UUID_RE.test(id)) throw hrErrors.fileNotFound();
    await this.service.hideFromPortal(id, deletedBy);
  }

  private async toItem(node: HrFileNode) {
    const supplierId = await this.service.supplierIdsOf([node.createdBy]);
    return this.item(node, supplierId(node.createdBy));
  }

  private item(node: HrFileNode, uploadedBy: number | null) {
    return {
      id: node.id,
      name: node.name,
      size: Number(node.size),
      checksum_sha256: node.checksumSha256,
      source: node.source,
      uploaded_by: uploadedBy,
      created_at: node.createdAt,
    };
  }
}
