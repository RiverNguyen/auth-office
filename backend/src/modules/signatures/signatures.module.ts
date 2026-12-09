import { Module } from '@nestjs/common';
import { SignaturesController } from './signatures.controller';
import { SignaturesService } from './signatures.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { SystemLogModule } from '../system-log/system-log.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { MailerModule } from '../mailer/mailer.module';
import { MisaEsignModule } from '../misa-esign/misa-esign.module';
import { FsModule } from '../fs/fs.module';

@Module({
  imports: [
    PrismaModule,
    SystemLogModule,
    ApprovalsModule,
    MailerModule,
    MisaEsignModule,
    FsModule,
  ],
  controllers: [SignaturesController],
  providers: [SignaturesService],
  exports: [SignaturesService],
})
export class SignaturesModule {}
