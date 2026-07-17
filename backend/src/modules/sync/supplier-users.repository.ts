import { Injectable, Logger } from '@nestjs/common';
import * as sql from 'mssql';
import { SupplierSqlService } from './supplier-sql.service';

export type SupplierDbUser = {
  id: number;
  username: string;
  type: string | null;
  language: string | null;
  lastLoginAt: Date | null;
  /** Display helpers — may be null if only on profiles table */
  email: string | null;
  fullName: string | null;
  status: string | null;
  deptId: number | null;
  jobPositionRowId: string | null;
};

@Injectable()
export class SupplierUsersRepository {
  private readonly logger = new Logger(SupplierUsersRepository.name);

  constructor(private readonly supplierSql: SupplierSqlService) {}

  async findByUsername(username: string): Promise<SupplierDbUser | null> {
    const trimmed = username?.trim();
    if (!trimmed) return null;
    const rows = await this.findManyByUsernames([trimmed]);
    return rows.get(trimmed.toLowerCase()) ?? null;
  }

  async findById(id: number): Promise<SupplierDbUser | null> {
    if (!Number.isInteger(id) || id <= 0) return null;
    if (!this.supplierSql.isConfigured()) return null;

    try {
      const pool = await this.supplierSql.getPool();
      const req = pool.request();
      req.input('id', sql.Int, id);
      const result = await req.query(`
        SELECT TOP 1
          u.id,
          u.username,
          u.type,
          u.language,
          u.last_login_at AS lastLoginAt,
          p.email AS email,
          COALESCE(NULLIF(LTRIM(RTRIM(p.name)), ''), NULLIF(LTRIM(RTRIM(p.name2)), ''), u.username) AS fullName,
          CASE
            WHEN p.status IS NULL THEN 'active'
            WHEN p.status = 1 THEN 'active'
            ELSE 'inactive'
          END AS status,
          p.dept_id AS deptId,
          p.row_id_job_position AS jobPositionRowId
        FROM dbo.users u
        LEFT JOIN dbo.profiles p ON p.user_id = u.id
        WHERE u.id = @id
      `);
      return this.mapRow(result.recordset[0]);
    } catch (err) {
      this.logger.warn(
        `Supplier findById(${id}) failed: ${err instanceof Error ? err.message : err}`,
      );
      return null;
    }
  }

  /**
   * Batch lookup; map key = username lowercased.
   * Falls back gracefully when Supplier SQL is not configured.
   */
  async findManyByUsernames(
    usernames: string[],
  ): Promise<Map<string, SupplierDbUser>> {
    const map = new Map<string, SupplierDbUser>();
    const unique = [
      ...new Set(
        usernames.map((u) => u?.trim()).filter((u): u is string => !!u),
      ),
    ];
    if (unique.length === 0) return map;
    if (!this.supplierSql.isConfigured()) return map;

    try {
      const pool = await this.supplierSql.getPool();
      const req = pool.request();
      const params = unique.map((_, i) => {
        const name = `u${i}`;
        req.input(name, sql.NVarChar(50), unique[i].toLowerCase());
        return `@${name}`;
      });
      const result = await req.query(`
        SELECT
          u.id,
          u.username,
          u.type,
          u.language,
          u.last_login_at AS lastLoginAt,
          p.email AS email,
          COALESCE(NULLIF(LTRIM(RTRIM(p.name)), ''), NULLIF(LTRIM(RTRIM(p.name2)), ''), u.username) AS fullName,
          CASE
            WHEN p.status IS NULL THEN 'active'
            WHEN p.status = 1 THEN 'active'
            ELSE 'inactive'
          END AS status,
          p.dept_id AS deptId,
          p.row_id_job_position AS jobPositionRowId
        FROM dbo.users u
        LEFT JOIN dbo.profiles p ON p.user_id = u.id
        WHERE LOWER(LTRIM(RTRIM(u.username))) IN (${params.join(', ')})
      `);
      for (const row of result.recordset ?? []) {
        const mapped = this.mapRow(row);
        if (mapped) map.set(mapped.username.toLowerCase(), mapped);
      }
    } catch (err) {
      this.logger.warn(
        `Supplier findManyByUsernames failed: ${err instanceof Error ? err.message : err}`,
      );
    }
    return map;
  }

  async findManyByIds(ids: number[]): Promise<Map<number, SupplierDbUser>> {
    const map = new Map<number, SupplierDbUser>();
    const unique = [
      ...new Set(
        ids.filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
    if (unique.length === 0) return map;
    if (!this.supplierSql.isConfigured()) return map;

    try {
      const pool = await this.supplierSql.getPool();
      const req = pool.request();
      const params = unique.map((_, i) => {
        const name = `id${i}`;
        req.input(name, sql.Int, unique[i]);
        return `@${name}`;
      });
      const result = await req.query(`
        SELECT
          u.id,
          u.username,
          u.type,
          u.language,
          u.last_login_at AS lastLoginAt,
          p.email AS email,
          COALESCE(NULLIF(LTRIM(RTRIM(p.name)), ''), NULLIF(LTRIM(RTRIM(p.name2)), ''), u.username) AS fullName,
          CASE
            WHEN p.status IS NULL THEN 'active'
            WHEN p.status = 1 THEN 'active'
            ELSE 'inactive'
          END AS status,
          p.dept_id AS deptId,
          p.row_id_job_position AS jobPositionRowId
        FROM dbo.users u
        LEFT JOIN dbo.profiles p ON p.user_id = u.id
        WHERE u.id IN (${params.join(', ')})
      `);
      for (const row of result.recordset ?? []) {
        const mapped = this.mapRow(row);
        if (mapped) map.set(mapped.id, mapped);
      }
    } catch (err) {
      this.logger.warn(
        `Supplier findManyByIds failed: ${err instanceof Error ? err.message : err}`,
      );
    }
    return map;
  }

  private mapRow(row: Record<string, unknown> | undefined): SupplierDbUser | null {
    if (!row || row.username == null) return null;
    const deptRaw = row.deptId;
    const deptId =
      deptRaw != null && Number.isFinite(Number(deptRaw)) && Number(deptRaw) > 0
        ? Number(deptRaw)
        : null;
    return {
      id: Number(row.id),
      username: String(row.username),
      type: row.type != null ? String(row.type) : null,
      language: row.language != null ? String(row.language) : null,
      lastLoginAt: row.lastLoginAt instanceof Date ? row.lastLoginAt : null,
      email: row.email != null ? String(row.email) : null,
      fullName: row.fullName != null ? String(row.fullName) : null,
      status: row.status != null ? String(row.status) : null,
      deptId,
      jobPositionRowId:
        row.jobPositionRowId != null
          ? String(row.jobPositionRowId).trim() || null
          : null,
    };
  }
}
