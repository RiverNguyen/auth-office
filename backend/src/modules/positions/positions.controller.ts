import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PositionsService } from './positions.service';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { CreatePositionDto } from './dto/create-position.dto';

@ApiTags('Positions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('positions')
export class PositionsController {
  constructor(private positionsService: PositionsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách chức danh' })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean, description: 'true để gồm chức danh ngừng dùng' })
  findAll(
    @CurrentUser() user: JwtUser,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.positionsService.findAll(user, includeInactive === 'true');
  }

  @Post('sync-bravo')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Đồng bộ chức danh từ Bravo' })
  syncFromBravo(@CurrentUser() user: JwtUser) {
    return this.positionsService.syncFromBravo(user);
  }

  @Post()
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Tạo chức danh mới' })
  create(@Body() dto: CreatePositionDto, @CurrentUser() user: JwtUser) {
    return this.positionsService.create(dto, user);
  }

  @Put(':id')
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Cập nhật chức danh' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreatePositionDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.positionsService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermissions('DEPT_MANAGE')
  @Roles('ROLE_ADMIN')
  @ApiOperation({ summary: 'Xóa chức danh' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.positionsService.remove(id);
  }

  @Get(':id/users')
  @ApiOperation({ summary: 'Danh sách nhân viên theo chức danh' })
  @ApiQuery({ name: 'rowId', required: false, type: String })
  findUsers(
    @Param('id', ParseIntPipe) id: number,
    @Query('rowId') rowId?: string,
  ) {
    return this.positionsService.findUsers(id, rowId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết chức danh' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.positionsService.findOne(id);
  }
}
