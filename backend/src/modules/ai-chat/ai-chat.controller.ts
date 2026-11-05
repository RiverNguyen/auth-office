import {
  Controller,
  Post,
  Body,
  Param,
  ParseIntPipe,
  Get,
  Put,
  Delete,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { AiChatService } from './ai-chat.service';
import { ChatMessageDto } from './dto/chat-message.dto';
import { SaveHistoryDto } from './dto/save-history.dto';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@ApiTags('Chat AI')
@ApiBearerAuth()
@Controller('ai')
export class AiChatController {
  constructor(private readonly service: AiChatService) {}

  @Post('chat')
  @ApiOperation({ summary: 'Chatbot hỏi đáp thông tin văn bản (OpenRouter)' })
  chat(@Body() dto: ChatMessageDto, @CurrentUser() user: JwtUser) {
    return this.service.chat(dto, user?.sub, user?.roleCode, user?.branchId);
  }

  @Post('summarize/:id')
  @ApiOperation({ summary: 'Tóm tắt nội dung văn bản bằng AI' })
  @ApiQuery({ name: 'attachmentId', required: false, type: Number })
  summarize(
    @Param('id', ParseIntPipe) id: number,
    @Query('attachmentId') attachmentId?: string,
  ) {
    const parsedAttachmentId = Number(attachmentId);
    return this.service.summarizeDocument(
      id,
      Number.isFinite(parsedAttachmentId) && parsedAttachmentId > 0
        ? parsedAttachmentId
        : undefined,
    );
  }

  @Get('history')
  @ApiOperation({ summary: 'Lấy lịch sử chat AI của người dùng hiện tại' })
  getHistory(@CurrentUser() user: JwtUser) {
    return this.service.getChatHistory(user?.sub);
  }

  @Put('history')
  @ApiOperation({ summary: 'Lưu lịch sử chat AI của người dùng hiện tại' })
  saveHistory(@Body() dto: SaveHistoryDto, @CurrentUser() user: JwtUser) {
    return this.service.saveChatHistory(
      user?.sub,
      user?.branchId,
      Array.isArray(dto?.sessions) ? dto.sessions : [],
    );
  }

  @Delete('history')
  @ApiOperation({ summary: 'Xóa toàn bộ lịch sử chat AI của người dùng hiện tại' })
  clearHistory(@CurrentUser() user: JwtUser) {
    return this.service.clearChatHistory(user?.sub, user?.branchId);
  }
}
