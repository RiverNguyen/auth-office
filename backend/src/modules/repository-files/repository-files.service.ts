import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createReadStream, existsSync } from 'fs';
import { join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateRepositoryFileDto } from './dto/create-repository-file.dto';
import { QueryRepositoryFilesDto } from './dto/query-repository-files.dto';
import { UpdateRepositoryFileDto } from './dto/update-repository-file.dto';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';

@Injectable()
export class RepositoryFilesService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateRepositoryFileDto, file: any, userId: number, branchId: number) {
    if (!file) throw new NotFoundException('Không tìm thấy file upload');
    const viewerUserIds = this.normalizeViewerIds(dto.viewerUserIds, userId);

    return this.prisma.documentRepositoryFile.create({
      data: {
        branchId,
        title: dto.title.trim() || file.originalname,
        description: dto.description?.trim() || null,
        originalName: decodeUploadedFileName(file.originalname),
        fileName: file.filename,
        filePath: `/uploads/repository/${file.filename}`,
        mimeType: file.mimetype,
        fileSize: file.size,
        visibility: dto.visibility,
        uploadedBy: userId,
        Viewers:
          dto.visibility === 'private' && viewerUserIds.length
            ? { createMany: { data: viewerUserIds.map((id) => ({ userId: id })) } }
            : undefined,
      },
      include: this.includeRelations(),
    });
  }

  async findAll(query: QueryRepositoryFilesDto, userId: number, branchId: number) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Prisma.DocumentRepositoryFileWhereInput = {
      branchId,
      deletedAt: null,
      AND: [this.accessWhere(userId)],
    };

    if (query.keyword?.trim()) {
      const keyword = query.keyword.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { title: { contains: keyword, mode: 'insensitive' } },
            { originalName: { contains: keyword, mode: 'insensitive' } },
            { description: { contains: keyword, mode: 'insensitive' } },
          ],
        },
      ];
    }

    if (query.visibility === 'public') where.visibility = 'public';
    if (query.visibility === 'private') where.visibility = 'private';
    if (query.visibility === 'mine') where.uploadedBy = userId;

    const [data, total] = await this.prisma.$transaction([
      this.prisma.documentRepositoryFile.findMany({
        where,
        include: this.includeRelations(),
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.documentRepositoryFile.count({ where }),
    ]);

    return {
      data,
      metadata: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number, userId: number, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null, AND: [this.accessWhere(userId)] },
      include: this.includeRelations(),
    });
    if (!file) throw new NotFoundException('Không tìm thấy file hoặc bạn không có quyền xem');
    return file;
  }

  async download(id: number, userId: number, branchId: number) {
    const file = await this.findAccessibleFile(id, userId, branchId);
    const absPath = join(process.cwd(), file.filePath.replace(/^\//, ''));
    if (!existsSync(absPath)) throw new NotFoundException('File không tồn tại trên máy chủ');

    return { file, stream: createReadStream(absPath) };
  }

  async update(id: number, dto: UpdateRepositoryFileDto, userId: number, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file');
    if (file.uploadedBy !== userId) {
      throw new ForbiddenException('Bạn chỉ được chỉnh sửa file do mình upload');
    }

    const visibility = dto.visibility ?? file.visibility;
    const viewerUserIds = this.normalizeViewerIds(dto.viewerUserIds, userId);

    return this.prisma.$transaction(async (tx) => {
      await tx.documentRepositoryFileViewer.deleteMany({ where: { fileId: id } });
      if (visibility === 'private' && viewerUserIds.length) {
        await tx.documentRepositoryFileViewer.createMany({
          data: viewerUserIds.map((viewerId) => ({ fileId: id, userId: viewerId })),
          skipDuplicates: true,
        });
      }

      return tx.documentRepositoryFile.update({
        where: { id },
        data: {
          title: dto.title?.trim() || file.title,
          description: dto.description?.trim() || null,
          visibility,
        },
        include: this.includeRelations(),
      });
    });
  }

  async remove(id: number, userId: number, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file');
    if (file.uploadedBy !== userId) {
      throw new ForbiddenException('Bạn chỉ được xóa file do mình upload');
    }
    await this.prisma.documentRepositoryFile.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { message: 'Đã xóa file khỏi kho văn bản' };
  }

  private async findAccessibleFile(id: number, userId: number, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null, AND: [this.accessWhere(userId)] },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file hoặc bạn không có quyền xem');
    return file;
  }

  private accessWhere(userId: number): Prisma.DocumentRepositoryFileWhereInput {
    return {
      OR: [
        { visibility: 'public' },
        { uploadedBy: userId },
        { Viewers: { some: { userId } } },
      ],
    };
  }

  private normalizeViewerIds(value: unknown, ownerId: number) {
    if (!Array.isArray(value)) return [];
    return [
      ...new Set(
        value
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0 && id !== ownerId),
      ),
    ];
  }

  private includeRelations() {
    return {
      Uploader: { select: { id: true, fullName: true, username: true } },
      Viewers: {
        include: { User: { select: { id: true, fullName: true, username: true } } },
      },
    } as const;
  }
}
