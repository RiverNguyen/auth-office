import { Module } from '@nestjs/common';
import { AiChatController } from './ai-chat.controller';
import { AiChatService } from './ai-chat.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { DocumentsModule } from '../documents/documents.module';
import { DepartmentsModule } from '../departments/departments.module';

@Module({
  imports: [PrismaModule, DocumentsModule, DepartmentsModule],
  controllers: [AiChatController],
  providers: [AiChatService],
})
export class AiChatModule {}
