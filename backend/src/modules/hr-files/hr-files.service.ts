import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HrFileNode, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { extname } from 'path';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { SupplierUsersRepository } from '../sync/supplier-users.repository';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { HR_FILES_MANAGE_PERMISSION, withHrManagerGrant } from './hr-managers';

export { HR_FILES_MANAGE_PERMISSION };
import { FsStorageService } from '../fs/fs-storage.service';
import { nextFreeFsName, normalizeFsName } from '../fs/fs-path.util';
import { BLOCKED_DETECTED_EXTS, BLOCKED_EXTS } from '../fs/fs.service';
import type { UploadedMemoryFile } from '../fs/fs.service';

const MB = 1024 * 1024;

export type HrActor = { username: string; canManage: boolean };
export type HrSource = 'portal' | 'office';
type StoreOptions = {
  source: HrSource;
  createdBy: string;
  note?: string | null;
  externalKey?: string | null;
  createdAt?: Date;
};

/** Lỗi có `code` cố định: filter nội bộ đổi thành error_code, filter chung vẫn trả message. */
export const hrErrors = {
  validation: (detail: string) =>
    new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `Dữ liệu không hợp lệ: ${detail}.`,
    }),
  userNotFound: () =>
    new NotFoundException({
      code: 'USER_NOT_FOUND',
      message: 'Không tìm thấy nhân viên tương ứng với supplier_user_id.',
    }),
  fileNotFound: () =>
    new NotFoundException({
      code: 'FILE_NOT_FOUND',
      message: 'Không tìm thấy tài liệu.',
    }),
};

export const lower = (s: string) => s.trim().toLowerCase();

@Injectable()
export class HrFilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FsStorageService,
    private readonly supplierUsers: SupplierUsersRepository,
    private readonly config: ConfigService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  maxFileBytes() {
    return (Number(this.config.get('HR_FILE_MAX_MB')) || 50) * MB;
  }

  // ── Định danh supplier_user_id ⇔ username ─────────────────────────────────

  /** Supplier SQL lỗi thì ném (→ 500 INTERNAL_ERROR), không giả thành USER_NOT_FOUND: Portal coi đó là lỗi dữ liệu. */
  async usernameOf(supplierUserId: number): Promise<string | null> {
    const user = await this.supplierUsers.findById(supplierUserId, true);
    return user ? lower(user.username) : null;
  }

  async requireEmployee(supplierUserId: number) {
    const username = await this.usernameOf(supplierUserId);
    if (!username) throw hrErrors.userNotFound();
    return username;
  }

  async requireActor(supplierUserId: number, field: string) {
    const username = await this.usernameOf(supplierUserId);
    if (!username)
      throw hrErrors.validation(`${field} không tương ứng với nhân viên nào`);
    return username;
  }

  async supplierIdsOf(usernames: string[]) {
    const map = await this.supplierUsers.findManyByUsernames(usernames);
    return (username: string) => map.get(lower(username))?.id ?? null;
  }

  // ── Ghi file (dùng chung cho API nội bộ và HR upload trên Office) ─────────

  findByExternalKey(externalKey: string) {
    return this.prisma.hrFileNode.findFirst({ where: { externalKey } });
  }

  /** Ghi file vào folder của nhân viên. `created=false` khi external_key đã có (trả bản cũ). */
  async storeFile(
    employee: string,
    parentId: string | null,
    file: UploadedMemoryFile,
    opts: StoreOptions,
  ): Promise<{ node: HrFileNode; created: boolean }> {
    let name: string;
    try {
      name = normalizeFsName(file.originalname);
    } catch (error) {
      throw hrErrors.validation(`original_name: ${(error as Error).message}`);
    }
    if (BLOCKED_EXTS.has(extname(name).toLowerCase()))
      throw hrErrors.validation('định dạng file không được phép');
    if (file.size > this.maxFileBytes())
      throw new PayloadTooLargeException({
        code: 'FILE_TOO_LARGE',
        message: `Tệp vượt quá dung lượng cho phép (${this.maxFileBytes() / MB} MB).`,
      });
    const detected = await this.detectType(file.buffer);
    if (detected && BLOCKED_DETECTED_EXTS.has(detected.ext))
      throw hrErrors.validation('nội dung file là file thực thi');

    const storageKey = `hr/${randomUUID()}`;
    const mimeType = detected?.mime ?? (file.mimetype || null);
    await this.storage.put(storageKey, file.buffer, mimeType ?? undefined);
    try {
      const node = await this.prisma.hrFileNode.create({
        data: {
          employeeUsername: employee,
          parentId,
          type: 'file',
          name: await this.freeName(employee, parentId, name, false),
          storageKey,
          mimeType,
          size: file.size,
          checksumSha256: createHash('sha256')
            .update(file.buffer)
            .digest('hex'),
          source: opts.source,
          externalKey: opts.externalKey || null,
          note: opts.note || null,
          createdBy: opts.createdBy,
          ...(opts.createdAt && { createdAt: opts.createdAt }),
        },
      });
      return { node, created: true };
    } catch (error) {
      await this.storage.delete(storageKey);
      // Hai request cùng external_key chạy song song: request sau trả bản đã có
      if (
        opts.externalKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.findByExternalKey(opts.externalKey);
        if (existing) return { node: existing, created: false };
      }
      throw error;
    }
  }

  /** Nhận diện loại file theo nội dung (bắt file thực thi bị đổi đuôi). */
  protected async detectType(buffer: Buffer) {
    const { fileTypeFromBuffer } = await import('file-type');
    return fileTypeFromBuffer(buffer.subarray(0, 4100));
  }

  // ── API nội bộ cho Portal ────────────────────────────────────────────────

  async listEmployeeFiles(employee: string, source?: HrSource) {
    const nodes = await this.prisma.hrFileNode.findMany({
      where: { employeeUsername: employee, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    const pathOf = folderPaths(nodes);
    return nodes
      .filter((n) => n.type === 'file' && (!source || n.source === source))
      .map((n) => ({ node: n, folderPath: pathOf(n.parentId) }));
  }

  /** File đang hiển thị (chưa ẩn); không có thì 404 như nhau để không lộ id đã ẩn. */
  async visibleFile(id: string) {
    const node = await this.prisma.hrFileNode.findFirst({
      where: { id, type: 'file', deletedAt: null },
    });
    if (!node?.storageKey) throw hrErrors.fileNotFound();
    return node;
  }

  openStream(node: HrFileNode) {
    return this.storage.getStream(node.storageKey!);
  }

  async hideFromPortal(id: string, deletedBy: string) {
    const node = await this.prisma.hrFileNode.findFirst({
      where: { id, type: 'file' },
    });
    if (!node) throw hrErrors.fileNotFound();
    if (node.source !== 'portal')
      throw new ConflictException({
        code: 'NOT_PORTAL_FILE',
        message:
          'Tài liệu không do Portal tải lên nên không thể ẩn qua API này.',
      });
    if (node.deletedAt) return;
    await this.prisma.hrFileNode.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy },
    });
  }

  // ── Giao diện Office (nhân viên + HR) ────────────────────────────────────

  async actor(user: JwtUser): Promise<HrActor> {
    const username = lower(user.sub);
    // Token cũ (trước khi thêm vào HR_FILES_MANAGERS) chưa có quyền → vẫn xét env để khỏi bắt đăng nhập lại
    const listed =
      withHrManagerGrant([], username, this.config.get('HR_FILES_MANAGERS'))
        .length > 0;
    const canManage =
      listed ||
      (Array.isArray(user.permissions)
        ? user.permissions.includes(HR_FILES_MANAGE_PERMISSION)
        : !!user.roleId &&
          (await this.prisma.rolePermission.count({
            where: {
              roleId: user.roleId,
              Permission: { code: HR_FILES_MANAGE_PERMISSION },
            },
          })) > 0);
    return { username, canManage };
  }

  /** Nhân viên chỉ xem/tải hồ sơ của mình; mọi thao tác ghi trên Office là của HR. */
  private requireManager(actor: HrActor) {
    if (!actor.canManage)
      throw new ForbiddenException('Bạn chỉ được xem và tải hồ sơ');
  }

  /** Nhân viên chỉ được xem folder của mình; HR chọn nhân viên bất kỳ. */
  employeeFor(actor: HrActor, requested?: string) {
    const employee = requested ? lower(requested) : actor.username;
    if (employee !== actor.username && !actor.canManage)
      throw new ForbiddenException('Bạn chỉ xem được hồ sơ của mình');
    return employee;
  }

  /** Mọi nhân viên (tài khoản Bravo đang hoạt động) + ai đã có hồ sơ, để HR upload cả cho người chưa có file. */
  async employees(actor: HrActor) {
    if (!actor.canManage) throw new ForbiddenException();
    const [rows, accounts] = await Promise.all([
      this.prisma.hrFileNode.groupBy({
        by: ['employeeUsername'],
        where: { deletedAt: null, type: 'file' },
        _count: { _all: true },
        _sum: { size: true },
        _max: { updatedAt: true },
      }),
      // Bravo lỗi thì vẫn liệt kê người đã có hồ sơ, chỉ thiếu tên
      this.bravoEmployees.getUserAccounts().catch(() => []),
    ]);
    const counts = new Map(rows.map((r) => [r.employeeUsername, r._count._all]));
    const stats = new Map(rows.map((r) => [r.employeeUsername, r]));
    const bravo = new Map<string, string | null>();
    const codes = new Map<string, string>();
    for (const a of accounts) {
      const u = lower(a.UserName ?? '');
      if (!u) continue;
      if (!bravo.get(u)) bravo.set(u, a.FullName?.trim() || null);
      if (a.Ma_CbNv?.trim() && !codes.has(u)) codes.set(u, a.Ma_CbNv.trim());
    }
    const supplier = await this.supplierUsers.findManyByUsernames([...counts.keys()]);
    // Supplier rơi về username khi profile không có tên → lấy tên thật từ Bravo
    const nameOf = (u: string) => {
      const s = supplier.get(u)?.fullName?.trim();
      return (s && s.toLowerCase() !== u ? s : bravo.get(u)) ?? null;
    };
    return [...new Set([...counts.keys(), ...bravo.keys()])]
      .map((u) => ({
        username: u,
        fullName: nameOf(u),
        code: codes.get(u) ?? null,
        fileCount: counts.get(u) ?? 0,
        size: Number(stats.get(u)?._sum.size ?? 0),
        updatedAt: stats.get(u)?._max.updatedAt ?? null,
      }))
      .sort((a, b) => a.username.localeCompare(b.username));
  }

  async list(actor: HrActor, employeeParam?: string, parentId?: string) {
    const employee = this.employeeFor(actor, employeeParam);
    if (parentId) await this.folderOf(employee, parentId);
    const nodes = await this.prisma.hrFileNode.findMany({
      where: {
        employeeUsername: employee,
        parentId: parentId ?? null,
        deletedAt: null,
      },
      orderBy: [{ type: 'desc' }, { name: 'asc' }],
    });
    return {
      employee,
      canManage: actor.canManage,
      breadcrumb: parentId ? await this.breadcrumb(employee, parentId) : [],
      items: nodes.map(toDto),
    };
  }

  /** Toàn bộ folder của nhân viên, để chọn đích khi chuyển. */
  async folders(actor: HrActor, employeeParam?: string) {
    const employee = this.employeeFor(actor, employeeParam);
    const folders = await this.prisma.hrFileNode.findMany({
      where: { employeeUsername: employee, type: 'folder', deletedAt: null },
    });
    const pathOf = folderPaths(folders);
    return folders
      .map((f) => ({ id: f.id, parentId: f.parentId, path: pathOf(f.id) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async createFolder(
    actor: HrActor,
    employeeParam: string | undefined,
    parentId: string | null | undefined,
    rawName: string,
  ) {
    this.requireManager(actor);
    const employee = this.employeeFor(actor, employeeParam);
    if (parentId) await this.folderOf(employee, parentId);
    const node = await this.prisma.hrFileNode.create({
      data: {
        employeeUsername: employee,
        parentId: parentId || null,
        type: 'folder',
        name: await this.freeName(
          employee,
          parentId || null,
          normalizeFsName(rawName),
          true,
        ),
        createdBy: actor.username,
      },
    });
    return toDto(node);
  }

  async upload(
    actor: HrActor,
    employeeParam: string | undefined,
    parentId: string | null | undefined,
    file: UploadedMemoryFile | undefined,
  ) {
    this.requireManager(actor);
    if (!file) throw new BadRequestException('Không tìm thấy file upload');
    const employee = this.employeeFor(actor, employeeParam);
    if (parentId) await this.folderOf(employee, parentId);
    const { node } = await this.storeFile(employee, parentId || null, file, {
      source: 'office',
      createdBy: actor.username,
    });
    return toDto(node);
  }

  async update(
    actor: HrActor,
    id: string,
    dto: { name?: string; parentId?: string | null },
  ) {
    this.requireManager(actor);
    const node = await this.nodeOf(actor, id);
    const renaming = dto.name !== undefined && dto.name !== node.name;

    const parentId =
      dto.parentId === undefined ? node.parentId : dto.parentId || null;
    if (parentId !== node.parentId && parentId) {
      await this.folderOf(node.employeeUsername, parentId);
      if (node.type === 'folder' && (await this.isInside(parentId, node.id)))
        throw new BadRequestException(
          'Không thể chuyển thư mục vào chính nó hoặc thư mục con',
        );
    }
    const name = await this.freeName(
      node.employeeUsername,
      parentId,
      renaming ? normalizeFsName(dto.name) : node.name,
      node.type === 'folder',
      node.id,
    );
    return toDto(
      await this.prisma.hrFileNode.update({
        where: { id },
        data: { name, parentId },
      }),
    );
  }

  /** Chỉ HR. Folder phải trống để không ẩn kèm file. */
  async remove(actor: HrActor, id: string) {
    this.requireManager(actor);
    const node = await this.nodeOf(actor, id);
    if (node.type === 'folder') {
      const children = await this.prisma.hrFileNode.count({
        where: { parentId: node.id, deletedAt: null },
      });
      if (children > 0)
        throw new BadRequestException('Chỉ xoá được thư mục trống');
    }
    await this.prisma.hrFileNode.update({
      where: { id },
      data: { deletedAt: new Date(), deletedBy: actor.username },
    });
    return { deleted: 1 };
  }

  async downloadUrl(actor: HrActor, id: string, inline: boolean) {
    const node = await this.nodeOf(actor, id);
    if (node.type !== 'file' || !node.storageKey)
      throw new BadRequestException('Chỉ tải được file');
    return {
      url: await this.storage.presignDownload(
        node.storageKey,
        node.name,
        inline,
      ),
    };
  }

  // ── Nội bộ ───────────────────────────────────────────────────────────────

  /** Node người dùng được thấy; của người khác thì báo không tìm thấy, không lộ là có tồn tại. */
  private async nodeOf(actor: HrActor, id: string) {
    const node = await this.prisma.hrFileNode.findFirst({
      where: { id, deletedAt: null },
    });
    if (!node || (!actor.canManage && node.employeeUsername !== actor.username))
      throw new NotFoundException('Không tìm thấy file/thư mục');
    return node;
  }

  private async folderOf(employee: string, id: string) {
    const node = await this.prisma.hrFileNode.findFirst({
      where: { id, employeeUsername: employee, deletedAt: null },
    });
    if (!node) throw new NotFoundException('Không tìm thấy thư mục');
    if (node.type !== 'folder')
      throw new BadRequestException('Đích phải là thư mục');
    return node;
  }

  /** true nếu `folderId` là `ancestorId` hoặc nằm bên trong nó. */
  private async isInside(folderId: string, ancestorId: string) {
    let current: string | null = folderId;
    for (let depth = 0; current && depth < 100; depth++) {
      if (current === ancestorId) return true;
      const parent: { parentId: string | null } | null =
        await this.prisma.hrFileNode.findUnique({
          where: { id: current },
          select: { parentId: true },
        });
      current = parent?.parentId ?? null;
    }
    return false;
  }

  private async breadcrumb(employee: string, folderId: string) {
    const folders = await this.prisma.hrFileNode.findMany({
      where: { employeeUsername: employee, type: 'folder', deletedAt: null },
      select: { id: true, name: true, parentId: true },
    });
    const byId = new Map(folders.map((f) => [f.id, f]));
    const trail: { id: string; name: string }[] = [];
    for (let f = byId.get(folderId); f && trail.length < 100; ) {
      trail.unshift({ id: f.id, name: f.name });
      f = f.parentId ? byId.get(f.parentId) : undefined;
    }
    return trail;
  }

  private async freeName(
    employee: string,
    parentId: string | null,
    name: string,
    isFolder: boolean,
    exceptId?: string,
  ) {
    const siblings = await this.prisma.hrFileNode.findMany({
      where: {
        employeeUsername: employee,
        parentId,
        deletedAt: null,
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { name: true },
    });
    return nextFreeFsName(
      name,
      new Set(siblings.map((s) => s.name.toLowerCase())),
      isFolder,
    );
  }
}

/** Đường dẫn folder hiển thị cho Portal: "/" là gốc folder nhân viên, "/Hop-dong/2026" là folder con. */
export function folderPaths(
  nodes: Pick<HrFileNode, 'id' | 'name' | 'parentId' | 'type'>[],
) {
  const folders = new Map(
    nodes.filter((n) => n.type === 'folder').map((n) => [n.id, n]),
  );
  return (folderId: string | null) => {
    const parts: string[] = [];
    for (
      let f = folderId ? folders.get(folderId) : undefined;
      f && parts.length < 100;
      f = f.parentId ? folders.get(f.parentId) : undefined
    )
      parts.unshift(f.name);
    return `/${parts.join('/')}`;
  };
}

function toDto(n: HrFileNode) {
  return {
    id: n.id,
    employeeUsername: n.employeeUsername,
    parentId: n.parentId,
    type: n.type,
    name: n.name,
    mimeType: n.mimeType,
    size: Number(n.size),
    source: n.source,
    note: n.note,
    createdBy: n.createdBy,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}
