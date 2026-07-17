import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { RepositoryFilesController } from './repository-files.controller';
import { RepositoryFilesService } from './repository-files.service';

@Module({
  imports: [PrismaModule],
  controllers: [RepositoryFilesController],
  providers: [RepositoryFilesService],
})
export class RepositoryFilesModule {}
