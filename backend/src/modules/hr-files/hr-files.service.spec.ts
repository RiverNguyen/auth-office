import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { HrFilesService, folderPaths } from './hr-files.service';
import { InternalApiGuard, tokenMatches } from './internal-api.guard';
import { InternalApiExceptionFilter } from './internal-api.filter';

// file-type là ESM, jest không import() được
jest
  .spyOn(HrFilesService.prototype as any, 'detectType')
  .mockResolvedValue(undefined);

type Row = Record<string, any>;

/** Prisma giả cho bảng hrFileNode: where chỉ cần so bằng và { not }. */
function fakePrisma() {
  const rows: Row[] = [];
  const match = (r: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) =>
      v && typeof v === 'object' && 'not' in v ? r[k] !== v.not : r[k] === v,
    );
  const hrFileNode = {
    rows,
    findFirst: async ({ where }: any) =>
      rows.find((r) => match(r, where)) ?? null,
    findUnique: async ({ where }: any) =>
      rows.find((r) => r.id === where.id) ?? null,
    findMany: async ({ where }: any) => rows.filter((r) => match(r, where)),
    count: async ({ where }: any) => rows.filter((r) => match(r, where)).length,
    create: async ({ data }: any) => {
      if (
        data.externalKey &&
        rows.some((r) => r.externalKey === data.externalKey)
      )
        throw new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
        });
      const row = {
        id: randomUUID(),
        parentId: null,
        storageKey: null,
        source: null,
        externalKey: null,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        size: 0,
        ...data,
      };
      rows.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const row = rows.find((r) => r.id === where.id)!;
      return Object.assign(row, data);
    },
  };
  return { hrFileNode, rolePermission: { count: async () => 0 } } as any;
}

const file = (name: string) => ({
  originalname: name,
  mimetype: 'application/pdf',
  size: 3,
  buffer: Buffer.from('abc'),
});

function setup() {
  const prisma = fakePrisma();
  const storage = {
    put: jest.fn(),
    delete: jest.fn(),
    presignDownload: jest.fn(async () => 'url'),
  };
  const supplier = {
    findById: async (id: number) =>
      ({ 1: { id: 1, username: 'NV.A' }, 9: { id: 9, username: 'hr' } })[id] ??
      null,
    findManyByUsernames: async () => new Map(),
  };
  const service = new HrFilesService(
    prisma,
    storage as any,
    supplier as any,
    new ConfigService({}),
  );
  return { prisma, service, storage };
}

const A = { username: 'nv.a', canManage: false };
const B = { username: 'nv.b', canManage: false };
const HR = { username: 'hr', canManage: true };

describe('HrFilesService', () => {
  it('quy đổi supplier_user_id sang username viết thường, lạ thì USER_NOT_FOUND', async () => {
    const { service } = setup();
    expect(await service.requireEmployee(1)).toBe('nv.a');
    await expect(service.requireEmployee(2)).rejects.toMatchObject({
      response: { code: 'USER_NOT_FOUND' },
    });
  });

  it('Supplier SQL lỗi thì ném lỗi hệ thống, không thành USER_NOT_FOUND', async () => {
    const { service } = setup();
    const down = new Error('supplier down');
    const findById = jest.fn(async () => {
      throw down;
    });
    (service as any).supplierUsers.findById = findById;
    await expect(service.requireEmployee(1)).rejects.toBe(down);
    expect(findById).toHaveBeenCalledWith(1, true);
  });

  it('API liệt kê trả mọi file đang hiển thị, kể cả trong folder con, không cắt bớt', async () => {
    const { service } = setup();
    const hr = await service.actor({
      sub: 'hr',
      permissions: ['HR_FILES_MANAGE'],
    } as any);
    const sub = await service.createFolder(hr, 'nv.a', null, 'Hop-dong');
    const ids: string[] = [];
    for (let i = 0; i < 120; i++) {
      const { node } = await service.storeFile(
        'nv.a',
        i % 2 ? sub.id : null,
        {
          originalname: `f${i}.pdf`,
          buffer: Buffer.from('x'),
          size: 1,
          mimetype: 'application/pdf',
        } as any,
        { source: 'portal', createdBy: 'nv.a' },
      );
      ids.push(node.id);
    }
    await service.update(hr, ids[0], { parentId: sub.id });
    const rows = await service.listEmployeeFiles('nv.a');
    expect(rows.map((r) => r.node.id).sort()).toEqual([...ids].sort());
    expect(rows.find((r) => r.node.id === ids[0])?.folderPath).toBe(
      '/Hop-dong',
    );
  });

  it('nhân viên B không xem được file của A kể cả khi biết id', async () => {
    const { service } = setup();
    const { node } = await service.storeFile('nv.a', null, file('cccd.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    await expect(service.downloadUrl(B, node.id, false)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(() => service.employeeFor(B, 'nv.a')).toThrow(ForbiddenException);
    await expect(service.downloadUrl(A, node.id, false)).resolves.toEqual({
      url: 'url',
    });
    await expect(service.downloadUrl(HR, node.id, false)).resolves.toEqual({
      url: 'url',
    });
  });

  it('nhân viên tạo folder con, chuyển file vào được; không đổi tên, upload hay ẩn file', async () => {
    const { service } = setup();
    const { node } = await service.storeFile('nv.a', null, file('hd.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    const folder = await service.createFolder(A, undefined, null, 'Hợp đồng');
    const moved = await service.update(A, node.id, { parentId: folder.id });
    expect(moved.parentId).toBe(folder.id);

    await expect(
      service.update(A, node.id, { name: 'x.pdf' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(A, node.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.upload(A, undefined, null, file('a.pdf')),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // HR đổi tên được, id giữ nguyên
    const renamed = await service.update(HR, node.id, { name: 'hop-dong.pdf' });
    expect(renamed).toMatchObject({ id: node.id, name: 'hop-dong.pdf' });
  });

  it('không chuyển folder vào chính nó hoặc folder con', async () => {
    const { service } = setup();
    const parent = await service.createFolder(A, undefined, null, 'cha');
    const child = await service.createFolder(A, undefined, parent.id, 'con');
    await expect(
      service.update(A, parent.id, { parentId: child.id }),
    ).rejects.toThrow('Không thể chuyển');
  });

  it('trùng tên trong folder thì thêm hậu tố (1), cả khi chuyển file', async () => {
    const { service } = setup();
    const opts = { source: 'portal' as const, createdBy: 'nv.a' };
    await service.storeFile('nv.a', null, file('hop-dong.pdf'), opts);
    const second = await service.storeFile(
      'nv.a',
      null,
      file('hop-dong.pdf'),
      opts,
    );
    expect(second.node.name).toBe('hop-dong (1).pdf');

    const folder = await service.createFolder(A, undefined, null, 'f');
    const inFolder = await service.storeFile(
      'nv.a',
      folder.id,
      file('hop-dong.pdf'),
      opts,
    );
    const moved = await service.update(A, inFolder.node.id, { parentId: null });
    expect(moved.name).toBe('hop-dong (2).pdf');
  });

  it('cùng external_key chạy song song chỉ tạo một bản', async () => {
    const { service, prisma, storage } = setup();
    const opts = {
      source: 'portal' as const,
      createdBy: 'nv.a',
      externalKey: 'portal:employee_document:57',
    };
    const first = await service.storeFile('nv.a', null, file('a.pdf'), opts);
    const second = await service.storeFile('nv.a', null, file('a.pdf'), opts);
    expect(first.created).toBe(true);
    expect(second).toMatchObject({
      created: false,
      node: { id: first.node.id },
    });
    expect(prisma.hrFileNode.rows).toHaveLength(1);
    expect(storage.delete).toHaveBeenCalledTimes(1);
  });

  it('ẩn qua API: chỉ file source=portal, gọi lại vẫn ok, đã ẩn thì không tải được', async () => {
    const { service } = setup();
    const portal = await service.storeFile('nv.a', null, file('a.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    const office = await service.storeFile('nv.a', null, file('b.pdf'), {
      source: 'office',
      createdBy: 'hr',
    });
    await expect(
      service.hideFromPortal(office.node.id, 'nv.a'),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.hideFromPortal(portal.node.id, 'nv.a');
    await service.hideFromPortal(portal.node.id, 'nv.a');
    await expect(service.visibleFile(portal.node.id)).rejects.toMatchObject({
      response: { code: 'FILE_NOT_FOUND' },
    });
    const listed = await service.listEmployeeFiles('nv.a');
    expect(listed.map((r) => r.node.id)).toEqual([office.node.id]);
  });

  it('chỉ xoá được folder trống', async () => {
    const { service } = setup();
    const folder = await service.createFolder(A, undefined, null, 'f');
    await service.storeFile('nv.a', folder.id, file('a.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    await expect(service.remove(A, folder.id)).rejects.toThrow('thư mục trống');
  });
});

describe('folderPaths', () => {
  it('ghép đường dẫn từ gốc folder nhân viên', () => {
    const pathOf = folderPaths([
      { id: '1', name: 'Hop-dong', parentId: null, type: 'folder' },
      { id: '2', name: '2026', parentId: '1', type: 'folder' },
    ]);
    expect(pathOf(null)).toBe('/');
    expect(pathOf('2')).toBe('/Hop-dong/2026');
  });
});

describe('InternalApiGuard', () => {
  const ctx = (headers: Record<string, string>, ip = '10.0.0.5') =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          headers,
          socket: { remoteAddress: `::ffff:${ip}` },
        }),
      }),
    }) as any;
  const guard = (env: Record<string, string>) =>
    new InternalApiGuard(new ConfigService(env));
  const env = {
    INTERNAL_API_TOKEN: 'secret',
    INTERNAL_ALLOWED_IPS: '10.0.0.5, 10.0.0.6',
  };

  it('đúng IP và token thì cho qua', () => {
    expect(guard(env).canActivate(ctx({ 'x-internal-token': 'secret' }))).toBe(
      true,
    );
    expect(
      guard(env).canActivate(
        ctx(
          { 'x-internal-token': 'secret', 'x-real-ip': '10.0.0.6' },
          '172.18.0.3',
        ),
      ),
    ).toBe(true);
  });

  it('IP ngoài danh sách, thiếu token hoặc chưa cấu hình đều bị chặn', () => {
    expect(() =>
      guard(env).canActivate(ctx({ 'x-internal-token': 'secret' }, '1.2.3.4')),
    ).toThrow(ForbiddenException);
    expect(() => guard(env).canActivate(ctx({}))).toThrow(
      'Token nội bộ không hợp lệ',
    );
    expect(() =>
      guard({}).canActivate(ctx({ 'x-internal-token': '' })),
    ).toThrow(ForbiddenException);
    expect(tokenMatches('secret', undefined)).toBe(false);
    expect(tokenMatches('secre', 'secret')).toBe(false);
  });
});

describe('InternalApiExceptionFilter', () => {
  const run = (exception: unknown) => {
    const res: any = { headersSent: false };
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    const filter = new InternalApiExceptionFilter({
      maxFileBytes: () => 50 * 1024 * 1024,
    } as any);
    filter.catch(exception, {
      switchToHttp: () => ({ getResponse: () => res }),
    } as any);
    return {
      status: res.status.mock.calls[0][0],
      body: res.json.mock.calls[0][0],
    };
  };

  it('trả { error_code, detail } theo hợp đồng', () => {
    const { BadRequestException, PayloadTooLargeException } =
      jest.requireActual('@nestjs/common');
    expect(
      run(new BadRequestException(['supplier_user_id must be an integer'])),
    ).toEqual({
      status: 400,
      body: {
        error_code: 'VALIDATION_ERROR',
        detail: 'Dữ liệu không hợp lệ: supplier_user_id must be an integer.',
      },
    });
    expect(run(new PayloadTooLargeException('File too large')).body).toEqual({
      error_code: 'FILE_TOO_LARGE',
      detail: 'Tệp vượt quá dung lượng cho phép (50 MB).',
    });
    expect(run(new Error('db down')).body).toEqual({
      error_code: 'INTERNAL_ERROR',
      detail: 'Lỗi hệ thống Office, vui lòng thử lại.',
    });
  });
});
