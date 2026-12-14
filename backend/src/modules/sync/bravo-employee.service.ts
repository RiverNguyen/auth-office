import { Injectable } from '@nestjs/common';
import * as sql from 'mssql';
import { SqlServerService } from './sqlserver.service';

export interface BravoEmployeeRow {
  Id: number;
  Code: string;
  Name: string;
  Name2: string | null;
  BranchCode: string | null;
  DeptId0: number | null;
  DeptName0: string | null;
  RowId_JobPosition0: string | null;
  JobTitleName0: string | null;
  BirthDate: Date | null;
  Address: string | null;
  FileNo: string | null;
  tel: string | null;
  email: string | null;
  FirstWorkingDate: Date | null;
  CreatedAt: Date | null;
  IsActive: boolean | number | null;
}

export interface BravoEmployeeQuery {
  page?: number;
  limit?: number;
  offset?: number;
  search?: string;
  positionName?: string;
}

export interface BravoUserListRow {
  Id: number;
  UserName: string | null;
  FullName: string | null;
  EmployeeId: number | null;
  Ma_CbNv: string | null;
  IsGroup: number | null;
  IsActive: boolean | number | null;
  CreatedAt: Date | null;
}

export interface BravoJobPositionRow {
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

@Injectable()
export class BravoEmployeeService {
  private readonly viewName = 'dbo.vB20Employee_HrmExplore';
  private readonly userListViewName = 'dbo.vB00UserList';
  private readonly jobPositionsViewName = 'dbo.vB20HrmOther_JobPosition';
  /** Tài khoản hệ thống local — không áp dụng ràng buộc Bravo khi đăng nhập. */
  private readonly loginExemptUsernames = new Set([
    'administrators',
    'dev',
    'admin',
  ]);

  constructor(private readonly sqlServer: SqlServerService) {}

  isConfigured(): boolean {
    return Boolean(
      process.env.SQLSERVER_HOST && process.env.SQLSERVER_DATABASE,
    );
  }

  private buildWhere(request: sql.Request, query: BravoEmployeeQuery): string {
    const clauses = ['IsGroup = 0'];

    if (query.search?.trim()) {
      request.input('search', sql.NVarChar, `%${query.search.trim()}%`);
      clauses.push(
        '(Name LIKE @search OR Code LIKE @search OR Name2 LIKE @search)',
      );
    }

    if (query.positionName?.trim()) {
      request.input(
        'positionName',
        sql.NVarChar,
        `%${query.positionName.trim()}%`,
      );
      clauses.push(
        '(JobTitleName0 LIKE @positionName OR Name2 LIKE @positionName)',
      );
    }

    return clauses.join(' AND ');
  }

  private bindPaging(
    request: sql.Request,
    page: number,
    limit: number,
    offset?: number,
  ): void {
    request.input('offset', sql.Int, offset ?? (page - 1) * limit);
    request.input('limit', sql.Int, limit);
  }

  /** Mã nhân viên có trong Bravo (dùng để tách tài khoản local-only như admin). */
  async getAllEmployeeCodes(): Promise<string[]> {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().query<{ Code: string }>(`
      SELECT Code
      FROM ${this.viewName}
      WHERE IsGroup = 0
    `);
    return result.recordset
      .map((row) => row.Code?.trim())
      .filter(Boolean) as string[];
  }

  /** Tài khoản người dùng Bravo được phép đồng bộ sang E-Office. */
  async getUserAccounts(): Promise<BravoUserListRow[]> {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().query<BravoUserListRow>(`
      SELECT
        Id,
        UserName,
        FullName,
        EmployeeId,
        Ma_CbNv,
        IsActive,
        CreatedAt
      FROM ${this.userListViewName}
      WHERE
        IsGroup = 0
        AND ISNULL(IsActive, 1) = 1
        AND UserName IS NOT NULL
        AND LTRIM(RTRIM(UserName)) <> ''
    `);

    return result.recordset;
  }

  /** Map username → FullName từ Bravo vB00UserList (batch). */
  /** Tên đầy đủ để hiện trong nội dung thông báo; không tra được thì giữ username. */
  async displayName(username?: string | null): Promise<string> {
    const u = username?.trim() ?? '';
    if (!u) return '';
    const names = await this.findFullNamesByUsernames([u]).catch(
      () => new Map<string, string>(),
    );
    return names.get(u.toLowerCase())?.trim() || u;
  }

  async findFullNamesByUsernames(
    usernames: string[],
  ): Promise<Map<string, string>> {
    const contacts = await this.findContactsByUsernames(usernames);
    const map = new Map<string, string>();
    for (const [username, contact] of contacts) {
      if (contact.fullName) map.set(username, contact.fullName);
    }
    return map;
  }

  /**
   * Map username → fullName/email từ Bravo:
   * vB00UserList (tên) + vB20Employee_HrmExplore (email theo Ma_CbNv).
   */
  async findContactsByUsernames(
    usernames: string[],
  ): Promise<
    Map<string, { fullName: string | null; email: string | null }>
  > {
    const map = new Map<
      string,
      { fullName: string | null; email: string | null }
    >();
    const normalized = Array.from(
      new Set(
        usernames.map((u) => u?.trim()).filter((u): u is string => !!u),
      ),
    );
    if (normalized.length === 0 || !this.isConfigured()) return map;

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    const params = normalized.map((username, index) => {
      const name = `uname${index}`;
      request.input(name, sql.NVarChar, username);
      return `@${name}`;
    });

    const result = await request.query<{
      UserName: string | null;
      FullName: string | null;
      email: string | null;
    }>(`
      SELECT
        ul.UserName,
        ul.FullName,
        -- Người đã nghỉ việc (ResignDate đã qua) không nhận mail; vẫn giữ tên để hiển thị lịch sử.
        CASE
          WHEN e.ResignDate IS NULL OR e.ResignDate > CAST(GETDATE() AS date)
          THEN e.email
        END AS email
      FROM ${this.userListViewName} ul
      LEFT JOIN ${this.viewName} e
        ON e.IsGroup = 0
        AND e.Code IS NOT NULL
        AND UPPER(LTRIM(RTRIM(e.Code))) = UPPER(LTRIM(RTRIM(ul.Ma_CbNv)))
      WHERE UPPER(LTRIM(RTRIM(ul.UserName))) IN (${params
        .map((param) => `UPPER(${param})`)
        .join(', ')})
    `);

    for (const row of result.recordset) {
      const username = row.UserName?.trim();
      if (!username) continue;
      const key = username.toLowerCase();
      const fullName = row.FullName?.trim() || null;
      const email = row.email?.trim() || null;
      const existing = map.get(key);
      map.set(key, {
        fullName: fullName || existing?.fullName || null,
        email: email || existing?.email || null,
      });
    }
    return map;
  }

  /** Email chỉ thuộc nhân viên đã nghỉ việc (ResignDate đã qua), không còn ai đang làm dùng chung. */
  async isResignedEmail(email: string): Promise<boolean> {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !this.isConfigured()) return false;
    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('email', sql.NVarChar, normalized)
      .query<{ resigned: number | null; working: number | null }>(`
        SELECT
          SUM(CASE WHEN ResignDate <= CAST(GETDATE() AS date) THEN 1 ELSE 0 END) AS resigned,
          SUM(CASE WHEN ResignDate IS NULL OR ResignDate > CAST(GETDATE() AS date) THEN 1 ELSE 0 END) AS working
        FROM ${this.viewName}
        WHERE IsGroup = 0 AND LOWER(LTRIM(RTRIM(Email))) = @email
      `);
    const row = result.recordset[0];
    return Number(row?.resigned ?? 0) > 0 && Number(row?.working ?? 0) === 0;
  }

  /** Map Bravo vB00UserList.Id → UserName (token legacy dạng số). */
  async findUsernamesByIds(ids: number[]): Promise<Map<number, string>> {
    const map = new Map<number, string>();
    const unique = [
      ...new Set(ids.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (unique.length === 0 || !this.isConfigured()) return map;

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    const params = unique.map((id, index) => {
      const name = `id${index}`;
      request.input(name, sql.Int, id);
      return `@${name}`;
    });
    const result = await request.query<{
      Id: number;
      UserName: string | null;
    }>(`
      SELECT Id, UserName
      FROM ${this.userListViewName}
      WHERE Id IN (${params.join(', ')})
        AND UserName IS NOT NULL
        AND LTRIM(RTRIM(UserName)) <> ''
    `);
    for (const row of result.recordset) {
      const username = row.UserName?.trim();
      if (username) map.set(Number(row.Id), username);
    }
    return map;
  }

  /** Tra cứu tài khoản Bravo theo username (không lọc trước IsGroup/IsActive). */
  async findUserAccountByUsername(
    username: string,
  ): Promise<BravoUserListRow | null> {
    const normalized = username?.trim();
    if (!normalized) return null;

    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('username', sql.NVarChar, normalized)
      .query<BravoUserListRow>(`
        SELECT TOP 1
          Id,
          UserName,
          FullName,
          EmployeeId,
          Ma_CbNv,
          IsGroup,
          IsActive,
          CreatedAt
        FROM ${this.userListViewName}
        WHERE UPPER(LTRIM(RTRIM(UserName))) = UPPER(@username)
      `);

    return result.recordset[0] ?? null;
  }

  /**
   * null = không có trên Bravo (tài khoản local-only).
   * true/false = có trên Bravo và được/không được đăng nhập.
   */
  async isUsernameLoginAllowedInBravo(
    username: string,
  ): Promise<boolean | null> {
    if (!this.isConfigured()) return null;

    const normalized = username.trim().toLowerCase();
    if (this.loginExemptUsernames.has(normalized)) return null;

    try {
      const account = await this.findUserAccountByUsername(username);
      if (!account) return null;

      return (
        Number(account.IsGroup ?? 0) === 0 &&
        Number(account.IsActive ?? 0) === 1
      );
    } catch {
      // Bravo không phản hồi — không chặn đăng nhập local
      return null;
    }
  }

  /** Username đã có trên Bravo vB00UserList (bất kể IsGroup/IsActive). */
  async usernameExistsInBravo(username: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    const account = await this.findUserAccountByUsername(username);
    return Boolean(account);
  }

  async getUsernames(): Promise<string[]> {
    const accounts = await this.getUserAccounts();
    return accounts
      .map((row) => row.UserName?.trim())
      .filter(Boolean) as string[];
  }

  /** Danh sách chức danh từ Bravo (vB20HrmOther_JobPosition): IsGroup=0, gồm cả inactive. */
  async getJobPositions(): Promise<BravoJobPositionRow[]> {
    const pool = await this.sqlServer.getPool();
    const result = await pool.request().query<BravoJobPositionRow>(`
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
      FROM ${this.jobPositionsViewName}
      WHERE
        ISNULL(IsGroup, 0) = 0
        AND (Type IS NULL OR LTRIM(RTRIM(Type)) = '' OR UPPER(LTRIM(RTRIM(Type))) = 'CVU')
        AND Code IS NOT NULL
        AND LTRIM(RTRIM(Code)) <> ''
        AND Name IS NOT NULL
        AND LTRIM(RTRIM(Name)) <> ''
      ORDER BY Id
    `);

    return result.recordset;
  }

  async findEmployeesByCodes(codes: string[]): Promise<BravoEmployeeRow[]> {
    const normalizedCodes = Array.from(
      new Set(codes.map((code) => code.trim()).filter(Boolean)),
    );
    if (normalizedCodes.length === 0) return [];

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    const params = normalizedCodes.map((code, index) => {
      const name = `code${index}`;
      request.input(name, sql.NVarChar, code);
      return `@${name}`;
    });

    const result = await request.query<BravoEmployeeRow>(`
      SELECT
        Id,
        Code,
        Name,
        Name2,
        BranchCode,
        DeptId0,
        DeptName0,
        RowId_JobPosition0,
        JobTitleName0,
        BirthDate,
        Address,
        FileNo,
        tel,
        email,
        FirstWorkingDate,
        CreatedAt,
        IsActive
      FROM ${this.viewName}
      WHERE IsGroup = 0 AND UPPER(LTRIM(RTRIM(Code))) IN (${params.map((param) => `UPPER(${param})`).join(', ')})
    `);

    return result.recordset;
  }

  /** Nhân viên Bravo theo chức danh (RowId_JobPosition0), chỉ active. */
  async findEmployeeCodesByJobPositionRowId(
    rowId: string,
  ): Promise<string[]> {
    const normalized = rowId?.trim();
    if (!normalized || !this.isConfigured()) return [];

    const pool = await this.sqlServer.getPool();
    const result = await pool
      .request()
      .input('rowId', sql.NVarChar, normalized)
      .query<{ Code: string }>(`
        SELECT Code
        FROM ${this.viewName}
        WHERE IsGroup = 0
          AND ISNULL(IsActive, 1) = 1
          AND RowId_JobPosition0 IS NOT NULL
          AND UPPER(LTRIM(RTRIM(RowId_JobPosition0))) = UPPER(@rowId)
      `);

    return result.recordset
      .map((row) => row.Code?.trim())
      .filter(Boolean) as string[];
  }

  /**
   * UserName thuộc phòng Bravo (DeptId0 trên vB20Employee_HrmExplore),
   * map Code → UserName qua vB00UserList.Ma_CbNv.
   */
  async findUsernamesByDeptIds(deptIds: number[]): Promise<string[]> {
    const unique = [
      ...new Set(
        deptIds.filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
    if (unique.length === 0 || !this.isConfigured()) return [];

    const pool = await this.sqlServer.getPool();
    const request = pool.request();
    const params = unique.map((id, index) => {
      const name = `dept${index}`;
      request.input(name, sql.Int, id);
      return `@${name}`;
    });
    const result = await request.query<{ Code: string }>(`
      SELECT Code
      FROM ${this.viewName}
      WHERE IsGroup = 0
        AND ISNULL(IsActive, 1) = 1
        AND DeptId0 IN (${params.join(', ')})
        AND Code IS NOT NULL
        AND LTRIM(RTRIM(Code)) <> ''
    `);
    const codes = result.recordset
      .map((row) => row.Code?.trim())
      .filter(Boolean) as string[];
    return this.findUsernamesByEmployeeCodes(codes);
  }

  /** UserName Bravo gắn với mã nhân viên (Ma_CbNv). */
  async findUsernamesByEmployeeCodes(codes: string[]): Promise<string[]> {
    const codeSet = new Set(
      codes.map((code) => code.trim().toLowerCase()).filter(Boolean),
    );
    if (codeSet.size === 0 || !this.isConfigured()) return [];

    const accounts = await this.getUserAccounts();
    const usernames: string[] = [];
    for (const account of accounts) {
      const code = account.Ma_CbNv?.trim().toLowerCase();
      const username = account.UserName?.trim();
      if (code && username && codeSet.has(code)) {
        usernames.push(username);
      }
    }
    return Array.from(new Set(usernames));
  }

  /** Tra cứu phòng ban / chức danh Bravo theo username (B00UserList) hoặc email nhân viên. */
  async findOrgByUsernameOrEmail(
    username?: string | null,
    email?: string | null,
  ): Promise<{
    departmentId: number | null;
    departmentName: string | null;
    positionName: string | null;
    employeeCode: string | null;
  } | null> {
    if (!this.isConfigured()) return null;

    const uname = username?.trim() || '';
    const mail = email?.trim() || '';
    if (!uname && !mail) return null;

    try {
      let employee: BravoEmployeeRow | undefined;

      if (uname) {
        const account = await this.findUserAccountByUsername(uname);
        const code = account?.Ma_CbNv?.trim();
        if (code) {
          const rows = await this.findEmployeesByCodes([code]);
          employee = rows[0];
        }
      }

      if (!employee && mail) {
        const pool = await this.sqlServer.getPool();
        const result = await pool
          .request()
          .input('email', sql.NVarChar, mail)
          .query<BravoEmployeeRow>(`
            SELECT TOP 1
              Id,
              Code,
              Name,
              Name2,
              BranchCode,
              DeptId0,
              DeptName0,
              RowId_JobPosition0,
              JobTitleName0,
              BirthDate,
              Address,
              FileNo,
              tel,
              email,
              FirstWorkingDate,
              CreatedAt,
              IsActive
            FROM ${this.viewName}
            WHERE IsGroup = 0
              AND email IS NOT NULL
              AND UPPER(LTRIM(RTRIM(email))) = UPPER(@email)
          `);
        employee = result.recordset[0];
      }

      if (!employee) return null;

      const departmentName = employee.DeptName0?.trim() || null;
      const positionName =
        employee.JobTitleName0?.trim() || employee.Name2?.trim() || null;
      const departmentId =
        employee.DeptId0 && Number(employee.DeptId0) > 0
          ? Number(employee.DeptId0)
          : null;

      if (!departmentName && !positionName) return null;

      return {
        departmentId,
        departmentName,
        positionName,
        employeeCode: employee.Code?.trim() || null,
      };
    } catch {
      return null;
    }
  }

  async findEmployees(query: BravoEmployeeQuery): Promise<{
    rows: BravoEmployeeRow[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const pool = await this.sqlServer.getPool();

    const countRequest = pool.request();
    const where = this.buildWhere(countRequest, query);
    const countResult = await countRequest.query<{ total: number }>(`
      SELECT COUNT(1) AS total
      FROM ${this.viewName}
      WHERE ${where}
    `);
    const total = Number(countResult.recordset[0]?.total ?? 0);

    const dataRequest = pool.request();
    const dataWhere = this.buildWhere(dataRequest, query);
    this.bindPaging(dataRequest, page, limit, query.offset);

    const dataResult = await dataRequest.query<BravoEmployeeRow>(`
      SELECT
        Id,
        Code,
        Name,
        Name2,
        BranchCode,
        DeptId0,
        DeptName0,
        RowId_JobPosition0,
        JobTitleName0,
        BirthDate,
        Address,
        FileNo,
        tel,
        email,
        FirstWorkingDate,
        CreatedAt,
        IsActive
      FROM ${this.viewName}
      WHERE ${dataWhere}
      ORDER BY Code
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
    `);

    return {
      rows: dataResult.recordset,
      total,
      page,
      limit,
    };
  }
}
