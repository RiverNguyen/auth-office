import { parseStringArray } from '../../utils/json-array.util';
import { equalsIns } from '../../utils/prisma-db.util';
import { mergePermissionOverrides } from './permission-overrides.util';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';

export interface SupplierSsoUser {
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
  /** Laravel envelope: { success, data: { ...tokens, user } } */
  data?: SupplierSsoVerifyResponse;
  error?: { code?: string; message?: string };
}

const SSO_PASSWORD_MESSAGE =
  'Mật khẩu được quản lý bởi Supplier SSO. Vui lòng đổi mật khẩu trên hệ thống đăng nhập tập trung.';

type RefreshRotation = {
  access_token: string;
  refresh_token: string | null;
  expires_at: string | null;
  refresh_expires_at: string | null;
  token_type: string;
  remember_me: boolean;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Một refresh token cũ chỉ được gửi lên Auth API một lần. */
  private refreshFlights = new Map<string, Promise<RefreshRotation>>();

  /** access_token Auth vừa xác thực — tránh gọi /me cho mọi request. */
  private accessUserCache = new Map<
    string,
    { user: JwtPayload; exp: number }
  >();

  constructor(
    private prisma: PrismaService,
    private systemLog: SystemLogService,
    private bravoEmployees: BravoEmployeeService,
    private bravoDepartments: BravoDepartmentService,
    private supplierUsers: SupplierUsersRepository,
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
    return String(
      payload.error_code || payload.code || payload.error?.code || '',
    ).trim();
  }

  /** Đọc access/refresh từ Set-Cookie khi Gateway không đưa token vào JSON body. */
  private parseSetCookieTokens(response: Response): {
    access_token?: string;
    refresh_token?: string;
  } {
    const headers = response.headers as Headers & {
      getSetCookie?: () => string[];
    };
    const rawList: string[] =
      typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
    if (rawList.length === 0) {
      const joined = response.headers.get('set-cookie');
      if (joined) {
        rawList.push(...joined.split(/,(?=\s*[^;=]+=)/).map((s) => s.trim()));
      }
    }

    const out: { access_token?: string; refresh_token?: string } = {};
    for (const raw of rawList) {
      const pair = raw.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      let value = pair.slice(eq + 1).trim();
      try {
        value = decodeURIComponent(value);
      } catch {
        /* giữ nguyên */
      }
      if (name === 'access_token' || name === 'supplier_access_token') {
        out.access_token = value;
      }
      if (name === 'refresh_token' || name === 'supplier_refresh_token') {
        out.refresh_token = value;
      }
    }
    return out;
  }

  /**
   * Laravel Auth thường trả { success, data: { access_token, refresh_token, user, ... } }.
   * Gộp flat + nested để không mất refresh_token.
   */
  private normalizeSupplierVerifyPayload(
    raw: SupplierSsoVerifyResponse,
  ): SupplierSsoVerifyResponse {
    const nested = raw?.data && typeof raw.data === 'object' ? raw.data : null;
    const merged: SupplierSsoVerifyResponse = {
      ...nested,
      ...raw,
      access_token: raw.access_token ?? nested?.access_token,
      refresh_token: raw.refresh_token ?? nested?.refresh_token,
      token_type: raw.token_type ?? nested?.token_type,
      expires_at: raw.expires_at ?? nested?.expires_at,
      refresh_expires_at: raw.refresh_expires_at ?? nested?.refresh_expires_at,
      remember_me: raw.remember_me ?? nested?.remember_me,
      app_code: raw.app_code ?? nested?.app_code,
      mfa_verified: raw.mfa_verified ?? nested?.mfa_verified,
      verified_at: raw.verified_at ?? nested?.verified_at,
      user: raw.user ?? nested?.user,
      error_code:
        raw.error_code ||
        raw.code ||
        raw.error?.code ||
        nested?.error_code ||
        nested?.code,
      message: raw.message || raw.error?.message || nested?.message,
      success: raw.success ?? nested?.success,
    };
    delete merged.data;
    delete merged.error;
    return merged;
  }

  private throwSsoExchangeError(
    statusCode: number,
    supplierPayload?: SupplierSsoVerifyResponse,
  ): never {
    const errorCode = supplierPayload
      ? this.getSupplierErrorCode(supplierPayload)
      : '';
    const messageByCode: Record<string, string> = {
      SSO_CLIENT_INVALID:
        'SSO client_id chưa được đăng ký trên Login Gateway (SSO_CLIENT_INVALID)',
      SSO_CLIENT_SECRET_INVALID:
        'SSO client_secret không khớp với Gateway (SSO_CLIENT_SECRET_INVALID)',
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
        // Giúp FE/debug phân biệt client vs secret vs code
        data: errorCode ? { errorCode } : null,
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

  /** Quyền riêng từng người chồng lên quyền vai trò: grant thêm vào, deny gỡ ra. */
  private async applyUserPermissionOverrides(
    username: string,
    permissions: string[],
  ): Promise<string[]> {
    const overrides = await this.prisma.userPermission.findMany({
      where: { username: equalsIns(username) },
      select: { effect: true, Permission: { select: { code: true } } },
    });
    return mergePermissionOverrides(
      permissions,
      overrides.map((o) => ({ effect: o.effect, code: o.Permission.code })),
    );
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

    const matches = await this.prisma.userRole.findMany({
      where: { username: equalsIns(username) },
      include: roleInclude,
      orderBy: { createdAt: 'asc' },
    });

    if (matches.length > 0) {
      const existing = await this.collapseCaseDuplicateRoles(matches);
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
   * user_roles.username là khóa chính phân biệt hoa/thường.
   * Cùng một người có thể có hai dòng (THUYCT và thuyct). Giữ username cũ
   * vì văn bản đã ghi username đó, và lấy vai trò của dòng được sửa gần nhất.
   */
  private async collapseCaseDuplicateRoles<
    T extends {
      username: string;
      roleId: number;
      status: string;
      updatedAt: Date;
      createdAt: Date;
    },
  >(matches: T[]): Promise<T> {
    const canonical = matches[0];
    if (matches.length === 1) return canonical;

    const latest = [...matches].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    )[0];
    const duplicates = matches.filter(
      (row) => row.username !== canonical.username,
    );

    if (
      canonical.roleId !== latest.roleId ||
      canonical.status !== latest.status
    ) {
      await this.prisma.userRole.update({
        where: { username: canonical.username },
        data: { roleId: latest.roleId, status: latest.status },
      });
    }

    await this.prisma.userRole.deleteMany({
      where: { username: { in: duplicates.map((row) => row.username) } },
    });

    const merged = await this.prisma.userRole.findUnique({
      where: { username: canonical.username },
      include: { Role: true },
    });
    return (merged ?? canonical) as T;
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
    const clientId = this.config.get<string>('SSO_CLIENT_ID') || 'boffice-web';
    const appCode = this.config.get<string>('SSO_APP_CODE') || 'boffice';
    // Secret chỉ server-side — hỗ trợ alias SSO_BOFFICE_CLIENT_SECRET theo tài liệu tích hợp
    const clientSecret =
      this.config.get<string>('SSO_CLIENT_SECRET') ||
      this.config.get<string>('SSO_BOFFICE_CLIENT_SECRET');

    if (!verifyUrl || !clientSecret) {
      throw new ForbiddenException('Cấu hình SSO chưa đầy đủ');
    }

    // remember_me đã gắn trên code lúc Gateway cấp. Không gửi từ app.
    const verifyBody: Record<string, unknown> = {
      code: dto.code,
      client_id: clientId,
      client_secret: clientSecret,
      device_label: (dto.device_label?.trim() || 'B-Office Web').slice(0, 100),
    };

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
      const rawJson = (await response.json()) as SupplierSsoVerifyResponse;
      supplierPayload = this.normalizeSupplierVerifyPayload(rawJson);
      // Gateway BFF có thể chỉ set token qua Set-Cookie, không đưa vào JSON
      const cookieTokens = this.parseSetCookieTokens(response);
      if (!supplierPayload.access_token && cookieTokens.access_token) {
        supplierPayload.access_token = cookieTokens.access_token;
      }
      if (!supplierPayload.refresh_token && cookieTokens.refresh_token) {
        supplierPayload.refresh_token = cookieTokens.refresh_token;
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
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

    if (!supplierPayload.access_token) {
      throw new HttpException(
        'Gateway SSO không trả access_token (JSON lẫn Set-Cookie đều trống)',
        HttpStatus.BAD_GATEWAY,
      );
    }

    // refresh_token có thể thiếu nếu Gateway không rotate / remember_me=false —
    // vẫn cho đăng nhập; FE sẽ không gọi /refresh khi thiếu cookie.

    if (
      supplierPayload.app_code &&
      supplierPayload.app_code.toLowerCase() !== appCode.toLowerCase()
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
    permissions = await this.applyUserPermissionOverrides(
      localUser.username,
      permissions,
    );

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

    return {
      message: 'Đăng nhập SSO thành công',
      data: {
        accessToken: supplierPayload.access_token ?? null,
        token_source: 'auth',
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

  /**
   * GET /sso/callback — đổi code SSO, đặt cookie phiên, redirect vào app.
   */
  async handleBrowserSsoCallback(
    req: ExpressRequest,
    res: ExpressResponse,
  ): Promise<void> {
    const code = String(req.query.code ?? '').trim();
    try {
      if (!/^[a-fA-F0-9]{64}$/.test(code)) {
        this.clearAuthCookies(res, req);
        res.redirect(302, this.gatewayLoginUrl('error=sso_failed'));
        return;
      }

      const result = await this.ssoExchange({
        code,
        device_label: 'B-Office Web',
      });
      this.writeAuthCookies(req, res, result.data);
      const roleCode = result.data.user?.roleCode;
      const home =
        roleCode === 'ROLE_ADMIN' ? '/admin/dashboard' : '/dashboard';
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, this.safeAppPath(req.query.redirect, home));
    } catch (error) {
      // Người dùng chỉ thấy ?error=sso_failed → ghi lý do thật để còn lần ra
      this.logger.warn(
        `SSO callback thất bại: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!res.headersSent) {
        this.clearAuthCookies(res, req);
        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, this.gatewayLoginUrl('error=sso_failed'));
      }
    }
  }

  /**
   * POST /api/auth/refresh qua server app.
   * Refresh lấy từ cookie HttpOnly, refresh mới chỉ đọc từ Set-Cookie upstream.
   */
  async refreshSupplierSession(req: ExpressRequest, res: ExpressResponse) {
    const refreshToken = this.readCookie(
      req,
      this.config.get<string>('AUTH_REFRESH_COOKIE_NAME') || 'refresh_token',
    );
    const refreshExpiresAt = this.readCookie(req, 'refresh_expires_at');
    const refreshExpired =
      !!refreshExpiresAt && Date.parse(refreshExpiresAt) <= Date.now();
    if (!refreshToken || refreshExpired) {
      this.clearAuthCookies(res, req);
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }

    let flight = this.refreshFlights.get(refreshToken);
    if (!flight) {
      flight = this.rotateRefreshToken(refreshToken).finally(() => {
        this.refreshFlights.delete(refreshToken);
      });
      this.refreshFlights.set(refreshToken, flight);
    }

    try {
      const rotated = await flight;
      this.writeAuthCookies(req, res, {
        supplier_access_token: rotated.access_token,
        supplier_refresh_token: rotated.refresh_token,
        expires_at: rotated.expires_at,
        refresh_expires_at: rotated.refresh_expires_at,
        remember_me: rotated.remember_me,
      });
      return {
        message: 'Gia hạn phiên thành công',
        data: {
          access_token: rotated.access_token,
          expires_at: rotated.expires_at,
          refresh_expires_at: rotated.refresh_expires_at,
          token_type: rotated.token_type,
        },
      };
    } catch (err) {
      const status = err instanceof HttpException ? err.getStatus() : 401;
      if (
        status === HttpStatus.UNAUTHORIZED ||
        status === HttpStatus.FORBIDDEN
      ) {
        this.clearAuthCookies(res, req);
      }
      if (err instanceof HttpException) throw err;
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }
  }

  /**
   * Bearer gửi lên /api/v1 là access_token của Auth, không phải JWT tự ký.
   * Xác thực bằng GET /api/auth/me rồi gắn vai trò B-Office.
   */
  async authenticateAccessToken(token: string): Promise<JwtPayload> {
    const cached = this.accessUserCache.get(token);
    if (cached && cached.exp > Date.now()) return cached.user;

    const supplierUser = await this.fetchAuthMe(token);
    const user = await this.establishSession(supplierUser);
    this.accessUserCache.set(token, { user, exp: Date.now() + 10_000 });
    return user;
  }

  /** Gắn user Supplier vào RBAC B-Office. Không trả PAT ra ngoài. */
  async establishSession(supplierUser: SupplierSsoUser): Promise<JwtPayload> {
    const username =
      supplierUser.username?.trim() ||
      this.getProfileString(supplierUser.profile, [
        'username',
        'userName',
        'employeeCode',
      ]);
    if (!username) {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    const localUser = await this.ensureUserRole({ username, supplierUser });
    const permissions = await this.applyUserPermissionOverrides(
      localUser.username,
      await this.loadPermissionsByRoleCode(localUser.Role.code),
    );
    const branchId = await this.resolveDefaultBranchId();
    const fullName =
      this.getProfileString(supplierUser.profile, [
        'fullName',
        'full_name',
        'name',
        'displayName',
        'display_name',
      ]) || username;

    return {
      sub: localUser.username,
      username: localUser.username,
      branchId,
      roleCode: localUser.Role.code,
      roleId: localUser.roleId,
      fullName,
      email: supplierUser.email ?? null,
      phone: this.getProfileString(supplierUser.profile, [
        'phone',
        'tel',
        'mobile',
      ]),
      displayName: this.getProfileString(supplierUser.profile, [
        'displayName',
        'display_name',
        'name',
      ]),
      avatarUrl: this.normalizeSsoAvatarUrl(
        this.getProfileString(supplierUser.profile, [
          'avatarUrl',
          'avatar_url',
          'avatar',
          'image',
          'image_url',
        ]),
      ),
      roleName: localUser.Role.name,
      roles: [localUser.Role.code],
      permissions,
      supplierUserId: supplierUser.id,
      userType: supplierUser.type ?? null,
      status: localUser.status,
      departmentName: this.getProfileString(supplierUser.profile, [
        'dept_name',
        'departmentName',
        'department_name',
      ]),
      positionName: this.getProfileString(supplierUser.profile, [
        'job_position_name',
        'jobPositionName',
        'positionName',
      ]),
      mustChangePassword: Boolean(supplierUser.must_change_password),
    };
  }

  private async fetchAuthMe(token: string): Promise<SupplierSsoUser> {
    const base = (
      this.config.get<string>('AUTH_API_BASE_URL') ||
      'https://login.batecoportal.vn/api/auth'
    ).replace(/\/$/, '');

    let response: globalThis.Response;
    try {
      response = await fetch(`${base}/me`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    if (!response.ok) {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    const raw = (await response.json().catch(() => ({}))) as {
      user?: SupplierSsoUser;
      data?: { user?: SupplierSsoUser } | SupplierSsoUser;
    };
    const nested =
      raw.data && typeof raw.data === 'object' && 'user' in raw.data
        ? raw.data.user
        : (raw.data as SupplierSsoUser | undefined);
    const user = raw.user ?? nested;
    if (!user || typeof user !== 'object') {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
    return user;
  }

  readSessionTokens(req: ExpressRequest) {
    const accessName =
      this.config.get<string>('AUTH_ACCESS_COOKIE_NAME') || 'access_token';
    return {
      accessToken: this.readCookie(req, accessName),
      accessExpiresAt: this.readCookie(req, 'supplier_access_expires_at'),
    };
  }

  clearAuthCookies(res: ExpressResponse, req?: ExpressRequest): void {
    const names = [
      this.config.get<string>('AUTH_REFRESH_COOKIE_NAME') || 'refresh_token',
      this.config.get<string>('AUTH_ACCESS_COOKIE_NAME') || 'access_token',
      'eoffice_access_token',
      'supplier_access_token',
      'supplier_access_expires_at',
      'refresh_expires_at',
      'auth_remember_me',
    ];
    const base = this.cookieFlags(req);
    for (const name of names) {
      res.clearCookie(name, {
        path: base.path,
        secure: base.secure,
        sameSite: base.sameSite,
        httpOnly:
          name ===
          (this.config.get<string>('AUTH_REFRESH_COOKIE_NAME') ||
            'refresh_token'),
      });
    }
  }

  private async rotateRefreshToken(
    refreshToken: string,
  ): Promise<RefreshRotation> {
    const base = (
      this.config.get<string>('AUTH_API_BASE_URL') ||
      'https://login.batecoportal.vn/api/auth'
    ).replace(/\/$/, '');

    let response: globalThis.Response;
    try {
      response = await fetch(`${base}/refresh`, {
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

    const raw = (await response
      .json()
      .catch(() => ({}))) as SupplierSsoVerifyResponse;
    const payload = this.normalizeSupplierVerifyPayload(raw);
    const cookies = this.parseSetCookieTokens(response);
    if (!payload.access_token && cookies.access_token) {
      payload.access_token = cookies.access_token;
    }
    const nextRefresh = cookies.refresh_token ?? null;
    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      throw new HttpException(
        'Bạn thao tác quá nhanh, vui lòng thử lại sau',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const message = String(payload.message || '').toLowerCase();

    if (
      response.status === HttpStatus.UNAUTHORIZED ||
      message.includes('refresh reuse') ||
      !payload.access_token
    ) {
      throw new UnauthorizedException(
        message.includes('refresh reuse')
          ? 'refresh reuse'
          : 'Phiên đăng nhập đã hết hạn',
      );
    }

    if (!nextRefresh) {
      throw new UnauthorizedException('Auth API không trả refresh token mới');
    }

    return {
      access_token: payload.access_token,
      refresh_token: nextRefresh,
      expires_at: payload.expires_at ?? null,
      refresh_expires_at: payload.refresh_expires_at ?? null,
      token_type: payload.token_type || 'Bearer',
      remember_me: Boolean(payload.remember_me),
    };
  }

  private writeAuthCookies(
    req: ExpressRequest,
    res: ExpressResponse,
    data: {
      accessToken?: string | null;
      supplier_access_token?: string | null;
      supplier_refresh_token?: string | null;
      expires_at?: string | null;
      refresh_expires_at?: string | null;
      remember_me?: boolean;
    },
  ): void {
    const flags = this.cookieFlags(req);
    const accessFallbackSec = 15 * 60;
    const refreshFallbackSec = data.remember_me
      ? 30 * 24 * 60 * 60
      : 3 * 24 * 60 * 60;
    const accessExpiresAt = this.expiryIso(data.expires_at, accessFallbackSec);
    const refreshExpiresAt = this.expiryIso(
      data.refresh_expires_at,
      refreshFallbackSec,
    );
    const accessMaxAge = this.maxAgeMs(accessExpiresAt, accessFallbackSec);
    const refreshMaxAge = this.maxAgeMs(refreshExpiresAt, refreshFallbackSec);
    if (data.supplier_refresh_token) {
      res.cookie(
        this.config.get<string>('AUTH_REFRESH_COOKIE_NAME') || 'refresh_token',
        data.supplier_refresh_token,
        { ...flags, httpOnly: true, maxAge: refreshMaxAge },
      );
      res.cookie('refresh_expires_at', refreshExpiresAt, {
        ...flags,
        httpOnly: false,
        maxAge: refreshMaxAge,
      });
    }
    if (data.supplier_access_token) {
      res.cookie(
        this.config.get<string>('AUTH_ACCESS_COOKIE_NAME') || 'access_token',
        data.supplier_access_token,
        { ...flags, httpOnly: false, maxAge: accessMaxAge },
      );
    }
    res.clearCookie('eoffice_access_token', {
      path: flags.path,
      secure: flags.secure,
      sameSite: flags.sameSite,
    });
    res.cookie('supplier_access_expires_at', accessExpiresAt, {
      ...flags,
      httpOnly: false,
      maxAge: accessMaxAge,
    });
    res.cookie('auth_remember_me', data.remember_me ? '1' : '0', {
      ...flags,
      httpOnly: false,
      maxAge: refreshMaxAge,
    });
  }

  private cookieFlags(req?: ExpressRequest) {
    const forwarded = String(req?.headers?.['x-forwarded-proto'] ?? '');
    const secure =
      this.config.get<string>('AUTH_COOKIE_SECURE') === 'true' ||
      forwarded.split(',')[0].trim() === 'https';
    const sameSiteRaw = (
      this.config.get<string>('AUTH_COOKIE_SAMESITE') || 'lax'
    ).toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      sameSiteRaw === 'strict' || sameSiteRaw === 'none' ? sameSiteRaw : 'lax';
    return {
      secure,
      sameSite,
      path: this.config.get<string>('AUTH_COOKIE_PATH') || '/',
    };
  }

  private expiryIso(
    iso: string | null | undefined,
    fallbackSeconds: number,
  ): string {
    const ms = iso ? Date.parse(iso) : Number.NaN;
    if (!Number.isNaN(ms) && ms > Date.now()) return new Date(ms).toISOString();
    return new Date(Date.now() + fallbackSeconds * 1000).toISOString();
  }

  private maxAgeMs(
    iso: string | null | undefined,
    fallbackSeconds: number,
  ): number {
    if (!iso) return fallbackSeconds * 1000;
    const ms = Date.parse(iso) - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return fallbackSeconds * 1000;
    return Math.max(60_000, ms);
  }

  private readCookie(req: ExpressRequest, name: string): string | null {
    const header = req.headers.cookie;
    if (!header) return null;
    const parts = header.split(';');
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const key = part.slice(0, eq).trim();
      if (key !== name) continue;
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
    return null;
  }

  private gatewayLoginUrl(query: string): string {
    const base = (
      this.config.get<string>('LOGIN_URL') || 'https://login.batecoportal.vn'
    ).replace(/\/$/, '');
    return `${base}/login?${query}`;
  }

  /** Path tương đối bắt đầu bằng /, không phải // và không phải URL tuyệt đối. */
  private safeAppPath(raw: unknown, home: string): string {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string') return home;
    const path = value.trim();
    if (
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.includes('://') ||
      path.includes('\\')
    ) {
      return home;
    }
    return path;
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
      (username && currentFullName.toLowerCase() === username.toLowerCase());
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
        if (bravoName && bravoName.toLowerCase() !== username.toLowerCase()) {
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
