import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FsController } from './fs.controller';
import { FsService } from './fs.service';
import { FsStorageService } from './fs-storage.service';

@Module({
  imports: [PrismaModule],
  controllers: [FsController],
  providers: [FsService, FsStorageService],
  exports: [FsStorageService],
})
export class FsModule {}
