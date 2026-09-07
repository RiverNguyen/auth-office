import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { BravoPositionSyncService } from '../sync/bravo-position-sync.service';
import {
  BravoHrmOtherService,
  BravoJobTitleItem,
} from '../sync/bravo-hrm-other.service';
import { CreatePositionDto } from './dto/create-position.dto';

type PositionApiItem = BravoJobTitleItem & {
  description?: string | null;
  sortOrder?: number;
  /** Local `positions.id` mirror (workflow). */
  localId?: number | null;
  _count?: { Users: number };
};

type PositionUserItem = {
  username: string | null;
  employeeCode: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  departmentName: string | null;
  positionName: string | null;
  hasLocalAccount: boolean;
  localStatus: string | null;
  roleName: string | null;
};

@Injectable()
export class PositionsService {
  constructor(
    private prisma: PrismaService,
    private bravoPositionSync: BravoPositionSyncService,
    private bravoAccountSync: BravoAccountSyncService,
    private bravoEmployees: BravoEmployeeService,
    private bravoHrmOther: BravoHrmOtherService,
  ) {}

  /**
   * Danh sách chức danh từ Bravo B20HrmOther (Type=CVU, IsGroup=0, IsActive=1).
   * includeInactive: thêm các bản local chưa có trong list Bravo active (vd. đã ngưng trên Bravo
   * nhưng vẫn gắn user) — giống form admin user có thể hiện chức danh đang gán.
   */
  async findAll(currentUser: JwtUser, includeInactive = false) {
    let bravoItems: BravoJobTitleItem[] = [];
    let bravoAvailable = true;

    try {
      if (this.bravoHrmOther.isConfigured()) {
        bravoItems = await this.bravoHrmOther.listActiveJobTitles();
      }
    } catch {
      bravoAvailable = false;
      bravoItems = [];
    }

    let withCounts = await this.attachLocalMirrorIds(bravoItems);

    const needLocalCatalog =
      includeInactive || !bravoAvailable || bravoItems.length === 0;

    if (needLocalCatalog) {
      const branchFilter = includeInactive ? undefined : currentUser.branchId;
      const extras = await this.loadLocalPositionsMissingFromBravo(
        withCounts,
        branchFilter,
      );
      if (extras.length) {
        withCounts = [...withCounts, ...extras];
      }
    }

    if (!bravoAvailable && bravoItems.length === 0 && withCounts.length === 0) {
      withCounts = await this.loadLocalPositionsMissingFromBravo(
        [],
        currentUser.branchId,
      );
    }

    return {
      message: bravoAvailable
        ? 'Lấy danh sách chức danh thành công'
        : 'Lấy danh sách chức danh từ mirror local (Bravo không khả dụng)',
      data: withCounts,
    };
  }

  async findOne(id: number) {
    const item = await this.bravoHrmOther.findJobTitleById(id);
    if (!item) throw new NotFoundException('Chức danh không tồn tại');
    const [withCount] = await this.attachLocalMirrorIds([item]);
    return { message: 'Lấy chi tiết chức danh thành công', data: withCount };
  }

  async create(dto: CreatePositionDto, currentUser: JwtUser) {
    const created = await this.bravoHrmOther.createJobTitle({
      code: dto.code,
      name: dto.name,
    });
    await this.mirrorLocalPosition(created, currentUser.branchId);
    const [withCount] = await this.attachLocalMirrorIds([created]);
    return { message: 'Tạo chức danh thành công', data: withCount };
  }

  async update(id: number, dto: CreatePositionDto, currentUser?: JwtUser) {
    const updated = await this.bravoHrmOther.updateJobTitle(id, {
      code: dto.code,
      name: dto.name,
    });
    await this.mirrorLocalPosition(updated, currentUser?.branchId);
    const [withCount] = await this.attachLocalMirrorIds([updated]);
    return {
      message: 'Cập nhật chức danh thành công',
      data: withCount,
    };
  }

  async remove(id: number) {
    await this.bravoHrmOther.deactivateJobTitle(id);

    const local = await this.prisma.position.findFirst({
      where: { bravoId: id },
    });
    if (local) {
      await this.prisma.position.update({
        where: { id: local.id },
        data: { status: 'inactive' },
      });
    }

    return {
      message: 'Đã ngừng hoạt động chức danh',
      data: local
        ? {
            id,
            bravoId: id,
            code: local.code,
            name: local.name,
            bravoRowId: local.bravoRowId,
            status: 'inactive',
            _count: {
              Users: await this.countActiveUsersByPositionRowId(
                local.bravoRowId,
              ),
            },
          }
        : null,
    };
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
        `Đồng bộ chức danh Bravo → B-Office hoàn tất: tạo ${result.created}, cập nhật ${result.updated}, bỏ qua ${result.skipped}. ` +
        `Gắn chức danh cho người dùng: ${storedBackfill.updated + bravoBackfill.updated}`,
      data: { ...result, userBackfill: { storedBackfill, bravoBackfill } },
    };
  }

  async findUsers(id: number, rowId?: string) {
    const position = await this.resolvePositionForUsers(id, rowId);
    if (!position) {
      throw new NotFoundException('Chức danh không tồn tại');
    }

    const bravoRowId = position.bravoRowId?.trim();
    if (!bravoRowId || !this.bravoEmployees.isConfigured()) {
      return {
        message: 'Lấy danh sách nhân viên theo chức danh thành công',
        data: [],
        metadata: { total: 0 },
      };
    }

    const employeeCodes =
      await this.bravoEmployees.findEmployeeCodesByJobPositionRowId(
        bravoRowId,
      );
    const [employees, accounts] = await Promise.all([
      this.bravoEmployees.findEmployeesByCodes(employeeCodes),
      this.bravoEmployees.getUserAccounts(),
    ]);

    const accountByCode = new Map(
      accounts
        .map((account) => {
          const code = account.Ma_CbNv?.trim().toLowerCase();
          return code ? [code, account] : null;
        })
        .filter((entry): entry is [string, (typeof accounts)[number]] =>
          Boolean(entry),
        ),
    );
    const usernames = accounts
      .filter((account) =>
        employeeCodes.some(
          (code) =>
            code.trim().toLowerCase() ===
            account.Ma_CbNv?.trim().toLowerCase(),
        ),
      )
      .map((account) => account.UserName?.trim())
      .filter((username): username is string => !!username);

    const localUsers = usernames.length
      ? await this.prisma.userRole.findMany({
          where: {
            username: { in: usernames },
            deletedAt: null,
          },
          select: {
            username: true,
            status: true,
            Role: { select: { name: true } },
          },
        })
      : [];
    const localByUsername = new Map(
      localUsers.map((user) => [user.username.trim().toLowerCase(), user]),
    );

    const data: PositionUserItem[] = employees.map((employee) => {
      const account = accountByCode.get(employee.Code.trim().toLowerCase());
      const username = account?.UserName?.trim() || null;
      const local = username
        ? localByUsername.get(username.toLowerCase())
        : undefined;
      return {
        username,
        employeeCode: employee.Code.trim(),
        fullName:
          employee.Name?.trim() ||
          account?.FullName?.trim() ||
          username ||
          employee.Code.trim(),
        email: employee.email?.trim() || null,
        phone: employee.tel?.trim() || null,
        departmentName: employee.DeptName0?.trim() || null,
        positionName:
          employee.JobTitleName0?.trim() ||
          employee.Name2?.trim() ||
          position.name,
        hasLocalAccount: Boolean(local),
        localStatus: local?.status ?? null,
        roleName: local?.Role?.name ?? null,
      };
    });

    return {
      message: 'Lấy danh sách nhân viên theo chức danh thành công',
      data,
      metadata: { total: data.length },
    };
  }

  /** Attach local mirror ids and count active local users mapped from Bravo position RowId. */
  private async attachLocalMirrorIds(
    items: BravoJobTitleItem[],
  ): Promise<PositionApiItem[]> {
    if (items.length === 0) return [];

    const bravoIds = items.map((i) => i.bravoId);
    const rowIds = items
      .map((i) => i.bravoRowId.trim())
      .filter(Boolean);

    const locals = await this.prisma.position.findMany({
      where: {
        OR: [
          { bravoId: { in: bravoIds } },
          ...(rowIds.length ? [{ bravoRowId: { in: rowIds } }] : []),
        ],
      },
      select: {
        id: true,
        bravoId: true,
        bravoRowId: true,
      },
    });

    const localIdByBravoId = new Map<number, number>();
    const localIdByRowId = new Map<string, number>();
    for (const local of locals) {
      if (local.bravoId != null) {
        localIdByBravoId.set(local.bravoId, local.id);
      }
      const rowId = local.bravoRowId?.trim().toLowerCase();
      if (rowId) {
        localIdByRowId.set(rowId, local.id);
      }
    }

    const userCountByRowId = await this.countActiveUsersByPositionRowIds(rowIds);

    return items.map((item) => {
      const rowKey = item.bravoRowId.trim().toLowerCase();
      return {
        ...item,
        localId:
          localIdByBravoId.get(item.bravoId) ??
          localIdByRowId.get(rowKey) ??
          null,
        _count: { Users: userCountByRowId.get(rowKey) ?? 0 },
      };
    });
  }

  /** Chức danh local chưa có trong list Bravo active. */
  private async loadLocalPositionsMissingFromBravo(
    bravoItems: PositionApiItem[],
    branchId?: number | null,
  ): Promise<PositionApiItem[]> {
    const seenBravoIds = new Set(
      bravoItems
        .map((i) => i.bravoId)
        .filter((id): id is number => id != null && id > 0),
    );
    const seenRowIds = new Set(
      bravoItems
        .map((i) => i.bravoRowId?.trim().toLowerCase())
        .filter((id): id is string => !!id),
    );

    const locals = await this.prisma.position.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        OR: [{ bravoId: { not: null } }, { bravoRowId: { not: null } }],
      },
      orderBy: [{ code: 'asc' }, { name: 'asc' }],
    });

    const countByRowId = await this.countActiveUsersByPositionRowIds(
      locals
        .map((local) => local.bravoRowId?.trim())
        .filter((rowId): rowId is string => !!rowId),
    );

    return locals
      .filter((local) => {
        if (local.bravoId != null && seenBravoIds.has(local.bravoId)) {
          return false;
        }
        const rowId = local.bravoRowId?.trim().toLowerCase();
        if (rowId && seenRowIds.has(rowId)) return false;
        return true;
      })
      .map((local) => ({
        id: local.bravoId ?? local.id,
        bravoId: local.bravoId ?? local.id,
        code: local.code,
        name: local.name,
        bravoRowId: local.bravoRowId ?? local.code,
        status: (local.status === 'active' ? 'active' : 'inactive') as
          | 'active'
          | 'inactive',
        localId: local.id,
        _count: {
          Users: countByRowId.get(local.bravoRowId?.trim().toLowerCase() ?? '') ?? 0,
        },
      }));
  }

  private async countActiveUsersByPositionRowId(
    bravoRowId?: string | null,
  ): Promise<number> {
    const rowId = bravoRowId?.trim();
    if (!rowId) return 0;
    return (
      (await this.countActiveUsersByPositionRowIds([rowId])).get(
        rowId.toLowerCase(),
      ) ?? 0
    );
  }

  private async countActiveUsersByPositionRowIds(
    bravoRowIds: string[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    const uniqueRowIds = [
      ...new Set(
        bravoRowIds
          .map((rowId) => rowId.trim())
          .filter(Boolean)
          .map((rowId) => rowId.toLowerCase()),
      ),
    ];
    if (!this.bravoEmployees.isConfigured() || uniqueRowIds.length === 0) {
      return result;
    }

    for (const rowKey of uniqueRowIds) {
      const employeeCodes =
        await this.bravoEmployees.findEmployeeCodesByJobPositionRowId(rowKey);
      const usernames =
        await this.bravoEmployees.findUsernamesByEmployeeCodes(employeeCodes);
      if (usernames.length === 0) {
        result.set(rowKey, 0);
        continue;
      }

      const count = await this.prisma.userRole.count({
        where: {
          username: { in: usernames },
          status: 'active',
          deletedAt: null,
        },
      });
      result.set(rowKey, count);
    }

    return result;
  }

  private async resolvePositionForUsers(id: number, rowId?: string) {
    const normalizedRowId = rowId?.trim();
    const byRowId = normalizedRowId
      ? await this.prisma.position.findFirst({
          where: { bravoRowId: normalizedRowId },
          select: { id: true, name: true, bravoRowId: true },
        })
      : null;
    if (byRowId) return byRowId;

    const byLocalId = await this.prisma.position.findUnique({
      where: { id },
      select: { id: true, name: true, bravoRowId: true },
    });
    if (byLocalId) return byLocalId;

    if (!normalizedRowId) {
      const bravoItem = await this.bravoHrmOther.findJobTitleById(id);
      if (bravoItem) {
        return {
          id,
          name: bravoItem.name,
          bravoRowId: bravoItem.bravoRowId,
        };
      }
    }

    return null;
  }

  /** Giữ mirror local cho workflow / catalog. */
  private async mirrorLocalPosition(
    item: BravoJobTitleItem,
    branchId?: number | null,
  ) {
    const existing =
      (await this.prisma.position.findFirst({
        where: { bravoId: item.bravoId },
      })) ??
      (await this.prisma.position.findFirst({
        where: {
          bravoRowId: item.bravoRowId,
          ...(branchId ? { branchId } : {}),
        },
      }));

    const data = {
      code: item.code.slice(0, 20),
      name: item.name.slice(0, 100),
      bravoId: item.bravoId,
      bravoRowId: item.bravoRowId.slice(0, 50),
      status: 'active' as const,
      ...(branchId ? { branchId } : {}),
    };

    if (existing) {
      await this.prisma.position.update({
        where: { id: existing.id },
        data,
      });
      return;
    }

    if (!branchId) return;

    try {
      await this.prisma.position.create({ data: { ...data, branchId } });
    } catch {
      // Unique (branchId, code) collision — update by code
      const byCode = await this.prisma.position.findUnique({
        where: { branchId_code: { branchId, code: data.code } },
      });
      if (byCode) {
        await this.prisma.position.update({
          where: { id: byCode.id },
          data,
        });
      }
    }
  }
}
