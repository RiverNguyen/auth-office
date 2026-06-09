import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { BravoEmployeeService } from './bravo-employee.service';

export interface BravoAccountSyncResult {
  created: number;
  skipped: number;
  errors: string[];
}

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

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleScheduledSync() {
    if (!this.bravoEmployees.isConfigured() || this.running) return;

    this.running = true;
    try {
      const result = await this.syncAccounts();
      if (result.created > 0) {
        this.logger.log(
          `Bravo account sync created ${result.created} account(s), skipped ${result.skipped}.`,
        );
      }
    } catch (error) {
      this.logger.error('Bravo account sync failed', error as Error);
    } finally {
      this.running = false;
    }
  }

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

    const employeeCodes = bravoAccounts
      .map((account) => account.Ma_CbNv?.trim())
      .filter(Boolean) as string[];
    const employees =
      await this.bravoEmployees.findEmployeesByCodes(employeeCodes);
    const employeeByCode = new Map(
      employees.map((employee) => [
        employee.Code.trim().toLowerCase(),
        employee,
      ]),
    );
    const bravoUsernames = bravoAccounts
      .map((account) => account.UserName?.trim())
      .filter(Boolean) as string[];
    const bravoEmails = employees
      .map((employee) => employee.email?.trim())
      .filter(Boolean) as string[];
    const existingUsers = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        OR: [
          { username: { in: bravoUsernames } },
          ...(employeeCodes.length
            ? [{ employeeCode: { in: employeeCodes } }]
            : []),
          ...(bravoEmails.length ? [{ email: { in: bravoEmails } }] : []),
        ],
      },
      select: { username: true, employeeCode: true, email: true },
    });
    const existingUsernames = new Set(
      existingUsers.map((user) => user.username.trim().toLowerCase()),
    );
    const existingEmployeeCodes = new Set(
      existingUsers.map((user) => user.employeeCode.trim().toLowerCase()),
    );
    const existingEmails = new Set(
      existingUsers.map((user) => user.email.trim().toLowerCase()),
    );
    const passwordHash = await bcrypt.hash('Admin@123', 10);
    const positions = await this.prisma.position.findMany({
      where: { branchId: targetBranch.id, status: 'active' },
      select: { id: true, name: true, bravoRowId: true },
    });
    const positionIdByName = new Map(
      positions.map((pos) => [pos.name.trim().toLowerCase(), pos.id]),
    );
    const positionIdByRowId = new Map(
      positions
        .filter((pos) => pos.bravoRowId?.trim())
        .map((pos) => [pos.bravoRowId!.trim().toLowerCase(), pos.id]),
    );

    for (const account of bravoAccounts) {
      const username = account.UserName?.trim() ?? '';
      const usernameKey = username.toLowerCase();
      const employeeCode = account.Ma_CbNv?.trim() ?? '';
      const employee = employeeCode
        ? employeeByCode.get(employeeCode.toLowerCase())
        : undefined;

      if (username.length > 50) {
        this.skip(result, `${username}: tên đăng nhập vượt quá 50 ký tự`);
        continue;
      }
      if (!employeeCode) {
        this.skip(result, `${username}: thiếu Ma_CbNv trong Bravo`);
        continue;
      }
      if (employeeCode.length > 20) {
        this.skip(result, `${username}: mã nhân viên vượt quá 20 ký tự`);
        continue;
      }
      if (!employee) {
        this.skip(
          result,
          `${username}: không tìm thấy nhân viên Bravo mã ${employeeCode}`,
        );
        continue;
      }
      if (
        existingUsernames.has(usernameKey) ||
        existingEmployeeCodes.has(employeeCode.toLowerCase())
      ) {
        this.skip(result, `${username}: tài khoản đã tồn tại`);
        continue;
      }

      const email = this.truncate(
        this.resolveEmail(employee.email, username),
        100,
      );
      const fullName = this.truncate(
        employee.Name || account.FullName || username,
        100,
      );
      const phone = this.truncate(employee.tel, 15) || undefined;
      const hometown = this.truncate(employee.Address, 255) || undefined;

      if (existingEmails.has(email.toLowerCase())) {
        this.skip(result, `${username}: email ${email} đã tồn tại`);
        continue;
      }

      const bravoDepartmentIds =
        employee.DeptId0 && Number(employee.DeptId0) > 0
          ? [Number(employee.DeptId0)]
          : [];
      const orgLabels = this.resolveBravoOrgLabelsFromEmployee(employee);
      const positionId = this.resolvePositionIdFromEmployee(
        employee,
        positionIdByName,
        positionIdByRowId,
      );

      await this.prisma.user.create({
        data: {
          branchId: targetBranch.id,
          employeeCode,
          fullName,
          displayName: fullName,
          username,
          email,
          phone,
          passwordHash,
          roleId: role.id,
          positionId,
          bravoDepartmentIds,
          bravoDepartmentNames: orgLabels.bravoDepartmentNames,
          bravoJobTitleName: orgLabels.bravoJobTitleName,
          status: 'active',
          birthDate: employee.BirthDate ?? undefined,
          hometown,
          joinDate: employee.FirstWorkingDate ?? undefined,
          createdAt: account.CreatedAt ?? undefined,
          mustChangePassword: true,
        },
      });

      existingUsernames.add(usernameKey);
      existingEmployeeCodes.add(employeeCode.toLowerCase());
      existingEmails.add(email.toLowerCase());
      result.created++;
    }

    return result;
  }

  async backfillExistingUserOrgFields(branchId?: number) {
    if (!this.bravoEmployees.isConfigured()) {
      return {
        updated: 0,
        skipped: 0,
        errors: ['Chưa cấu hình kết nối Bravo'],
      };
    }

    const targetBranch = await this.resolveBranch(branchId);
    if (!targetBranch) {
      return {
        updated: 0,
        skipped: 0,
        errors: ['Không tìm thấy chi nhánh active'],
      };
    }

    const users = await this.prisma.user.findMany({
      where: { branchId: targetBranch.id, deletedAt: null },
      select: {
        id: true,
        employeeCode: true,
        positionId: true,
        bravoDepartmentIds: true,
        bravoDepartmentNames: true,
        bravoJobTitleName: true,
      },
    });

    const employeeCodes = users
      .map((user) => user.employeeCode?.trim())
      .filter(Boolean) as string[];
    const employees =
      await this.bravoEmployees.findEmployeesByCodes(employeeCodes);
    const employeeByCode = new Map(
      employees.map((employee) => [
        employee.Code.trim().toLowerCase(),
        employee,
      ]),
    );

    const positions = await this.prisma.position.findMany({
      where: { branchId: targetBranch.id, status: 'active' },
      select: { id: true, name: true, bravoRowId: true },
    });
    const positionIdByName = new Map(
      positions.map((pos) => [pos.name.trim().toLowerCase(), pos.id]),
    );
    const positionIdByRowId = new Map(
      positions
        .filter((pos) => pos.bravoRowId?.trim())
        .map((pos) => [pos.bravoRowId!.trim().toLowerCase(), pos.id]),
    );

    let updated = 0;
    let skipped = 0;

    for (const user of users) {
      const code = user.employeeCode?.trim().toLowerCase();
      if (!code) {
        skipped++;
        continue;
      }

      const employee = employeeByCode.get(code);
      if (!employee) {
        const positionId = this.resolvePositionIdFromStoredTitle(
          user.bravoJobTitleName,
          positionIdByName,
        );
        if (positionId != null && user.positionId !== positionId) {
          await this.prisma.user.update({
            where: { id: user.id },
            data: { positionId },
          });
          updated++;
        } else {
          skipped++;
        }
        continue;
      }

      const bravoDepartmentIds =
        employee.DeptId0 && Number(employee.DeptId0) > 0
          ? [Number(employee.DeptId0)]
          : [];
      const orgLabels = this.resolveBravoOrgLabelsFromEmployee(employee);
      let positionId = this.resolvePositionIdFromEmployee(
        employee,
        positionIdByName,
        positionIdByRowId,
      );
      if (positionId == null) {
        positionId = this.resolvePositionIdFromStoredTitle(
          user.bravoJobTitleName,
          positionIdByName,
        );
      }

      const currentDeptIds = Array.isArray(user.bravoDepartmentIds)
        ? (user.bravoDepartmentIds as number[])
        : [];
      const currentDeptNames = Array.isArray(user.bravoDepartmentNames)
        ? (user.bravoDepartmentNames as string[])
        : [];
      const needsDeptUpdate =
        bravoDepartmentIds.length > 0 &&
        JSON.stringify(currentDeptIds) !== JSON.stringify(bravoDepartmentIds);
      const needsDeptNamesUpdate =
        orgLabels.bravoDepartmentNames.length > 0 &&
        JSON.stringify(currentDeptNames) !==
          JSON.stringify(orgLabels.bravoDepartmentNames);
      const needsPositionUpdate =
        positionId != null && user.positionId !== positionId;
      const needsJobTitleUpdate =
        orgLabels.bravoJobTitleName != null &&
        user.bravoJobTitleName !== orgLabels.bravoJobTitleName;

      if (
        !needsDeptUpdate &&
        !needsDeptNamesUpdate &&
        !needsPositionUpdate &&
        !needsJobTitleUpdate
      ) {
        skipped++;
        continue;
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(needsDeptUpdate ? { bravoDepartmentIds } : {}),
          ...(needsDeptNamesUpdate
            ? { bravoDepartmentNames: orgLabels.bravoDepartmentNames }
            : {}),
          ...(needsPositionUpdate ? { positionId } : {}),
          ...(needsJobTitleUpdate
            ? { bravoJobTitleName: orgLabels.bravoJobTitleName }
            : {}),
        },
      });
      updated++;
    }

    return { updated, skipped, errors: [] as string[] };
  }

  /** Gắn positionId từ bravoJobTitleName đã lưu — không cần truy vấn Bravo. */
  async backfillUserPositionsFromStoredFields(branchId?: number) {
    const targetBranch = await this.resolveBranch(branchId);
    if (!targetBranch) {
      return {
        updated: 0,
        skipped: 0,
        errors: ['Không tìm thấy chi nhánh active'],
      };
    }

    const [users, positions] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          branchId: targetBranch.id,
          deletedAt: null,
          bravoJobTitleName: { not: null },
        },
        select: {
          id: true,
          positionId: true,
          bravoJobTitleName: true,
        },
      }),
      this.prisma.position.findMany({
        where: { branchId: targetBranch.id, status: 'active' },
        select: { id: true, name: true },
      }),
    ]);

    const positionIdByName = new Map(
      positions.map((pos) => [pos.name.trim().toLowerCase(), pos.id]),
    );

    let updated = 0;
    let skipped = 0;

    for (const user of users) {
      const positionId = this.resolvePositionIdFromStoredTitle(
        user.bravoJobTitleName,
        positionIdByName,
      );
      if (positionId == null || user.positionId === positionId) {
        skipped++;
        continue;
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: { positionId },
      });
      updated++;
    }

    return { updated, skipped, errors: [] as string[] };
  }

  private resolvePositionIdFromStoredTitle(
    jobTitle: string | null | undefined,
    byName: Map<string, number>,
  ) {
    const title = jobTitle?.trim();
    if (!title) return undefined;
    return byName.get(title.toLowerCase());
  }

  private resolveBravoOrgLabelsFromEmployee(employee: {
    DeptName0?: string | null;
    JobTitleName0?: string | null;
    Name2?: string | null;
  }) {
    const deptName = employee.DeptName0?.trim();
    const jobTitle =
      employee.JobTitleName0?.trim() || employee.Name2?.trim() || null;
    return {
      bravoDepartmentNames: deptName ? [deptName] : [],
      bravoJobTitleName: jobTitle,
    };
  }

  private resolvePositionIdFromEmployee(
    employee: {
      JobTitleName0?: string | null;
      Name2?: string | null;
      RowId_JobPosition0?: string | null;
    },
    byName: Map<string, number>,
    byRowId: Map<string, number>,
  ) {
    const titleName =
      employee.JobTitleName0?.trim() || employee.Name2?.trim() || '';
    if (titleName) {
      const byTitle = byName.get(titleName.toLowerCase());
      if (byTitle) return byTitle;
    }

    const rowId = employee.RowId_JobPosition0?.trim() || '';
    if (rowId) {
      const byPositionRow = byRowId.get(rowId.toLowerCase());
      if (byPositionRow) return byPositionRow;
    }

    return undefined;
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

  private truncate(value: string | null | undefined, maxLength: number) {
    const normalized = value?.trim();
    if (!normalized) return '';
    return normalized.length > maxLength
      ? normalized.slice(0, maxLength)
      : normalized;
  }

  private resolveEmail(email: string | null | undefined, username: string) {
    const normalizedEmail = email?.trim();
    if (normalizedEmail) return normalizedEmail;

    const safeUsername = username
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    return `${safeUsername || 'bravo-user'}@bravo.local`;
  }

  private skip(result: BravoAccountSyncResult, message: string) {
    result.skipped++;
    result.errors.push(message);
  }
}
