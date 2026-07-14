import { containsIns } from '../../utils/prisma-db.util';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { SearchArchiveDto } from './dto/search-archive.dto';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { DepartmentsService } from '../departments/departments.service';
import { MailerService } from '../mailer/mailer.service';
import ExcelJS from 'exceljs';
import { parseStringArray } from '../../utils/json-array.util';
import { isValidInternalEmailRecipient, normalizeRecipientEmail } from '../../utils/email-recipient.util';
import { buildSystemEmailSubject } from '../../utils/email-subject.util';

@Injectable()
export class ArchiveService {
  private readonly logger = new Logger(ArchiveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly deptsService: DepartmentsService,
    private readonly mailerService: MailerService,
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
        { title: containsIns(keyword) },
        { documentNumber: containsIns(keyword) },
        { contentText: containsIns(keyword) },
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
          Creator: { select: { fullName: true} },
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
    const currentUser = await this.prisma.userOrg.findUnique({
      where: { username: user.sub },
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
          managerUsername: currentUser.username,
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

    const departments = await this.prisma.department.findMany({
      where: {
        status: 'active',
        branchId: branchId ?? undefined,
      },
      select: {
        id: true,
        name: true,
        parentId: true,
        sortOrder: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });

    // High precision monthly and department stats from yearDocs
    const yearDocs = await this.prisma.document.findMany({
      where: docWhere,
      select: {
        id: true,
        createdByUsername: true,
        documentNumber: true,
        title: true,
        status: true,
        createdAt: true,
        completedAt: true,
        Creator: {
          select: { username: true, fullName: true, departmentId: true, bravoDepartmentNames: true},
        },
        DocumentType: { select: { id: true, name: true } },
      },
    });

    const belongsToDepartment = (
      user: { Department?: { id: number } | null; departmentId?: number | null; bravoDepartmentNames?: unknown },
      department: { id: number; name: string },
    ) => {
      if (user.departmentId === department.id || user.Department?.id === department.id) {
        return true;
      }
      const departmentKeys = this.departmentNameKeys(department.name);
      return parseStringArray(user.bravoDepartmentNames).some((name) => {
        const userKeys = this.departmentNameKeys(name);
        return Array.from(userKeys).some((key) => departmentKeys.has(key));
      });
    };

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

    const orderedDepartments: Array<any & { depth: number }> = [];
    const appendDepartmentTree = (parentId: number | null, depth = 0) => {
      for (const department of departmentsByParent.get(parentId) ?? []) {
        orderedDepartments.push({ ...department, depth });
        appendDepartmentTree(department.id, depth + 1);
      }
    };
    appendDepartmentTree(null);

    const departmentById = new Map(departments.map((d: any) => [d.id, d]));
    const resolveDepartmentId = (user?: {
      departmentId?: number | null;
      bravoDepartmentNames?: unknown;
    } | null) => {
      if (!user) return null;
      if (user.departmentId && departmentById.has(user.departmentId)) {
        return user.departmentId;
      }
      const matchedDepartment = orderedDepartments.find((department) =>
        belongsToDepartment(user, department),
      );
      return matchedDepartment?.id ?? null;
    };

    const statusCounts = (docs: Array<{ status: string }>) => {
      const pendingStatuses = new Set([
        'approved',
        'submitted',
        'reviewing',
        'initial_signing',
        'signing',
        'publishing',
      ]);
      const published = docs.filter((doc) => ['published', 'signed'].includes(doc.status)).length;
      const signed = 0;
      const pending = docs.filter((doc) => pendingStatuses.has(doc.status)).length;
      const rejected = docs.filter((doc) => doc.status === 'rejected').length;
      const overdue = docs.filter((doc) => doc.status === 'overdue').length;
      const total = published + signed + pending + rejected + overdue;
      return {
        total,
        published,
        signed,
        pending,
        rejected,
        overdue,
      };
    };

    const [incomingApprovalRows, incomingNotificationRows] = await Promise.all([
      this.prisma.docApproval.findMany({
        where: {
          approverUsername: user.sub,
          Document: docWhere,
        },
        select: { documentId: true },
      }),
      this.prisma.notification.findMany({
        where: {
          username: user.sub,
          referenceType: 'document',
          referenceId: { not: null },
          createdAt: {
            gte: new Date(`${currentYear}-01-01T00:00:00.000Z`),
            lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
          },
        },
        select: { referenceId: true },
      }),
    ]);
    const incomingDocIds = new Set([
      ...incomingApprovalRows.map((row) => row.documentId),
      ...incomingNotificationRows
        .map((row) => Number(row.referenceId))
        .filter((id) => Number.isFinite(id) && id > 0),
    ]);
    const outgoingDocs = yearDocs.filter((doc) => doc.createdByUsername === user.sub);
    const incomingDocs = yearDocs.filter(
      (doc) => doc.createdByUsername !== user.sub && incomingDocIds.has(doc.id),
    );
    const userDocsById = new Map<number, (typeof yearDocs)[number]>();
    [...outgoingDocs, ...incomingDocs].forEach((doc) => userDocsById.set(doc.id, doc));
    const userScopedDocs = Array.from(userDocsById.values());

    const typeStats = Array.from(
      userScopedDocs.reduce((map, doc) => {
        const typeId = doc.DocumentType?.id ?? 0;
        const current = map.get(typeId) ?? {
          typeId,
          typeName: doc.DocumentType?.name || 'Khác',
          count: 0,
        };
        current.count += 1;
        map.set(typeId, current);
        return map;
      }, new Map<number, { typeId: number; typeName: string; count: number }>()).values(),
    ).sort((a, b) => b.count - a.count || a.typeName.localeCompare(b.typeName, 'vi'));

    const deptStats = orderedDepartments.map((d: any) => {
      const docsInDept = userScopedDocs.filter((doc) =>
        doc.Creator ? resolveDepartmentId(doc.Creator) === d.id : false,
      );
      const counts = statusCounts(docsInDept);
      return {
        deptId: d.id,
        deptName: d.name,
        parentId: d.parentId,
        depth: d.depth,
        ...counts,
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
      const docsInMonth = userScopedDocs.filter(
        (d) => d.createdAt.getMonth() === index,
      );
      return {
        month: name,
        published: docsInMonth.filter((d) => ['published', 'signed'].includes(d.status)).length,
        signed: 0,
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

    const summaryCounts = statusCounts(userScopedDocs);

    const completedDocuments = userScopedDocs
      .filter((doc) => ['published', 'signed'].includes(doc.status))
      .sort(
        (a, b) =>
          (b.completedAt ?? b.createdAt).getTime() -
          (a.completedAt ?? a.createdAt).getTime(),
      )
      .slice(0, 200);

    return {
      year: currentYear,
      typeStats,
      deptStats,
      monthlyStats,
      summary: {
        ...summaryCounts,
      },
      incomingSummary: statusCounts(incomingDocs),
      outgoingSummary: statusCounts(outgoingDocs),
      signedDocuments: completedDocuments,
      scopeDepartmentIds: managedDeptIds ?? [],
    };
  }

  private async getSignedDocumentsForUser(
    signerUsername: string,
    start: Date,
    end: Date,
    branchId?: number,
    take = 100,
  ) {
    const rows = await this.prisma.docSignature.findMany({
      where: {
        signerUsername,
        branchId: branchId ?? undefined,
        isConfirmed: true,
        isDraft: false,
        signTime: { gte: start, lte: end },
        Document: { deletedAt: null },
      },
      select: {
        signTime: true,
        createdAt: true,
        Document: {
          select: {
            id: true,
            documentNumber: true,
            title: true,
            status: true,
            createdAt: true,
            Creator: { select: { username: true, fullName: true} },
            DocumentType: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: { signTime: 'desc' },
      take: take * 3,
    });

    const map = new Map<number, any>();
    for (const row of rows) {
      const doc = row.Document;
      if (!doc || map.has(doc.id)) continue;
      map.set(doc.id, {
        ...doc,
        signedAt: row.signTime ?? row.createdAt,
      });
      if (map.size >= take) break;
    }

    return Array.from(map.values());
  }

  @Cron('0 8 1 * *')
  async sendMonthlyDocumentSummaryEmails() {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
    const monthLabel = `${String(start.getUTCMonth() + 1).padStart(2, '0')}/${start.getUTCFullYear()}`;

    const users = await this.prisma.userOrg.findMany({
      where: { status: 'active', deletedAt: null },
      include: { Role: true },
      orderBy: { username: 'asc' },
    });

    for (const user of users) {
      if (!isValidInternalEmailRecipient(user)) continue;

      const [signedDocuments, submittedDocuments] = await Promise.all([
        this.getSignedDocumentsForUser(user.username, start, end, user.branchId, 50),
        this.prisma.document.findMany({
          where: {
            createdByUsername: user.username,
            branchId: user.branchId,
            deletedAt: null,
            submittedAt: { gte: start, lte: end },
          },
          select: {
            id: true,
            documentNumber: true,
            title: true,
            status: true,
            submittedAt: true,
            DocumentType: { select: { name: true } },
          },
          orderBy: { submittedAt: 'desc' },
          take: 50,
        }),
      ]);

      if (signedDocuments.length === 0 && submittedDocuments.length === 0) continue;

      const html = this.buildMonthlyDocumentSummaryHtml(
        user.fullName,
        monthLabel,
        signedDocuments,
        submittedDocuments,
      );
      const attachment = await this.buildMonthlyDocumentSummaryExcel(
        monthLabel,
        signedDocuments,
        submittedDocuments,
      );
      const ok = await this.mailerService.sendMail(
        normalizeRecipientEmail(user.email),
        buildSystemEmailSubject('BÁO CÁO', `Thống kê văn bản tháng ${monthLabel}`),
        html,
        user.branchId,
        [attachment],
      );

      if (!ok) {
        this.logger.warn(`Không gửi được email thống kê tháng ${monthLabel} cho user #${user.username}`);
      }
    }
  }

  private buildMonthlyDocumentSummaryHtml(
    fullName: string,
    monthLabel: string,
    signedDocuments: any[],
    submittedDocuments: any[],
  ) {
    const esc = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const date = (value: unknown) =>
      value ? new Date(value as any).toLocaleDateString('vi-VN') : '-';
    const total = signedDocuments.length + submittedDocuments.length;
    const preview = (items: any[], dateKey: string) =>
      items.length
        ? items
            .slice(0, 6)
            .map(
              (item) => `<tr>
                <td style="padding:10px 0;border-bottom:1px solid #eef2f7;vertical-align:top;">
                  <div style="font-size:13px;font-weight:700;color:#1d4ed8;line-height:18px;">${esc(item.documentNumber)}</div>
                  <div style="font-size:14px;color:#111827;line-height:20px;margin-top:2px;">${esc(item.title)}</div>
                </td>
                <td style="padding:10px 0 10px 12px;border-bottom:1px solid #eef2f7;vertical-align:top;text-align:right;white-space:nowrap;color:#64748b;font-size:13px;line-height:18px;">${date(item[dateKey])}</td>
              </tr>`,
            )
            .join('')
        : '<tr><td colspan="2" style="padding:14px 0;color:#64748b;font-size:14px;">Không có phát sinh trong tháng này.</td></tr>';

    return `
      <div style="margin:0;padding:0;background:#f4f7fb;font-family:Arial,'Helvetica Neue',sans-serif;color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f7fb;margin:0;padding:0;">
          <tr>
            <td align="center" style="padding:28px 14px;">
              <table role="presentation" width="720" cellspacing="0" cellpadding="0" border="0" style="width:720px;max-width:100%;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 12px 32px rgba(15,23,42,0.08);">
                <tr>
                  <td style="background:#0f4c81;padding:26px 30px;color:#ffffff;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="vertical-align:top;">
                          <div style="font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:#bfdbfe;font-weight:700;">BATECO E-OFFICE</div>
                          <div style="font-size:26px;line-height:34px;font-weight:800;margin-top:8px;color:#ffffff;">Báo cáo văn bản tháng ${esc(monthLabel)}</div>
                          <div style="font-size:14px;line-height:22px;margin-top:8px;color:#dbeafe;">Tổng hợp các văn bản đã ký và đã trình ký của anh/chị.</div>
                        </td>
                        <td align="right" style="vertical-align:top;width:120px;">
                          <div style="display:inline-block;background:#ffffff;color:#0f4c81;border-radius:999px;padding:8px 14px;font-size:13px;font-weight:700;">${total} văn bản</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:28px 30px 8px;background:#ffffff;">
                    <div style="font-size:15px;line-height:24px;color:#334155;">Kính gửi <strong style="color:#0f172a;">${esc(fullName)}</strong>,</div>
                    <div style="font-size:15px;line-height:24px;color:#475569;margin-top:10px;">Hệ thống gửi anh/chị bảng thống kê văn bản trong tháng ${esc(monthLabel)}. File Excel chi tiết đã được đính kèm trong email này.</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 30px 8px;background:#ffffff;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td width="50%" style="padding:0 7px 0 0;">
                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:16px;">
                            <tr>
                              <td style="padding:18px;">
                                <div style="font-size:13px;color:#1d4ed8;font-weight:800;text-transform:uppercase;letter-spacing:.4px;">Văn bản đã ký</div>
                                <div style="font-size:34px;line-height:40px;font-weight:900;color:#1e3a8a;margin-top:8px;">${signedDocuments.length}</div>
                              </td>
                            </tr>
                          </table>
                        </td>
                        <td width="50%" style="padding:0 0 0 7px;">
                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#ecfdf5;border:1px solid #bbf7d0;border-radius:16px;">
                            <tr>
                              <td style="padding:18px;">
                                <div style="font-size:13px;color:#047857;font-weight:800;text-transform:uppercase;letter-spacing:.4px;">Văn bản đã trình ký</div>
                                <div style="font-size:34px;line-height:40px;font-weight:900;color:#065f46;margin-top:8px;">${submittedDocuments.length}</div>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 30px 0;background:#ffffff;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:17px;font-weight:800;color:#0f172a;padding-bottom:6px;">Văn bản đã ký gần đây</td>
                      </tr>
                      ${preview(signedDocuments, 'signedAt')}
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:20px 30px 0;background:#ffffff;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:17px;font-weight:800;color:#0f172a;padding-bottom:6px;">Văn bản đã trình ký gần đây</td>
                      </tr>
                      ${preview(submittedDocuments, 'submittedAt')}
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:24px 30px 30px;background:#ffffff;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:14px;">
                      <tr>
                        <td style="padding:14px 16px;font-size:14px;line-height:22px;color:#475569;">
                          <strong style="color:#0f172a;">File đính kèm:</strong> mở file Excel để xem đầy đủ danh sách, loại văn bản, trạng thái và ngày xử lý.
                        </td>
                      </tr>
                    </table>
                    <div style="font-size:12px;line-height:18px;color:#94a3b8;margin-top:18px;text-align:center;">Email được gửi tự động từ hệ thống Bateco E-Office. Vui lòng không trả lời email này.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>`;
  }

  private async buildMonthlyDocumentSummaryExcel(
    monthLabel: string,
    signedDocuments: any[],
    submittedDocuments: any[],
  ) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Bateco E-Office';
    workbook.created = new Date();

    const date = (value: unknown) =>
      value ? new Date(value as any).toLocaleDateString('vi-VN') : '';
    const statusLabelMap: Record<string, string> = {
      draft: 'Nháp',
      submitted: 'Đã trình',
      reviewing: 'Đang duyệt',
      approved: 'Đã duyệt',
      initial_signing: 'Chờ ký nháy',
      signing: 'Đang ký',
      signed: 'Đã ký',
      publishing: 'Chờ ban hành',
      published: 'Đã ban hành',
      rejected: 'Bị từ chối',
      cancelled: 'Đã hủy',
      withdrawn: 'Thu hồi',
      overdue: 'Quá hạn',
      uploaded: 'Tải lên',
    };
    const setupSheet = (sheet: ExcelJS.Worksheet, dateHeader: string) => {
      sheet.columns = [
        { header: 'STT', key: 'stt', width: 8 },
        { header: 'Số/Ký hiệu', key: 'documentNumber', width: 22 },
        { header: 'Tiêu đề', key: 'title', width: 60 },
        { header: 'Loại văn bản', key: 'documentTypeName', width: 24 },
        { header: 'Trạng thái', key: 'statusLabel', width: 18 },
        { header: dateHeader, key: 'actionDate', width: 16 },
      ];
      const header = sheet.getRow(1);
      header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
      header.alignment = { vertical: 'middle', horizontal: 'center' };
      header.height = 24;
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    };
    const addRows = (sheet: ExcelJS.Worksheet, docs: any[], dateKey: string) => {
      docs.forEach((doc, index) => {
        sheet.addRow({
          stt: index + 1,
          documentNumber: doc.documentNumber,
          title: doc.title,
          documentTypeName: doc.DocumentType?.name || '',
          statusLabel: statusLabelMap[doc.status] || doc.status || '',
          actionDate: date(doc[dateKey]),
        });
      });
      sheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
            right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          };
          cell.alignment = { vertical: 'middle', wrapText: rowNumber > 1 };
        });
      });
    };

    const signedSheet = workbook.addWorksheet('Văn bản đã ký');
    setupSheet(signedSheet, 'Ngày ký');
    addRows(signedSheet, signedDocuments, 'signedAt');

    const submittedSheet = workbook.addWorksheet('Văn bản đã trình ký');
    setupSheet(submittedSheet, 'Ngày trình');
    addRows(submittedSheet, submittedDocuments, 'submittedAt');

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      filename: `Thong-ke-van-ban-thang-${monthLabel.replace('/', '-')}.xlsx`,
      content: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  private departmentNameKeys(name?: string | null) {
    const raw = String(name ?? '').trim();
    const normalize = (value: string) =>
      value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');

    const keys = new Set<string>();
    const add = (value: string) => {
      const normalized = normalize(value);
      if (!normalized) return;
      keys.add(normalized);
      keys.add(
        normalized
          .replace(/^(phong|ban|khoi|trung tam|bo phan)\s+/, '')
          .trim(),
      );
    };

    add(raw);

    const normalized = normalize(raw);
    if (/\b(cn?tt|cong nghe tt|cntt)\b/.test(normalized)) {
      add('cong nghe thong tin');
    }
    if (/\b(hcns|hanh chinh nhan su)\b/.test(normalized)) {
      add('hanh chinh nhan su');
    }
    if (/\b(tc kt|tckt|tai chinh ke toan|ke toan)\b/.test(normalized)) {
      add('tai chinh ke toan');
      add('ke toan');
    }
    if (/\b(kd|kinh doanh)\b/.test(normalized)) {
      add('kinh doanh');
    }

    keys.delete('');
    return keys;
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
      { label: 'Số văn bản đã hoàn tất/ban hành', value: report.summary.published },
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
      { header: 'Tổng VB', key: 'total', width: 12 },
      { header: 'Đã hoàn tất/ban hành', key: 'published', width: 24 },
      { header: 'Đang xử lý', key: 'pending', width: 15 },
      { header: 'Bị từ chối', key: 'rejected', width: 12 },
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

    // 3. Sheet Chi tiết văn bản (Detailed Docs)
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
      initial_signing: 'Chờ ký ban đầu', signing: 'Đang ký', signed: 'Đã ban hành',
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
    [summarySheet, deptSheet, detailSheet].forEach((sheet) => {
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
