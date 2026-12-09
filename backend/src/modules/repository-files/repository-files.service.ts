import { containsIns, createManySkipDuplicates } from '../../utils/prisma-db.util';
import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createReadStream, existsSync } from 'fs';
import { stat } from 'fs/promises';
import { extname, join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateRepositoryFileDto } from './dto/create-repository-file.dto';
import { QueryRepositoryFilesDto } from './dto/query-repository-files.dto';
import { UpdateRepositoryFileDto } from './dto/update-repository-file.dto';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import { withOnlyOfficeToken } from '../../utils/onlyoffice-jwt.util';
import { VirusScanService } from '../fs/virus-scan.service';
import { assertSafeDiskUpload } from '../fs/upload-safety.util';

@Injectable()
export class RepositoryFilesService {
  private readonly logger = new Logger(RepositoryFilesService.name);

  constructor(
    private prisma: PrismaService,
    private virusScan: VirusScanService,
  ) {}

  async create(dto: CreateRepositoryFileDto, file: any, username: string, branchId: number) {
    if (!file) throw new NotFoundException('Không tìm thấy file upload');
    const originalName = decodeUploadedFileName(file.originalname);
    const viewerUsernames = this.normalizeViewerIds(dto.viewerUsernames, username);

    await assertSafeDiskUpload(file.path, originalName, file.mimetype, this.virusScan);

    const created = await this.prisma.documentRepositoryFile.create({
      data: {
        branchId,
        title: dto.title.trim() || originalName,
        description: dto.description?.trim() || null,
        originalName,
        fileName: file.filename,
        filePath: `/uploads/repository/${file.filename}`,
        mimeType: file.mimetype,
        fileSize: file.size,
        visibility: dto.visibility,
        uploadedByUsername: username,
        Viewers:
          dto.visibility === 'private' && viewerUsernames.length
            ? { createMany: { data: viewerUsernames.map((id) => ({ username: id })) } }
            : undefined,
      },
      include: this.includeRelations(),
    });

    void this.notifyRepositoryUpload(created.id, username, branchId, viewerUsernames).catch(
      (error) => {
        this.logger.warn(
          `Không gửi được thông báo upload kho văn bản file #${created.id}: ${error?.message ?? error}`,
        );
      },
    );

    return created;
  }

  async findAll(query: QueryRepositoryFilesDto, username: string, branchId: number) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Prisma.DocumentRepositoryFileWhereInput = {
      branchId,
      deletedAt: null,
      AND: [this.accessWhere(username)],
    };

    if (query.keyword?.trim()) {
      const keyword = query.keyword.trim();
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { title: containsIns(keyword) },
            { originalName: containsIns(keyword) },
            { description: containsIns(keyword) },
          ],
        },
      ];
    }

    if (query.visibility === 'public') where.visibility = 'public';
    if (query.visibility === 'private') where.visibility = 'private';
    if (query.visibility === 'mine') where.uploadedByUsername = username;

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

  async findOne(id: number, username: string, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null, AND: [this.accessWhere(username)] },
      include: this.includeRelations(),
    });
    if (!file) throw new NotFoundException('Không tìm thấy file hoặc bạn không có quyền xem');
    return file;
  }

  async download(id: number, username: string, branchId: number) {
    const file = await this.findAccessibleFile(id, username, branchId);
    const absPath = join(process.cwd(), file.filePath.replace(/^\//, ''));
    if (!existsSync(absPath)) throw new NotFoundException('File không tồn tại trên máy chủ');

    return { file, stream: createReadStream(absPath) };
  }

  async getOnlyOfficeConfig(id: number, username: string, branchId: number) {
    const file = await this.findAccessibleFile(id, username, branchId);
    const ext = extname(file.originalName || file.fileName).replace(/^\./, '').toLowerCase();
    const documentType = this.onlyOfficeDocumentType(ext);
    if (!documentType) {
      throw new NotFoundException('File này không hỗ trợ xem bằng ONLYOFFICE');
    }

    const absPath = join(process.cwd(), file.filePath.replace(/^\//, ''));
    if (!existsSync(absPath)) throw new NotFoundException('File không tồn tại trên máy chủ');

    const baseUrl = this.publicBaseUrl();
    const fileStat = await stat(absPath);
    const key = `repo-${file.id}-${fileStat.mtimeMs}`.replace(/[^0-9a-zA-Z-]/g, '-');
    const config = withOnlyOfficeToken({
      type: 'desktop',
      documentType,
      width: '100%',
      height: '100%',
      document: {
        fileType: ext,
        key,
        title: file.originalName || file.title,
        url: `${baseUrl}${file.filePath}`,
        permissions: {
          edit: false,
          download: true,
          print: true,
        },
      },
      editorConfig: {
        mode: 'view',
        lang: 'vi',
        user: {
          id: String(username),
          name: 'E-Office',
        },
        customization: {
          compactToolbar: false,
        },
      },
    });

    return {
      documentServerUrl: this.documentServerUrl(),
      config,
    };
  }

  async update(id: number, dto: UpdateRepositoryFileDto, username: string, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file');
    if (file.uploadedByUsername !== username) {
      throw new ForbiddenException('Bạn chỉ được chỉnh sửa file do mình upload');
    }

    const visibility = dto.visibility ?? file.visibility;
    const viewerUsernames = this.normalizeViewerIds(dto.viewerUsernames, username);

    return this.prisma.$transaction(async (tx) => {
      await tx.documentRepositoryFileViewer.deleteMany({ where: { fileId: id } });
      if (visibility === 'private' && viewerUsernames.length) {
        await tx.documentRepositoryFileViewer.createMany({
          data: viewerUsernames.map((viewerId) => ({ fileId: id, username: viewerId })),
          ...createManySkipDuplicates(),
        } as any);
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

  async remove(id: number, username: string, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file');
    if (file.uploadedByUsername !== username) {
      throw new ForbiddenException('Bạn chỉ được xóa file do mình upload');
    }
    await this.prisma.documentRepositoryFile.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { message: 'Đã xóa file khỏi kho văn bản' };
  }

  private async findAccessibleFile(id: number, username: string, branchId: number) {
    const file = await this.prisma.documentRepositoryFile.findFirst({
      where: { id, branchId, deletedAt: null, AND: [this.accessWhere(username)] },
    });
    if (!file) throw new NotFoundException('Không tìm thấy file hoặc bạn không có quyền xem');
    return file;
  }

  private accessWhere(username: string): Prisma.DocumentRepositoryFileWhereInput {
    return {
      OR: [
        { visibility: 'public' },
        { uploadedByUsername: username },
        { Viewers: { some: { username } } },
      ],
    };
  }

  private normalizeViewerIds(value: unknown, ownerUsername: string) {
    if (!Array.isArray(value)) return [];
    return [
      ...new Set(
        value
          .map((id) => String(id).trim())
          .filter((id) => id && id !== ownerUsername),
      ),
    ];
  }

  private includeRelations() {
    return {
      Viewers: true,
    } as const;
  }

  private publicBaseUrl() {
    return (
      process.env.PUBLIC_BASE_URL ||
      process.env.BACKEND_PUBLIC_URL ||
      'http://host.docker.internal:4000'
    ).replace(/\/+$/, '');
  }

  private documentServerUrl() {
    return (process.env.ONLYOFFICE_DOCUMENT_SERVER_URL || 'http://localhost:8080').replace(/\/+$/, '');
  }

  private onlyOfficeDocumentType(ext: string) {
    if (['doc', 'docx', 'odt', 'rtf', 'txt'].includes(ext)) return 'word';
    if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return 'cell';
    if (['ppt', 'pptx', 'odp'].includes(ext)) return 'slide';
    return null;
  }

  private async notifyRepositoryUpload(
    fileId: number,
    uploaderUsername: string,
    branchId: number,
    viewerUsernames: string[],
  ) {
    const file = await this.prisma.documentRepositoryFile.findUnique({
      where: { id: fileId },
    });
    if (!file) return;

    const users = await this.prisma.userRole.findMany({
      where:
        file.visibility === 'public'
          ? { status: 'active', deletedAt: null, username: { not: uploaderUsername } }
          : { username: { in: viewerUsernames }, status: 'active', deletedAt: null },
      select: {
        username: true,
      },
    });
    if (users.length === 0) return;

    const uploaderName = file.uploadedByUsername || 'Người dùng';
    const title = `File mới trong kho văn bản: ${file.title}`;
    const message = `${uploaderName} đã upload file "${file.title}" vào kho văn bản.`;

    await this.prisma.notification.createMany({
      data: users.map((user) => ({
        branchId,
        username: user.username,
        title,
        message,
        type: 'info',
        referenceType: 'repository_file',
        referenceId: file.id,
      })),
      ...createManySkipDuplicates(),
    } as any);

    // UserRole is role-only (no email) — skip email send; in-app notification above is enough.
  }
}
