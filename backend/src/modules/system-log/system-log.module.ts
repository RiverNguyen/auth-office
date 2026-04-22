import { Module } from '@nestjs/common';
import { SystemLogService } from './system-log.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [SystemLogService],
  exports: [SystemLogService],
})
export class SystemLogModule {}
