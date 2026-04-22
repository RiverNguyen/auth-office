import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreatePositionDto } from './dto/create-position.dto';

@Injectable()
export class PositionsService {
  constructor(private prisma: PrismaService) {}

  async findAll(currentUser: JwtUser) {
    const where: any = { status: 'active' };
    if (currentUser.branchId) {
      where.OR = [{ branchId: currentUser.branchId }, { branchId: null }];
    }

    const positions = await this.prisma.position.findMany({
      where,
      include: { _count: { select: { Users: true } } },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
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

  async create(dto: CreatePositionDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;

    const existing = await this.prisma.position.findFirst({
      where: { branchId, code: dto.code },
    });
    // Positions should be hard-deleted. If legacy data left an inactive record, delete it and allow re-create.
    if (existing) {
      if (existing.status === 'inactive') {
        const used = await this.prisma.user.count({
          where: { positionId: existing.id, deletedAt: null },
        });
        if (used > 0) {
          throw new BadRequestException(
            `Chức danh '${dto.code}' đang được dùng bởi ${used} người dùng, không thể xóa`,
          );
        }
        await this.prisma.position.delete({ where: { id: existing.id } });
        // Continue to create a fresh record below.
      } else {
        throw new BadRequestException(`Mã chức danh '${dto.code}' đã tồn tại`);
      }
    }

    const position = await this.prisma.position.create({
      data: {
        branchId,
        name: dto.name,
        code: dto.code,
        description: dto.description,
        level: dto.level ?? 1,
      },
    });
    return { message: 'Tạo chức danh thành công', data: position };
  }

  async update(id: number, dto: CreatePositionDto) {
    const pos = await this.prisma.position.findUnique({ where: { id } });
    if (!pos) throw new NotFoundException('Chức danh không tồn tại');

    const updated = await this.prisma.position.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        level: dto.level,
      },
    });
    return { message: 'Cập nhật chức danh thành công', data: updated };
  }

  async remove(id: number) {
    const pos = await this.prisma.position.findUnique({
      where: { id },
      include: { _count: { select: { Users: true } } },
    });
    if (!pos) throw new NotFoundException('Chức danh không tồn tại');
    if (pos._count.Users > 0) {
      throw new BadRequestException(
        `Vẫn còn ${pos._count.Users} người dùng đang giữ chức danh này`,
      );
    }

    await this.prisma.position.delete({ where: { id } });
    return { message: 'Xóa chức danh thành công', data: null };
  }
}
