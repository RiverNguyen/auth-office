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
import { BravoEmployeeService } from '../sync/bravo-employee.service';

type RoleSelect = { code: string; name: string } | null;

type UserRoleActor = {
  username: string;
  Role: RoleSelect;
};

@Injectable()
export class DeadlineService {
  private readonly logger = new Logger(DeadlineService.name);
  private readonly REMINDER_HOURS = 2;
  private readonly ESCALATION_LOOKAHEAD_HOURS = 24;
  private running = false;
  private lastRunAt: string | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  private async loadUserRolesByUsernames(
    usernames: Array<string | null | undefined>,
  ): Promise<Map<string, UserRoleActor>> {
    const unique = Array.from(
      new Set(
        usernames
          .map((u) => String(u ?? '').trim())
          .filter((u) => u.length > 0),
      ),
    );
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.userRole.findMany({
      where: { username: { in: unique }, deletedAt: null },
      select: {
        username: true,
        Role: { select: { code: true, name: true } },
      },
    });
    return new Map(
      rows.map((r) => [
        r.username.toLowerCase(),
        { username: r.username, Role: r.Role },
      ]),
    );
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleDeadlineCheck() {
    await this.executeCheck('cron');
  }

  /** Manually trigger for testing */
  async runNow() {
    const started = await this.executeCheck('manual');
    return {
      message: started
        ? 'Deadline check completed'
        : 'Deadline check đang chạy',
    };
  }

  getStatus() {
    return {
      scheduled: true,
      running: this.running,
      lastRunAt: this.lastRunAt,
      lastError: this.lastError,
      reminderHours: this.REMINDER_HOURS,
      cronInterval: 'EVERY_30_MINUTES',
    };
  }

  private async executeCheck(source: 'cron' | 'manual') {
    if (this.running) {
      this.logger.warn(`Deadline check already running (${source})`);
      return false;
    }
    this.running = true;
    this.logger.log(
      source === 'manual'
        ? '[MANUAL] Running deadline check...'
        : 'Checking document deadlines...',
    );
    try {
      await this.sendReminders();
      await this.markOverdue();
      await this.sendDocumentExpiryReminders();
      this.lastRunAt = new Date().toISOString();
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      this.logger.error(`Deadline check failed: ${this.lastError}`);
      throw error;
    } finally {
      this.running = false;
    }
  }

  private getPhone(user: {
    phone?: string | null;
    notificationPhone?: string | null;
  } | null | undefined): string | null {
    if (!user) return null;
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
  }): Promise<boolean> {
    // Một lần nhắc cho mỗi người / mỗi lượt sắp hết hạn (cron 30 phút, cửa sổ nhắc REMINDER_HOURS)
    const recent = await this.prisma.notification.findFirst({
      where: {
        username: params.username,
        referenceType: 'deadline_reminder',
        referenceId: params.referenceId,
        createdAt: {
          gt: new Date(Date.now() - this.REMINDER_HOURS * 60 * 60 * 1000),
        },
      },
      select: { id: true },
    });

    if (recent) return false;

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
    return true;
  }

  private async getEscalationRecipients(params: {
    branchId: number;
    approverUsername: string;
    approverRoleCode?: string | null;
    approverPositionName?: string | null;
  }) {
    // Position/Department no longer on UserProfile — escalate by role only.
    void params.approverPositionName;
    if (params.approverRoleCode === 'ROLE_DIRECTOR') {
      return [];
    }
    return this.prisma.userRole.findMany({
      where: {
        deletedAt: null,
        status: 'active',
        username: { not: params.approverUsername },
        Role: {
          code: 'ROLE_DIRECTOR',
          OR: [{ branchId: params.branchId }, { branchId: null }],
        },
      },
      select: { username: true },
    });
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
      (await this.prisma.userRole.findUnique({
        where: { username: user.sub },
        include: {
          Role: { select: { code: true } },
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

    // Position no longer on UserProfile — treat directors as full access
    if (roleCode === 'ROLE_DIRECTOR') {
      return {
        roleCode,
        fullAccess: true,
        selfOnly: false,
        departmentIds: [],
      };
    }

    const isLeadership = roleCode === 'ROLE_MANAGER';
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
          },
        },
        WorkflowStep: { select: { stepName: true } },
      },
    });

    if (approaching.length === 0) {
      this.logger.log('No approaching deadlines found.');
      return;
    }

    const roleMap = await this.loadUserRolesByUsernames([
      ...approaching.map((a) => a.approverUsername),
      ...approaching.map((a) => a.Document.createdByUsername),
    ]);

    for (const approval of approaching) {
      const doc = approval.Document;
      const approver = roleMap.get(approval.approverUsername.toLowerCase());
      const deadlineStr = formatDateTimeVi(approval.deadline!);
      const stepName = approval.WorkflowStep.stepName;
      const hoursLeft = Math.max(
        0,
        Math.round((approval.deadline!.getTime() - now.getTime()) / (1000 * 60 * 60)),
      );

      // ── In-app notification (email chỉ gửi khi lần nhắc này mới được tạo) ──
      const approverReminded = await this.createDedupReminderNotification({
        branchId: doc.branchId,
        username: approval.approverUsername,
        title: `Sắp hết hạn: ${doc.documentNumber}`,
        message: `Văn bản "${doc.title}" cần ${stepName} trước ${deadlineStr}. Còn chưa đến ${this.REMINDER_HOURS} giờ.`,
        referenceId: approval.id,
      });

      const creatorReminded =
        doc.createdByUsername !== approval.approverUsername &&
        (await this.createDedupReminderNotification({
          branchId: doc.branchId,
          username: doc.createdByUsername,
          title: `Văn bản sắp hết hạn xử lý: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" đang chờ ${approval.approverUsername} ${stepName}, hạn: ${deadlineStr}.`,
          referenceId: approval.id,
        }));

      const escalationRecipients = await this.getEscalationRecipients({
        branchId: doc.branchId,
        approverUsername: approval.approverUsername,
        approverRoleCode: approver?.Role?.code,
        approverPositionName: null,
      });

      for (const recipient of escalationRecipients) {
        if (recipient.username === approval.approverUsername || recipient.username === doc.createdByUsername) {
          continue;
        }
        await this.createDedupReminderNotification({
          branchId: doc.branchId,
          username: recipient.username,
          title: `Nhắc cấp trên: VB sắp quá hạn (${doc.documentNumber})`,
          message: `Văn bản "${doc.title}" gần hết hạn tại bước ${stepName} do ${approval.approverUsername} phụ trách. Hạn: ${deadlineStr}.`,
          referenceId: approval.id,
          type: 'warning',
        });
      }

      if (!approverReminded && !creatorReminded) continue;

      // ── Email (từ Bravo employee email) ─────────────────────────
      const contactMap = await this.bravoEmployees.findContactsByUsernames([
        approval.approverUsername,
        doc.createdByUsername,
      ]);
      const approverContact = contactMap.get(
        approval.approverUsername.toLowerCase(),
      );
      const creatorContact = contactMap.get(
        doc.createdByUsername.toLowerCase(),
      );
      const approverEmail = approverContact?.email?.trim() || null;
      if (approverEmail && approverReminded) {
        this.sendDeadlineEmail(
          { email: approverEmail, Role: approver?.Role },
          doc.branchId,
          {
            variant: 'approaching_approver',
            recipientName:
              approverContact?.fullName?.trim() || approval.approverUsername,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName,
            deadline: deadlineStr,
            hoursLeft,
          },
        );
      }
      const creatorEmail = creatorContact?.email?.trim() || null;
      if (creatorEmail && creatorReminded) {
        this.sendDeadlineEmail(
          { email: creatorEmail },
          doc.branchId,
          {
            variant: 'approaching_creator',
            recipientName:
              creatorContact?.fullName?.trim() || doc.createdByUsername,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName,
            deadline: deadlineStr,
            approverName: approval.approverUsername,
          },
        );
      }

      // ── SMS ───────────────────────────────────────────────────────
      const approverPhone = null;
      if (approverPhone) {
        void this.sms.sendSms(
          approverPhone,
          `[DMS] Sap het han: VB ${doc.documentNumber} can ${stepName} truoc ${deadlineStr}. Vui long xu ly.`,
          doc.branchId,
        );
      }
      const creatorPhone = null;
      if (creatorPhone && doc.createdByUsername !== approval.approverUsername) {
        void this.sms.sendSms(
          creatorPhone,
          `[DMS] VB ${doc.documentNumber} sap het han. Dang cho ${approval.approverUsername} ${stepName}. Han: ${deadlineStr}.`,
          doc.branchId,
        );
      }

      this.logger.log(
        `Reminder sent for DocApproval #${approval.id} (${doc.documentNumber})`,
      );
    }
  }

  private async sendDocumentExpiryReminders() {
    const now = new Date();
    const docs = await this.prisma.document.findMany({
      where: {
        deletedAt: null,
        expiryDate: { not: null, gt: now },
        expiryReminderDays: { not: null },
        status: {
          notIn: ['cancelled', 'withdrawn', 'rejected'],
        },
      },
      select: {
        id: true,
        branchId: true,
        documentNumber: true,
        title: true,
        createdByUsername: true,
        expiryDate: true,
        expiryReminderDays: true,
      },
    });

    if (docs.length === 0) return;

    for (const doc of docs) {
      const reminderDays = Number(doc.expiryReminderDays ?? 0);
      if (!Number.isFinite(reminderDays) || reminderDays < 0 || !doc.expiryDate) {
        continue;
      }

      const reminderAt = new Date(
        doc.expiryDate.getTime() - reminderDays * 24 * 60 * 60 * 1000,
      );
      if (now.getTime() < reminderAt.getTime()) {
        continue;
      }

      const recent = await this.prisma.notification.findFirst({
        where: {
          username: doc.createdByUsername,
          referenceType: 'document_expiry_reminder',
          referenceId: doc.id,
          createdAt: { gt: new Date(now.getTime() - 20 * 60 * 60 * 1000) },
        },
        select: { id: true },
      });
      if (recent) continue;

      const expiryStr = formatDateTimeVi(doc.expiryDate);
      const title = `Sắp hết hiệu lực: ${doc.documentNumber}`;
      const message =
        reminderDays > 0
          ? `Văn bản "${doc.title}" sẽ hết hiệu lực vào ${expiryStr}. Còn khoảng ${reminderDays} ngày theo cấu hình nhắc.`
          : `Văn bản "${doc.title}" sẽ hết hiệu lực vào ${expiryStr}.`;

      await this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: doc.createdByUsername,
          title,
          message,
          type: 'warning',
          referenceType: 'document_expiry_reminder',
          referenceId: doc.id,
        },
      });

      const contact = (
        await this.bravoEmployees.findContactsByUsernames([doc.createdByUsername])
      ).get(doc.createdByUsername.toLowerCase());
      const email = contact?.email?.trim() || null;
      if (email) {
        const html = `
          <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6">
            <p>Xin chào ${contact?.fullName?.trim() || doc.createdByUsername},</p>
            <p>Văn bản <strong>${doc.documentNumber}</strong> - "${doc.title}" sắp hết hiệu lực vào <strong>${expiryStr}</strong>.</p>
            <p>Vui lòng kiểm tra và xử lý nếu cần.</p>
          </div>
        `;
        void this.mailer.sendMail(email, title, html, doc.branchId);
      }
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

    const userDb = await this.prisma.userRole.findUnique({
      where: { username: user.sub },
      include: {
        Role: { select: { code: true } },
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
      // departmentId filter on Approver removed — self-only or managed-dept falls back to self
      where.approverUsername = user.sub;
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
      },
    });

    const nearRoleMap = await this.loadUserRolesByUsernames(
      rows.map((r) => r.approverUsername),
    );

    const enriched = await Promise.all(rows.map(async (r) => {
      const approver = nearRoleMap.get(r.approverUsername.toLowerCase());
      const role = approver?.Role?.code ?? '';
      const pos = '';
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
        approverName: r.approverUsername,
        approverRoleCode: approver?.Role?.code,
        approverRoleName: approver?.Role?.name,
        approverPositionName: null as string | null,
        approverDepartmentId: null as number | null,
        approverDepartmentName: null as string | null,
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
    const userDb = await this.prisma.userRole.findUnique({
      where: { username: user.sub },
      include: {
        Role: { select: { code: true } },
      },
    });

    const visibilityScope = await this.resolveNearOverdueScope(user, userDb);

    const approval = await this.prisma.docApproval.findUnique({
      where: { id: approvalId },
      include: {
        WorkflowStep: { select: { stepName: true } },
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
      if (approval.approverUsername !== user.sub) {
        throw new ForbiddenException('Bạn không có quyền nhắc nhở ở mục này');
      }
    }

    if (approval.status !== 'waiting') {
      throw new ForbiddenException('Mục xử lý không còn ở trạng thái chờ');
    }

    const approverRole = (
      await this.loadUserRolesByUsernames([approval.approverUsername])
    ).get(approval.approverUsername.toLowerCase());

    const canRemind = await this.canCurrentUserRemind({
      currentUsername: user.sub,
      currentUserRoleCode: userDb?.Role?.code,
      branchId: approval.Document.branchId,
      approverUsername: approval.approverUsername,
      approverRoleCode: approverRole?.Role?.code,
      approverPositionName: null,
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

    const actorName = await this.bravoEmployees.displayName(
      user.username ?? user.sub,
    );

    if (!recent) {
      await this.prisma.notification.create({
        data: {
          branchId: approval.Document.branchId,
          username: approval.approverUsername,
          title: `Nhắc nhở xử lý: ${approval.Document.documentNumber}`,
          message: `${actorName} đã nhắc bạn xử lý văn bản "${approval.Document.title}" tại bước ${approval.WorkflowStep.stepName}.`,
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
        description: `${actorName} nhắc nhở ${approval.approverUsername} xử lý bước ${approval.WorkflowStep.stepName}.`,
      },
    });

    const contact = (
      await this.bravoEmployees.findContactsByUsernames([
        approval.approverUsername,
      ])
    ).get(approval.approverUsername.toLowerCase());
    const email = contact?.email?.trim() || null;
    if (email) {
      this.sendDeadlineEmail(
        { email, Role: approverRole?.Role },
        approval.Document.branchId,
        {
          variant: 'manual_reminder',
          recipientName:
            contact?.fullName?.trim() || approval.approverUsername,
          documentId: approval.Document.id,
          documentNumber: approval.Document.documentNumber,
          documentTitle: approval.Document.title,
          stepName: approval.WorkflowStep.stepName,
          remindedByName: actorName,
        },
      );
    }

    const phone = null;
    if (phone) {
      void this.sms.sendSms(
        phone,
        `[DMS] NHAC NHO: ${actorName} vua nhac ban xu ly VB ${approval.Document.documentNumber} (buoc ${approval.WorkflowStep.stepName}).`,
        approval.Document.branchId,
      );
    }

    return {
      approvalId: approval.id,
      remindedApproverId: approval.approverUsername,
      remindedApproverName: approval.approverUsername,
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
          },
        },
        WorkflowStep: { select: { stepName: true } },
      },
    });

    for (const approval of overdue) {
      const doc = approval.Document;
      if (doc.status === 'overdue') continue;

      const approverName = await this.bravoEmployees.displayName(
        approval.approverUsername,
      );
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
            description: `Văn bản quá hạn xử lý tại bước "${approval.WorkflowStep.stepName}" (${approval.approverUsername})`,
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
            message: `Văn bản "${doc.title}" đã quá hạn tại bước ${approval.WorkflowStep.stepName} (${approverName}).`,
            type: 'error',
            referenceType: 'document',
            referenceId: doc.id,
          },
        }),
      ]);

      const deadlineStr = approval.deadline
        ? formatDateTimeVi(approval.deadline)
        : '—';

      // ── Email (từ Bravo employee email) ─────────────────────────
      const overdueContactMap = await this.bravoEmployees.findContactsByUsernames([
        approval.approverUsername,
        doc.createdByUsername,
      ]);
      const overdueApproverContact = overdueContactMap.get(
        approval.approverUsername.toLowerCase(),
      );
      const overdueCreatorContact = overdueContactMap.get(
        doc.createdByUsername.toLowerCase(),
      );
      const overdueApproverEmail =
        overdueApproverContact?.email?.trim() || null;
      if (overdueApproverEmail) {
        this.sendDeadlineEmail(
          { email: overdueApproverEmail },
          doc.branchId,
          {
            variant: 'overdue_approver',
            recipientName:
              overdueApproverContact?.fullName?.trim() ||
              approval.approverUsername,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName: approval.WorkflowStep.stepName,
            deadline: deadlineStr,
          },
        );
      }
      const overdueCreatorEmail =
        overdueCreatorContact?.email?.trim() || null;
      if (
        overdueCreatorEmail &&
        doc.createdByUsername !== approval.approverUsername
      ) {
        this.sendDeadlineEmail(
          { email: overdueCreatorEmail },
          doc.branchId,
          {
            variant: 'overdue_creator',
            recipientName:
              overdueCreatorContact?.fullName?.trim() || doc.createdByUsername,
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            documentTitle: doc.title,
            stepName: approval.WorkflowStep.stepName,
            deadline: deadlineStr,
            approverName: approval.approverUsername,
          },
        );
      }

      // ── SMS ───────────────────────────────────────────────────────
      const approverPhone = null;
      if (approverPhone) {
        void this.sms.sendSms(
          approverPhone,
          `[DMS] QUA HAN: VB ${doc.documentNumber} da qua han tai buoc ${approval.WorkflowStep.stepName}. Xu ly ngay!`,
          doc.branchId,
        );
      }
      const creatorPhone = null;
      if (creatorPhone && doc.createdByUsername !== approval.approverUsername) {
        void this.sms.sendSms(
          creatorPhone,
          `[DMS] VB ${doc.documentNumber} da qua han tai buoc ${approval.WorkflowStep.stepName} (${approval.approverUsername}).`,
          doc.branchId,
        );
      }

      this.logger.warn(
        `Document #${doc.id} (${doc.documentNumber}) marked as OVERDUE`,
      );
    }
  }
}
