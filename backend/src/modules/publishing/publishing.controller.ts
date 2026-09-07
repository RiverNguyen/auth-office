import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PublishingService } from './publishing.service';
import { PublishDocumentDto } from './dto/publish-document.dto';
import { UpdatePublishInfoDto } from './dto/update-publish-info.dto';
import { AddPublishRecipientsDto } from './dto/add-publish-recipients.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { RequirePermissions } from '../../core/decorators/permissions.decorator';

@ApiTags('Publishing')
@ApiBearerAuth()
@Controller('publishing')
export class PublishingController {
  constructor(private readonly service: PublishingService) {}

  @Get('pending')
  @RequirePermissions('DOC_PUBLISH')
  @ApiOperation({ summary: 'Danh sách văn bản chờ ban hành' })
  findPending(@CurrentUser() user: JwtUser) {
    return this.service.findPending(user.sub, user.branchId ?? 0);
  }

  @Post(':documentId/publish')
  @RequirePermissions('DOC_PUBLISH')
  @ApiOperation({ summary: 'Ban hành văn bản (Cấp số, đóng mộc)' })
  publish(
    @Param('documentId', ParseIntPipe) documentId: number,
    @Body() dto: PublishDocumentDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.publish(documentId, user.sub, user.branchId ?? 0, dto);
  }

  @Patch(':id/info')
  @RequirePermissions('DOC_PUBLISH')
  @ApiOperation({ summary: 'Cập nhật thông tin ban hành của văn bản' })
  updateInfo(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
    @Body() dto: UpdatePublishInfoDto,
  ) {
    return this.service.updatePublishInfo(id, user.sub, dto);
  }

  @Patch(':id/recipients')
  @RequirePermissions('DOC_PUBLISH')
  @ApiOperation({ summary: 'Thêm người nhận vào văn bản đã ban hành' })
  addRecipients(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtUser,
    @Body() dto: AddPublishRecipientsDto,
  ) {
    return this.service.addPublishRecipients(id, user.sub, dto.usernames);
  }
}
