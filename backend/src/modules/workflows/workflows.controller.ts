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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { Roles } from '../../core/decorators/roles.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Workflows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private workflowsService: WorkflowsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách luồng trình ký' })
  findAll(
    @CurrentUser() user: JwtUser,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('documentTypeId') documentTypeId?: string,
    @Query('domain') domain?: string,
  ) {
    return this.workflowsService.findAll(user, {
      page,
      limit,
      search,
      status,
      documentTypeId,
      domain,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết luồng trình ký kèm các bước' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.workflowsService.findOne(id);
  }

  @Post()
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Tạo luồng trình ký mới' })
  create(@Body() dto: CreateWorkflowDto, @CurrentUser() user: JwtUser) {
    return this.workflowsService.create(dto, user);
  }

  @Put(':id')
  @Roles('ROLE_ADMIN', 'ROLE_MANAGER')
  @ApiOperation({ summary: 'Cập nhật luồng trình ký (tăng version)' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateWorkflowDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.workflowsService.update(id, dto, user);
  }

  @Delete(':id')
  @Roles('ROLE_ADMIN')
  @ApiOperation({
    summary: 'Xóa luồng trình ký (chỉ khi chưa có văn bản nào dùng)',
  })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.workflowsService.remove(id);
  }
}
