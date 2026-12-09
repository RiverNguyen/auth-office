import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { UploadController } from './upload.controller';
import { SettingsService } from './settings.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MailerModule } from '../mailer/mailer.module';
import { FsModule } from '../fs/fs.module';

@Module({
  imports: [PrismaModule, AuthModule, MailerModule, FsModule],
  controllers: [SettingsController, UploadController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
