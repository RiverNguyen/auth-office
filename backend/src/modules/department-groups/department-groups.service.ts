import { createManySkipDuplicates } from '../../utils/prisma-db.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { UpsertDepartmentGroupDto } from './dto/upsert-department-group.dto';

@Injectable()
export class DepartmentGroupsService {
  constructor(private prisma: PrismaService) {}

  private async validateGroupMembers(
    tx: Prisma.TransactionClient,
    branchId: number,
    memberIds: number[],
  ) {
    if (!memberIds.length) return [];

    const users = await tx.user.findMany({
      where: {
        id: { in: memberIds },
        branchId,
        status: 'active',
        deletedAt: null,
        Role: { code: 'ROLE_EMPLOYEE' },
      },
      select: { id: true },
    });

    if (users.length !== memberIds.length) {
      throw new BadRequestException(
        'Thành viên nhóm chỉ cho phép ROLE_EMPLOYEE',
      );
    }

    return users;
  }

  async findAll(currentUser: JwtUser, departmentId?: number) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const where: any = { branchId, status: 'active' };
    if (departmentId) where.departmentId = departmentId;

    const groups = await this.prisma.departmentGroup.findMany({
      where,
      include: {
        Department: { select: { id: true, name: true, code: true } },
        Members: {
          include: {
            User: {
              select: {
                id: true,
                fullName: true,
                username: true,
                avatarUrl: true,
                roleId: true,
              },
            },
          },
          orderBy: { id: 'asc' },
        },
        _count: { select: { Members: true } },
      },
      orderBy: [{ departmentId: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
    });

    return { message: 'Lấy danh sách nhóm thành công', data: groups };
  }

  async findOne(currentUser: JwtUser, id: number) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const group = await this.prisma.departmentGroup.findFirst({
      where: { id, branchId, status: 'active' },
      include: {
        Department: { select: { id: true, name: true, code: true } },
        Members: {
          include: {
            User: {
              select: {
                id: true,
                fullName: true,
                username: true,
                avatarUrl: true,
                roleId: true,
              },
            },
          },
        },
        _count: { select: { Members: true } },
      },
    });
    if (!group) throw new NotFoundException('Nhóm không tồn tại');
    return { message: 'Lấy thông tin nhóm thành công', data: group };
  }

  async create(currentUser: JwtUser, dto: UpsertDepartmentGroupDto) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const dept = await this.prisma.department.findFirst({
      where: { id: dto.departmentId, branchId, status: 'active' },
      select: { id: true, branchId: true },
    });
    if (!dept) throw new BadRequestException('Phòng ban không hợp lệ');

    const existing = await this.prisma.departmentGroup.findFirst({
      where: { branchId, OR: [{ code: dto.code }, { name: dto.name }] },
      select: { id: true },
    });
    if (existing)
      throw new BadRequestException(
        'Mã hoặc tên nhóm đã tồn tại trong chi nhánh',
      );

    const created = await this.prisma.$transaction(async (tx) => {
      const g = await tx.departmentGroup.create({
        data: {
          branchId,
          departmentId: dto.departmentId,
          code: dto.code,
          name: dto.name,
          tone: dto.tone ?? 'mustard',
          status: dto.status ?? 'active',
          sortOrder: dto.sortOrder ?? 0,
        },
      });

      const memberIds = (dto.memberUserIds ?? []).filter(Boolean);
      if (memberIds.length) {
        const users = await this.validateGroupMembers(tx, branchId, memberIds);
        await tx.departmentGroupMember.createMany({
          data: users.map((u) => ({ groupId: g.id, userId: u.id })),
          ...createManySkipDuplicates(),
        } as any);
      }

      return tx.departmentGroup.findUnique({
        where: { id: g.id },
        include: {
          Department: { select: { id: true, name: true, code: true } },
          Members: {
            include: {
              User: {
                select: {
                  id: true,
                  fullName: true,
                  username: true,
                  avatarUrl: true,
                  roleId: true,
                },
              },
            },
          },
          _count: { select: { Members: true } },
        },
      });
    });

    return { message: 'Tạo nhóm thành công', data: created };
  }

  async update(
    currentUser: JwtUser,
    id: number,
    dto: UpsertDepartmentGroupDto,
  ) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const group = await this.prisma.departmentGroup.findFirst({
      where: { id, branchId, status: 'active' },
      select: { id: true },
    });
    if (!group) throw new NotFoundException('Nhóm không tồn tại');

    const dept = await this.prisma.department.findFirst({
      where: { id: dto.departmentId, branchId, status: 'active' },
      select: { id: true },
    });
    if (!dept) throw new BadRequestException('Phòng ban không hợp lệ');

    const conflict = await this.prisma.departmentGroup.findFirst({
      where: {
        branchId,
        id: { not: id },
        OR: [{ code: dto.code }, { name: dto.name }],
      },
      select: { id: true },
    });
    if (conflict)
      throw new BadRequestException(
        'Mã hoặc tên nhóm đã tồn tại trong chi nhánh',
      );

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.departmentGroup.update({
        where: { id },
        data: {
          departmentId: dto.departmentId,
          code: dto.code,
          name: dto.name,
          tone: dto.tone ?? 'mustard',
          status: dto.status ?? 'active',
          sortOrder: dto.sortOrder ?? 0,
        },
      });

      if (dto.memberUserIds) {
        const memberIds = dto.memberUserIds.filter(Boolean);
        await tx.departmentGroupMember.deleteMany({ where: { groupId: id } });
        if (memberIds.length) {
          const users = await this.validateGroupMembers(
            tx,
            branchId,
            memberIds,
          );
          await tx.departmentGroupMember.createMany({
            data: users.map((u) => ({ groupId: id, userId: u.id })),
            ...createManySkipDuplicates(),
          } as any);
        }
      }

      return tx.departmentGroup.findUnique({
        where: { id },
        include: {
          Department: { select: { id: true, name: true, code: true } },
          Members: {
            include: {
              User: {
                select: {
                  id: true,
                  fullName: true,
                  username: true,
                  avatarUrl: true,
                  roleId: true,
                },
              },
            },
          },
          _count: { select: { Members: true } },
        },
      });
    });

    return { message: 'Cập nhật nhóm thành công', data: updated };
  }

  async remove(currentUser: JwtUser, id: number) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const group = await this.prisma.departmentGroup.findFirst({
      where: { id, branchId },
      include: { _count: { select: { Members: true } } },
    });
    if (!group) throw new NotFoundException('Nhóm không tồn tại');

    // Mới: Kiểm tra trạng thái hoạt động
    if (group.status === 'active') {
      throw new BadRequestException(
        'Nhóm đang ở trạng thái "Hoạt động". Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.',
      );
    }

    // Mới: Kiểm tra số lượng thành viên
    if ((group._count?.Members ?? 0) > 0) {
      throw new BadRequestException(
        `Nhóm còn ${group._count?.Members ?? 0} thành viên, không thể xóa. Vui lòng gỡ hết thành viên khỏi nhóm trước.`,
      );
    }

    await this.prisma.departmentGroup.delete({ where: { id } });
    return { message: 'Xóa nhóm thành công', data: null };
  }
}
