import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async getBranches(currentUser: JwtUser) {
    // Chỉ admin mới được thấy list chi nhánh; branch-level admin vẫn chỉ xem active branches
    const branches = await this.prisma.branch.findMany({
      where: { status: 'active' },
      orderBy: { name: 'asc' },
    });
    return {
      message: 'Lấy danh sách chi nhánh thành công',
      data: branches.map((b) => ({ id: b.id, name: b.name, code: b.code })),
    };
  }

  private resolveBranchId(
    currentUser: JwtUser,
    targetBranchId?: number | string | null,
  ) {
    if (targetBranchId !== undefined && targetBranchId !== null) {
      const parsed = Number(targetBranchId);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
    return currentUser.branchId ?? null;
  }

  async getByGroup(
    group: string,
    currentUser: JwtUser,
    targetBranchId?: number | string | null,
  ) {
    const branchId = this.resolveBranchId(currentUser, targetBranchId);

    // Baseline from global settings (branchId null)
    const globalRows = await this.prisma.systemSetting.findMany({
      where: { branchId: null, group },
    });

    // Specific branch settings if requested
    const branchRows = branchId
      ? await this.prisma.systemSetting.findMany({
          where: { branchId, group },
        })
      : [];

    const result: Record<string, string> = {};
    // Load globals first
    for (const r of globalRows) {
      result[r.key] = r.value ?? '';
    }
    // Override with branch-specifics
    for (const r of branchRows) {
      result[r.key] = r.value ?? '';
    }

    return { message: `Lấy cài đặt ${group} thành công`, data: result };
  }

  async getAll(currentUser: JwtUser, targetBranchId?: number | string | null) {
    const branchId = this.resolveBranchId(currentUser, targetBranchId);

    const globalRows = await this.prisma.systemSetting.findMany({
      where: { branchId: null },
    });

    const branchRows = branchId
      ? await this.prisma.systemSetting.findMany({
          where: { branchId },
        })
      : [];

    const result: Record<string, Record<string, string>> = {};

    // Load globals
    for (const r of globalRows) {
      if (!result[r.group]) result[r.group] = {};
      result[r.group][r.key] = r.value ?? '';
    }
    // Override branch specifics
    for (const r of branchRows) {
      if (!result[r.group]) result[r.group] = {};
      result[r.group][r.key] = r.value ?? '';
    }

    return { message: 'Lấy toàn bộ cài đặt thành công', data: result };
  }

  async upsertGroup(
    group: string,
    data: Record<string, string>,
    currentUser: JwtUser,
    targetBranchId?: number | string | null,
  ) {
    const branchId = this.resolveBranchId(currentUser, targetBranchId);
    const ops = Object.entries(data).map(([key, value]) =>
      this.prisma.systemSetting.upsert({
        where: {
          branchId_group_key: { branchId: branchId as number, group, key },
        },
        create: { branchId, group, key, value: String(value) },
        update: { value: String(value) },
      }),
    );
    await this.prisma.$transaction(ops);
    return { message: `Cập nhật cài đặt ${group} thành công` };
  }
}
