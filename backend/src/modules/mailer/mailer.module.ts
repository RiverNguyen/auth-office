import { Module } from '@nestjs/common';
import { MailerService } from './mailer.service';
import { SmsService } from './sms.service';
import { WorkflowStepMailService } from './workflow-step-mail.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { SyncModule } from '../sync/sync.module';

@Module({
  imports: [PrismaModule, SyncModule],
  providers: [MailerService, SmsService, WorkflowStepMailService],
  exports: [MailerService, SmsService, WorkflowStepMailService],
})
export class MailerModule {}
