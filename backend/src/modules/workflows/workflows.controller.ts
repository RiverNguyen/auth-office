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
import { WorkflowsService } from './workflows.service';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { CloneWorkflowForDocumentDto } from './dto/clone-workflow-for-document.dto';
import { JwtAuthGuard } from '../../core/guards/jwt-auth.guard';
import { RolesGuard } from '../../core/guards/roles.guard';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Quy trình')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private workflowsService: WorkflowsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách luồng trình ký' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'documentTypeId', required: false, type: String })
  @ApiQuery({ name: 'scoped', required: false, type: String, description: 'false để bỏ lọc theo phạm vi' })
  findAll(
    @CurrentUser() user: JwtUser,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('documentTypeId') documentTypeId?: string,
    @Query('scoped') scoped?: string,
  ) {
    return this.workflowsService.findAll(user, {
      page,
      limit,
      search,
      status,
      documentTypeId,
      scoped: scoped !== 'false',
    });
  }

  @Post('clone-for-document')
  @RequirePermissions('DOC_CREATE')
  @ApiOperation({
    summary:
      'Nhân bản luồng riêng cho văn bản (không sửa mẫu gốc, dùng khi trình ký)',
  })
  cloneForDocument(
    @Body() dto: CloneWorkflowForDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.workflowsService.cloneForDocument(
      dto.sourceWorkflowId,
      dto.steps,
      user,
      dto.label,
    );
  }

  @Post(':id/clone')
  @RequirePermissions('WORKFLOW_MANAGE')
  @ApiOperation({ summary: 'Sao chép luồng trình ký thành bản nháp' })
  clone(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtUser) {
    return this.workflowsService.clone(id, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết luồng trình ký kèm các bước' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.workflowsService.findOne(id);
  }

  @Post()
  @RequirePermissions('WORKFLOW_MANAGE')
  @ApiOperation({ summary: 'Tạo luồng trình ký mới' })
  create(@Body() dto: CreateWorkflowDto, @CurrentUser() user: JwtUser) {
    return this.workflowsService.create(dto, user);
  }

  @Put(':id')
  @RequirePermissions('WORKFLOW_MANAGE')
  @ApiOperation({ summary: 'Cập nhật luồng trình ký (tăng version)' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateWorkflowDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.workflowsService.update(id, dto, user);
  }

  @Delete(':id')
  @RequirePermissions('WORKFLOW_MANAGE')
  @ApiOperation({
    summary: 'Xóa luồng trình ký (chỉ người tạo, khi chưa có văn bản nào dùng)',
  })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.workflowsService.remove(id, user);
  }
}
