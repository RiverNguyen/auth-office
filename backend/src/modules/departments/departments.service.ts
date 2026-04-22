import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateDepartmentDto } from './dto/create-department.dto';

@Injectable()
export class DepartmentsService {
  constructor(private prisma: PrismaService) {}

  private validateManagerCompatibility(params: {
    deptType: string;
    roleCode?: string;
    posCode?: string;
    deptName: string;
  }) {
    const { deptType, roleCode, posCode, deptName } = params;
    const rc = String(roleCode ?? '').toUpperCase();
    const pc = String(posCode ?? '').toUpperCase();

    // Yêu cầu:
    // 1. Nếu là Ban lãnh đạo (board): Phải là Lãnh đạo (ROLE_DIRECTOR) + Vị trí TGD/PTGD
    // 2. Nếu là Khối/Phòng ban: Chỉ cho phép role Lãnh đạo (ROLE_DIRECTOR) và Trưởng phòng (ROLE_MANAGER)

    if (deptType === 'board') {
      const okRole = rc === 'ROLE_DIRECTOR';
      const okPos = ['POS_TGD', 'POS_PTGD'].includes(pc);
      if (!okRole || !okPos) {
        throw new BadRequestException(
          `Người đại diện của Ban lãnh đạo ("${deptName}") phải là Lãnh đạo và giữ vị trí TGD/PTGD.`,
        );
      }
      return;
    }

    const okRole = rc === 'ROLE_DIRECTOR' || rc === 'ROLE_MANAGER';

    if (!okRole) {
      throw new BadRequestException(
        `Người đại diện của "${deptName}" phải có vai trò Lãnh đạo hoặc Trưởng phòng.`,
      );
    }
  }

  private async validateManagerCandidate(params: {
    branchId: number;
    deptId?: number;
    deptName: string;
    deptType: string;
    managerId?: number;
    allowDepartmentSwap?: boolean;
  }) {
    const {
      branchId,
      deptId,
      deptName,
      deptType,
      managerId,
      allowDepartmentSwap = false,
    } = params;
    if (!managerId) return null;

    const user = await this.prisma.user.findFirst({
      where: { id: managerId, branchId, deletedAt: null, status: 'active' },
      include: {
        Role: { select: { code: true } },
        Position: { select: { code: true } },
      },
    });

    if (!user) {
      throw new BadRequestException(
        'Người đại diện được chọn không hợp lệ hoặc không hoạt động.',
      );
    }

    // Rule #4: tài khoản được chọn làm đại diện/trưởng phòng nên là tài khoản chưa thuộc phòng ban
    // (ngoại lệ: update nội bộ cùng phòng, hoặc trường hợp swap trưởng phòng giữa 2 phòng - rule #5)
    const inOtherDepartment =
      typeof user.departmentId === 'number' && user.departmentId !== deptId;
    if (inOtherDepartment && !allowDepartmentSwap) {
      throw new BadRequestException(
        'Tài khoản được chọn đang thuộc phòng ban khác. Vui lòng chọn tài khoản chưa thuộc phòng ban.',
      );
    }

    this.validateManagerCompatibility({
      deptType,
      roleCode: user.Role?.code,
      posCode: user.Position?.code,
      deptName,
    });

    return user;
  }

  async findAll(currentUser: JwtUser) {
    const where: any = { status: 'active' };
    if (currentUser.branchId) where.branchId = currentUser.branchId;

    const departments = await this.prisma.department.findMany({
      where,
      include: {
        Manager: { select: { id: true, fullName: true, avatarUrl: true } },
        Parent: { select: { id: true, name: true, code: true } },
        Children: {
          where: { status: 'active' },
          select: { id: true, name: true, code: true, sortOrder: true },
          orderBy: { sortOrder: 'asc' },
        },
        Domains: {
          include: {
            Domain: true,
          },
        },
        _count: {
          select: { Users: { where: { status: 'active', deletedAt: null } } },
        },
      },
      orderBy: [{ parentId: 'asc' }, { sortOrder: 'asc' }],
    });

    return { message: 'Lấy danh sách phòng ban thành công', data: departments };
  }

  async findOne(id: number) {
    const dept = await this.prisma.department.findUnique({
      where: { id },
      include: {
        Manager: { select: { id: true, fullName: true } },
        Parent: { select: { id: true, name: true } },
        Children: {
          where: { status: 'active' },
          orderBy: { sortOrder: 'asc' },
        },
        Domains: {
          include: {
            Domain: true,
          },
        },
        Users: {
          where: { status: 'active', deletedAt: null },
          select: {
            id: true,
            fullName: true,
            username: true,
            positionId: true,
          },
        },
      },
    });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');
    return { message: 'Lấy thông tin phòng ban thành công', data: dept };
  }

  async create(dto: CreateDepartmentDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const existing = await this.prisma.department.findFirst({
      where: { branchId, code: dto.code },
    });
    if (existing)
      throw new BadRequestException('Mã phòng ban đã tồn tại trong chi nhánh');

    const deptType = dto.type ?? 'department';
    await this.validateManagerCandidate({
      branchId,
      deptName: dto.name,
      deptType,
      managerId: dto.managerId,
      allowDepartmentSwap: false,
    });

    const dept = await this.prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          branchId,
          name: dto.name,
          code: dto.code,
          parentId: dto.parentId,
          managerId: dto.managerId,
          description: dto.description,
          type: deptType,
          sortOrder: dto.sortOrder ?? 0,
          ...(dto.status && { status: dto.status }),
        },
      });

      // Thêm các lĩnh vực liên kết
      if (dto.domainIds && dto.domainIds.length > 0) {
        await (tx as any).departmentDomain.createMany({
          data: dto.domainIds.map((domainId) => ({
            departmentId: created.id,
            domainId,
          })),
        });
      }

      // Khi đã set manager cho department/block/board, đồng bộ account về đúng phòng ban đó.
      if (dto.managerId) {
        await tx.user.update({
          where: { id: dto.managerId },
          data: { departmentId: created.id },
        });
      }
      return created;
    });
    return { message: 'Tạo phòng ban thành công', data: dept };
  }

  async update(id: number, dto: CreateDepartmentDto) {
    const dept = await this.prisma.department.findUnique({ where: { id } });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');

    const nextType = dto.type ?? dept.type ?? 'department';
    const nextName = dto.name ?? dept.name;
    const nextManagerId = dto.managerId;

    const selectedManager = await this.validateManagerCandidate({
      branchId: dept.branchId,
      deptId: dept.id,
      deptName: nextName,
      deptType: nextType,
      managerId: nextManagerId,
      // Cho phép chuyển người đại diện/trưởng phòng từ đơn vị khác khi cập nhật.
      // Với "department" sẽ áp dụng swap (rule #5); board/block sẽ chuyển một chiều.
      allowDepartmentSwap: true,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      // Rule mới cho đổi trưởng phòng:
      // - Trưởng phòng mới chuyển về phòng hiện tại
      // - Trưởng phòng cũ chuyển trạng thái "chưa chọn phòng ban" (departmentId = null)
      // - Nếu trưởng phòng mới đang đại diện phòng ban khác thì phòng ban cũ đó bỏ trống managerId
      if (
        nextType === 'department' &&
        typeof nextManagerId === 'number' &&
        selectedManager &&
        selectedManager.departmentId &&
        selectedManager.departmentId !== dept.id
      ) {
        const oldManagerId = dept.managerId ?? null;
        const incomingFromDeptId = selectedManager.departmentId;

        await tx.user.update({
          where: { id: nextManagerId },
          data: { departmentId: dept.id },
        });

        if (oldManagerId) {
          await tx.user.update({
            where: { id: oldManagerId },
            data: { departmentId: null },
          });
        }

        await tx.department.updateMany({
          where: { id: incomingFromDeptId, managerId: nextManagerId },
          data: { managerId: null },
        });
      } else if (typeof nextManagerId === 'number') {
        // Case thường: đồng bộ manager vào chính phòng ban đang quản lý
        await tx.user.update({
          where: { id: nextManagerId },
          data: { departmentId: dept.id },
        });

        // Nếu có thay trưởng phòng (cùng phòng hoặc manager mới chưa thuộc phòng),
        // đưa trưởng phòng cũ về trạng thái chưa chọn phòng ban.
        if (dept.managerId && dept.managerId !== nextManagerId) {
          await tx.user.update({
            where: { id: dept.managerId },
            data: { departmentId: null },
          });
        }
      }

      const updatedDept = await tx.department.update({
        where: { id },
        data: {
          name: dto.name,
          code: dto.code,
          parentId: dto.parentId,
          managerId: dto.managerId,
          description: dto.description,
          ...(dto.type && { type: dto.type }),
          sortOrder: dto.sortOrder,
          ...(dto.status && { status: dto.status }),
        },
      });

      // Đồng bộ Lĩnh vực (Domains)
      if (dto.domainIds !== undefined) {
        // Xóa các liên kết cũ
        await tx.departmentDomain.deleteMany({
          where: { departmentId: id },
        });

        // Thêm liên kết mới
        if (dto.domainIds.length > 0) {
          await (tx as any).departmentDomain.createMany({
            data: dto.domainIds.map((domainId) => ({
              departmentId: id,
              domainId,
            })),
          });
        }
      }

      return updatedDept;
    });
    return { message: 'Cập nhật phòng ban thành công', data: updated };
  }

  async remove(id: number) {
    const dept = await this.prisma.department.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            Users: { where: { deletedAt: null } },
            Children: true,
            ReceivedDocuments: true,
          },
        },
      },
    });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');

    // Mới: Kiểm tra trạng thái hoạt động
    if (dept.status === 'active') {
      const typeLabel =
        dept.type === 'board'
          ? 'Ban lãnh đạo'
          : dept.type === 'block'
            ? 'Khối'
            : 'Phòng ban';
      throw new BadRequestException(
        `${typeLabel} đang ở trạng thái "Hoạt động". Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.`,
      );
    }

    if ((dept._count?.Users ?? 0) > 0) {
      throw new BadRequestException(
        `Phòng ban còn ${dept._count?.Users ?? 0} nhân viên, không thể xóa. Vui lòng chuyển hết nhân viên sang đơn vị khác trước.`,
      );
    }
    if ((dept._count?.Children ?? 0) > 0) {
      throw new BadRequestException(
        `Phòng ban còn ${dept._count?.Children ?? 0} phòng ban con, không thể xóa`,
      );
    }
    if ((dept._count?.ReceivedDocuments ?? 0) > 0) {
      throw new BadRequestException(
        'Phòng ban đang được chọn làm “Nơi nhận” trong văn bản, không thể xóa',
      );
    }

    await this.prisma.department.delete({ where: { id } });
    return { message: 'Xóa phòng ban thành công', data: null };
  }

  /**
   * Lấy danh sách ID của phòng ban hiện tại và tất cả các phòng ban con/cháu (đệ quy).
   */
  async getDescendantIds(departmentId: number): Promise<number[]> {
    const out = new Set<number>();
    const stack = [departmentId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (out.has(id)) continue;
      out.add(id);
      const children = await this.prisma.department.findMany({
        where: { parentId: id, status: 'active' },
        select: { id: true },
      });
      stack.push(...children.map((c) => c.id));
    }
    return Array.from(out);
  }

  /**
   * Lấy danh sách ID của phòng ban hiện tại và tất cả các phòng ban cha/ông (đệ quy ngược lên).
   */
  async getAncestorIds(departmentId: number): Promise<number[]> {
    const out = new Set<number>();
    let currentId: number | null = departmentId;
    while (currentId) {
      if (out.has(currentId)) break;
      out.add(currentId);
      const dept = await this.prisma.department.findUnique({
        where: { id: currentId },
        select: { parentId: true },
      });
      currentId = dept?.parentId ?? null;
    }
    return Array.from(out);
  }
}
