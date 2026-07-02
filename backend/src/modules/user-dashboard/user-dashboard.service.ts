import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtUser } from '../../core/decorators/current-user.decorator';

@Injectable()
export class UserDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatistics(user: JwtUser, year?: number) {
    const currentUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      include: { Role: true, Position: true, Department: true },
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
      };
    }

    const selectedYear = year || new Date().getFullYear();
    const documentWhere: any = {
      branchId: currentUser.branchId,
      createdBy: currentUser.id,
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
      const value = String(status ?? '').trim().toLowerCase();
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
    const published = (statusCounts['published'] || 0) + (statusCounts['signed'] || 0);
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
    };
  }
}
