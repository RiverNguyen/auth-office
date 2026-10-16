import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DigitalSignatureAppsService } from './digital-signature-apps.service';
import { CreateDigitalSignatureAppDto } from './dto/create-ca-app.dto';
import { UpdateDigitalSignatureAppDto } from './dto/update-ca-app.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { Roles } from '../../core/decorators/roles.decorator';

@ApiTags('Digital Signature Apps')
@ApiBearerAuth()
@Controller('digital-signature-apps')
@Roles('ROLE_ADMIN')
export class DigitalSignatureAppsController {
  constructor(private readonly service: DigitalSignatureAppsService) {}

  @Get()
  @RequirePermissions('settings:view', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Danh sách ứng dụng ký số' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  findAll(@CurrentUser() user: JwtUser, @Query('branchId') branchId?: string) {
    const targetBranchId = branchId ? parseInt(branchId) : user.branchId;
    return this.service.findAll(targetBranchId);
  }

  @Get(':id')
  @RequirePermissions('settings:view', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Chi tiết ứng dụng ký số' })
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Tạo ứng dụng ký số' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  create(
    @Body() dto: CreateDigitalSignatureAppDto,
    @CurrentUser() user: JwtUser,
    @Query('branchId') branchId?: string,
  ) {
    const targetBranchId = branchId ? parseInt(branchId) : user.branchId;
    return this.service.create(dto, targetBranchId);
  }

  @Patch(':id')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Cập nhật ứng dụng ký số' })
  update(@Param('id') id: string, @Body() dto: UpdateDigitalSignatureAppDto) {
    return this.service.update(+id, dto);
  }

  @Delete(':id')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Xóa ứng dụng ký số' })
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }

  @Post(':id/set-default')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Đặt ứng dụng ký số mặc định' })
  setDefault(@Param('id') id: string) {
    return this.service.setDefault(+id);
  }

  @Post(':id/test-connection')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Kiểm tra kết nối ứng dụng ký số' })
  testConnection(@Param('id') id: string) {
    return this.service.testConnection(+id);
  }

  @Post('migrate')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  @ApiOperation({ summary: 'Migrate cấu hình ký số từ settings cũ' })
  @ApiQuery({ name: 'branchId', required: false, type: Number })
  migrate(@CurrentUser() user: JwtUser, @Query('branchId') branchId?: string) {
    const targetBranchId = branchId ? parseInt(branchId) : user.branchId;
    return this.service.migrateFromSettings(targetBranchId);
  }
}
