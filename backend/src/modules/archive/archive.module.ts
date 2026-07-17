import { Module } from '@nestjs/common';
import { ArchiveController } from './archive.controller';
import { ArchiveService } from './archive.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { DepartmentsModule } from '../departments/departments.module';
import { MailerModule } from '../mailer/mailer.module';
import { SyncModule } from '../sync/sync.module';

@Module({
  imports: [PrismaModule, DepartmentsModule, MailerModule, SyncModule],
  controllers: [ArchiveController],
  providers: [ArchiveService],
  exports: [ArchiveService],
})
export class ArchiveModule {}
