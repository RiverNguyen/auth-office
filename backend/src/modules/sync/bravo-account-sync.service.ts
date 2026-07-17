import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BravoEmployeeService } from './bravo-employee.service';

export interface BravoAccountSyncResult {
  created: number;
  skipped: number;
  errors: string[];
}

/**
 * Provisions role-only UserRole rows from Bravo accounts.
 * Identity (name, email, phone, dept, position, signatures) lives on Supplier — not written here.
 */
@Injectable()
export class BravoAccountSyncService {
  private readonly logger = new Logger(BravoAccountSyncService.name);
  private readonly ignoredUsernames = new Set([
    'administrators',
    'dev',
    'admin',
  ]);
  private running = false;

  constructor(
    private prisma: PrismaService,
    private bravoEmployees: BravoEmployeeService,
  ) {}

  async syncAccounts(branchId?: number): Promise<BravoAccountSyncResult> {
    if (!this.bravoEmployees.isConfigured()) {
      return {
        created: 0,
        skipped: 0,
        errors: ['Chưa cấu hình kết nối Bravo'],
      };
    }

    const targetBranch = await this.resolveBranch(branchId);
    if (!targetBranch) {
      return {
        created: 0,
        skipped: 0,
        errors: ['Không tìm thấy chi nhánh active'],
      };
    }

    const role = await this.prisma.role.findFirst({
      where: {
        branchId: targetBranch.id,
        code: 'ROLE_EMPLOYEE',
        status: 'active',
      },
      select: { id: true },
    });
    if (!role) {
      return {
        created: 0,
        skipped: 0,
        errors: ['Không tìm thấy vai trò ROLE_EMPLOYEE'],
      };
    }

    const bravoAccounts = (await this.bravoEmployees.getUserAccounts()).filter(
      (account) => {
        const username = account.UserName?.trim();
        return username && !this.ignoredUsernames.has(username.toLowerCase());
      },
    );
    const result: BravoAccountSyncResult = {
      created: 0,
      skipped: 0,
      errors: [],
    };
    if (bravoAccounts.length === 0) return result;

    const bravoUsernames = bravoAccounts
      .map((account) => account.UserName?.trim())
      .filter(Boolean) as string[];
    const existingUsers = await this.prisma.userRole.findMany({
      where: {
        deletedAt: null,
        username: { in: bravoUsernames },
      },
      select: { username: true },
    });
    const existingUsernames = new Set(
      existingUsers.map((user) => user.username.trim().toLowerCase()),
    );

    for (const account of bravoAccounts) {
      const username = account.UserName?.trim() ?? '';
      const usernameKey = username.toLowerCase();

      if (username.length > 50) {
        this.skip(result, `${username}: tên đăng nhập vượt quá 50 ký tự`);
        continue;
      }
      if (!username) {
        this.skip(result, `bỏ qua tài khoản Bravo thiếu UserName`);
        continue;
      }
      if (existingUsernames.has(usernameKey)) {
        this.skip(result, `${username}: tài khoản đã tồn tại`);
        continue;
      }

      await this.prisma.userRole.create({
        data: {
          username,
          roleId: role.id,
          status: 'active',
        },
      });

      existingUsernames.add(usernameKey);
      result.created++;
    }

    return result;
  }

  /** No-op: UserRole is role-only; org identity fields no longer exist. */
  async backfillExistingUserOrgFields(_branchId?: number) {
    this.logger.debug(
      'backfillExistingUserOrgFields skipped — UserRole has no org identity columns',
    );
    return { updated: 0, skipped: 0, errors: [] as string[] };
  }

  /** No-op: positionId / bravoJobTitleName removed from UserRole. */
  async backfillUserPositionsFromStoredFields(_branchId?: number) {
    this.logger.debug(
      'backfillUserPositionsFromStoredFields skipped — UserRole has no position columns',
    );
    return { updated: 0, skipped: 0, errors: [] as string[] };
  }

  private async resolveBranch(branchId?: number) {
    if (branchId) {
      return this.prisma.branch.findFirst({
        where: { id: branchId, status: 'active' },
        select: { id: true },
      });
    }

    return this.prisma.branch.findFirst({
      where: { status: 'active' },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
  }

  private skip(result: BravoAccountSyncResult, message: string) {
    result.skipped++;
    result.errors.push(message);
  }
}
