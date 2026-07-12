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
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../../core/strategies/jwt.strategy';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { MailerService } from '../mailer/mailer.service';
import { buildSystemEmailSubject } from '../../utils/email-subject.util';
import { SmsService } from '../mailer/sms.service';
import { SystemLogService } from '../system-log/system-log.service';
import { BravoDepartmentService } from '../sync/bravo-department.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';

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
  user?: SupplierSsoUser;
  error_code?: string;
  code?: string;
  message?: string;
}

@Injectable()
export class AuthService {
  private formatVietnamTime(date: Date) {
    const vietnamTime = new Date(date.getTime() + 7 * 60 * 60 * 1000);

    const pad = (value: number) => value.toString().padStart(2, '0');
    const hours = pad(vietnamTime.getUTCHours());
    const minutes = pad(vietnamTime.getUTCMinutes());
    const seconds = pad(vietnamTime.getUTCSeconds());
    const day = pad(vietnamTime.getUTCDate());
    const month = pad(vietnamTime.getUTCMonth() + 1);
    const year = vietnamTime.getUTCFullYear();

    return `${hours}:${minutes}:${seconds} ${day}/${month}/${year}`;
  }
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private systemLog: SystemLogService,
    private mailer: MailerService,
    private sms: SmsService,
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

  private buildSsoUserResponse(
    supplierUser: SupplierSsoUser,
    permissions: string[],
  ) {
    const profile = supplierUser.profile ?? {};
    const primaryRole = this.normalizeSupplierRole(supplierUser.roles?.[0]);
    const normalizedRoles = (
      supplierUser.roles?.length ? supplierUser.roles : [primaryRole]
    ).map((role) => this.normalizeSupplierRole(role));
    const supplierId = Number(supplierUser.id);

    if (!Number.isInteger(supplierId) || supplierId <= 0) {
      throw new UnauthorizedException('Thông tin tài khoản SSO không hợp lệ');
    }

    const username =
      supplierUser.username?.trim() ||
      this.getProfileString(profile, [
        'username',
        'userName',
        'employeeCode',
      ]) ||
      String(supplierUser.id);
    const fullName =
      this.getProfileString(profile, [
        'fullName',
        'full_name',
        'name',
        'displayName',
        'display_name',
      ]) ||
      supplierUser.username?.trim() ||
      supplierUser.email?.trim() ||
      username;
    const email =
      supplierUser.email?.trim() ||
      this.getProfileString(profile, ['email', 'mail']);
    const phone = this.getProfileString(profile, [
      'phone',
      'phoneNumber',
      'mobile',
      'tel',
    ]);
    const departmentName = this.getProfileString(profile, [
      'departmentName',
      'department_name',
      'deptName',
      'DeptName0',
    ]);
    const positionName = this.getProfileString(profile, [
      'positionName',
      'position_name',
      'jobTitleName',
      'JobTitleName0',
    ]);
    const roleName = primaryRole.replace(/^ROLE_/, '');
    const avatarUrl = this.getProfileString(profile, [
      'avatarUrl',
      'avatar_url',
      'avatar',
      'image',
    ]);

    return {
      id: supplierId,
      supplierUserId: supplierUser.id,
      username,
      fullName,
      email: email ?? '',
      phone,
      displayName:
        this.getProfileString(profile, ['displayName', 'display_name']) ?? null,
      avatarUrl: avatarUrl || null,
      address: this.getProfileString(profile, ['address']) || null,
      birthday:
        this.getProfileString(profile, ['birthday', 'birthDate']) || null,
      gender: this.getProfileString(profile, ['gender']) || null,
      branchId: null,
      roleCode: primaryRole,
      roleName,
      roles: normalizedRoles,
      permissions,
      departmentName,
      positionName,
      mustChangePassword: Boolean(supplierUser.must_change_password),
      type: supplierUser.type ?? null,
      status: supplierUser.status ?? null,
      profile,
    };
  }

  async ssoExchange(code: string) {
    const verifyUrl = this.config.get<string>('SUPPLIER_SSO_VERIFY_URL');
    const clientId = this.config.get<string>('SSO_CLIENT_ID') || 'boffice';
    const clientSecret = this.config.get<string>('SSO_CLIENT_SECRET');

    if (!verifyUrl || !clientSecret) {
      throw new ForbiddenException('Cấu hình SSO chưa đầy đủ');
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
        body: JSON.stringify({
          code,
          client_id: clientId,
          client_secret: clientSecret,
        }),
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

    const rawPermissions = supplierPayload.user.profile?.permissions;
    const permissions: string[] = Array.isArray(rawPermissions)
      ? rawPermissions.filter(
          (permission): permission is string => typeof permission === 'string',
        )
      : [];
    const user = this.buildSsoUserResponse(supplierPayload.user, permissions);
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      branchId: user.branchId,
      roleCode: user.roleCode,
      roleId: null,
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

    // Luôn ưu tiên tên phòng ban theo bravoDepartmentIds hiện tại, không dùng label cũ.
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

    return enriched;
  }

  private async loadLoginPolicy(branchId: number | null) {
    const keys = ['maxLoginAttempts', 'lockDuration'];
    const globalRows = await this.prisma.systemSetting.findMany({
      where: {
        group: 'general',
        branchId: null,
        key: { in: keys },
      },
    });

    const branchRows = branchId
      ? await this.prisma.systemSetting.findMany({
          where: {
            group: 'general',
            branchId,
            key: { in: keys },
          },
        })
      : [];

    const settings: { maxLoginAttempts: number; lockDuration: number } = {
      maxLoginAttempts: 5,
      lockDuration: 30,
    };

    for (const row of globalRows) {
      if (row.key === 'maxLoginAttempts' && row.value) {
        settings.maxLoginAttempts =
          Number(row.value) || settings.maxLoginAttempts;
      }
      if (row.key === 'lockDuration' && row.value) {
        settings.lockDuration = Number(row.value) || settings.lockDuration;
      }
    }

    for (const row of branchRows) {
      if (row.key === 'maxLoginAttempts' && row.value) {
        settings.maxLoginAttempts =
          Number(row.value) || settings.maxLoginAttempts;
      }
      if (row.key === 'lockDuration' && row.value) {
        settings.lockDuration = Number(row.value) || settings.lockDuration;
      }
    }

    if (settings.maxLoginAttempts < 1) {
      settings.maxLoginAttempts = 5;
    }
    if (settings.lockDuration < 1) {
      settings.lockDuration = 30;
    }

    return settings;
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
    });
    if (!user) {
      throw new BadRequestException('Email không tồn tại trong hệ thống');
    }

    // Tắt tất cả OTP chưa dùng trước đó để chỉ giữ OTP mới nhất có hiệu lực
    await this.prisma.passwordReset.updateMany({
      where: {
        email: user.email,
        isUsed: false,
        expiresAt: { gt: new Date() },
      },
      data: { isUsed: true },
    });

    // Tạo OTP 6 số
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // Hết hạn sau 5 phút

    // Lưu vào DB
    await this.prisma.passwordReset.create({
      data: {
        email: user.email,
        otp,
        expiresAt,
      },
    });

    const message = `Mã xác thực khôi phục mật khẩu E-Office của bạn là: ${otp}. Mã này có hiệu lực trong 15 phút.`;

    // Gửi Email
    await this.mailer.sendMail(
      user.email,
      buildSystemEmailSubject('E-OFFICE', 'Mã xác thực khôi phục mật khẩu'),
      `<h3>Khôi phục mật khẩu</h3><p>${message}</p>`,
      user.branchId,
    );

    // Gửi SMS nếu người dùng có SĐT
    if (user.phone) {
      await this.sms.sendSms(user.phone, message, user.branchId);
    }

    return {
      message: 'Mã xác thực đã được gửi qua Email và SMS (nếu có)',
      data: null,
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const resetEntry = await this.prisma.passwordReset.findFirst({
      where: {
        email: dto.email,
        otp: dto.otp,
        isUsed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!resetEntry) {
      throw new BadRequestException('Mã xác thực không đúng hoặc đã hết hạn');
    }

    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
    });
    if (!user) throw new BadRequestException('Người dùng không tồn tại');

    const hashed = await bcrypt.hash(dto.newPassword, 10);

    // Cập nhật mật khẩu và đánh dấu đã dùng mã
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: hashed, failedLoginCount: 0, lockedUntil: null },
      }),
      this.prisma.passwordReset.update({
        where: { id: resetEntry.id },
        data: { isUsed: true },
      }),
      this.prisma.passwordHistory.create({
        data: {
          branchId: user.branchId,
          userId: user.id,
          passwordHash: user.passwordHash,
        },
      }),
    ]);

    return { message: 'Đặt lại mật khẩu thành công', data: null };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const resetEntry = await this.prisma.passwordReset.findFirst({
      where: {
        email: dto.email,
        otp: dto.otp,
        isUsed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!resetEntry) {
      throw new BadRequestException('Mã xác thực không đúng hoặc đã hết hạn');
    }

    return { message: 'Mã xác thực hợp lệ', data: null };
  }

  async login(dto: LoginDto, req: any) {
    const username = dto.username.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        username: equalsIns(username),
        deletedAt: null,
      },
      include: { Role: true, Department: true, Position: true },
    });

    if (!user) {
      throw new BadRequestException('Tài khoản không tồn tại');
    }

    const bravoLoginAllowed =
      await this.bravoEmployees.isUsernameLoginAllowedInBravo(user.username);
    if (bravoLoginAllowed === false) {
      throw new ForbiddenException(
        'Tài khoản đã ngừng hoạt động trên Bravo. Vui lòng liên hệ quản trị viên',
      );
    }

    const now = new Date();
    const accountIsExpiredLock = user.lockedUntil && user.lockedUntil <= now;

    // Check account locked by time
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new ForbiddenException({
        message: `Tài khoản bị khóa tạm thời. Vui lòng thử lại sau ${this.formatVietnamTime(
          user.lockedUntil,
        )}`,
        lockedUntil: user.lockedUntil.toISOString(),
      });
    }

    if (user.status !== 'active') {
      throw new ForbiddenException(
        'Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên',
      );
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      const { maxLoginAttempts, lockDuration } = await this.loadLoginPolicy(
        user.branchId ?? null,
      );
      const currentFailCount = accountIsExpiredLock ? 0 : user.failedLoginCount;
      const failCount = currentFailCount + 1;
      const updateData: {
        failedLoginCount: number;
        lockedUntil?: Date | null;
      } = {
        failedLoginCount: failCount,
      };
      if (accountIsExpiredLock) {
        updateData.lockedUntil = null;
      }

      let errorMessage = `Tên đăng nhập hoặc mật khẩu không đúng.`;
      const safeFails = 2;
      const effectiveFailCount = Math.max(0, failCount - safeFails);
      const attemptsLeft = maxLoginAttempts - effectiveFailCount;

      if (effectiveFailCount >= maxLoginAttempts) {
        updateData.lockedUntil = new Date(
          Date.now() + lockDuration * 60 * 1000,
        );
        errorMessage = `Tên đăng nhập hoặc mật khẩu không đúng. Tài khoản sẽ bị khóa tạm thời ${lockDuration} phút do quá nhiều lần thử sai.`;
      } else if (effectiveFailCount >= 1) {
        errorMessage = `Tên đăng nhập hoặc mật khẩu không đúng. Còn ${attemptsLeft} lần thử trước khi tài khoản bị khóa.`;
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: updateData,
      });
      throw new UnauthorizedException({
        message: errorMessage,
        lockedUntil: updateData.lockedUntil?.toISOString(),
      });
    }

    // Reset failed count on successful login
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      branchId: user.branchId,
      roleCode: user.Role.code,
      roleId: user.roleId,
      fullName: user.fullName,
    };

    const accessToken = this.jwtService.sign(payload);

    const ip =
      req?.ip ||
      req?.headers?.['x-forwarded-for'] ||
      req?.socket?.remoteAddress ||
      '0.0.0.0';
    const method = req?.method || 'POST';
    const url = req?.originalUrl || req?.url || '/api/v1/auth/login';
    const userAgent = req?.headers?.['user-agent'] as string | undefined;

    // Ghi log đăng nhập (không chặn nếu lỗi ghi log)
    void this.systemLog
      .createLog({
        userId: user.id,
        branchId: user.branchId ?? undefined,
        action: 'LOGIN_SUCCESS',
        module: 'auth',
        description: 'Đăng nhập hệ thống thành công',
        severity: 'info',
        ipAddress: typeof ip === 'string' ? ip : String(ip),
        requestMethod: method,
        requestUrl: url,
        userAgent,
      })
      .catch(() => undefined);

    const enrichedUser = await this.enrichProfileUser(
      user as unknown as Record<string, unknown>,
    );

    return {
      message: 'Đăng nhập thành công',
      data: {
        accessToken,
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone || null,
          displayName: user.displayName || null,
          avatarUrl: user.avatarUrl || null,
          branchId: user.branchId,
          roleCode: user.Role.code,
          roleName: user.Role.name,
          departmentName: this.resolveDepartmentName(enrichedUser),
          positionName: this.resolvePositionName(enrichedUser),
          mustChangePassword: user.mustChangePassword,
        },
      },
    };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Người dùng không tồn tại');

    const isValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!isValid) throw new BadRequestException('Mật khẩu hiện tại không đúng');

    const hashed = await bcrypt.hash(dto.newPassword, 10);

    // Save old password to history
    await this.prisma.passwordHistory.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        passwordHash: user.passwordHash,
      },
    });

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashed, mustChangePassword: false },
    });

    return { message: 'Đổi mật khẩu thành công', data: null };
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
    if (!currentUser.roleId) {
      return {
        message: 'Lấy thông tin thành công',
        data: {
          id: currentUser.sub,
          supplierUserId: currentUser.supplierUserId,
          username: currentUser.username,
          fullName: currentUser.fullName,
          email: currentUser.email ?? '',
          phone: currentUser.phone ?? null,
          displayName: currentUser.displayName ?? null,
          avatarUrl: currentUser.avatarUrl ?? null,
          branchId: currentUser.branchId,
          roleCode: currentUser.roleCode,
          roleName:
            currentUser.roleName ?? currentUser.roleCode.replace(/^ROLE_/, ''),
          roles: currentUser.roles ?? [currentUser.roleCode],
          permissions: currentUser.permissions ?? [],
          departmentName: currentUser.departmentName ?? null,
          positionName: currentUser.positionName ?? null,
          mustChangePassword: Boolean(currentUser.mustChangePassword),
          type: currentUser.userType ?? null,
          status: currentUser.status ?? null,
        },
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: currentUser.sub },
      include: {
        Role: true,
        Department: true,
        Position: true,
        Branch: { select: { id: true, name: true, code: true } },
      },
    });
    if (!user) throw new BadRequestException('Người dùng không tồn tại');

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safeUser } = user;
    const enriched = await this.enrichProfileUser(
      safeUser as unknown as Record<string, unknown>,
    );
    return { message: 'Lấy thông tin thành công', data: enriched };
  }

  async updateProfile(currentUser: JwtPayload, dto: UpdateProfileDto) {
    if (!currentUser.roleId) {
      return {
        message: 'Cập nhật thông tin thành công',
        data: {
          id: currentUser.sub,
          supplierUserId: currentUser.supplierUserId,
          username: currentUser.username,
          fullName: currentUser.fullName,
          email: currentUser.email ?? '',
          phone: dto.phone ?? currentUser.phone ?? null,
          displayName: dto.displayName ?? currentUser.displayName ?? null,
          avatarUrl: dto.avatarUrl ?? currentUser.avatarUrl ?? null,
          branchId: currentUser.branchId,
          roleCode: currentUser.roleCode,
          roleName:
            currentUser.roleName ?? currentUser.roleCode.replace(/^ROLE_/, ''),
          roles: currentUser.roles ?? [currentUser.roleCode],
          permissions: currentUser.permissions ?? [],
          departmentName: currentUser.departmentName ?? null,
          positionName: currentUser.positionName ?? null,
          mustChangePassword: Boolean(currentUser.mustChangePassword),
          type: currentUser.userType ?? null,
          status: currentUser.status ?? null,
        },
      };
    }

    const updated = await this.prisma.user.update({
      where: { id: currentUser.sub },
      data: {
        displayName: dto.displayName,
        phone: dto.phone,
        avatarUrl: dto.avatarUrl,
      },
      include: { Role: true, Department: true, Position: true },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { passwordHash, ...safeUser } = updated;
    const enriched = await this.enrichProfileUser(
      safeUser as unknown as Record<string, unknown>,
    );
    return { message: 'Cập nhật thông tin thành công', data: enriched };
  }
}
