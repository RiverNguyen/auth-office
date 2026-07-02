import { parseStringArray } from '../../utils/json-array.util';
import { equalsIns } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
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
import { SmsService } from '../mailer/sms.service';
import { SystemLogService } from '../system-log/system-log.service';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoDepartmentService } from '../sync/bravo-department.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';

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
    private bravoAccountSync: BravoAccountSyncService,
    private bravoEmployees: BravoEmployeeService,
    private bravoDepartments: BravoDepartmentService,
  ) {}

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
    const deptIds = this.normalizeBravoDepartmentIds(enriched.bravoDepartmentIds);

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
            row.DeptId0 && Number(row.DeptId0) > 0
              ? Number(row.DeptId0)
              : 0;
          if (deptName) {
            enriched.bravoDepartmentNames = [deptName];
            enriched.Department = { id: deptId, name: deptName };
          }
          if (!this.resolvePositionName(enriched) && row.JobTitleName0?.trim()) {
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
      '[E-Office] Mã xác thực khôi phục mật khẩu',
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
    let user = await this.prisma.user.findFirst({
      where: {
        username: equalsIns(username),
        deletedAt: null,
      },
      include: { Role: true, Department: true, Position: true },
    });

    if (!user) {
      try {
        await this.bravoAccountSync.syncAccounts();
      } catch (error) {
        console.error('[AuthService] Bravo sync on login skipped:', error);
      }
      user = await this.prisma.user.findFirst({
        where: {
          username: equalsIns(username),
          deletedAt: null,
        },
        include: { Role: true, Department: true, Position: true },
      });
    }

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

  async getMyPermissions(roleId: number): Promise<string[]> {
    const rolePerms = await this.prisma.rolePermission.findMany({
      where: { roleId },
      include: { Permission: { select: { code: true } } },
    });
    return rolePerms.map((rp) => rp.Permission.code);
  }

  async getProfile(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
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

  async updateProfile(userId: number, dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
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
