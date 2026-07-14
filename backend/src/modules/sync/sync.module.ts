import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { SqlServerService } from './sqlserver.service';
import { BravoEmployeeService } from './bravo-employee.service';
import { BravoAccountSyncService } from './bravo-account-sync.service';
import { BravoPositionSyncService } from './bravo-position-sync.service';
import { BravoDepartmentService } from './bravo-department.service';
import { BravoHrmOtherService } from './bravo-hrm-other.service';

@Module({
  imports: [PrismaModule],
  providers: [
    SqlServerService,
    BravoEmployeeService,
    BravoAccountSyncService,
    BravoPositionSyncService,
    BravoDepartmentService,
    BravoHrmOtherService,
  ],
  exports: [
    SqlServerService,
    BravoEmployeeService,
    BravoAccountSyncService,
    BravoPositionSyncService,
    BravoDepartmentService,
    BravoHrmOtherService,
  ],
})
export class SyncModule {}
