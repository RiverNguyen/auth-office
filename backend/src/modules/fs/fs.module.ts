import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FsController } from './fs.controller';
import { FsService } from './fs.service';
import { FsStorageService } from './fs-storage.service';
import { VirusScanService } from './virus-scan.service';

@Module({
  imports: [PrismaModule],
  controllers: [FsController],
  providers: [FsService, FsStorageService, VirusScanService],
  exports: [FsStorageService, VirusScanService],
})
export class FsModule {}