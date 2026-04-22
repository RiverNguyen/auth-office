import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DepartmentsService } from './departments.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';

@ApiTags('Departments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('departments')
export class DepartmentsController {
  constructor(private departmentsService: DepartmentsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách phòng ban (cây tổ chức)' })
  findAll(@CurrentUser() user: JwtUser) {
    return this.departmentsService.findAll(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết phòng ban kèm danh sách nhân viên' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.departmentsService.findOne(id);
  }

  @Post()
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Tạo phòng ban mới' })
  create(@Body() dto: CreateDepartmentDto, @CurrentUser() user: JwtUser) {
    return this.departmentsService.create(dto, user);
  }

  @Put(':id')
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Cập nhật thông tin phòng ban' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.departmentsService.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Xóa phòng ban (soft delete)' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.departmentsService.remove(id);
  }
}
