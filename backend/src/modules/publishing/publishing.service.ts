import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PublishDocumentDto } from './dto/publish-document.dto';
import { UpdatePublishInfoDto } from './dto/update-publish-info.dto';
import { WorkflowStepMailService } from '../mailer/workflow-step-mail.service';
import { getActivePublishStep } from '../workflows/workflow-publish-step.util';
import { DepartmentsService } from '../departments/departments.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowStepMail: WorkflowStepMailService,
    private readonly departments: DepartmentsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async findPending(userId: number, branchId: number) {
    // Lọc văn bản đang chờ người dùng hiện tại ban hành (có DocApproval waiting)
    const pendingApprovals = await this.prisma.docApproval.findMany({
      where: {
        approverId: userId,
        branchId,
        status: 'waiting',
        WorkflowStep: { actionType: 'publish' },
        Document: {
          status: {
            in: ['signed', 'publishing'],
            not: 'overdue',
          },
        },
      },
      include: {
        Document: {
          select: {
            id: true,
            title: true,
            documentNumber: true,
            urgency: true,
            createdAt: true,
            Creator: { select: { id: true, fullName: true } },
            DocumentType: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return pendingApprovals.map((pa) => pa.Document);
  }

  async publish(
    documentId: number,
    publishedBy: number,
    branchId: number,
    dto: PublishDocumentDto,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
        Creator: { select: { id: true, departmentId: true } },
      },
    });
    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const publishStep = steps.find(
      (s) => s.stepOrder === doc.currentStep && s.actionType === 'publish',
    );

    if (!publishStep) {
      throw new BadRequestException('Văn bản hiện không ở bước ban hành');
    }

    // Kiểm tra phân công ban hành cho người dùng hiện tại
    const currentApproval = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        stepId: publishStep.id,
        approverId: publishedBy,
        status: 'waiting',
      },
      select: { id: true },
    });

    if (!currentApproval) {
      throw new ForbiddenException(
        'Bạn không được phân công ban hành văn bản này',
      );
    }

    const finalStepOrder = publishStep.stepOrder;

    const effectiveBranchId = doc.branchId ?? branchId;

    const condObj =
      typeof publishStep?.conditions === 'string'
        ? (() => {
            try {
              return JSON.parse(publishStep.conditions) as Record<
                string,
                unknown
              >;
            } catch {
              return null;
            }
          })()
        : (publishStep?.conditions as Record<string, unknown> | null);
    const rawRecipients = condObj?.notifications as
      | { email?: { recipients?: unknown } }
      | undefined;
    const emailTokens = rawRecipients?.email?.recipients;

    // Lấy danh sách người nhận thông báo trong app hoàn chỉnh (bao gồm phân cấp và người tham gia)
    const { userIds, scope, targetDeptIds } =
      await this.resolveAllPublishRecipients(
        documentId,
        effectiveBranchId,
        publishedBy,
      );

    await this.prisma.$transaction([
      this.prisma.docPublish.create({
        data: {
          branchId: effectiveBranchId,
          documentId,
          publishedBy,
          publishDate: new Date(dto.publishDate),
          publishNumber: dto.publishNumber,
          distributionScope: scope,
          distributionList: targetDeptIds as any,
          notes: dto.notes,
          emailSent: !!emailTokens,
          emailRecipients: emailTokens as any,
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: 'published',
          completedAt: new Date(),
          currentStep: finalStepOrder,
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          userId: publishedBy,
          action: 'publish',
          description: 'Ban hành văn bản thành công',
        },
      }),
      this.prisma.docApproval.update({
        where: { id: currentApproval.id },
        data: {
          action: 'published',
          status: 'done',
          actedAt: new Date(),
        },
      }),
      ...userIds.map((userId) =>
        this.prisma.notification.create({
          data: {
            branchId: effectiveBranchId,
            userId,
            title: `Văn bản mới đã ban hành: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
            type: 'publish',
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      ),
    ]);
    void this.notificationsService.dispatchPushForUsers(userIds);
    void this.notificationsService.dispatchSmsForUsers(
      userIds,
      `Văn bản đã ban hành: ${doc.documentNumber}`,
      `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
    );

    type EmailResult = {
      attempted: boolean;
      sent: boolean;
      recipients?: string[];
      /** Gợi ý cho admin khi không gửi được */
      hint?: string;
    };

    let emailResult: EmailResult = {
      attempted: false,
      sent: false,
    };

    if (!publishStep) {
      emailResult.hint =
        'Không tìm thấy bước Ban hành đang hiệu lực (stepOrder > 0) trên quy trình — kiểm tra cấu hình luồng.';
    } else if (!Array.isArray(emailTokens) || emailTokens.length === 0) {
      emailResult.hint =
        'Bước Ban hành không có danh sách email trong conditions (Thông báo email).';
    } else {
      const sent = await this.workflowStepMail.sendForWorkflowStep({
        documentId,
        documentNumber: doc.documentNumber,
        title: doc.title,
        branchId: effectiveBranchId,
        stepConditions: condObj ?? publishStep?.conditions,
        subject: `Văn bản đã ban hành: ${doc.documentNumber}`,
        template: 'publish',
      });

      emailResult = {
        attempted: true,
        sent: sent.length > 0,
        recipients: sent.length ? sent : undefined,
        hint:
          sent.length === 0
            ? 'Không gửi được email (SMTP chưa cấu hình, lỗi gửi, hoặc không giải mã được địa chỉ). Xem log backend (WorkflowStepMailService / MailerService).'
            : undefined,
      };

      await this.prisma.docPublish.update({
        where: { documentId },
        data: {
          emailSent: sent.length > 0,
          emailRecipients: sent.length > 0 ? sent : undefined,
          emailSentAt: sent.length > 0 ? new Date() : null,
        },
      });
    }

    return {
      message: 'Ban hành văn bản thành công',
      email: emailResult,
    };
  }

  async updatePublishInfo(
    documentId: number,
    userId: number,
    dto: UpdatePublishInfoDto,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        DocPublish: {
          select: { publishDate: true, publishNumber: true, notes: true },
        },
      },
    });

    if (!doc) throw new NotFoundException(`Document #${documentId} not found`);
    if (!doc.DocPublish) {
      throw new BadRequestException('Văn bản này chưa được ban hành');
    }

    const oldData = {
      publishDate: doc.DocPublish.publishDate,
      publishNumber: doc.DocPublish.publishNumber,
      notes: doc.DocPublish.notes,
    };

    const updateData: any = {};
    if (dto.publishDate) updateData.publishDate = new Date(dto.publishDate);
    if (dto.publishNumber !== undefined)
      updateData.publishNumber = dto.publishNumber;
    if (dto.notes !== undefined) updateData.notes = dto.notes;

    const updated = await this.prisma.docPublish.update({
      where: { documentId },
      data: updateData,
    });

    await this.prisma.docHistory.create({
      data: {
        branchId: doc.branchId,
        documentId,
        userId,
        action: 'update_publish_info',
        description: 'Cập nhật thông tin ban hành văn bản',
        oldData,
        newData: updateData,
      },
    });

    return {
      message: 'Cập nhật thông tin ban hành thành công',
      data: updated,
    };
  }

  /**
   * Tổng hợp danh sách UserID nhận thông báo khi Ban hành dựa trên cấp bậc người ban hành:
   * 1. TGD / PTGD (Ban điều hành): Ban hành tới toàn bộ nhân viên trong chi nhánh (scope=branch).
   * 2. Trưởng khối: Ban hành tới toàn bộ nhân viên trong khối đó (scope=block).
   * 3. Trưởng phòng: Ban hành tới riêng nhân viên trong phòng ban đó (scope=department).
   * 4. Luôn bao gồm: Người tạo và Phòng ban nhận văn bản.
   */
  async resolveAllPublishRecipients(
    documentId: number,
    branchId: number,
    publishedById: number,
  ): Promise<{ userIds: number[]; scope: string; targetDeptIds: number[] }> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Creator: { select: { id: true, departmentId: true } },
      },
    });
    if (!doc) return { userIds: [], scope: 'department', targetDeptIds: [] };

    // 1. Xác định cấp bậc của NGƯỜI TẠO (Người trình ký) thay vì người ban hành
    const creator = await this.prisma.user.findUnique({
      where: { id: doc.createdBy },
      include: { Role: true },
    });
    const managedDepts = await this.prisma.department.findMany({
      where: { managerId: doc.createdBy, status: 'active' },
    });

    const isDirector =
      creator?.Role?.code === 'ROLE_ADMIN' ||
      creator?.Role?.code === 'ROLE_DIRECTOR' ||
      managedDepts.some(
        (d) => ['DEPT_TGD', 'DEPT_PTGD'].includes(d.code) || d.type === 'board',
      );

    const managedBlock = managedDepts.find((d) => d.type === 'block');

    let scope = 'department';
    if (isDirector) scope = 'branch';
    else if (managedBlock) scope = 'block';

    const targetDeptIds = new Set<number>();

    // 2. Thu thập các phòng ban theo phạm vi (scope) của NGƯỜI TẠO
    if (scope === 'block' && managedBlock) {
      const descendants = await this.departments.getDescendantIds(
        managedBlock.id,
      );
      descendants.forEach((id) => targetDeptIds.add(id));
    } else if (scope === 'department') {
      managedDepts.forEach((d) => targetDeptIds.add(d.id));
      if (creator?.departmentId) targetDeptIds.add(creator.departmentId);
    }

    // Luôn bao gồm phòng ban người tạo và phòng ban nhận
    if (doc.Creator?.departmentId) {
      targetDeptIds.add(doc.Creator.departmentId);
    }
    if (doc.receiverDepartmentId) {
      targetDeptIds.add(doc.receiverDepartmentId);
    }

    // 3. Xây dựng điều kiện lọc User
    const recipientConditions: any[] = [{ id: doc.createdBy }];

    if (scope === 'branch') {
      recipientConditions.push({ branchId, status: 'active', deletedAt: null });
    } else if (targetDeptIds.size > 0) {
      recipientConditions.push({
        departmentId: { in: Array.from(targetDeptIds) },
      });
    }

    const users = await this.prisma.user.findMany({
      where: {
        branchId,
        status: 'active',
        deletedAt: null,
        OR: recipientConditions,
      },
      select: { id: true },
    });

    return {
      userIds: Array.from(new Set(users.map((u) => u.id))),
      scope,
      targetDeptIds: Array.from(targetDeptIds),
    };
  }
}
