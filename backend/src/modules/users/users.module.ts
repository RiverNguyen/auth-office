import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SystemLogModule } from '../system-log/system-log.module';
import { SyncModule } from '../sync/sync.module';
import { FsModule } from '../fs/fs.module';

@Module({
  imports: [PrismaModule, AuthModule, SystemLogModule, SyncModule, FsModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
