import { Module } from '@nestjs/common';
import { MailerService } from './mailer.service';
import { SmsService } from './sms.service';
import { WorkflowStepMailService } from './workflow-step-mail.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [MailerService, SmsService, WorkflowStepMailService],
  exports: [MailerService, SmsService, WorkflowStepMailService],
})
export class MailerModule {}
