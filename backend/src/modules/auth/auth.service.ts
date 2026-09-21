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
import { SupplierUsersRepository } from '../sync/supplier-users.repository';
import { jsonInput } from '../../utils/prisma-json.util';
import type { Request, Response } from 'express';
import {
  BOFFICE_ACCESS_COOKIE,
  BOFFICE_REFRESH_COOKIE,
  BOFFICE_SESSION_COOKIE,
  readCookie,
  setBofficeSessionCookies,
  type BofficeCookieSession,
} from './sso-cookies';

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
    private supplierUsers: SupplierUsersRepository,
    private config: ConfigService,
  ) {}

  private refreshFlight: Promise<BofficeCookieSession> | null = null;

  private isBofficeApp(appCode: string, clientId: string): boolean {
    const norm = (value: string) =>
      value.trim().toLowerCase().replace(/-web$/, '');
    return norm(appCode) === norm(clientId);
  }

  private getSsoClientId(): string {
    return this.config.get<string>('SSO_CLIENT_ID')?.trim() || 'boffice-web';
  }

  private getSsoClientSecret(): string | undefined {
    return (
      this.config.get<string>('SSO_BOFFICE_CLIENT_SECRET')?.trim() ||
      this.config.get<string>('SSO_CLIENT_SECRET')?.trim() ||
      undefined
    );
  }

  private supplierApiBase(): string {
    const explicit = this.config.get<string>('SUPPLIER_API_BASE_URL')?.trim();
    if (explicit) return explicit.replace(/\/$/, '');
    const verifyUrl = this.config.get<string>('SUPPLIER_SSO_VERIFY_URL')?.trim();
    if (verifyUrl) {
      try {
        return new URL(verifyUrl).origin;
      } catch {
        /* ignore malformed URL */
      }
    }
    return (this.config.get<string>('PORTAL_API_URL') || '').replace(/\/$/, '');
  }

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

  /** Clamp SSO profile strings to user_profile column limits. */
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

  /** Map Supplier profile (dept_id, row_id_job_position…) → user_profile local fields. */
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

  /**
   * Ensure E-Office user_roles row exists (username + role only).
   * Identity / dept / signatures stay on Supplier.
   */
  private async ensureUserRole(params: {
    username: string;
    supplierUser: SupplierSsoUser;
  }) {
    const { username: rawUsername, supplierUser } = params;
    const username = rawUsername.trim();
    if (!username || username.length > 50) {
      throw new BadRequestException(
        'Username SSO không hợp lệ hoặc vượt quá 50 ký tự',
      );
    }

    const roleInclude = { Role: true } as const;

    const existing = await this.prisma.userRole.findFirst({
      where: { username: equalsIns(username) },
      include: roleInclude,
    });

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
      return existing;
    }

    const supplierIdNum = Number(supplierUser.id);
    const supplierDb =
      (Number.isInteger(supplierIdNum) && supplierIdNum > 0
        ? await this.supplierUsers.findById(supplierIdNum)
        : null) || (await this.supplierUsers.findByUsername(username));

    const canonicalUsername = supplierDb?.username?.trim() || username;
    const branchId = await this.resolveDefaultBranchId();
    const role = await this.resolveDefaultEmployeeRole(branchId);

    return this.prisma.userRole.create({
      data: {
        username: canonicalUsername,
        roleId: role.id,
        status: 'active',
      },
      include: roleInclude,
    });
  }

  /**
   * Org fields live on Supplier — E-Office no longer persists them on user_profile.
   * Kept for API compatibility; returns current local role profile + echo of DTO.
   */
  async syncSupplierOrg(currentUser: JwtUser, dto: SyncSupplierOrgDto) {
    const username = currentUser.sub || currentUser.username;
    const user = await this.prisma.userRole.findUnique({
      where: { username },
      include: { Role: true },
    });
    if (!user) {
      throw new BadRequestException('Người dùng không tồn tại');
    }

    return {
      message:
        'Phòng ban / chức danh lấy từ Supplier `/me` — không ghi vào user_roles',
      data: {
        ...user,
        dept_id: dto.dept_id ?? null,
        dept_name: dto.dept_name ?? null,
        row_id_job_position: dto.row_id_job_position ?? null,
        job_position_name: dto.job_position_name ?? null,
      },
    };
  }

  async ssoExchange(dto: SsoExchangeDto) {
    const verifyUrl = this.config.get<string>('SUPPLIER_SSO_VERIFY_URL');
    const clientId = this.getSsoClientId();
    const clientSecret = this.getSsoClientSecret();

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
      !this.isBofficeApp(supplierPayload.app_code, clientId)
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

    const localUser = await this.ensureUserRole({
      username: supplierUsername,
      supplierUser,
    });

    if (permissions.length === 0) {
      permissions = await this.loadPermissionsByRoleCode(localUser.Role.code);
    }

    const supplierDb =
      (await this.supplierUsers.findByUsername(localUser.username)) ||
      (Number.isInteger(Number(supplierUser.id))
        ? await this.supplierUsers.findById(Number(supplierUser.id))
        : null);

    const fullName =
      this.getProfileString(supplierUser.profile, [
        'fullName',
        'full_name',
        'name',
        'displayName',
        'display_name',
      ]) ||
      supplierDb?.fullName ||
      supplierUsername;
    const email =
      supplierEmail ||
      supplierDb?.email ||
      this.getProfileString(supplierUser.profile, ['email', 'mail']);
    const phone = this.getProfileString(supplierUser.profile, [
      'phone',
      'phoneNumber',
      'mobile',
      'tel',
    ]);
    const displayName = this.getProfileString(supplierUser.profile, [
      'displayName',
      'display_name',
    ]);
    const avatarUrl = this.normalizeSsoAvatarUrl(
      this.getProfileString(supplierUser.profile, [
        'avatarUrl',
        'avatar_url',
        'avatar',
        'image',
      ]),
    );
    const departmentName =
      this.getProfileString(supplierUser.profile, [
        'dept_name',
        'departmentName',
        'department_name',
      ]) || null;
    const positionName =
      this.getProfileString(supplierUser.profile, [
        'job_position_name',
        'jobPositionName',
        'positionName',
        'position_name',
      ]) || null;

    const enrichedUser = await this.enrichProfileUser({
      ...(localUser as unknown as Record<string, unknown>),
      fullName,
      email,
      phone,
      displayName,
      avatarUrl,
      bravoDepartmentNames: departmentName ? [departmentName] : [],
      bravoJobTitleName: positionName,
    });
    const defaultBranchId = await this.resolveDefaultBranchId();
    const user = {
      id: localUser.username,
      supplierUserId: supplierUser.id,
      username: localUser.username,
      fullName,
      email: email || null,
      phone: phone || null,
      displayName: displayName || null,
      avatarUrl: avatarUrl || null,
      address: null as string | null,
      birthday: null as string | null,
      gender: null as string | null,
      branchId: defaultBranchId,
      roleCode: localUser.Role.code,
      roleName: localUser.Role.name,
      roles: [localUser.Role.code],
      permissions,
      departmentName:
        departmentName || this.resolveDepartmentName(enrichedUser),
      positionName: positionName || this.resolvePositionName(enrichedUser),
      mustChangePassword: Boolean(supplierUser.must_change_password),
      type: supplierUser.type ?? supplierDb?.type ?? null,
      status: localUser.status,
      profile: supplierUser.profile ?? {},
    };

    const payload: JwtPayload = {
      sub: localUser.username,
      username: user.username,
      branchId: defaultBranchId,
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

  userFromOfficePayload(payload: JwtPayload) {
    return {
      id: payload.sub,
      username: payload.username,
      supplierUserId: payload.supplierUserId ?? null,
      fullName: payload.fullName,
      email: payload.email ?? null,
      phone: payload.phone ?? null,
      displayName: payload.displayName ?? null,
      avatarUrl: payload.avatarUrl ?? null,
      branchId: payload.branchId,
      roleCode: payload.roleCode,
      roleName: payload.roleName ?? payload.roleCode,
      roles: payload.roles ?? [payload.roleCode],
      permissions: payload.permissions ?? [],
      departmentName: payload.departmentName ?? null,
      positionName: payload.positionName ?? null,
      mustChangePassword: Boolean(payload.mustChangePassword),
      type: payload.userType ?? null,
      status: payload.status ?? 'active',
    };
  }

  private reissueOfficeToken(payload: JwtPayload): string {
    const raw = payload as JwtPayload & { exp?: number; iat?: number };
    const { exp: _exp, iat: _iat, ...rest } = raw;
    return this.jwtService.sign(rest);
  }

  private unwrapSupplierBody(body: unknown): Record<string, any> {
    if (!body || typeof body !== 'object') return {};
    const record = body as Record<string, any>;
    if (record.data && typeof record.data === 'object') {
      return { ...record, ...record.data };
    }
    return record;
  }

  /**
   * Rotate refresh token. One flight at a time — a rotated token cannot be reused.
   */
  async refreshSsoSession(
    refreshToken: string,
    officePayload?: JwtPayload | null,
  ): Promise<BofficeCookieSession & { user: ReturnType<AuthService['userFromOfficePayload']> }> {
    if (this.refreshFlight) {
      const shared = await this.refreshFlight;
      const user = officePayload
        ? this.userFromOfficePayload(officePayload)
        : this.userFromOfficePayload(
            this.jwtService.decode(shared.officeAccessToken) as JwtPayload,
          );
      return { ...shared, user };
    }

    this.refreshFlight = this.rotateSupplierSession(
      refreshToken,
      officePayload,
    ).finally(() => {
      this.refreshFlight = null;
    });
    const session = await this.refreshFlight;
    const user = this.userFromOfficePayload(
      this.jwtService.decode(session.officeAccessToken) as JwtPayload,
    );
    return { ...session, user };
  }

  private async rotateSupplierSession(
    refreshToken: string,
    officePayload?: JwtPayload | null,
  ): Promise<BofficeCookieSession> {
    const base = this.supplierApiBase();
    if (!base) {
      throw new ForbiddenException('Cấu hình SSO chưa đầy đủ');
    }

    let response: globalThis.Response;
    try {
      response = await fetch(`${base}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } catch {
      throw new HttpException(
        'Không thể kết nối máy chủ xác thực SSO',
        HttpStatus.BAD_GATEWAY,
      );
    }

    const payload = this.unwrapSupplierBody(await response.json().catch(() => ({})));
    const errorCode = String(payload.error_code || payload.code || '');
    if (
      response.status === HttpStatus.FORBIDDEN ||
      errorCode === 'TOKEN_APP_MISMATCH' ||
      errorCode === 'FORBIDDEN'
    ) {
      throw new HttpException(
        {
          message: payload.message || 'Token không thuộc ứng dụng này',
          errorCode: errorCode || 'TOKEN_APP_MISMATCH',
        },
        HttpStatus.FORBIDDEN,
      );
    }
    if (!response.ok || !payload.access_token) {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }

    const accessToken = String(payload.access_token);
    const nextRefresh = payload.refresh_token
      ? String(payload.refresh_token)
      : refreshToken;
    const officeAccessToken = officePayload?.sub
      ? this.reissueOfficeToken(officePayload)
      : await this.officeTokenFromSupplierAccess(accessToken);

    return {
      officeAccessToken,
      supplierAccessToken: accessToken,
      supplierRefreshToken: nextRefresh,
      accessExpiresAt: payload.expires_at ?? null,
      refreshExpiresAt: payload.refresh_expires_at ?? null,
      rememberMe: Boolean(payload.remember_me),
    };
  }

  private async officeTokenFromSupplierAccess(accessToken: string): Promise<string> {
    const base = this.supplierApiBase();
    const response = await fetch(`${base}/api/auth/me`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const payload = this.unwrapSupplierBody(await response.json().catch(() => ({})));
    const supplierUser = (payload.user || payload) as SupplierSsoUser;
    const username = supplierUser.username?.trim();
    if (!response.ok || !username) {
      throw new UnauthorizedException('Không đọc được phiên SSO');
    }
    const localUser = await this.ensureUserRole({ username, supplierUser });
    const branchId = await this.resolveDefaultBranchId();
    const jwtPayload: JwtPayload = {
      sub: localUser.username,
      username: localUser.username,
      branchId,
      roleCode: localUser.Role.code,
      roleId: localUser.roleId,
      fullName: username,
      roleName: localUser.Role.name,
      roles: [localUser.Role.code],
      supplierUserId: supplierUser.id,
      mustChangePassword: Boolean(supplierUser.must_change_password),
    };
    return this.jwtService.sign(jwtPayload);
  }

  /**
   * Raw `bateco_gateway` pair from the incoming Cookie header.
   * Do not decode/re-encode — the hub session id is opaque.
   */
  gatewaySessionCookieHeader(req: Request): string | null {
    const header = req.headers?.cookie;
    const raw = Array.isArray(header) ? header.join('; ') : header;
    if (!raw) return null;
    const pairs = raw
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith('bateco_gateway='));
    return pairs.length ? pairs.join('; ') : null;
  }

  /**
   * Updates hub `last_app` via POST /api/auth/gateway/sso-login.
   * Returns null when the browser did not send the hub session cookie.
   */
  async rememberGatewayApp(
    req: Request,
    appCode: string,
  ): Promise<{ redirect_url: string; setCookies: string[] } | null> {
    const cookie = this.gatewaySessionCookieHeader(req);
    if (!cookie) return null;
    const base = this.supplierApiBase();
    if (!base) return null;
    const normalized = appCode.trim().toLowerCase();
    if (!['portal', 'supplier', 'boffice'].includes(normalized)) {
      throw new BadRequestException('Hệ thống cần chuyển không hợp lệ');
    }

    const upstream = await fetch(`${base}/api/auth/gateway/sso-login`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Cookie: cookie,
      },
      body: JSON.stringify({ app_code: normalized }),
      redirect: 'manual',
    });
    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : [];
    const location = upstream.headers.get('location')?.trim();
    if (location && upstream.status >= 300 && upstream.status < 400) {
      return { redirect_url: location, setCookies };
    }
    const payload = this.unwrapSupplierBody(
      await upstream.json().catch(() => ({})),
    );
    const redirectUrl = String(
      payload.redirect_url || payload.redirectUrl || '',
    ).trim();
    if (!upstream.ok || !redirectUrl) return null;
    return { redirect_url: redirectUrl, setCookies };
  }

  /**
   * Switch the remembered gateway app, then hand the browser a redirect
   * for the new software. Prefer gateway/sso-login when the hub cookie is
   * present — that is what updates the last selected system.
   */
  async switchSsoApp(
    req: Request,
    appCode: string,
  ): Promise<{ redirect_url: string; mode?: string; setCookies: string[] }> {
    const base = this.supplierApiBase();
    if (!base) {
      throw new ForbiddenException('Cấu hình SSO chưa đầy đủ');
    }
    const normalized = appCode.trim().toLowerCase();
    if (!['portal', 'supplier', 'boffice'].includes(normalized)) {
      throw new BadRequestException('Hệ thống cần chuyển không hợp lệ');
    }

    const gatewayCookie = this.gatewaySessionCookieHeader(req);
    const accessToken = readCookie(req, BOFFICE_ACCESS_COOKIE);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (gatewayCookie) {
      headers.Cookie = gatewayCookie;
    }

    const call = async (path: string, withBearer: boolean) => {
      const requestHeaders = { ...headers };
      if (withBearer && accessToken) {
        requestHeaders.Authorization = `Bearer ${accessToken}`;
      }
      return fetch(`${base}${path}`, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify({ app_code: normalized }),
      });
    };

    let upstream: globalThis.Response | null = null;
    if (gatewayCookie) {
      upstream = await call('/api/auth/gateway/sso-login', false);
      if (!upstream.ok) upstream = null;
    }
    if (!upstream) {
      if (!accessToken) {
        throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
      }
      upstream = await call('/api/auth/sso-switch', true);
    }

    const payload = this.unwrapSupplierBody(
      await upstream.json().catch(() => ({})),
    );
    const redirectUrl = String(
      payload.redirect_url || payload.redirectUrl || '',
    ).trim();
    if (!upstream.ok || !redirectUrl) {
      throw new HttpException(
        {
          message:
            payload.message ||
            'Không thể chuyển hệ thống. Vui lòng thử lại.',
          errorCode: payload.error_code || payload.code || 'SSO_SWITCH_FAILED',
        },
        upstream.status >= 400 ? upstream.status : HttpStatus.BAD_GATEWAY,
      );
    }
    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : [];
    return {
      redirect_url: redirectUrl,
      mode: payload.mode ? String(payload.mode) : undefined,
      setCookies,
    };
  }

  async revokeSupplierAccess(accessToken: string | null): Promise<void> {
    if (!accessToken) return;
    const base = this.supplierApiBase();
    if (!base) return;
    try {
      await fetch(`${base}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });
    } catch {
      /* session cookies are cleared regardless */
    }
  }

  async proxySupplierAuth(req: Request, res: Response): Promise<void> {
    const base = this.supplierApiBase();
    if (!base) {
      res.status(HttpStatus.FORBIDDEN).json({
        message: 'Cấu hình SSO chưa đầy đủ',
      });
      return;
    }

    const prefix = '/api/v1/supplier-proxy';
    const original = req.originalUrl || req.url || '/';
    const upstreamPath = original.startsWith(prefix)
      ? original.slice(prefix.length) || '/'
      : original;
    const target = `${base}${upstreamPath.startsWith('/') ? '' : '/'}${upstreamPath}`;
    const pathOnly = upstreamPath.split('?')[0];
    const skipRefresh =
      /\/api\/auth\/(refresh|logout|logout-all|sso\/verify-code)$/i.test(
        pathOnly,
      );

    const contentType = req.headers['content-type'];
    const method = req.method.toUpperCase();
    let rawBody: Buffer | string | undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      if (contentType && String(contentType).includes('application/json')) {
        rawBody = JSON.stringify(req.body ?? {});
      } else {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        if (chunks.length) rawBody = Buffer.concat(chunks);
      }
    }

    const send = async (accessToken: string | null) => {
      const headers: Record<string, string> = {
        Accept: String(req.headers.accept || 'application/json'),
        'Accept-Language': String(req.headers['accept-language'] || 'vi'),
      };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      if (contentType) headers['Content-Type'] = String(contentType);
      const init: RequestInit = { method, headers };
      if (typeof rawBody === 'string') init.body = rawBody;
      else if (rawBody) init.body = new Uint8Array(rawBody);
      return fetch(target, init);
    };

    let accessToken = readCookie(req, BOFFICE_ACCESS_COOKIE);
    let upstream: globalThis.Response;
    try {
      upstream = await send(accessToken);
    } catch {
      res.status(HttpStatus.BAD_GATEWAY).json({
        message: 'Không thể kết nối máy chủ xác thực SSO',
      });
      return;
    }

    if (upstream.status === HttpStatus.UNAUTHORIZED && !skipRefresh) {
      const refreshToken = readCookie(req, BOFFICE_REFRESH_COOKIE);
      const sessionCookie = readCookie(req, BOFFICE_SESSION_COOKIE);
      const officePayload = sessionCookie
        ? (this.jwtService.decode(sessionCookie) as JwtPayload | null)
        : null;
      if (refreshToken) {
        try {
          const rotated = await this.refreshSsoSession(
            refreshToken,
            officePayload,
          );
          setBofficeSessionCookies(res, rotated);
          accessToken = rotated.supplierAccessToken;
          upstream = await send(accessToken);
        } catch (error) {
          if (error instanceof HttpException && error.getStatus() === 403) {
            const body = error.getResponse();
            res.status(403).json(
              typeof body === 'string' ? { message: body } : body,
            );
            return;
          }
        }
      }
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    const responseType = upstream.headers.get('content-type');
    if (responseType) res.setHeader('Content-Type', responseType);
    res.status(upstream.status).send(buffer);
  }

  frontendUrl(): string {
    return (
      this.config.get<string>('FRONTEND_URL')?.trim() || 'http://localhost:3000'
    ).replace(/\/$/, '');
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

    const username =
      typeof enriched.username === 'string' ? enriched.username.trim() : '';
    const currentFullName =
      typeof enriched.fullName === 'string' ? enriched.fullName.trim() : '';
    const fullNameIsUsername =
      !currentFullName ||
      (username &&
        currentFullName.toLowerCase() === username.toLowerCase());
    if (fullNameIsUsername && this.bravoEmployees.isConfigured() && username) {
      try {
        const account =
          await this.bravoEmployees.findUserAccountByUsername(username);
        const code = account?.Ma_CbNv?.trim();
        let bravoName = account?.FullName?.trim() || '';
        if (code) {
          const rows = await this.bravoEmployees.findEmployeesByCodes([code]);
          bravoName = rows[0]?.Name?.trim() || bravoName;
        }
        if (
          bravoName &&
          bravoName.toLowerCase() !== username.toLowerCase()
        ) {
          enriched.fullName = bravoName;
          enriched.displayName = bravoName;
        }
      } catch {
        // ignore Bravo name lookup errors
      }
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
    const user = await this.prisma.userRole.findUnique({
      where: { username },
      include: { Role: true },
    });
    if (!user) throw new BadRequestException('Người dùng không tồn tại');

    const supplier = await this.supplierUsers.findByUsername(username);
    const defaultBranchId =
      currentUser.branchId ?? (await this.resolveDefaultBranchId());
    const enriched = await this.enrichProfileUser({
      ...(user as unknown as Record<string, unknown>),
      branchId: defaultBranchId,
      fullName: supplier?.fullName || currentUser.fullName || username,
      email: supplier?.email || currentUser.email || null,
      phone: currentUser.phone || null,
      displayName: currentUser.displayName || supplier?.fullName || null,
      avatarUrl: currentUser.avatarUrl || null,
      supplierUserId: supplier?.id ?? currentUser.supplierUserId ?? null,
      departmentName: currentUser.departmentName || null,
      positionName: currentUser.positionName || null,
    });
    return { message: 'Lấy thông tin thành công', data: enriched };
  }

  async updateProfile(currentUser: JwtPayload, _dto: UpdateProfileDto) {
    // Profile identity/org edits belong on Supplier — local profile is role-only
    return this.getProfile(currentUser);
  }
}
