import { jsonInput } from '../../utils/prisma-json.util';
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { existsSync, statSync } from 'fs';
import { join } from 'path';

import { PrismaService } from '../../prisma/prisma.service';
import { WorkflowStepMailService } from '../mailer/workflow-step-mail.service';
import { getActivePublishStep } from '../workflows/workflow-publish-step.util';
import { PublishingService } from '../publishing/publishing.service';
import { NotificationsService } from '../notifications/notifications.service';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import { ApproveDocumentDto } from './dto/approve-document.dto';
import { DelegateDocumentDto } from './dto/delegate-document.dto';
import { RejectDocumentDto } from './dto/reject-document.dto';
import { SendBackDocumentDto } from './dto/send-back-document.dto';
import {
  getDocumentStepInitialSignOverrides,
  resolveDocumentStepInitialSignOnly,
  resolveSigningStatusKey,
} from '../workflows/workflow-step-signing.util';
import {
  findNextWorkflowStepForSubmitter,
  loadSubmitterStepFilterContext,
} from '../workflows/workflow-submitter-steps.util';
import {
  findUserInDepartmentByRole,
  resolveDepartmentHeadUserId,
  resolveUserDepartmentId,
  resolveUsernameByPositionId,
} from '../../utils/user-org.util';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { isSupportingAttachment } from '../signatures/signature-zone.util';
import { mobileTypeForStep } from '../notifications/mobile-notification.mapper';

export const STATUS_MAP: Record<string, string> = {
  submit: 'submitted',
  review: 'reviewing',
  approve: 'reviewing',
  initial_sign: 'initial_signing',
  sign: 'signing',
  publish: 'publishing',
};
export const FINAL_STATUS_MAP: Record<string, string> = {
  submit: 'submitted',
  review: 'approved',
  approve: 'approved',
  initial_sign: 'approved',
  sign: 'signed',
  publish: 'published',
};
export const NOTIF_TYPE_MAP: Record<string, string> = {
  submit: 'info',
  review: 'approval',
  approve: 'signature',
  initial_sign: 'signature',
  sign: 'signature',
  publish: 'publish',
};
const STEP_ACTION_PERMISSION_MAP: Record<string, string | null> = {
  submit: null,
  review: 'DOC_APPROVE',
  approve: 'DOC_SIGN',
  initial_sign: 'DOC_SIGN',
  sign: 'DOC_SIGN',
  publish: 'DOC_PUBLISH',
};
const STEP_INCLUDE = {
  orderBy: { stepOrder: 'asc' } as const,
  include: { Assignees: { orderBy: { signOrder: 'asc' } as const } },
};

@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly workflowStepMail: WorkflowStepMailService,
    private readonly publishingService: PublishingService,
    private readonly notificationsService: NotificationsService,
    private readonly bravoEmployees: BravoEmployeeService,
  ) {}

  private resolveStepActionLabel(
    step: {
      id?: number;
      stepName?: string | null;
      actionType: string;
      conditions?: unknown;
    },
    doc?: { stepInitialSignOverrides?: unknown } | null,
  ) {
    const isInitialSign = resolveDocumentStepInitialSignOnly(
      step,
      getDocumentStepInitialSignOverrides(doc),
    );
    if (isInitialSign) return 'ký nháy';

    const actionLabelMap: Record<string, string> = {
      review: 'xét duyệt',
      approve: 'ký duyệt',
      sign: 'ký số',
      publish: 'ban hành',
      submit: 'trình ký',
    };
    return (
      actionLabelMap[step.actionType] ??
      step.stepName?.toLowerCase?.() ??
      'xử lý'
    );
  }

  async findPending(approverUsername: string) {
    const approvals = await this.prisma.docApproval.findMany({
      where: {
        approverUsername,
        status: 'waiting',
        Document: {
          status: {
            notIn: ['overdue', 'initial_signing', 'signing', 'publishing'],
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
            status: true,
            currentStep: true,
            createdByUsername: true,
            DocumentType: { select: { id: true, name: true, code: true } },
            DocAttachments: {
              where: { fileType: 'pdf', deletedAt: null },
              select: { id: true },
            },
            DocSignatures: {
              where: { signerUsername: approverUsername, isConfirmed: true },
              select: { attachmentId: true },
            },
          },
        },
        WorkflowStep: {
          select: {
            stepName: true,
            stepOrder: true,
            actionType: true,
            sendBackToStep: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const rows = (approvals as any[])
      .filter(
        (a) =>
          a.WorkflowStep.stepOrder === a.Document.currentStep &&
          a.WorkflowStep.actionType === 'review',
      )
      .map((a) => {
        const doc = a.Document;
        const totalPdfCount = doc.DocAttachments?.length || 0;
        const signedCount = new Set(
          (doc.DocSignatures || []).map((s: any) => s.attachmentId),
        ).size;

        return {
          ...a,
          Document: {
            ...doc,
            totalPdfCount,
            signedCount,
            allSigned: totalPdfCount > 0 && signedCount === totalPdfCount,
          },
        };
      });
    const docs = await this.withCreator(rows.map((r) => r.Document));
    return rows.map((r, i) => ({ ...r, Document: docs[i] }));
  }

  /**
   * Một số luồng (đặc biệt khi chuyển status sang `publishing`)
   * có thể thiếu `docApproval waiting` cho bước `publish`.
   * Endpoint này giúp tạo lại cho đúng approver hiện tại để UI bật nút Ban hành/Từ chối.
   */
  async ensurePublishPending(documentId: number, approverUsername: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    if (doc.status !== 'publishing') {
      return { ensured: false, reason: 'Document is not publishing' };
    }

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const publishStep = steps.find(
      (s) => s.stepOrder === doc.currentStep && s.actionType === 'publish',
    );
    if (!publishStep) {
      return { ensured: false, reason: 'No publish step at currentStep' };
    }

    // Expected assignee for publish step (trùng logic backend resolve)
    const expectedAssigneeId = await this.resolveAssignee(
      {
        id: publishStep.id,
        assigneeType: publishStep.assigneeType,
        assigneeId: publishStep.assigneeId,
        actionType: 'publish',
      },
      doc.branchId,
      doc.createdByUsername,
      doc.receiverDepartmentId,
      doc.specificAssignees,
    );

    if (!expectedAssigneeId || expectedAssigneeId !== approverUsername) {
      return {
        ensured: false,
        reason: 'Approver does not match publish assignee',
        expectedAssigneeId,
      };
    }

    const exists = await this.prisma.docApproval.findFirst({
      where: {
        documentId,
        stepId: publishStep.id,
        approverUsername,
        status: 'waiting',
      },
    });
    if (exists) return { ensured: true, created: false };

    const deadline = publishStep.deadlineHours
      ? new Date(Date.now() + publishStep.deadlineHours * 60 * 60 * 1000)
      : null;

    const [inAppEnabled, smsEnabled] = await Promise.all([
      this.notificationsService.isStepArrivalInAppEnabled(
        approverUsername,
        doc.branchId,
      ),
      this.notificationsService.isStepArrivalSmsEnabled(
        approverUsername,
        doc.branchId,
      ),
    ]);

    const txOps: any[] = [
      this.prisma.docApproval.create({
        data: {
          branchId: doc.branchId,
          documentId,
          stepId: publishStep.id,
          approverUsername,
          action: 'pending',
          status: 'waiting',
          deadline,
        },
      }),
    ];

    if (inAppEnabled) {
      txOps.push(
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: approverUsername,
            title: `Văn bản cần ${publishStep.stepName}`,
            message: `Văn bản "${doc.title}" đang chờ bạn ${'ban hành'}`,
            type: NOTIF_TYPE_MAP[publishStep.actionType] ?? 'info',
            mobileType: mobileTypeForStep(publishStep.actionType),
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      );
    }

    await this.prisma.$transaction(txOps);
    if (inAppEnabled) {
      void this.notificationsService.dispatchPushForUsers([approverUsername]);
    }
    if (smsEnabled) {
      void this.notificationsService.dispatchSmsForUsers(
        [approverUsername],
        `Văn bản cần ${publishStep.stepName}`,
        `Văn bản "${doc.title}" đang chờ bạn ban hành`,
      );
    }
    void this.notifyAssigneeStepArrival(approverUsername, doc, publishStep);

    return { ensured: true, created: true };
  }

  async approve(
    documentId: number,
    approverUsername: string,
    dto: ApproveDocumentDto,
  ) {
    const approval = await this.findApproval(documentId, approverUsername);
    await this.assertApproveWithoutSignature(documentId, approval.stepId);
    const approverName =
      await this.bravoEmployees.displayName(approverUsername);

    // Prevent concurrent approve processing by atomic lock
    const { count } = await this.prisma.docApproval.updateMany({
      where: {
        id: approval.id,
        status: 'waiting',
      },
      data: { status: 'processing' },
    });

    if (count === 0) {
      if (approval.status === 'processing') {
        return { message: 'Yêu cầu đang được xử lý, vui lòng đợi.' };
      }
      throw new BadRequestException(
        'Bản ghi không ở trạng thái chờ duyệt hoặc đã bị xử lý.',
      );
    }

    try {
      const doc = await this.prisma.document.findUnique({
        where: { id: documentId },
        include: {
          Workflow: { include: { WorkflowSteps: STEP_INCLUDE } },
          DocApprovals: {
            select: {
              approverUsername: true,
              action: true,
              status: true,
            },
          },
        },
      });
      if (!doc) throw new NotFoundException('Document not found');

      const steps = doc.Workflow?.WorkflowSteps ?? [];
      const currentStep = steps.find((s) => s.id === approval.stepId);

      const subAssignees = currentStep?.Assignees ?? [];

      // Ký hộ: người được ủy quyền (B) vừa ký xong -> Chốt luôn và chuyển bước tiếp theo (không cần qua bước xác nhận lại)
      const initialTxOps: any[] = [];
      if (approval.delegatedFromApprovalId) {
        initialTxOps.push(
          this.prisma.docApproval.update({
            where: { id: approval.id },
            data: {
              action: 'approved',
              comment: dto.comment,
              status: 'done',
              actedAt: new Date(),
            },
          }),
        );
      }

      // Sequential signing inside a step:
      // - Nếu có danh sách ký tuần tự (Assignees) + người thực hiện chính (assigneeType/assigneeId)
      //   thì thứ tự ký = tất cả subAssignees theo signOrder, sau đó tới người thực hiện chính.
      const hasMainAssignee =
        !!currentStep?.assigneeType &&
        currentStep.assigneeId !== null &&
        currentStep.assigneeId !== undefined;
      const totalSigners = subAssignees.length + (hasMainAssignee ? 1 : 0);

      // Số lần đã ký xong trong bước này
      const approvedCountBefore = await this.prisma.docApproval.count({
        where: {
          documentId,
          stepId: currentStep!.id,
          action: 'approved',
          status: 'done',
        },
      });
      const totalAfterApprove = approvedCountBefore + 1;
      const hasMoreSigners =
        totalSigners > 0 && totalAfterApprove < totalSigners;

      if (hasMoreSigners) {
        // Sub-signer flow: không chuyển bước, chỉ chuyển sang người ký tiếp theo trong cùng bước
        const isNextSubSigner = totalAfterApprove < subAssignees.length;

        let nextTarget: any = null;
        let deadlineHours: number | null | undefined = null;

        if (isNextSubSigner) {
          const nextSub = subAssignees.find(
            (sa) => sa.signOrder === totalAfterApprove + 1,
          );
          if (!nextSub)
            throw new BadRequestException('Không tìm thấy người ký tiếp theo');
          nextTarget = {
            // specificAssignees được lưu theo WorkflowStep.id, không theo WorkflowStepAssignee.id
            id: currentStep!.id,
            assigneeType: nextSub.assigneeType,
            assigneeId: nextSub.assigneeId,
            actionType: currentStep!.actionType,
          };
          deadlineHours = nextSub.deadlineHours;
        } else if (hasMainAssignee && currentStep) {
          // Sau khi tất cả subAssignee đã ký xong, chuyển tới người thực hiện chính của bước
          nextTarget = {
            // Include `id` so resolveAssignee can apply specificAssignees override for step.id
            id: currentStep.id,
            assigneeType: currentStep.assigneeType,
            assigneeId: currentStep.assigneeId,
            actionType: currentStep.actionType,
          };
          deadlineHours = currentStep.deadlineHours;
        }

        const nextAssigneeId = nextTarget
          ? await this.resolveAssignee(
              nextTarget,
              doc.branchId,
              doc.createdByUsername,
              doc.receiverDepartmentId,
              // Apply override mapping for tgd/ptgd/block_head selections stored from UI
              doc.specificAssignees,
            )
          : null;
        const deadline = deadlineHours
          ? new Date(Date.now() + deadlineHours * 60 * 60 * 1000)
          : null;

        const txOps: any[] = [
          this.prisma.docApproval.update({
            where: { id: approval.id },
            data: {
              action: 'approved',
              comment: dto.comment,
              status: 'done',
              actedAt: new Date(),
            },
          }),
          this.prisma.docHistory.create({
            data: {
              branchId: doc.branchId,
              documentId,
              username: approverUsername,
              action: currentStep?.actionType ?? 'approve',
              description: `Hoàn thành ký (${totalAfterApprove}/${totalSigners}) tại bước "${currentStep?.stepName}", chuyển tới người ký tiếp theo`,
            },
          }),
        ];

        if (nextAssigneeId) {
          const [inAppEnabled, smsEnabled] = await Promise.all([
            this.notificationsService.isStepArrivalInAppEnabled(
              nextAssigneeId,
              doc.branchId,
            ),
            this.notificationsService.isStepArrivalSmsEnabled(
              nextAssigneeId,
              doc.branchId,
            ),
          ]);

          txOps.push(
            this.prisma.docApproval.create({
              data: {
                branchId: doc.branchId,
                documentId,
                stepId: currentStep!.id,
                approverUsername: nextAssigneeId,
                action: 'pending',
                status: 'waiting',
                deadline,
              },
            }),
          );

          const currentActionLabel = this.resolveStepActionLabel(
            currentStep!,
            doc,
          );
          const currentActionTitle =
            currentActionLabel.charAt(0).toUpperCase() +
            currentActionLabel.slice(1);
          const currentNotificationTypeKey =
            currentActionLabel === 'ký nháy'
              ? 'initial_sign'
              : currentStep!.actionType;

          if (inAppEnabled) {
            txOps.push(
              this.prisma.notification.create({
                data: {
                  branchId: doc.branchId,
                  username: nextAssigneeId,
                  title: `Văn bản cần ${currentActionTitle} (${totalAfterApprove + 1}/${subAssignees.length})`,
                  message: `Văn bản "${doc.title}" đang chờ bạn ${currentActionLabel}`,
                  type: NOTIF_TYPE_MAP[currentNotificationTypeKey] ?? 'info',
                  mobileType: mobileTypeForStep(currentNotificationTypeKey),
                  referenceType: 'document',
                  referenceId: documentId,
                },
              }),
            );
          }

          await this.prisma.$transaction(txOps);
          if (inAppEnabled) {
            void this.notificationsService.dispatchPushForUsers([
              nextAssigneeId,
            ]);
          }
          if (smsEnabled) {
            void this.notificationsService.dispatchSmsForUsers(
              [nextAssigneeId],
              `Văn bản cần ${currentActionTitle}`,
              `Văn bản "${doc.title}" đang chờ bạn ${currentActionLabel}`,
            );
          }
          void this.notifyAssigneeStepArrival(
            nextAssigneeId,
            doc,
            currentStep!,
          );
          return {
            message: `Phê duyệt thành công (${totalAfterApprove}/${subAssignees.length})`,
          };
        }

        await this.prisma.$transaction(txOps);
        return {
          message: `Phê duyệt thành công (${totalAfterApprove}/${subAssignees.length})`,
        };
      }

      // Normal flow: advance to next step (không auto-skip khi trùng người trình)
      const nextStep = currentStep
        ? await this.findNextStepSkippingSubmitterDuplicates(
            steps,
            currentStep.stepOrder,
            doc,
          )
        : null;

      const nextStatus = nextStep
        ? (STATUS_MAP[
            resolveSigningStatusKey(
              nextStep.actionType,
              nextStep.conditions,
              getDocumentStepInitialSignOverrides(doc),
              nextStep.id,
            )
          ] ?? 'approved')
        : (FINAL_STATUS_MAP[currentStep?.actionType ?? ''] ?? 'approved');
      const nextStepOrder = nextStep?.stepOrder ?? doc.currentStep;
      const isCompleted = !nextStep;

      let stepArrivalAssigneeId: string | null = null;
      const txOps: any[] = [
        ...initialTxOps,
        ...(initialTxOps.length === 0
          ? [
              this.prisma.docApproval.update({
                where: { id: approval.id },
                data: {
                  action: 'approved',
                  comment: dto.comment,
                  status: 'done',
                  actedAt: new Date(),
                },
              }),
            ]
          : []),
        this.prisma.document.update({
          where: { id: documentId },
          data: {
            status: nextStatus,
            currentStep: nextStepOrder,
            ...(isCompleted ? { completedAt: new Date() } : {}),
          },
        }),
        this.prisma.docHistory.create({
          data: {
            branchId: doc.branchId,
            documentId,
            username: approverUsername,
            action: currentStep?.actionType ?? 'approve',
            description: (() => {
              const baseDesc = isCompleted
                ? `Hoàn thành bước "${currentStep?.stepName ?? ''}", văn bản đã hoàn tất luồng xử lý`
                : `Phê duyệt văn bản, chuyển sang bước "${nextStep?.stepName ?? ''}"`;
              return approval.delegatedFromApprovalId
                ? `${baseDesc} (Ký hộ)`
                : baseDesc;
            })(),
          },
        }),
      ];

      if (nextStep) {
        // Cho phép cùng một người xử lý các bước liền nhau (duyệt rồi ký, v.v.) —
        // mỗi bước vẫn yêu cầu thao tác tay, không auto-skip.
        stepArrivalAssigneeId = await this.createApprovalForStep(
          txOps,
          nextStep,
          doc,
        );
      }

      if (isCompleted) {
        txOps.push(
          this.prisma.notification.create({
            data: {
              branchId: doc.branchId,
              username: doc.createdByUsername,
              title:
                currentStep?.actionType === 'publish'
                  ? 'Văn bản đã hoàn tất phê duyệt'
                  : 'Văn bản đã được ban hành',
              message:
                currentStep?.actionType === 'publish'
                  ? `Văn bản "${doc.title}" đã hoàn tất tất cả các bước phê duyệt.`
                  : `Văn bản "${doc.title}" đã hoàn tất luồng xử lý và được ban hành tự động.`,
              type: 'success',
              referenceType: 'document',
              referenceId: documentId,
            },
          }),
        );

        if (currentStep?.actionType === 'publish') {
          const { usernames, scope, targetDeptIds } =
            await this.publishingService.resolveAllPublishRecipients(
              documentId,
              doc.branchId,
              approverUsername,
            );
          usernames.forEach((username) => {
            txOps.push(
              this.prisma.notification.create({
                data: {
                  branchId: doc.branchId,
                  username,
                  title: `Văn bản mới đã ban hành: ${doc.documentNumber}`,
                  message: `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
                  type: 'publish',
                  referenceType: 'document',
                  referenceId: documentId,
                },
              }),
            );
          });
          // Sẽ lưu scope và list vào DocPublish ở đoạn sau
          (doc as any)._tempPublishScope = scope;
          (doc as any)._tempPublishDeptIds = targetDeptIds;
        }
      } else {
        // Nếu còn bước tiếp theo: thông báo cho người tạo biết văn bản đã được duyệt ở bước hiện tại
        txOps.push(
          this.prisma.notification.create({
            data: {
              branchId: doc.branchId,
              username: doc.createdByUsername,
              title: 'Văn bản đã được duyệt',
              message: `Văn bản "${doc.title}" đã được ${approverName} duyệt tại bước "${currentStep?.stepName ?? ''}".`,
              type: 'approval',
              referenceType: 'document',
              referenceId: documentId,
            },
          }),
        );
      }

      await this.prisma.$transaction(txOps);
      const pushUsers = await this.collectPushUsers(documentId, [
        doc.createdByUsername,
      ]);
      void this.notificationsService.dispatchPushForUsers(pushUsers);

      // Notify creator via SMS if doc is completed or approved
      const creatorTitle = isCompleted
        ? currentStep?.actionType === 'publish'
          ? 'Văn bản đã hoàn tất phê duyệt'
          : 'Văn bản đã được ban hành'
        : 'Văn bản đã được duyệt';
      const creatorMsg = isCompleted
        ? currentStep?.actionType === 'publish'
          ? `Văn bản "${doc.title}" đã hoàn tất tất cả các bước phê duyệt.`
          : `Văn bản "${doc.title}" đã hoàn tất luồng xử lý và được ban hành tự động.`
        : `Văn bản "${doc.title}" đã được ${approverName} duyệt tại bước "${currentStep?.stepName ?? ''}".`;
      void this.notificationsService.dispatchSmsForUsers(
        [doc.createdByUsername],
        creatorTitle,
        creatorMsg,
      );

      // Thông báo người xử lý bước tiếp theo (SMS + email)
      if (nextStep && stepArrivalAssigneeId) {
        const smsEnabled =
          await this.notificationsService.isStepArrivalSmsEnabled(
            stepArrivalAssigneeId,
            doc.branchId,
          );
        if (smsEnabled) {
          void this.notificationsService.dispatchSmsForUsers(
            [stepArrivalAssigneeId],
            `Văn bản cần ${nextStep.stepName}`,
            `Văn bản "${doc.title}" đang chờ bạn xử lý`,
          );
        }
        void this.notifyAssigneeStepArrival(
          stepArrivalAssigneeId,
          doc,
          nextStep,
        );
      }

      if (isCompleted && currentStep) {
        void this.workflowStepMail.sendForWorkflowStep({
          documentId,
          documentNumber: doc.documentNumber,
          title: doc.title,
          branchId: doc.branchId,
          stepConditions: currentStep.conditions,
          subject: `Cập nhật luồng phê duyệt: ${doc.documentNumber}`,
          template: 'default',
        });
      }

      if (
        isCompleted &&
        currentStep?.actionType !== 'publish' &&
        doc.branchId != null
      ) {
        void this.publishingService.autoPublishOnWorkflowComplete(
          documentId,
          approverUsername,
          doc.branchId,
        );
      }

      /** Ban hành từ màn chi tiết (approve bước publish) */
      let publishEmail:
        | {
            attempted: boolean;
            sent: boolean;
            recipients?: string[];
            hint?: string;
          }
        | undefined;

      if (
        isCompleted &&
        currentStep?.actionType === 'publish' &&
        doc.branchId != null
      ) {
        const activePublish = getActivePublishStep(steps);
        if (!activePublish) {
          publishEmail = {
            attempted: false,
            sent: false,
            hint: 'Không tìm thấy bước Ban hành đang hiệu lực (stepOrder > 0) trên quy trình — kiểm tra cấu hình luồng.',
          };
        } else {
          const { usernames, scope, targetDeptIds } =
            await this.publishingService.resolveAllPublishRecipients(
              documentId,
              doc.branchId,
              approverUsername,
            );
          const recipients =
            await this.publishingService.getPublishEmailRecipients(usernames);

          await this.prisma.docPublish.upsert({
            where: { documentId },
            create: {
              branchId: doc.branchId,
              documentId,
              publishedByUsername: approverUsername,
              publishDate: new Date(),
              publishNumber: doc.documentNumber,
              distributionScope: scope,
              distributionList: targetDeptIds as any,
              emailSent: false,
              emailRecipients: jsonInput(recipients),
              emailSentAt: null,
            },
            update: {
              publishedByUsername: approverUsername,
              distributionScope: scope,
              distributionList: targetDeptIds as any,
              emailSent: false,
              emailRecipients: jsonInput(recipients),
              emailSentAt: null,
            },
          });

          publishEmail = {
            attempted: true,
            sent: false,
            recipients,
            hint: recipients.length
              ? 'Email đang được gửi nền. Trạng thái sẽ cập nhật sau khi gửi xong.'
              : 'Không có người nhận email hợp lệ trong phạm vi ban hành.',
          };

          void (async () => {
            const emailResult = await this.publishingService.sendPublishEmails({
              documentId,
              documentNumber: doc.documentNumber,
              title: doc.title,
              branchId: doc.branchId,
              usernames,
            });
            await this.prisma.docPublish.update({
              where: { documentId },
              data: {
                emailSent: emailResult.sent,
                emailRecipients: jsonInput(
                  emailResult.recipients ?? recipients,
                ),
                emailSentAt: emailResult.sent ? new Date() : null,
              },
            });
          })().catch((error) => {
            this.logger.error(
              `Document #${documentId}: cập nhật trạng thái email ban hành thất bại: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
        }
      }

      return {
        message: 'Phê duyệt văn bản thành công',
        ...(publishEmail ? { email: publishEmail } : {}),
      };
    } catch (error) {
      // Revert the lock if an error occurs
      await this.prisma.docApproval.update({
        where: { id: approval.id },
        data: { status: 'waiting' },
      });
      throw error;
    }
  }

  /**
   * Send-back: gửi lại văn bản về bước trước đó (theo cấu hình sendBackToStep).
   */
  async sendBack(
    documentId: number,
    senderUsername: string,
    dto: SendBackDocumentDto,
  ) {
    const approval = await this.findApproval(documentId, senderUsername);

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: { include: { WorkflowSteps: STEP_INCLUDE } },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const currentStep = steps.find((s) => s.id === approval.stepId);

    if (!currentStep?.sendBackToStep) {
      throw new BadRequestException('Bước này không được cấu hình gửi lại');
    }

    const targetStep = steps.find(
      (s) => s.stepOrder === currentStep.sendBackToStep,
    );
    if (!targetStep) {
      throw new BadRequestException(
        `Bước gửi lại (stepOrder=${currentStep.sendBackToStep}) không tồn tại`,
      );
    }

    const sender = await this.prisma.userRole.findUnique({
      where: { username: senderUsername },
      select: { username: true },
    });

    const targetStatus =
      STATUS_MAP[
        resolveSigningStatusKey(
          targetStep.actionType,
          targetStep.conditions,
          getDocumentStepInitialSignOverrides(doc),
          targetStep.id,
        )
      ] ?? 'reviewing';

    // When sending back, we must create waiting approval for the actor who
    // previously handled `targetStep` (latest done approval).
    // This ensures FE unlock/notifications go to the correct user.
    const latestTargetDone = await this.prisma.docApproval.findFirst({
      where: { documentId, stepId: targetStep.id, status: 'done' },
      orderBy: { actedAt: 'desc' },
      select: { approverUsername: true, deadline: true },
    });

    const returnApproverId =
      latestTargetDone?.approverUsername ?? doc.createdByUsername;

    const allSteps = doc.Workflow?.WorkflowSteps ?? [];
    const targetStepOrder = targetStep.stepOrder;

    const txOps: any[] = [];
    const forcedDeadline = latestTargetDone?.deadline ?? null;

    // === V2 §4.4: Handle signatures for partial/full rejection ===
    if (dto.attachmentId) {
      // Partial reject: only reset the rejected attachment's signatures for the target signer
      txOps.push(
        this.prisma.docSignature.updateMany({
          where: {
            documentId,
            attachmentId: dto.attachmentId,
            signerUsername: returnApproverId,
          },
          data: { isConfirmed: false, isDraft: true },
        }),
      );
    } else {
      // Full reject: reset ALL signatures by the target signer across all attachments
      txOps.push(
        this.prisma.docSignature.updateMany({
          where: { documentId, signerUsername: returnApproverId },
          data: { isConfirmed: false, isDraft: true },
        }),
      );
    }

    // === Revert PDF files to pre-stamp version for rejected attachments ===
    const attachmentsToRevert = await this.prisma.docAttachment.findMany({
      where: {
        documentId,
        deletedAt: null,
        ...(dto.attachmentId ? { id: dto.attachmentId } : {}),
      },
    });

    for (const attachment of attachmentsToRevert) {
      const signedRegex = /^(.*)_signed_(\d+)\.pdf$/i;
      const match = attachment.fileName.match(signedRegex);
      if (!match) continue; // original file, no revert needed

      const baseName = match[1];
      const currentVer = parseInt(match[2], 10);
      const prevVer = currentVer - 1;

      const pad2 = (n: number) => n.toString().padStart(2, '0');
      const prevFileName =
        prevVer === 0
          ? `${baseName}.pdf`
          : `${baseName}_signed_${pad2(prevVer)}.pdf`;

      // Try multiple candidate paths for the previous version
      const uploadRoot = join(process.cwd(), 'uploads');
      const candidatePaths = [
        {
          filePath: `/uploads/signed/${prevFileName}`,
          absPath: join(uploadRoot, 'signed', prevFileName),
        },
        {
          filePath: `/uploads/documents/${prevFileName}`,
          absPath: join(uploadRoot, 'documents', prevFileName),
        },
        {
          filePath: `/uploads/${prevFileName}`,
          absPath: join(uploadRoot, prevFileName),
        },
      ];

      // For version 0 (reverting to original), also scan uploads/documents/ for files matching baseName
      if (prevVer === 0) {
        try {
          const { readdirSync } = require('fs');
          const docsDir = join(uploadRoot, 'documents');
          if (existsSync(docsDir)) {
            const files = readdirSync(docsDir) as string[];
            const matchingFile = files.find(
              (f: string) => f === prevFileName || f.startsWith(baseName),
            );
            if (matchingFile) {
              candidatePaths.unshift({
                filePath: `/uploads/documents/${matchingFile}`,
                absPath: join(docsDir, matchingFile),
              });
            }
          }
        } catch {
          /* ignore scan errors */
        }
      }

      // Find the first existing candidate
      const found = candidatePaths.find(
        (c) =>
          existsSync(c.absPath) &&
          attachment.fileName !== c.filePath.split('/').pop(),
      );

      if (found) {
        const st = statSync(found.absPath);
        txOps.push(
          this.prisma.docAttachment.update({
            where: { id: attachment.id },
            data: {
              uploadedByUsername: senderUsername,
              fileName: found.filePath.split('/').pop()!,
              filePath: found.filePath,
              fileSize: BigInt(st.size),
              fileHash: `reverted_v${prevVer}`,
            },
          }),
        );
      }
    }

    // Delete signatures from future steps (steps strictly after the target step)
    // For partial reject: only delete future signatures on the rejected attachment
    // For full reject: delete ALL future signatures
    const futureStepIds = allSteps
      .filter((s) => s.stepOrder > targetStepOrder)
      .map((s) => s.id);

    if (futureStepIds.length > 0) {
      const futureApprovals = await this.prisma.docApproval.findMany({
        where: { documentId, stepId: { in: futureStepIds } },
        select: { approverUsername: true },
      });
      const futureSignerUsernames = [
        ...new Set(futureApprovals.map((a) => a.approverUsername)),
      ];

      if (futureSignerUsernames.length > 0) {
        txOps.push(
          this.prisma.docSignature.deleteMany({
            where: {
              documentId,
              signerUsername: { in: futureSignerUsernames },
              ...(dto.attachmentId ? { attachmentId: dto.attachmentId } : {}),
            },
          }),
        );
      }
    }

    // 3. Document/Approval global updates
    txOps.push(
      this.prisma.docApproval.updateMany({
        where: {
          documentId,
          stepId: targetStep.id,
          action: 'approved',
          status: 'done',
        },
        data: { action: 'reset' },
      }),
      this.prisma.docApproval.update({
        where: { id: approval.id },
        data: {
          action: 'sent_back',
          comment: dto.comment,
          status: 'done',
          actedAt: new Date(),
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: 'rejected',
          rejectionReason: dto.comment,
          currentStep: targetStep.stepOrder,
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: senderUsername,
          action: 'send_back',
          description: `Văn bản bị từ chối: Gửi lại từ bước "${currentStep.stepName}" về bước "${targetStep.stepName}"${dto.comment ? ': ' + dto.comment : ''}`,
        },
      }),
    );

    const returnAssigneeId = await this.createApprovalForStep(
      txOps,
      targetStep,
      doc,
      returnApproverId,
      forcedDeadline,
      {
        title: `[KQ trình ký] - Văn bản [${doc.documentNumber}] bị trả lại`,
        message: `Văn bản [${doc.documentNumber}] bị trả lại. Bấm vào đường dẫn để trình ký lại văn bản cập nhật.${dto.comment ? ` Lý do: ${dto.comment}` : ''}`,
      },
    );

    await this.prisma.$transaction(txOps);
    void this.notificationsService.dispatchPushForUsers([
      returnApproverId,
      doc.createdByUsername,
    ]);
    const sendBackTitle = `[KQ trình ký] - Văn bản [${doc.documentNumber}] bị trả lại`;
    const sendBackMessage = `Văn bản [${doc.documentNumber}] bị trả lại. Bấm vào đường dẫn để trình ký lại văn bản cập nhật.${dto.comment ? ` Lý do: ${dto.comment}` : ''}`;
    if (returnAssigneeId) {
      void this.notifyAssigneeStepArrival(returnAssigneeId, doc, targetStep, {
        title: sendBackTitle,
        message: sendBackMessage,
      });
    }
    // Người trình luôn nhận email, kể cả khi văn bản trả về bước của người khác
    if (doc.createdByUsername !== returnAssigneeId) {
      void this.notificationsService.dispatchEmailForUsers(
        [doc.createdByUsername],
        sendBackTitle,
        sendBackMessage,
        { documentId: doc.id, branchId: doc.branchId },
      );
    }
    return { message: `Đã gửi lại văn bản về bước "${targetStep.stepName}"` };
  }

  /**
   * Ký hộ: chuyển văn bản cho GĐ/TP khác ký thay. Chỉ áp dụng bước có action approve hoặc sign.
   */
  async delegate(
    documentId: number,
    username: string,
    dto: DelegateDocumentDto,
  ) {
    const approval = await this.findApproval(documentId, username);
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: { include: { WorkflowSteps: STEP_INCLUDE } },
        DocApprovals: true,
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const currentStep = steps.find((s) => s.id === approval.stepId);
    if (!currentStep) throw new BadRequestException('Bước xử lý không tồn tại');
    const isSignAction = ['approve', 'sign', 'initial_sign'].includes(
      currentStep.actionType ?? '',
    );

    // Chỉ cho phép ký hộ đối với các bước Ký duyệt/Ký số/Ký nháy
    if (!isSignAction) {
      throw new BadRequestException(
        'Loại hành động của bước này không hỗ trợ ký hộ (chỉ hỗ trợ Duyệt/Ký)',
      );
    }

    if (dto.toUsername === username)
      throw new BadRequestException('Không thể chuyển ký hộ cho chính mình');

    const toUser = await this.prisma.userRole.findUnique({
      where: { username: dto.toUsername },
      include: { Role: { select: { code: true } } },
    });
    if (!toUser)
      throw new NotFoundException('Không tìm thấy người được chuyển');
    // UserRole is global (no branchId); same-unit check is no longer applicable.

    const delegator = await this.prisma.userRole.findUnique({
      where: { username: username },
      include: { Role: { select: { code: true } } },
    });

    const allowedRoles = [
      'ROLE_MANAGER',
      'ROLE_DIRECTOR',
      'ROLE_ADMIN',
      'ROLE_SECRETARY',
    ];
    const isDelegatorAllowed = allowedRoles.includes(
      delegator?.Role?.code ?? '',
    );
    const isToUserAllowed = allowedRoles.includes(toUser.Role?.code ?? '');

    if (!isDelegatorAllowed || !isToUserAllowed) {
      throw new BadRequestException(
        'Chỉ được chuyển ký hộ giữa những người có vai trò Quản lý hoặc Giám đốc',
      );
    }

    // Validation: Prevent delegating to someone who has already acted on the document
    const alreadySigned = (doc as any).DocApprovals?.some(
      (a) =>
        a.approverUsername === dto.toUsername &&
        ['approved', 'signed'].includes(a.status),
    );
    if (alreadySigned) {
      throw new BadRequestException(
        'Người được chọn đã thực hiện phê duyệt/ký văn bản này ở bước trước đó. Vui lòng chọn người khác.',
      );
    }

    const deadline = approval.deadline;
    const txOps: any[] = [
      this.prisma.docApproval.update({
        where: { id: approval.id },
        data: {
          action: 'delegated',
          status: 'done',
          actedAt: new Date(),
          delegatedToUsername: dto.toUsername,
        },
      }),
      this.prisma.docApproval.create({
        data: {
          branchId: doc.branchId,
          documentId,
          stepId: approval.stepId,
          approverUsername: dto.toUsername,
          action: 'pending',
          status: 'waiting',
          deadline,
          delegatedFromApprovalId: approval.id,
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username,
          action: 'delegate',
          description: `Chuyển cho ${toUser.username} ký hộ`,
        },
      }),
      this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: dto.toUsername,
          title: `Văn bản cần ${currentStep.stepName} (ký hộ)`,
          message: `Văn bản "${doc.title}" được chuyển cho bạn ký hộ`,
          type: NOTIF_TYPE_MAP[currentStep.actionType] ?? 'approval',
          mobileType: mobileTypeForStep(currentStep.actionType),
          referenceType: 'document',
          referenceId: documentId,
        },
      }),
    ];
    await this.prisma.$transaction(txOps);
    void this.notificationsService.dispatchPushForUsers([dto.toUsername]);
    void this.notifyAssigneeStepArrival(dto.toUsername, doc, currentStep, {
      title: `Văn bản cần ${currentStep.stepName} (ký hộ)`,
      message: `Văn bản "${doc.title}" (${doc.documentNumber}) được chuyển cho bạn ký hộ.`,
    });
    return { message: `Đã chuyển cho ${toUser.username} ký hộ` };
  }

  /** Bước kế tiếp sau `afterStepOrder` (giữ tên cũ; không còn auto-skip trùng người trình). */
  public async findNextStepSkippingSubmitterDuplicates(
    steps: any[],
    afterStepOrder: number,
    doc: {
      createdByUsername: string;
      branchId: number;
      receiverDepartmentId?: number | null;
      specificAssignees?: unknown;
    },
  ) {
    const roleCtx = await loadSubmitterStepFilterContext(
      this.prisma,
      doc.createdByUsername,
    );
    return findNextWorkflowStepForSubmitter(
      steps,
      afterStepOrder,
      {
        createdByUsername: doc.createdByUsername,
        specificAssignees:
          (doc.specificAssignees as Record<string, string> | null) ?? undefined,
        roleCtx,
      },
      (step) =>
        this.resolveAssignee(
          step,
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees,
        ),
    );
  }

  /**
   * Create a DocApproval + notification for a step.
   * If the step has sub-assignees, creates for the first one (signOrder=1).
   */
  public async createApprovalForStep(
    txOps: any[],
    step: any,
    doc: any,
    forcedApproverId?: string | null,
    forcedDeadline?: Date | null,
    notifOverride?: { title: string; message: string } | null,
  ): Promise<string | null> {
    const subAssignees = step.Assignees ?? [];
    let assigneeId: string | null = forcedApproverId ?? null;
    let deadlineHours: number | null = null;
    let subLabel = '';
    let deadline: Date | null = forcedDeadline ?? null;

    if (assigneeId == null) {
      if (subAssignees.length > 0) {
        const firstSub = subAssignees[0];
        assigneeId = await this.resolveAssignee(
          {
            id: step.id,
            assigneeType: firstSub.assigneeType,
            assigneeId: firstSub.assigneeId,
            actionType: step.actionType,
          },
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees,
        );
        deadlineHours = firstSub.deadlineHours;
        subLabel = ` (1/${subAssignees.length})`;
      } else {
        assigneeId = await this.resolveAssignee(
          step,
          doc.branchId,
          doc.createdByUsername,
          doc.receiverDepartmentId,
          doc.specificAssignees,
        );
        deadlineHours = step.deadlineHours;
      }

      deadline =
        deadline == null && deadlineHours
          ? new Date(Date.now() + deadlineHours * 60 * 60 * 1000)
          : deadline;
    }

    if (!assigneeId) {
      throw new BadRequestException(
        `Không tìm thấy người xử lý phù hợp cho bước "${step.stepName}". Vui lòng kiểm tra lại sơ đồ tổ chức hoặc cấu hình luồng.`,
      );
    }

    const existingWaiting = await this.prisma.docApproval.findFirst({
      where: {
        branchId: doc.branchId,
        documentId: doc.id,
        stepId: step.id,
        approverUsername: assigneeId,
        status: 'waiting',
      },
      select: { id: true },
    });
    if (existingWaiting) {
      return null;
    }

    const stepAction = step.actionType as string;
    const actionLabel = this.resolveStepActionLabel(step, doc);
    const urgencyRaw = String((doc as any)?.urgency ?? '').toLowerCase();
    const urgencyIcon =
      urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa tốc')
        ? '🔴'
        : urgencyRaw.includes('khan')
          ? '🟠'
          : '🔵';
    const needLeaderSign = [
      'sign',
      'approve',
      'review',
      'initial_sign',
    ].includes(stepAction);
    const notifTitle =
      notifOverride?.title ??
      (needLeaderSign
        ? `${urgencyIcon} Thưa anh/chị, có văn bản cần ký${subLabel}`
        : `${urgencyIcon} Văn bản cần ${step.stepName}${subLabel}`);
    const notifMessage =
      notifOverride?.message ??
      (needLeaderSign
        ? `Dạ thưa anh/chị, văn bản "${doc.title}" đang chờ anh/chị ${actionLabel}.`
        : `Văn bản "${doc.title}" đang chờ bạn ${actionLabel}`);
    const notificationTypeKey =
      actionLabel === 'ký nháy' ? 'initial_sign' : step.actionType;

    const inAppEnabled =
      await this.notificationsService.isStepArrivalInAppEnabled(
        assigneeId,
        doc.branchId,
      );

    txOps.push(
      this.prisma.docApproval.create({
        data: {
          branchId: doc.branchId,
          documentId: doc.id,
          stepId: step.id,
          approverUsername: assigneeId,
          action: 'pending',
          status: 'waiting',
          deadline,
        },
      }),
    );

    if (inAppEnabled) {
      txOps.push(
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: assigneeId,
            title: notifTitle,
            message: notifMessage,
            type: NOTIF_TYPE_MAP[notificationTypeKey] ?? 'info',
            // notifOverride chỉ dùng khi trả lại văn bản (sendBack)
            mobileType: notifOverride
              ? 'document.sent_back'
              : mobileTypeForStep(notificationTypeKey),
            referenceType: 'document',
            referenceId: doc.id,
          },
        }),
      );
    }

    return assigneeId;
  }

  async completeWithAutoPublish(
    documentId: number,
    publishedByUsername: string,
    branchId: number,
  ) {
    return this.publishingService.autoPublishOnWorkflowComplete(
      documentId,
      publishedByUsername,
      branchId,
    );
  }

  notifyAssigneeStepArrival(
    assigneeUsername: string,
    doc: {
      id: number;
      documentNumber: string;
      title: string;
      branchId: number;
      createdByUsername?: string;
    },
    step: {
      id?: number;
      stepName?: string | null;
      actionType: string;
      conditions?: unknown;
    },
    override?: { title?: string; message?: string },
  ) {
    const actionLabel = this.resolveStepActionLabel(step, doc as any);
    const needLeaderSign = [
      'sign',
      'approve',
      'review',
      'initial_sign',
    ].includes(step.actionType);

    if (override?.title && override?.message) {
      void this.notificationsService.dispatchSigningEmailForUsers(
        [assigneeUsername],
        doc.branchId,
        {
          variant: 'custom',
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          documentTitle: doc.title,
          subject: buildDocumentEmailSubject(
            'THÔNG BÁO',
            doc.documentNumber,
            override.title,
          ),
          headline: override.title,
          introParagraphs: [override.message],
        },
      );
      return;
    }

    void (async () => {
      const createdBy = doc.createdByUsername?.trim() || null;
      let submitterName: string | undefined;
      if (createdBy) {
        const names =
          await this.bravoEmployees.findFullNamesByUsernames([createdBy]);
        submitterName =
          names.get(createdBy.toLowerCase())?.trim() || createdBy;
      }
      await this.notificationsService.dispatchSigningEmailForUsers(
        [assigneeUsername],
        doc.branchId,
        {
          variant: 'action_required',
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          documentTitle: doc.title,
          stepName: step.stepName ?? actionLabel,
          actionLabel,
          politeTone: needLeaderSign,
          submitterName,
        },
      );
    })();
  }

  /** Sau trình ký: chỉ gửi email cho người đang đến lượt xử lý bước hiện tại. */
  async notifyWorkflowOnSubmit(params: {
    doc: {
      id: number;
      documentNumber: string;
      title: string;
      branchId: number;
      createdByUsername: string;
    };
    steps: any[];
    specificAssignees?: Record<string, string> | null;
    receiverDepartmentId?: number | null;
    currentAssigneeId: string;
    currentStep: { stepName?: string | null; actionType: string };
  }) {
    void this.notifyAssigneeStepArrival(
      params.currentAssigneeId,
      params.doc,
      params.currentStep,
    );
  }

  private async resolveAssignee(
    step: {
      id?: number;
      assigneeType: string;
      assigneeId: string | null;
      actionType?: string;
    },
    branchId: number,
    creatorUsername?: string,
    receiverDepartmentId?: number | null,
    specificAssignees?: any,
  ): Promise<string | null> {
    // Check specific assignee override (stepId mapping)
    if (
      step.id &&
      specificAssignees &&
      typeof specificAssignees === 'object' &&
      specificAssignees[step.id]
    ) {
      const overrideUserId = String(specificAssignees[step.id]);
      const requiredPerm = step.actionType
        ? STEP_ACTION_PERMISSION_MAP[step.actionType]
        : null;
      if (!requiredPerm) return overrideUserId;
      const eligible = await this.prisma.userRole.findFirst({
        where: {
          username: overrideUserId,
          status: 'active',
          deletedAt: null,
          Role: {
            RolePermissions: {
              some: { Permission: { code: requiredPerm } },
            },
          },
        },
        select: { username: true },
      });
      return eligible?.username ?? null;
    }

    if (
      !step.assigneeId &&
      !['block_head', 'tgd', 'ptgd', 'department_head'].includes(
        step.assigneeType,
      )
    )
      return null;

    if (step.assigneeType === 'user') {
      return step.assigneeId;
    }
    if (step.assigneeType === 'position') {
      const requiredPerm = step.actionType
        ? STEP_ACTION_PERMISSION_MAP[step.actionType]
        : null;
      return resolveUsernameByPositionId(this.prisma, this.bravoEmployees, {
        positionId: Number(step.assigneeId),
        branchId,
        requiredPermission: requiredPerm,
      });
    }

    if (step.assigneeType === 'role') {
      // Use receiverDepartmentId if provided, otherwise use creator's department
      const targetDepartmentId =
        receiverDepartmentId ??
        (creatorUsername
          ? await resolveUserDepartmentId(this.prisma, creatorUsername)
          : null);

      if (targetDepartmentId) {
        const sameDeptUser = await findUserInDepartmentByRole(this.prisma, {
          branchId,
          roleId: Number(step.assigneeId),
          departmentId: targetDepartmentId,
        });
        if (sameDeptUser) return sameDeptUser;
      }

      // Publishing step (Văn thư ban hành) thường được cấu hình theo vai trò,
      // có thể không gắn rõ theo departmentId lúc resolve.
      // Nếu không tìm thấy theo phòng ban thì fallback theo role "global" trong chi nhánh.
      // (Chỉ áp dụng fallback khi step là publish để tránh thay đổi hành vi các bước khác.)
      if (step?.actionType === 'publish') {
        const anyBranchRoleUser = await this.prisma.userRole.findFirst({
          where: {
            roleId: Number(step.assigneeId),
            status: 'active',
            deletedAt: null,
            Role: { OR: [{ branchId }, { branchId: null }] },
          },
          select: { username: true },
        });
        if (anyBranchRoleUser) return anyBranchRoleUser.username;
      }
      // Some roles (e.g., director) should be resolved globally within a branch,
      // not tied to receiverDepartmentId/creator.departmentId.
      const role = await this.prisma.role.findUnique({
        where: { id: Number(step.assigneeId) },
        select: { code: true },
      });
      const isGlobalRole = role?.code === 'ROLE_DIRECTOR';
      if (isGlobalRole) {
        const anyBranchRoleUser = await this.prisma.userRole.findFirst({
          where: {
            roleId: Number(step.assigneeId),
            status: 'active',
            deletedAt: null,
            Role: { OR: [{ branchId }, { branchId: null }] },
          },
          select: { username: true },
        });
        return anyBranchRoleUser?.username ?? null;
      }

      return null;
    }

    if (step.assigneeType === 'department_head') {
      const creatorDeptId = creatorUsername
        ? await resolveUserDepartmentId(this.prisma, creatorUsername)
        : null;
      // Ưu tiên "Trưởng phòng cụ thể" được cấu hình trên step (assigneeId = departmentId).
      const deptId =
        (step.assigneeId ? Number(step.assigneeId) : null) ??
        receiverDepartmentId ??
        creatorDeptId ??
        null;
      if (!deptId) return null;
      return resolveDepartmentHeadUserId(this.prisma, {
        branchId,
        departmentId: deptId,
      });
    }

    if (step.assigneeType === 'block_head') {
      const creatorDeptId = creatorUsername
        ? await resolveUserDepartmentId(this.prisma, creatorUsername)
        : null;

      // If admin configured a specific block head department (step.assigneeId),
      // prioritize it; otherwise fallback to receiver department, then creator's department.
      const startDeptId =
        receiverDepartmentId ??
        (step.assigneeId ? Number(step.assigneeId) : null) ??
        creatorDeptId;

      if (!startDeptId) return null;

      let currentDeptId: number | null = startDeptId;
      while (currentDeptId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: currentDeptId },
          select: {
            id: true,
            type: true,
            managerUsername: true,
            parentId: true,
          },
        });
        if (!dept) break;
        if (dept.type === 'block') return dept.managerUsername;
        currentDeptId = dept.parentId;
      }
      return null;
    }

    if (step.assigneeType === 'tgd') {
      const dept = await this.prisma.department.findFirst({
        where: { branchId, code: 'DEPT_TGD' },
        select: { managerUsername: true },
      });
      return dept?.managerUsername ?? null;
    }

    if (step.assigneeType === 'ptgd') {
      const deptId = step.assigneeId ? Number(step.assigneeId) : null;
      if (deptId) {
        const dept = await this.prisma.department.findUnique({
          where: { id: deptId },
          select: { managerUsername: true },
        });
        return dept?.managerUsername ?? null;
      }
      const dept = await this.prisma.department.findFirst({
        where: { branchId, code: { startsWith: 'DEPT_PTGD' } },
        select: { managerUsername: true },
      });
      return dept?.managerUsername ?? null;
    }

    return null;
  }

  async reject(
    documentId: number,
    approverUsername: string,
    dto: RejectDocumentDto,
  ) {
    const approval = await this.findApproval(documentId, approverUsername);

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    const approver = await this.prisma.userRole.findUnique({
      where: { username: approverUsername },
      select: { username: true },
    });

    const steps = doc.Workflow?.WorkflowSteps ?? [];
    const currentStep = steps.find((s) => s.id === approval.stepId);

    const previousStep = currentStep
      ? steps
          .filter((s) => s.stepOrder < currentStep.stepOrder)
          .sort((a, b) => b.stepOrder - a.stepOrder)[0]
      : null;

    let sendBackToUserId = doc.createdByUsername;
    if (previousStep) {
      const prevApproval = await this.prisma.docApproval.findFirst({
        where: { documentId, stepId: previousStep.id, status: 'done' },
        orderBy: { actedAt: 'desc' },
        select: { approverUsername: true },
      });
      if (prevApproval) sendBackToUserId = prevApproval.approverUsername;
    }

    const approverName = await this.bravoEmployees.displayName(
      approver?.username,
    );
    const txOps: any[] = [
      this.prisma.docApproval.update({
        where: { id: approval.id },
        data: {
          action: 'rejected',
          comment: dto.reason,
          status: 'done',
          actedAt: new Date(),
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: { status: 'rejected', rejectionReason: dto.reason },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: doc.branchId,
          documentId,
          username: approverUsername,
          action: 'reject',
          description: `Từ chối văn bản tại bước "${currentStep?.stepName ?? ''}": ${dto.reason || 'Không có lý do'}`,
        },
      }),
      this.prisma.notification.create({
        data: {
          branchId: doc.branchId,
          username: sendBackToUserId,
          title: `Văn bản bị từ chối: ${doc.documentNumber}`,
          message: `Văn bản "${doc.title}" đã bị ${approverName} từ chối tại bước "${currentStep?.stepName ?? ''}". Lý do: ${dto.reason || 'Không có lý do'}`,
          type: 'rejection',
          referenceType: 'document',
          referenceId: documentId,
        },
      }),
    ];

    if (sendBackToUserId !== doc.createdByUsername) {
      txOps.push(
        this.prisma.notification.create({
          data: {
            branchId: doc.branchId,
            username: doc.createdByUsername,
            title: `Văn bản bị từ chối: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã bị từ chối tại bước "${currentStep?.stepName ?? ''}". Lý do: ${dto.reason || 'Không có lý do'}`,
            type: 'rejection',
            referenceType: 'document',
            referenceId: documentId,
          },
        }),
      );
    }

    await this.prisma.$transaction(txOps);
    this.notifyRejected(
      [sendBackToUserId, doc.createdByUsername],
      doc,
      `Văn bản bị từ chối: ${doc.documentNumber}`,
      `Văn bản "${doc.title}" đã bị ${approverName} từ chối tại bước "${currentStep?.stepName ?? ''}". Lý do: ${dto.reason || 'Không có lý do'}`,
    );
    return { message: 'Từ chối văn bản thành công' };
  }

  /** Push + email khi văn bản bị từ chối/trả lại (dùng chung cho bước duyệt và bước ký). */
  notifyRejected(
    usernames: string[],
    doc: { id: number; branchId: number },
    title: string,
    message: string,
  ) {
    void this.notificationsService.dispatchPushForUsers(usernames);
    void this.notificationsService.dispatchEmailForUsers(usernames, title, message, {
      documentId: doc.id,
      branchId: doc.branchId,
    });
  }

  private async collectPushUsers(
    documentId: number,
    extraUsernames: string[] = [],
  ) {
    const waiting = await this.prisma.docApproval.findMany({
      where: { documentId, status: 'waiting' },
      select: { approverUsername: true },
    });
    return [
      ...new Set([
        ...extraUsernames,
        ...waiting.map((w) => w.approverUsername),
      ]),
    ];
  }

  /** Gắn Creator{username, fullName} (tên từ Bravo, thiếu thì username) — batch, không N+1. */
  async withCreator<T extends { createdByUsername?: string | null }>(rows: T[]) {
    const usernames = Array.from(
      new Set(rows.map((r) => r.createdByUsername?.trim()).filter(Boolean)),
    ) as string[];
    const names =
      usernames.length > 0
        ? await this.bravoEmployees.findFullNamesByUsernames(usernames)
        : new Map<string, string>();
    return rows.map((row) => {
      const username = row.createdByUsername?.trim();
      return {
        ...row,
        Creator: username
          ? { username, fullName: names.get(username.toLowerCase())?.trim() || username }
          : null,
      };
    });
  }

  /**
   * Bước ký/duyệt có PDF trình ký phải đi qua signatures/finalize (kiểm chữ ký đã vào đủ file).
   * approve chỉ dành cho bước ban hành hoặc bước duyệt không có PDF — không tin client.
   */
  private async assertApproveWithoutSignature(
    documentId: number,
    stepId: number | null,
  ) {
    const step = stepId
      ? await this.prisma.workflowStep.findUnique({
          where: { id: stepId },
          select: { actionType: true },
        })
      : null;
    if (!['review', 'approve', 'sign', 'initial_sign'].includes(step?.actionType ?? '')) {
      return;
    }
    const pdfs = await this.prisma.docAttachment.findMany({
      where: { documentId, fileType: 'pdf', deletedAt: null },
      select: { isSupporting: true, signatureZones: true },
    });
    if (pdfs.some((a) => !isSupportingAttachment(a))) {
      throw new BadRequestException(
        'Bước này yêu cầu ký trên file PDF. Vui lòng mở Xem & Ký và hoàn tất ký (signatures/finalize).',
      );
    }
  }

  private async findApproval(documentId: number, approverUsername: string) {
    const approval = await this.prisma.docApproval.findFirst({
      where: { documentId, approverUsername, status: 'waiting' },
    });
    if (!approval)
      throw new NotFoundException('Không tìm thấy phiếu duyệt đang chờ xử lý');
    return approval;
  }
}
