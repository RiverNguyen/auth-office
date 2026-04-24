import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { SystemLogModule } from '../system-log/system-log.module';
import { DepartmentsModule } from '../departments/departments.module';

@Module({
  imports: [PrismaModule, SystemLogModule, DepartmentsModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
