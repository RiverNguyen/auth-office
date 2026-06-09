import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { BravoEmployeeService } from './bravo-employee.service';

export interface BravoPositionSyncResult {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
}

type ExistingPosition = {
  id: number;
  code: string;
  name: string;
  status: string;
  bravoId: number | null;
  bravoRowId: string | null;
  sortOrder: number;
};

@Injectable()
export class BravoPositionSyncService {
  private readonly logger = new Logger(BravoPositionSyncService.name);
  private running = false;

  constructor(
    private prisma: PrismaService,
    private bravoEmployees: BravoEmployeeService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleScheduledSync() {
    if (!this.bravoEmployees.isConfigured() || this.running) return;

    this.running = true;
    try {
      const result = await this.syncPositions();
      if (result.created > 0 || result.updated > 0) {
        this.logger.log(
          `Bravo position sync: created ${result.created}, updated ${result.updated}, skipped ${result.skipped}.`,
        );
      }
    } catch (error) {
      this.logger.error('Bravo position sync failed', error as Error);
    } finally {
      this.running = false;
    }
  }

  async syncPositions(branchId?: number): Promise<BravoPositionSyncResult> {
    if (!this.bravoEmployees.isConfigured()) {
      return {
        created: 0,
        updated: 0,
        skipped: 0,
        errors: ['Chưa cấu hình kết nối Bravo'],
      };
    }

    const targetBranch = await this.resolveBranch(branchId);
    if (!targetBranch) {
      return {
        created: 0,
        updated: 0,
        skipped: 0,
        errors: ['Không tìm thấy chi nhánh active'],
      };
    }

    const bravoPositions = await this.bravoEmployees.getJobPositions();
    const result: BravoPositionSyncResult = {
      created: 0,
      updated: 0,
      skipped: 0,
      errors: [],
    };
    if (bravoPositions.length === 0) return result;

    const existingPositions = await this.prisma.position.findMany({
      where: { branchId: targetBranch.id },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        bravoId: true,
        bravoRowId: true,
        sortOrder: true,
      },
    });
    const byBravoId = new Map(
      existingPositions
        .filter((pos) => pos.bravoId != null)
        .map((pos) => [pos.bravoId!, pos]),
    );
    const byCode = new Map(
      existingPositions.map((pos) => [pos.code.trim().toLowerCase(), pos]),
    );
    const byName = new Map(
      existingPositions.map((pos) => [pos.name.trim().toLowerCase(), pos]),
    );

    for (const [index, position] of bravoPositions.entries()) {
      const sortOrder = index + 1;
      const bravoId = position.Id;
      // Giữ nguyên Code theo Bravo (ví dụ: 0001, TL01, SALE, NVPT...)
      const code = this.truncate(position.Code, 20);
      const name = this.truncate(position.Name, 100);
      const bravoRowId = position.RowId?.trim() || null;
      const status = this.resolveBravoStatus(position.IsActive);
      if (!code || !name) {
        this.skip(result, `Bỏ qua chức danh thiếu mã/tên (Id=${position.Id})`);
        continue;
      }

      const codeKey = code.toLowerCase();
      const nameKey = name.toLowerCase();
      const existing =
        byBravoId.get(bravoId) ??
        byCode.get(codeKey) ??
        byName.get(nameKey);

      if (existing) {
        if (
          this.needsUpdate(existing, {
            code,
            name,
            bravoId,
            bravoRowId,
            sortOrder,
            status,
          })
        ) {
          await this.prisma.position.update({
            where: { id: existing.id },
            data: {
              code,
              name,
              bravoId,
              bravoRowId,
              sortOrder,
              status,
            },
          });
          this.reindexMaps(
            { byBravoId, byCode, byName },
            existing,
            { code, name, bravoId, bravoRowId, sortOrder, status },
          );
          result.updated++;
        } else {
          result.skipped++;
        }
        continue;
      }

      await this.prisma.position.create({
        data: {
          branchId: targetBranch.id,
          code,
          name,
          bravoId,
          bravoRowId,
          sortOrder,
          level: 1,
          status,
        },
      });
      const created: ExistingPosition = {
        id: -1,
        code,
        name,
        status,
        bravoId,
        bravoRowId,
        sortOrder,
      };
      byBravoId.set(bravoId, created);
      byCode.set(codeKey, created);
      byName.set(nameKey, created);
      result.created++;
    }

    return result;
  }

  private needsUpdate(
    existing: ExistingPosition,
    next: {
      code: string;
      name: string;
      bravoId: number;
      bravoRowId: string | null;
      sortOrder: number;
      status: string;
    },
  ) {
    return (
      existing.code !== next.code ||
      existing.name !== next.name ||
      existing.bravoId !== next.bravoId ||
      (existing.bravoRowId ?? null) !== next.bravoRowId ||
      existing.sortOrder !== next.sortOrder ||
      existing.status !== next.status
    );
  }

  private resolveBravoStatus(isActive: boolean | number | null | undefined) {
    return Number(isActive ?? 0) === 1 ? 'active' : 'inactive';
  }

  private reindexMaps(
    maps: {
      byBravoId: Map<number, ExistingPosition>;
      byCode: Map<string, ExistingPosition>;
      byName: Map<string, ExistingPosition>;
    },
    existing: ExistingPosition,
    next: {
      code: string;
      name: string;
      bravoId: number;
      bravoRowId: string | null;
      sortOrder: number;
      status: string;
    },
  ) {
    if (existing.bravoId != null) {
      maps.byBravoId.delete(existing.bravoId);
    }
    maps.byCode.delete(existing.code.trim().toLowerCase());
    maps.byName.delete(existing.name.trim().toLowerCase());

    const updated: ExistingPosition = {
      id: existing.id,
      code: next.code,
      name: next.name,
      status: next.status,
      bravoId: next.bravoId,
      bravoRowId: next.bravoRowId,
      sortOrder: next.sortOrder,
    };
    maps.byBravoId.set(next.bravoId, updated);
    maps.byCode.set(next.code.toLowerCase(), updated);
    maps.byName.set(next.name.toLowerCase(), updated);
  }

  private async resolveBranch(branchId?: number) {
    if (branchId) {
      return this.prisma.branch.findFirst({
        where: { id: branchId, status: 'active' },
        select: { id: true },
      });
    }

    return this.prisma.branch.findFirst({
      where: { status: 'active' },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
  }

  private truncate(value: string | null | undefined, maxLength: number) {
    const normalized = value?.trim();
    if (!normalized) return '';
    return normalized.length > maxLength
      ? normalized.slice(0, maxLength)
      : normalized;
  }

  private skip(result: BravoPositionSyncResult, message: string) {
    result.skipped++;
    result.errors.push(message);
  }
}
