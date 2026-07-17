import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateRoleDto } from './dto/create-role.dto';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  async findAll(currentUser: JwtUser) {
    const where: any = { status: 'active' };
    if (currentUser.branchId) {
      where.OR = [{ branchId: currentUser.branchId }, { branchId: null }];
    }

    const roles = await this.prisma.role.findMany({
      where,
      include: {
        _count: { select: { UserRoles: true, RolePermissions: true } },
      },
      orderBy: { name: 'asc' },
    });
    return { message: 'Lấy danh sách vai trò thành công', data: roles };
  }

  async findOne(id: number) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        RolePermissions: {
          include: { Permission: true },
        },
        _count: { select: { UserRoles: true } },
      },
    });
    if (!role) throw new NotFoundException('Vai trò không tồn tại');
    return { message: 'Lấy thông tin vai trò thành công', data: role };
  }

  async create(dto: CreateRoleDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;

    const existing = await this.prisma.role.findFirst({
      where: { branchId, code: dto.code },
    });
    if (existing)
      throw new BadRequestException(`Mã vai trò '${dto.code}' đã tồn tại`);

    const role = await this.prisma.role.create({
      data: {
        branchId,
        name: dto.name,
        code: dto.code,
        description: dto.description,
        isSystem: dto.isSystem ?? false,
      },
    });
    return { message: 'Tạo vai trò thành công', data: role };
  }

  async update(id: number, dto: CreateRoleDto) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Vai trò không tồn tại');
    if (role.isSystem)
      throw new BadRequestException('Không thể chỉnh sửa vai trò hệ thống');

    const updated = await this.prisma.role.update({
      where: { id },
      data: { name: dto.name, description: dto.description },
    });
    return { message: 'Cập nhật vai trò thành công', data: updated };
  }

  async remove(id: number) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { UserRoles: true } } },
    });
    if (!role) throw new NotFoundException('Vai trò không tồn tại');
    if (role.isSystem)
      throw new BadRequestException('Không thể xóa vai trò hệ thống');
    if (role._count.UserRoles > 0) {
      throw new BadRequestException(
        `Vẫn còn ${role._count.UserRoles} người dùng đang dùng vai trò này`,
      );
    }

    await this.prisma.role.delete({ where: { id } });
    return { message: 'Xóa vai trò thành công', data: null };
  }
}
