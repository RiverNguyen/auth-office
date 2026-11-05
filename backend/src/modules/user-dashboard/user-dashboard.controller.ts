import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { UserDashboardService } from './user-dashboard.service';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Bảng điều khiển')
@ApiBearerAuth()
@Controller('dashboard')
export class UserDashboardController {
  constructor(private readonly service: UserDashboardService) {}

  @Get('statistics')
  @ApiOperation({ summary: 'Lấy thống kê số lượng văn bản cho User Dashboard' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  getStatistics(
    @CurrentUser() user: JwtUser,
    @Query('year') year?: string,
  ) {
    const parsedYear = year ? Number(year) : undefined;
    return this.service.getStatistics(user, parsedYear);
  }
}
