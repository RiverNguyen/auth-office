import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as sql from 'mssql';
import { SqlServerService } from './sqlserver.service';
import { UpsertBravoDepartmentDto } from '../departments/dto/bravo-department.dto';

export interface BravoDeptRow {
  Id: number;
  ParentId: number | null;
  IsGroup: number | null;
  BranchCode: string | null;
  Code: string | null;
  Name: string | null;
  Name2: string | null;
  IsActive: boolean | number | null;
}

export interface BravoDeptTreeNode {
  id: number;
  bravoId: number;
  parentId: number | null;
  code: string;
  name: string;
  name2?: string;
  branchCode?: string;
  /** Node nhóm (IsGroup=1) trên Bravo — dùng làm cấp cha trong cây */
  isGroup?: boolean;
  children?: BravoDeptTreeNode[];
}

@Injectable()
export class BravoDepartmentService {
  private readonly tableName = 'dbo.B20Dept';

  constructor(private readonly sqlServer: SqlServerService) {}

  isConfigured(): boolean {
    return Boolean(
      process.env.SQLSERVER_HOST && process.env.SQLSERVER_DATABASE,
    );
  }

  async getActiveDepartments(): Promise<BravoDeptRow[]> {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().query<BravoDeptRow>(`
      SELECT
        Id,
        ParentId,
        IsGroup,
        BranchCode,
        Code,
        Name,
        Name2,
        IsActive
      FROM ${this.tableName}
      WHERE ISNULL(IsActive, 1) = 1
      ORDER BY Code
    `);

    return result.recordset;
  }

  private normalizeParentId(parentId: number | null | undefined): number | null {
    if (parentId == null || parentId <= 0) return null;
    return parentId;
  }

  buildTree(rows: BravoDeptRow[]): BravoDeptTreeNode[] {
    const nodeById = new Map<number, BravoDeptTreeNode>();

    for (const row of rows) {
      nodeById.set(row.Id, {
        id: row.Id,
        bravoId: row.Id,
        parentId: this.normalizeParentId(row.ParentId),
        code: row.Code?.trim() ?? '',
        name: row.Name?.trim() ?? '',
        name2: row.Name2?.trim() || undefined,
        branchCode: row.BranchCode?.trim() || undefined,
        isGroup: Number(row.IsGroup ?? 0) === 1,
        children: [],
      });
    }

    const roots: BravoDeptTreeNode[] = [];
    for (const row of rows) {
      const node = nodeById.get(row.Id);
      if (!node) continue;

      const parentId = node.parentId;
      if (parentId != null && nodeById.has(parentId)) {
        nodeById.get(parentId)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    const sortNodes = (items: BravoDeptTreeNode[]) =>
      [...items].sort((a, b) => {
        const groupDelta = Number(b.isGroup ?? 0) - Number(a.isGroup ?? 0);
        if (groupDelta !== 0) return groupDelta;
        return a.name.localeCompare(b.name, 'vi');
      });

    const finalize = (node: BravoDeptTreeNode): BravoDeptTreeNode => {
      if (!node.children?.length) {
        const { children: _children, ...rest } = node;
        return rest;
      }
      return {
        ...node,
        children: sortNodes(node.children).map(finalize),
      };
    };

    return sortNodes(roots).map(finalize);
  }

  async getDepartmentTree(): Promise<{
    tree: BravoDeptTreeNode[];
    total: number;
    groupCount: number;
    unitCount: number;
  }> {
    const rows = await this.getActiveDepartments();
    const groupCount = rows.filter((row) => Number(row.IsGroup ?? 0) === 1).length;
    const unitCount = rows.filter((row) => Number(row.IsGroup ?? 0) === 0).length;
    const tree = this.buildTree(rows);
    return {
      tree,
      total: rows.length,
      groupCount,
      unitCount,
    };
  }

  async findById(id: number): Promise<BravoDeptRow | null> {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().input('id', sql.Int, id).query<BravoDeptRow>(`
      SELECT Id, ParentId, IsGroup, BranchCode, Code, Name, Name2, IsActive
      FROM ${this.tableName}
      WHERE Id = @id
    `);
    return result.recordset[0] ?? null;
  }

  private async findByCode(code: string): Promise<BravoDeptRow | null> {
    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('code', sql.VarChar, code)
      .query<BravoDeptRow>(`
        SELECT TOP 1 Id, ParentId, IsGroup, BranchCode, Code, Name, Name2, IsActive
        FROM ${this.tableName}
        WHERE UPPER(LTRIM(RTRIM(Code))) = UPPER(@code) AND IsActive = 1
        ORDER BY Id DESC
      `);
    return result.recordset[0] ?? null;
  }

  async createDepartment(dto: UpsertBravoDepartmentDto) {
    await this.ensureConfigured();
    const code = dto.code.trim();
    const name = dto.name.trim();
    if (await this.codeExists(code)) {
      throw new BadRequestException(`Mã phòng ban '${code}' đã tồn tại trong Bravo`);
    }
    await this.validateParentId(null, dto.parentId ?? null);

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    request.input('code', sql.VarChar, code);
    request.input('name', sql.NVarChar, name);
    request.input('name2', sql.NVarChar, dto.name2?.trim() ?? '');
    request.input('branchCode', sql.NVarChar, dto.branchCode?.trim() ?? '');
    request.input(
      'parentId',
      sql.Int,
      dto.parentId && dto.parentId > 0 ? dto.parentId : -1,
    );
    // B20Dept has triggers — OUTPUT without INTO is not allowed; fetch row after insert.
    await request.query(`
      INSERT INTO ${this.tableName} (ParentId, IsGroup, BranchCode, Code, Name, Name2, IsActive)
      VALUES (@parentId, 0, @branchCode, @code, @name, @name2, 1)
    `);

    const created = await this.findByCode(code);
    if (!created) {
      throw new BadRequestException('Tạo phòng ban thất bại trên Bravo');
    }
    return this.toTreeNode(created);
  }

  async updateDepartment(id: number, dto: UpsertBravoDepartmentDto) {
    await this.ensureConfigured();
    const existing = await this.findById(id);
    if (!existing || Number(existing.IsActive ?? 0) === 0) {
      throw new NotFoundException('Phòng ban Bravo không tồn tại');
    }

    const code = dto.code.trim();
    const name = dto.name.trim();
    if (code !== existing.Code?.trim() && (await this.codeExists(code, id))) {
      throw new BadRequestException(`Mã phòng ban '${code}' đã tồn tại trong Bravo`);
    }
    await this.validateParentId(id, dto.parentId ?? null);

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    request.input('id', sql.Int, id);
    request.input('code', sql.VarChar, code);
    request.input('name', sql.NVarChar, name);
    request.input('name2', sql.NVarChar, dto.name2?.trim() ?? '');
    request.input('branchCode', sql.NVarChar, dto.branchCode?.trim() ?? '');
    request.input(
      'parentId',
      sql.Int,
      dto.parentId && dto.parentId > 0 ? dto.parentId : -1,
    );
    const updateResult = await request.query(`
      UPDATE ${this.tableName}
      SET
        ParentId = @parentId,
        IsGroup = 0,
        BranchCode = @branchCode,
        Code = @code,
        Name = @name,
        Name2 = @name2,
        ModifiedAt = GETUTCDATE()
      WHERE Id = @id AND IsActive = 1
    `);

    if (updateResult.rowsAffected[0] === 0) {
      throw new NotFoundException('Phòng ban Bravo không tồn tại');
    }

    const row = await this.findById(id);
    if (!row || Number(row.IsActive ?? 0) === 0) {
      throw new NotFoundException('Phòng ban Bravo không tồn tại');
    }
    return this.toTreeNode(row);
  }

  async deactivateDepartment(id: number) {
    await this.ensureConfigured();
    const existing = await this.findById(id);
    if (!existing || Number(existing.IsActive ?? 0) === 0) {
      throw new NotFoundException('Phòng ban Bravo không tồn tại');
    }

    const childCount = await this.countActiveChildren(id);
    if (childCount > 0) {
      throw new BadRequestException(
        `Không thể ngừng hoạt động: còn ${childCount} đơn vị con đang active`,
      );
    }

    const pool = await this.sqlServer.getPool();
    await pool
      .request()
      .input('id', sql.Int, id)
      .query(`
        UPDATE ${this.tableName}
        SET IsActive = 0, ModifiedAt = GETUTCDATE()
        WHERE Id = @id
      `);
  }

  private async ensureConfigured() {
    if (!this.isConfigured()) {
      throw new BadRequestException('Chưa cấu hình kết nối Bravo');
    }
  }

  private toTreeNode(row: BravoDeptRow): BravoDeptTreeNode {
    return {
      id: row.Id,
      bravoId: row.Id,
      parentId: this.normalizeParentId(row.ParentId),
      code: row.Code?.trim() ?? '',
      name: row.Name?.trim() ?? '',
      name2: row.Name2?.trim() || undefined,
      branchCode: row.BranchCode?.trim() || undefined,
      isGroup: Number(row.IsGroup ?? 0) === 1,
    };
  }

  private async codeExists(code: string, excludeId?: number) {
    const pool = await this.sqlServer.getPool();
    const request = pool.request().input('code', sql.VarChar, code);
    let query = `
      SELECT TOP 1 Id
      FROM ${this.tableName}
      WHERE UPPER(LTRIM(RTRIM(Code))) = UPPER(@code) AND IsActive = 1
    `;
    if (excludeId) {
      request.input('excludeId', sql.Int, excludeId);
      query += ' AND Id <> @excludeId';
    }
    const result = await request.query<{ Id: number }>(query);
    return result.recordset.length > 0;
  }

  private async countActiveChildren(id: number) {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().input('id', sql.Int, id).query<{ total: number }>(`
      SELECT COUNT(1) AS total
      FROM ${this.tableName}
      WHERE ParentId = @id AND IsActive = 1
    `);
    return Number(result.recordset[0]?.total ?? 0);
  }

  private async validateParentId(id: number | null, parentId: number | null) {
    if (!parentId || parentId <= 0) return;

    const parent = await this.findById(parentId);
    if (!parent || Number(parent.IsActive ?? 0) === 0) {
      throw new BadRequestException('Cấp trên không tồn tại hoặc đã ngừng hoạt động');
    }
    if (Number(parent.IsGroup ?? 0) === 1) {
      throw new BadRequestException('Không thể chọn node nhóm (IsGroup=1) làm cấp trên');
    }
    if (id && parentId === id) {
      throw new BadRequestException('Không thể chọn chính nó làm cấp trên');
    }
    if (id && (await this.isDescendant(id, parentId))) {
      throw new BadRequestException('Không thể chọn đơn vị con làm cấp trên');
    }
  }

  private async isDescendant(ancestorId: number, nodeId: number) {
    let currentId: number | null = nodeId;
    const visited = new Set<number>();
    while (currentId && currentId > 0) {
      if (visited.has(currentId)) return false;
      visited.add(currentId);
      if (currentId === ancestorId) return true;
      const row = await this.findById(currentId);
      currentId = row?.ParentId ?? null;
      if (currentId != null && currentId <= 0) break;
    }
    return false;
  }
}
