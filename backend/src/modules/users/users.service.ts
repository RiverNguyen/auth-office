import { containsIns, equalsIns, inIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { actorFromSupplier } from '../../core/utils/hydrate-supplier-actor';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { SystemLogService } from '../system-log/system-log.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import type { BravoEmployeeRow } from '../sync/bravo-employee.service';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoDepartmentService } from '../sync/bravo-department.service';
import { SupplierUsersRepository } from '../sync/supplier-users.repository';

const SIGNATURE_MANAGED_ON_SUPPLIER =
  'Chữ ký / cấu hình chữ ký số được quản lý trên Supplier. Không thể cập nhật tại E-Office.';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private systemLog: SystemLogService,
    private bravoEmployees: BravoEmployeeService,
    private bravoAccountSync: BravoAccountSyncService,
    private bravoDepartments: BravoDepartmentService,
    private supplierUsers: SupplierUsersRepository,
  ) {}

  private async validateDepartmentRoleSlot(params: {
    departmentId?: number;
    roleId?: number;
    currentUsername?: string;
  }) {
    const { departmentId, roleId, currentUsername } = params;
    if (!departmentId || !roleId) return;

    const [dept, role] = await Promise.all([
      this.prisma.department.findUnique({
        where: { id: departmentId },
        select: { id: true, name: true, type: true, managerUsername: true },
      }),
      this.prisma.role.findUnique({
        where: { id: roleId },
        select: { code: true, name: true },
      }),
    ]);

    if (!dept || !role) return;
    if (dept.name.toUpperCase() === 'HỘI ĐỒNG QUẢN TRỊ') return;
    if (!dept.managerUsername || dept.managerUsername === currentUsername)
      return;

    // Department: chỉ 1 người đại diện (ROLE_MANAGER hoặc ROLE_DIRECTOR)
    if (
      dept.type === 'department' &&
      (role.code === 'ROLE_MANAGER' || role.code === 'ROLE_DIRECTOR')
    ) {
      throw new BadRequestException(
        `Phòng "${dept.name}" đã có người đại diện. Vui lòng chọn role khác hoặc đổi người đại diện hiện tại.`,
      );
    }

    // Board/Block: chỉ 1 người đại diện (ROLE_DIRECTOR)
    if (
      (dept.type === 'board' || dept.type === 'block') &&
      role.code === 'ROLE_DIRECTOR'
    ) {
      throw new BadRequestException(
        `"${dept.name}" đã có người đại diện. Vui lòng chọn role khác hoặc đổi người đại diện hiện tại.`,
      );
    }
  }

  private async syncDepartmentManager(
    username: string,
    departmentId?: number,
    roleId?: number,
  ) {
    if (!departmentId || !roleId) return;

    const [dept, role] = await Promise.all([
      this.prisma.department.findUnique({
        where: { id: departmentId },
        select: { name: true, type: true },
      }),
      this.prisma.role.findUnique({
        where: { id: roleId },
        select: { code: true },
      }),
    ]);

    if (!dept || !role) return;
    if (dept.name.toUpperCase() === 'HỘI ĐỒNG QUẢN TRỊ') return;

    const isManager =
      dept.type === 'department' &&
      (role.code === 'ROLE_MANAGER' || role.code === 'ROLE_DIRECTOR');
    const isDirector =
      (dept.type === 'board' || dept.type === 'block') &&
      role.code === 'ROLE_DIRECTOR';

    if (isManager || isDirector) {
      await this.prisma.department.update({
        where: { id: departmentId },
        data: { managerUsername: username },
      });
    }
  }

  private async hydrateDisplayFields(
    users: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    if (users.length === 0) return users;
    const usernames = users
      .map((u) => String(u.username ?? '').trim())
      .filter(Boolean);
    const supplierMap = await this.supplierUsers.findManyByUsernames(usernames);
    return users.map((user) => {
      const username = String(user.username ?? '').trim();
      const actor = actorFromSupplier(
        username,
        supplierMap.get(username.toLowerCase()),
      );
      return {
        ...user,
        fullName: actor.fullName,
        email: actor.email,
        displayName: actor.displayName,
        supplierUserId: actor.supplierUserId,
      };
    });
  }

  async findAll(query: UserQueryDto, currentUser: JwtUser) {
    const mergeBravo =
      query.mergeBravo === true || String(query.mergeBravo) === 'true';

    if (mergeBravo && this.bravoEmployees.isConfigured()) {
      try {
        return await this.findAllFromBravo(query, currentUser);
      } catch (error) {
        console.error('[UsersService] Bravo employee list failed:', error);
      }
    }

    return this.findAllLocal(query, currentUser);
  }

  private readonly userListInclude = {
    Role: {
      select: {
        id: true,
        name: true,
        code: true,
        RolePermissions: {
          select: { Permission: { select: { code: true } } },
        },
      },
    },
  };

  private buildLocalOnlyWhere(
    query: UserQueryDto,
    _currentUser: JwtUser,
    bravoKeys: string[],
  ): Prisma.UserRoleWhereInput {
    const { search, roleId, status } = query;

    const where: Prisma.UserRoleWhereInput = {
      deletedAt: null,
      AND: [
        {
          username: {
            notIn: bravoKeys.length ? bravoKeys : ['__no_bravo_match__'],
          },
        },
      ],
    };

    if (search) {
      (where.AND as Prisma.UserRoleWhereInput[]).push({
        username: containsIns(search.trim()),
      });
    }
    if (roleId) where.roleId = roleId;
    if (status) where.status = status;

    return where;
  }

  private formatLocalUserForList(user: Record<string, unknown>) {
    if (typeof user.username === 'string' && user.id == null) {
      user = { ...user, id: user.username };
    }
    const role = user.Role as
      | {
          id?: number;
          name?: string;
          code?: string;
          RolePermissions?: Array<{ Permission?: { code?: string } }>;
        }
      | undefined;
    const permissions =
      role?.RolePermissions?.map((rp) => rp.Permission?.code).filter(Boolean) ??
      [];
    if (role?.RolePermissions) {
      user = {
        ...user,
        Role: {
          id: role.id,
          name: role.name,
          code: role.code,
        },
      };
    }
    return {
      ...this.normalizeUserJson(user),
      permissions,
      hasLocalAccount: true,
      source: 'local' as const,
    };
  }

  private resolveBravoUserStatus(
    isActive: boolean | number | null | undefined,
    localStatus?: string,
  ): 'active' | 'inactive' | 'locked' {
    if (localStatus === 'locked') return 'locked';
    return Number(isActive ?? 0) === 1 ? 'active' : 'inactive';
  }

  private normalizeBravoDepartmentIds(value: unknown): number[] {
    if (Array.isArray(value)) {
      return Array.from(
        new Set(
          value
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      );
    }
    if (typeof value === 'number' && value > 0) return [value];
    return [];
  }

  private async resolveBravoDepartmentNames(ids: number[]): Promise<string[]> {
    if (ids.length === 0 || !this.bravoDepartments.isConfigured()) {
      return [];
    }

    const names: string[] = [];
    for (const id of ids) {
      try {
        const dept = await this.bravoDepartments.findById(id);
        if (dept?.Name?.trim()) names.push(dept.Name.trim());
      } catch {
        // ignore lookup errors per department
      }
    }
    return names;
  }

  private async resolveDefaultEmployeeRoleId(branchId: number) {
    const role = await this.prisma.role.findFirst({
      where: { branchId, code: 'ROLE_EMPLOYEE', status: 'active' },
      select: { id: true },
    });
    if (!role) {
      throw new BadRequestException('Không tìm thấy vai trò ROLE_EMPLOYEE');
    }
    return role.id;
  }

  private async enrichUsersWithBravoDepartments(
    users: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    if (!this.bravoDepartments.isConfigured() || users.length === 0) {
      return users;
    }

    const allIds = new Set<number>();
    for (const user of users) {
      for (const id of this.normalizeBravoDepartmentIds(
        user.bravoDepartmentIds,
      )) {
        allIds.add(id);
      }
    }

    const nameById = new Map<number, string>();
    if (allIds.size > 0) {
      try {
        const rows = await this.bravoDepartments.getActiveDepartments();
        for (const row of rows) {
          if (row.Id > 0 && row.Name?.trim()) {
            nameById.set(row.Id, row.Name.trim());
          }
        }
      } catch {
        await Promise.all(
          Array.from(allIds).map(async (id) => {
            try {
              const dept = await this.bravoDepartments.findById(id);
              if (dept?.Name) nameById.set(id, dept.Name.trim());
            } catch {
              // ignore lookup errors
            }
          }),
        );
      }
    }

    return users.map((user) => {
      const deptIds = this.normalizeBravoDepartmentIds(user.bravoDepartmentIds);
      if (deptIds.length === 0) return user;

      const names = deptIds
        .map((id) => nameById.get(id))
        .filter(Boolean) as string[];
      const existingNames = Array.isArray(user.bravoDepartmentNames)
        ? (user.bravoDepartmentNames as string[]).filter(Boolean)
        : [];
      const finalNames = names.length > 0 ? names : existingNames;
      if (finalNames.length === 0)
        return { ...user, bravoDepartmentIds: deptIds };

      return {
        ...user,
        bravoDepartmentIds: deptIds,
        bravoDepartmentNames: finalNames,
        Department: { id: deptIds[0], name: finalNames.join(', ') },
      };
    });
  }

  private resolveBravoPositionDisplay(
    row: BravoEmployeeRow,
    localPosition?: {
      id?: number;
      name?: string;
      code?: string;
      level?: number;
    },
    positionByRowId?: Map<
      string,
      { id: number; name: string; code: string; level: number }
    >,
  ) {
    if (localPosition?.id) return localPosition;
    const rowId = row.RowId_JobPosition0?.trim().toLowerCase();
    if (rowId && positionByRowId?.has(rowId)) {
      return positionByRowId.get(rowId);
    }
    const bravoName =
      row.JobTitleName0?.trim() || row.Name2?.trim() || undefined;
    if (bravoName) return { id: 0, name: bravoName };
    return undefined;
  }

  private async loadPositionsByBravoRowIds(
    rowIds: string[],
  ): Promise<
    Map<string, { id: number; name: string; code: string; level: number }>
  > {
    const normalized = Array.from(
      new Set(rowIds.map((id) => id.trim()).filter(Boolean)),
    );
    if (normalized.length === 0) return new Map();

    const positions = await this.prisma.position.findMany({
      where: { bravoRowId: { in: normalized } },
      select: { id: true, name: true, code: true, level: true, bravoRowId: true },
    });

    return new Map(
      positions
        .filter((p) => p.bravoRowId)
        .map((p) => [
          p.bravoRowId!.trim().toLowerCase(),
          { id: p.id, name: p.name, code: p.code, level: p.level },
        ]),
    );
  }

  private resolveBravoDepartmentFields(
    row: BravoEmployeeRow,
    localDeptIds: number[],
  ) {
    const deptIds =
      localDeptIds.length > 0
        ? localDeptIds
        : row.DeptId0 && Number(row.DeptId0) > 0
          ? [Number(row.DeptId0)]
          : [];
    const deptName = row.DeptName0?.trim();
    const bravoDepartmentNames =
      deptIds.length > 0 && deptName ? [deptName] : undefined;
    const departmentDisplay =
      deptIds.length > 0 && deptName
        ? { id: deptIds[0], name: deptName }
        : undefined;

    return {
      bravoDepartmentIds: deptIds,
      bravoDepartmentNames,
      Department: departmentDisplay,
    };
  }

  private resolveDisplayFullName(
    user: Record<string, unknown>,
    ...candidates: Array<string | null | undefined>
  ): string {
    const username = String(user.username ?? '').trim();
    const current = String(user.fullName ?? '').trim();
    const currentIsUsername =
      !current ||
      (username.length > 0 &&
        current.toLowerCase() === username.toLowerCase());

    for (const candidate of candidates) {
      const name = String(candidate ?? '').trim();
      if (
        name &&
        (!username || name.toLowerCase() !== username.toLowerCase())
      ) {
        return name;
      }
    }
    if (!currentIsUsername) return current;
    return current || username;
  }

  private applyBravoOrgFieldsToUser(
    user: Record<string, unknown>,
    row: BravoEmployeeRow,
    positionByRowId?: Map<
      string,
      { id: number; name: string; code: string; level: number }
    >,
    accountFullName?: string | null,
  ): Record<string, unknown> {
    const localDeptIds = this.normalizeBravoDepartmentIds(
      user.bravoDepartmentIds,
    );
    const deptFields = this.resolveBravoDepartmentFields(row, localDeptIds);
    const position = this.resolveBravoPositionDisplay(
      row,
      user.Position as
        | { id?: number; name?: string; code?: string; level?: number }
        | undefined,
      positionByRowId,
    );
    const fullName = this.resolveDisplayFullName(
      user,
      row.Name,
      accountFullName,
    );

    return {
      ...user,
      ...deptFields,
      employeeCode: row.Code?.trim() || user.employeeCode,
      fullName,
      displayName:
        fullName !== String(user.username ?? '').trim()
          ? fullName
          : (user.displayName ?? null),
      Position: position,
      bravoJobTitleName: row.JobTitleName0?.trim() || undefined,
      bravoJobPositionRowId: row.RowId_JobPosition0?.trim() || undefined,
    };
  }

  private async withBravoTimeout<T>(
    promise: Promise<T>,
    timeoutMs = 3000,
  ): Promise<T | null> {
    try {
      return await Promise.race([
        promise,
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), timeoutMs),
        ),
      ]);
    } catch {
      return null;
    }
  }

  private async enrichUsersWithBravoEmployeeOrg(
    users: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    if (!this.bravoEmployees.isConfigured() || users.length === 0) {
      return users;
    }

    try {
      // Username (đăng nhập) ≠ Bravo employee Code. Map qua Ma_CbNv từ vB00UserList.
      const accounts = await this.bravoEmployees.getUserAccounts();
      const usernameToCode = new Map<string, string>();
      const usernameToFullName = new Map<string, string>();
      for (const account of accounts) {
        const username = account.UserName?.trim();
        if (!username) continue;
        const key = username.toLowerCase();
        const code = account.Ma_CbNv?.trim();
        if (code) usernameToCode.set(key, code);
        const fullName = account.FullName?.trim();
        if (fullName) usernameToFullName.set(key, fullName);
      }

      const codes = Array.from(
        new Set(
          users
            .map((user) => {
              const employeeCode = String(user.employeeCode ?? '').trim();
              if (employeeCode) return employeeCode;
              const username = String(user.username ?? '').trim();
              return usernameToCode.get(username.toLowerCase()) ?? '';
            })
            .filter(Boolean),
        ),
      );

      const rows =
        codes.length > 0
          ? await this.bravoEmployees.findEmployeesByCodes(codes)
          : [];
      const byCode = new Map(
        rows.map((row) => [row.Code.trim().toLowerCase(), row]),
      );
      const positionByRowId = await this.loadPositionsByBravoRowIds(
        rows
          .map((row) => row.RowId_JobPosition0?.trim() ?? '')
          .filter(Boolean),
      );

      return users.map((user) => {
        const username = String(user.username ?? '').trim();
        const usernameKey = username.toLowerCase();
        const accountFullName = usernameToFullName.get(usernameKey);
        const key = (
          String(user.employeeCode ?? '').trim() ||
          usernameToCode.get(usernameKey) ||
          ''
        ).toLowerCase();
        const row = key ? byCode.get(key) : undefined;
        if (row) {
          return this.applyBravoOrgFieldsToUser(
            user,
            row,
            positionByRowId,
            accountFullName,
          );
        }
        if (!accountFullName) return user;
        const fullName = this.resolveDisplayFullName(user, accountFullName);
        return {
          ...user,
          fullName,
          displayName:
            fullName !== username ? fullName : (user.displayName ?? null),
        };
      });
    } catch {
      return users;
    }
  }

  private async enrichUsersForList(
    users: Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> {
    if (!this.bravoEmployees.isConfigured()) return users;

    const enriched = await this.withBravoTimeout(
      (async () => {
        const withOrg = await this.enrichUsersWithBravoEmployeeOrg(users);
        return this.enrichUsersWithBravoDepartments(withOrg);
      })(),
      8000,
    );
    return enriched ?? users;
  }

  private mergeBravoRowsWithLocal(
    rows: Awaited<ReturnType<BravoEmployeeService['findEmployees']>>['rows'],
    localByUsername: Map<string, Record<string, unknown>>,
    positionByRowId?: Map<
      string,
      { id: number; name: string; code: string; level: number }
    >,
  ) {
    return rows.map((row) => {
      const code = row.Code?.trim() ?? '';
      const local =
        localByUsername.get(code.toLowerCase()) ??
        localByUsername.get(code);
      const bravoStatus = this.resolveBravoUserStatus(
        row.IsActive,
        local ? String((local as { status?: string }).status ?? '') : undefined,
      );

      if (local) {
        const normalized = this.normalizeUserJson(local) as Record<
          string,
          unknown
        >;

        // User Bravo có tài khoản local vẫn phải mang mảng permissions phẳng như
        // formatLocalUserForList, nếu không sẽ trượt bộ lọc quyền ở các bước ký/duyệt.
        const role = normalized.Role as
          | { RolePermissions?: Array<{ Permission?: { code?: string } }> }
          | undefined;
        const permissions =
          role?.RolePermissions?.map((rp) => rp.Permission?.code).filter(
            Boolean,
          ) ?? [];

        const merged = {
          ...normalized,
          permissions,
          employeeCode: row.Code,
          fullName: row.Name || normalized.fullName,
          email: row.email ?? normalized.email,
          phone: row.tel ?? normalized.phone,
          createdAt: row.CreatedAt ?? normalized.createdAt,
          status: bravoStatus,
          bravoId: row.Id,
          hasLocalAccount: true,
          source: 'bravo' as const,
        };

        return this.applyBravoOrgFieldsToUser(merged, row, positionByRowId);
      }

      const bravoOnly = {
        id: -row.Id,
        bravoId: row.Id,
        employeeCode: row.Code,
        fullName: row.Name,
        username: row.Code,
        email: row.email ?? '',
        phone: row.tel ?? undefined,
        status: bravoStatus,
        createdAt: row.CreatedAt ?? undefined,
        hasLocalAccount: false,
        source: 'bravo' as const,
      };

      return this.applyBravoOrgFieldsToUser(bravoOnly, row, positionByRowId);
    });
  }

  private async findAllFromBravo(query: UserQueryDto, currentUser: JwtUser) {
    const { page = 1, limit = 20, search, positionId, roleId, status } = query;

    let positionName: string | undefined;
    if (positionId) {
      const position = await this.prisma.position.findUnique({
        where: { id: positionId },
        select: { name: true },
      });
      positionName = position?.name;
    }

    const bravoQuery = { search, positionName };

    const [allBravoCodes, bravoCountResult] = await Promise.all([
      this.bravoEmployees.getAllEmployeeCodes(),
      this.bravoEmployees.findEmployees({ ...bravoQuery, page: 1, limit: 1 }),
    ]);

    const localOnlyWhere = this.buildLocalOnlyWhere(
      query,
      currentUser,
      allBravoCodes,
    );

    const globalStart = (page - 1) * limit;
    const globalEnd = globalStart + limit;

    const localOnlyTotal = await this.prisma.userRole.count({
      where: localOnlyWhere,
    });

    const localSliceStart = globalStart;
    const localSliceEnd = Math.min(globalEnd, localOnlyTotal);
    const localTake = Math.max(0, localSliceEnd - localSliceStart);

    const localOnlyUsers =
      localTake > 0
        ? await this.prisma.userRole.findMany({
            where: localOnlyWhere,
            skip: localSliceStart,
            take: localTake,
            include: this.userListInclude,
            orderBy: { username: 'asc' },
          })
        : [];

    const bravoNeeded = limit - localOnlyUsers.length;
    const bravoOffset = Math.max(0, globalStart - localOnlyTotal);

    const bravoResult =
      bravoNeeded > 0
        ? await this.bravoEmployees.findEmployees({
            ...bravoQuery,
            page: 1,
            limit: bravoNeeded,
            offset: bravoOffset,
          })
        : { rows: [], total: bravoCountResult.total, page, limit: bravoNeeded };

    const codes = bravoResult.rows
      .map((row) => row.Code?.trim())
      .filter(Boolean) as string[];

    const localWhere: Prisma.UserRoleWhereInput = {
      deletedAt: null,
      username: inIns(codes),
    };
    if (roleId) localWhere.roleId = roleId;
    if (status) localWhere.status = status;

    const localUsers = codes.length
      ? await this.prisma.userRole.findMany({
          where: localWhere,
          include: this.userListInclude,
        })
      : [];

    const localByUsername = new Map<string, Record<string, unknown>>(
      localUsers.map((user) => [
        user.username.trim().toLowerCase(),
        user as unknown as Record<string, unknown>,
      ]),
    );

    const positionByRowId = await this.loadPositionsByBravoRowIds(
      bravoResult.rows
        .map((row) => row.RowId_JobPosition0?.trim() ?? '')
        .filter(Boolean),
    );

    let merged = [
      ...localOnlyUsers.map((user) =>
        this.formatLocalUserForList(user as unknown as Record<string, unknown>),
      ),
      ...this.mergeBravoRowsWithLocal(
        bravoResult.rows,
        localByUsername,
        positionByRowId,
      ),
    ];

    if (roleId) {
      merged = merged.filter((user) => user.hasLocalAccount);
    }
    if (status) {
      merged = merged.filter(
        (user) => (user as { status?: string }).status === status,
      );
    }

    const hydrated = await this.hydrateDisplayFields(
      merged as Record<string, unknown>[],
    );
    const data = await this.enrichUsersForList(hydrated);

    const total = localOnlyTotal + bravoCountResult.total;

    return {
      message: 'Lấy danh sách nhân viên Bravo thành công',
      data,
      metadata: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async syncBravoUserAccounts(currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId) {
      throw new BadRequestException('Tài khoản không thuộc chi nhánh nào');
    }

    const result = await this.bravoAccountSync.syncAccounts(branchId);
    const backfill =
      await this.bravoAccountSync.backfillExistingUserOrgFields(branchId);
    return {
      message: `Đồng bộ tài khoản Bravo hoàn tất: tạo ${result.created}, bỏ qua ${result.skipped}, cập nhật PB/CD ${backfill.updated}`,
      data: { ...result, backfill },
    };
  }

  private normalizeUserJson(user: Record<string, unknown>) {
    const userObj: Record<string, unknown> = { ...user };
    for (const key in userObj) {
      if (typeof userObj[key] === 'bigint') {
        userObj[key] = Number(userObj[key]);
      }
    }
    return userObj;
  }

  private async findAllLocal(query: UserQueryDto, _currentUser: JwtUser) {
    const { page = 1, limit = 20, search, roleId, status } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserRoleWhereInput = { deletedAt: null };

    if (search) {
      where.username = containsIns(search.trim());
    }
    if (roleId) where.roleId = roleId;
    if (status) where.status = status;

    const [total, users] = await Promise.all([
      this.prisma.userRole.count({ where }),
      this.prisma.userRole.findMany({
        where,
        skip,
        take: limit,
        include: this.userListInclude,
        orderBy: { username: 'asc' },
      }),
    ]);

    const safeUsers = users.map((u) =>
      this.formatLocalUserForList(
        this.normalizeUserJson(u as unknown as Record<string, unknown>),
      ),
    );

    const hydrated = await this.hydrateDisplayFields(safeUsers);
    const data = await this.enrichUsersForList(hydrated);

    return {
      message: 'Lấy danh sách người dùng thành công',
      data,
      metadata: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(username: string) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
      include: {
        Role: true,
      },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    let enriched = this.normalizeUserJson(
      user as unknown as Record<string, unknown>,
    ) as Record<string, unknown>;

    const [hydrated] = await this.hydrateDisplayFields([enriched]);
    enriched = hydrated;

    if (this.bravoEmployees.isConfigured()) {
      const account = await this.withBravoTimeout(
        this.bravoEmployees.findUserAccountByUsername(username),
        3000,
      );
      const employeeCode =
        account?.Ma_CbNv?.trim() || username;
      const bravoRow = await this.withBravoTimeout(
        this.bravoEmployees
          .findEmployeesByCodes([employeeCode])
          .then((rows) => rows[0] ?? null),
        3000,
      );
      if (bravoRow) {
        const positionByRowId = await this.loadPositionsByBravoRowIds([
          bravoRow.RowId_JobPosition0?.trim() ?? '',
        ]);
        enriched = this.applyBravoOrgFieldsToUser(
          enriched,
          bravoRow,
          positionByRowId,
        );
        const deptIds = this.normalizeBravoDepartmentIds(
          enriched.bravoDepartmentIds,
        );
        if (deptIds.length > 0 && this.bravoDepartments.isConfigured()) {
          const names = await this.withBravoTimeout(
            this.resolveBravoDepartmentNames(deptIds),
            3000,
          );
          if (names?.length) {
            enriched.bravoDepartmentNames = names;
            enriched.Department = {
              id: deptIds[0],
              name: names.join(', '),
            };
          }
        }
      }
    }

    return { message: 'Lấy thông tin người dùng thành công', data: enriched };
  }

  async create(dto: CreateUserDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId) {
      throw new BadRequestException(
        'Quản trị viên toàn cục vui lòng chỉ định chi nhánh',
      );
    }

    const conflict = await this.prisma.userRole.findFirst({
      where: {
        username: equalsIns(dto.username.trim()),
        deletedAt: null,
      },
    });
    if (conflict) {
      throw new BadRequestException(
        'Tên đăng nhập đã tồn tại trong hệ thống',
      );
    }

    const roleId =
      dto.roleId ?? (await this.resolveDefaultEmployeeRoleId(branchId));

    await this.validateDepartmentRoleSlot({
      departmentId: dto.departmentId,
      roleId,
    });

    const user = await this.prisma.userRole.create({
      data: {
        username: dto.username,
        roleId,
        status: dto.status ?? 'active',
      },
      include: {
        Role: { select: { id: true, name: true, code: true } },
      },
    });

    await this.syncDepartmentManager(user.username, dto.departmentId, roleId);

    const [hydrated] = await this.hydrateDisplayFields([
      { ...user, id: user.username } as unknown as Record<string, unknown>,
    ]);

    void this.systemLog
      .createLog({
        username: currentUser.sub,
        branchId: currentUser.branchId ?? undefined,
        action: 'USER_CREATE',
        module: 'users',
        description: `Tạo người dùng mới: ${hydrated.fullName ?? user.username} (${user.username})`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: '/api/v1/users',
      })
      .catch(() => undefined);

    return { message: 'Tạo người dùng thành công', data: hydrated };
  }

  async update(username: string, dto: UpdateUserDto, currentUser: JwtUser) {
    const user = await this.prisma.userRole.findFirst({
      where: { username: equalsIns(username.trim()), deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    if (
      (dto as { username?: string }).username &&
      (dto as { username?: string }).username !== username
    ) {
      throw new BadRequestException(
        'Không được đổi username — identity gắn với tài khoản Supplier',
      );
    }

    const nextRoleId = dto.roleId ?? user.roleId;
    await this.validateDepartmentRoleSlot({
      departmentId: dto.departmentId ?? undefined,
      roleId: nextRoleId ?? undefined,
      currentUsername: username,
    });

    const updated = await this.prisma.userRole.update({
      where: { username: user.username },
      data: {
        status: dto.status,
        roleId: dto.roleId ?? undefined,
      },
      include: {
        Role: { select: { id: true, name: true, code: true } },
      },
    });

    await this.syncDepartmentManager(
      user.username,
      dto.departmentId,
      dto.roleId,
    );

    const [hydrated] = await this.hydrateDisplayFields([
      updated as unknown as Record<string, unknown>,
    ]);

    void this.systemLog
      .createLog({
        username: currentUser.sub,
        branchId: currentUser.branchId ?? undefined,
        action: 'USER_UPDATE',
        module: 'users',
        description: `Cập nhật người dùng ${username} (${updated.username})`,
        severity: 'info',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/users/${username}`,
      })
      .catch(() => undefined);

    return { message: 'Cập nhật người dùng thành công', data: hydrated };
  }

  async toggleLock(username: string, lock: boolean, currentUser: JwtUser) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    await this.prisma.userRole.update({
      where: { username },
      data: {
        status: lock ? 'inactive' : 'active',
      },
    });

    void this.systemLog
      .createLog({
        username: currentUser.sub,
        branchId: currentUser.branchId ?? undefined,
        action: lock ? 'USER_LOCK' : 'USER_UNLOCK',
        module: 'users',
        description: `${lock ? 'Khóa' : 'Mở khóa'} tài khoản ${user.username}`,
        severity: 'warning',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/users/${username}/${lock ? 'lock' : 'unlock'}`,
      })
      .catch(() => undefined);

    return {
      message: lock ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản',
      data: { id: username, status: lock ? 'inactive' : 'active' },
    };
  }

  async resetPassword(username: string, _newPassword: string) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    throw new BadRequestException(
      'Mật khẩu được quản lý bởi Supplier SSO. Không thể đặt lại mật khẩu cục bộ.',
    );
  }

  async remove(username: string, currentUser: JwtUser) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    const [docCreated, approvals, signatures, publishes] = await Promise.all([
      this.prisma.document.count({
        where: { createdByUsername: username, deletedAt: null },
      }),
      this.prisma.docApproval.count({ where: { approverUsername: username } }),
      this.prisma.docSignature.count({ where: { signerUsername: username } }),
      this.prisma.docPublish.count({
        where: { publishedByUsername: username },
      }),
    ]);
    const referenced = docCreated + approvals + signatures + publishes;
    if (referenced > 0) {
      throw new BadRequestException(
        'Không thể xóa người dùng vì đã phát sinh dữ liệu liên quan (văn bản/duyệt/ký/ban hành). Vui lòng khóa hoặc ngừng hoạt động tài khoản.',
      );
    }

    if (user.status === 'active') {
      throw new BadRequestException(
        'Không thể xóa người dùng đang hoạt động. Vui lòng chuyển sang trạng thái "Ngừng hoạt động" hoặc "Khóa" trước khi xóa.',
      );
    }

    await this.prisma.userRole.delete({ where: { username } });

    void this.systemLog
      .createLog({
        username: currentUser.sub,
        branchId: currentUser.branchId ?? undefined,
        action: 'USER_DELETE',
        module: 'users',
        description: `Xóa (hard) người dùng ${user.username}`,
        severity: 'warning',
        requestMethod: 'DELETE',
        requestUrl: `/api/v1/users/${username}`,
      })
      .catch(() => undefined);

    return { message: 'Đã xóa người dùng thành công', data: null };
  }

  // ─── Excel Import/Export Management ───

  async exportToExcel(currentUser: JwtUser) {
    try {
      const { data: users } = await this.findAll({ limit: 10000 }, currentUser);
      const ExcelJS = require('exceljs');
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Danh sách người dùng');

      worksheet.columns = [
        { header: 'Mã NV', key: 'employeeCode', width: 15 },
        { header: 'Họ và tên', key: 'fullName', width: 25 },
        { header: 'Tên đăng nhập', key: 'username', width: 20 },
        { header: 'Email', key: 'email', width: 30 },
        { header: 'Phòng ban', key: 'department', width: 25 },
        { header: 'Chức danh', key: 'position', width: 20 },
        { header: 'Vai trò', key: 'role', width: 15 },
        { header: 'Số điện thoại', key: 'phone', width: 15 },
        { header: 'Trạng thái', key: 'status', width: 15 },
      ];

      users.forEach((u: any) => {
        worksheet.addRow({
          employeeCode: u.employeeCode || u.username || '',
          fullName: u.fullName || u.username || '',
          username: u.username,
          email: u.email || '',
          department:
            u.Department?.name ||
            (Array.isArray(u.bravoDepartmentNames)
              ? u.bravoDepartmentNames.join(', ')
              : ''),
          position: u.Position?.name || u.bravoJobTitleName || '',
          role: u.Role?.name || '',
          phone: u.phone || '',
          status:
            u.status === 'active'
              ? 'Hoạt động'
              : u.status === 'locked'
                ? 'Đã khóa'
                : 'Không HD',
        });
      });

      worksheet.getRow(1).font = { bold: true };
      worksheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE0E0E0' },
      };

      return workbook.xlsx.writeBuffer();
    } catch (error) {
      console.error('Export Excel Error:', error);
      throw new BadRequestException('Lỗi khi tạo file Excel export');
    }
  }

  async importFromExcel(buffer: Buffer, currentUser: JwtUser) {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer);
    } catch (e) {
      throw new BadRequestException('File Excel không hợp lệ hoặc bị hỏng');
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet)
      throw new BadRequestException('Không tìm thấy sheet dữ liệu');

    const results = {
      success: 0,
      failed: 0,
      errors: [] as string[],
    };

    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Tài khoản không thuộc chi nhánh nào');

    const usernameRegex = /^[a-zA-Z0-9._-]+$/;

    const rows: { row: any; rowNumber: number }[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      rows.push({ row, rowNumber });
    });

    // Ô vai trò để trống → vai trò mặc định như tạo tay / SSO / Bravo; lấy 1 lần, chỉ khi cần
    let defaultRoleId: number | undefined;
    for (const { row, rowNumber } of rows) {
      const username = row.getCell(3).text?.trim();
      const departmentId = parseInt(row.getCell(5).text) || undefined;
      const roleCell = row.getCell(7).text?.trim();
      let roleId = parseInt(roleCell);
      if (!roleCell) {
        try {
          roleId = defaultRoleId ??=
            await this.resolveDefaultEmployeeRoleId(branchId);
        } catch (err: any) {
          // Báo lỗi theo dòng thay vì huỷ cả lần import khi các dòng trước đã tạo xong
          results.failed++;
          results.errors.push(`Dòng ${rowNumber}: ${err.message}`);
          continue;
        }
      }

      if (!username || isNaN(roleId)) {
        results.failed++;
        const missing: string[] = [];
        if (!username) missing.push('Tên đăng nhập');
        if (isNaN(roleId)) missing.push('ID Vai trò');
        results.errors.push(
          `Dòng ${rowNumber}: Thiếu trường bắt buộc (${missing.join(', ')})`,
        );
        continue;
      }

      if (!usernameRegex.test(username)) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Tên đăng nhập chỉ chứa chữ, số, dấu chấm, gạch dưới, gạch ngang`,
        );
        continue;
      }
      if (username.length < 3) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Tên đăng nhập phải từ 3 ký tự trở lên`,
        );
        continue;
      }

      const conflict = await this.prisma.userRole.findFirst({
        where: {
          username,
          deletedAt: null,
        },
      });
      if (conflict) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Tên đăng nhập đã tồn tại trên hệ thống`,
        );
        continue;
      }

      if (departmentId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: departmentId },
        });
        if (!dept) {
          results.failed++;
          results.errors.push(
            `Dòng ${rowNumber} (${username}): ID Phòng ban ${departmentId} không tồn tại`,
          );
          continue;
        }
      }
      const role = await this.prisma.role.findUnique({ where: { id: roleId } });
      if (!role) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): ID Vai trò ${roleId} không tồn tại`,
        );
        continue;
      }

      try {
        await this.validateDepartmentRoleSlot({
          departmentId,
          roleId,
        });
      } catch (checkErr: any) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): ${checkErr.message}`,
        );
        continue;
      }

      try {
        const newUser = await this.prisma.userRole.create({
          data: {
            username,
            roleId,
            status: 'active',
          },
        });

        await this.syncDepartmentManager(
          newUser.username,
          departmentId || undefined,
          roleId,
        );

        results.success++;
      } catch (err: any) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Lỗi hệ thống - ${err.message}`,
        );
      }
    }

    return {
      message: `Import hoàn tất. Thành công: ${results.success}, Thất bại: ${results.failed}`,
      data: results,
    };
  }

  // ─── Signature Image Management ───

  async uploadSignature(
    _username: string,
    _filePath: string,
    _type: 'main' | 'initial' = 'main',
  ) {
    throw new BadRequestException(SIGNATURE_MANAGED_ON_SUPPLIER);
  }

  async getMySignature(username: string) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
      select: { username: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    return {
      message: SIGNATURE_MANAGED_ON_SUPPLIER,
      data: {
        signatureImage: null,
        approvalSignatureImage: null,
        initialSignatureImage: null,
      },
    };
  }

  // ─── Digital Signature Configuration ───

  public readSignatureFileBase64(filePath: string): string | null {
    const normalized = String(filePath || '')
      .replace(/^\/+/, '')
      .trim();
    if (!normalized) return null;
    const candidates = normalized.startsWith('uploads/')
      ? [normalized]
      : [
          `uploads/misa-signatures/${normalized}`,
          `uploads/signatures/${normalized}`,
        ];
    for (const rel of candidates) {
      const full = join(process.cwd(), rel);
      if (!existsSync(full)) continue;
      try {
        return readFileSync(full).toString('base64');
      } catch {
        return null;
      }
    }
    return null;
  }

  async listMisaSignatureImages(username: string, _certAlias?: string) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
      select: { username: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    return {
      message: SIGNATURE_MANAGED_ON_SUPPLIER,
      data: [] as Array<{
        id: string;
        name: string;
        certAlias?: string;
        imageBase64: string;
        source: 'misa_profile';
      }>,
    };
  }

  async addMisaSignatureImage(
    _username: string,
    _filePath: string,
    _name?: string,
    _certAlias?: string,
  ) {
    throw new BadRequestException(SIGNATURE_MANAGED_ON_SUPPLIER);
  }

  async deleteMisaSignatureImage(_username: string, _imageId: string) {
    throw new BadRequestException(SIGNATURE_MANAGED_ON_SUPPLIER);
  }

  private getEncryptionKey(): Buffer {
    const secret = process.env.JWT_SECRET || 'default_super_secret_key_123';
    return crypto.createHash('sha256').update(String(secret)).digest();
  }

  private encrypt(text: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(
      'aes-256-cbc',
      this.getEncryptionKey(),
      iv,
    );
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return `${iv.toString('hex')}:${encrypted}`;
  }

  private decrypt(text: string): string {
    const textParts = text.split(':');
    const iv = Buffer.from(textParts.shift()!, 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv(
      'aes-256-cbc',
      this.getEncryptionKey(),
      iv,
    );
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString('utf8');
  }

  async updateSignatureConfig(
    username: string,
    provider: string,
    dsUsername: string,
    password?: string,
  ) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
      select: { username: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const app = await this.prisma.digitalSignatureApp.findFirst({
      where: { code: provider, isEnabled: true },
      select: { id: true },
    });
    if (!app) {
      throw new BadRequestException(
        `Nhà cung cấp ký số "${provider}" không tồn tại hoặc chưa được bật (xem GET signatures/providers)`,
      );
    }

    const existing =
      await this.prisma.userDigitalSignatureCredential.findUnique({
        where: { username },
      });

    const nextPasswordEnc =
      password && password.trim()
        ? this.encrypt(password.trim())
        : existing?.dsPasswordEncrypted ?? null;

    await this.prisma.userDigitalSignatureCredential.upsert({
      where: { username },
      create: {
        username,
        provider,
        dsUsername,
        dsPasswordEncrypted: nextPasswordEnc,
      },
      update: {
        provider,
        dsUsername,
        dsPasswordEncrypted: nextPasswordEnc,
      },
    });

    return {
      message: 'Cập nhật cấu hình chữ ký số thành công',
      data: {
        provider,
        username: dsUsername,
        hasPassword: Boolean(nextPasswordEnc),
      },
    };
  }

  async deleteSignatureConfig(username: string) {
    await this.prisma.userDigitalSignatureCredential.deleteMany({
      where: { username },
    });
    return { message: 'Đã xoá cấu hình chữ ký số', data: null };
  }

  async getSignatureConfig(username: string, decryptPassword = false) {
    const user = await this.prisma.userRole.findFirst({
      where: { username, deletedAt: null },
      select: { username: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const row = await this.prisma.userDigitalSignatureCredential.findUnique({
      where: { username },
    });

    let password: string | undefined;
    if (decryptPassword && row?.dsPasswordEncrypted) {
      try {
        password = this.decrypt(row.dsPasswordEncrypted);
      } catch {
        password = undefined;
      }
    }

    return {
      message: 'OK',
      data: {
        provider: row?.provider ?? null,
        username: row?.dsUsername ?? null,
        hasPassword: Boolean(row?.dsPasswordEncrypted),
        ...(decryptPassword ? { password } : {}),
      },
    };
  }
}
