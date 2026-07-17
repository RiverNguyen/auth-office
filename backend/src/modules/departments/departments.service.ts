import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtUser } from '../../core/decorators/current-user.decorator';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpsertBravoDepartmentDto } from './dto/bravo-department.dto';
import { BravoDepartmentService } from '../sync/bravo-department.service';
import { resolveUserDepartmentId } from '../../utils/user-org.util';

@Injectable()
export class DepartmentsService {
  constructor(
    private prisma: PrismaService,
    private bravoDepartments: BravoDepartmentService,
  ) {}

  private validateManagerCompatibility(params: {
    deptType: string;
    roleCode?: string;
    deptName: string;
  }) {
    const { deptType, roleCode, deptName } = params;
    const rc = String(roleCode ?? '').toUpperCase();

    // Position is no longer on UserProfile (Supplier identity); role-only checks.
    // 1. Ban lãnh đạo (board): Lãnh đạo (ROLE_DIRECTOR)
    // 2. Khối/Phòng ban: Lãnh đạo (ROLE_DIRECTOR) hoặc Trưởng phòng (ROLE_MANAGER)

    if (deptType === 'board') {
      if (rc !== 'ROLE_DIRECTOR') {
        throw new BadRequestException(
          `Người đại diện của Ban lãnh đạo ("${deptName}") phải là Lãnh đạo.`,
        );
      }
      return;
    }

    const okRole = rc === 'ROLE_DIRECTOR' || rc === 'ROLE_MANAGER';

    if (!okRole) {
      throw new BadRequestException(
        `Người đại diện của "${deptName}" phải có vai trò Lãnh đạo hoặc Trưởng phòng.`,
      );
    }
  }

  private async validateManagerCandidate(params: {
    branchId: number;
    deptId?: number;
    deptName: string;
    deptType: string;
    managerUsername?: string;
    allowDepartmentSwap?: boolean;
  }) {
    const {
      branchId,
      deptId,
      deptName,
      deptType,
      managerUsername,
      allowDepartmentSwap = false,
    } = params;
    if (!managerUsername) return null;

    const user = await this.prisma.userRole.findFirst({
      where: { username: managerUsername, deletedAt: null, status: 'active' },
      include: {
        Role: { select: { code: true } },
      },
    });

    if (!user) {
      throw new BadRequestException(
        'Người đại diện được chọn không hợp lệ hoặc không hoạt động.',
      );
    }

    // Rule #4: tài khoản được chọn làm đại diện/trưởng phòng nên chưa thuộc phòng ban khác
    // (ngoại lệ: update nội bộ cùng phòng, hoặc swap trưởng phòng — rule #5)
    const userDeptId = await resolveUserDepartmentId(
      this.prisma,
      managerUsername,
    );
    const inOtherDepartment =
      typeof userDeptId === 'number' && userDeptId !== deptId;
    if (inOtherDepartment && !allowDepartmentSwap) {
      throw new BadRequestException(
        'Tài khoản được chọn đang thuộc phòng ban khác. Vui lòng chọn tài khoản chưa thuộc phòng ban.',
      );
    }

    this.validateManagerCompatibility({
      deptType,
      roleCode: user.Role?.code,
      deptName,
    });

    return { ...user, departmentId: userDeptId };
  }

  /** Distinct group members (+ optional manager) for a department. */
  private async countDepartmentEmployees(departmentId: number): Promise<number> {
    const usernames = new Set<string>();
    const members = await this.prisma.departmentGroupMember.findMany({
      where: { Group: { departmentId, status: 'active' } },
      select: { username: true },
    });
    for (const m of members) usernames.add(m.username);

    const dept = await this.prisma.department.findUnique({
      where: { id: departmentId },
      select: { managerUsername: true },
    });
    if (dept?.managerUsername) usernames.add(dept.managerUsername);

    return usernames.size;
  }

  async findAll(currentUser: JwtUser) {
    const where: any = { status: 'active' };
    if (currentUser.branchId) where.branchId = currentUser.branchId;

    const departments = await this.prisma.department.findMany({
      where,
      include: {
        Parent: { select: { id: true, name: true, code: true } },
        Children: {
          where: { status: 'active' },
          select: { id: true, name: true, code: true, sortOrder: true },
          orderBy: { sortOrder: 'asc' },
        },
        Domains: {
          include: {
            Domain: true,
          },
        },
        Groups: {
          where: { status: 'active' },
          select: {
            _count: { select: { Members: true } },
          },
        },
      },
      orderBy: [{ parentId: 'asc' }, { sortOrder: 'asc' }],
    });

    const data = departments.map((dept) => {
      const { Groups, ...rest } = dept;
      const memberCount = Groups.reduce(
        (sum, g) => sum + (g._count?.Members ?? 0),
        0,
      );
      return {
        ...rest,
        Manager: dept.managerUsername
          ? {
              username: dept.managerUsername,
              fullName: dept.managerUsername,
              avatarUrl: null as string | null,
            }
          : null,
        _count: { UserRoles: memberCount },
      };
    });

    return { message: 'Lấy danh sách phòng ban thành công', data };
  }

  async findBravoTree() {
    if (!this.bravoDepartments.isConfigured()) {
      throw new BadRequestException('Chưa cấu hình kết nối Bravo');
    }

    const { tree, total, groupCount, unitCount } =
      await this.bravoDepartments.getDepartmentTree();
    return {
      message: 'Lấy cây phòng ban Bravo thành công',
      data: tree,
      metadata: { total, groupCount, unitCount },
    };
  }

  async createBravoDepartment(dto: UpsertBravoDepartmentDto) {
    const data = await this.bravoDepartments.createDepartment(dto);
    return { message: 'Tạo phòng ban Bravo thành công', data };
  }

  async updateBravoDepartment(id: number, dto: UpsertBravoDepartmentDto) {
    const data = await this.bravoDepartments.updateDepartment(id, dto);
    return { message: 'Cập nhật phòng ban Bravo thành công', data };
  }

  async removeBravoDepartment(id: number) {
    await this.bravoDepartments.deactivateDepartment(id);
    return { message: 'Đã ngừng hoạt động phòng ban trên Bravo', data: null };
  }

  async resolveBravoDepartmentName(
    id: number | null | undefined,
  ): Promise<string | null> {
    if (!id || id <= 0) return null;
    if (!this.bravoDepartments.isConfigured()) return null;
    try {
      const row = await this.bravoDepartments.findById(id);
      return row?.Name?.trim() || null;
    } catch {
      return null;
    }
  }

  async findOne(id: number) {
    const dept = await this.prisma.department.findUnique({
      where: { id },
      include: {
        Parent: { select: { id: true, name: true } },
        Children: {
          where: { status: 'active' },
          orderBy: { sortOrder: 'asc' },
        },
        Domains: {
          include: {
            Domain: true,
          },
        },
        Groups: {
          where: { status: 'active' },
          include: {
            Members: {
              select: { username: true },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');

    const memberUsernames = new Map<string, true>();
    for (const g of dept.Groups) {
      for (const m of g.Members) memberUsernames.set(m.username, true);
    }
    if (dept.managerUsername) memberUsernames.set(dept.managerUsername, true);

    const { Groups, ...rest } = dept;
    const data = {
      ...rest,
      Manager: dept.managerUsername
        ? {
            username: dept.managerUsername,
            fullName: dept.managerUsername,
          }
        : null,
      // API compatibility: former UserRoles list (username only; no positionId)
      UserRoles: Array.from(memberUsernames.keys()).map((username) => ({
        username,
        fullName: username,
        positionId: null as number | null,
      })),
      Groups,
    };

    return { message: 'Lấy thông tin phòng ban thành công', data };
  }

  async create(dto: CreateDepartmentDto, currentUser: JwtUser) {
    const branchId = currentUser.branchId;
    if (!branchId)
      throw new BadRequestException('Không xác định được chi nhánh');

    const existing = await this.prisma.department.findFirst({
      where: { branchId, code: dto.code },
    });
    if (existing)
      throw new BadRequestException('Mã phòng ban đã tồn tại trong chi nhánh');

    const deptType = dto.type ?? 'department';
    await this.validateManagerCandidate({
      branchId,
      deptName: dto.name,
      deptType,
      managerUsername: dto.managerUsername,
      allowDepartmentSwap: false,
    });

    const dept = await this.prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: {
          branchId,
          name: dto.name,
          code: dto.code,
          parentId: dto.parentId,
          managerUsername: dto.managerUsername,
          description: dto.description,
          type: deptType,
          sortOrder: dto.sortOrder ?? 0,
          ...(dto.status && { status: dto.status }),
        },
      });

      // Thêm các lĩnh vực liên kết
      if (dto.domainIds && dto.domainIds.length > 0) {
        await (tx as any).departmentDomain.createMany({
          data: dto.domainIds.map((domainId) => ({
            departmentId: created.id,
            domainId,
          })),
        });
      }

      return created;
    });
    return { message: 'Tạo phòng ban thành công', data: dept };
  }

  async update(id: number, dto: CreateDepartmentDto) {
    const dept = await this.prisma.department.findUnique({ where: { id } });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');

    const nextType = dto.type ?? dept.type ?? 'department';
    const nextName = dto.name ?? dept.name;
    const nextManagerId = dto.managerUsername;

    const selectedManager = await this.validateManagerCandidate({
      branchId: dept.branchId,
      deptId: dept.id,
      deptName: nextName,
      deptType: nextType,
      managerUsername: nextManagerId,
      // Cho phép chuyển người đại diện/trưởng phòng từ đơn vị khác khi cập nhật.
      allowDepartmentSwap: true,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      // Manager swap: if incoming manager is already manager of another dept, clear that FK.
      // Membership lives on DepartmentGroupMember / managerUsername — not UserProfile.departmentId.
      if (
        nextType === 'department' &&
        nextManagerId &&
        selectedManager?.departmentId &&
        selectedManager.departmentId !== dept.id
      ) {
        const incomingFromDeptId = selectedManager.departmentId;

        await tx.department.updateMany({
          where: { id: incomingFromDeptId, managerUsername: nextManagerId },
          data: { managerUsername: null },
        });
      }

      const updatedDept = await tx.department.update({
        where: { id },
        data: {
          name: dto.name,
          code: dto.code,
          parentId: dto.parentId,
          managerUsername: dto.managerUsername,
          description: dto.description,
          ...(dto.type && { type: dto.type }),
          sortOrder: dto.sortOrder,
          ...(dto.status && { status: dto.status }),
        },
      });

      // Đồng bộ Lĩnh vực (Domains)
      if (dto.domainIds !== undefined) {
        await tx.departmentDomain.deleteMany({
          where: { departmentId: id },
        });

        if (dto.domainIds.length > 0) {
          await (tx as any).departmentDomain.createMany({
            data: dto.domainIds.map((domainId) => ({
              departmentId: id,
              domainId,
            })),
          });
        }
      }

      return updatedDept;
    });
    return { message: 'Cập nhật phòng ban thành công', data: updated };
  }

  async remove(id: number) {
    const dept = await this.prisma.department.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            Groups: true,
            Children: true,
            ReceivedDocuments: true,
          },
        },
      },
    });
    if (!dept) throw new NotFoundException('Phòng ban không tồn tại');

    if (dept.status === 'active') {
      const typeLabel =
        dept.type === 'board'
          ? 'Ban lãnh đạo'
          : dept.type === 'block'
            ? 'Khối'
            : 'Phòng ban';
      throw new BadRequestException(
        `${typeLabel} đang ở trạng thái "Hoạt động". Vui lòng chuyển sang "Ngừng hoạt động" trước khi xóa.`,
      );
    }

    const employeeCount = await this.countDepartmentEmployees(id);
    if (employeeCount > 0) {
      throw new BadRequestException(
        `Phòng ban còn ${employeeCount} nhân viên, không thể xóa. Vui lòng chuyển hết nhân viên sang đơn vị khác trước.`,
      );
    }
    if ((dept._count?.Children ?? 0) > 0) {
      throw new BadRequestException(
        `Phòng ban còn ${dept._count?.Children ?? 0} phòng ban con, không thể xóa`,
      );
    }
    if ((dept._count?.ReceivedDocuments ?? 0) > 0) {
      throw new BadRequestException(
        'Phòng ban đang được chọn làm “Nơi nhận” trong văn bản, không thể xóa',
      );
    }

    await this.prisma.department.delete({ where: { id } });
    return { message: 'Xóa phòng ban thành công', data: null };
  }

  private removeVietnameseDiacritics(input: string): string {
    return input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D');
  }

  /** Mã PB dùng trong số ký hiệu — bỏ mã chỉ có số (vd. 0022 trên Bravo). */
  private normalizeDocumentUnitCode(raw: string): string | null {
    const code = String(raw ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!code || /^\d+$/.test(code)) return null;
    return code.length >= 2 ? code : null;
  }

  private isDeptNamePrefixWord(word: string): boolean {
    return /^(phong|ban|khoi|phan|xuong)$/i.test(word.trim());
  }

  /** Rút gọn tên PB: "Phòng Cung ứng" → CU; "Kinh doanh" → KD. */
  private deriveUnitCodeFromDeptName(name: string): string | null {
    const text = this.removeVietnameseDiacritics(name.trim());
    if (!text) return null;
    const words = text
      .split(/\s+/)
      .filter((word) => word && !this.isDeptNamePrefixWord(word));
    if (words.length === 0) return null;
    if (words.length === 1) {
      return this.normalizeDocumentUnitCode(words[0].slice(0, 10));
    }
    const initials = words.map((word) => word[0] ?? '').join('');
    return this.normalizeDocumentUnitCode(initials.slice(0, 8));
  }

  private pickDocumentUnitCode(
    candidates: Array<string | null | undefined>,
  ): string | null {
    for (const raw of candidates) {
      const code = this.normalizeDocumentUnitCode(String(raw ?? ''));
      if (code) return code;
    }
    return null;
  }

  /** Mã đơn vị phòng ban của user — dùng sinh số hiệu văn bản. */
  async resolveUserUnitCode(
    username: string,
    hints?: {
      departmentName?: string | null;
      bravoDepartmentId?: number | null;
    },
  ): Promise<string | null> {
    const user = await this.prisma.userRole.findUnique({
      where: { username },
      select: { username: true },
    });
    if (!user) return null;

    const candidates: Array<string | null | undefined> = [];

    // 1) Local membership / managed dept (DepartmentGroup / manager)
    const deptId = await resolveUserDepartmentId(this.prisma, username);
    if (deptId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: deptId },
        select: { code: true, name: true },
      });
      candidates.push(
        dept?.code,
        this.deriveUnitCodeFromDeptName(dept?.name ?? ''),
      );
    }

    // 2) Supplier / JWT department name (role-only profile no longer stores dept)
    const hintName = hints?.departmentName?.trim();
    if (hintName) {
      candidates.push(this.deriveUnitCodeFromDeptName(hintName));
      const matched = await this.matchLocalDepartmentByName(hintName);
      if (matched) {
        candidates.push(
          matched.code,
          this.deriveUnitCodeFromDeptName(matched.name),
        );
      }
    }

    // 3) Bravo dept id from Supplier profile (if provided)
    const bravoId = hints?.bravoDepartmentId;
    if (
      bravoId != null &&
      Number.isInteger(bravoId) &&
      bravoId > 0 &&
      this.bravoDepartments.isConfigured()
    ) {
      try {
        const bravo = await this.bravoDepartments.findById(bravoId);
        if (bravo) {
          candidates.push(
            bravo.Code,
            this.deriveUnitCodeFromDeptName(bravo.Name ?? ''),
          );
          if (bravo.Name?.trim()) {
            const matched = await this.matchLocalDepartmentByName(bravo.Name);
            if (matched) {
              candidates.push(
                matched.code,
                this.deriveUnitCodeFromDeptName(matched.name),
              );
            }
          }
        }
      } catch {
        // ignore Bravo lookup failures
      }
    }

    return this.pickDocumentUnitCode(candidates);
  }

  /** Fuzzy match local department by Supplier / JWT display name. */
  private async matchLocalDepartmentByName(
    name: string,
  ): Promise<{ id: number; code: string; name: string } | null> {
    const needle = this.removeVietnameseDiacritics(name.trim().toLowerCase());
    if (!needle) return null;

    const depts = await this.prisma.department.findMany({
      where: { status: 'active' },
      select: { id: true, code: true, name: true },
    });

    let best: { id: number; code: string; name: string; score: number } | null =
      null;
    for (const dept of depts) {
      const hay = this.removeVietnameseDiacritics(dept.name.toLowerCase());
      if (!hay) continue;
      let score = 0;
      if (hay === needle) score = 100;
      else if (hay.includes(needle) || needle.includes(hay)) score = 80;
      else {
        const needleTokens = needle
          .split(/\s+/)
          .filter((t) => t.length > 1 && !this.isDeptNamePrefixWord(t));
        const hayTokens = new Set(
          hay
            .split(/\s+/)
            .filter((t) => t.length > 1 && !this.isDeptNamePrefixWord(t)),
        );
        const overlap = needleTokens.filter((t) => hayTokens.has(t)).length;
        if (overlap > 0) score = overlap * 20;
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { ...dept, score };
      }
    }
    return best
      ? { id: best.id, code: best.code, name: best.name }
      : null;
  }

  /**
   * Mở rộng danh sách phòng ban local: gồm từng ID đã chọn và toàn bộ phòng ban con/cháu.
   */
  async expandLocalDepartmentIdsWithDescendants(
    departmentIds: number[],
  ): Promise<number[]> {
    const out = new Set<number>();
    for (const id of departmentIds) {
      if (!Number.isFinite(id) || id <= 0) continue;
      const descendants = await this.getDescendantIds(id);
      descendants.forEach((descendantId) => out.add(descendantId));
    }
    return Array.from(out);
  }

  /**
   * Mở rộng danh sách phòng ban Bravo: gồm từng ID đã chọn và toàn bộ phòng ban con/cháu.
   */
  async expandBravoDepartmentIdsWithDescendants(
    departmentIds: number[],
  ): Promise<number[]> {
    const uniqueIds = Array.from(
      new Set(departmentIds.filter((id) => Number.isFinite(id) && id > 0)),
    );
    if (uniqueIds.length === 0) return [];

    const rows = await this.bravoDepartments.getActiveDepartments();
    const childrenByParent = new Map<number, number[]>();
    for (const row of rows) {
      const parentId =
        row.ParentId != null && row.ParentId > 0 ? row.ParentId : null;
      if (parentId == null) continue;
      const children = childrenByParent.get(parentId) ?? [];
      children.push(row.Id);
      childrenByParent.set(parentId, children);
    }

    const out = new Set<number>();
    const stack = [...uniqueIds];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (out.has(id)) continue;
      out.add(id);
      for (const childId of childrenByParent.get(id) ?? []) {
        stack.push(childId);
      }
    }
    return Array.from(out);
  }

  /**
   * Mở rộng danh sách phòng ban Bravo: gồm từng ID đã chọn và toàn bộ phòng ban cha/ông.
   */
  async expandBravoDepartmentIdsWithAncestors(
    departmentIds: number[],
  ): Promise<number[]> {
    const uniqueIds = Array.from(
      new Set(departmentIds.filter((id) => Number.isFinite(id) && id > 0)),
    );
    if (uniqueIds.length === 0) return [];

    const rows = await this.bravoDepartments.getActiveDepartments();
    const parentById = new Map<number, number | null>();
    for (const row of rows) {
      const parentId =
        row.ParentId != null && row.ParentId > 0 ? row.ParentId : null;
      parentById.set(row.Id, parentId);
    }

    const out = new Set<number>();
    for (const startId of uniqueIds) {
      let currentId: number | null = startId;
      while (currentId != null) {
        if (out.has(currentId)) break;
        out.add(currentId);
        currentId = parentById.get(currentId) ?? null;
      }
    }
    return Array.from(out);
  }

  /**
   * Lấy danh sách ID của phòng ban hiện tại và tất cả các phòng ban con/cháu (đệ quy).
   */
  async getDescendantIds(departmentId: number): Promise<number[]> {
    const out = new Set<number>();
    const stack = [departmentId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (out.has(id)) continue;
      out.add(id);
      const children = await this.prisma.department.findMany({
        where: { parentId: id, status: 'active' },
        select: { id: true },
      });
      stack.push(...children.map((c) => c.id));
    }
    return Array.from(out);
  }

  /**
   * Lấy danh sách ID của phòng ban hiện tại và tất cả các phòng ban cha/ông (đệ quy ngược lên).
   */
  async getAncestorIds(departmentId: number): Promise<number[]> {
    const out = new Set<number>();
    let currentId: number | null = departmentId;
    while (currentId) {
      if (out.has(currentId)) break;
      out.add(currentId);
      const dept = await this.prisma.department.findUnique({
        where: { id: currentId },
        select: { parentId: true },
      });
      currentId = dept?.parentId ?? null;
    }
    return Array.from(out);
  }
}
