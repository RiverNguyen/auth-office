import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@Injectable()
export class UserDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatistics(user: JwtUser, year?: number) {
    const currentUser = await this.prisma.userRole.findUnique({
      where: { username: user.sub },
      include: { Role: true },
    });
    if (!currentUser) {
      return {
        stats: {
          created: 0,
          draft: 0,
          pending: 0,
          approved: 0,
          signed: 0,
          publishing: 0,
          published: 0,
          rejected: 0,
          overdue: 0,
        },
        recentDocuments: [],
        statusDistribution: {},
        monthlyDocuments: [],
        statusChart: [],
        urgencyChart: [],
      };
    }

    const selectedYear = year || new Date().getFullYear();
    const documentWhere: any = {
      ...(user.branchId ? { branchId: user.branchId } : {}),
      createdByUsername: currentUser.username,
      deletedAt: null,
      createdAt: {
        gte: new Date(`${selectedYear}-01-01T00:00:00.000Z`),
        lte: new Date(`${selectedYear}-12-31T23:59:59.999Z`),
      },
    };

    const [counts, created, recentDocs] = await Promise.all([
      this.prisma.document.groupBy({
        by: ['status'],
        where: documentWhere,
        _count: true,
      }),
      this.prisma.document.count({
        where: documentWhere,
      }),
      this.prisma.document.findMany({
        where: documentWhere,
        take: 5,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          documentNumber: true,
          status: true,
          updatedAt: true,
        },
      }),
    ]);

    const normalizeStatus = (status?: string | null) => {
      const value = String(status ?? '')
        .trim()
        .toLowerCase();
      if (!value || value === 'undefined' || value === 'null') return 'draft';
      return value;
    };

    // Map counts to specific categories
    const statusCounts: Record<string, number> = {};
    counts.forEach((c) => {
      const status = normalizeStatus(c.status);
      statusCounts[status] = (statusCounts[status] || 0) + c._count;
    });

    const draft = statusCounts['draft'] || 0;
    const approved = 0;
    const signed = 0;
    const publishing = 0;
    const published =
      (statusCounts['published'] || 0) + (statusCounts['signed'] || 0);
    const rejected = statusCounts['rejected'] || 0;
    // Pending includes everything else that is in progress
    const pending =
      (statusCounts['submitted'] || 0) +
      (statusCounts['reviewing'] || 0) +
      (statusCounts['approved'] || 0) +
      (statusCounts['initial_signing'] || 0) +
      (statusCounts['signing'] || 0) +
      (statusCounts['publishing'] || 0);

    const overdue = statusCounts['overdue'] || 0;

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const trendDocuments = await this.prisma.document.findMany({
      where: {
        ...(user.branchId ? { branchId: user.branchId } : {}),
        createdByUsername: currentUser.username,
        deletedAt: null,
        createdAt: { gte: sixMonthsAgo },
      },
      select: {
        createdAt: true,
        status: true,
        urgency: true,
      },
    });

    const monthMap: Record<string, { total: number; published: number }> = {};
    for (let i = 5; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      monthMap[key] = { total: 0, published: 0 };
    }

    const urgencyCounts: Record<string, number> = {
      thuong: 0,
      khan: 0,
      hoa_toc: 0,
    };

    for (const doc of trendDocuments) {
      const createdAt = new Date(doc.createdAt);
      const key = `${createdAt.getFullYear()}-${String(createdAt.getMonth() + 1).padStart(2, '0')}`;
      if (!(key in monthMap)) continue;
      monthMap[key].total += 1;
      const status = normalizeStatus(doc.status);
      if (status === 'published' || status === 'signed') {
        monthMap[key].published += 1;
      }

      const urgency = String(doc.urgency ?? 'thuong').toLowerCase();
      if (urgency in urgencyCounts) {
        urgencyCounts[urgency] += 1;
      } else {
        urgencyCounts.thuong += 1;
      }
    }

    const monthlyDocuments = Object.entries(monthMap).map(([month, value]) => ({
      month,
      total: value.total,
      published: value.published,
    }));

    const statusChart = [
      { key: 'draft', label: 'Nháp', value: draft, color: '#94a3b8' },
      { key: 'pending', label: 'Chờ xử lý', value: pending, color: '#3b82f6' },
      { key: 'published', label: 'Hoàn tất', value: published, color: '#10b981' },
      { key: 'rejected', label: 'Từ chối', value: rejected, color: '#ef4444' },
      { key: 'overdue', label: 'Quá hạn', value: overdue, color: '#a21caf' },
    ].filter((item) => item.value > 0);

    const urgencyChart = [
      { key: 'thuong', label: 'Thường', value: urgencyCounts.thuong, color: '#3b82f6' },
      { key: 'khan', label: 'Khẩn', value: urgencyCounts.khan, color: '#f59e0b' },
      { key: 'hoa_toc', label: 'Hỏa tốc', value: urgencyCounts.hoa_toc, color: '#ef4444' },
    ].filter((item) => item.value > 0);

    return {
      stats: {
        created,
        draft,
        pending,
        approved,
        signed,
        publishing,
        published,
        rejected,
        overdue,
      },
      recentDocuments: recentDocs.map((doc) => ({
        ...doc,
        status: normalizeStatus(doc.status),
      })),
      statusDistribution: statusCounts,
      monthlyDocuments,
      statusChart,
      urgencyChart,
    };
  }
}
