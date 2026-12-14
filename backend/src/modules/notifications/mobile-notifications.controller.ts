import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { MobileNotificationsService } from './mobile-notifications.service';
import { MobileNotificationsExceptionFilter } from './mobile-notifications.filter';
import {
  MarkAllReadResultDto,
  MarkReadResultDto,
  MobileNotificationErrorDto,
  MobileNotificationListDto,
  UnreadCountsDto,
  UnreadCountsResultDto,
} from './dto/unread-counts.dto';

const NO_ENVELOPE =
  'Body thành công là object gốc, KHÔNG bọc ApiEnvelope. Lỗi giữ envelope và có `code`.';

/**
 * Thông báo mobile theo tài liệu "BATECO · Thông báo mobile · B-Office" (02/12/2026), mục 3.2–3.3, 3.6.
 * App gọi /api/mobile/v1/notifications...; mobile-access rewrite sang /api/v1/mobile/notifications...
 * Swagger đổi path về /api/mobile/v1/notifications (main.ts).
 */
@ApiTags('Thông báo (mobile)')
@ApiBearerAuth('MobileBearerAuth')
@UseFilters(MobileNotificationsExceptionFilter)
@Controller('mobile/notifications')
export class MobileNotificationsController {
  constructor(
    private readonly service: MobileNotificationsService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách thông báo (cursor), mới nhất trước',
    description: NO_ENVELOPE,
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Mặc định 20, tối đa 50. Thiếu/sai/<1 → 20; >50 → 50',
  })
  @ApiQuery({
    name: 'unread',
    required: false,
    type: Boolean,
    description: 'true: chỉ lấy chưa đọc',
  })
  @ApiOkResponse({ type: MobileNotificationListDto })
  list(
    @CurrentUser() user: JwtUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('unread') unread?: string,
  ) {
    const n = Math.floor(Number(limit));
    const limitNum = n >= 1 ? Math.min(50, n) : 20;
    return this.service.list(
      user.sub,
      limitNum,
      cursor || undefined,
      String(unread) === 'true',
    );
  }

  @Post('unread-counts')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Số chưa đọc cho nhiều user_id (60 request/phút mỗi người gọi)',
    description: NO_ENVELOPE,
  })
  @ApiOkResponse({ type: UnreadCountsResultDto })
  @ApiResponse({
    status: 400,
    type: MobileNotificationErrorDto,
    description: 'VALIDATION_ERROR',
  })
  @ApiResponse({
    status: 429,
    type: MobileNotificationErrorDto,
    description: 'RATE_LIMITED, kèm Retry-After',
  })
  @ApiResponse({
    status: 503,
    type: MobileNotificationErrorDto,
    description: 'UNREAD_COUNT_UNAVAILABLE',
  })
  unreadCounts(@CurrentUser() user: JwtUser, @Body() body: UnreadCountsDto) {
    return this.service.unreadCounts(user.sub, body.user_ids);
  }

  @Put('mark-all-read')
  @ApiOperation({ summary: 'Đánh dấu tất cả đã đọc', description: NO_ENVELOPE })
  @ApiOkResponse({ type: MarkAllReadResultDto })
  async markAllRead(@CurrentUser() user: JwtUser) {
    await this.notifications.markAllRead(user.sub);
    return { read: true };
  }

  @Put(':id/read')
  @ApiOperation({
    summary: 'Đánh dấu một thông báo đã đọc (gọi lại vẫn 200)',
    description: NO_ENVELOPE,
  })
  @ApiOkResponse({ type: MarkReadResultDto })
  @ApiResponse({
    status: 404,
    type: MobileNotificationErrorDto,
    description:
      'NOTIFICATION_NOT_FOUND: id không có, không thuộc người gọi hoặc sai định dạng',
  })
  async markRead(@Param('id') rawId: string, @CurrentUser() user: JwtUser) {
    const id = Number(rawId);
    if (!/^[1-9]\d{0,9}$/.test(rawId) || id > 2_147_483_647) {
      throw new NotFoundException(`Notification #${rawId} not found`);
    }
    await this.notifications.markAsRead(id, user.sub);
    return { id: rawId, read: true };
  }
}
