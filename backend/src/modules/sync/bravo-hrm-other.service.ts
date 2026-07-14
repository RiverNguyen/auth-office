import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as sql from 'mssql';
import { SqlServerService } from './sqlserver.service';

export interface BravoHrmOtherRow {
  Id: number;
  ParentId: number | null;
  IsGroup: number | null;
  IsActive: boolean | number | null;
  RowId: string | null;
  BranchCode: string | null;
  Code: string | null;
  Name: string | null;
  Type: string | null;
}

export interface BravoJobTitleDto {
  code: string;
  name: string;
}

export interface BravoJobTitleItem {
  id: number;
  bravoId: number;
  code: string;
  name: string;
  bravoRowId: string;
  status: 'active' | 'inactive';
}

const JOB_TITLE_TYPE = 'CVU';

@Injectable()
export class BravoHrmOtherService {
  private readonly tableName = 'dbo.B20HrmOther';

  constructor(private readonly sqlServer: SqlServerService) {}

  isConfigured(): boolean {
    return Boolean(
      process.env.SQLSERVER_HOST && process.env.SQLSERVER_DATABASE,
    );
  }

  /** Danh sách chức danh active: Type=CVU, IsGroup=0, IsActive=1 */
  async listActiveJobTitles(): Promise<BravoJobTitleItem[]> {
    await this.ensureConfigured();
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().query<BravoHrmOtherRow>(`
      SELECT
        Id,
        ParentId,
        IsGroup,
        IsActive,
        RowId,
        BranchCode,
        Code,
        Name,
        Type
      FROM ${this.tableName} WITH (NOLOCK)
      WHERE
        Type = '${JOB_TITLE_TYPE}'
        AND ISNULL(IsGroup, 0) = 0
        AND ISNULL(IsActive, 0) = 1
        AND Code IS NOT NULL
        AND LTRIM(RTRIM(Code)) <> ''
        AND Name IS NOT NULL
        AND LTRIM(RTRIM(Name)) <> ''
      ORDER BY Code, Name
    `);

    return result.recordset.map((row) => this.toItem(row));
  }

  async findJobTitleById(id: number): Promise<BravoJobTitleItem | null> {
    await this.ensureConfigured();
    const row = await this.findById(id);
    if (!row || !this.isActiveJobTitle(row)) return null;
    return this.toItem(row);
  }

  async createJobTitle(dto: BravoJobTitleDto): Promise<BravoJobTitleItem> {
    await this.ensureConfigured();
    const code = dto.code.trim();
    const name = dto.name.trim();
    if (!code || !name) {
      throw new BadRequestException('Vui lòng nhập mã và tên chức danh');
    }
    if (await this.codeExists(code)) {
      throw new BadRequestException(`Mã chức danh '${code}' đã tồn tại`);
    }

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    request.input('code', sql.VarChar, code);
    request.input('name', sql.NVarChar, name);
    request.input('parentId', sql.Int, -1);
    request.input('type', sql.VarChar, JOB_TITLE_TYPE);

    // B20HrmOther may have triggers — avoid OUTPUT; refetch after insert.
    await request.query(`
      INSERT INTO ${this.tableName}
        (ParentId, IsGroup, Code, Name, Type, IsActive)
      VALUES
        (@parentId, 0, @code, @name, @type, 1)
    `);

    const created = await this.findByCode(code);
    if (!created) {
      throw new BadRequestException('Tạo chức danh thất bại');
    }

    const rowId = this.buildRowId(created.Id);
    if (!created.RowId?.trim()) {
      await pool
        .request()
        .input('id', sql.Int, created.Id)
        .input('rowId', sql.VarChar, rowId)
        .query(`
          UPDATE ${this.tableName}
          SET RowId = @rowId
          WHERE Id = @id
            AND (RowId IS NULL OR LTRIM(RTRIM(RowId)) = '')
        `);
    }

    const refreshed = await this.findById(created.Id);
    if (!refreshed || !this.isActiveJobTitle(refreshed)) {
      throw new BadRequestException('Tạo chức danh thất bại');
    }
    return this.toItem(refreshed);
  }

  async updateJobTitle(
    id: number,
    dto: BravoJobTitleDto,
  ): Promise<BravoJobTitleItem> {
    await this.ensureConfigured();
    const existing = await this.findById(id);
    if (!existing || !this.isActiveJobTitle(existing)) {
      throw new NotFoundException('Chức danh không tồn tại');
    }

    const code = dto.code.trim();
    const name = dto.name.trim();
    if (!code || !name) {
      throw new BadRequestException('Vui lòng nhập mã và tên chức danh');
    }
    if (
      code !== existing.Code?.trim() &&
      (await this.codeExists(code, id))
    ) {
      throw new BadRequestException(`Mã chức danh '${code}' đã tồn tại`);
    }

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    request.input('id', sql.Int, id);
    request.input('code', sql.VarChar, code);
    request.input('name', sql.NVarChar, name);

    const updateResult = await request.query(`
      UPDATE ${this.tableName}
      SET
        Code = @code,
        Name = @name,
        IsGroup = 0,
        Type = '${JOB_TITLE_TYPE}'
      WHERE Id = @id
        AND Type = '${JOB_TITLE_TYPE}'
        AND ISNULL(IsActive, 0) = 1
    `);

    if (updateResult.rowsAffected[0] === 0) {
      throw new NotFoundException('Chức danh không tồn tại');
    }

    const row = await this.findById(id);
    if (!row || !this.isActiveJobTitle(row)) {
      throw new NotFoundException('Chức danh không tồn tại');
    }
    return this.toItem(row);
  }

  async deactivateJobTitle(id: number): Promise<void> {
    await this.ensureConfigured();
    const existing = await this.findById(id);
    if (!existing || !this.isActiveJobTitle(existing)) {
      throw new NotFoundException('Chức danh không tồn tại');
    }

    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query(`
        UPDATE ${this.tableName}
        SET IsActive = 0
        WHERE Id = @id
          AND Type = '${JOB_TITLE_TYPE}'
          AND ISNULL(IsActive, 0) = 1
      `);

    if (result.rowsAffected[0] === 0) {
      throw new NotFoundException('Chức danh không tồn tại');
    }
  }

  private buildRowId(id: number): string {
    return `${JOB_TITLE_TYPE}${String(id).padStart(6, '0')}`;
  }

  private isActiveJobTitle(row: BravoHrmOtherRow): boolean {
    return (
      String(row.Type ?? '').trim().toUpperCase() === JOB_TITLE_TYPE &&
      Number(row.IsGroup ?? 0) === 0 &&
      Number(row.IsActive ?? 0) === 1
    );
  }

  private toItem(row: BravoHrmOtherRow): BravoJobTitleItem {
    const id = row.Id;
    const code = row.Code?.trim() ?? '';
    const name = row.Name?.trim() ?? '';
    const bravoRowId = row.RowId?.trim() || this.buildRowId(id);
    return {
      id,
      bravoId: id,
      code,
      name,
      bravoRowId,
      status: Number(row.IsActive ?? 0) === 1 ? 'active' : 'inactive',
    };
  }

  private async findById(id: number): Promise<BravoHrmOtherRow | null> {
    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query<BravoHrmOtherRow>(`
        SELECT TOP 1
          Id, ParentId, IsGroup, IsActive, RowId, BranchCode, Code, Name, Type
        FROM ${this.tableName} WITH (NOLOCK)
        WHERE Id = @id
      `);
    return result.recordset[0] ?? null;
  }

  private async findByCode(code: string): Promise<BravoHrmOtherRow | null> {
    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('code', sql.VarChar, code)
      .input('type', sql.VarChar, JOB_TITLE_TYPE)
      .query<BravoHrmOtherRow>(`
        SELECT TOP 1
          Id, ParentId, IsGroup, IsActive, RowId, BranchCode, Code, Name, Type
        FROM ${this.tableName} WITH (NOLOCK)
        WHERE Type = @type
          AND UPPER(LTRIM(RTRIM(Code))) = UPPER(@code)
          AND ISNULL(IsActive, 0) = 1
        ORDER BY Id DESC
      `);
    return result.recordset[0] ?? null;
  }

  private async codeExists(code: string, excludeId?: number) {
    const pool = await this.sqlServer.getPool();
    const request = pool
      .request()
      .input('code', sql.VarChar, code)
      .input('type', sql.VarChar, JOB_TITLE_TYPE);
    let query = `
      SELECT TOP 1 Id
      FROM ${this.tableName} WITH (NOLOCK)
      WHERE Type = @type
        AND UPPER(LTRIM(RTRIM(Code))) = UPPER(@code)
        AND ISNULL(IsActive, 0) = 1
    `;
    if (excludeId) {
      request.input('excludeId', sql.Int, excludeId);
      query += ' AND Id <> @excludeId';
    }
    const result = await request.query<{ Id: number }>(query);
    return result.recordset.length > 0;
  }

  private async ensureConfigured() {
    if (!this.isConfigured()) {
      throw new BadRequestException('Chưa cấu hình kết nối Bravo');
    }
  }
}
