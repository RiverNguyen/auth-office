import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { AssignPermissionsDto } from './dto/assign-permissions.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';

@ApiTags('Permissions - RBAC')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('permissions')
export class PermissionsController {
  constructor(private permissionsService: PermissionsService) {}

  @Get()
  @RequirePermissions('PERM_MANAGE')
  @ApiOperation({ summary: 'Danh sách tất cả quyền hạn trong hệ thống' })
  getAll() {
    return this.permissionsService.getAll();
  }

  @Get('matrix')
  @RequirePermissions('PERM_MANAGE')
  @ApiOperation({ summary: 'Ma trận phân quyền — Role × Permission' })
  getMatrix(@CurrentUser() user: JwtUser) {
    return this.permissionsService.getMatrix(user);
  }

  @Post('assign')
  @RequirePermissions('PERM_MANAGE')
  @Roles('ROLE_ADMIN')
  @ApiOperation({
    summary: 'Gán / cập nhật quyền cho một vai trò (Bulk update)',
  })
  assign(@Body() dto: AssignPermissionsDto) {
    return this.permissionsService.assign(dto);
  }
}
