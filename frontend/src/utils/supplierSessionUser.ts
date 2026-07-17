import { ROLE_CODE_MAP } from "@/services/authService";
import type { User } from "@/types";

type BackendUser = Record<string, any>;

function getNestedValue(source: BackendUser | null | undefined, path: string) {
  if (!source) return undefined;
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, source);
}

function getBackendValue(source: BackendUser, keys: string[]) {
  const supplierProfile =
    source.profile && typeof source.profile === "object"
      ? source.profile
      : null;

  for (const key of keys) {
    const direct = getNestedValue(source, key);
    if (direct !== undefined && direct !== null && direct !== "") return direct;

    const nested = getNestedValue(supplierProfile as BackendUser | null, key);
    if (nested !== undefined && nested !== null && nested !== "") return nested;
  }

  return undefined;
}

function getBackendString(source: BackendUser, keys: string[]) {
  const value = getBackendValue(source, keys);
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return "";
}

export function mapBackendAuthUser(backendUser: BackendUser): User {
  const rawRoleCode =
    backendUser.roleCode || backendUser.roles?.[0] || "ROLE_EMPLOYEE";
  const mappedRole = ROLE_CODE_MAP[rawRoleCode];
  const role =
    mappedRole ||
    (String(rawRoleCode).startsWith("ROLE_")
      ? String(rawRoleCode).substring(5)
      : String(rawRoleCode));
  const profile =
    backendUser.profile && typeof backendUser.profile === "object"
      ? backendUser.profile
      : undefined;
  const fullName =
    getBackendString(backendUser, [
      "fullName",
      "full_name",
      "name",
      "displayName",
      "display_name",
    ]) ||
    backendUser.username ||
    backendUser.email ||
    "";

  const username =
    getBackendString(backendUser, ["username"]) ||
    String(backendUser.id ?? "");

  return {
    // UserOrg PK — prefer username over legacy numeric id
    id: username || String(backendUser.id ?? ""),
    username: username || undefined,
    employeeId:
      getBackendString(backendUser, [
        "employeeCode",
        "employee_code",
        "username",
      ]) || username || String(backendUser.id ?? ""),
    fullName,
    displayName:
      getBackendString(backendUser, ["displayName", "display_name", "name"]) ||
      undefined,
    email: getBackendString(backendUser, ["email", "mail"]),
    phone:
      getBackendString(backendUser, [
        "phone",
        "phoneNumber",
        "mobile",
        "tel",
      ]) || undefined,
    avatar:
      getBackendString(backendUser, [
        "avatarUrl",
        "avatar_url",
        "avatar",
        "image",
      ]) || undefined,
    address: getBackendString(backendUser, ["address"]) || undefined,
    birthday:
      getBackendString(backendUser, ["birthday", "birthDate"]) || undefined,
    gender: getBackendString(backendUser, ["gender"]) || undefined,
    branchId: backendUser.branchId ?? undefined,
    role,
    roleName: backendUser.roleName || role,
    departmentName:
      getBackendString(backendUser, [
        "departmentName",
        "department_name",
        "deptName",
        "Department.name",
      ]) || undefined,
    positionName:
      getBackendString(backendUser, [
        "positionName",
        "position_name",
        "jobTitleName",
        "Position.name",
      ]) || undefined,
    permissions: backendUser.permissions ?? [],
    profile,
    isActive: backendUser.status
      ? String(backendUser.status).toLowerCase() === "active"
      : true,
    mustChangePassword: Boolean(
      backendUser.mustChangePassword ?? backendUser.must_change_password,
    ),
  };
}
