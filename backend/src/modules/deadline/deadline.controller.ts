import { Controller, Post, Get, UseGuards, Query, Param } from '@nestjs/common';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { DeadlineService } from './deadline.service';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@Controller('deadline')
@UseGuards(JwtAuthGuard)
export class DeadlineController {
  constructor(private readonly deadlineService: DeadlineService) {}

  @Post('check')
  async triggerCheck() {
    return this.deadlineService.runNow();
  }

  @Get('status')
  async getStatus() {
    return { active: true, reminderHours: 2, cronInterval: 'EVERY_30_MINUTES' };
  }

  @Get('near-overdue')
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
  async remindNearOverdue(
    @CurrentUser() user: JwtUser,
    @Param('approvalId') approvalId: string,
  ) {
    return this.deadlineService.remindNearOverdue(Number(approvalId), user);
  }
}
