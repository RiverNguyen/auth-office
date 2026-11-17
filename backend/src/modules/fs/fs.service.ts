import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FsNode, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { decodeUploadedFileName } from '../../utils/upload-filename.util';
import { withOnlyOfficeToken } from '../../utils/onlyoffice-jwt.util';
import {
  ConfirmUploadDto,
  CopyFsNodeDto,
  CreateFolderDto,
  PresignUploadDto,
  UpdateFsNodeDto,
} from './dto/fs.dto';
import { FsStorageService } from './fs-storage.service';
import {
  FS_ROOT_PATH,
  isSameOrInside,
  joinFsPath,
  nextFreeFsName,
  normalizeFsName,
} from './fs-path.util';

export const FS_VIEW_PERMISSION = 'FS_VIEW';
export const FS_MANAGE_PERMISSION = 'FS_MANAGE';
const MB = 1024 * 1024;
export const BLOCKED_EXTS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.js',
  '.mjs',
  '.msi',
  '.com',
  '.scr',
  '.ps1',
  '.vbs',
]);
// Loại nhận diện theo nội dung (file-type), bắt cả file thực thi bị đổi đuôi
export const BLOCKED_DETECTED_EXTS = new Set(['exe', 'elf', 'macho', 'msi']);
const ONLYOFFICE_TYPES: Record<string, 'word' | 'cell' | 'slide'> = {
  doc: 'word',
  docx: 'word',
  odt: 'word',
  rtf: 'word',
  xls: 'cell',
  xlsx: 'cell',
  ods: 'cell',
  ppt: 'slide',
  pptx: 'slide',
  odp: 'slide',
};

type Ctx = { username: string; branchId: number; user: JwtUser };
export type UploadedMemoryFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

@Injectable()
export class FsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FsStorageService,
    private readonly config: ConfigService,
  ) {}

  ctx(user: JwtUser): Ctx {
    return { username: user.sub, branchId: user.branchId ?? 0, user };
  }

  // ── Đọc ────────────────────────────────────────────────────────────────────

  async list(parentId: string | undefined, ctx: Ctx) {
    if (parentId) await this.getFolder(parentId, ctx);
    const nodes = await this.prisma.fsNode.findMany({
      where: {
        branchId: ctx.branchId,
        parentId: parentId ?? null,
        deletedAt: null,
      },
      orderBy: [{ type: 'desc' }, { name: 'asc' }],
    });
    return nodes.map((n) => this.toDto(n));
  }

  async findOne(id: string, ctx: Ctx) {
    return this.toDto(await this.getNode(id, ctx));
  }

  async info(ctx: Ctx) {
    const mine = { used: await this.usedBytes(ctx), total: this.quotaBytes() };
    if (!ctx.user.permissions?.includes(FS_MANAGE_PERMISSION)) return mine;
    // Người quản lý xem thêm tổng dung lượng đang lưu: File chung + Hồ sơ nhân sự (không tính file đã ẩn/xoá)
    const [fs, hr] = await Promise.all([
      this.prisma.fsNode.aggregate({ where: { deletedAt: null }, _sum: { size: true } }),
      this.prisma.hrFileNode.aggregate({ where: { deletedAt: null }, _sum: { size: true } }),
    ]);
    return { ...mine, system: { fs: Number(fs._sum.size ?? 0), hr: Number(hr._sum.size ?? 0) } };
  }

  async downloadUrl(id: string, ctx: Ctx, inline = false) {
    const node = await this.getNode(id, ctx);
    if (node.type !== 'file' || !node.storageKey) {
      throw new BadRequestException('Chỉ tải được file');
    }
    return {
      url: await this.storage.presignDownload(
        node.storageKey,
        node.name,
        inline,
      ),
    };
  }

  /** Cấu hình ONLYOFFICE chế độ xem cho file Office (giống Kho văn bản). */
  async onlyOfficeConfig(id: string, ctx: Ctx) {
    const node = await this.getNode(id, ctx);
    const ext = extname(node.name).replace(/^\./, '').toLowerCase();
    const documentType = ONLYOFFICE_TYPES[ext];
    if (node.type !== 'file' || !node.storageKey || !documentType) {
      throw new BadRequestException(
        'File này không hỗ trợ xem bằng ONLYOFFICE',
      );
    }
    const url = await this.storage.presignDownload(
      node.storageKey,
      node.name,
      true,
      true,
    );
    const config = withOnlyOfficeToken({
      type: 'desktop',
      documentType,
      width: '100%',
      height: '100%',
      document: {
        fileType: ext,
        // Key đổi khi file đổi để ONLYOFFICE không dùng bản cache cũ
        key: `fs-${node.id}-${node.updatedAt.getTime()}`,
        title: node.name,
        url,
        permissions: { edit: false, download: true, print: true },
      },
      editorConfig: {
        mode: 'view',
        lang: 'vi',
        user: { id: ctx.username, name: ctx.user.fullName || ctx.username },
        customization: { compactToolbar: false },
      },
    });
    return {
      documentServerUrl: (
        this.config.get<string>('ONLYOFFICE_DOCUMENT_SERVER_URL') ||
        'http://localhost:8080'
      ).replace(/\/+$/, ''),
      config,
    };
  }

  // ── Tạo ────────────────────────────────────────────────────────────────────

  async createFolder(dto: CreateFolderDto, ctx: Ctx) {
    const parent = await this.getFolder(dto.parentId, ctx);
    const name = await this.freeName(
      parent?.id ?? null,
      normalizeFsName(dto.name),
      true,
      ctx,
    );
    const node = await this.prisma.fsNode.create({
      data: {
        branchId: ctx.branchId,
        name,
        type: 'folder',
        parentId: parent?.id ?? null,
        path: joinFsPath(parent?.path, name),
        ownerId: ctx.username,
      },
    });
    return this.toDto(node);
  }

  /** Upload file nhỏ qua server (multer memoryStorage). */
  async upload(
    parentId: string | null | undefined,
    file: UploadedMemoryFile | undefined,
    ctx: Ctx,
  ) {
    if (!file) throw new BadRequestException('Không tìm thấy file upload');
    const parent = await this.getFolder(parentId, ctx);
    const name = normalizeFsName(decodeUploadedFileName(file.originalname));
    this.assertAllowedExt(name);
    this.assertFileSize(file.size);
    await this.assertQuota(file.size, ctx);
    const mimeType = await this.assertAllowedContent(
      file.buffer.subarray(0, 4100),
      file.mimetype,
    );

    const storageKey = this.newStorageKey(ctx);
    await this.storage.put(storageKey, file.buffer, mimeType ?? undefined);
    return this.createFileNode(
      parent,
      name,
      storageKey,
      mimeType,
      file.size,
      ctx,
    );
  }

  /** File lớn: trình duyệt PUT thẳng lên MinIO/S3 bằng URL này, xong gọi /fs/confirm. */
  async presignUpload(dto: PresignUploadDto, ctx: Ctx) {
    await this.getFolder(dto.parentId, ctx);
    this.assertAllowedExt(normalizeFsName(dto.name));
    this.assertFileSize(dto.size);
    await this.assertQuota(dto.size, ctx);
    const storageKey = this.newStorageKey(ctx);
    const uploadUrl = await this.storage.presignUpload(
      storageKey,
      dto.mimeType || undefined,
    );
    return { uploadUrl, storageKey };
  }

  async confirmUpload(dto: ConfirmUploadDto, ctx: Ctx) {
    const parent = await this.getFolder(dto.parentId, ctx);
    const name = normalizeFsName(dto.name);
    // Key do /presign cấp cho đúng user này và chưa gắn với node nào
    if (!dto.storageKey.startsWith(this.storagePrefix(ctx))) {
      throw new ForbiddenException('storageKey không hợp lệ');
    }
    const used = await this.prisma.fsNode.count({
      where: { storageKey: dto.storageKey },
    });
    if (used) throw new ConflictException('File này đã được xác nhận');

    const size = await this.storage.size(dto.storageKey);
    if (size === null)
      throw new BadRequestException('Chưa upload file lên storage');

    try {
      this.assertAllowedExt(name);
      this.assertFileSize(size);
      await this.assertQuota(size, ctx);
      const mimeType = await this.assertAllowedContent(
        await this.storage.head(dto.storageKey),
      );
      return await this.createFileNode(
        parent,
        name,
        dto.storageKey,
        mimeType,
        size,
        ctx,
      );
    } catch (error) {
      await this.storage.delete(dto.storageKey);
      throw error;
    }
  }

  // ── Sửa ────────────────────────────────────────────────────────────────────

  /** Đổi tên và/hoặc di chuyển (đổi parentId). Cập nhật path cả cây con trong một transaction. */
  async update(id: string, dto: UpdateFsNodeDto, ctx: Ctx) {
    const node = await this.getNode(id, ctx);
    await this.assertCanModify(node, ctx);

    const moving =
      dto.parentId !== undefined && (dto.parentId || null) !== node.parentId;
    const target = moving ? await this.getFolder(dto.parentId, ctx) : null;
    const parentId = moving ? (target?.id ?? null) : node.parentId;
    const parentPath = moving
      ? (target?.path ?? FS_ROOT_PATH)
      : this.parentPathOf(node);

    if (
      moving &&
      node.type === 'folder' &&
      target &&
      isSameOrInside(target.path, node.path)
    ) {
      throw new BadRequestException(
        'Không thể di chuyển thư mục vào chính nó hoặc thư mục con của nó',
      );
    }

    let name = dto.name !== undefined ? normalizeFsName(dto.name) : node.name;
    if (!moving && name === node.name) return this.toDto(node);
    if (moving) {
      name = await this.freeName(
        parentId,
        name,
        node.type === 'folder',
        ctx,
        node.id,
      );
    } else if (await this.nameTaken(parentId, name, ctx, node.id)) {
      // Đổi tên tại chỗ: trùng tên thì báo lỗi, giống Explorer
      throw new ConflictException(`"${name}" đã tồn tại trong thư mục này`);
    }

    const oldPath = node.path;
    const newPath = joinFsPath(parentPath, name);
    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.fsNode.update({
        where: { id },
        data: { name, parentId, path: newPath },
      });
      if (node.type === 'folder') {
        const descendants = await tx.fsNode.findMany({
          where: {
            branchId: ctx.branchId,
            path: { startsWith: `${oldPath}/` },
          },
          select: { id: true, path: true },
        });
        for (const d of descendants) {
          await tx.fsNode.update({
            where: { id: d.id },
            data: { path: newPath + d.path.slice(oldPath.length) },
          });
        }
      }
      return res;
    });
    return this.toDto(updated);
  }

  async copy(id: string, dto: CopyFsNodeDto, ctx: Ctx) {
    const node = await this.getNode(id, ctx);
    const target = await this.getFolder(dto.targetParentId, ctx);
    if (
      node.type === 'folder' &&
      target &&
      isSameOrInside(target.path, node.path)
    ) {
      throw new BadRequestException(
        'Không thể sao chép thư mục vào chính nó hoặc thư mục con của nó',
      );
    }

    const subtree =
      node.type === 'folder'
        ? [
            node,
            ...(await this.prisma.fsNode.findMany({
              where: {
                branchId: ctx.branchId,
                deletedAt: null,
                path: { startsWith: `${node.path}/` },
              },
            })),
          ]
        : [node];
    await this.assertQuota(
      subtree.reduce((sum, n) => sum + Number(n.size), 0),
      ctx,
    );

    const rootName = await this.freeName(
      target?.id ?? null,
      node.name,
      node.type === 'folder',
      ctx,
    );
    const rootPath = joinFsPath(target?.path, rootName);
    const newIds = new Map(subtree.map((n) => [n.id, randomUUID()]));
    const copiedKeys: string[] = [];
    try {
      const data: Prisma.FsNodeCreateManyInput[] = [];
      for (const n of subtree) {
        let storageKey: string | null = null;
        if (n.storageKey) {
          storageKey = this.newStorageKey(ctx);
          await this.storage.copy(n.storageKey, storageKey);
          copiedKeys.push(storageKey);
        }
        const isRoot = n.id === node.id;
        data.push({
          id: newIds.get(n.id)!,
          branchId: ctx.branchId,
          name: isRoot ? rootName : n.name,
          type: n.type,
          parentId: isRoot ? (target?.id ?? null) : newIds.get(n.parentId!)!,
          path: isRoot ? rootPath : rootPath + n.path.slice(node.path.length),
          storageKey,
          mimeType: n.mimeType,
          size: n.size,
          ownerId: ctx.username,
        });
      }
      await this.prisma.fsNode.createMany({ data });
    } catch (error) {
      await Promise.all(copiedKeys.map((k) => this.storage.delete(k)));
      throw error;
    }
    return this.toDto(await this.getNode(newIds.get(node.id)!, ctx));
  }

  /** Soft delete cả cây con (thùng rác). File thật trên storage được giữ lại. */
  async remove(id: string, ctx: Ctx) {
    const node = await this.getNode(id, ctx);
    await this.assertCanModify(node, ctx);
    const { count } = await this.prisma.fsNode.updateMany({
      where: {
        branchId: ctx.branchId,
        deletedAt: null,
        OR: [
          { id },
          ...(node.type === 'folder'
            ? [{ path: { startsWith: `${node.path}/` } }]
            : []),
        ],
      },
      data: { deletedAt: new Date() },
    });
    return { deleted: count };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private toDto(n: FsNode) {
    return {
      id: n.id,
      name: n.name,
      type: n.type as 'file' | 'folder',
      parentId: n.parentId,
      path: n.path,
      mimeType: n.mimeType,
      size: Number(n.size),
      ownerId: n.ownerId,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    };
  }

  private async getNode(id: string, ctx: Ctx) {
    const node = await this.prisma.fsNode.findFirst({
      where: { id, branchId: ctx.branchId, deletedAt: null },
    });
    if (!node) throw new NotFoundException('Không tìm thấy file/thư mục');
    return node;
  }

  /** null/undefined/"" = thư mục gốc. */
  private async getFolder(id: string | null | undefined, ctx: Ctx) {
    if (!id) return null;
    const node = await this.getNode(id, ctx);
    if (node.type !== 'folder')
      throw new BadRequestException('Đích phải là thư mục');
    return node;
  }

  private parentPathOf(node: FsNode) {
    return (
      node.path.slice(0, node.path.length - node.name.length - 1) ||
      FS_ROOT_PATH
    );
  }

  private async siblingNames(
    parentId: string | null,
    ctx: Ctx,
    exceptId?: string,
  ) {
    const siblings = await this.prisma.fsNode.findMany({
      where: {
        branchId: ctx.branchId,
        parentId,
        deletedAt: null,
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { name: true },
    });
    return new Set(siblings.map((s) => s.name.toLowerCase()));
  }

  private async nameTaken(
    parentId: string | null,
    name: string,
    ctx: Ctx,
    exceptId?: string,
  ) {
    return (await this.siblingNames(parentId, ctx, exceptId)).has(
      name.toLowerCase(),
    );
  }

  private async freeName(
    parentId: string | null,
    name: string,
    isFolder: boolean,
    ctx: Ctx,
    exceptId?: string,
  ) {
    return nextFreeFsName(
      name,
      await this.siblingNames(parentId, ctx, exceptId),
      isFolder,
    );
  }

  private async createFileNode(
    parent: FsNode | null,
    rawName: string,
    storageKey: string,
    mimeType: string | null,
    size: number,
    ctx: Ctx,
  ) {
    const name = await this.freeName(parent?.id ?? null, rawName, false, ctx);
    try {
      const node = await this.prisma.fsNode.create({
        data: {
          branchId: ctx.branchId,
          name,
          type: 'file',
          parentId: parent?.id ?? null,
          path: joinFsPath(parent?.path, name),
          storageKey,
          mimeType,
          size,
          ownerId: ctx.username,
        },
      });
      return this.toDto(node);
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  /** Người tạo, hoặc người có quyền FS_MANAGE, mới được đổi tên/di chuyển/xoá. */
  private async assertCanModify(node: FsNode, ctx: Ctx) {
    if (node.ownerId === ctx.username) return;
    const { user } = ctx;
    const canManage = Array.isArray(user.permissions)
      ? user.permissions.includes(FS_MANAGE_PERMISSION)
      : !!user.roleId &&
        (await this.prisma.rolePermission.count({
          where: {
            roleId: user.roleId,
            Permission: { code: FS_MANAGE_PERMISSION },
          },
        })) > 0;
    if (!canManage) {
      throw new ForbiddenException(
        'Bạn chỉ được sửa/xoá file, thư mục do mình tạo',
      );
    }
  }

  private storagePrefix(ctx: Ctx) {
    return `fs/${ctx.branchId}/${encodeURIComponent(ctx.username)}/`;
  }

  // Key là UUID, không chứa tên file: đổi tên/di chuyển chỉ sửa DB
  private newStorageKey(ctx: Ctx) {
    return `${this.storagePrefix(ctx)}${randomUUID()}`;
  }

  private assertAllowedExt(name: string) {
    if (BLOCKED_EXTS.has(extname(name).toLowerCase())) {
      throw new BadRequestException('Định dạng file không được phép upload');
    }
  }

  /** Trả về mime theo nội dung thật (nếu nhận diện được). */
  private async assertAllowedContent(head: Buffer, fallbackMime?: string) {
    const { fileTypeFromBuffer } = await import('file-type');
    const detected = await fileTypeFromBuffer(head);
    if (detected && BLOCKED_DETECTED_EXTS.has(detected.ext)) {
      throw new BadRequestException(
        'Nội dung file là file thực thi, không được phép upload',
      );
    }
    return detected?.mime ?? (fallbackMime || null);
  }

  private assertFileSize(size: number) {
    const maxMb = Number(this.config.get('FS_MAX_FILE_MB')) || 2048;
    if (size > maxMb * MB)
      throw new BadRequestException(`File vượt quá ${maxMb}MB`);
  }

  private quotaBytes() {
    return (Number(this.config.get('FS_USER_QUOTA_MB')) || 10240) * MB;
  }

  private async usedBytes(ctx: Ctx) {
    const agg = await this.prisma.fsNode.aggregate({
      where: { ownerId: ctx.username, deletedAt: null },
      _sum: { size: true },
    });
    return Number(agg._sum.size ?? 0);
  }

  private async assertQuota(extra: number, ctx: Ctx) {
    const used = await this.usedBytes(ctx);
    const total = this.quotaBytes();
    if (used + extra > total) {
      throw new BadRequestException(
        `Vượt hạn mức dung lượng (${(used / MB).toFixed(0)}/${(total / MB).toFixed(0)}MB)`,
      );
    }
  }
}
