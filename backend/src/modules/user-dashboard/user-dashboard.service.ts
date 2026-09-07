import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtUser } from '../../core/decorators/current-user.decorator';
import { jsonArrayContains } from '../../utils/prisma-db.util';
import { resolveUserDepartmentId } from '../../utils/user-org.util';

@Injectable()
export class UserDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStatistics(user: JwtUser, year?: number) {
    const username = user.sub?.trim();
    if (!username) {
      return this.emptyResult();
    }

    const currentUser = await this.prisma.userRole.findUnique({
      where: { username },
      include: { Role: true },
    });
    if (!currentUser) {
      return this.emptyResult();
    }

    const selectedYear = year || new Date().getFullYear();
    const yearStart = new Date(`${selectedYear}-01-01T00:00:00.000Z`);
    const yearEnd = new Date(`${selectedYear}-12-31T23:59:59.999Z`);
    const branchFilter = user.branchId ? { branchId: user.branchId } : {};

    // A published document addressed to a parent department is also visible
    // to members of its child departments.
    const myDeptId = await resolveUserDepartmentId(this.prisma, username);
    const receiverDepartmentIds: number[] = [];
    let currentDeptId = myDeptId;
    while (currentDeptId) {
      receiverDepartmentIds.push(currentDeptId);
      const parent = await this.prisma.department.findUnique({
        where: { id: currentDeptId },
        select: { parentId: true },
      });
      currentDeptId = parent?.parentId ?? null;
    }
    const departmentReceiverMatches = receiverDepartmentIds.flatMap((id) => [
      { receiverDepartmentId: id },
      { receiverDepartmentIds: jsonArrayContains(id) },
    ]);

    const relatedDocIds = await this.resolveRelatedDocumentIds(
      username,
      user.branchId,
    );

    const yearDocWhere = {
      ...branchFilter,
      deletedAt: null,
      createdAt: { gte: yearStart, lte: yearEnd },
      OR: [
        { createdByUsername: username },
        ...(relatedDocIds.length > 0 ? [{ id: { in: relatedDocIds } }] : []),
      ],
    };

    const [created, pendingApprovals, yearDocs, recentDocs] = await Promise.all([
      this.prisma.document.count({
        where: {
          ...branchFilter,
          createdByUsername: username,
          deletedAt: null,
          createdAt: { gte: yearStart, lte: yearEnd },
        },
      }),
      this.prisma.docApproval.findMany({
        where: {
          approverUsername: username,
          status: 'waiting',
          Document: {
            ...branchFilter,
            deletedAt: null,
            status: {
              notIn: ['cancelled', 'withdrawn', 'draft'],
            },
          },
        },
        select: { documentId: true },
      }),
      this.prisma.document.findMany({
        where: yearDocWhere,
        select: {
          id: true,
          status: true,
          urgency: true,
          createdAt: true,
          updatedAt: true,
          title: true,
          documentNumber: true,
        },
      }),
      this.prisma.document.findMany({
        where: {
          ...branchFilter,
          deletedAt: null,
          OR: [
            { createdByUsername: username },
            ...(relatedDocIds.length > 0
              ? [{ id: { in: relatedDocIds } }]
              : []),
            ...(departmentReceiverMatches.length > 0
              ? [
                  {
                    status: { in: ['published', 'signed', 'uploaded'] },
                    OR: departmentReceiverMatches,
                  },
                ]
              : []),
          ],
        },
        take: 8,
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

    const pendingDocIds = new Set(pendingApprovals.map((a) => a.documentId));
    const pending = pendingDocIds.size;

    const normalizeStatus = (status?: string | null) => {
      const value = String(status ?? '')
        .trim()
        .toLowerCase();
      if (!value || value === 'undefined' || value === 'null') return 'draft';
      return value;
    };

    const statusCounts: Record<string, number> = {};
    for (const doc of yearDocs) {
      const status = normalizeStatus(doc.status);
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    }

    const draft = statusCounts['draft'] || 0;
    const published =
      (statusCounts['published'] || 0) +
      (statusCounts['signed'] || 0) +
      (statusCounts['uploaded'] || 0);
    const rejected = statusCounts['rejected'] || 0;
    const overdue = statusCounts['overdue'] || 0;
    const inProgressPending =
      (statusCounts['submitted'] || 0) +
      (statusCounts['reviewing'] || 0) +
      (statusCounts['approved'] || 0) +
      (statusCounts['initial_signing'] || 0) +
      (statusCounts['signing'] || 0) +
      (statusCounts['publishing'] || 0);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const trendDocuments = await this.prisma.document.findMany({
      where: {
        ...branchFilter,
        deletedAt: null,
        createdAt: { gte: sixMonthsAgo },
        OR: [
          { createdByUsername: username },
          ...(relatedDocIds.length > 0 ? [{ id: { in: relatedDocIds } }] : []),
        ],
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
      if (
        status === 'published' ||
        status === 'signed' ||
        status === 'uploaded'
      ) {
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
      {
        key: 'pending',
        label: 'Chờ xử lý',
        value: inProgressPending,
        color: '#3b82f6',
      },
      {
        key: 'published',
        label: 'Hoàn tất',
        value: published,
        color: '#10b981',
      },
      { key: 'rejected', label: 'Từ chối', value: rejected, color: '#ef4444' },
      { key: 'overdue', label: 'Quá hạn', value: overdue, color: '#a21caf' },
    ].filter((item) => item.value > 0);

    const urgencyChart = [
      {
        key: 'thuong',
        label: 'Thường',
        value: urgencyCounts.thuong,
        color: '#3b82f6',
      },
      { key: 'khan', label: 'Khẩn', value: urgencyCounts.khan, color: '#f59e0b' },
      {
        key: 'hoa_toc',
        label: 'Hỏa tốc',
        value: urgencyCounts.hoa_toc,
        color: '#ef4444',
      },
    ].filter((item) => item.value > 0);

    return {
      stats: {
        created,
        draft,
        pending,
        approved: 0,
        signed: 0,
        publishing: 0,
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

  private emptyResult() {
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

  /** Văn bản liên quan: tham gia ký duyệt / chữ ký / ban hành / nhận thông báo. */
  private async resolveRelatedDocumentIds(
    username: string,
    branchId?: number | null,
  ): Promise<number[]> {
    const branchFilter = branchId ? { branchId } : {};
    const [approvals, signatures, publishes, notifications] = await Promise.all(
      [
        this.prisma.docApproval.findMany({
          where: {
            OR: [
              { approverUsername: username },
              { delegatedToUsername: username },
            ],
            Document: { ...branchFilter, deletedAt: null },
          },
          select: { documentId: true },
        }),
        this.prisma.docSignature.findMany({
          where: {
            signerUsername: username,
            Document: { ...branchFilter, deletedAt: null },
          },
          select: { documentId: true },
        }),
        this.prisma.docPublish.findMany({
          where: {
            publishedByUsername: username,
            ...(branchId ? { branchId } : {}),
          },
          select: { documentId: true },
        }),
        this.prisma.notification.findMany({
          where: {
            username,
            referenceType: 'document',
            referenceId: { not: null },
            ...(branchId ? { branchId } : {}),
          },
          select: { referenceId: true },
        }),
      ],
    );

    return Array.from(
      new Set([
        ...approvals.map((a) => a.documentId),
        ...signatures.map((s) => s.documentId),
        ...publishes.map((p) => p.documentId),
        ...notifications
          .map((n) => Number(n.referenceId))
          .filter((id) => Number.isFinite(id) && id > 0),
      ]),
    );
  }
}
