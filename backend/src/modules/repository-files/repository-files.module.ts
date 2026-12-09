import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { FsModule } from '../fs/fs.module';
import { RepositoryFilesController } from './repository-files.controller';
import { RepositoryFilesService } from './repository-files.service';

@Module({
  imports: [PrismaModule, FsModule],
  controllers: [RepositoryFilesController],
  providers: [RepositoryFilesService],
})
export class RepositoryFilesModule {}
