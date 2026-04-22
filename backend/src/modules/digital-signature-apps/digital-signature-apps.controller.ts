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
import { DigitalSignatureAppsService } from './digital-signature-apps.service';
import { CreateDigitalSignatureAppDto } from './dto/create-ca-app.dto';
import { UpdateDigitalSignatureAppDto } from './dto/update-ca-app.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { Roles } from '../../core/decorators/roles.decorator';

@Controller('digital-signature-apps')
@Roles('ROLE_ADMIN')
export class DigitalSignatureAppsController {
  constructor(private readonly service: DigitalSignatureAppsService) {}

  @Get()
  @RequirePermissions('settings:view', 'PERM_MANAGE')
  findAll(@CurrentUser() user: JwtUser, @Query('branchId') branchId?: string) {
    const targetBranchId = branchId ? parseInt(branchId) : user.branchId;
    return this.service.findAll(targetBranchId);
  }

  @Get(':id')
  @RequirePermissions('settings:view', 'PERM_MANAGE')
  findOne(@Param('id') id: string) {
    return this.service.findOne(+id);
  }

  @Post()
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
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
  update(@Param('id') id: string, @Body() dto: UpdateDigitalSignatureAppDto) {
    return this.service.update(+id, dto);
  }

  @Delete(':id')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  remove(@Param('id') id: string) {
    return this.service.remove(+id);
  }

  @Post(':id/set-default')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  setDefault(@Param('id') id: string) {
    return this.service.setDefault(+id);
  }

  @Post(':id/test-connection')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  testConnection(@Param('id') id: string) {
    return this.service.testConnection(+id);
  }

  @Post('migrate')
  @RequirePermissions('settings:edit', 'PERM_MANAGE')
  migrate(@CurrentUser() user: JwtUser, @Query('branchId') branchId?: string) {
    const targetBranchId = branchId ? parseInt(branchId) : user.branchId;
    return this.service.migrateFromSettings(targetBranchId);
  }
}
