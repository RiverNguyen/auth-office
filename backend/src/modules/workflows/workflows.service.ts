import { containsIns } from '../../utils/prisma-db.util';
import { jsonInput, parseJsonValue } from '../../utils/prisma-json.util';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { DepartmentsService } from '../departments/departments.service';
import { Prisma } from '@prisma/client';
import { BravoEmployeeService } from '../sync/bravo-employee.service';
import { SupplierUsersRepository } from '../sync/supplier-users.repository';
import { findUsersByPositionId } from '../../utils/user-org.util';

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

const PERMISSION_LABEL: Record<string, string> = {
  DOC_APPROVE: 'Duyệt văn bản',
  DOC_SIGN: 'Ký văn bản',
  DOC_PUBLISH: 'Ban hành văn bản',
};

const DOCUMENT_INSTANCE_DESCRIPTION = '[document-instance]';
const DOCUMENT_INSTANCE_DISPLAY_DESCRIPTION =
  'Luồng riêng được tạo tự động cho một văn bản';

@Injectable()
export class WorkflowsService {
  constructor(
    private prisma: PrismaService,
    private readonly departments: DepartmentsService,
    private readonly bravoEmployees: BravoEmployeeService,
    private readonly supplierUsers: SupplierUsersRepository,
  ) {}

  private normalizeBravoDepartmentIds(value: unknown): number[] {
    const source = parseJsonValue<unknown[]>(value, []);
    if (!Array.isArray(source)) return [];
    return Array.from(
      new Set(
        source
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );
  }

  private normalizeBravoDepartmentNames(value: unknown): string[] {
    const source = parseJsonValue<unknown[]>(value, []);
    if (!Array.isArray(source)) return [];
    return source.map((name) => String(name).trim()).filter(Boolean);
  }

  private getEffectiveBravoDepartmentIds(workflow: {
    bravoDepartmentIds?: unknown;
    Domain?: { bravoDepartmentIds?: unknown } | null;
  }): number[] {
    const direct = this.normalizeBravoDepartmentIds(
      workflow.bravoDepartmentIds,
    );
    if (direct.length > 0) return direct;
    return this.normalizeBravoDepartmentIds(
      workflow.Domain?.bravoDepartmentIds,
    );
  }

  private async resolveBravoDepartmentNames(ids: number[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const names = await Promise.all(
      ids.map((id) => this.departments.resolveBravoDepartmentName(id)),
    );
    return names.map(
      (name, index) => name?.trim() || `Phòng ban #${ids[index]}`,
    );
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

    const createdByUsername =
      typeof (workflow as Record<string, unknown>).createdByUsername ===
      'string'
        ? String(
            (workflow as Record<string, unknown>).createdByUsername,
          ).trim()
        : '';
    let Creator: { username: string; fullName: string } | null = null;
    if (createdByUsername) {
      const [supplier, bravoContacts] = await Promise.all([
        this.supplierUsers.findByUsername(createdByUsername),
        this.bravoEmployees.findContactsByUsernames([createdByUsername]),
      ]);
      const bravoName = bravoContacts
        .get(createdByUsername.toLowerCase())
        ?.fullName?.trim();
      Creator = {
        username: createdByUsername,
        fullName:
          bravoName ||
          supplier?.fullName?.trim() ||
          createdByUsername,
      };
    }

    return {
      ...workflow,
      bravoDepartmentIds,
      bravoDepartmentNames,
      Creator,
    };
  }

  private async getUserBravoDepartmentIds(username: string): Promise<number[]> {
    const normalized = username?.trim();
    if (!normalized) return [];

    const supplier = await this.supplierUsers.findByUsername(normalized);
    if (supplier?.deptId != null && Number(supplier.deptId) > 0) {
      return [Number(supplier.deptId)];
    }

    if (this.bravoEmployees.isConfigured()) {
      const org = await this.bravoEmployees.findOrgByUsernameOrEmail(
        normalized,
        supplier?.email,
      );
      if (org?.departmentId != null && Number(org.departmentId) > 0) {
        return [Number(org.departmentId)];
      }
    }

    return [];
  }

  /** Luồng áp dụng cho user theo phòng ban Bravo (rỗng = dùng chung; cha bao gồm con). */
  private async findScopedWorkflowIds(
    userBravoIds: number[],
  ): Promise<number[]> {
    const workflows = await this.prisma.workflow.findMany({
      select: {
        id: true,
        bravoDepartmentIds: true,
        DomainId: true,
        Domain: { select: { bravoDepartmentIds: true } },
      },
    });

    const matched: number[] = [];
    for (const workflow of workflows) {
      const workflowIds = this.normalizeBravoDepartmentIds(
        workflow.bravoDepartmentIds,
      );
      const domainIds = workflow.Domain
        ? this.normalizeBravoDepartmentIds(workflow.Domain.bravoDepartmentIds)
        : [];
      const effectiveIds = workflowIds.length > 0 ? workflowIds : domainIds;

      if (userBravoIds.length === 0) {
        if (
          effectiveIds.length === 0 &&
          (workflow.DomainId == null || domainIds.length === 0)
        ) {
          matched.push(workflow.id);
        }
        continue;
      }

      if (effectiveIds.length === 0) {
        matched.push(workflow.id);
        continue;
      }

      const expandedIds =
        await this.departments.expandBravoDepartmentIdsWithDescendants(
          effectiveIds,
        );
      if (userBravoIds.some((id) => expandedIds.includes(id))) {
        matched.push(workflow.id);
      }
    }

    return matched;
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

  private appendAndWhere(
    where: Record<string, unknown>,
    condition: Record<string, unknown>,
  ) {
    if (where.AND && Array.isArray(where.AND)) {
      where.AND.push(condition);
      return;
    }
    if (where.OR) {
      where.AND = [{ OR: where.OR }, condition];
      delete where.OR;
      return;
    }
    Object.assign(where, condition);
  }

  private async generateWorkflowCode(branchId: number): Promise<string> {
    const prefix = 'WF';
    const count = await this.prisma.workflow.count({ where: { branchId } });
    let seq = count + 1;
    let code: string;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      code = `${prefix}${String(seq).padStart(4, '0')}`;
      const exists = await this.prisma.workflow.findFirst({
        where: { branchId, code },
      });
      if (!exists) break;
      seq++;
    }
    return code;
  }

  private assertWorkflowOwner(
    workflow: { createdByUsername: string | null },
    currentUser: JwtUser,
  ) {
    if (workflow.createdByUsername !== currentUser.sub) {
      throw new ForbiddenException(
        'Chỉ người tạo luồng trình ký mới được phép chỉnh sửa hoặc xóa',
      );
    }
  }

  private async buildWorkflowBravoPayload(
    dto: CreateWorkflowDto,
    fallbackUsername?: string,
  ) {
    let bravoDepartmentIds = this.normalizeBravoDepartmentIds(
      dto.bravoDepartmentIds,
    );
    if (bravoDepartmentIds.length === 0 && fallbackUsername) {
      bravoDepartmentIds =
        await this.getUserBravoDepartmentIds(fallbackUsername);
    }
    const bravoDepartmentNames =
      await this.resolveBravoDepartmentNames(bravoDepartmentIds);
    return {
      bravoDepartmentIds: jsonInput(bravoDepartmentIds),
      bravoDepartmentNames: jsonInput(bravoDepartmentNames),
      DomainId: null,
    };
  }

  private async validateStepAssignees(
    steps: CreateWorkflowDto['steps'],
    branchId?: number | null,
  ) {
    const roleIds = new Set<string>();
    const usernames = new Set<string>();
    const positionIds = new Set<string>();
    for (const step of steps) {
      if (step.assigneeType === 'role' && step.assigneeId)
        roleIds.add(step.assigneeId);
      if (step.assigneeType === 'user' && step.assigneeId)
        usernames.add(step.assigneeId);
      if (step.assigneeType === 'position' && step.assigneeId)
        positionIds.add(step.assigneeId);
      for (const a of step.assignees ?? []) {
        if (a.assigneeType === 'role' && a.assigneeId)
          roleIds.add(a.assigneeId);
        if (a.assigneeType === 'user' && a.assigneeId)
          usernames.add(a.assigneeId);
        if (a.assigneeType === 'position' && a.assigneeId)
          positionIds.add(a.assigneeId);
      }
    }

    // Protection: Basic check for presence of required IDs
    const requireIdFor = new Set([
      'role',
      'user',
      'position',
      'department_head',
    ]);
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

    // Map role/user/position IDs to their permissions for dynamic check.
    const rolePermsMap = new Map<number, Set<string>>();
    const roleNamesMap = new Map<number, string>();
    if (roleIds.size > 0) {
      const dbRoles = await this.prisma.role.findMany({
        where: { id: { in: [...roleIds].map(Number) } },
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

    const userPermsMap = new Map<string, Set<string>>();
    const userNamesMap = new Map<string, string>();
    if (usernames.size > 0) {
      const dbUsers = await this.prisma.userRole.findMany({
        where: { username: { in: [...usernames] }, status: 'active' },
        select: {
          username: true,
          Role: {
            select: {
              RolePermissions: {
                select: { Permission: { select: { code: true } } },
              },
            },
          },
        },
      });
      dbUsers.forEach((u) => {
        userNamesMap.set(u.username, u.username);
        userPermsMap.set(
          u.username,
          new Set(
            u.Role?.RolePermissions.map((rp) => rp.Permission.code) ?? [],
          ),
        );
      });
    }

    const positionNamesMap = new Map<number, string>();
    const positionUsersMap = new Map<
      number,
      Array<{ username: string; fullName: string; permissions: Set<string> }>
    >();
    if (positionIds.size > 0) {
      const numericPositionIds = [...positionIds].map(Number);
      const dbPositions = await this.prisma.position.findMany({
        where: { id: { in: numericPositionIds } },
        select: { id: true, name: true, code: true },
      });

      dbPositions.forEach((p) => {
        positionNamesMap.set(p.id, p.code ? `${p.code} - ${p.name}` : p.name);
      });

      const byPosition = await findUsersByPositionId(
        this.prisma,
        this.bravoEmployees,
        { positionIds: numericPositionIds },
      );
      for (const [id, users] of byPosition) {
        positionUsersMap.set(id, users);
      }
    }

    const check = (action: string, aType: string, aId?: string | null) => {
      const requiredPerm = PERMISSION_ACTION_MAP[action];
      if (!requiredPerm || !aId) return null;
      const permLabel = PERMISSION_LABEL[requiredPerm] ?? requiredPerm;

      if (aType === 'role') {
        const roleId = Number(aId);
        const perms = rolePermsMap.get(roleId);
        if (!perms || perms.has(requiredPerm)) return null;
        const roleName = roleNamesMap.get(roleId) || `#${aId}`;
        return `Vai trò "${roleName}" chưa được cấp quyền ${permLabel}. Vui lòng kiểm tra lại Ma trận quyền.`;
      }

      if (aType === 'user') {
        const perms = userPermsMap.get(aId);
        if (!perms)
          return `Người dùng "${aId}" không tồn tại hoặc không hoạt động.`;
        if (perms.has(requiredPerm)) return null;
        const userName = userNamesMap.get(aId) || aId;
        return `Người dùng "${userName}" chưa được cấp quyền ${permLabel}. Vui lòng kiểm tra lại Ma trận quyền.`;
      }

      if (aType === 'position') {
        const positionId = Number(aId);
        const users = positionUsersMap.get(positionId) ?? [];
        if (users.length === 0) return null;
        const hasEligibleUser = users.some((u) =>
          u.permissions.has(requiredPerm),
        );
        if (hasEligibleUser) return null;
        const positionName = positionNamesMap.get(positionId) || `#${aId}`;
        return `Chức danh "${positionName}" chưa có người dùng nào được cấp quyền ${permLabel}. Vui lòng kiểm tra lại Ma trận quyền hoặc chọn chức danh khác.`;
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

  private validateRequiredFirstStep(steps: CreateWorkflowDto['steps']) {
    const firstStep = [...steps].sort((a, b) => a.stepOrder - b.stepOrder)[0];
    if (
      !firstStep ||
      firstStep.stepOrder !== 1 ||
      firstStep.actionType !== 'submit' ||
      firstStep.stepName !== 'Trình ký văn bản'
    ) {
      throw new BadRequestException(
        'Bước 1 phải là "Trình ký văn bản" và không thể thay đổi.',
      );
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
        OR: [{ name: containsIns(search) }, { code: containsIns(search) }],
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
      this.appendAndWhere(where, {
        OR: [
          { documentTypeId },
          { documentTypeId: null, documentTypeIds: { isEmpty: true } },
          { documentTypeIds: { has: documentTypeId } },
        ],
      });
    }

    if (query?.scoped !== false) {
      const userBravoIds = await this.getUserBravoDepartmentIds(
        currentUser.sub,
      );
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
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.workflow.count({ where }),
    ]);

    const enrichedBase = await Promise.all(
      workflows.map((workflow) => this.enrichWorkflow(workflow)),
    );

    // Batch hydrate Creator từ Bravo (tránh N+1 + fallback username khi Supplier thiếu tên)
    const creatorUsernames = Array.from(
      new Set(
        enrichedBase
          .map((w) => String(w.createdByUsername ?? '').trim())
          .filter(Boolean),
      ),
    );
    const bravoContacts =
      creatorUsernames.length > 0
        ? await this.bravoEmployees.findContactsByUsernames(creatorUsernames)
        : new Map();
    const enriched = enrichedBase.map((workflow) => {
      const username = String(workflow.createdByUsername ?? '').trim();
      if (!username) return { ...workflow, Creator: null };
      const bravoName = bravoContacts.get(username.toLowerCase())?.fullName?.trim();
      const existingName = workflow.Creator?.fullName?.trim();
      const fullName =
        bravoName ||
        (existingName && existingName.toLowerCase() !== username.toLowerCase()
          ? existingName
          : null) ||
        username;
      return {
        ...workflow,
        Creator: { username, fullName },
      };
    });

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
    if (branchId == null) {
      throw new BadRequestException('Thiếu thông tin chi nhánh của người dùng');
    }
    let code = String(dto.code ?? '')
      .trim()
      .toUpperCase();

    if (!code) {
      code = await this.generateWorkflowCode(branchId);
    } else {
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
    }

    if (!dto.steps || dto.steps.length === 0) {
      throw new BadRequestException('Luồng trình ký phải có ít nhất 1 bước');
    }

    this.validateRequiredFirstStep(dto.steps);
    await this.validateStepAssignees(dto.steps, branchId);

    const documentTypeIds = [...new Set((dto.documentTypeIds ?? []).filter((id) => id > 0))];
    const bravoPayload = await this.buildWorkflowBravoPayload(
      dto,
      currentUser.sub,
    );

    const workflow = await this.prisma.workflow.create({
      data: {
        branchId,
        name: dto.name,
        code,
        description: dto.description,
        documentTypeId: documentTypeIds[0] ?? dto.documentTypeId ?? null,
        documentTypeIds,
        ...bravoPayload,
        status: (dto.status as any) ?? 'draft',
        createdByUsername: currentUser.sub,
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
            conditions: jsonInput(step.conditions ?? null),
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
    const wf = await this.prisma.workflow.findUnique({
      where: { id },
      include: { WorkflowSteps: true },
    });
    if (!wf) throw new NotFoundException('Luồng trình ký không tồn tại');
    this.assertWorkflowOwner(wf, currentUser);

    let code = String(dto.code ?? '')
      .trim()
      .toUpperCase();
    if (!code) {
      code = wf.code;
    } else {
      if (code.length > 20) {
        throw new BadRequestException(
          'Mã luồng tối đa 20 ký tự. Vui lòng rút gọn mã quy trình.',
        );
      }
    }

    if (!dto.steps || dto.steps.length === 0) {
      throw new BadRequestException('Luồng trình ký phải có ít nhất 1 bước');
    }

    this.validateRequiredFirstStep(dto.steps);
    await this.validateStepAssignees(dto.steps, currentUser.branchId);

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

      const referencedStepIds = [...referencedIds];
      if (referencedStepIds.length > 0) {
        const parkingCases = Prisma.join(
          referencedStepIds.map(
            (refId, index) =>
              Prisma.sql`WHEN id = ${refId} THEN ${-30000 + index}`,
          ),
          ' ',
        );
        await tx.$executeRaw(
          Prisma.sql`
            UPDATE workflow_steps
            SET step_order = CASE ${parkingCases} END
            WHERE id IN (${Prisma.join(referencedStepIds)})
          `,
        );
      }

      const documentTypeIds = [...new Set((dto.documentTypeIds ?? []).filter((id) => id > 0))];
      const bravoPayload = await this.buildWorkflowBravoPayload(dto);

      return tx.workflow.update({
        where: { id },
        data: {
          name: dto.name,
          code,
          description: dto.description,
          documentTypeId: documentTypeIds[0] ?? dto.documentTypeId ?? null,
          documentTypeIds,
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
              conditions: jsonInput(step.conditions ?? null),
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

    await this.validateStepAssignees(steps, currentUser.branchId);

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
        description: DOCUMENT_INSTANCE_DISPLAY_DESCRIPTION,
        documentTypeId: source.documentTypeId,
        documentTypeIds: source.documentTypeIds,
        DomainId: null,
        bravoDepartmentIds: jsonInput(source.bravoDepartmentIds ?? []),
        bravoDepartmentNames: jsonInput(source.bravoDepartmentNames ?? []),
        status: 'inactive',
        createdByUsername: currentUser.sub,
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
            conditions: jsonInput(step.conditions ?? null),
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

  /** Nhân bản mẫu luồng trong màn quản trị, giữ nguyên toàn bộ bước/phân công. */
  async clone(id: number, currentUser: JwtUser) {
    const source = await this.prisma.workflow.findUnique({
      where: { id },
      include: {
        WorkflowSteps: {
          where: { stepOrder: { gt: 0 } },
          orderBy: { stepOrder: 'asc' },
          include: { Assignees: { orderBy: { signOrder: 'asc' } } },
        },
      },
    });
    if (!source) throw new NotFoundException('Luồng trình ký không tồn tại');
    if (currentUser.branchId == null) {
      throw new BadRequestException('Thiếu thông tin chi nhánh của người dùng');
    }

    const code = await this.generateWorkflowCode(currentUser.branchId);
    const workflow = await this.prisma.workflow.create({
      data: {
        branchId: currentUser.branchId,
        name: `${source.name} (sao chép)`.slice(0, 200),
        code,
        description: source.description,
        documentTypeId: source.documentTypeId,
        documentTypeIds: source.documentTypeIds,
        DomainId: source.DomainId,
        bravoDepartmentIds: jsonInput(source.bravoDepartmentIds ?? []),
        bravoDepartmentNames: jsonInput(source.bravoDepartmentNames ?? []),
        status: 'draft',
        createdByUsername: currentUser.sub,
        WorkflowSteps: {
          create: source.WorkflowSteps.map((step) => ({
            stepOrder: step.stepOrder,
            stepName: step.stepName,
            actionType: step.actionType,
            assigneeType: step.assigneeType,
            assigneeId: step.assigneeId,
            deadlineHours: step.deadlineHours,
            allowDelegate: step.allowDelegate,
            sendBackToStep: step.sendBackToStep,
            conditions: jsonInput(step.conditions ?? null),
            ...(step.Assignees.length
              ? {
                  Assignees: {
                    create: step.Assignees.map((assignee) => ({
                      signOrder: assignee.signOrder,
                      assigneeType: assignee.assigneeType,
                      assigneeId: assignee.assigneeId,
                      deadlineHours: assignee.deadlineHours,
                      allowDelegate: assignee.allowDelegate,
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

    return { message: 'Sao chép quy trình thành công', data: workflow };
  }

  async remove(id: number, currentUser: JwtUser) {
    const wf = await this.prisma.workflow.findUnique({
      where: { id },
      include: {
        _count: { select: { Documents: true, DefaultDocumentType: true } },
      },
    });

    if (!wf) throw new NotFoundException('Luồng trình ký không tồn tại');
    this.assertWorkflowOwner(wf, currentUser);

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

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeUnusedDocumentInstances() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const stale = await this.prisma.workflow.findMany({
      where: {
        description: {
          in: [
            DOCUMENT_INSTANCE_DESCRIPTION,
            DOCUMENT_INSTANCE_DISPLAY_DESCRIPTION,
          ],
        },
        status: 'inactive',
        createdAt: { lt: cutoff },
        Documents: { none: {} },
        DefaultDocumentType: { none: {} },
      },
      select: { id: true },
      take: 200,
    });

    if (stale.length === 0) return;
    const workflowIds = stale.map((w) => w.id);
    const steps = await this.prisma.workflowStep.findMany({
      where: { workflowId: { in: workflowIds } },
      select: { id: true },
    });
    const stepIds = steps.map((s) => s.id);

    await this.prisma.$transaction([
      ...(stepIds.length
        ? [
            this.prisma.workflowStepAssignee.deleteMany({
              where: { stepId: { in: stepIds } },
            }),
            this.prisma.workflowStep.deleteMany({
              where: { id: { in: stepIds } },
            }),
          ]
        : []),
      this.prisma.workflow.deleteMany({ where: { id: { in: workflowIds } } }),
    ]);
  }
}
