import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FsModule } from '../fs/fs.module';
import { SyncModule } from '../sync/sync.module';
import { HrFilesController } from './hr-files.controller';
import { HrFilesInternalController } from './hr-files-internal.controller';
import { HrFilesService } from './hr-files.service';

@Module({
  imports: [PrismaModule, FsModule, SyncModule],
  controllers: [HrFilesInternalController, HrFilesController],
  providers: [HrFilesService],
})
export class HrFilesModule {}
