import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SearchArchiveDto } from './dto/search-archive.dto';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { DepartmentsService } from '../departments/departments.service';
import ExcelJS from 'exceljs';

@Injectable()
export class ArchiveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deptsService: DepartmentsService,
  ) { }

  async search(query: SearchArchiveDto) {
    // ... (logic remains same, maybe add branch filtering if needed, but keeping it for now)
    const { page = 1, limit = 10, keyword, typeId, dateFrom, dateTo } = query;
    const skip = (page - 1) * limit;

    const where: any = { status: 'published', deletedAt: null };
    if (typeId) where.documentTypeId = typeId;
    if (dateFrom || dateTo) {
      where.completedAt = {};
      if (dateFrom) where.completedAt.gte = new Date(dateFrom);
      if (dateTo) where.completedAt.lte = new Date(dateTo);
    }
    if (keyword) {
      where.OR = [
        { title: { contains: keyword, mode: 'insensitive' } },
        { documentNumber: { contains: keyword, mode: 'insensitive' } },
        { contentText: { contains: keyword, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: { completedAt: 'desc' },
        include: {
          DocumentType: { select: { name: true, code: true } },
          Creator: { select: { fullName: true } },
          DocPublish: { select: { publishNumber: true, publishDate: true } },
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    return {
      data,
      metadata: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getReports(user: JwtUser, year?: number) {
    const nowYear = new Date().getFullYear();
    const currentYear =
      Number.isFinite(year) && year && year >= 2000 && year <= 2100
        ? year
        : nowYear;
    const branchId = user.branchId;

    // Fetch full user for role/position/department details
    const currentUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      include: { Role: true, Position: true, Department: true },
    });

    if (!currentUser) {
      throw new Error('User not found');
    }

    const roleCode = currentUser.Role?.code;
    const positionName = currentUser.Position?.name || '';

    // As per DB check: ROLE_DIRECTOR, ROLE_ADMIN are the codes.
    const isAdmin = roleCode === 'ROLE_ADMIN';
    const isDirector = roleCode === 'ROLE_DIRECTOR';
    const isManager = roleCode === 'ROLE_MANAGER';
    const isTGD = isDirector && positionName === 'Tổng Giám đốc';
    const isPTGD = isDirector && positionName.includes('Phó Tổng Giám đốc');

    let managedDeptIds: number[] | null = null;

    if (isPTGD || isManager) {
      // Find all departments where this user is the manager
      const managedDepts = await this.prisma.department.findMany({
        where: {
          managerId: currentUser.id,
          branchId: branchId ?? undefined,
          status: 'active',
        },
        select: { id: true },
      });

      const deptIdsSet = new Set<number>();
      for (const dept of managedDepts) {
        const descendants = await this.deptsService.getDescendantIds(dept.id);
        descendants.forEach((id) => deptIdsSet.add(id));
      }

      // Also include user's own department if it wasn't there
      if (currentUser.departmentId) {
        const ownDescendants = await this.deptsService.getDescendantIds(
          currentUser.departmentId,
        );
        ownDescendants.forEach((id) => deptIdsSet.add(id));
      }

      managedDeptIds = Array.from(deptIdsSet);
    }

    const isLeadershipScope = isAdmin || isDirector || isManager;

    if (isLeadershipScope && (!managedDeptIds || managedDeptIds.length === 0)) {
      if (currentUser.departmentId) {
        const descendants = await this.deptsService.getDescendantIds(
          currentUser.departmentId,
        );
        managedDeptIds = descendants.length
          ? descendants
          : [currentUser.departmentId];
      }
    }

    // Base document filter (Strictly scoped to currentYear)
    const docWhere: any = {
      deletedAt: null,
      branchId: branchId ?? undefined,
      createdAt: {
        gte: new Date(`${currentYear}-01-01T00:00:00.000Z`),
        lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
      },
    };
    if (managedDeptIds) {
      docWhere.Creator = { departmentId: { in: managedDeptIds } };
    }

    const [byType, byStatus, totalPublished, managedEmployees, departments] =
      await Promise.all([
        // Count by Document Type (only published)
        this.prisma.document.groupBy({
          by: ['documentTypeId'],
          _count: true,
          where: { ...docWhere, status: 'published' },
        }),
        // Count by Status
        this.prisma.document.groupBy({
          by: ['status'],
          _count: true,
          where: docWhere,
        }),
        // Total published
        this.prisma.document.count({
          where: { ...docWhere, status: 'published' },
        }),
        this.prisma.user.findMany({
          where: {
            branchId: branchId ?? undefined,
            deletedAt: null,
            status: 'active',
            OR: [
              {
                joinDate: {
                  lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
                },
              },
              {
                createdAt: {
                  lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
                },
              },
            ],
            ...(managedDeptIds && managedDeptIds.length > 0
              ? { departmentId: { in: managedDeptIds } }
              : {}),
          },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            Department: { select: { id: true, name: true } },
            Position: { select: { name: true } },
            Role: { select: { code: true, name: true } },
          },
          orderBy: [{ departmentId: 'asc' }, { fullName: 'asc' }],
        }),
        this.prisma.department.findMany({
          where: {
            status: 'active',
            branchId: branchId ?? undefined,
            ...(managedDeptIds ? { id: { in: managedDeptIds } } : {}),
          },
          select: {
            id: true,
            name: true,
            parentId: true,
            sortOrder: true,
            Users: {
              where: {
                deletedAt: null,
                status: 'active',
                OR: [
                  {
                    joinDate: {
                      lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
                    },
                  },
                  {
                    createdAt: {
                      lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
                    },
                  },
                ],
              },
              select: { id: true },
            },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        }),
      ]);

    // Format results
    const typeNames = await this.prisma.documentType.findMany({
      select: { id: true, name: true },
    });
    const typeMapping: Record<number, string> = {};
    typeNames.forEach((t) => (typeMapping[t.id] = t.name));

    const typeStats = byType.map((t: any) => ({
      typeId: t.documentTypeId,
      typeName: typeMapping[t.documentTypeId] || 'Khác',
      count: t._count,
    }));

    // High precision monthly and department stats from yearDocs
    const yearDocs = await this.prisma.document.findMany({
      where: docWhere,
      select: {
        status: true,
        createdAt: true,
        Creator: {
          select: { departmentId: true },
        },
      },
    });

    const departmentIds = new Set(departments.map((d: any) => d.id));
    const departmentsByParent = new Map<number | null, any[]>();

    for (const department of departments) {
      const parentId = departmentIds.has(department.parentId)
        ? department.parentId
        : null;
      const siblings = departmentsByParent.get(parentId) ?? [];
      siblings.push(department);
      departmentsByParent.set(parentId, siblings);
    }

    const compareDepartments = (a: any, b: any) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      String(a.name ?? '').localeCompare(String(b.name ?? ''), 'vi') ||
      a.id - b.id;

    for (const siblings of departmentsByParent.values()) {
      siblings.sort(compareDepartments);
    }

    const orderedDepartments: any[] = [];
    const appendDepartmentTree = (parentId: number | null) => {
      for (const department of departmentsByParent.get(parentId) ?? []) {
        orderedDepartments.push(department);
        appendDepartmentTree(department.id);
      }
    };
    appendDepartmentTree(null);

    const deptStats = orderedDepartments.map((d: any) => {
      const docsInDept = yearDocs.filter(
        (doc) => doc.Creator?.departmentId === d.id,
      );
      return {
        deptId: d.id,
        deptName: d.name,
        employeeCount: (d.Users || []).length,
        total: docsInDept.length,
        published: docsInDept.filter((doc) => doc.status === 'published').length,
        signed: docsInDept.filter((doc) => doc.status === 'signed').length,
        pending: docsInDept.filter((doc) =>
          [
            'submitted',
            'reviewing',
            'initial_signing',
            'signing',
            'publishing',
          ].includes(doc.status),
        ).length,
        rejected: docsInDept.filter((doc) => doc.status === 'rejected').length,
        overdue: docsInDept.filter((doc) => doc.status === 'overdue').length,
      };
    });

    const monthNames = [
      'Tháng 1',
      'Tháng 2',
      'Tháng 3',
      'Tháng 4',
      'Tháng 5',
      'Tháng 6',
      'Tháng 7',
      'Tháng 8',
      'Tháng 9',
      'Tháng 10',
      'Tháng 11',
      'Tháng 12',
    ];
    const monthlyStats = monthNames.map((name, index) => {
      const docsInMonth = yearDocs.filter(
        (d) => d.createdAt.getMonth() === index,
      );
      return {
        month: name,
        published: docsInMonth.filter((d) => d.status === 'published').length,
        signed: docsInMonth.filter((d) => d.status === 'signed').length,
        pending: docsInMonth.filter((d) =>
          [
            'submitted',
            'reviewing',
            'initial_signing',
            'signing',
            'publishing',
          ].includes(d.status),
        ).length,
      };
    });

    return {
      year: currentYear,
      typeStats,
      deptStats,
      monthlyStats,
      summary: {
        total: yearDocs.length,
        published: yearDocs.filter((d) => d.status === 'published').length,
        signed: yearDocs.filter((d) => d.status === 'signed').length,
        pending: yearDocs.filter((d) =>
          [
            'submitted',
            'reviewing',
            'initial_signing',
            'signing',
            'publishing',
          ].includes(d.status),
        ).length,
        rejected: yearDocs.filter((d) => d.status === 'rejected').length,
        overdue: yearDocs.filter((d) => d.status === 'overdue').length,
      },
      managedEmployees: managedEmployees.map((u) => ({
        id: u.id,
        employeeCode: u.employeeCode,
        fullName: u.fullName,
        departmentId: u.Department?.id ?? null,
        departmentName: u.Department?.name ?? 'Chưa phân phòng',
        positionName: u.Position?.name ?? '',
        roleCode: u.Role?.code ?? '',
        roleName: u.Role?.name ?? '',
      })),
      scopeDepartmentIds: managedDeptIds ?? [],
    };
  }

  async buildReportsExcel(user: JwtUser, year?: number) {
    const report = await this.getReports(user, year);
    const workbook = new ExcelJS.Workbook();
    const currentYear = report.year;

    // 1. Sheet Tổng quan (Summary)
    const summarySheet = workbook.addWorksheet('Tổng quan chung');
    summarySheet.columns = [
      { header: 'Chỉ số thống kê', key: 'label', width: 35 },
      { header: 'Giá trị / Số liệu', key: 'value', width: 25 },
    ];

    summarySheet.addRows([
      { label: 'Năm báo cáo', value: currentYear },
      { label: 'Tổng số văn bản phát sinh', value: report.summary.total },
      { label: 'Số văn bản đã ký', value: (report.summary as any).signed ?? 0 },
      { label: 'Số văn bản đã ban hành', value: report.summary.published },
      { label: 'Số văn bản đang xử lý', value: report.summary.pending },
      { label: 'Số văn bản bị từ chối', value: report.summary.rejected },
      { label: 'Số văn bản quá hạn', value: report.summary.overdue ?? 0 },
    ]);

    // Formatting Summary
    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };

    // 2. Sheet Theo phòng ban (Department)
    const deptSheet = workbook.addWorksheet('Thống kê theo phòng ban');
    deptSheet.columns = [
      { header: 'Tên phòng ban', key: 'deptName', width: 35 },
      { header: 'Nhân sự', key: 'employeeCount', width: 12 },
      { header: 'Tổng VB', key: 'total', width: 12 },
      { header: 'Đã ký', key: 'signed', width: 12 },
      { header: 'Đã ban hành', key: 'published', width: 15 },
      { header: 'Đang xử lý', key: 'pending', width: 15 },
      { header: 'Quá hạn', key: 'overdue', width: 12 },
      { header: 'Tỷ lệ ban hành (%)', key: 'publishRate', width: 20 },
    ];

    report.deptStats.forEach((d: any) => {
      const publishRate = d.total > 0 ? Math.round((d.published / d.total) * 100) : 0;
      deptSheet.addRow({ ...d, publishRate });
    });

    // Add Data Bars for Visuals
    const lastDeptRow = report.deptStats.length + 1;
    if (lastDeptRow > 1) {
      // Data Bar for Total Docs
      deptSheet.addConditionalFormatting({
        ref: `C2:C${lastDeptRow}`,
        rules: [
          {
            type: 'dataBar',
            color: { argb: 'FF3B82F6' },
            priority: 1,
            cfvo: [
              { type: 'min', value: 0 },
              { type: 'max', value: undefined }, // Automatic max
            ],
          } as any,
        ],
      });
      // Data Bar for Publish Rate
      deptSheet.addConditionalFormatting({
        ref: `H2:H${lastDeptRow}`,
        rules: [
          {
            type: 'dataBar',
            color: { argb: 'FF10B981' },
            priority: 2,
            cfvo: [
              { type: 'min', value: 0 },
              { type: 'max', value: 100 },
            ],
          } as any,
        ],
      });
    }

    // 3. Sheet Nhân sự (Employees)
    const employeesSheet = workbook.addWorksheet('Nhân sự quản lý');
    employeesSheet.columns = [
      { header: 'Mã NV', key: 'employeeCode', width: 15 },
      { header: 'Họ và tên', key: 'fullName', width: 30 },
      { header: 'Phòng ban', key: 'departmentName', width: 30 },
      { header: 'Chức danh', key: 'positionName', width: 25 },
      { header: 'Vai trò', key: 'roleName', width: 20 },
    ];
    (report.managedEmployees || []).forEach((u: any) => employeesSheet.addRow(u));

    // 4. Sheet Chi tiết văn bản (Detailed Docs)
    const detailSheet = workbook.addWorksheet('Chi tiết văn bản');
    detailSheet.columns = [
      { header: 'STT', key: 'stt', width: 8 },
      { header: 'Số/Ký hiệu VB', key: 'documentNumber', width: 20 },
      { header: 'Tiêu đề văn bản', key: 'title', width: 50 },
      { header: 'Trạng thái', key: 'statusLabel', width: 18 },
      { header: 'Loại văn bản', key: 'documentTypeName', width: 25 },
      { header: 'Người tạo', key: 'fullName', width: 25 },
      { header: 'Phòng ban', key: 'departmentName', width: 30 },
      { header: 'Ngày tạo', key: 'createdAt', width: 20 },
    ];

    const statusLabelMap: Record<string, string> = {
      draft: 'Nháp', submitted: 'Đã trình', reviewing: 'Đang duyệt', approved: 'Đã duyệt',
      initial_signing: 'Chờ ký ban đầu', signing: 'Đang ký', signed: 'Đã ký',
      publishing: 'Chờ ban hành', published: 'Đã ban hành', rejected: 'Bị từ chối',
      cancelled: 'Đã huỷ', withdrawn: 'Thu hồi', overdue: 'Quá hạn',
    };

    const fileYear = report.year || new Date().getFullYear();
    const detailWhere: any = {
      deletedAt: null,
      branchId: user.branchId ?? undefined,
      createdAt: { gte: new Date(`${fileYear}-01-01`), lte: new Date(`${fileYear}-12-31`) },
    };
    if (report.scopeDepartmentIds && report.scopeDepartmentIds.length > 0) {
      detailWhere.Creator = { departmentId: { in: report.scopeDepartmentIds } };
    }

    const detailedDocs = await this.prisma.document.findMany({
      where: detailWhere,
      orderBy: [{ createdAt: 'desc' }],
      include: { DocumentType: true, Creator: { include: { Department: true } } },
    });

    detailedDocs.forEach((doc, idx) => {
      detailSheet.addRow({
        stt: idx + 1,
        documentNumber: doc.documentNumber,
        title: doc.title,
        statusLabel: statusLabelMap[doc.status] || doc.status,
        documentTypeName: doc.DocumentType?.name || 'Khác',
        fullName: doc.Creator?.fullName || '',
        departmentName: doc.Creator?.Department?.name || '-',
        createdAt: doc.createdAt ? new Date(doc.createdAt).toLocaleDateString('vi-VN') : '',
      });
    });

    // Final Styling
    [summarySheet, deptSheet, employeesSheet, detailSheet].forEach((sheet) => {
      const header = sheet.getRow(1);
      header.font = { bold: true };
      header.alignment = { vertical: 'middle', horizontal: 'center' };
      header.height = 25;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      fileName: `Bao-cao-van-ban-${currentYear}.xlsx`,
      buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
    };
  }
}
