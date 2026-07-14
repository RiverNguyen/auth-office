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
import { MailerService } from '../mailer/mailer.service';
import { withOnlyOfficeToken } from '../../utils/onlyoffice-jwt.util';
import { isValidInternalEmailRecipient } from '../../utils/email-recipient.util';
import { buildSystemEmailSubject } from '../../utils/email-subject.util';

@Injectable()
export class RepositoryFilesService {
  private readonly logger = new Logger(RepositoryFilesService.name);

  constructor(
    private prisma: PrismaService,
    private readonly mailer: MailerService,
  ) {}

  async create(dto: CreateRepositoryFileDto, file: any, username: string, branchId: number) {
    if (!file) throw new NotFoundException('Không tìm thấy file upload');
    const viewerUsernames = this.normalizeViewerIds(dto.viewerUsernames, username);

    const created = await this.prisma.documentRepositoryFile.create({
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
      Uploader: { select: { fullName: true, username: true} },
      Viewers: {
        include: { UserOrg: { select: { fullName: true, username: true} } },
      },
    } as const;
  }

  private escapeHtml(value: unknown) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private repositoryUrl(fileId?: number) {
    const base = process.env.FRONTEND_URL?.replace(/\/$/, '') || '';
    const path = fileId ? `/repository/${fileId}` : '/repository';
    return base ? `${base}${path}` : path;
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

  private buildRepositoryUploadEmail(params: {
    recipientName: string;
    uploaderName: string;
    title: string;
    originalName: string;
    description?: string | null;
    visibility: string;
    fileId: number;
  }) {
    const url = this.repositoryUrl(params.fileId);
    const safeUrl = this.escapeHtml(url);
    const safeTitle = this.escapeHtml(params.title);
    const safeOriginalName = this.escapeHtml(params.originalName);
    const safeUploader = this.escapeHtml(params.uploaderName || 'Người dùng');
    const safeRecipient = this.escapeHtml(params.recipientName || 'Anh/Chị');
    const safeDescription = this.escapeHtml(params.description || 'Không có');
    const visibilityLabel = params.visibility === 'public' ? 'Public' : 'Private';

    return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:Arial,sans-serif">
  <table width="100%" cellspacing="0" cellpadding="0" style="background:#eef2f6;padding:24px 16px 40px">
    <tr><td align="center">
      <table width="560" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,.08)">
        <tr><td style="height:5px;background:#4f46e5"></td></tr>
        <tr><td style="padding:24px 36px 8px">
          <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:#e0e7ff;color:#4338ca;font-size:11px;font-weight:700;text-transform:uppercase">Kho văn bản</div>
          <h1 style="margin:14px 0 0;color:#0f172a;font-size:20px;line-height:30px">Có file mới được chia sẻ với anh/chị</h1>
        </td></tr>
        <tr><td style="padding:8px 36px;color:#475569;font-size:15px;line-height:24px">
          <p>Kính gửi <strong style="color:#0f172a">${safeRecipient}</strong>,</p>
          <p><strong style="color:#0f172a">${safeUploader}</strong> vừa upload file <strong style="color:#0f172a">${safeTitle}</strong> vào kho văn bản.</p>
        </td></tr>
        <tr><td style="padding:0 36px 20px">
          <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e8edf3;border-radius:10px;background:#f8fafc">
            <tr><td style="padding:12px 16px;border-bottom:1px solid #e8edf3;color:#64748b;font-size:13px">Tên file gốc<br/><strong style="color:#1e293b">${safeOriginalName}</strong></td></tr>
            <tr><td style="padding:12px 16px;border-bottom:1px solid #e8edf3;color:#64748b;font-size:13px">Chế độ<br/><strong style="color:#1e293b">${visibilityLabel}</strong></td></tr>
            <tr><td style="padding:12px 16px;color:#64748b;font-size:13px">Mô tả<br/><strong style="color:#1e293b">${safeDescription}</strong></td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:4px 36px 28px">
          <a href="${safeUrl}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;padding:13px 28px;border-radius:8px">Mở chi tiết file</a>
          <p style="margin:12px 0 0;font-size:12px;color:#94a3b8">Hoặc mở link: <a href="${safeUrl}" style="color:#4f46e5">${safeUrl}</a></p>
        </td></tr>
        <tr><td style="padding:18px 36px 24px;background:#f8fafc;border-top:1px solid #e8edf3;color:#94a3b8;font-size:11px;text-align:center">Email tự động từ Bateco E-Office · Vui lòng không trả lời trực tiếp</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  }

  private async notifyRepositoryUpload(
    fileId: number,
    uploaderUsername: string,
    branchId: number,
    viewerUsernames: string[],
  ) {
    const file = await this.prisma.documentRepositoryFile.findUnique({
      where: { id: fileId },
      include: { Uploader: { select: { fullName: true, username: true} } },
    });
    if (!file) return;

    const users = await this.prisma.userOrg.findMany({
      where:
        file.visibility === 'public'
          ? { status: 'active', deletedAt: null, username: { not: uploaderUsername } }
          : { username: { in: viewerUsernames }, status: 'active', deletedAt: null },
      select: {
        username: true,
        email: true,
        fullName: true,
        branchId: true,
        Role: { select: { code: true } },
      },
    });
    if (users.length === 0) return;

    const title = `File mới trong kho văn bản: ${file.title}`;
    const message = `${file.Uploader?.fullName ?? 'Người dùng'} đã upload file "${file.title}" vào kho văn bản.`;

    await this.prisma.notification.createMany({
      data: users.map((user) => ({
        branchId: user.branchId ?? branchId,
        username: user.username,
        title,
        message,
        type: 'info',
        referenceType: 'repository_file',
        referenceId: file.id,
      })),
      ...createManySkipDuplicates(),
    } as any);

    for (const user of users) {
      if (!isValidInternalEmailRecipient(user)) continue;
      const html = this.buildRepositoryUploadEmail({
        recipientName: user.fullName || 'Anh/Chị',
        uploaderName: file.Uploader?.fullName || file.Uploader?.username || 'Người dùng',
        title: file.title,
        originalName: file.originalName,
        description: file.description,
        visibility: file.visibility,
        fileId: file.id,
      });
      const ok = await this.mailer.sendMail(
        user.email,
        buildSystemEmailSubject(
          'KHO VĂN BẢN',
          `Tài liệu "${file.title}" mới được tải lên`,
        ),
        html,
        user.branchId ?? branchId,
      );
      if (!ok) {
        this.logger.warn(`Không gửi được email kho văn bản tới ${user.email}`);
      }
    }
  }
}
