import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDomainDto, UpdateDomainDto } from './dto/domain.dto';

@Injectable()
export class DomainsService {
  constructor(private prisma: PrismaService) {}

  async create(branchId: number, createDomainDto: CreateDomainDto) {
    return this.prisma.domain.create({
      data: {
        ...createDomainDto,
        branchId,
      },
    });
  }

  async findAll(
    branchId: number | null | undefined,
    query?: { page?: number; limit?: number; search?: string },
  ) {
    if (branchId == null) {
      throw new BadRequestException(
        'Không xác định được chi nhánh (branchId). Vui lòng đăng nhập lại hoặc kiểm tra JWT.',
      );
    }

    const page = Number(query?.page) || 1;
    const limit = Number(query?.limit) || 10;
    const skip = (page - 1) * limit;
    const search = query?.search?.trim();

    const where: { branchId: number; OR?: object[] } = { branchId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.domain.findMany({
        where,
        include: {
          Departments: {
            include: {
              Department: true,
            },
          },
        },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.domain.count({ where }),
    ]);

    return {
      data,
      metadata: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: number) {
    return this.prisma.domain.findUnique({
      where: { id },
      include: {
        Departments: {
          include: {
            Department: true,
          },
        },
      },
    });
  }

  async update(id: number, updateDomainDto: UpdateDomainDto) {
    return this.prisma.domain.update({
      where: { id },
      data: updateDomainDto,
    });
  }

  async remove(id: number) {
    // 1. Check if domain is active
    const domain = await this.prisma.domain.findUnique({ where: { id } });
    if (!domain) {
      throw new BadRequestException('Lĩnh vực không tồn tại.');
    }
    if (domain.status === 'active') {
      throw new BadRequestException(
        'Lĩnh vực đang ở trạng thái "Hoạt động". Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.',
      );
    }

    // 2. Check if domain is used by any workflows
    const workflowCount = await this.prisma.workflow.count({
      where: { DomainId: id },
    });
    if (workflowCount > 0) {
      throw new BadRequestException(
        'Lĩnh vực này đang được sử dụng trong các quy trình. Vụ lòng gỡ lĩnh vực này khỏi các quy trình liên quan trước khi xóa.',
      );
    }

    // 3. Check if domain is linked to any departments
    const departmentCount = await this.prisma.departmentDomain.count({
      where: { domainId: id },
    });
    if (departmentCount > 0) {
      throw new BadRequestException(
        'Lĩnh vực này đang được quy định cho các phòng ban cụ thể. Vui lòng gỡ tất cả liên kết phòng ban trước khi xóa.',
      );
    }

    return this.prisma.domain.delete({
      where: { id },
    });
  }
}
