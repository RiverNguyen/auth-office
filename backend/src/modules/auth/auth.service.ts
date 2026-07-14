import { parseStringArray } from '../../utils/json-array.util';
import { equalsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { JwtPayload } from '../../core/strategies/jwt.strategy';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { SsoExchangeDto } from './dto/sso-exchange.dto';
import { SyncSupplierOrgDto } from './dto/sync-supplier-org.dto';
import { SystemLogService } from '../system-log/system-log.service';
import { BravoDepartmentService } from '../sync/bravo-department.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { jsonInput } from '../../utils/prisma-json.util';

interface SupplierSsoUser {
  id: number | string;
  username?: string | null;
  email?: string | null;
  type?: string | null;
  status?: string | null;
  language?: string | null;
  must_change_password?: boolean;
  is_two_factor_enabled?: boolean;
  roles?: string[];
  profile?: Record<string, unknown>;
}

interface SupplierSsoVerifyResponse {
  success?: boolean;
  app_code?: string;
  mfa_verified?: boolean;
  verified_at?: string;
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_at?: string;
  refresh_expires_at?: string;
  remember_me?: boolean;
  user?: SupplierSsoUser;
  error_code?: string;
  code?: string;
  message?: string;
}

const SSO_PASSWORD_MESSAGE =
  'Mật khẩu được quản lý bởi Supplier SSO. Vui lòng đổi mật khẩu trên hệ thống đăng nhập tập trung.';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private systemLog: SystemLogService,
    private bravoEmployees: BravoEmployeeService,
    private bravoDepartments: BravoDepartmentService,
    private config: ConfigService,
  ) {}

  private normalizeSupplierRole(role?: string | null): string {
    const raw = String(role || 'EMPLOYEE')
      .trim()
      .toUpperCase();
    return raw.startsWith('ROLE_') ? raw : `ROLE_${raw}`;
  }

  private getProfileString(
    profile: Record<string, unknown> | undefined,
    keys: string[],
  ): string | null {
    if (!profile) return null;
    for (const key of keys) {
      const value = profile[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  }

  /** Clamp SSO profile strings to user_org column limits. */
  private clampDbString(
    value: string | null | undefined,
    max: number,
  ): string | null {
    if (value == null) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
  }

  private normalizeSsoAvatarUrl(value: string | null): string | null {
    if (!value) return null;
    // data: URLs are not usable as stored avatar paths — skip
    if (value.startsWith('data:')) return null;
    return this.clampDbString(value, 2000);
  }

  private getSupplierErrorCode(payload: SupplierSsoVerifyResponse): string {
    return String(payload.error_code || payload.code || '').trim();
  }

  private throwSsoExchangeError(
    statusCode: number,
    supplierPayload?: SupplierSsoVerifyResponse,
  ): never {
    const errorCode = supplierPayload
      ? this.getSupplierErrorCode(supplierPayload)
      : '';
    const messageByCode: Record<string, string> = {
      SSO_CLIENT_INVALID: 'Cấu hình SSO chưa hợp lệ',
      SSO_CLIENT_SECRET_INVALID: 'Cấu hình SSO chưa hợp lệ',
      SSO_CODE_INVALID: 'Mã đăng nhập SSO không hợp lệ',
      SSO_CODE_APP_MISMATCH: 'Mã đăng nhập SSO không đúng ứng dụng',
      SSO_CODE_ALREADY_USED: 'Mã đăng nhập SSO đã được sử dụng',
      SSO_CODE_EXPIRED: 'Mã đăng nhập SSO đã hết hạn',
      SSO_USER_INVALID: 'Tài khoản SSO không khả dụng',
    };

    if (statusCode === 429) {
      throw new HttpException(
        {
          message: 'Bạn thao tác quá nhanh, vui lòng thử lại sau',
          errorCode: errorCode || 'TOO_MANY_REQUESTS',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const isConfigError =
      errorCode === 'SSO_CLIENT_INVALID' ||
      errorCode === 'SSO_CLIENT_SECRET_INVALID';
    const isUserError = errorCode === 'SSO_USER_INVALID';
    const httpStatus =
      isConfigError || isUserError
        ? HttpStatus.FORBIDDEN
        : HttpStatus.UNAUTHORIZED;

    throw new HttpException(
      {
        message:
          messageByCode[errorCode] ||
          supplierPayload?.message ||
          'Đăng nhập SSO không hợp lệ',
        errorCode: errorCode || 'SSO_EXCHANGE_FAILED',
      },
      httpStatus,
    );
  }

  private async loadPermissionsByRoleCode(roleCode: string): Promise<string[]> {
    const role = await this.prisma.role.findFirst({
      where: { code: roleCode, status: 'active' },
      select: { id: true },
    });

    if (role) {
      const rolePerms = await this.prisma.rolePermission.findMany({
        where: { roleId: role.id },
        include: { Permission: { select: { code: true } } },
      });
      return rolePerms.map((rp) => rp.Permission.code);
    }

    if (roleCode === 'ROLE_ADMIN') {
      const permissions = await this.prisma.permission.findMany({
        select: { code: true },
      });
      return permissions.map((permission) => permission.code);
    }

    return [];
  }

  private async resolveDefaultEmployeeRole(branchId: number) {
    const employeeRole = await this.prisma.role.findFirst({
      where: { branchId, code: 'ROLE_EMPLOYEE', status: 'active' },
      select: { id: true, code: true, name: true },
    });
    if (employeeRole) return employeeRole;

    const anyRole = await this.prisma.role.findFirst({
      where: { branchId, status: 'active' },
      select: { id: true, code: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (anyRole) return anyRole;

    const fallback = await this.prisma.role.findFirst({
      where: { status: 'active' },
      select: { id: true, code: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (!fallback) {
      throw new ForbiddenException('Chưa có vai trò mặc định trong hệ thống');
    }
    return fallback;
  }

  private getProfileNumber(
    profile: Record<string, unknown> | undefined,
    keys: string[],
  ): number | null {
    if (!profile) return null;
    for (const key of keys) {
      const value = profile[key];
      const n = Number(value);
      if (Number.isInteger(n) && n > 0) return n;
    }
    return null;
  }

  /** Map Supplier profile (dept_id, row_id_job_position…) → user_org local fields. */
  private async resolveSupplierOrgSyncData(
    profile: Record<string, unknown>,
    branchId: number,
  ): Promise<Record<string, unknown>> {
    const data: Record<string, unknown> = {};

    const deptId = this.getProfileNumber(profile, [
      'dept_id',
      'deptId',
      'department_id',
      'departmentId',
    ]);
    const deptName = this.clampDbString(
      this.getProfileString(profile, [
        'dept_name',
        'department_name',
        'departmentName',
        'deptName',
      ]),
      100,
    );

    if (deptId != null) {
      data.bravoDepartmentIds = jsonInput([deptId]);
      if (!deptName && this.bravoDepartments.isConfigured()) {
        try {
          const dept = await this.bravoDepartments.findById(deptId);
          if (dept?.Name?.trim()) {
            data.bravoDepartmentNames = jsonInput([dept.Name.trim()]);
          }
        } catch {
          // ignore lookup errors
        }
      }
    }
    if (deptName) {
      data.bravoDepartmentNames = jsonInput([deptName]);
    }

    const rowId = this.getProfileString(profile, [
      'row_id_job_position',
      'rowId_JobPosition0',
      'job_position_row_id',
    ]);
    const jobTitleName = this.clampDbString(
      this.getProfileString(profile, [
        'job_position_name',
        'jobPositionName',
        'JobTitleName0',
        'job_title_name',
      ]),
      100,
    );

    if (rowId || jobTitleName) {
      const positionId = await this.resolveLocalPositionIdFromSupplier(
        rowId,
        jobTitleName,
        branchId,
      );
      if (positionId != null) {
        data.positionId = positionId;
        // Có NV gắn → coi chức danh đang dùng là hoạt động (mirror local).
        await this.prisma.position.updateMany({
          where: { id: positionId, status: { not: 'active' } },
          data: { status: 'active' },
        });
      }
      if (jobTitleName) {
        data.bravoJobTitleName = jobTitleName;
      } else if (positionId != null) {
        const pos = await this.prisma.position.findUnique({
          where: { id: positionId },
          select: { name: true },
        });
        if (pos?.name?.trim()) {
          data.bravoJobTitleName = pos.name.trim();
        }
      }
    }

    return data;
  }

  private async resolveLocalPositionIdFromSupplier(
    rowId: string | null,
    jobTitleName: string | null,
    branchId: number,
  ): Promise<number | null> {
    if (rowId) {
      const byRow =
        (await this.prisma.position.findFirst({
          where: { bravoRowId: rowId, branchId },
          select: { id: true },
        })) ??
        (await this.prisma.position.findFirst({
          where: { bravoRowId: rowId },
          select: { id: true },
        }));
      if (byRow) return byRow.id;
    }

    if (jobTitleName) {
      const byName =
        (await this.prisma.position.findFirst({
          where: {
            name: { equals: jobTitleName, mode: 'insensitive' },
            branchId,
          },
          select: { id: true },
        })) ??
        (await this.prisma.position.findFirst({
          where: { name: { equals: jobTitleName, mode: 'insensitive' } },
          select: { id: true },
        }));
      if (byName) return byName.id;
    }

    return null;
  }

  private async resolveDefaultBranchId(): Promise<number> {
    const firstBranch = await this.prisma.branch.findFirst({
      where: { status: 'active' },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return firstBranch?.id ?? 1;
  }

  private async upsertUserOrgFromSso(params: {
    username: string;
    supplierUser: SupplierSsoUser;
    supplierEmail: string | null;
  }) {
    const { username: rawUsername, supplierUser, supplierEmail } = params;
    const username = rawUsername.trim();
    if (!username || username.length > 50) {
      throw new BadRequestException(
        'Username SSO không hợp lệ hoặc vượt quá 50 ký tự',
      );
    }

    const profile = supplierUser.profile ?? {};
    const fullName =
      this.clampDbString(
        this.getProfileString(profile, [
          'fullName',
          'full_name',
          'name',
          'displayName',
          'display_name',
        ]) ||
          supplierUser.username?.trim() ||
          supplierEmail ||
          username,
        100,
      ) || username;
    const email =
      this.clampDbString(
        supplierEmail ||
          `${username.replace(/[^a-zA-Z0-9._-]/g, '_')}@sso.local`,
        100,
      ) || `${username.slice(0, 64)}@sso.local`;
    const phone = this.clampDbString(
      this.getProfileString(profile, [
        'phone',
        'phoneNumber',
        'mobile',
        'tel',
      ]),
      30,
    );
    const displayName = this.clampDbString(
      this.getProfileString(profile, ['displayName', 'display_name']),
      100,
    );
    const avatarUrl = this.normalizeSsoAvatarUrl(
      this.getProfileString(profile, [
        'avatarUrl',
        'avatar_url',
        'avatar',
        'image',
      ]),
    );
    const supplierUserId = Number(supplierUser.id);
    const supplierUserIdValue =
      Number.isInteger(supplierUserId) && supplierUserId > 0
        ? supplierUserId
        : null;

    const userOrgInclude = {
      Role: true,
      Department: true,
      Position: true,
    } as const;

    // Prefer existing org row (case-insensitive username, then Supplier id, then email)
    // so SSO does not try to create a duplicate when Bravo usernames differ only by case
    // or the same person already exists under the migrated email.
    let existing =
      (await this.prisma.userOrg.findFirst({
        where: { username: equalsIns(username) },
        include: userOrgInclude,
      })) ||
      (supplierUserIdValue != null
        ? await this.prisma.userOrg.findUnique({
            where: { supplierUserId: supplierUserIdValue },
            include: userOrgInclude,
          })
        : null) ||
      (await this.prisma.userOrg.findFirst({
        where: { email: equalsIns(email) },
        include: userOrgInclude,
      }));

    if (existing) {
      if (existing.status !== 'active') {
        throw new HttpException(
          {
            message: 'Tài khoản SSO không khả dụng',
            errorCode: 'SSO_USER_INVALID',
          },
          HttpStatus.FORBIDDEN,
        );
      }

      const otherWithEmail = email
        ? await this.prisma.userOrg.findFirst({
            where: {
              email: equalsIns(email),
              NOT: { username: equalsIns(existing.username) },
            },
            select: { username: true },
          })
        : null;

      const otherWithSupplierId =
        supplierUserIdValue != null
          ? await this.prisma.userOrg.findFirst({
              where: {
                supplierUserId: supplierUserIdValue,
                NOT: { username: equalsIns(existing.username) },
              },
              select: { username: true },
            })
          : null;

      const orgSync = await this.resolveSupplierOrgSyncData(
        profile,
        existing.branchId,
      );

      return this.prisma.userOrg.update({
        where: { username: existing.username },
        data: {
          lastLoginAt: new Date(),
          ...(supplierUserIdValue != null && !otherWithSupplierId
            ? { supplierUserId: supplierUserIdValue }
            : {}),
          ...(fullName ? { fullName } : {}),
          ...(email && !otherWithEmail ? { email } : {}),
          ...(phone ? { phone } : {}),
          ...(displayName !== null ? { displayName } : {}),
          ...(avatarUrl ? { avatarUrl } : {}),
          ...orgSync,
        },
        include: userOrgInclude,
      });
    }

    const branchId = await this.resolveDefaultBranchId();
    const role = await this.resolveDefaultEmployeeRole(branchId);
    const orgSync = await this.resolveSupplierOrgSyncData(profile, branchId);

    // Guarantee unique email on create (email is unique in user_org)
    let createEmail = email;
    const emailConflict = await this.prisma.userOrg.findFirst({
      where: { email: equalsIns(createEmail) },
      select: { username: true },
    });
    if (emailConflict) {
      createEmail =
        this.clampDbString(
          `${username.replace(/[^a-zA-Z0-9._-]/g, '_')}@sso.local`,
          100,
        ) || `${username.slice(0, 40)}.${Date.now()}@sso.local`;
    }

    return this.prisma.userOrg.create({
      data: {
        username,
        supplierUserId: supplierUserIdValue,
        branchId,
        fullName,
        email: createEmail,
        phone,
        displayName,
        avatarUrl,
        roleId: role.id,
        status: 'active',
        lastLoginAt: new Date(),
        ...orgSync,
      },
      include: userOrgInclude,
    });
  }

  /** Đồng bộ phòng ban / chức danh từ Supplier /me → user_org (phiên đang mở). */
  async syncSupplierOrg(currentUser: JwtUser, dto: SyncSupplierOrgDto) {
    const username = currentUser.sub || currentUser.username;
    const user = await this.prisma.userOrg.findUnique({
      where: { username },
      select: { branchId: true },
    });
    if (!user) {
      throw new BadRequestException('Người dùng không tồn tại');
    }

    const profile: Record<string, unknown> = {};
    if (dto.dept_id != null) profile.dept_id = dto.dept_id;
    if (dto.dept_name?.trim()) profile.dept_name = dto.dept_name.trim();
    if (dto.row_id_job_position?.trim()) {
      profile.row_id_job_position = dto.row_id_job_position.trim();
    }
    if (dto.job_position_name?.trim()) {
      profile.job_position_name = dto.job_position_name.trim();
    }

    const orgSync = await this.resolveSupplierOrgSyncData(
      profile,
      user.branchId,
    );
    if (Object.keys(orgSync).length === 0) {
      return {
        message: 'Không có dữ liệu phòng ban / chức danh để đồng bộ',
        data: null,
      };
    }

    const updated = await this.prisma.userOrg.update({
      where: { username },
      data: orgSync,
      include: { Role: true, Department: true, Position: true },
    });
    const enriched = await this.enrichProfileUser(
      updated as unknown as Record<string, unknown>,
    );
    return {
      message: 'Đã đồng bộ phòng ban / chức danh từ Supplier',
      data: enriched,
    };
  }

  async ssoExchange(dto: SsoExchangeDto) {
    const verifyUrl = this.config.get<string>('SUPPLIER_SSO_VERIFY_URL');
    const clientId = this.config.get<string>('SSO_CLIENT_ID') || 'boffice';
    const clientSecret = this.config.get<string>('SSO_CLIENT_SECRET');

    if (!verifyUrl || !clientSecret) {
      throw new ForbiddenException('Cấu hình SSO chưa đầy đủ');
    }

    const verifyBody: Record<string, unknown> = {
      code: dto.code,
      client_id: clientId,
      client_secret: clientSecret,
      device_label: dto.device_label?.trim() || 'B-Office Web',
    };
    if (typeof dto.remember_me === 'boolean') {
      verifyBody.remember_me = dto.remember_me;
    }

    let supplierPayload: SupplierSsoVerifyResponse;
    let supplierStatus = HttpStatus.OK;
    try {
      const response = await fetch(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(verifyBody),
      });
      supplierStatus = response.status;
      supplierPayload = (await response.json()) as SupplierSsoVerifyResponse;
    } catch {
      throw new HttpException(
        'Không thể kết nối máy chủ xác thực SSO',
        HttpStatus.BAD_GATEWAY,
      );
    }

    if (
      supplierStatus === HttpStatus.TOO_MANY_REQUESTS ||
      !supplierPayload.success ||
      !supplierPayload.user
    ) {
      this.throwSsoExchangeError(supplierStatus, supplierPayload);
    }

    if (
      supplierPayload.app_code &&
      supplierPayload.app_code.toLowerCase() !== clientId.toLowerCase()
    ) {
      this.throwSsoExchangeError(HttpStatus.UNAUTHORIZED, {
        ...supplierPayload,
        error_code: 'SSO_CODE_APP_MISMATCH',
      });
    }

    if (
      supplierPayload.user.status &&
      supplierPayload.user.status.toLowerCase() !== 'active'
    ) {
      this.throwSsoExchangeError(HttpStatus.FORBIDDEN, {
        ...supplierPayload,
        error_code: 'SSO_USER_INVALID',
      });
    }

    const supplierUser = supplierPayload.user;
    const supplierUsername =
      supplierUser.username?.trim() ||
      this.getProfileString(supplierUser.profile, [
        'username',
        'userName',
        'employeeCode',
      ]);

    if (!supplierUsername) {
      throw new UnauthorizedException(
        'Tài khoản SSO thiếu username — không thể tạo phiên B-Office',
      );
    }

    const supplierEmail =
      supplierUser.email?.trim() ||
      this.getProfileString(supplierUser.profile, ['email', 'mail']);

    const rawPermissions = supplierUser.profile?.permissions;
    let permissions: string[] = Array.isArray(rawPermissions)
      ? rawPermissions.filter(
          (permission): permission is string => typeof permission === 'string',
        )
      : [];

    const localUser = await this.upsertUserOrgFromSso({
      username: supplierUsername,
      supplierUser,
      supplierEmail,
    });

    if (permissions.length === 0) {
      permissions = await this.loadPermissionsByRoleCode(localUser.Role.code);
    }

    const enrichedUser = await this.enrichProfileUser(
      localUser as unknown as Record<string, unknown>,
    );
    const user = {
      id: localUser.username,
      supplierUserId: supplierUser.id,
      username: localUser.username,
      fullName: localUser.fullName,
      email: localUser.email,
      phone: localUser.phone || null,
      displayName: localUser.displayName || null,
      avatarUrl: localUser.avatarUrl || null,
      address: null as string | null,
      birthday: null as string | null,
      gender: null as string | null,
      branchId: localUser.branchId,
      roleCode: localUser.Role.code,
      roleName: localUser.Role.name,
      roles: [localUser.Role.code],
      permissions,
      departmentName: this.resolveDepartmentName(enrichedUser),
      positionName: this.resolvePositionName(enrichedUser),
      mustChangePassword: Boolean(supplierUser.must_change_password),
      type: supplierUser.type ?? null,
      status: localUser.status,
      profile: supplierUser.profile ?? {},
    };

    const payload: JwtPayload = {
      sub: localUser.username,
      username: user.username,
      branchId: user.branchId,
      roleCode: user.roleCode,
      roleId: localUser.roleId,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      roleName: user.roleName,
      roles: user.roles,
      permissions,
      supplierUserId: user.supplierUserId,
      userType: user.type,
      status: user.status,
      departmentName: user.departmentName,
      positionName: user.positionName,
      mustChangePassword: user.mustChangePassword,
    };

    return {
      message: 'Đăng nhập SSO thành công',
      data: {
        accessToken: this.jwtService.sign(payload),
        token_source: 'boffice',
        supplier_access_token: supplierPayload.access_token ?? null,
        supplier_refresh_token: supplierPayload.refresh_token ?? null,
        token_type: supplierPayload.token_type ?? 'Bearer',
        expires_at: supplierPayload.expires_at ?? null,
        refresh_expires_at: supplierPayload.refresh_expires_at ?? null,
        remember_me: Boolean(supplierPayload.remember_me),
        refresh_cookie:
          !supplierPayload.refresh_token && !!supplierPayload.access_token,
        user,
      },
    };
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

  private normalizeStringArray(value: unknown): string[] {
    return parseStringArray(value);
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

  private resolveDepartmentName(user: Record<string, unknown>): string | null {
    const department = user.Department as { name?: string } | null | undefined;
    if (department?.name?.trim()) return department.name.trim();
    const deptNames = this.normalizeStringArray(user.bravoDepartmentNames);
    return deptNames.length > 0 ? deptNames.join(', ') : null;
  }

  private resolvePositionName(user: Record<string, unknown>): string | null {
    const position = user.Position as { name?: string } | null | undefined;
    if (position?.name?.trim()) return position.name.trim();
    const jobTitle =
      typeof user.bravoJobTitleName === 'string'
        ? user.bravoJobTitleName.trim()
        : '';
    return jobTitle || null;
  }

  private async lookupBravoDepartmentNames(ids: number[]): Promise<string[]> {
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

  private async enrichProfileUser(
    user: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let enriched = { ...user };
    const deptIds = this.normalizeBravoDepartmentIds(
      enriched.bravoDepartmentIds,
    );

    if (deptIds.length > 0 && this.bravoDepartments.isConfigured()) {
      try {
        const names = await this.lookupBravoDepartmentNames(deptIds);
        if (names.length > 0) {
          enriched.bravoDepartmentNames = names;
          enriched.Department = { id: deptIds[0], name: names.join(', ') };
        } else {
          enriched = this.attachStoredOrgDisplay(enriched);
        }
      } catch {
        enriched = this.attachStoredOrgDisplay(enriched);
      }
    } else {
      enriched = this.attachStoredOrgDisplay(enriched);
    }

    enriched.bravoDepartmentNames = this.normalizeStringArray(
      enriched.bravoDepartmentNames,
    );
    enriched.bravoDepartmentIds = this.normalizeBravoDepartmentIds(
      enriched.bravoDepartmentIds,
    );

    if (!this.resolvePositionName(enriched)) {
      enriched = this.attachStoredOrgDisplay(enriched);
    }

    const employeeCode =
      typeof enriched.employeeCode === 'string'
        ? enriched.employeeCode.trim()
        : '';
    if (
      deptIds.length === 0 &&
      !this.resolveDepartmentName(enriched) &&
      employeeCode &&
      this.bravoEmployees.isConfigured()
    ) {
      try {
        const rows = await this.bravoEmployees.findEmployeesByCodes([
          employeeCode,
        ]);
        const row = rows[0];
        if (row) {
          const deptName = row.DeptName0?.trim();
          const deptId =
            row.DeptId0 && Number(row.DeptId0) > 0 ? Number(row.DeptId0) : 0;
          if (deptName) {
            enriched.bravoDepartmentNames = [deptName];
            enriched.Department = { id: deptId, name: deptName };
          }
          if (
            !this.resolvePositionName(enriched) &&
            row.JobTitleName0?.trim()
          ) {
            enriched.Position = { id: 0, name: row.JobTitleName0.trim() };
            enriched.bravoJobTitleName = row.JobTitleName0.trim();
          }
        }
      } catch {
        // ignore lookup errors
      }
    }

    if (
      this.bravoEmployees.isConfigured() &&
      (!this.resolveDepartmentName(enriched) ||
        !this.resolvePositionName(enriched))
    ) {
      const username =
        typeof enriched.username === 'string' ? enriched.username : '';
      const email = typeof enriched.email === 'string' ? enriched.email : '';
      try {
        const org = await this.bravoEmployees.findOrgByUsernameOrEmail(
          username,
          email,
        );
        if (org) {
          if (org.departmentName && !this.resolveDepartmentName(enriched)) {
            enriched.bravoDepartmentNames = [org.departmentName];
            enriched.Department = {
              id: org.departmentId ?? 0,
              name: org.departmentName,
            };
            if (org.departmentId) {
              enriched.bravoDepartmentIds = [org.departmentId];
            }
          }
          if (org.positionName && !this.resolvePositionName(enriched)) {
            enriched.Position = { id: 0, name: org.positionName };
            enriched.bravoJobTitleName = org.positionName;
          }
          if (org.employeeCode && !employeeCode) {
            enriched.employeeCode = org.employeeCode;
          }
        }
      } catch {
        // ignore Bravo lookup errors
      }
    }

    enriched.departmentName = this.resolveDepartmentName(enriched);
    enriched.positionName = this.resolvePositionName(enriched);
    if (typeof enriched.username === 'string') {
      enriched.id = enriched.username;
    }

    return enriched;
  }

  async forgotPassword(_dto: ForgotPasswordDto) {
    throw new BadRequestException(SSO_PASSWORD_MESSAGE);
  }

  async resetPassword(_dto: ResetPasswordDto) {
    throw new BadRequestException(SSO_PASSWORD_MESSAGE);
  }

  async verifyOtp(_dto: VerifyOtpDto) {
    throw new BadRequestException(SSO_PASSWORD_MESSAGE);
  }

  async login(_dto: LoginDto, _req: any) {
    throw new ForbiddenException(
      'Đăng nhập mật khẩu cục bộ đã tắt. Vui lòng đăng nhập qua Supplier SSO.',
    );
  }

  async changePassword(_username: string, _dto: ChangePasswordDto) {
    throw new BadRequestException(SSO_PASSWORD_MESSAGE);
  }

  async getMyPermissions(user: JwtPayload): Promise<string[]> {
    if (Array.isArray(user.permissions)) {
      return user.permissions;
    }

    if (!user.roleId) {
      return this.loadPermissionsByRoleCode(user.roleCode);
    }

    const rolePerms = await this.prisma.rolePermission.findMany({
      where: { roleId: user.roleId },
      include: { Permission: { select: { code: true } } },
    });
    return rolePerms.map((rp) => rp.Permission.code);
  }

  async getProfile(currentUser: JwtPayload) {
    const username = currentUser.sub || currentUser.username;
    const user = await this.prisma.userOrg.findUnique({
      where: { username },
      include: {
        Role: true,
        Department: true,
        Position: true,
        Branch: { select: { id: true, name: true, code: true } },
      },
    });
    if (!user) throw new BadRequestException('Người dùng không tồn tại');

    const enriched = await this.enrichProfileUser(
      user as unknown as Record<string, unknown>,
    );
    return { message: 'Lấy thông tin thành công', data: enriched };
  }

  async updateProfile(currentUser: JwtPayload, dto: UpdateProfileDto) {
    const username = currentUser.sub || currentUser.username;
    const name = (dto.fullName ?? dto.displayName)?.trim();
    const updated = await this.prisma.userOrg.update({
      where: { username },
      data: {
        ...(name
          ? {
              fullName: name.slice(0, 100),
              displayName: name.slice(0, 100),
            }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
      },
      include: { Role: true, Department: true, Position: true },
    });
    const enriched = await this.enrichProfileUser(
      updated as unknown as Record<string, unknown>,
    );
    return { message: 'Cập nhật thông tin thành công', data: enriched };
  }
}
