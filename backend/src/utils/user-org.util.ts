import { PrismaService } from '../prisma/prisma.service';
import { equalsIns } from './prisma-db.util';
import { parseStringArray } from './json-array.util';

function normalizeStringArray(value: unknown): string[] {
  return parseStringArray(value);
}

function userMatchesDepartmentName(
  departmentName: string,
  user: {
    departmentId: number | null;
    bravoDepartmentNames: unknown;
  },
  departmentId: number,
): boolean {
  if (user.departmentId === departmentId) return true;
  const names = normalizeStringArray(user.bravoDepartmentNames);
  return names.some((name) => name === departmentName);
}

/** Phòng ban local của user: ưu tiên departmentId, fallback khớp tên Bravo đã lưu. */
export async function resolveUserDepartmentId(
  prisma: PrismaService,
  userId: number,
): Promise<number | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { departmentId: true, bravoDepartmentNames: true },
  });
  if (!user) return null;
  if (user.departmentId) return user.departmentId;

  const names = normalizeStringArray(user.bravoDepartmentNames);
  if (names.length === 0) return null;

  const dept = await prisma.department.findFirst({
    where: {
      status: 'active',
      OR: names.map((name) => ({ name: equalsIns(name) })),
    },
    select: { id: true },
    orderBy: { sortOrder: 'asc' },
  });
  return dept?.id ?? null;
}

/** Tìm user giữ vai trò trong phòng ban (local id hoặc tên Bravo). */
export async function findUserInDepartmentByRole(
  prisma: PrismaService,
  params: {
    branchId: number;
    roleId: number;
    departmentId: number;
  },
): Promise<number | null> {
  const { branchId, roleId, departmentId } = params;

  const direct = await prisma.user.findFirst({
    where: {
      roleId,
      branchId,
      departmentId,
      status: 'active',
      deletedAt: null,
    },
    select: { id: true },
  });
  if (direct) return direct.id;

  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { name: true },
  });
  if (!dept?.name) return null;

  const candidates = await prisma.user.findMany({
    where: {
      roleId,
      branchId,
      status: 'active',
      deletedAt: null,
    },
    select: { id: true, departmentId: true, bravoDepartmentNames: true },
  });

  const matched = candidates.find((user) =>
    userMatchesDepartmentName(dept.name, user, departmentId),
  );
  return matched?.id ?? null;
}

/** Resolve Trưởng phòng cho phòng ban local (managerId hoặc ROLE_MANAGER khớp PB). */
export async function resolveDepartmentHeadUserId(
  prisma: PrismaService,
  params: { branchId: number; departmentId: number },
): Promise<number | null> {
  const { branchId, departmentId } = params;
  const dept = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { managerId: true, type: true, name: true },
  });
  if (!dept || dept.type === 'board') return null;
  if (dept.managerId) return dept.managerId;

  const managerRole = await prisma.role.findFirst({
    where: { branchId, code: 'ROLE_MANAGER', status: 'active' },
    select: { id: true },
  });
  if (!managerRole || !dept.name) return null;

  return findUserInDepartmentByRole(prisma, {
    branchId,
    roleId: managerRole.id,
    departmentId,
  });
}
