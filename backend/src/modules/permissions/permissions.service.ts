import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { AssignPermissionsDto } from './dto/assign-permissions.dto';
import { SetUserPermissionsDto } from './dto/set-user-permissions.dto';
import { equalsIns } from '../../utils/prisma-db.util';

@Injectable()
export class PermissionsService {
  constructor(private prisma: PrismaService) {}

  async getAll() {
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { name: 'asc' }],
    });
    return { message: 'Lấy danh sách quyền hạn thành công', data: permissions };
  }

  async getMatrix(currentUser: JwtUser) {
    const whereRole: any = { status: 'active' };
    if (currentUser.branchId) {
      whereRole.OR = [{ branchId: currentUser.branchId }, { branchId: null }];
    }

    const [roles, permissions] = await Promise.all([
      this.prisma.role.findMany({
        where: whereRole,
        include: {
          RolePermissions: { select: { permissionId: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.permission.findMany({
        orderBy: [{ module: 'asc' }, { name: 'asc' }],
      }),
    ]);

    const matrix = roles.map((role) => ({
      roleId: role.id,
      roleName: role.name,
      roleCode: role.code,
      isSystem: role.isSystem,
      permissionIds: role.RolePermissions.map((rp) => rp.permissionId),
    }));

    return {
      message: 'Lấy ma trận phân quyền thành công',
      data: { permissions, matrix },
    };
  }

  async assign(dto: AssignPermissionsDto) {
    // Atomic: delete all then re-insert
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: dto.roleId } });

      if (dto.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({
            roleId: dto.roleId,
            permissionId,
          })),
        });
      }
    });

    return {
      message: 'Cập nhật phân quyền thành công',
      data: { roleId: dto.roleId, assignedCount: dto.permissionIds.length },
    };
  }

  private async findUserRole(username: string) {
    const user = await this.prisma.userRole.findFirst({
      where: { username: equalsIns(username.trim()), deletedAt: null },
      include: {
        Role: {
          select: {
            id: true,
            name: true,
            code: true,
            RolePermissions: { select: { permissionId: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Người dùng không tồn tại');
    return user;
  }

  /** Quyền của vai trò + quyền riêng (grant/deny) của một người. */
  async getUserPermissions(username: string) {
    const user = await this.findUserRole(username);
    const overrides = await this.prisma.userPermission.findMany({
      where: { username: equalsIns(user.username) },
      select: { permissionId: true, effect: true },
    });
    return {
      message: 'Lấy quyền riêng thành công',
      data: {
        username: user.username,
        role: { id: user.Role.id, name: user.Role.name, code: user.Role.code },
        rolePermissionIds: user.Role.RolePermissions.map(
          (rp) => rp.permissionId,
        ),
        grants: overrides
          .filter((o) => o.effect === 'grant')
          .map((o) => o.permissionId),
        denies: overrides
          .filter((o) => o.effect === 'deny')
          .map((o) => o.permissionId),
      },
    };
  }

  async setUserPermissions(username: string, dto: SetUserPermissionsDto) {
    const grants = [...new Set(dto.grants)];
    const denies = [...new Set(dto.denies)];
    if (grants.some((id) => denies.includes(id))) {
      throw new BadRequestException(
        'Một quyền không thể vừa cho thêm vừa bị chặn',
      );
    }
    const user = await this.findUserRole(username);
    const known = await this.prisma.permission.count({
      where: { id: { in: [...grants, ...denies] } },
    });
    if (known !== grants.length + denies.length) {
      throw new BadRequestException('Có quyền không tồn tại');
    }

    // Atomic: thay toàn bộ quyền riêng, giống assign() của vai trò
    await this.prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({
        where: { username: equalsIns(user.username) },
      });
      const data = [
        ...grants.map((permissionId) => ({ permissionId, effect: 'grant' })),
        ...denies.map((permissionId) => ({ permissionId, effect: 'deny' })),
      ].map((row) => ({ ...row, username: user.username }));
      if (data.length > 0) await tx.userPermission.createMany({ data });
    });

    return {
      message: 'Cập nhật quyền riêng thành công',
      data: { username: user.username, grants, denies },
    };
  }
}
