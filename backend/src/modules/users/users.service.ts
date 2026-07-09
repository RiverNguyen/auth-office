import { jsonInput } from '../../utils/prisma-json.util';
import { parseStringArray } from '../../utils/json-array.util';
import { containsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { SystemLogService } from '../system-log/system-log.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import type { BravoEmployeeRow } from '../sync/bravo-employee.service';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoDepartmentService } from '../sync/bravo-department.service';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private systemLog: SystemLogService,
    private bravoEmployees: BravoEmployeeService,
    private bravoAccountSync: BravoAccountSyncService,
    private bravoDepartments: BravoDepartmentService,
  ) {}

  private async validateDepartmentRoleSlot(params: {
    departmentId?: number;
    roleId?: number;
    currentUserId?: number;
  }) {
    const { departmentId, roleId, currentUserId } = params;
    if (!departmentId || !roleId) return;

    const [dept, role] = await Promise.all([
      this.prisma.department.findUnique({
        where: { id: departmentId },
        select: { id: true, name: true, type: true, managerId: true },
      }),
      this.prisma.role.findUnique({
        where: { id: roleId },
        select: { code: true, name: true },
      }),
    ]);

    if (!dept || !role) return;
    if (dept.name.toUpperCase() === 'HỘI ĐỒNG QUẢN TRỊ') return;
    if (!dept.managerId || dept.managerId === currentUserId) return;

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
    userId: number,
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
        data: { managerId: userId },
      });
    }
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
    Department: { select: { id: true, name: true } },
    DepartmentManaged: {
      where: { status: 'active' as const },
      select: { id: true, name: true, code: true, type: true },
    },
    Position: {
      select: { id: true, name: true, code: true, level: true },
    },
  };

  private buildLocalOnlyWhere(
    query: UserQueryDto,
    currentUser: JwtUser,
    bravoCodes: string[],
  ): Prisma.UserWhereInput {
    const { search, departmentId, roleId, positionId, status } = query;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      employeeCode: {
        notIn: bravoCodes.length ? bravoCodes : ['__no_bravo_match__'],
      },
    };

    if (currentUser.branchId) {
      where.branchId = currentUser.branchId;
    }
    if (search) {
      const q = search.trim();
      where.AND = [
        {
          OR: [
            { fullName: containsIns(q) },
            { username: containsIns(q) },
            { email: containsIns(q) },
            { employeeCode: containsIns(q) },
          ],
        },
      ];
    }
    if (departmentId) where.departmentId = departmentId;
    if (roleId) where.roleId = roleId;
    if (positionId) where.positionId = positionId;
    if (status) where.status = status;

    return where;
  }

  private formatLocalUserForList(user: Record<string, unknown>) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safeLocal } = user as {
      passwordHash?: string;
      [key: string]: unknown;
    };
    const role = safeLocal.Role as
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
      safeLocal.Role = {
        id: role.id,
        name: role.name,
        code: role.code,
      };
    }
    return {
      ...this.normalizeUserJson(safeLocal),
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
        new Set(value.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)),
      );
    }
    if (typeof value === 'number' && value > 0) return [value];
    return [];
  }

  private normalizeStringArray(value: unknown): string[] {
    return parseStringArray(value);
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

  private async resolveBravoJobTitleName(
    positionId: number | null | undefined,
  ): Promise<string | null> {
    if (!positionId) return null;
    const position = await this.prisma.position.findUnique({
      where: { id: positionId },
      select: { name: true },
    });
    return position?.name?.trim() || null;
  }

  private attachStoredOrgDisplay(
    user: Record<string, unknown>,
  ): Record<string, unknown> {
    const deptNames = this.normalizeStringArray(user.bravoDepartmentNames);
    const jobTitle =
      typeof user.bravoJobTitleName === 'string'
        ? user.bravoJobTitleName.trim()
        : '';
    const position = user.Position as
      | { id?: number; name?: string; code?: string; level?: number }
      | null
      | undefined;
    const result = { ...user };

    if (deptNames.length > 0) {
      result.bravoDepartmentNames = deptNames;
      const ids = this.normalizeBravoDepartmentIds(user.bravoDepartmentIds);
      if (!result.Department) {
        result.Department = { id: ids[0] ?? 0, name: deptNames.join(', ') };
      }
    }

    if (!position?.name && jobTitle) {
      result.Position = {
        id: position?.id ?? 0,
        name: jobTitle,
        code: position?.code,
        level: position?.level,
      };
    }

    return result;
  }

  private async assertUsernameNotReservedInBravo(username: string) {
    const exists = await this.bravoEmployees.usernameExistsInBravo(username);
    if (exists) {
      throw new BadRequestException(
        'Tên truy cập đã tồn tại trên Bravo. Vui lòng dùng Đồng bộ Bravo thay vì tạo thủ công.',
      );
    }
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
      for (const id of this.normalizeBravoDepartmentIds(user.bravoDepartmentIds)) {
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
      if (finalNames.length === 0) return { ...user, bravoDepartmentIds: deptIds };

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
    localPosition?: { id?: number; name?: string; code?: string; level?: number },
  ) {
    const bravoName =
      row.JobTitleName0?.trim() || row.Name2?.trim() || undefined;
    if (localPosition?.id) return localPosition;
    if (bravoName) return { id: 0, name: bravoName };
    return undefined;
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

  private applyBravoOrgFieldsToUser(
    user: Record<string, unknown>,
    row: BravoEmployeeRow,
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
    );

    return {
      ...user,
      ...deptFields,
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
        new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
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

    const codes = Array.from(
      new Set(
        users
          .map((user) => String(user.employeeCode ?? '').trim())
          .filter(Boolean),
      ),
    );
    if (codes.length === 0) return users;

    try {
      const rows = await this.bravoEmployees.findEmployeesByCodes(codes);
      const byCode = new Map(rows.map((row) => [row.Code.trim(), row]));

      return users.map((user) => {
        const row = byCode.get(String(user.employeeCode ?? '').trim());
        if (!row) return user;
        return this.applyBravoOrgFieldsToUser(user, row);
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
      3000,
    );
    return enriched ?? users;
  }

  private mergeBravoRowsWithLocal(
    rows: Awaited<ReturnType<BravoEmployeeService['findEmployees']>>['rows'],
    localByCode: Map<string, Record<string, unknown>>,
  ) {
    return rows.map((row) => {
      const local = localByCode.get(row.Code?.trim());
      const bravoStatus = this.resolveBravoUserStatus(
        row.IsActive,
        local ? String((local as { status?: string }).status ?? '') : undefined,
      );

      if (local) {
        const normalized = this.normalizeUserJson(local) as Record<
          string,
          unknown
        >;

        const merged = {
          ...normalized,
          employeeCode: row.Code,
          fullName: row.Name,
          displayName: row.Name,
          email: row.email ?? normalized.email,
          phone: row.tel ?? normalized.phone,
          birthDate: row.BirthDate ?? normalized.birthDate,
          hometown: row.Address ?? normalized.hometown,
          joinDate: row.FirstWorkingDate ?? normalized.joinDate,
          createdAt: row.CreatedAt ?? normalized.createdAt,
          status: bravoStatus,
          bravoId: row.Id,
          hasLocalAccount: true,
          source: 'bravo' as const,
        };

        return this.applyBravoOrgFieldsToUser(merged, row);
      }

      const bravoOnly = {
        id: -row.Id,
        bravoId: row.Id,
        employeeCode: row.Code,
        fullName: row.Name,
        displayName: row.Name,
        username: row.Code,
        email: row.email ?? '',
        phone: row.tel ?? undefined,
        status: bravoStatus,
        birthDate: row.BirthDate,
        hometown: row.Address ?? undefined,
        joinDate: row.FirstWorkingDate ?? undefined,
        createdAt: row.CreatedAt ?? undefined,
        hasLocalAccount: false,
        source: 'bravo' as const,
      };

      return this.applyBravoOrgFieldsToUser(bravoOnly, row);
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

    const localOnlyTotal = await this.prisma.user.count({
      where: localOnlyWhere,
    });

    const localSliceStart = globalStart;
    const localSliceEnd = Math.min(globalEnd, localOnlyTotal);
    const localTake = Math.max(0, localSliceEnd - localSliceStart);

    const localOnlyUsers =
      localTake > 0
        ? await this.prisma.user.findMany({
            where: localOnlyWhere,
            skip: localSliceStart,
            take: localTake,
            include: this.userListInclude,
            orderBy: { employeeCode: 'asc' },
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

    const localWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      employeeCode: { in: codes },
    };
    if (currentUser.branchId) {
      localWhere.branchId = currentUser.branchId;
    }
    if (roleId) localWhere.roleId = roleId;
    if (status) localWhere.status = status;

    const localUsers = codes.length
      ? await this.prisma.user.findMany({
          where: localWhere,
          include: this.userListInclude,
        })
      : [];

    const localByCode = new Map(
      localUsers.map((user) => [
        user.employeeCode?.trim(),
        user as unknown as Record<string, unknown>,
      ]),
    );

    let merged = [
      ...localOnlyUsers.map((user) =>
        this.formatLocalUserForList(user as unknown as Record<string, unknown>),
      ),
      ...this.mergeBravoRowsWithLocal(bravoResult.rows, localByCode),
    ];

    if (roleId) {
      merged = merged.filter((user) => user.hasLocalAccount);
    }
    if (status) {
      merged = merged.filter(
        (user) => (user as { status?: string }).status === status,
      );
    }

    const withOrg = await this.enrichUsersForList(
      merged as Record<string, unknown>[],
    );
    const data = withOrg;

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
    const backfill = await this.bravoAccountSync.backfillExistingUserOrgFields(
      branchId,
    );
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

  private async findAllLocal(query: UserQueryDto, currentUser: JwtUser) {
    const {
      page = 1,
      limit = 20,
      search,
      departmentId,
      roleId,
      positionId,
      status,
    } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = { deletedAt: null };
    // Branch-level admin/manager only sees their branch's users
    if (currentUser.branchId) {
      where.branchId = currentUser.branchId;
    }

    if (search) {
      const q = search.trim();
      where.OR = [
        { fullName: containsIns(q) },
        { username: containsIns(q) },
        { email: containsIns(q) },
        { employeeCode: containsIns(q) },
      ];
    }
    if (departmentId) where.departmentId = departmentId;
    if (roleId) where.roleId = roleId;
    if (positionId) where.positionId = positionId;
    if (status) where.status = status;

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        include: this.userListInclude,
        orderBy: { employeeCode: 'asc' },
      }),
    ]);

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const safeUsers = users.map(({ passwordHash, ...u }) =>
      this.attachStoredOrgDisplay(
        this.formatLocalUserForList(
          this.normalizeUserJson(u) as Record<string, unknown>,
        ),
      ),
    );

    const data = await this.enrichUsersForList(safeUsers);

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

  async findOne(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
      include: {
        Role: true,
        Department: true,
        DepartmentManaged: {
          where: { status: 'active' },
          select: { id: true, name: true, code: true, type: true },
        },
        Position: true,
        Branch: { select: { id: true, name: true, code: true } },
      },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safe } = user;
    let enriched = this.normalizeUserJson(
      safe as unknown as Record<string, unknown>,
    ) as Record<string, unknown>;

    const deptIds = this.normalizeBravoDepartmentIds(user.bravoDepartmentIds);
    enriched.bravoDepartmentIds = deptIds;
    enriched = this.attachStoredOrgDisplay(enriched);

    if (user.employeeCode?.trim() && this.bravoEmployees.isConfigured()) {
      const bravoRow = await this.withBravoTimeout(
        this.bravoEmployees
          .findEmployeesByCodes([user.employeeCode.trim()])
          .then((rows) => rows[0] ?? null),
        3000,
      );
      if (bravoRow) {
        enriched = this.applyBravoOrgFieldsToUser(enriched, bravoRow);
      }
    }

    if (deptIds.length > 0 && this.bravoDepartments.isConfigured()) {
      const names = await this.withBravoTimeout(
        Promise.all(
          deptIds.map(async (deptId) => {
            const dept = await this.bravoDepartments.findById(deptId);
            return dept?.Name?.trim() || null;
          }),
        ).then((resolved) => resolved.filter(Boolean) as string[]),
        3000,
      );
      if (names?.length) {
        enriched.bravoDepartmentNames = names;
        enriched = this.attachStoredOrgDisplay(enriched);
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

    // Check for existing username / email / employeeCode
    const conflict = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: dto.username },
          { email: dto.email },
          { employeeCode: dto.employeeCode },
        ],
        deletedAt: null,
      },
    });
    if (conflict) {
      throw new BadRequestException(
        'Tên đăng nhập, email hoặc mã nhân viên đã tồn tại trong hệ thống',
      );
    }

    await this.assertUsernameNotReservedInBravo(dto.username);

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const roleId =
      dto.roleId ?? (await this.resolveDefaultEmployeeRoleId(branchId));

    await this.validateDepartmentRoleSlot({
      departmentId: dto.departmentId,
      roleId,
    });

    const bravoDepartmentIds = this.normalizeBravoDepartmentIds(
      dto.bravoDepartmentIds,
    );
    const bravoDepartmentNames =
      await this.resolveBravoDepartmentNames(bravoDepartmentIds);
    const bravoJobTitleName = await this.resolveBravoJobTitleName(
      dto.positionId,
    );

    const user = await this.prisma.user.create({
      data: {
        branchId,
        employeeCode: dto.employeeCode,
        fullName: dto.fullName,
        username: dto.username,
        email: dto.email,
        passwordHash,
        departmentId: dto.departmentId,
        bravoDepartmentIds: jsonInput(bravoDepartmentIds),
        bravoDepartmentNames: jsonInput(bravoDepartmentNames),
        bravoJobTitleName,
        positionId: dto.positionId,
        roleId,
        phone: dto.phone,
        status: dto.status ?? 'active',
        displayName: dto.displayName,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
        hometown: dto.hometown,
        joinDate: dto.joinDate ? new Date(dto.joinDate) : undefined,
        notificationPhone: dto.notificationPhone,
        usbTokenCode: dto.usbTokenCode,
        caPhone: dto.caPhone,
        certActivated: dto.certActivated,
        mustChangePassword: true, // Force password change on first login
      },
      include: {
        Role: { select: { id: true, name: true, code: true } },
        Department: { select: { id: true, name: true } },
      },
    });

    // Auto-sync manager
    await this.syncDepartmentManager(user.id, dto.departmentId, roleId);

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash: _ph, ...safe } = user;

    // Log create user
    void this.systemLog
      .createLog({
        userId: currentUser.sub,
        branchId,
        action: 'USER_CREATE',
        module: 'users',
        description: `Tạo người dùng mới: ${user.fullName} (${user.username})`,
        severity: 'info',
        requestMethod: 'POST',
        requestUrl: '/api/v1/users',
      })
      .catch(() => undefined);

    return { message: 'Tạo người dùng thành công', data: safe };
  }

  async update(id: number, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    // Check email uniqueness if changed
    if (dto.email && dto.email !== user.email) {
      const emailConflict = await this.prisma.user.findFirst({
        where: { email: dto.email, deletedAt: null, id: { not: id } },
      });
      if (emailConflict) {
        throw new BadRequestException(
          'Email đã được sử dụng bởi tài khoản khác',
        );
      }
    }

    const nextDepartmentId =
      dto.departmentId === null
        ? undefined
        : (dto.departmentId ?? user.departmentId ?? undefined);
    const nextRoleId = dto.roleId ?? user.roleId;
    await this.validateDepartmentRoleSlot({
      departmentId: nextDepartmentId ?? undefined,
      roleId: nextRoleId ?? undefined,
      currentUserId: id,
    });

    const bravoDepartmentIds =
      dto.bravoDepartmentIds !== undefined
        ? this.normalizeBravoDepartmentIds(dto.bravoDepartmentIds)
        : undefined;
    const bravoDepartmentNames =
      bravoDepartmentIds !== undefined
        ? await this.resolveBravoDepartmentNames(bravoDepartmentIds)
        : undefined;
    const bravoJobTitleName =
      dto.positionId !== undefined
        ? await this.resolveBravoJobTitleName(
            dto.positionId === null ? null : dto.positionId,
          )
        : undefined;

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        email: dto.email,
        phone: dto.phone,
        status: dto.status,
        displayName: dto.displayName,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
        hometown: dto.hometown,
        joinDate: dto.joinDate ? new Date(dto.joinDate) : undefined,
        notificationPhone: dto.notificationPhone,
        usbTokenCode: dto.usbTokenCode,
        caPhone: dto.caPhone,
        certActivated: dto.certActivated,
        departmentId:
          dto.departmentId === null ? null : (dto.departmentId ?? undefined),
        ...(bravoDepartmentIds !== undefined
          ? {
              bravoDepartmentIds: jsonInput(bravoDepartmentIds),
              bravoDepartmentNames: jsonInput(bravoDepartmentNames),
            }
          : {}),
        ...(dto.positionId !== undefined
          ? {
              positionId:
                dto.positionId === null ? null : dto.positionId,
              bravoJobTitleName,
            }
          : {}),
        roleId: dto.roleId ?? undefined,
      },
      include: {
        Role: { select: { id: true, name: true, code: true } },
        Department: { select: { id: true, name: true } },
        Position: { select: { id: true, name: true } },
      },
    });

    // Auto-sync manager
    await this.syncDepartmentManager(id, dto.departmentId, dto.roleId);

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safe } = updated;

    void this.systemLog
      .createLog({
        userId: undefined,
        branchId: updated.branchId ?? undefined,
        action: 'USER_UPDATE',
        module: 'users',
        description: `Cập nhật người dùng #${id} (${updated.username})`,
        severity: 'info',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/users/${id}`,
      })
      .catch(() => undefined);

    return { message: 'Cập nhật người dùng thành công', data: safe };
  }

  async toggleLock(id: number, lock: boolean) {
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    await this.prisma.user.update({
      where: { id },
      data: {
        status: lock ? 'inactive' : 'active',
        lockedUntil: lock ? null : null,
        failedLoginCount: lock ? user.failedLoginCount : 0,
      },
    });

    void this.systemLog
      .createLog({
        userId: undefined,
        branchId: user.branchId ?? undefined,
        action: lock ? 'USER_LOCK' : 'USER_UNLOCK',
        module: 'users',
        description: `${lock ? 'Khóa' : 'Mở khóa'} tài khoản ${user.username}`,
        severity: 'warning',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/users/${id}/${lock ? 'lock' : 'unlock'}`,
      })
      .catch(() => undefined);

    return {
      message: lock ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản',
      data: { id, status: lock ? 'inactive' : 'active' },
    };
  }

  async resetPassword(id: number, newPassword: string) {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('Mật khẩu mới phải có ít nhất 6 ký tự');
    }
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    // Save old password to history before reset
    await this.prisma.passwordHistory.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        passwordHash: user.passwordHash,
      },
    });

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
        status: 'active',
      },
    });

    void this.systemLog
      .createLog({
        userId: user.id,
        branchId: user.branchId ?? undefined,
        action: 'USER_RESET_PASSWORD',
        module: 'users',
        description: `Admin đặt lại mật khẩu cho user ${user.username}`,
        severity: 'warning',
        requestMethod: 'PUT',
        requestUrl: `/api/v1/users/${id}/reset-password`,
      })
      .catch(() => undefined);

    return { message: 'Đặt lại mật khẩu thành công', data: null };
  }

  async remove(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    // Hard delete with constraints (avoid deleting users that are referenced by documents/approvals, etc.)
    const [docCreated, approvals, signatures, publishes] = await Promise.all([
      this.prisma.document.count({ where: { createdBy: id, deletedAt: null } }),
      this.prisma.docApproval.count({ where: { approverId: id } }),
      this.prisma.docSignature.count({ where: { signerId: id } }),
      this.prisma.docPublish.count({ where: { publishedBy: id } }),
    ]);
    const referenced = docCreated + approvals + signatures + publishes;
    if (referenced > 0) {
      throw new BadRequestException(
        'Không thể xóa người dùng vì đã phát sinh dữ liệu liên quan (văn bản/duyệt/ký/ban hành). Vui lòng khóa hoặc ngừng hoạt động tài khoản.',
      );
    }

    // Constraint: Không xóa người dùng đang ở trạng thái hoạt động
    if (user.status === 'active') {
      throw new BadRequestException(
        'Không thể xóa người dùng đang hoạt động. Vui lòng chuyển sang trạng thái "Ngừng hoạt động" hoặc "Khóa" trước khi xóa.',
      );
    }

    await this.prisma.user.delete({ where: { id } });

    void this.systemLog
      .createLog({
        userId: undefined,
        branchId: user.branchId ?? undefined,
        action: 'USER_DELETE',
        module: 'users',
        description: `Xóa (hard) người dùng ${user.username}`,
        severity: 'warning',
        requestMethod: 'DELETE',
        requestUrl: `/api/v1/users/${id}`,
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
        { header: 'Ngày vào làm', key: 'joinDate', width: 15 },
      ];

      users.forEach((u: any) => {
        worksheet.addRow({
          employeeCode: u.employeeCode,
          fullName: u.fullName,
          username: u.username,
          email: u.email,
          department:
            u.Department?.name ||
            (Array.isArray(u.bravoDepartmentNames)
              ? u.bravoDepartmentNames.join(', ')
              : ''),
          position: u.Position?.name || '',
          role: u.Role?.name || '',
          phone: u.phone || '',
          status:
            u.status === 'active'
              ? 'Hoạt động'
              : u.status === 'locked'
                ? 'Đã khóa'
                : 'Không HD',
          joinDate: u.joinDate
            ? new Date(u.joinDate).toLocaleDateString('vi-VN')
            : '',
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

    const usersToProcess: any[] = [];
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Tài khoản không thuộc chi nhánh nào');

    const passwordHash = await bcrypt.hash('123456', 10);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const usernameRegex = /^[a-zA-Z0-9._-]+$/;

    const rows: { row: any; rowNumber: number }[] = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      rows.push({ row, rowNumber });
    });

    for (const { row, rowNumber } of rows) {
      const employeeCode = row.getCell(1).text?.trim();
      const fullName = row.getCell(2).text?.trim();
      const username = row.getCell(3).text?.trim();
      const email = row.getCell(4).text?.trim();
      const departmentId = parseInt(row.getCell(5).text) || undefined;
      const positionId = parseInt(row.getCell(6).text) || undefined;
      const roleId = parseInt(row.getCell(7).text);
      const phone = row.getCell(8).text?.trim();

      // 1. Kiểm tra trường bắt buộc
      if (!employeeCode || !fullName || !username || !email || isNaN(roleId)) {
        results.failed++;
        const missing: string[] = [];
        if (!employeeCode) missing.push('Mã NV');
        if (!fullName) missing.push('Họ tên');
        if (!username) missing.push('Tên đăng nhập');
        if (!email) missing.push('Email');
        if (isNaN(roleId)) missing.push('ID Vai trò');
        results.errors.push(
          `Dòng ${rowNumber}: Thiếu trường bắt buộc (${missing.join(', ')})`,
        );
        continue;
      }

      // 2. Validate định dạng (giống Form)
      if (!emailRegex.test(email)) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Định dạng Email không hợp lệ`,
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

      // 3. Kiểm tra trùng lặp
      const conflict = await this.prisma.user.findFirst({
        where: {
          OR: [{ username }, { email }, { employeeCode }],
          deletedAt: null,
        },
      });
      if (conflict) {
        results.failed++;
        const reason =
          conflict.username === username
            ? 'Tên đăng nhập'
            : conflict.email === email
              ? 'Email'
              : 'Mã NV';
        results.errors.push(
          `Dòng ${rowNumber} (${username}): ${reason} đã tồn tại trên hệ thống`,
        );
        continue;
      }

      if (await this.bravoEmployees.usernameExistsInBravo(username)) {
        results.failed++;
        results.errors.push(
          `Dòng ${rowNumber} (${username}): Tên đăng nhập đã tồn tại trên Bravo`,
        );
        continue;
      }

      // 4. Kiểm tra sự tồn tại của các ID tham chiếu (Foreign Key)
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
      if (positionId) {
        const pos = await this.prisma.position.findUnique({
          where: { id: positionId },
        });
        if (!pos) {
          results.failed++;
          results.errors.push(
            `Dòng ${rowNumber} (${username}): ID Chức danh ${positionId} không tồn tại`,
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

      // 5. Kiểm tra trùng lặp chức danh Trưởng phòng/Lãnh đạo (Giống Form)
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

      // 6. Tạo người dùng
      try {
        const newUser = await this.prisma.user.create({
          data: {
            employeeCode,
            fullName,
            username,
            email,
            passwordHash,
            phone,
            departmentId,
            positionId,
            roleId,
            branchId,
            status: 'active',
            mustChangePassword: true,
          },
        });

        // Auto-sync manager
        await this.syncDepartmentManager(
          newUser.id,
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

  /**
   * Upload or replace the user's personal signature image.
   * Stores the file path in the `signature_image` column of the `users` table.
   */
  async uploadSignature(
    userId: number,
    filePath: string,
    type: 'main' | 'initial' = 'main',
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    await this.prisma.user.update({
      where: { id: userId },
      data:
        type === 'initial'
          ? { signatureImage: filePath }
          : { approvalSignatureImage: filePath },
    });

    return {
      message: 'Tải ảnh chữ ký thành công',
      data:
        type === 'initial'
          ? { signatureImage: filePath }
          : { approvalSignatureImage: filePath, signatureImage: filePath },
    };
  }

  /**
   * Get the current user's signature image URL.
   */
  private resolveSignatureImagePath(raw?: string | null): string | null {
    const rawPath = String(raw || '').trim();
    let signatureImage: string | null = rawPath || null;

    if (
      rawPath &&
      !/^https?:\/\//i.test(rawPath) &&
      !rawPath.startsWith('blob:') &&
      !rawPath.startsWith('data:')
    ) {
      const normalized = rawPath.replace(/^\/+/, '');
      const candidates = normalized.startsWith('uploads/')
        ? [normalized]
        : [`uploads/signatures/${normalized}`, `uploads/${normalized}`];

      const found = candidates.find((rel) =>
        existsSync(join(process.cwd(), rel)),
      );
      if (found) {
        signatureImage = `/${found.replace(/^\/+/, '')}`;
      } else if (!rawPath.startsWith('/')) {
        signatureImage = `/uploads/signatures/${normalized}`;
      }
    }

    return signatureImage;
  }

  async getMySignature(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        signatureImage: true,
        initialSignatureImage: true,
        approvalSignatureImage: true,
      },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    const signatureImage = this.resolveSignatureImagePath(
      user.signatureImage || user.initialSignatureImage,
    );
    const approvalSignatureImage = this.resolveSignatureImagePath(
      user.approvalSignatureImage,
    );

    return {
      message: 'Lấy ảnh chữ ký thành công',
      data: {
        signatureImage,
        approvalSignatureImage,
        initialSignatureImage: signatureImage,
      },
    };
  }

  // ─── Digital Signature Configuration ───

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
    return iv.toString('hex') + ':' + encrypted;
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
    userId: number,
    provider: string,
    username: string,
    password?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const dataToUpdate: any = {
      digitalSignatureProvider: provider,
      digitalSignatureUsername: username,
    };

    if (password) {
      dataToUpdate.digitalSignaturePassword = this.encrypt(password);
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
    });

    return {
      message: 'Cập nhật cấu hình chữ ký số thành công',
      data: { provider, username },
    };
  }

  private parseMisaSignatureImages(raw: unknown): Array<{
    id: string;
    name: string;
    filePath: string;
    certAlias?: string;
  }> {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item: any) => {
        const filePath = String(item?.filePath || '').trim();
        if (!filePath) return null;
        return {
          id: String(item?.id || ''),
          name: String(item?.name || 'Ảnh chữ ký MISA'),
          filePath,
          certAlias: item?.certAlias ? String(item.certAlias) : undefined,
        };
      })
      .filter((x) => !!x && !!x.id) as Array<{
      id: string;
      name: string;
      filePath: string;
      certAlias?: string;
    }>;
  }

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

  async listMisaSignatureImages(userId: number, certAlias?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { misaSignatureImages: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const stored = this.parseMisaSignatureImages(user.misaSignatureImages);
    const certKey = certAlias ? String(certAlias).trim() : '';
    const filtered = certKey
      ? stored.filter((img) => !img.certAlias || img.certAlias === certKey)
      : stored;

    const images = filtered
      .map((img) => {
        const imageBase64 = this.readSignatureFileBase64(img.filePath);
        if (!imageBase64) return null;
        return {
          id: img.id,
          name: img.name,
          certAlias: img.certAlias,
          imageBase64,
          source: 'misa_profile' as const,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);

    return {
      message: 'Lấy danh sách ảnh chữ ký MISA thành công',
      data: images,
    };
  }

  async addMisaSignatureImage(
    userId: number,
    filePath: string,
    name?: string,
    certAlias?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { misaSignatureImages: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const list = this.parseMisaSignatureImages(user.misaSignatureImages);
    const entry = {
      id: `misa-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      name: (name || 'Ảnh chữ ký MISA').trim(),
      filePath,
      ...(certAlias?.trim() ? { certAlias: certAlias.trim() } : {}),
    };
    list.push(entry);

    await this.prisma.user.update({
      where: { id: userId },
      data: { misaSignatureImages: list as any },
    });

    return {
      message: 'Đã thêm ảnh chữ ký MISA',
      data: entry,
    };
  }

  async deleteMisaSignatureImage(userId: number, imageId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { misaSignatureImages: true },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    const list = this.parseMisaSignatureImages(user.misaSignatureImages);
    const next = list.filter((img) => img.id !== imageId);
    if (next.length === list.length) {
      throw new NotFoundException('Không tìm thấy ảnh chữ ký MISA');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { misaSignatureImages: next as any },
    });

    return { message: 'Đã xóa ảnh chữ ký MISA' };
  }

  async getSignatureConfig(userId: number, decryptPassword = false) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        digitalSignatureProvider: true,
        digitalSignatureUsername: true,
        digitalSignaturePassword: true,
      },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');

    let password: string | null = null;
    if (decryptPassword && user.digitalSignaturePassword) {
      try {
        password = this.decrypt(user.digitalSignaturePassword);
      } catch (e) {
        password = null;
      }
    }

    return {
      message: 'Lấy cấu hình chữ ký số thành công',
      data: {
        provider: user.digitalSignatureProvider,
        username: user.digitalSignatureUsername,
        hasPassword: !!user.digitalSignaturePassword,
        ...(decryptPassword && { password }),
      },
    };
  }
}
