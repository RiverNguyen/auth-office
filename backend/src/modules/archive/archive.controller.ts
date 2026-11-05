import { Controller, Get, Query, Req, InternalServerErrorException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ArchiveService } from './archive.service';
import { SearchArchiveDto } from './dto/search-archive.dto';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import * as fs from 'fs';
import * as path from 'path';

@ApiTags('Lưu trữ')
@ApiBearerAuth()
@Controller('archive')
export class ArchiveController {
  constructor(private readonly service: ArchiveService) { }

  @Get('search')
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Tìm kiếm nâng cao văn bản đã ban hành' })
  search(@Query() query: SearchArchiveDto) {
    return this.service.search(query);
  }

  @Get('reports')
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Xuất báo cáo thống kê văn bản' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  getReports(@CurrentUser() user: JwtUser, @Query('year') year?: string) {
    const parsedYear = year ? Number(year) : undefined;
    return this.service.getReports(user, parsedYear);
  }

  @Get('reports/export')
  @RequirePermissions('DOC_VIEW')
  @ApiOperation({ summary: 'Tải file Excel báo cáo thống kê văn bản' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  async exportReports(
    @CurrentUser() user: JwtUser,
    @Query('year') year: string | undefined,
    @Req() req: any,
  ) {
    try {
      const parsedYear = year ? Number(year) : undefined;
      const result = await this.service.buildReportsExcel(user, parsedYear);
      const res = req.res;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.fileName}"`,
      );
      res.send(result.buffer);
    } catch (error: any) {
      const logFile = path.join(process.cwd(), 'backend_error.log');
      const time = new Date().toISOString();
      const logMsg = `[${time}] EXPORT_ERROR User:${user.sub} Year:${year}\n${error.stack || error}\n\n`;
      fs.appendFileSync(logFile, logMsg);
      console.error('[ArchiveController] Export Error:', error);
      throw new InternalServerErrorException('Lỗi hệ thống khi tạo báo cáo Excel. Vui lòng kiểm tra log.');
    }
  }
}
