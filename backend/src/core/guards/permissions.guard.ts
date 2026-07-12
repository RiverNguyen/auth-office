import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) return true;

    const { user } = context.switchToHttp().getRequest();
    if (Array.isArray(user?.permissions)) {
      const userPermCodes = new Set(user.permissions);
      const hasPermission = requiredPermissions.some((p) =>
        userPermCodes.has(p),
      );
      if (!hasPermission) {
        throw new ForbiddenException(
          'Bạn không có quyền thực hiện thao tác này (thiếu quyền: ' +
            requiredPermissions.join(', ') +
            ')',
        );
      }
      return true;
    }

    if (!user?.roleId) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }

    const rolePermissions = await this.prisma.rolePermission.findMany({
      where: { roleId: user.roleId },
      include: { Permission: { select: { code: true } } },
    });

    const userPermCodes = new Set(
      rolePermissions.map((rp) => rp.Permission.code),
    );

    const hasPermission = requiredPermissions.some((p) => userPermCodes.has(p));
    if (!hasPermission) {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện thao tác này (thiếu quyền: ' +
          requiredPermissions.join(', ') +
          ')',
      );
    }

    return true;
  }
}
