import {
  Controller,
  Body,
  Get,
  Put,
  Delete,
  Post,
  Param,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Thông báo')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách thông báo của User (Pagination)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @CurrentUser() user?: JwtUser,
  ) {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 10));
    return this.service.findAll(user!.sub, pageNum, limitNum);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Lấy cài đặt thông báo cá nhân của user hiện tại' })
  getPreferences(@CurrentUser() user: JwtUser) {
    return this.service.getUserNotificationPreferences(
      user.sub,
      Number((user as any)?.branchId ?? 0),
    );
  }

  @Put('preferences')
  @ApiOperation({
    summary: 'Cập nhật cài đặt thông báo cá nhân của user hiện tại',
  })
  updatePreferences(
    @CurrentUser() user: JwtUser,
    @Body()
    body: {
      emailEnabled?: boolean;
      smsEnabled?: boolean;
      inAppEnabled?: boolean;
      systemNotificationsEnabled?: boolean;
      documentStatusNotificationsEnabled?: boolean;
      signingApprovalNotificationsEnabled?: boolean;
    },
  ) {
    return this.service.updateUserNotificationPreferences(
      user.sub,
      Number((user as any)?.branchId ?? 0),
      body,
    );
  }

  @Put(':id/read')
  @ApiOperation({ summary: 'Đánh dấu thông báo đã đọc' })
  markAsRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.markAsRead(id, user.sub);
  }

  @Put('mark-all-read')
  @ApiOperation({ summary: 'Đánh dấu tất cả thông báo đã đọc' })
  markAllRead(@CurrentUser() user: JwtUser) {
    return this.service.markAllRead(user.sub);
  }

  @Delete('read')
  @ApiOperation({ summary: 'Xóa tất cả thông báo đã đọc' })
  deleteAllRead(@CurrentUser() user: JwtUser) {
    return this.service.deleteAllRead(user.sub);
  }

  @Post('device-token')
  @ApiOperation({ summary: 'Đăng ký token push cho thiết bị mobile' })
  registerDeviceToken(
    @CurrentUser() user: JwtUser,
    @Body()
    body: {
      token: string;
      platform?: string;
      appVersion?: string;
      deviceName?: string;
    },
  ) {
    return this.service.registerDeviceToken(
      user.sub,
      Number((user as any)?.branchId ?? 0),
      body,
    );
  }

  @Delete('device-token')
  @ApiOperation({ summary: 'Hủy đăng ký token push của thiết bị' })
  unregisterDeviceToken(
    @CurrentUser() user: JwtUser,
    @Body() body: { token: string },
  ) {
    return this.service.unregisterDeviceToken(user.sub, body.token);
  }
}
