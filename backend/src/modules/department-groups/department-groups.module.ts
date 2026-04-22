import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { DepartmentGroupsController } from './department-groups.controller';
import { DepartmentGroupsService } from './department-groups.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [DepartmentGroupsController],
  providers: [DepartmentGroupsService],
})
export class DepartmentGroupsModule {}
