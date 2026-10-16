import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { DepartmentGroupsService } from './department-groups.service';
import { UpsertDepartmentGroupDto } from './dto/upsert-department-group.dto';

@ApiTags('DepartmentGroups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('department-groups')
export class DepartmentGroupsController {
  constructor(private service: DepartmentGroupsService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách nhóm theo chi nhánh (có thể lọc theo phòng ban)',
  })
  @ApiQuery({ name: 'departmentId', required: false, type: Number })
  findAll(
    @CurrentUser() user: JwtUser,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.service.findAll(
      user,
      departmentId ? Number(departmentId) : undefined,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết nhóm kèm danh sách nhân viên' })
  findOne(@CurrentUser() user: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(user, id);
  }

  @Post()
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Tạo nhóm mới (chọn nhiều nhân viên)' })
  create(@CurrentUser() user: JwtUser, @Body() dto: UpsertDepartmentGroupDto) {
    return this.service.create(user, dto);
  }

  @Put(':id')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Cập nhật nhóm (chọn nhiều nhân viên)' })
  update(
    @CurrentUser() user: JwtUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertDepartmentGroupDto,
  ) {
    return this.service.update(user, id, dto);
  }

  @Delete(':id')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Xóa nhóm (soft delete)' })
  remove(@CurrentUser() user: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.service.remove(user, id);
  }
}
