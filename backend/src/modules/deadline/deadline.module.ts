import { Module } from '@nestjs/common';
import { DeadlineService } from './deadline.service';
import { DeadlineController } from './deadline.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { MailerModule } from '../mailer/mailer.module';
import { SyncModule } from '../sync/sync.module';

@Module({
  imports: [PrismaModule, MailerModule, SyncModule],
  controllers: [DeadlineController],
  providers: [DeadlineService],
})
export class DeadlineModule {}
