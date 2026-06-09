import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoPositionSyncService } from '../sync/bravo-position-sync.service';
import { CreatePositionDto } from './dto/create-position.dto';

@Injectable()
export class PositionsService {
  constructor(
    private prisma: PrismaService,
    private bravoPositionSync: BravoPositionSyncService,
    private bravoAccountSync: BravoAccountSyncService,
  ) {}

  async findAll(currentUser: JwtUser, includeInactive = false) {
    const where: any = includeInactive ? {} : { status: 'active' };
    if (currentUser.branchId) {
      where.OR = [{ branchId: currentUser.branchId }, { branchId: null }];
    }

    const positions = await this.prisma.position.findMany({
      where,
      include: { _count: { select: { Users: true } } },
      orderBy: [{ sortOrder: 'asc' }, { bravoId: 'asc' }, { name: 'asc' }],
    });
    return { message: 'Lấy danh sách chức danh thành công', data: positions };
  }

  async findOne(id: number) {
    const position = await this.prisma.position.findUnique({
      where: { id },
      include: { _count: { select: { Users: true } } },
    });
    if (!position) throw new NotFoundException('Chức danh không tồn tại');
    return { message: 'Lấy chi tiết chức danh thành công', data: position };
  }

  private normalizeDto(dto: CreatePositionDto) {
    return {
      code: dto.code?.trim(),
      name: dto.name?.trim(),
      description: dto.description?.trim() || null,
      status: dto.status ?? 'active',
    };
  }

  async create(dto: CreatePositionDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId) {
      throw new BadRequestException('Tài khoản không thuộc chi nhánh nào');
    }

    const data = this.normalizeDto(dto);
    if (!data.code || !data.name) {
      throw new BadRequestException('Vui lòng nhập mã và tên chức danh');
    }

    const existing = await this.prisma.position.findUnique({
      where: { branchId_code: { branchId, code: data.code } },
      select: { id: true },
    });
    if (existing) {
      throw new BadRequestException('Mã chức danh đã tồn tại trong chi nhánh');
    }

    const position = await this.prisma.position.create({
      data: { ...data, branchId },
      include: { _count: { select: { Users: true } } },
    });
    return { message: 'Tạo chức danh thành công', data: position };
  }

  async update(id: number, dto: CreatePositionDto) {
    const current = await this.prisma.position.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Chức danh không tồn tại');

    const data = this.normalizeDto(dto);
    if (!data.code || !data.name) {
      throw new BadRequestException('Vui lòng nhập mã và tên chức danh');
    }

    const duplicate = await this.prisma.position.findFirst({
      where: {
        id: { not: id },
        branchId: current.branchId,
        code: data.code,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new BadRequestException('Mã chức danh đã tồn tại trong chi nhánh');
    }

    const position = await this.prisma.position.update({
      where: { id },
      data,
      include: { _count: { select: { Users: true } } },
    });
    return { message: 'Cập nhật chức danh thành công', data: position };
  }

  async remove(id: number) {
    const position = await this.prisma.position.findUnique({
      where: { id },
      include: { _count: { select: { Users: true } } },
    });
    if (!position) throw new NotFoundException('Chức danh không tồn tại');

    const usedInWorkflow = await this.prisma.workflowStep.findFirst({
      where: { assigneeType: 'position', assigneeId: id },
      select: { id: true },
    });

    const hasReferences = position._count.Users > 0 || !!usedInWorkflow;

    if (hasReferences) {
      if (position.status === 'inactive') {
        return {
          message: 'Chức danh đã ở trạng thái Ngừng',
          data: position,
        };
      }
      const updated = await this.prisma.position.update({
        where: { id },
        data: { status: 'inactive' },
        include: { _count: { select: { Users: true } } },
      });
      return {
        message:
          'Đã ngừng hoạt động chức danh (giữ dữ liệu nhân viên/luồng đã gắn)',
        data: updated,
      };
    }

    await this.prisma.position.delete({ where: { id } });
    return { message: 'Đã xóa chức danh khỏi hệ thống', data: null };
  }

  async syncFromBravo(currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId) {
      throw new BadRequestException('Tài khoản không thuộc chi nhánh nào');
    }

    const result = await this.bravoPositionSync.syncPositions(branchId);
    const storedBackfill =
      await this.bravoAccountSync.backfillUserPositionsFromStoredFields(
        branchId,
      );
    const bravoBackfill =
      await this.bravoAccountSync.backfillExistingUserOrgFields(branchId);

    return {
      message:
        `Đồng bộ chức danh Bravo hoàn tất: tạo ${result.created}, cập nhật ${result.updated}, bỏ qua ${result.skipped}. ` +
        `Gắn chức danh cho người dùng: ${storedBackfill.updated + bravoBackfill.updated} (Bravo ${bravoBackfill.updated}, local ${storedBackfill.updated})`,
      data: { ...result, userBackfill: { storedBackfill, bravoBackfill } },
    };
  }
}
