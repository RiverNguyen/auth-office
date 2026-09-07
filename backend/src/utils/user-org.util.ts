import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { BravoEmployeeService } from '../modules/sync/bravo-employee.service';

/**
 * Department membership is no longer on UserRole (role-only).
 * Resolve via department group membership, else managed department.
 */
export async function resolveUserDepartmentId(
  prisma: PrismaService,
  username: string,
): Promise<number | null> {
  const membership = await prisma.departmentGroupMember.findFirst({
    where: {
      username,
      Group: { status: 'active', Department: { status: 'active' } },
    },
    select: { Group: { select: { departmentId: true } } },
    orderBy: { id: 'asc' },
  });
  if (membership?.Group?.departmentId) return membership.Group.departmentId;

  const managed = await prisma.department.findFirst({
    where: { managerUsername: username, status: 'active' },
    select: { id: true },
    orderBy: { sortOrder: 'asc' },
  });
  return managed?.id ?? null;
}

/** Phòng ban Bravo của user (Supplier deptId hoặc tra cứu HRM). */
export async function resolveUserBravoDepartmentIds(
  bravo: BravoEmployeeService,
  username: string,
  options?: { supplierDeptId?: number | null; email?: string | null },
): Promise<number[]> {
  const normalized = username?.trim();
  if (!normalized) return [];

  const supplierDeptId = options?.supplierDeptId;
  if (supplierDeptId != null && Number(supplierDeptId) > 0) {
    return [Number(supplierDeptId)];
  }

  if (bravo.isConfigured()) {
    const org = await bravo.findOrgByUsernameOrEmail(
      normalized,
      options?.email ?? undefined,
    );
    if (org?.departmentId != null && Number(org.departmentId) > 0) {
      return [Number(org.departmentId)];
    }
  }

  return [];
}

/**
 * Find a user with the given role who belongs to the department
 * via department group membership (or is the department manager).
 */
export async function findUserInDepartmentByRole(
  prisma: PrismaService,
  params: {
    branchId: number;
    roleId: number;
    departmentId: number;
  },
): Promise<string | null> {
  const { roleId, departmentId } = params;

  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { managerUsername: true },
  });
  if (dept?.managerUsername) {
    const manager = await prisma.userRole.findFirst({
      where: {
        username: dept.managerUsername,
        roleId,
        status: 'active',
        deletedAt: null,
      },
      select: { username: true },
    });
    if (manager) return manager.username;
  }

  const memberUsernames = (
    await prisma.departmentGroupMember.findMany({
      where: {
        Group: { departmentId, status: 'active' },
      },
      select: { username: true },
    })
  ).map((m) => m.username);

  if (memberUsernames.length === 0) return null;

  const member = await prisma.userRole.findFirst({
    where: {
      roleId,
      status: 'active',
      deletedAt: null,
      username: { in: memberUsernames },
    },
    select: { username: true },
    orderBy: { username: 'asc' },
  });
  return member?.username ?? null;
}

/** Resolve Trưởng phòng cho phòng ban local. */
export async function resolveDepartmentHeadUsername(
  prisma: PrismaService,
  params: { branchId: number; departmentId: number },
): Promise<string | null> {
  const { branchId, departmentId } = params;
  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { managerUsername: true, type: true },
  });
  if (!dept || dept.type === 'board') return null;
  if (dept.managerUsername) return dept.managerUsername;

  const managerRole = await prisma.role.findFirst({
    where: { branchId, code: 'ROLE_MANAGER', status: 'active' },
    select: { id: true },
  });
  if (!managerRole) return null;

  return findUserInDepartmentByRole(prisma, {
    branchId,
    roleId: managerRole.id,
    departmentId,
  });
}

/** @deprecated Use resolveDepartmentHeadUsername */
export const resolveDepartmentHeadUserId = resolveDepartmentHeadUsername;

/**
 * Resolve an active local user by Position via Bravo
 * (positions.bravoRowId → RowId_JobPosition0 → Ma_CbNv → UserName).
 */
export async function resolveUsernameByPositionId(
  prisma: PrismaService,
  bravo: BravoEmployeeService,
  params: {
    positionId: number;
    branchId: number;
    requiredPermission?: string | null;
  },
): Promise<string | null> {
  if (!bravo.isConfigured()) return null;

  const position = await prisma.position.findUnique({
    where: { id: params.positionId },
    select: { bravoRowId: true },
  });
  const bravoRowId = position?.bravoRowId?.trim();
  if (!bravoRowId) return null;

  const employeeCodes =
    await bravo.findEmployeeCodesByJobPositionRowId(bravoRowId);
  const usernames = await bravo.findUsernamesByEmployeeCodes(employeeCodes);
  if (usernames.length === 0) return null;

  const where: Prisma.UserRoleWhereInput = {
    username: { in: usernames },
    status: 'active',
    deletedAt: null,
  };
  if (params.requiredPermission) {
    where.Role = {
      RolePermissions: {
        some: { Permission: { code: params.requiredPermission } },
      },
    };
  }

  const user = await prisma.userRole.findFirst({
    where,
    select: { username: true },
    orderBy: { username: 'asc' },
  });
  return user?.username ?? null;
}

/** Active local users holding a Bravo job position (for workflow validation). */
export async function findUsersByPositionId(
  prisma: PrismaService,
  bravo: BravoEmployeeService,
  params: {
    positionIds: number[];
    branchId?: number | null;
  },
): Promise<
  Map<
    number,
    Array<{ username: string; fullName: string; permissions: Set<string> }>
  >
> {
  const result = new Map<
    number,
    Array<{ username: string; fullName: string; permissions: Set<string> }>
  >();
  if (!bravo.isConfigured() || params.positionIds.length === 0) return result;

  const positions = await prisma.position.findMany({
    where: { id: { in: params.positionIds } },
    select: { id: true, bravoRowId: true },
  });

  for (const position of positions) {
    const bravoRowId = position.bravoRowId?.trim();
    if (!bravoRowId) {
      result.set(position.id, []);
      continue;
    }

    const employeeCodes =
      await bravo.findEmployeeCodesByJobPositionRowId(bravoRowId);
    const usernames = await bravo.findUsernamesByEmployeeCodes(employeeCodes);
    if (usernames.length === 0) {
      result.set(position.id, []);
      continue;
    }

    const where: Prisma.UserRoleWhereInput = {
      username: { in: usernames },
      status: 'active',
      deletedAt: null,
    };

    const users = await prisma.userRole.findMany({
      where,
      select: {
        username: true,
        Role: {
          select: {
            RolePermissions: {
              select: { Permission: { select: { code: true } } },
            },
          },
        },
      },
    });

    result.set(
      position.id,
      users.map((u) => ({
        username: u.username,
        fullName: u.username,
        permissions: new Set(
          u.Role?.RolePermissions.map((rp) => rp.Permission.code) ?? [],
        ),
      })),
    );
  }

  return result;
}
