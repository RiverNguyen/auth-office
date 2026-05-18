import { Module } from '@nestjs/common';
import { MisaEsignController } from './misa-esign.controller';
import { MisaEsignService } from './misa-esign.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [PrismaModule, UsersModule],
  controllers: [MisaEsignController],
  providers: [MisaEsignService],
  exports: [MisaEsignService],
})
export class MisaEsignModule {}
