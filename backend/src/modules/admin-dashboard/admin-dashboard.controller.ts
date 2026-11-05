import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { AdminDashboardService } from './admin-dashboard.service';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';

@ApiTags('Dashboard quản trị')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('admin')
export class AdminDashboardController {
  constructor(private adminDashboardService: AdminDashboardService) {}

  @Get('dashboard')
  @RequirePermissions('ADMIN_DASHBOARD')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({
    summary: 'Thống kê tổng quan: Users, Documents, Roles, Workflows',
  })
  getStats(@CurrentUser() user: JwtUser) {
    return this.adminDashboardService.getStats(user);
  }

  @Get('dashboard/charts')
  @RequirePermissions('ADMIN_DASHBOARD')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({
    summary: 'Dữ liệu biểu đồ: VB theo tháng, theo loại, theo phòng ban',
  })
  getChartData(@CurrentUser() user: JwtUser) {
    return this.adminDashboardService.getChartData(user);
  }

  @Get('dashboard/activities')
  @RequirePermissions('ADMIN_DASHBOARD')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Hoạt động gần đây' })
  getRecentActivities(@CurrentUser() user: JwtUser) {
    return this.adminDashboardService.getRecentActivities(user);
  }

  @Get('logs')
  @RequirePermissions('SYSTEM_LOG')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Nhật ký hệ thống — phân trang' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 50 })
  @ApiQuery({ name: 'module', required: false, type: String })
  @ApiQuery({ name: 'severity', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  getLogs(
    @Query('page') page: number,
    @Query('limit') limit: number,
    @Query('module') module: string,
    @Query('severity') severity: string,
    @Query('search') search: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.adminDashboardService.getSystemLogs(
      { page, limit, module, severity, search, startDate, endDate },
      user,
    );
  }
}
