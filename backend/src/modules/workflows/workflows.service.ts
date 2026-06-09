import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { DepartmentsService } from '../departments/departments.service';

const STEP_INCLUDE = {
  orderBy: { stepOrder: 'asc' } as const,
  include: { Assignees: { orderBy: { signOrder: 'asc' } as const } },
};

const PERMISSION_ACTION_MAP: Record<string, string | null> = {
  submit: null, // any role
  review: 'DOC_APPROVE',
  approve: 'DOC_SIGN',
  sign: 'DOC_SIGN',
  publish: 'DOC_PUBLISH',
};

const ACTION_LABEL: Record<string, string> = {
  submit: 'Trình ký',
  review: 'Xét duyệt',
  approve: 'Ký duyệt',
  sign: 'Ký số',
  publish: 'Ban hành',
};

@Injectable()
export class WorkflowsService {
  constructor(
    private prisma: PrismaService,
    private readonly departments: DepartmentsService,
  ) {}

  private normalizeBravoDepartmentIds(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    return Array.from(
      new Set(
        value
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );
  }

  private normalizeBravoDepartmentNames(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.map((name) => String(name).trim()).filter(Boolean);
  }

  private getEffectiveBravoDepartmentIds(workflow: {
    bravoDepartmentIds?: unknown;
    Domain?: { bravoDepartmentIds?: unknown } | null;
  }): number[] {
    const direct = this.normalizeBravoDepartmentIds(workflow.bravoDepartmentIds);
    if (direct.length > 0) return direct;
    return this.normalizeBravoDepartmentIds(workflow.Domain?.bravoDepartmentIds);
  }

  private async resolveBravoDepartmentNames(ids: number[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const names = await Promise.all(
      ids.map((id) => this.departments.resolveBravoDepartmentName(id)),
    );
    return names.map((name, index) => name?.trim() || `Phòng ban #${ids[index]}`);
  }

  private async enrichWorkflow<T extends Record<string, unknown>>(workflow: T) {
    const bravoDepartmentIds = this.getEffectiveBravoDepartmentIds(
      workflow as {
        bravoDepartmentIds?: unknown;
        Domain?: { bravoDepartmentIds?: unknown } | null;
      },
    );
    let bravoDepartmentNames = this.normalizeBravoDepartmentNames(
      workflow.bravoDepartmentNames,
    );
    if (bravoDepartmentNames.length === 0 && bravoDepartmentIds.length > 0) {
      bravoDepartmentNames =
        await this.resolveBravoDepartmentNames(bravoDepartmentIds);
    }
    return {
      ...workflow,
      bravoDepartmentIds,
      bravoDepartmentNames,
    };
  }

  private async getUserBravoDepartmentIds(userId: number): Promise<number[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { bravoDepartmentIds: true },
    });
    return this.normalizeBravoDepartmentIds(user?.bravoDepartmentIds);
  }

  /** Luồng áp dụng cho user theo phòng ban Bravo (rỗng = dùng chung). */
  private async findScopedWorkflowIds(
    userBravoIds: number[],
  ): Promise<number[]> {
    if (userBravoIds.length === 0) {
      const rows = await this.prisma.$queryRaw<{ id: number }[]>`
        SELECT w.id
        FROM workflows w
        LEFT JOIN domains d ON d.id = w.domain_id
        WHERE COALESCE(jsonb_array_length(COALESCE(w.bravo_department_ids, '[]'::jsonb)), 0) = 0
          AND (
            w.domain_id IS NULL
            OR COALESCE(jsonb_array_length(COALESCE(d.bravo_department_ids, '[]'::jsonb)), 0) = 0
          )
      `;
      return rows.map((row) => row.id);
    }

    const rows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT w.id
      FROM workflows w
      LEFT JOIN domains d ON d.id = w.domain_id
      WHERE COALESCE(jsonb_array_length(COALESCE(w.bravo_department_ids, '[]'::jsonb)), 0) = 0
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(COALESCE(w.bravo_department_ids, '[]'::jsonb)) elem
          WHERE elem::int = ANY(${userBravoIds}::int[])
        )
        OR (
          COALESCE(jsonb_array_length(COALESCE(w.bravo_department_ids, '[]'::jsonb)), 0) = 0
          AND w.domain_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(COALESCE(d.bravo_department_ids, '[]'::jsonb)) elem
            WHERE elem::int = ANY(${userBravoIds}::int[])
          )
        )
    `;
    return rows.map((row) => row.id);
  }

  private applyScopedWorkflowIdsToWhere(
    where: Record<string, unknown>,
    scopedIds: number[],
  ) {
    const scopeWhere = { id: { in: scopedIds.length > 0 ? scopedIds : [-1] } };
    if (where.AND && Array.isArray(where.AND)) {
      where.AND.push(scopeWhere);
      return;
    }
    if (where.OR) {
      where.AND = [{ OR: where.OR }, scopeWhere];
      delete where.OR;
      return;
    }
    Object.assign(where, scopeWhere);
  }

  private async buildWorkflowBravoPayload(dto: CreateWorkflowDto) {
    const bravoDepartmentIds = this.normalizeBravoDepartmentIds(
      dto.bravoDepartmentIds,
    );
    const bravoDepartmentNames =
      await this.resolveBravoDepartmentNames(bravoDepartmentIds);
    return {
      bravoDepartmentIds,
      bravoDepartmentNames,
      DomainId: null,
    };
  }

  private async validateStepAssignees(steps: CreateWorkflowDto['steps']) {
    const roleIds = new Set<number>();
    for (const step of steps) {
      if (step.assigneeType === 'role' && step.assigneeId)
        roleIds.add(step.assigneeId);
      for (const a of step.assignees ?? []) {
        if (a.assigneeType === 'role' && a.assigneeId)
          roleIds.add(a.assigneeId);
      }
    }

    // Protection: Basic check for presence of required IDs
    const requireIdFor = new Set(['role', 'user', 'position', 'department_head']);
    for (const step of steps) {
      if (requireIdFor.has(step.assigneeType) && !step.assigneeId) {
        throw new BadRequestException(
          `Bước "${step.stepName}": Vui lòng chọn người thực hiện chính trước khi lưu.`,
        );
      }
      for (const a of step.assignees ?? []) {
        if (requireIdFor.has(a.assigneeType) && !a.assigneeId) {
          throw new BadRequestException(
            `Bước "${step.stepName}" (người ký #${a.signOrder}): Vui lòng chọn người/vai trò cụ thể trước khi lưu.`,
          );
        }
      }
    }

    // Map role IDs to their permissions for dynamic check
    const rolePermsMap = new Map<number, Set<string>>();
    const roleNamesMap = new Map<number, string>();
    if (roleIds.size > 0) {
      const dbRoles = await this.prisma.role.findMany({
        where: { id: { in: [...roleIds] } },
        select: {
          id: true,
          name: true,
          RolePermissions: {
            select: { Permission: { select: { code: true } } },
          },
        },
      });
      dbRoles.forEach((r) => {
        roleNamesMap.set(r.id, r.name);
        rolePermsMap.set(
          r.id,
          new Set(r.RolePermissions.map((rp) => rp.Permission.code)),
        );
      });
    }

    const check = (action: string, aType: string, aId?: number | null) => {
      const requiredPerm = PERMISSION_ACTION_MAP[action];
      if (!requiredPerm || aType !== 'role' || !aId) return null;

      const perms = rolePermsMap.get(aId);
      if (perms && !perms.has(requiredPerm)) {
        const roleName = roleNamesMap.get(aId) || `#${aId}`;
        let permLabel = 'Duyệt văn bản';
        if (requiredPerm === 'DOC_SIGN') permLabel = 'Ký văn bản';
        if (requiredPerm === 'DOC_PUBLISH') permLabel = 'Ban hành văn bản';

        return `Vai trò "${roleName}" chưa được cấp quyền ${permLabel}. Vui lòng kiểm tra lại Ma trận quyền.`;
      }
      return null;
    };

    for (const step of steps) {
      const err = check(step.actionType, step.assigneeType, step.assigneeId);
      if (err) throw new BadRequestException(`Bước "${step.stepName}": ${err}`);
      for (const a of step.assignees ?? []) {
        const subErr = check(step.actionType, a.assigneeType, a.assigneeId);
        if (subErr)
          throw new BadRequestException(
            `Bước "${step.stepName}" (người ký #${a.signOrder}): ${subErr}`,
          );
      }
    }
  }

  async findAll(
    currentUser: JwtUser,
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      documentTypeId?: string;
      scoped?: boolean;
    },
  ) {
    const page = Number(query?.page) || 1;
    const limit = Number(query?.limit) || 10;
    const skip = (page - 1) * limit;
    const search = query?.search?.trim();
    const status = String(query?.status ?? '')
      .trim()
      .toLowerCase();
    const documentTypeId = query?.documentTypeId
      ? Number(query.documentTypeId)
      : NaN;

    // Admin cần thấy cả nháp / ngừng để tiếp tục chỉnh sửa; màn hình chọn luồng khi lập văn bản sẽ lọc `active` ở FE.
    const where: Record<string, unknown> = {};
    if (currentUser.branchId) {
      where.OR = [{ branchId: currentUser.branchId }, { branchId: null }];
    }

    if (search) {
      const searchWhere = {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
        ],
      };
      if (where.OR) {
        where.AND = [{ OR: where.OR }, searchWhere];
        delete where.OR;
      } else {
        Object.assign(where, searchWhere);
      }
    }

    if (['draft', 'active', 'inactive'].includes(status)) {
      where.status = status;
    }

    if (!Number.isNaN(documentTypeId) && documentTypeId > 0) {
      where.documentTypeId = documentTypeId;
    }

    if (query?.scoped !== false) {
      const userBravoIds = await this.getUserBravoDepartmentIds(currentUser.sub);
      const scopedIds = await this.findScopedWorkflowIds(userBravoIds);
      this.applyScopedWorkflowIdsToWhere(where, scopedIds);
    }

    const [workflows, total] = await Promise.all([
      this.prisma.workflow.findMany({
        where,
        include: {
          WorkflowSteps: { where: { stepOrder: { gt: 0 } }, ...STEP_INCLUDE },
          _count: { select: { Documents: true } },
          Domain: true,
          Creator: { select: { id: true, fullName: true, username: true } },
        },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.workflow.count({ where }),
    ]);

    const enriched = await Promise.all(
      workflows.map((workflow) => this.enrichWorkflow(workflow)),
    );

    return {
      message: 'Lấy danh sách luồng trình ký thành công',
      data: enriched,
      metadata: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: number) {
    const wf = await this.prisma.workflow.findUnique({
      where: { id },
      include: {
        WorkflowSteps: { where: { stepOrder: { gt: 0 } }, ...STEP_INCLUDE },
        Creator: { select: { id: true, fullName: true } },
        Domain: true,
      },
    });
    if (!wf) throw new NotFoundException('Luồng trình ký không tồn tại');
    return {
      message: 'Lấy thông tin luồng trình ký thành công',
      data: await this.enrichWorkflow(wf),
    };
  }

  async create(dto: CreateWorkflowDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    const code = String(dto.code ?? '')
      .trim()
      .toUpperCase();

    if (!code) {
      throw new BadRequestException('Mã luồng không được để trống');
    }
    if (code.length > 20) {
      throw new BadRequestException(
        'Mã luồng tối đa 20 ký tự. Vui lòng rút gọn mã quy trình.',
      );
    }

    const existing = await this.prisma.workflow.findFirst({
      where: { branchId, code },
    });
    if (existing)
      throw new BadRequestException(`Mã luồng '${code}' đã tồn tại`);

    if (!dto.steps || dto.steps.length === 0) {
      throw new BadRequestException('Luồng trình ký phải có ít nhất 1 bước');
    }

    await this.validateStepAssignees(dto.steps);

    const bravoPayload = await this.buildWorkflowBravoPayload(dto);

    const workflow = await this.prisma.workflow.create({
      data: {
        branchId,
        name: dto.name,
        code,
        description: dto.description,
        documentTypeId: dto.documentTypeId,
        ...bravoPayload,
        status: (dto.status as any) ?? 'draft',
        createdBy: currentUser.sub,
        WorkflowSteps: {
          create: dto.steps.map((step) => ({
            stepOrder: step.stepOrder,
            stepName: step.stepName,
            actionType: step.actionType,
            assigneeType: step.assigneeType,
            assigneeId: step.assigneeId,
            deadlineHours: step.deadlineHours,
            allowDelegate: step.allowDelegate ?? false,
            sendBackToStep: step.sendBackToStep,
            conditions: step.conditions,
            ...(step.assignees?.length
              ? {
                  Assignees: {
                    create: step.assignees.map((a) => ({
                      signOrder: a.signOrder,
                      assigneeType: a.assigneeType,
                      assigneeId: a.assigneeId,
                      deadlineHours: a.deadlineHours,
                      allowDelegate: a.allowDelegate ?? false,
                    })),
                  },
                }
              : {}),
          })),
        },
      },
      include: {
        WorkflowSteps: { ...STEP_INCLUDE },
      },
    });
    return { message: 'Tạo luồng trình ký thành công', data: workflow };
  }

  async update(id: number, dto: CreateWorkflowDto, currentUser: JwtUser) {
    const code = String(dto.code ?? '')
      .trim()
      .toUpperCase();
    if (!code) {
      throw new BadRequestException('Mã luồng không được để trống');
    }
    if (code.length > 20) {
      throw new BadRequestException(
        'Mã luồng tối đa 20 ký tự. Vui lòng rút gọn mã quy trình.',
      );
    }

    const wf = await this.prisma.workflow.findUnique({
      where: { id },
      include: { WorkflowSteps: true },
    });
    if (!wf) throw new NotFoundException('Luồng trình ký không tồn tại');

    if (!dto.steps || dto.steps.length === 0) {
      throw new BadRequestException('Luồng trình ký phải có ít nhất 1 bước');
    }

    await this.validateStepAssignees(dto.steps);

    const inProgressDocs = await this.prisma.document.count({
      where: {
        workflowId: id,
        status: { in: ['reviewing', 'signing', 'publishing'] },
        deletedAt: null,
      },
    });
    if (inProgressDocs > 0) {
      throw new BadRequestException(
        `Không thể cập nhật các bước vì có ${inProgressDocs} văn bản đang trong quá trình xử lý`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const oldStepIds = wf.WorkflowSteps.map((s) => s.id);

      const refs = await tx.docApproval.findMany({
        where: { stepId: { in: oldStepIds } },
        select: { stepId: true },
        distinct: ['stepId'],
      });
      const referencedIds = new Set(refs.map((r) => r.stepId));

      const deletableIds = oldStepIds.filter((sid) => !referencedIds.has(sid));
      if (deletableIds.length > 0) {
        await tx.workflowStep.deleteMany({
          where: { id: { in: deletableIds } },
        });
      }

      let neg = -1;
      for (const refId of referencedIds) {
        await tx.workflowStep.update({
          where: { id: refId },
          data: { stepOrder: neg-- },
        });
      }

      const bravoPayload = await this.buildWorkflowBravoPayload(dto);

      return tx.workflow.update({
        where: { id },
        data: {
          name: dto.name,
          code,
          description: dto.description,
          documentTypeId: dto.documentTypeId,
          ...bravoPayload,
          ...(dto.status ? { status: dto.status as any } : {}),
          version: { increment: 1 },
          WorkflowSteps: {
            create: dto.steps.map((step) => ({
              stepOrder: step.stepOrder,
              stepName: step.stepName,
              actionType: step.actionType,
              assigneeType: step.assigneeType,
              assigneeId: step.assigneeId,
              deadlineHours: step.deadlineHours,
              allowDelegate: step.allowDelegate ?? false,
              sendBackToStep: step.sendBackToStep,
              conditions: step.conditions,
              ...(step.assignees?.length
                ? {
                    Assignees: {
                      create: step.assignees.map((a) => ({
                        signOrder: a.signOrder,
                        assigneeType: a.assigneeType,
                        assigneeId: a.assigneeId,
                        deadlineHours: a.deadlineHours,
                        allowDelegate: a.allowDelegate ?? false,
                      })),
                    },
                  }
                : {}),
            })),
          },
        },
        include: {
          WorkflowSteps: {
            where: { stepOrder: { gt: 0 } },
            ...STEP_INCLUDE,
          },
        },
      });
    });

    return { message: 'Cập nhật luồng trình ký thành công', data: updated };
  }

  /**
   * Nhân bản luồng riêng cho một văn bản (trình ký).
   * Không cập nhật mẫu gốc — tránh lỗi "có văn bản đang xử lý".
   */
  async cloneForDocument(
    sourceWorkflowId: number,
    steps: CreateWorkflowDto['steps'],
    currentUser: JwtUser,
    label?: string,
  ) {
    const source = await this.prisma.workflow.findUnique({
      where: { id: sourceWorkflowId },
    });
    if (!source) throw new NotFoundException('Luồng trình ký không tồn tại');

    if (!steps?.length) {
      throw new BadRequestException('Luồng trình ký phải có ít nhất 1 bước');
    }

    await this.validateStepAssignees(steps);

    const branchId = currentUser.branchId;
    const stamp = Date.now().toString(36).toUpperCase().slice(-5);
    let code = `D${source.id}${stamp}`
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 20);

    for (let attempt = 0; attempt < 8; attempt++) {
      const exists = await this.prisma.workflow.findFirst({
        where: { branchId, code },
      });
      if (!exists) break;
      code = `D${source.id}${Math.random().toString(36).slice(2, 7)}`
        .toUpperCase()
        .slice(0, 20);
    }

    const suffix = label?.trim() ? label.trim().slice(0, 60) : 'riêng VB';
    const name = `${source.name} · ${suffix}`.slice(0, 200);

    const workflow = await this.prisma.workflow.create({
      data: {
        branchId,
        name,
        code,
        description: '[document-instance]',
        documentTypeId: source.documentTypeId,
        DomainId: null,
        bravoDepartmentIds: source.bravoDepartmentIds ?? [],
        bravoDepartmentNames: source.bravoDepartmentNames ?? [],
        status: 'inactive',
        createdBy: currentUser.sub,
        WorkflowSteps: {
          create: steps.map((step) => ({
            stepOrder: step.stepOrder,
            stepName: step.stepName,
            actionType: step.actionType,
            assigneeType: step.assigneeType,
            assigneeId: step.assigneeId,
            deadlineHours: step.deadlineHours,
            allowDelegate: step.allowDelegate ?? false,
            sendBackToStep: step.sendBackToStep,
            conditions: step.conditions,
            ...(step.assignees?.length
              ? {
                  Assignees: {
                    create: step.assignees.map((a) => ({
                      signOrder: a.signOrder,
                      assigneeType: a.assigneeType,
                      assigneeId: a.assigneeId,
                      deadlineHours: a.deadlineHours,
                      allowDelegate: a.allowDelegate ?? false,
                    })),
                  },
                }
              : {}),
          })),
        },
      },
      include: {
        WorkflowSteps: { where: { stepOrder: { gt: 0 } }, ...STEP_INCLUDE },
      },
    });

    return {
      message: 'Tạo luồng riêng cho văn bản thành công',
      data: workflow,
    };
  }

  async remove(id: number) {
    const wf = await this.prisma.workflow.findUnique({
      where: { id },
      include: {
        _count: { select: { Documents: true, DefaultDocumentType: true } },
      },
    });

    if (!wf) throw new NotFoundException('Luồng trình ký không tồn tại');

    // Mới: Chỉ cho phép xóa nếu trạng thái là draft hoặc inactive
    if (wf.status !== 'draft' && wf.status !== 'inactive') {
      throw new BadRequestException(
        'Chỉ có thể xóa quy trình ở trạng thái "Nháp" hoặc "Ngừng hoạt động"',
      );
    }

    if (wf._count.Documents > 0) {
      throw new BadRequestException(
        'Không thể xóa luồng đang được sử dụng bởi văn bản',
      );
    }

    if (wf._count.DefaultDocumentType > 0) {
      throw new BadRequestException(
        'Không thể xóa luồng đang được chọn làm mặc định cho loại văn bản',
      );
    }

    // Mới: Kiểm tra ràng buộc bước quy trình trong doc_approvals (triệt để tránh ConnectorError)
    const workflowSteps = await this.prisma.workflowStep.findMany({
      where: { workflowId: id },
      select: { id: true },
    });
    const stepIds = workflowSteps.map((s) => s.id);

    if (stepIds.length > 0) {
      const usedInApprovals = await this.prisma.docApproval.count({
        where: { stepId: { in: stepIds } },
      });
      if (usedInApprovals > 0) {
        throw new BadRequestException(
          `Không thể xóa quy trình vì bước tương ứng đang được dùng trong ${usedInApprovals} bản ghi phê duyệt lịch sử.`,
        );
      }
    }

    try {
      await this.prisma.workflow.delete({ where: { id } });
      return { message: 'Xóa luồng trình ký thành công', data: null };
    } catch (error) {
      console.error(`[WorkflowsService] delete id=${id} failed:`, error);
      throw new BadRequestException(
        'Lỗi hệ thống khi xóa quy trình. Vui lòng liên hệ quản trị viên.',
      );
    }
  }
}
