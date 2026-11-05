import { Controller, Post, Get, UseGuards, Query, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { DeadlineService } from './deadline.service';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Hạn xử lý')
@ApiBearerAuth()
@Controller('deadline')
@UseGuards(JwtAuthGuard)
export class DeadlineController {
  constructor(private readonly deadlineService: DeadlineService) {}

  @Post('check')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Chạy kiểm tra hạn xử lý ngay (admin)' })
  async triggerCheck() {
    return this.deadlineService.runNow();
  }

  @Get('status')
  @ApiOperation({ summary: 'Trạng thái job nhắc hạn' })
  async getStatus() {
    return this.deadlineService.getStatus();
  }

  @Get('near-overdue')
  @ApiOperation({ summary: 'Danh sách phê duyệt sắp quá hạn' })
  @ApiQuery({ name: 'hours', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getNearOverdue(
    @CurrentUser() user: JwtUser,
    @Query('hours') hours?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedHours = hours ? Number(hours) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.deadlineService.listNearOverdue(user, parsedHours, parsedLimit);
  }

  @Post('near-overdue/:approvalId/remind')
  @ApiOperation({ summary: 'Gửi nhắc nhở cho phê duyệt sắp quá hạn' })
  async remindNearOverdue(
    @CurrentUser() user: JwtUser,
    @Param('approvalId') approvalId: string,
  ) {
    return this.deadlineService.remindNearOverdue(Number(approvalId), user);
  }
}
