import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { BravoAccountSyncService } from '../sync/bravo-account-sync.service';
import { BravoPositionSyncService } from '../sync/bravo-position-sync.service';
import {
  BravoHrmOtherService,
  BravoJobTitleItem,
} from '../sync/bravo-hrm-other.service';
import { CreatePositionDto } from './dto/create-position.dto';

type PositionApiItem = BravoJobTitleItem & {
  description?: string | null;
  sortOrder?: number;
  /** Local `positions.id` mirror (UserOrg.positionId / workflow). */
  localId?: number | null;
  _count?: { Users: number };
};

@Injectable()
export class PositionsService {
  constructor(
    private prisma: PrismaService,
    private bravoPositionSync: BravoPositionSyncService,
    private bravoAccountSync: BravoAccountSyncService,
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

    let withCounts = await this.attachLocalUserCounts(bravoItems);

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
    const [withCount] = await this.attachLocalUserCounts([item]);
    return { message: 'Lấy chi tiết chức danh thành công', data: withCount };
  }

  async create(dto: CreatePositionDto, currentUser: JwtUser) {
    const created = await this.bravoHrmOther.createJobTitle({
      code: dto.code,
      name: dto.name,
    });
    await this.mirrorLocalPosition(created, currentUser.branchId);
    const [withCount] = await this.attachLocalUserCounts([created]);
    return { message: 'Tạo chức danh thành công', data: withCount };
  }

  async update(id: number, dto: CreatePositionDto, currentUser?: JwtUser) {
    const updated = await this.bravoHrmOther.updateJobTitle(id, {
      code: dto.code,
      name: dto.name,
    });
    await this.mirrorLocalPosition(updated, currentUser?.branchId);
    const [withCount] = await this.attachLocalUserCounts([updated]);
    return {
      message: 'Cập nhật chức danh thành công',
      data: withCount,
    };
  }

  async remove(id: number) {
    await this.bravoHrmOther.deactivateJobTitle(id);

    const local = await this.prisma.position.findFirst({
      where: { bravoId: id },
      include: { _count: { select: { UserOrgs: true } } },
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
            _count: { Users: local._count.UserOrgs },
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

  private async attachLocalUserCounts(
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
        _count: { select: { UserOrgs: true } },
      },
    });

    const countByBravoId = new Map<number, number>();
    const countByRowId = new Map<string, number>();
    const localIdByBravoId = new Map<number, number>();
    const localIdByRowId = new Map<string, number>();
    for (const local of locals) {
      const count = local._count.UserOrgs;
      if (local.bravoId != null) {
        countByBravoId.set(local.bravoId, count);
        localIdByBravoId.set(local.bravoId, local.id);
      }
      const rowId = local.bravoRowId?.trim().toLowerCase();
      if (rowId) {
        countByRowId.set(rowId, count);
        localIdByRowId.set(rowId, local.id);
      }
    }

    return items.map((item) => {
      const rowKey = item.bravoRowId.trim().toLowerCase();
      return {
        ...item,
        localId:
          localIdByBravoId.get(item.bravoId) ??
          localIdByRowId.get(rowKey) ??
          null,
        _count: {
          Users:
            countByBravoId.get(item.bravoId) ??
            countByRowId.get(rowKey) ??
            0,
        },
      };
    });
  }

  /** Chức danh local chưa có trong list Bravo active (kèm count user). */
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
      include: { _count: { select: { UserOrgs: true } } },
      orderBy: [{ code: 'asc' }, { name: 'asc' }],
    });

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
        // Có NV gắn (≥ 1) → coi là đang hoạt động dù mirror local từng ngừng.
        status: (local._count.UserOrgs >= 1 || local.status === 'active'
          ? 'active'
          : 'inactive') as 'active' | 'inactive',
        localId: local.id,
        _count: { Users: local._count.UserOrgs },
      }));
  }

  /** Giữ mirror local để UserOrg.positionId / workflow vẫn dùng được. */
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
