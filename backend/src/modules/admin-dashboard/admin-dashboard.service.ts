import { containsIns } from '../../utils/prisma-db.util';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';

@Injectable()
export class AdminDashboardService {
  constructor(private prisma: PrismaService) {}

  async getStats(currentUser: JwtUser) {
    const branchWhere = currentUser.branchId
      ? { branchId: currentUser.branchId }
      : {};

    const [
      totalUsers,
      activeUsers,
      totalDepartments,
      totalDocuments,
      pendingDocuments,
      signedDocuments,
      publishedDocuments,
      totalRoles,
      totalWorkflows,
    ] = await Promise.all([
      this.prisma.userOrg.count({ where: { ...branchWhere, deletedAt: null } }),
      this.prisma.userOrg.count({
        where: { ...branchWhere, status: 'active', deletedAt: null },
      }),
      this.prisma.department.count({
        where: { ...branchWhere, status: 'active' },
      }),
      this.prisma.document.count({
        where: { ...branchWhere, deletedAt: null },
      }),
      this.prisma.document.count({
        where: {
          ...branchWhere,
          status: {
            in: [
              'submitted',
              'reviewing',
              'approved',
              'initial_signing',
              'signing',
              'publishing',
            ],
          },
          deletedAt: null,
        },
      }),
      this.prisma.document.count({
        where: { ...branchWhere, status: 'signed', deletedAt: null },
      }),
      this.prisma.document.count({
        where: { ...branchWhere, status: 'published', deletedAt: null },
      }),
      this.prisma.role.count({
        where: {
          status: 'active',
          ...(currentUser.branchId
            ? { OR: [{ branchId: currentUser.branchId }, { branchId: null }] }
            : {}),
        },
      }),
      this.prisma.workflow.count({
        where: {
          status: 'active',
          ...(currentUser.branchId
            ? { OR: [{ branchId: currentUser.branchId }, { branchId: null }] }
            : {}),
        },
      }),
    ]);

    return {
      message: 'Lấy thống kê hệ thống thành công',
      data: {
        users: {
          total: totalUsers,
          active: activeUsers,
          locked: totalUsers - activeUsers,
        },
        departments: { total: totalDepartments },
        documents: {
          total: totalDocuments,
          pending: pendingDocuments,
          signed: signedDocuments,
          published: publishedDocuments,
        },
        roles: { total: totalRoles },
        workflows: { total: totalWorkflows },
      },
    };
  }

  async getChartData(currentUser: JwtUser) {
    const branchWhere = currentUser.branchId
      ? { branchId: currentUser.branchId }
      : {};

    // Documents by month (last 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const docsByMonth = await this.prisma.document.groupBy({
      by: ['createdAt'],
      where: {
        ...branchWhere,
        deletedAt: null,
        createdAt: { gte: sixMonthsAgo },
      },
      _count: true,
    });

    const monthMap: Record<string, number> = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthMap[key] = 0;
    }
    for (const row of docsByMonth) {
      const d = new Date(row.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (key in monthMap) monthMap[key] += row._count;
    }
    const monthlyDocs = Object.entries(monthMap).map(([month, count]) => ({
      month,
      count,
    }));

    // Documents by status
    const docsByStatus = await this.prisma.document.groupBy({
      by: ['status'],
      where: { ...branchWhere, deletedAt: null },
      _count: true,
    });
    const statusDist = docsByStatus.map((r) => ({
      status: r.status,
      count: r._count,
    }));

    // Documents by department (sử dụng Prisma API để tránh lỗi SQL thô)
    const docsWithCreator = await this.prisma.document.findMany({
      where: { ...branchWhere, deletedAt: null },
      select: {
        id: true,
        Creator: {
          select: {
            Department: {
              select: { id: true, name: true },
            },
          },
        },
      },
    });

    const deptCountMap = new Map<number, { name: string; count: number }>();
    for (const doc of docsWithCreator) {
      const dept = doc.Creator?.Department;
      if (!dept) continue;
      const current = deptCountMap.get(dept.id) ?? {
        name: dept.name,
        count: 0,
      };
      current.count += 1;
      deptCountMap.set(dept.id, current);
    }

    const deptDist = Array.from(deptCountMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      message: 'Lấy dữ liệu biểu đồ thành công',
      data: { monthlyDocs, statusDist, deptDist },
    };
  }

  async getRecentActivities(currentUser: JwtUser) {
    const branchWhere = currentUser.branchId
      ? { branchId: currentUser.branchId }
      : {};
    const logs = await this.prisma.systemLog.findMany({
      where: branchWhere,
      include: { UserOrg: { select: { username: true, fullName: true} } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return {
      message: 'Lấy hoạt động gần đây thành công',
      data: logs.map((log) => ({
        ...log,
        User: log.UserOrg ?? null,
      })),
    };
  }

  async getSystemLogs(
    query: {
      page?: any;
      limit?: any;
      module?: string;
      severity?: string;
      search?: string;
      startDate?: string;
      endDate?: string;
    },
    currentUser: JwtUser,
  ) {
    const pg = Math.max(1, Number(query.page) || 1);
    const lm = Math.min(200, Math.max(1, Number(query.limit) || 50));
    const skip = (pg - 1) * lm;

    const where: Prisma.SystemLogWhereInput = {};
    if (currentUser.branchId) {
      where.branchId = currentUser.branchId;
    }

    if (query.module) {
      where.module = containsIns(query.module);
    }

    if (query.severity) {
      where.severity = query.severity;
    }

    if (query.search) {
      where.OR = [
        { action: containsIns(query.search) },
        { description: containsIns(query.search) },
        { UserOrg: { fullName: containsIns(query.search) } },
        { UserOrg: { username: containsIns(query.search) } },
      ];
    }

    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) {
        where.createdAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        const end = new Date(query.endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [total, logs] = await Promise.all([
      this.prisma.systemLog.count({ where }),
      this.prisma.systemLog.findMany({
        where,
        skip,
        take: lm,
        include: {
          UserOrg: { select: { fullName: true, username: true} },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      message: 'Lấy nhật ký hệ thống thành công',
      data: logs,
      metadata: {
        page: pg,
        limit: lm,
        total,
        totalPages: Math.ceil(total / lm),
      },
    };
  }
}
