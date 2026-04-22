import { Module } from '@nestjs/common';
import { ArchiveController } from './archive.controller';
import { ArchiveService } from './archive.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { DepartmentsModule } from '../departments/departments.module';

@Module({
  imports: [PrismaModule, DepartmentsModule],
  controllers: [ArchiveController],
  providers: [ArchiveService],
  exports: [ArchiveService],
})
export class ArchiveModule {}
