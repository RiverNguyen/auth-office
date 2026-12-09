import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { SystemLogModule } from '../system-log/system-log.module';
import { DepartmentsModule } from '../departments/departments.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { PublishingModule } from '../publishing/publishing.module';
import { MailerModule } from '../mailer/mailer.module';
import { SyncModule } from '../sync/sync.module';
import { FsModule } from '../fs/fs.module';

@Module({
  imports: [
    PrismaModule,
    SystemLogModule,
    DepartmentsModule,
    ApprovalsModule,
    PublishingModule,
    MailerModule,
    SyncModule,
    FsModule,
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
