import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { MobileNotificationsController } from './mobile-notifications.controller';
import { MobileNotificationsService } from './mobile-notifications.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { MailerModule } from '../mailer/mailer.module';
import { SyncModule } from '../sync/sync.module';

@Module({
  imports: [PrismaModule, MailerModule, SyncModule],
  controllers: [NotificationsController, MobileNotificationsController],
  providers: [NotificationsService, MobileNotificationsService],
  exports: [NotificationsService, MobileNotificationsService],
})
export class NotificationsModule {}
