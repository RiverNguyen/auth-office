import { jsonInput } from '../../utils/prisma-json.util';
import { containsIns } from '../../utils/prisma-db.util';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDomainDto, UpdateDomainDto } from './dto/domain.dto';
import { BravoDepartmentService } from '../sync/bravo-department.service';

@Injectable()
export class DomainsService {
  constructor(
    private prisma: PrismaService,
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
    return [];
  }

  private async enrichDomainsWithBravoDepartments<
    T extends { bravoDepartmentIds?: unknown },
  >(domains: T[]) {
    if (!this.bravoDepartments.isConfigured() || domains.length === 0) {
      return domains.map((domain) => ({
        ...domain,
        bravoDepartmentIds: this.normalizeBravoDepartmentIds(
          domain.bravoDepartmentIds,
        ),
      }));
    }

    const allIds = new Set<number>();
    for (const domain of domains) {
      for (const id of this.normalizeBravoDepartmentIds(
        domain.bravoDepartmentIds,
      )) {
        allIds.add(id);
      }
    }

    const nameById = new Map<number, string>();
    if (allIds.size > 0) {
      await Promise.all(
        Array.from(allIds).map(async (id) => {
          try {
            const dept = await this.bravoDepartments.findById(id);
            if (dept?.Name) nameById.set(id, dept.Name.trim());
          } catch {
            // ignore lookup errors
          }
        }),
      );
    }

    return domains.map((domain) => {
      const deptIds = this.normalizeBravoDepartmentIds(
        domain.bravoDepartmentIds,
      );
      const names = deptIds
        .map((id) => nameById.get(id))
        .filter(Boolean) as string[];

      return {
        ...domain,
        bravoDepartmentIds: deptIds,
        bravoDepartmentNames: names,
      };
    });
  }

  async create(branchId: number, createDomainDto: CreateDomainDto) {
    const { bravoDepartmentIds, ...rest } = createDomainDto;
    const created = await this.prisma.domain.create({
      data: {
        ...rest,
        branchId,
        bravoDepartmentIds: jsonInput(
          this.normalizeBravoDepartmentIds(bravoDepartmentIds),
        ),
      },
    });

    const [enriched] = await this.enrichDomainsWithBravoDepartments([created]);
    return enriched;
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
        { name: containsIns(search) },
        { code: containsIns(search) },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.domain.findMany({
        where,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.domain.count({ where }),
    ]);

    const data = await this.enrichDomainsWithBravoDepartments(rows);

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
    const domain = await this.prisma.domain.findUnique({
      where: { id },
    });
    if (!domain) return null;

    const [enriched] = await this.enrichDomainsWithBravoDepartments([domain]);
    return enriched;
  }

  async update(id: number, updateDomainDto: UpdateDomainDto) {
    const { bravoDepartmentIds, ...rest } = updateDomainDto;
    const data: UpdateDomainDto & { bravoDepartmentIds?: number[] } = {
      ...rest,
    };
    if (bravoDepartmentIds !== undefined) {
      data.bravoDepartmentIds = jsonInput(
        this.normalizeBravoDepartmentIds(bravoDepartmentIds),
      ) as unknown as number[];
    }

    const updated = await this.prisma.domain.update({
      where: { id },
      data: data as any,
    });

    const [enriched] = await this.enrichDomainsWithBravoDepartments([updated]);
    return enriched;
  }

  async remove(id: number) {
    const domain = await this.prisma.domain.findUnique({ where: { id } });
    if (!domain) {
      throw new BadRequestException('Lĩnh vực không tồn tại.');
    }
    if (domain.status === 'active') {
      throw new BadRequestException(
        'Lĩnh vực đang ở trạng thái "Hoạt động". Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.',
      );
    }

    const workflowCount = await this.prisma.workflow.count({
      where: { DomainId: id },
    });
    if (workflowCount > 0) {
      throw new BadRequestException(
        'Lĩnh vực này đang được sử dụng trong các quy trình. Vụ lòng gỡ lĩnh vực này khỏi các quy trình liên quan trước khi xóa.',
      );
    }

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
