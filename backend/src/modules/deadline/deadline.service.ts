import { containsIns } from '../../utils/prisma-db.util';
import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { MailerService } from '../mailer/mailer.service';
import { SmsService } from '../mailer/sms.service';
import {
  buildDeadlineEmail,
  DeadlineEmailParams,
} from '../mailer/deadline-email.template';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { isValidInternalEmailRecipient } from '../../utils/email-recipient.util';
import { formatDateTimeVi } from '../../utils/datetime-vi.util';

const USER_SELECT = {
  username: true,
  fullName: true,
  email: true,
  phone: true,
  notificationPhone: true,
  Department: { select: { id: true, name: true } },
  Role: { select: { code: true, name: true } },
  Position: { select: { name: true } },
};

@Injectable()
export class DeadlineService {
  private readonly logger = new Logger(DeadlineService.name);
  private readonly REMINDER_HOURS = 2;
  private readonly ESCALATION_LOOKAHEAD_HOURS = 24;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleDeadlineCheck() {
    this.logger.log('Checking document deadlines...');
    await this.sendReminders();
    await this.markOverdue();
  }

  /** Manually trigger for testing */
  async runNow() {
    this.logger.log('[MANUAL] Running deadline check...');
    await this.sendReminders();
    await this.markOverdue();
    return { message: 'Deadline check completed' };
  }

  private getPhone(user: {
    phone?: string | null;
    notificationPhone?: string | null;
  }): string | null {
    return user.notificationPhone || user.phone || null;
  }

  private sendDeadlineEmail(
    recipient: { email?: string | null; Role?: { code?: string | null } | null },
    branchId: number,
    params: DeadlineEmailParams,
  ) {
    if (!isValidInternalEmailRecipient(recipient)) return;
    const { subject, html } = buildDeadlineEmail(params);
    void this.mailer.sendMail(recipient.email!, subject, html, branchId);
  }

  private async createDedupReminderNotification(params: {
    branchId: number;
    username: string;
    title: string;
    message: string;
    referenceId: number;
    type?: 'warning' | 'error' | 'info' | 'success';
  }) {
    const recent = await this.prisma.notification.findFirst({
      where: {
        username: params.username,
        referenceType: 'deadline_reminder',
        referenceId: params.referenceId,
        createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) },
      },
      select: { id: true },
    });

    if (recent) return;

    await this.prisma.notification.create({
      data: {
        branchId: params.branchId,
        username: params.username,
        title: params.title,
        message: params.message,
        type: params.type ?? 'warning',
        referenceType: 'deadline_reminder',
        referenceId: params.referenceId,
      },
    });
  }

  private async getEscalationRecipients(params: {
    branchId: number;
    approverUsername: string;
    approverRoleCode?: string | null;
    approverPositionName?: string | null;
  }) {
    // 1. Tải thông tin người duyệt hiện tại bao gồm vai trò, chức vụ, phòng ban
    const approver = await this.prisma.userOrg.findUnique({
      where: { username: params.approverUsername },
      select: {
        username: true,
        departmentId: true,
        Department: {
          select: {
            id: true,
            parentId: true,
            managerUsername: true,
          },
        },
        Position: { select: { code: true, name: true } },
        Role: { select: { code: true } },
      },
    });

    const positionCode = approver?.Position?.code ?? '';
    const positionName = approver?.Position?.name ?? params.approverPositionName ?? '';

    // Kiểm tra xem người duyệt có phải PTGD hoặc Trưởng khối không
    const isPtgdOrTk =
      positionCode === 'POS_PTGD' ||
      positionCode === 'POS_TK' ||
      positionName.toLowerCase().includes('phó tổng giám đốc') ||
      positionName.toLowerCase().includes('trưởng khối');

    if (isPtgdOrTk) {
      // PTGD hoặc Trưởng khối: chỉ báo cho Tổng Giám đốc (TGD)
      return this.prisma.userOrg.findMany({
        where: {
          branchId: params.branchId,
          deletedAt: null,
          status: 'active',
          username: { not: params.approverUsername },
          OR: [
            { Position: { code: 'POS_TGD' } },
            {
              Position: {
                name: containsIns('Tổng Giám đốc'),
              },
            },
          ],
        },
        select: { username: true, fullName: true },
      });
    }

    // Các vai trò thấp hơn (Trưởng phòng, Nhân viên, Thư ký...): Dò ngược cây sơ đồ tổ chức
    const managerIds = new Set<string>();

    // Trưởng phòng của chính phòng ban của mình (nếu approver không phải trưởng phòng đó)
    if (approver?.Department?.managerUsername && approver.Department.managerUsername !== params.approverUsername) {
      managerIds.add(approver.Department.managerUsername);
    }

    // Dò tiếp lên các cấp trên quản lý (Block manager, PTGD...)
    let currentDeptId = approver?.Department?.parentId ?? null;
    while (currentDeptId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: currentDeptId },
        select: { id: true, parentId: true, managerUsername: true },
      });
      if (!dept) break;
      if (dept.managerUsername && dept.managerUsername !== params.approverUsername) {
        managerIds.add(dept.managerUsername);
      }
      currentDeptId = dept.parentId;
    }

    const managerIdsArr = Array.from(managerIds);

    const superiorUsers = await this.prisma.userOrg.findMany({
      where: {
        username: { in: managerIdsArr },
        branchId: params.branchId,
        deletedAt: null,
        status: 'active',
      },
      select: { username: true, fullName: true },
    });

    // Nếu không tìm thấy quản lý cấp trên trực tiếp nào, fallback báo cho TGD để tránh mất văn bản
    if (superiorUsers.length === 0) {
      return this.prisma.userOrg.findMany({
        where: {
          branchId: params.branchId,
          deletedAt: null,
          status: 'active',
          username: { not: params.approverUsername },
          OR: [
            { Position: { code: 'POS_TGD' } },
            {
              Position: {
                name: containsIns('Tổng Giám đốc'),
              },
            },
          ],
        },
        select: { username: true, fullName: true },
      });
    }

    return superiorUsers;
  }

  private resolveApproverLevel(params: {
    roleCode?: string | null;
    positionName?: string | null;
  }): { code: string; name: string } {
    const roleCode = params.roleCode ?? '';
    const pos = (params.positionName ?? '').toLowerCase();

    if (roleCode === 'ROLE_MANAGER') {
      return { code: 'TP', name: 'Trưởng phòng' };
    }
    if (roleCode === 'ROLE_SECRETARY') {
      return { code: 'TK', name: 'Thư ký' };
    }
    if (roleCode === 'ROLE_DIRECTOR') {
      if (pos.includes('phó tổng giám đốc')) {
        return { code: 'PTGD', name: 'Phó Tổng Giám đốc' };
      }
      if (pos.includes('tổng giám đốc')) {
        return { code: 'TGD', name: 'Tổng Giám đốc' };
      }
      return { code: 'LD', name: 'Lãnh đạo' };
    }
    if (roleCode === 'ROLE_ADMIN') {
      return { code: 'ADMIN', name: 'Quản trị' };
    }
    return { code: 'NV', name: 'Nhân viên' };
  }

  private normalizeVietnameseText(value: string): string {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .trim();
  }

  private isTgdPosition(positionName?: string | null): boolean {
    const normalized = this.normalizeVietnameseText(positionName ?? '');
    return (
      normalized.includes('tong giam doc') &&
      !normalized.includes('pho tong giam doc')
    );
  }

  private async getDescendantDepartmentIds(
    rootIds: number[],
    branchId?: number | null,
  ): Promise<number[]> {
    const visited = new Set<number>();
    let frontier = Array.from(
      new Set(
        rootIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    );

    while (frontier.length > 0) {
      frontier.forEach((id) => visited.add(id));

      const children = await this.prisma.department.findMany({
        where: {
          status: 'active',
          branchId: branchId ?? undefined,
          parentId: { in: frontier },
        },
        select: { id: true },
      });

      frontier = children
        .map((c) => c.id)
        .filter((id) => !visited.has(id));
    }

    return Array.from(visited);
  }

  private async resolveNearOverdueScope(
    user: JwtUser,
    userDbInput?: any,
  ): Promise<{
    roleCode: string;
    fullAccess: boolean;
    selfOnly: boolean;
    departmentIds: number[];
  }> {
    const userDb =
      userDbInput ??
      (await this.prisma.userOrg.findUnique({
        where: { username: user.sub },
        include: {
          Role: { select: { code: true } },
          Position: { select: { name: true } },
        },
      }));

    const roleCode = String(userDb?.Role?.code ?? '');
    if (roleCode === 'ROLE_ADMIN') {
      return {
        roleCode,
        fullAccess: true,
        selfOnly: false,
        departmentIds: [],
      };
    }

    if (roleCode === 'ROLE_DIRECTOR' && this.isTgdPosition(userDb?.Position?.name)) {
      return {
        roleCode,
        fullAccess: true,
        selfOnly: false,
        departmentIds: [],
      };
    }

    const isLeadership = roleCode === 'ROLE_DIRECTOR' || roleCode === 'ROLE_MANAGER';
    if (!isLeadership) {
      return {
        roleCode,
        fullAccess: false,
        selfOnly: true,
        departmentIds: [],
      };
    }

    const branchId = user.branchId ?? userDb?.branchId ?? null;
    const managedDepartments = await this.prisma.department.findMany({
      where: {
        managerUsername: user.sub,
        status: 'active',
        branchId: branchId ?? undefined,
      },
      select: { id: true },
    });

    const rootSet = new Set<number>(managedDepartments.map((d) => d.id));
    const ownDeptId = Number(userDb?.departmentId ?? 0);
    if (Number.isFinite(ownDeptId) && ownDeptId > 0) {
      rootSet.add(ownDeptId);
    }

    const departmentIds = await this.getDescendantDepartmentIds(
      Array.from(rootSet),
      branchId,
    );

    if (departmentIds.length === 0) {
      return {
        roleCode,
        fullAccess: false,
        selfOnly: true,
        departmentIds: [],
      };
    }

    return {
      roleCode,
      fullAccess: false,
      selfOnly: false,
      departmentIds,
    };
  }

  private async canCurrentUserRemind(params: {
    currentUsername: string;
    currentUserRoleCode?: string | null;
    branchId: number;
    approverUsername: string;
    approverRoleCode?: string | null;
    approverPositionName?: string | null;
  }): Promise<boolean> {
    if (params.currentUsername === params.approverUsername) return false;
    if (params.currentUserRoleCode === 'ROLE_ADMIN') return true;

    const recipients = await this.getEscalationRecipients({
      branchId: params.branchId,
      approverUsername: params.approverUsername,
      approverRoleCode: params.approverRoleCode,
      approverPositionName: params.approverPositionName,
    });

    return recipients.some((u) => u.username === params.currentUsername);
  }

  private async sendReminders() {
    const now = new Date();
    const reminderThreshold = new Date(
      now.getTime() + this.REMINDER_HOURS * 60 * 60 * 1000,
    );

    const approaching = await this.prisma.docApproval.findMany({
      where: {
        status: 'waiting',
        deadline: { not: null, gt: now, lte: reminderThreshold },
      },
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            branchId: true,
            createdByUsername: true,
            Creator: { select: USER_SELECT },
          },
        },
        Approver: { select: USER_SELECT },
        WorkflowStep: { select: { stepName: true } },
      },
    });

    if (approaching.length === 0) {
      this.logger.log('No approaching deadlines found.');
      return;
    }

    for (const approval of approaching) {
      const doc = approval.Document;
      const deadlineStr = formatDateTimeVi(approval.deadline!);
      const stepName = approval.WorkflowStep.stepName;
      const hoursLeft = Math.max(
        0,
        Math.round((approval.deadline!.getTime() - now.getTime()) / (1000 * 60 * 60)),
      );

      // ── In-app notification ───────────────────────────────────────
      await this.createDedupReminderNotification({
        branchId: doc.branchId,
        username: approval.approverUsername,
        title: `Sắp hết hạn: ${doc.documentNumber}`,
        message: `Văn bản "${doc.title}" cần ${stepName} trước ${deadlineStr}. Còn chưa đến ${this.REMINDER_HOURS} giờ.`,
        referenceId: approval.id,
      });

      if (doc.createdByUsername !== approval.approverUsername) {
        await this.createDedupReminderNotification({
          branchId: doc.branchId,
          username: doc.createdByUsername,
          title: `Văn bản sắp hết hạn xử lý: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" đang chờ ${approval.Approver.fullName} ${stepName}, hạn: ${deadlineStr}.`,
          referenceId: approval.id,
        });
      }

      const escalationRecipients = await this.getEscalationRecipients({
        branchId: doc.branchId,
        approverUsername: approval.approverUsername,
        approverRoleCode: (approval.Approver as any)?.Role?.code,
        approverPositionName: (approval.Approver as any)?.Position?.name,
      });

      for (const recipient of escalationRecipients) {
        if (recipient.username === approval.approverUsername || recipient.username === doc.createdByUsername) {
          continue;
        }
        await this.createDedupReminderNotification({
          branchId: doc.branchId,
          username: recipient.username,
          title: `Nhắc cấp trên: VB sắp quá hạn (${doc.documentNumber})`,
          message: `Văn bản "${doc.title}" gần hết hạn tại bước ${stepName} do ${approval.Approver.fullName} phụ trách. Hạn: ${deadlineStr}.`,
          referenceId: approval.id,
          type: 'warning',
        });
      }

      // ── Email ─────────────────────────────────────────────────────
      if (approval.Approver.email) {
        this.sendDeadlineEmail(
          approval.Approver,
          doc.branchId,
          {
            variant: 'approaching_approver',
            recipientName: approval.Approver.fullName,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName,
            deadline: deadlineStr,
            hoursLeft,
          },
        );
      }
      if (doc.Creator?.email && doc.createdByUsername !== approval.approverUsername) {
        this.sendDeadlineEmail(
          doc.Creator,
          doc.branchId,
          {
            variant: 'approaching_creator',
            recipientName: doc.Creator.fullName,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName,
            deadline: deadlineStr,
            approverName: approval.Approver.fullName,
          },
        );
      }

      // ── SMS ───────────────────────────────────────────────────────
      const approverPhone = this.getPhone(approval.Approver);
      if (approverPhone) {
        void this.sms.sendSms(
          approverPhone,
          `[DMS] Sap het han: VB ${doc.documentNumber} can ${stepName} truoc ${deadlineStr}. Vui long xu ly.`,
          doc.branchId,
        );
      }
      const creatorPhone = doc.Creator ? this.getPhone(doc.Creator) : null;
      if (creatorPhone && doc.createdByUsername !== approval.approverUsername) {
        void this.sms.sendSms(
          creatorPhone,
          `[DMS] VB ${doc.documentNumber} sap het han. Dang cho ${approval.Approver.fullName} ${stepName}. Han: ${deadlineStr}.`,
          doc.branchId,
        );
      }

      this.logger.log(
        `Reminder sent for DocApproval #${approval.id} (${doc.documentNumber})`,
      );
    }
  }

  async listNearOverdue(user: JwtUser, hours?: number, limit?: number) {
    const now = new Date();
    const lookahead =
      Number.isFinite(hours) && hours && hours > 0
        ? Math.min(hours, 72)
        : this.ESCALATION_LOOKAHEAD_HOURS;
    const take =
      Number.isFinite(limit) && limit && limit > 0 ? Math.min(limit, 200) : 50;

    const userDb = await this.prisma.userOrg.findUnique({
      where: { username: user.sub },
      include: {
        Role: { select: { code: true } },
        Position: { select: { name: true } },
      },
    });

    const visibilityScope = await this.resolveNearOverdueScope(user, userDb);

    const where: any = {
      status: 'waiting',
      deadline: {
        not: null,
        gt: now,
        lte: new Date(now.getTime() + lookahead * 60 * 60 * 1000),
      },
      Document: {
        deletedAt: null,
        branchId: user.branchId ?? undefined,
      },
    };

    const roleCode = visibilityScope.roleCode;
    if (!visibilityScope.fullAccess) {
      if (visibilityScope.selfOnly) {
        where.approverUsername = user.sub;
      } else if (visibilityScope.departmentIds.length > 0) {
        where.Approver = {
          departmentId: { in: visibilityScope.departmentIds },
        };
      } else {
        where.approverUsername = user.sub;
      }
    }

    const rows = await this.prisma.docApproval.findMany({
      where,
      orderBy: { deadline: 'asc' },
      take,
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            status: true,
            currentStep: true,
            Workflow: {
              select: {
                WorkflowSteps: {
                  where: { stepOrder: { gt: 0 } },
                  select: { stepOrder: true, stepName: true },
                },
              },
            },
          },
        },
        WorkflowStep: { select: { stepName: true } },
        Approver: {
          select: {
            username: true,
            fullName: true,
            Department: { select: { id: true, name: true } },
            Role: { select: { code: true, name: true } },
            Position: { select: { name: true } },
          },
        },
      },
    });

    const enriched = await Promise.all(rows.map(async (r) => {
      const role = r.Approver?.Role?.code ?? '';
      const pos = r.Approver?.Position?.name ?? '';
      const level = this.resolveApproverLevel({
        roleCode: role,
        positionName: pos,
      });
      let escalationTargets: string[] = [];
      if (role === 'ROLE_MANAGER') escalationTargets = ['TK', 'PTGD', 'TGD'];
      else if (role === 'ROLE_SECRETARY') escalationTargets = ['PTGD', 'TGD'];
      else if (
        role === 'ROLE_DIRECTOR' &&
        pos.toLowerCase().includes('phó tổng giám đốc')
      ) {
        escalationTargets = ['TGD'];
      }

      const msLeft = (r.deadline?.getTime?.() ?? now.getTime()) - now.getTime();
      const hoursLeft = Math.max(0, Math.round(msLeft / (1000 * 60 * 60)));

      const canRemind = await this.canCurrentUserRemind({
        currentUsername: user.sub,
        currentUserRoleCode: roleCode,
        branchId: user.branchId ?? 0,
        approverUsername: r.approverUsername,
        approverRoleCode: role,
        approverPositionName: pos,
      });

      const configuredStepName =
        r.Document?.Workflow?.WorkflowSteps?.find(
          (s) => s.stepOrder === r.Document?.currentStep,
        )?.stepName ?? null;

      const effectiveStepName =
        configuredStepName || r.WorkflowStep?.stepName || 'Chưa xác định';

      return {
        approvalId: r.id,
        documentId: r.Document.id,
        documentNumber: r.Document.documentNumber,
        title: r.Document.title,
        documentStatus: r.Document.status,
        stepName: effectiveStepName,
        deadline: r.deadline,
        hoursLeft,
        approverName: r.Approver?.fullName,
        approverRoleCode: r.Approver?.Role?.code,
        approverRoleName: r.Approver?.Role?.name,
        approverPositionName: r.Approver?.Position?.name,
        approverDepartmentId: r.Approver?.Department?.id,
        approverDepartmentName: r.Approver?.Department?.name,
        approverLevelCode: level.code,
        approverLevelName: level.name,
        escalationTargets,
        canRemind,
      };
    }));

    enriched.sort((a, b) => {
      const deptCmp = (a.approverDepartmentName ?? '').localeCompare(
        b.approverDepartmentName ?? '',
        'vi',
      );
      if (deptCmp !== 0) return deptCmp;
      return a.hoursLeft - b.hoursLeft;
    });

    return enriched;
  }

  async remindNearOverdue(approvalId: number, user: JwtUser) {
    const userDb = await this.prisma.userOrg.findUnique({
      where: { username: user.sub },
      include: {
        Role: { select: { code: true } },
        Position: { select: { name: true } },
      },
    });

    const visibilityScope = await this.resolveNearOverdueScope(user, userDb);

    const approval = await this.prisma.docApproval.findUnique({
      where: { id: approvalId },
      include: {
        WorkflowStep: { select: { stepName: true } },
        Approver: { select: USER_SELECT },
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            branchId: true,
            createdByUsername: true,
          },
        },
      },
    });

    if (!approval || !approval.Document) {
      throw new NotFoundException('Không tìm thấy mục xử lý gần quá hạn');
    }

    if (
      Number.isFinite(user.branchId) &&
      Number(user.branchId) > 0 &&
      approval.Document.branchId !== Number(user.branchId)
    ) {
      throw new ForbiddenException('Bạn không có quyền nhắc nhở ở mục này');
    }

    if (!visibilityScope.fullAccess) {
      if (visibilityScope.selfOnly) {
        if (approval.approverUsername !== user.sub) {
          throw new ForbiddenException('Bạn không có quyền nhắc nhở ở mục này');
        }
      } else {
        const approverDeptId = Number(approval.Approver?.Department?.id ?? 0);
        if (
          !Number.isFinite(approverDeptId) ||
          approverDeptId <= 0 ||
          !visibilityScope.departmentIds.includes(approverDeptId)
        ) {
          throw new ForbiddenException('Bạn không có quyền nhắc nhở ở mục này');
        }
      }
    }

    if (approval.status !== 'waiting') {
      throw new ForbiddenException('Mục xử lý không còn ở trạng thái chờ');
    }

    const canRemind = await this.canCurrentUserRemind({
      currentUsername: user.sub,
      currentUserRoleCode: userDb?.Role?.code,
      branchId: approval.Document.branchId,
      approverUsername: approval.approverUsername,
      approverRoleCode: (approval.Approver as any)?.Role?.code,
      approverPositionName: (approval.Approver as any)?.Position?.name,
    });

    if (!canRemind) {
      throw new ForbiddenException('Bạn không có quyền nhắc nhở ở mục này');
    }

    const recent = await this.prisma.notification.findFirst({
      where: {
        username: approval.approverUsername,
        referenceType: 'deadline_reminder_manual',
        referenceId: approval.id,
        createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) },
      },
      select: { id: true },
    });

    if (!recent) {
      await this.prisma.notification.create({
        data: {
          branchId: approval.Document.branchId,
          username: approval.approverUsername,
          title: `Nhắc nhở xử lý: ${approval.Document.documentNumber}`,
          message: `${user.fullName} đã nhắc bạn xử lý văn bản "${approval.Document.title}" tại bước ${approval.WorkflowStep.stepName}.`,
          type: 'warning',
          referenceType: 'deadline_reminder_manual',
          referenceId: approval.id,
        },
      });
    }

    await this.prisma.docHistory.create({
      data: {
        branchId: approval.Document.branchId,
        documentId: approval.Document.id,
        username: user.sub,
        action: 'remind',
        description: `${user.fullName} nhắc nhở ${approval.Approver.fullName} xử lý bước ${approval.WorkflowStep.stepName}.`,
      },
    });

    const email = approval.Approver.email;
    if (email) {
      this.sendDeadlineEmail(
        approval.Approver,
        approval.Document.branchId,
        {
          variant: 'manual_reminder',
          recipientName: approval.Approver.fullName,
          documentId: approval.Document.id,
          documentNumber: approval.Document.documentNumber,
          documentTitle: approval.Document.title,
          stepName: approval.WorkflowStep.stepName,
          remindedByName: user.fullName,
        },
      );
    }

    const phone = this.getPhone(approval.Approver);
    if (phone) {
      void this.sms.sendSms(
        phone,
        `[DMS] NHAC NHO: ${user.fullName} vua nhac ban xu ly VB ${approval.Document.documentNumber} (buoc ${approval.WorkflowStep.stepName}).`,
        approval.Document.branchId,
      );
    }

    return {
      approvalId: approval.id,
      remindedApproverId: approval.approverUsername,
      remindedApproverName: approval.Approver.fullName,
      channels: ['app', 'email', 'sms'],
      message: 'Đã gửi nhắc nhở qua app, email và SMS',
    };
  }

  private async markOverdue() {
    const now = new Date();

    const overdue = await this.prisma.docApproval.findMany({
      where: {
        status: 'waiting',
        deadline: { not: null, lt: now },
      },
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            branchId: true,
            status: true,
            createdByUsername: true,
            Creator: { select: USER_SELECT },
          },
        },
        Approver: { select: USER_SELECT },
        WorkflowStep: { select: { stepName: true } },
      },
    });

    for (const approval of overdue) {
      const doc = approval.Document;
      if (doc.status === 'overdue') continue;

      await this.prisma.$transaction([
        this.prisma.document.update({
          where: { id: doc.id },
          data: { status: 'overdue' },
        }),
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId: doc.id,
            username: approval.approverUsername,
            action: 'overdue',
            description: `Văn bản quá hạn xử lý tại bước "${approval.WorkflowStep.stepName}" (${approval.Approver.fullName})`,
          },
        }),
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: approval.approverUsername,
            title: `Quá hạn: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã quá hạn xử lý tại bước ${approval.WorkflowStep.stepName}.`,
            type: 'error',
            referenceType: 'document',
            referenceId: doc.id,
          },
        }),
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: doc.createdByUsername,
            title: `Văn bản quá hạn: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã quá hạn tại bước ${approval.WorkflowStep.stepName} (${approval.Approver.fullName}).`,
            type: 'error',
            referenceType: 'document',
            referenceId: doc.id,
          },
        }),
      ]);

      const deadlineStr = approval.deadline
        ? formatDateTimeVi(approval.deadline)
        : '—';

      // ── Email ─────────────────────────────────────────────────────
      if (approval.Approver.email) {
        this.sendDeadlineEmail(
          approval.Approver,
          doc.branchId,
          {
            variant: 'overdue_approver',
            recipientName: approval.Approver.fullName,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName: approval.WorkflowStep.stepName,
            deadline: deadlineStr,
          },
        );
      }
      if (doc.Creator?.email && doc.createdByUsername !== approval.approverUsername) {
        this.sendDeadlineEmail(
          doc.Creator,
          doc.branchId,
          {
            variant: 'overdue_creator',
            recipientName: doc.Creator.fullName,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName: approval.WorkflowStep.stepName,
            deadline: deadlineStr,
            approverName: approval.Approver.fullName,
          },
        );
      }

      // ── SMS ───────────────────────────────────────────────────────
      const approverPhone = this.getPhone(approval.Approver);
      if (approverPhone) {
        void this.sms.sendSms(
          approverPhone,
          `[DMS] QUA HAN: VB ${doc.documentNumber} da qua han tai buoc ${approval.WorkflowStep.stepName}. Xu ly ngay!`,
          doc.branchId,
        );
      }
      const creatorPhone = doc.Creator ? this.getPhone(doc.Creator) : null;
      if (creatorPhone && doc.createdByUsername !== approval.approverUsername) {
        void this.sms.sendSms(
          creatorPhone,
          `[DMS] VB ${doc.documentNumber} da qua han tai buoc ${approval.WorkflowStep.stepName} (${approval.Approver.fullName}).`,
          doc.branchId,
        );
      }

      this.logger.warn(
        `Document #${doc.id} (${doc.documentNumber}) marked as OVERDUE`,
      );
    }
  }
}
