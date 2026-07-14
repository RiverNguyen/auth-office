import { jsonArrayContains, jsonStringArrayContains } from '../../utils/prisma-db.util';
import { parseNumberArray } from '../../utils/json-array.util';
import { jsonInput } from '../../utils/prisma-json.util';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DepartmentsService } from '../departments/departments.service';
import { MailerService } from '../mailer/mailer.service';
import { NotificationsService } from '../notifications/notifications.service';
import { emailLogoUrl, emailPublicBaseUrl } from '../../utils/email-public-url.util';
import { buildDocumentEmailSubject } from '../../utils/email-subject.util';
import { formatDateVi } from '../../utils/datetime-vi.util';
import {
  isValidInternalEmailRecipient,
  normalizeRecipientEmail,
} from '../../utils/email-recipient.util';
import { PublishDocumentDto } from './dto/publish-document.dto';
import { UpdatePublishInfoDto } from './dto/update-publish-info.dto';

@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly departments: DepartmentsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private escapeHtml(value: string | null | undefined) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private buildEmailLogoHeader() {
    const logoUrl = emailLogoUrl();
    if (!logoUrl) {
      return '<div style="color:#0077ee;font-size:26px;font-weight:800;letter-spacing:-0.04em;line-height:1;text-align:center">BATECO GROUP</div>';
    }
    const safeUrl = this.escapeHtml(logoUrl);
    return `<img src="${safeUrl}" alt="BATECO GROUP" width="180" style="display:block;margin:0 auto;border:0;outline:none;text-decoration:none;max-width:200px;height:auto" />`;
  }

  async getPublishEmailRecipients(usernames: string[]) {
    const uniqueUserIds = Array.from(new Set(usernames));
    if (uniqueUserIds.length === 0) return [];

    const users = await this.prisma.userOrg.findMany({
      where: {
        username: { in: uniqueUserIds },
        status: 'active',
        deletedAt: null,
      },
      select: { email: true, Role: { select: { code: true } } },
    });

    return Array.from(
      new Set(
        users
          .filter(isValidInternalEmailRecipient)
          .map((user) => normalizeRecipientEmail(user.email)),
      ),
    );
  }

  async sendPublishEmails(params: {
    documentId: number;
    documentNumber: string | null;
    title: string;
    branchId: number;
    usernames: string[];
  }): Promise<{
    attempted: boolean;
    sent: boolean;
    recipients?: string[];
    sentRecipients?: string[];
    hint?: string;
  }> {
    const uniqueUserIds = Array.from(new Set(params.usernames));
    if (uniqueUserIds.length === 0) {
      return {
        attempted: false,
        sent: false,
        hint: 'Không có người nhận email trong phạm vi ban hành.',
      };
    }

    const recipients = await this.getPublishEmailRecipients(uniqueUserIds);

    if (recipients.length === 0) {
      return {
        attempted: true,
        sent: false,
        recipients: [],
        hint: 'Những người nhận trong phạm vi ban hành chưa có email hợp lệ.',
      };
    }

    this.logger.log(
      `Document #${params.documentId}: sending publish email to ${recipients.length} recipient(s): ${recipients.join(', ')}`,
    );

    const frontend = emailPublicBaseUrl();
    const documentNumber = this.escapeHtml(
      params.documentNumber || 'Chưa có số',
    );
    const title = this.escapeHtml(params.title);
    const publishDate = formatDateVi(new Date());
    const viewUrl = `${frontend}/archive/incoming/${params.documentId}`;
    const logoHeader = this.buildEmailLogoHeader();
    const actionButton = frontend
      ? `<a href="${viewUrl}" style="display:inline-block;background:#0077ee;color:#ffffff;font-size:16px;font-weight:700;line-height:20px;text-align:center;text-decoration:none;padding:13px 24px;border-radius:4px">Mở văn bản trên E-Office</a>`
      : '';
    const html = `
      <div style="margin:0;padding:0;background:#f6f9fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#334e68">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#f6f9fc;margin:0;padding:0">
          <tr>
            <td align="center" style="padding:10px 16px 36px">
              <table role="presentation" width="552" cellspacing="0" cellpadding="0" style="width:100%;max-width:552px;background:#ffffff;margin:0 auto">
                <tr>
                  <td align="center" style="padding:26px 48px 20px">
                    ${logoHeader}
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 48px">
                    <div style="height:1px;background:#e6ebf1;line-height:1px;font-size:1px">&nbsp;</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 48px 0">
                    <h1 style="color:#32325d;font-size:18px;font-weight:500;line-height:28px;margin:0 0 18px">[PHVB] - Văn bản <strong style="font-weight:700">[${documentNumber}]</strong> đã được phát hành.</h1>
                    <p style="color:#525f7f;font-size:16px;line-height:26px;margin:0 0 24px">Bấm vào đường dẫn dẫn xem chi tiết văn bản.</p>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 48px 24px">
                    ${actionButton}
                    <div style="height:1px;background:#e6ebf1;line-height:1px;font-size:1px;margin-top:24px">&nbsp;</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 48px 18px">
                    <p style="color:#525f7f;font-size:16px;line-height:26px;margin:0 0 18px">Thông tin văn bản:</p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">
                      <tr>
                        <td style="width:35%;color:#8898aa;font-size:13px;font-weight:700;line-height:20px;padding:0 12px 10px 0">Số/Ký hiệu</td>
                        <td style="color:#32325d;font-size:14px;font-weight:700;line-height:20px;padding:0 0 10px">${documentNumber}</td>
                      </tr>
                      <tr>
                        <td style="color:#8898aa;font-size:13px;font-weight:700;line-height:20px;padding:0 12px 10px 0">Tiêu đề</td>
                        <td style="color:#32325d;font-size:14px;line-height:20px;padding:0 0 10px">${title}</td>
                      </tr>
                      <tr>
                        <td style="color:#8898aa;font-size:13px;font-weight:700;line-height:20px;padding:0 12px 10px 0">Ngày ban hành</td>
                        <td style="color:#32325d;font-size:14px;line-height:20px;padding:0 0 10px">${publishDate}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 48px 24px">
                    <p style="color:#525f7f;font-size:16px;line-height:26px;margin:0">Trân trọng,<br/>Bateco E-Office</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 48px">
                    <div style="height:1px;background:#e6ebf1;line-height:1px;font-size:1px">&nbsp;</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:20px 48px 34px;color:#8898aa;font-size:12px;line-height:20px">
                    Email này được gửi tự động từ hệ thống Bateco E-Office. Vui lòng không trả lời trực tiếp email này.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </div>
    `;

    const publishEmailSubject = buildDocumentEmailSubject(
      'PHVB',
      params.documentNumber || params.title,
      'đã được phát hành',
    );
    const sent: string[] = [];
    for (const to of recipients) {
      const ok = await this.mailer.sendMail(
        to,
        publishEmailSubject,
        html,
        params.branchId,
      );
      if (ok) sent.push(to);
    }

    return {
      attempted: true,
      sent: sent.length > 0,
      recipients,
      sentRecipients: sent.length > 0 ? sent : undefined,
      hint:
        sent.length === 0
          ? 'Không gửi được email. Vui lòng kiểm tra cấu hình SMTP hoặc log MailerService.'
          : sent.length < recipients.length
            ? `Chỉ gửi được ${sent.length}/${recipients.length} email. Vui lòng kiểm tra log MailerService.`
            : undefined,
    };
  }

  async findPending(username: string, branchId: number) {
    // Lọc văn bản đang chờ người dùng hiện tại ban hành (có DocApproval waiting)
    const pendingApprovals = await this.prisma.docApproval.findMany({
      where: {
        approverUsername: username,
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
            Creator: { select: { username: true, fullName: true} },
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
    publishedByUsername: string,
    branchId: number,
    dto: PublishDocumentDto,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Workflow: {
          include: { WorkflowSteps: { orderBy: { stepOrder: 'asc' } } },
        },
        Creator: { select: { username: true, departmentId: true} },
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
        approverUsername: publishedByUsername,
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

    // Lấy danh sách người nhận thông báo trong app hoàn chỉnh (bao gồm phân cấp và người tham gia)
    const { usernames, scope, targetDeptIds } =
      await this.resolveAllPublishRecipients(
        documentId,
        effectiveBranchId,
        publishedByUsername,
      );

    await this.prisma.$transaction([
      this.prisma.docPublish.create({
        data: {
          branchId: effectiveBranchId,
          documentId,
          publishedByUsername,
          publishDate: new Date(dto.publishDate),
          publishNumber: dto.publishNumber,
          distributionScope: scope,
          distributionList: targetDeptIds as any,
          notes: dto.notes,
          emailSent: false,
          emailRecipients: jsonInput([]),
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
          username: publishedByUsername,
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
      this.prisma.notification.createMany({
        data: usernames.map((username) => ({
            branchId: effectiveBranchId,
            username,
            title: `Văn bản mới đã ban hành: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
            type: 'publish',
            referenceType: 'document',
            referenceId: documentId,
        })),
        skipDuplicates: true,
      } as any),
    ]);
    void this.notificationsService.dispatchPushForUsers(usernames);
    void this.notificationsService.dispatchSmsForUsers(
      usernames,
      `Văn bản đã ban hành: ${doc.documentNumber}`,
      `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
    );

    const emailResult = await this.sendPublishEmails({
      documentId,
      documentNumber: doc.documentNumber,
      title: doc.title,
      branchId: effectiveBranchId,
      usernames,
    });

    await this.prisma.docPublish.update({
      where: { documentId },
      data: {
        emailSent: emailResult.sent,
        emailRecipients: jsonInput(emailResult.recipients ?? []),
        emailSentAt: emailResult.sent ? new Date() : null,
      },
    });

    return {
      message: 'Ban hành văn bản thành công',
      email: emailResult,
    };
  }

  /**
   * Tự động ban hành khi luồng ký/duyệt kết thúc mà không cần bước Ban hành thủ công.
   */
  async autoPublishOnWorkflowComplete(
    documentId: number,
    publishedByUsername: string,
    branchId: number,
  ): Promise<{ published: boolean; reason?: string }> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        status: true,
        branchId: true,
        documentNumber: true,
        title: true,
        currentStep: true,
      },
    });
    if (!doc) return { published: false, reason: 'not_found' };
    if (doc.status === 'published') {
      return { published: true, reason: 'already_published' };
    }

    const effectiveBranchId = doc.branchId ?? branchId;
    const { usernames, scope, targetDeptIds } =
      await this.resolveAllPublishRecipients(
        documentId,
        effectiveBranchId,
        publishedByUsername,
      );
    const recipients = await this.getPublishEmailRecipients(usernames);

    await this.prisma.$transaction([
      this.prisma.docPublish.upsert({
        where: { documentId },
        create: {
          branchId: effectiveBranchId,
          documentId,
          publishedByUsername,
          publishDate: new Date(),
          publishNumber: doc.documentNumber,
          distributionScope: scope,
          distributionList: targetDeptIds as any,
          notes: 'Tự động ban hành sau khi hoàn tất luồng xử lý',
          emailSent: false,
          emailRecipients: jsonInput(recipients),
          emailSentAt: null,
        },
        update: {
          publishedByUsername,
          publishDate: new Date(),
          publishNumber: doc.documentNumber,
          distributionScope: scope,
          distributionList: targetDeptIds as any,
          emailSent: false,
          emailRecipients: jsonInput(recipients),
          emailSentAt: null,
        },
      }),
      this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: 'published',
          completedAt: new Date(),
        },
      }),
      this.prisma.docHistory.create({
        data: {
          branchId: effectiveBranchId,
          documentId,
          username: publishedByUsername,
          action: 'publish',
          description: 'Tự động ban hành sau khi hoàn tất luồng xử lý',
        },
      }),
      this.prisma.notification.createMany({
        data: usernames.map((username) => ({
            branchId: effectiveBranchId,
            username,
            title: `Văn bản mới đã ban hành: ${doc.documentNumber}`,
            message: `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
            type: 'publish',
            referenceType: 'document',
            referenceId: documentId,
        })),
        skipDuplicates: true,
      } as any),
    ]);

    void this.notificationsService.dispatchPushForUsers(usernames);
    void this.notificationsService.dispatchSmsForUsers(
      usernames,
      `Văn bản đã ban hành: ${doc.documentNumber}`,
      `Văn bản "${doc.title}" đã được ban hành và gửi đến bạn.`,
    );

    void (async () => {
      const emailResult = await this.sendPublishEmails({
        documentId,
        documentNumber: doc.documentNumber,
        title: doc.title,
        branchId: effectiveBranchId,
        usernames,
      });
      await this.prisma.docPublish.update({
        where: { documentId },
        data: {
          emailSent: emailResult.sent,
          emailRecipients: jsonInput(emailResult.recipients ?? recipients),
          emailSentAt: emailResult.sent ? new Date() : null,
        },
      });
    })();

    return { published: true };
  }

  async updatePublishInfo(
    documentId: number,
    username: string,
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
        username,
        action: 'update_publish_info',
        description: 'Cập nhật thông tin ban hành văn bản',
        oldData: jsonInput(oldData),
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
    publishedByUsername: string,
  ): Promise<{ usernames: string[]; scope: string; targetDeptIds: number[] }> {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        Creator: { select: { username: true, departmentId: true} },
      },
    });
    if (!doc) return { usernames: [], scope: 'department', targetDeptIds: [] };

    const storedAudience = (doc.specificAssignees as any)?.__uploadAudience;
    const selectedRecipientIds: string[] = Array.isArray(
      (doc.specificAssignees as any)?.__uploadRecipientUserIds,
    )
      ? (doc.specificAssignees as any).__uploadRecipientUserIds
          .map((id: unknown) => String(id ?? '').trim())
          .filter((id: string) => id.length > 0)
      : [];

    // 1. Xác định cấp bậc của NGƯỜI TẠO (Người trình ký)
    const creator = await this.prisma.userOrg.findUnique({
      where: { username: doc.createdByUsername },
      include: {
        Role: true,
        Position: true,
      },
    });

    const isCompanyWide =
      creator?.Role?.code === 'ROLE_ADMIN' ||
      creator?.Position?.code === 'POS_TGD';

    const isBlockWide =
      creator?.Position?.code === 'POS_PTGD' ||
      creator?.Position?.code === 'POS_TK';

    let scope = 'department';
    if (storedAudience === 'private') {
      scope = 'private';
    } else if (storedAudience === 'public') {
      scope = 'branch';
    } else if (isCompanyWide) {
      scope = 'branch';
    } else if (isBlockWide) {
      scope = 'block';
    }

    const targetDeptIds = new Set<number>();
    const targetBravoDeptIds = new Set<number>();

    // 2. Thu thập các phòng ban theo phạm vi (scope) của NGƯỜI TẠO
    if (scope === 'block' && creator?.departmentId) {
      const descendants = await this.departments.getDescendantIds(
        creator.departmentId,
      );
      descendants.forEach((id) => targetDeptIds.add(id));
    } else if (scope === 'department') {
      if (creator?.departmentId) {
        targetDeptIds.add(creator.departmentId);
      }
    }

    // Luôn bao gồm phòng ban người tạo và phòng ban nhận, trừ phạm vi người cụ thể.
    if (scope !== 'private' && doc.Creator?.departmentId) {
      targetDeptIds.add(doc.Creator.departmentId);
    }
    if (scope !== 'private' && doc.receiverDepartmentId) {
      targetDeptIds.add(doc.receiverDepartmentId);
    }
    const docReceiverDepartmentIds = parseNumberArray(
      (doc as any).receiverDepartmentIds,
    );
    if (scope !== 'private') {
      docReceiverDepartmentIds.forEach((id) => targetDeptIds.add(id));
    }

    const docReceiverBravoDepartmentIds = parseNumberArray(
      (doc as any).receiverBravoDepartmentIds,
    );
    if (scope !== 'private' && (doc as any).receiverBravoDepartmentId) {
      targetBravoDeptIds.add(Number((doc as any).receiverBravoDepartmentId));
    }
    if (scope !== 'private') {
      docReceiverBravoDepartmentIds.forEach((id) => targetBravoDeptIds.add(id));
    }

    if (scope !== 'private' && targetBravoDeptIds.size > 0) {
      const expandedBravoDepartmentIds =
        await this.departments.expandBravoDepartmentIdsWithDescendants(
          Array.from(targetBravoDeptIds),
        );
      targetBravoDeptIds.clear();
      expandedBravoDepartmentIds.forEach((id) => targetBravoDeptIds.add(id));
    }

    const receiverLocalDepartmentIds = Array.from(
      new Set(
        [
          ...(scope !== 'private' && doc.receiverDepartmentId
            ? [doc.receiverDepartmentId]
            : []),
          ...(scope !== 'private' ? docReceiverDepartmentIds : []),
        ].filter((id): id is number => Number.isFinite(id) && id > 0),
      ),
    );
    if (receiverLocalDepartmentIds.length > 0) {
      const expandedLocalDepartmentIds =
        await this.departments.expandLocalDepartmentIdsWithDescendants(
          receiverLocalDepartmentIds,
        );
      expandedLocalDepartmentIds.forEach((id) => targetDeptIds.add(id));
    }

    const targetDeptNames = targetDeptIds.size
      ? await this.prisma.department.findMany({
          where: { id: { in: Array.from(targetDeptIds) }, status: 'active' },
          select: { name: true },
        })
      : [];

    // 3. Xây dựng điều kiện lọc User
    const recipientConditions: any[] =
      scope === 'private'
        ? selectedRecipientIds.map((username) => ({ username }))
        : [{ username: doc.createdByUsername }];

    if (scope === 'branch') {
      recipientConditions.push({ branchId, status: 'active', deletedAt: null });
    } else if (targetDeptIds.size > 0) {
      recipientConditions.push({
        departmentId: { in: Array.from(targetDeptIds) },
      });
    }

    for (const id of Array.from(targetBravoDeptIds)) {
      recipientConditions.push({ bravoDepartmentIds: jsonArrayContains(id) });
      recipientConditions.push({ bravoDepartmentIds: jsonStringArrayContains(String(id)) });
    }
    for (const dept of targetDeptNames) {
      recipientConditions.push({
        bravoDepartmentNames: jsonStringArrayContains(dept.name),
      });
    }

    const [users, approvalUsers, signatureUsers] = await Promise.all([
      this.prisma.userOrg.findMany({
        where: {
          branchId,
          status: 'active',
          deletedAt: null,
          OR: recipientConditions,
        },
        select: { username: true },
      }),
      this.prisma.docApproval.findMany({
        where: { documentId },
        select: { approverUsername: true },
      }),
      this.prisma.docSignature.findMany({
        where: { documentId },
        select: { signerUsername: true },
      }),
    ]);

    return {
      usernames: Array.from(
        new Set([
          ...users.map((u) => u.username),
          ...approvalUsers.map((u) => u.approverUsername),
          ...signatureUsers.map((u) => u.signerUsername),
          publishedByUsername,
          doc.createdByUsername,
        ]),
      ),
      scope,
      targetDeptIds: Array.from(targetDeptIds),
    };
  }
}
