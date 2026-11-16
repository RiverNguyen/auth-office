import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';

// ── DEV-A: Foundation & Admin Modules ─────────────────────────────────────────
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { DepartmentGroupsModule } from './modules/department-groups/department-groups.module';
import { RolesModule } from './modules/roles/roles.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { PositionsModule } from './modules/positions/positions.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { SettingsModule } from './modules/settings/settings.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DigitalSignatureAppsModule } from './modules/digital-signature-apps/digital-signature-apps.module';

// ── DEV-B: Core Business Modules ──────────────────────────────────────────────
import { DocumentTypesModule } from './modules/document-types/document-types.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { SignaturesModule } from './modules/signatures/signatures.module';
import { PublishingModule } from './modules/publishing/publishing.module';
import { ArchiveModule } from './modules/archive/archive.module';
import { AiChatModule } from './modules/ai-chat/ai-chat.module';
import { UserDashboardModule } from './modules/user-dashboard/user-dashboard.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RepositoryFilesModule } from './modules/repository-files/repository-files.module';
import { FsModule } from './modules/fs/fs.module';
import { HrFilesModule } from './modules/hr-files/hr-files.module';
import { TiptapConvertModule } from './modules/tiptap-convert/tiptap-convert.module';

// ── Shared Modules ─────────────────────────────────────────────────────────────
import { SystemLogModule } from './modules/system-log/system-log.module';
import { DeadlineModule } from './modules/deadline/deadline.module';
import { MisaEsignModule } from './modules/misa-esign/misa-esign.module';

// ── Global Guards ──────────────────────────────────────────────────────────────
import { JwtAuthGuard } from './core/guards/jwt-auth.guard';
import { RolesGuard } from './core/guards/roles.guard';
import { PermissionsGuard } from './core/guards/permissions.guard';
import { DomainsModule } from './modules/domains/domains.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath:
        process.env.NODE_ENV === 'production'
          ? '.env.production'
          : '.env.local',
    }),
    ScheduleModule.forRoot(),
    PrismaModule,

    // DEV-A
    AuthModule,
    UsersModule,
    DepartmentsModule,
    DepartmentGroupsModule,
    RolesModule,
    PermissionsModule,
    PositionsModule,
    WorkflowsModule,
    AdminDashboardModule,
    SettingsModule,
    CustomersModule,
    DigitalSignatureAppsModule,

    // DEV-B
    DocumentTypesModule,
    DocumentsModule,
    ApprovalsModule,
    SignaturesModule,
    PublishingModule,
    ArchiveModule,
    AiChatModule,
    UserDashboardModule,
    NotificationsModule,
    RepositoryFilesModule,
    FsModule,
    HrFilesModule,
    TiptapConvertModule,

    // Shared
    SystemLogModule,
    DeadlineModule,
    DomainsModule,
    MisaEsignModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global JWT guard — all routes require authentication by default.
    // Use @Public() decorator to mark public endpoints.
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Global Roles guard — use @Roles('ADMIN') to restrict access.
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}
