import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDocumentTypeDto } from './dto/create-document-type.dto';
import { UpdateDocumentTypeDto } from './dto/update-document-type.dto';
import { QueryDocumentTypeDto } from './dto/query-document-type.dto';

@Injectable()
export class DocumentTypesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: QueryDocumentTypeDto) {
    const { page = 1, limit = 10, keyword } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (keyword) {
      where.OR = [
        { name: { contains: keyword, mode: 'insensitive' } },
        { code: { contains: keyword, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.documentType.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { Documents: true },
          },
        },
      }),
      this.prisma.documentType.count({ where }),
    ]);

    const data = items.map((item) => ({
      ...item,
      docCount: item._count.Documents,
    }));

    return {
      data,
      metadata: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number) {
    const item = await this.prisma.documentType.findUnique({ where: { id } });
    if (!item) throw new NotFoundException(`DocumentType #${id} not found`);
    return item;
  }

  async create(dto: CreateDocumentTypeDto) {
    return this.prisma.documentType.create({ data: dto });
  }

  async update(id: number, dto: UpdateDocumentTypeDto) {
    await this.findOne(id);
    try {
      return await this.prisma.documentType.update({
        where: { id },
        data: dto,
      });
    } catch (error) {
      console.error(`[DocumentType] update #${id} failed:`, error);
      throw error;
    }
  }

  async remove(id: number) {
    const item = await this.prisma.documentType.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            Documents: true,
          },
        },
      },
    });

    if (!item) throw new NotFoundException(`DocumentType #${id} not found`);

    if (item.status !== 'inactive') {
      throw new BadRequestException(
        'Không thể xóa loại văn bản đang hoạt động. Vui lòng chuyển trạng thái sang "Ngừng hoạt động" trước khi thực hiện xóa.',
      );
    }

    if (item._count.Documents > 0) {
      throw new BadRequestException(
        'Loại văn bản này đã được sử dụng trong hệ thống. Để đảm bảo tính toàn vẹn dữ liệu, bạn không thể xóa loại văn bản đã có dữ liệu liên kết.',
      );
    }

    return this.prisma.documentType.delete({ where: { id } });
  }
}
