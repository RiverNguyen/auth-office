import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';

// file-type là ESM — jest không dynamic import được; magic-byte vẫn chạy trong util thật
jest.mock('../fs/upload-safety.util', () => {
  const actual = jest.requireActual('../fs/upload-safety.util');
  return {
    ...actual,
    assertSafeUploadContent: jest.fn(async (_head: Buffer, mime?: string | null) => mime ?? null),
  };
});

import { HrFilesService, folderPaths } from './hr-files.service';
import { withHrManagerGrant } from './hr-managers';
import { InternalApiGuard, tokenMatches } from './internal-api.guard';
import { InternalApiExceptionFilter } from './internal-api.filter';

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

function setup(env: Record<string, string> = {}) {
  const prisma = fakePrisma();
  const { Readable } = require('stream') as typeof import('stream');
  const storage = {
    put: jest.fn(),
    delete: jest.fn(),
    getStream: jest.fn(async () => Readable.from(['x'])),
    presignDownload: jest.fn(async () => 'url'),
  };
  const supplier = {
    findById: async (id: number) =>
      ({ 1: { id: 1, username: 'NV.A' }, 9: { id: 9, username: 'hr' } })[id] ??
      null,
    findManyByUsernames: async () => new Map(),
  };
  const virusScan = { scanBuffer: jest.fn(), scanStream: jest.fn(), scanFile: jest.fn() };
  const service = new HrFilesService(
    prisma,
    storage as any,
    supplier as any,
    new ConfigService(env),
    { getUserAccounts: async () => [] } as any,
    virusScan as any,
  );
  return { prisma, service, storage, virusScan };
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

  it('HR_FILES_MANAGERS cấp quyền HR theo username, người khác chỉ thấy hồ sơ của mình', async () => {
    const { service } = setup({ HR_FILES_MANAGERS: ' TuanDH, giangdg ' });
    const as = (sub: string, permissions: string[] = []) =>
      service.actor({ sub, permissions } as any);
    expect((await as('tuandh')).canManage).toBe(true);
    expect((await as('GIANGDG')).canManage).toBe(true);
    expect((await as('nv.a')).canManage).toBe(false);
    expect((await as('nv.a', ['HR_FILES_MANAGE'])).canManage).toBe(true);
  });

  it('folder nhân viên lấy tên thật: Supplier nếu có, không thì Bravo', async () => {
    const { service, prisma } = setup();
    (prisma.hrFileNode as any).groupBy = async () => [
      { employeeUsername: 'nv.a', _count: { _all: 2 }, _sum: { size: 300 }, _max: { updatedAt: new Date('2026-11-01T00:00:00Z') } },
      { employeeUsername: 'nv.b', _count: { _all: 1 }, _sum: { size: 5 }, _max: { updatedAt: null } },
      { employeeUsername: 'nv.c', _count: { _all: 1 }, _sum: { size: null }, _max: { updatedAt: null } },
    ];
    (service as any).supplierUsers.findManyByUsernames = async () =>
      new Map([
        ['nv.a', { fullName: 'nv.a' }], // Supplier không có tên → rơi về username
        ['nv.b', { fullName: 'Trần B' }],
      ]);
    (service as any).bravoEmployees.getUserAccounts = async () => [
      { UserName: 'NV.A', FullName: 'Nguyễn A', Ma_CbNv: 'NV001' },
      { UserName: 'nv.moi', FullName: 'Lê Mới' }, // chưa có hồ sơ vẫn hiện để HR upload
    ];
    expect(await service.employees(HR)).toEqual([
      { username: 'nv.a', fullName: 'Nguyễn A', code: 'NV001', fileCount: 2, size: 300, updatedAt: new Date('2026-11-01T00:00:00Z') },
      { username: 'nv.b', fullName: 'Trần B', code: null, fileCount: 1, size: 5, updatedAt: null },
      { username: 'nv.c', fullName: null, code: null, fileCount: 1, size: 0, updatedAt: null },
      { username: 'nv.moi', fullName: 'Lê Mới', code: null, fileCount: 0, size: 0, updatedAt: null },
    ]);

    (service as any).bravoEmployees.getUserAccounts = async () => {
      throw new Error('bravo down');
    };
    expect((await service.employees(HR))[0].fullName).toBeNull();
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

  it('nhân viên chỉ xem/tải hồ sơ của mình; mọi thao tác ghi bị chặn, HR thì được', async () => {
    const { service } = setup();
    const { node } = await service.storeFile('nv.a', null, file('hd.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    expect((await service.list(A)).items.map((n) => n.id)).toEqual([node.id]);
    await expect(service.downloadUrl(A, node.id, true)).resolves.toBeTruthy();

    for (const write of [
      () => service.createFolder(A, undefined, null, 'Hợp đồng'),
      () => service.update(A, node.id, { name: 'x.pdf' }),
      () => service.update(A, node.id, { parentId: null }),
      () => service.remove(A, node.id),
      () => service.upload(A, undefined, null, file('a.pdf')),
    ])
      await expect(write()).rejects.toBeInstanceOf(ForbiddenException);

    // HR tạo folder, chuyển và đổi tên được; id giữ nguyên
    const folder = await service.createFolder(HR, 'nv.a', null, 'Hợp đồng');
    const moved = await service.update(HR, node.id, { parentId: folder.id });
    expect(moved.parentId).toBe(folder.id);
    const renamed = await service.update(HR, node.id, { name: 'hop-dong.pdf' });
    expect(renamed).toMatchObject({ id: node.id, name: 'hop-dong.pdf' });
  });

  it('không chuyển folder vào chính nó hoặc folder con', async () => {
    const { service } = setup();
    const parent = await service.createFolder(HR, 'nv.a', null, 'cha');
    const child = await service.createFolder(HR, 'nv.a', parent.id, 'con');
    await expect(
      service.update(HR, parent.id, { parentId: child.id }),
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

    const folder = await service.createFolder(HR, 'nv.a', null, 'f');
    const inFolder = await service.storeFile(
      'nv.a',
      folder.id,
      file('hop-dong.pdf'),
      opts,
    );
    const moved = await service.update(HR, inFolder.node.id, {
      parentId: null,
    });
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
    const folder = await service.createFolder(HR, 'nv.a', null, 'f');
    await service.storeFile('nv.a', folder.id, file('a.pdf'), {
      source: 'portal',
      createdBy: 'nv.a',
    });
    await expect(service.remove(HR, folder.id)).rejects.toThrow(
      'thư mục trống',
    );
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

describe('zipDownload', () => {
  it('HR zip được folder; nhân viên khác không lấy hồ sơ người khác', async () => {
    const { service, storage } = setup();
    const folder = await service.createFolder(HR, 'nv.a', null, 'CCCD');
    const { node } = await service.storeFile(
      'nv.a',
      folder.id,
      file('mat-truoc.jpg'),
      { source: 'portal', createdBy: 'nv.a' },
    );

    const { PassThrough } = require('stream') as typeof import('stream');
    const res = new PassThrough() as any;
    res.setHeader = jest.fn();
    await service.zipDownload(HR, [{ employee: 'nv.a', id: folder.id }], res);
    expect(storage.getStream).toHaveBeenCalledWith(node.storageKey);
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/zip',
    );

    await expect(
      service.zipDownload(B, [{ employee: 'nv.a' }], res),
    ).rejects.toBeInstanceOf(ForbiddenException);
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

describe('withHrManagerGrant', () => {
  it('cấp HR_FILES_MANAGE + FS_VIEW + FS_MANAGE cho username trong danh sách, không trùng, không phân biệt hoa thường', () => {
    expect(withHrManagerGrant(['A'], 'TuanDH', ' tuandh, giangdg ')).toEqual([
      'A',
      'HR_FILES_MANAGE',
      'FS_VIEW',
      'FS_MANAGE',
    ]);
    expect(
      withHrManagerGrant(['FS_VIEW', 'HR_FILES_MANAGE'], 'tuandh', 'tuandh'),
    ).toEqual(['FS_VIEW', 'HR_FILES_MANAGE', 'FS_MANAGE']);
    expect(withHrManagerGrant(['A'], 'nv.a', 'tuandh')).toEqual(['A']);
    expect(withHrManagerGrant(['A'], 'nv.a', undefined)).toEqual(['A']);
  });
});
