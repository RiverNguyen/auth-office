import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ApprovalsService } from './approvals.service';
import { ApproveDocumentDto } from './dto/approve-document.dto';
import { DelegateDocumentDto } from './dto/delegate-document.dto';
import { RejectDocumentDto } from './dto/reject-document.dto';
import { SendBackDocumentDto } from './dto/send-back-document.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';
import { MobilePush } from '../notifications/mobile-push.interceptor';

@ApiTags('Phê duyệt')
@ApiBearerAuth()
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly service: ApprovalsService) {}

  @Get('pending')
  @RequirePermissions('DOC_APPROVE')
  @ApiOperation({ summary: 'Danh sách văn bản chờ user hiện tại duyệt' })
  findPending(@CurrentUser() user: JwtUser) {
    return this.service.findPending(user.sub);
  }

  @Post(':documentId/approve')
  @MobilePush()
  @ApiOperation({ summary: 'Phê duyệt văn bản' })
  approve(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: ApproveDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.approve(documentId, user.sub, dto);
  }

  @Post(':documentId/reject')
  @MobilePush()
  @ApiOperation({ summary: 'Từ chối văn bản' })
  reject(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: RejectDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.reject(documentId, user.sub, dto);
  }

  @Post(':documentId/send-back')
  @MobilePush()
  @ApiOperation({
    summary: 'Gửi lại văn bản về bước trước (theo cấu hình sendBackToStep)',
  })
  sendBack(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: SendBackDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.sendBack(documentId, user.sub, dto);
  }

  @Post(':documentId/delegate')
  @MobilePush()
  @ApiOperation({ summary: 'Chuyển ký hộ cho GĐ/TP khác' })
  delegate(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: DelegateDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.delegate(documentId, user.sub, dto);
  }

  @Post(':documentId/ensure-publish-pending')
  @ApiOperation({
    summary: 'Tạo lại docApproval waiting cho bước publish (nếu bị thiếu)',
  })
  ensurePublishPending(
    @Param('documentId', ParseIntPipe) documentId: number,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.ensurePublishPending(documentId, user.sub);
  }
}
