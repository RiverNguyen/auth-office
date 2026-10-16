import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  Param,
  UseGuards,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('settings')
export class SettingsController {
  constructor(private settingsService: SettingsService) {}

  @Get('branches')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Danh sách chi nhánh (cho màn Cài đặt)' })
  getBranches(@CurrentUser() user: JwtUser) {
    return this.settingsService.getBranches(user);
  }

  @Get()
  @ApiOperation({ summary: 'Lấy toàn bộ cài đặt hệ thống' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  getAll(
    @CurrentUser() user: JwtUser,
    @Query('branchId') branchId?: number | string,
  ) {
    return this.settingsService.getAll(user, branchId);
  }

  @Get(':group')
  @ApiOperation({
    summary: 'Lấy cài đặt theo nhóm (company, smtp, sms, ca, general)',
  })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  getByGroup(
    @Param('group') group: string,
    @CurrentUser() user: JwtUser,
    @Query('branchId') branchId?: number | string,
  ) {
    return this.settingsService.getByGroup(group, user, branchId);
  }

  @Post('smtp/test')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Gửi email test bằng cấu hình SMTP hiện tại' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  testSmtp(
    @Body() body: { to?: string },
    @CurrentUser() user: JwtUser,
    @Query('branchId') branchId?: number | string,
  ) {
    return this.settingsService.testSmtp(body?.to, user, branchId);
  }

  @Put(':group')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Cập nhật cài đặt theo nhóm' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  updateGroup(
    @Param('group') group: string,
    @Body() body: Record<string, string>,
    @CurrentUser() user: JwtUser,
    @Query('branchId') branchId?: number | string,
  ) {
    return this.settingsService.upsertGroup(group, body, user, branchId);
  }
}
