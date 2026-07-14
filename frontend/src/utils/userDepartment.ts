import { parseStringArray } from "@/utils/parseJsonArray";
import type { BackendUser } from "@/services/userService";
import type { BravoDeptTreeNode, Department } from "@/services/departmentService";

type DeptNameSource = {
  Department?: { id?: number; name?: string } | null;
  departmentId?: number | null;
  departmentName?: string | null;
  bravoDepartmentNames?: string[] | string;
};

export function formatUserDepartmentName(
  user: DeptNameSource | null | undefined,
): string {
  if (!user) return "";
  const deptNames = parseStringArray(user.bravoDepartmentNames);
  if (deptNames.length) {
    return deptNames.join(", ");
  }
  return user.Department?.name?.trim() || user.departmentName?.trim() || "";
}

export function resolveLocalDepartmentByNames(
  names: string[],
  departments: Department[],
): Department | null {
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const exact = departments.find((dep) => dep.name?.trim() === name);
    if (exact) return exact;
  }
  return null;
}

/** Khớp user với phòng ban local (id hoặc tên Bravo/lưu trữ). */
export function resolveUserLocalDepartment(
  user: DeptNameSource | null | undefined,
  departments: Department[],
): Department | null {
  if (!user) return null;

  const depId = user.Department?.id ?? user.departmentId ?? null;
  if (depId != null) {
    const byId = departments.find((dep) => dep.id === depId);
    if (byId) return byId;
  }

  const fromBravo = resolveLocalDepartmentByNames(
    parseStringArray(user.bravoDepartmentNames),
    departments,
  );
  if (fromBravo) return fromBravo;

  const storedName = user.Department?.name?.trim();
  if (storedName) {
    const byStored = departments.find((dep) => dep.name?.trim() === storedName);
    if (byStored) return byStored;
  }

  const jwtName = user.departmentName?.trim();
  if (jwtName) {
    for (const part of jwtName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const byJwt = departments.find((dep) => dep.name?.trim() === part);
      if (byJwt) return byJwt;
    }
  }

  return null;
}

export function resolveNearestParentDepartment(
  department: Department | null | undefined,
  departments: Department[],
): Department | null {
  if (!department?.parentId) return null;
  return departments.find((dep) => dep.id === department.parentId) ?? null;
}

export function formatNearestParentDepartmentName(
  department: Department | null | undefined,
  departments: Department[],
  fallback = "",
): string {
  return resolveNearestParentDepartment(department, departments)?.name || fallback;
}

function findBravoNodeWithParent(
  nodes: BravoDeptTreeNode[],
  id: number,
  parent: BravoDeptTreeNode | null = null,
): { node: BravoDeptTreeNode; parent: BravoDeptTreeNode | null } | null {
  for (const node of nodes) {
    if (node.id === id || node.bravoId === id) return { node, parent };
    const found = findBravoNodeWithParent(node.children ?? [], id, node);
    if (found) return found;
  }
  return null;
}

export function formatNearestParentBravoDepartmentName(
  user: { bravoDepartmentIds?: number[]; bravoDepartmentNames?: string[] } | null | undefined,
  bravoTree: BravoDeptTreeNode[],
): string {
  const ids = (user?.bravoDepartmentIds ?? [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);

  for (const id of ids) {
    const found = findBravoNodeWithParent(bravoTree, id);
    if (found?.parent?.name) return found.parent.name;
  }

  return "";
}

export function userBelongsToDepartment(
  user: BackendUser,
  departmentId: number,
  departments: Department[],
): boolean {
  const localId = user.Department?.id ?? user.departmentId ?? null;
  if (localId != null && localId === departmentId) return true;

  const dept = departments.find((d) => d.id === departmentId);
  if (!dept?.name) return false;
  const target = dept.name.trim().toLowerCase();

  const bravoNames = parseStringArray(user.bravoDepartmentNames)
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean);
  if (bravoNames.includes(target)) return true;

  const legacy = user.Department?.name?.trim().toLowerCase();
  return legacy === target;
}

export function findDepartmentHeadUser(
  users: BackendUser[],
  departments: Department[],
  departmentId: number,
  managerRoleId?: number | null,
): BackendUser | null {
  const dept = departments.find((d) => d.id === departmentId);
  if (!dept) return null;

  if (dept.managerUsername || dept.managerId) {
    const managerKey = String(dept.managerUsername ?? dept.managerId);
    const manager = users.find(
      (u) =>
        u.status === "active" &&
        (String(u.id) === managerKey || String(u.username) === managerKey),
    );
    if (manager) return manager;
  }

  if (!managerRoleId) return null;
  return (
    users.find(
      (u) =>
        u.status === "active" &&
        u.Role?.id === managerRoleId &&
        userBelongsToDepartment(u, departmentId, departments),
    ) ?? null
  );
}
