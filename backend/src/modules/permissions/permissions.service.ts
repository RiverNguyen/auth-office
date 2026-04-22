import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { AssignPermissionsDto } from './dto/assign-permissions.dto';

@Injectable()
export class PermissionsService {
  constructor(private prisma: PrismaService) { }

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
}
