import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { MobileNotificationsService } from './mobile-notifications.service';
import { UnreadCountsDto } from './dto/unread-counts.dto';

/**
 * Thông báo cho app mobile theo Push Notification BE Guide v5 (A7, A8).
 * App gọi /api/mobile/v1/notifications...; mobile-access rewrite sang /api/v1/mobile/notifications...
 */
@ApiTags('Thông báo (mobile)')
@ApiBearerAuth()
@Controller('mobile/notifications')
export class MobileNotificationsController {
  constructor(
    private readonly service: MobileNotificationsService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách thông báo theo format chuẩn A7 (cursor)',
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: '1–50, mặc định 20',
  })
  list(
    @CurrentUser() user: JwtUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const limitNum = Math.min(50, Math.max(1, Number(limit) || 20));
    return this.service.list(user.sub, limitNum, cursor || undefined);
  }

  @Post('unread-counts')
  @HttpCode(200)
  @ApiOperation({ summary: 'Số chưa đọc cho nhiều user_id (A8)' })
  unreadCounts(@CurrentUser() user: JwtUser, @Body() body: UnreadCountsDto) {
    return this.service.unreadCounts(user.sub, body.user_ids);
  }

  @Put('mark-all-read')
  @ApiOperation({ summary: 'Đánh dấu tất cả đã đọc' })
  async markAllRead(@CurrentUser() user: JwtUser) {
    await this.notifications.markAllRead(user.sub);
    return { read: true };
  }

  @Put(':id/read')
  @ApiOperation({
    summary: 'Đánh dấu một thông báo đã đọc (idempotent, 404 nếu không có)',
  })
  async markRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    await this.notifications.markAsRead(id, user.sub);
    return { id: String(id), read: true };
  }
}
