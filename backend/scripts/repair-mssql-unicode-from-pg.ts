/**
 * Sửa toàn bộ cột text VARCHAR → NVARCHAR và copy lại tiếng Việt từ Postgres.
 * Xử lý cả UNIQUE constraint / index chặn ALTER COLUMN.
 *
 * Usage: pnpm run db:repair-mssql-unicode
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';
import { Client as PgClient } from 'pg';
import sql from 'mssql';

loadEnv({ path: resolve(__dirname, '../.env.mssql') });
loadEnv({ path: resolve(__dirname, '../.env') });

const PG_URL =
  process.env.PG_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://bateco_admin:secretpassword@localhost:5432/eoffice_local?schema=public';

const MSSQL_URL = process.env.DATABASE_URL_MSSQL || process.env.DATABASE_URL;

/** Cột hiển thị tiếng Việt — bỏ qua code/hash/token/url ASCII thuần */
const TEXT_COLUMNS: Record<string, string[]> = {
  branches: ['name', 'address'],
  permissions: ['name', 'description'],
  roles: ['name', 'description'],
  positions: ['name', 'description'],
  departments: ['name', 'description'],
  domains: ['name'],
  department_groups: ['name'],
  customers: ['full_name', 'address'],
  document_categories: ['name', 'description'],
  workflows: ['name', 'description'],
  workflow_steps: ['step_name'],
  users: ['full_name', 'display_name', 'hometown', 'bravo_job_title_name'],
  document_types: ['name', 'description'],
  documents: ['title', 'document_number', 'rejection_reason'],
  doc_attachments: ['original_name', 'title'],
  document_repository_folders: ['name', 'description'],
  document_repository_files: ['original_name', 'title'],
  notifications: ['title', 'message'],
  system_logs: ['description', 'action', 'module'],
  doc_history: ['description'],
  doc_revisions: ['title', 'change_description'],
  digital_signature_apps: ['name', 'description'],
  document_archives: ['name', 'description'],
};

type IndexInfo = {
  indexName: string;
  constraintName: string | null;
  isUnique: boolean;
  columns: string[];
};

function parseMssqlUrl(url: string): sql.config {
  const raw = url!.replace(/^sqlserver:\/\//, '');
  const parts = raw.split(';').filter(Boolean);
  const cfg: sql.config = {
    server: 'localhost',
    options: { encrypt: true, trustServerCertificate: true },
  };
  for (const part of parts) {
    const [key, ...rest] = part.split('=');
    const value = rest.join('=');
    const k = key.trim().toLowerCase();
    if (k === 'server' || k === 'host') cfg.server = value;
    else if (k === 'port') cfg.port = Number(value);
    else if (k === 'database') cfg.database = value;
    else if (k === 'user' || k === 'username') cfg.user = value;
    else if (k === 'password') cfg.password = value;
  }
  return cfg;
}

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  const text = String(value).replace(/'/g, "''");
  return `N'${text}'`;
}

function nvarcharType(col: string): string {
  if (
    col.includes('description') ||
    col === 'title' ||
    col === 'message' ||
    col === 'address' ||
    col === 'rejection_reason' ||
    col === 'change_description'
  ) {
    return 'NVARCHAR(MAX)';
  }
  return 'NVARCHAR(500)';
}

async function tableExists(pool: sql.ConnectionPool, table: string): Promise<boolean> {
  const res = await pool
    .request()
    .input('table', sql.NVarChar, table)
    .query(
      `SELECT 1 AS ok FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = @table`,
    );
  return (res.recordset?.length ?? 0) > 0;
}

async function getPgColumns(pg: PgClient, table: string): Promise<Set<string>> {
  const { rows } = await pg.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [table],
  );
  return new Set(rows.map((r: { column_name: string }) => r.column_name));
}

async function getIndexesOnColumn(
  pool: sql.ConnectionPool,
  table: string,
  col: string,
): Promise<IndexInfo[]> {
  const { recordset } = await pool.request().input('table', sql.NVarChar, table).query(`
    SELECT
      i.name AS index_name,
      kc.name AS constraint_name,
      i.is_unique,
      i.index_id,
      i.object_id
    FROM sys.indexes i
    INNER JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
    INNER JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    INNER JOIN sys.tables t ON i.object_id = t.object_id
    LEFT JOIN sys.key_constraints kc
      ON kc.parent_object_id = i.object_id AND kc.unique_index_id = i.index_id
    WHERE t.name = @table AND c.name = '${col.replace(/'/g, "''")}'
      AND i.type > 0 AND i.is_primary_key = 0
  `);

  const indexes: IndexInfo[] = [];
  for (const row of recordset) {
    const colsRes = await pool.request().query(`
      SELECT c.name AS col_name
      FROM sys.index_columns ic
      INNER JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
      WHERE ic.object_id = ${row.object_id} AND ic.index_id = ${row.index_id}
      ORDER BY ic.key_ordinal
    `);
    indexes.push({
      indexName: row.index_name as string,
      constraintName: (row.constraint_name as string) || null,
      isUnique: Boolean(row.is_unique),
      columns: colsRes.recordset.map((r: { col_name: string }) => r.col_name),
    });
  }
  return indexes;
}

async function dropIndexOrConstraint(
  pool: sql.ConnectionPool,
  table: string,
  info: IndexInfo,
): Promise<void> {
  if (info.constraintName) {
    await pool
      .request()
      .query(`ALTER TABLE [${table}] DROP CONSTRAINT [${info.constraintName}]`);
    console.log(`    dropped constraint ${info.constraintName}`);
    return;
  }
  await pool.request().query(`DROP INDEX [${info.indexName}] ON [${table}]`);
  console.log(`    dropped index ${info.indexName}`);
}

async function recreateIndexOrConstraint(
  pool: sql.ConnectionPool,
  table: string,
  info: IndexInfo,
): Promise<void> {
  const colList = info.columns.map((c) => `[${c}]`).join(', ');
  if (info.constraintName && info.isUnique) {
    await pool.request().query(`
      ALTER TABLE [${table}] ADD CONSTRAINT [${info.constraintName}] UNIQUE (${colList})
    `);
    console.log(`    recreated constraint ${info.constraintName}`);
    return;
  }
  const unique = info.isUnique ? 'UNIQUE ' : '';
  await pool.request().query(`
    CREATE ${unique}INDEX [${info.indexName}] ON [${table}] (${colList})
  `);
  console.log(`    recreated index ${info.indexName}`);
}

async function alterToNvarchar(
  pool: sql.ConnectionPool,
  table: string,
  col: string,
): Promise<void> {
  const type = nvarcharType(col);
  const indexes = await getIndexesOnColumn(pool, table, col);

  for (const info of indexes) {
    try {
      await dropIndexOrConstraint(pool, table, info);
    } catch (err: any) {
      console.warn(`    skip drop ${info.constraintName || info.indexName}: ${err.message}`);
    }
  }

  try {
    await pool
      .request()
      .query(`ALTER TABLE [${table}] ALTER COLUMN [${col}] ${type} NULL`);
    console.log(`  altered ${table}.${col} → ${type}`);
  } catch (err: any) {
    console.warn(`  skip alter ${table}.${col}: ${err.message}`);
  }

  for (const info of indexes) {
    try {
      await recreateIndexOrConstraint(pool, table, info);
    } catch (err: any) {
      console.warn(
        `    skip recreate ${info.constraintName || info.indexName}: ${err.message}`,
      );
    }
  }
}

async function main() {
  if (!MSSQL_URL?.startsWith('sqlserver')) {
    throw new Error('DATABASE_URL_MSSQL required');
  }

  const pg = new PgClient({ connectionString: PG_URL });
  await pg.connect();
  const pool = await sql.connect(parseMssqlUrl(MSSQL_URL));

  try {
    for (const [table, columns] of Object.entries(TEXT_COLUMNS)) {
      if (!(await tableExists(pool, table))) {
        console.warn(`skip ${table}: not on SQL Server`);
        continue;
      }

      const pgCols = await getPgColumns(pg, table);
      const validColumns = columns.filter((c) => pgCols.has(c));
      if (!validColumns.length) {
        console.warn(`skip ${table}: no matching columns in Postgres`);
        continue;
      }

      console.log(`\n[${table}]`);
      for (const col of validColumns) {
        await alterToNvarchar(pool, table, col);
      }

      const colList = ['id', ...validColumns].map((c) => `"${c}"`).join(', ');
      const { rows } = await pg.query(`SELECT ${colList} FROM "${table}"`);
      let updated = 0;
      for (const row of rows) {
        const sets = validColumns
          .filter((c) => row[c] != null)
          .map((c) => `[${c}] = ${sqlLiteral(row[c])}`)
          .join(', ');
        if (!sets) continue;
        await pool
          .request()
          .query(`UPDATE [${table}] SET ${sets} WHERE [id] = ${row.id}`);
        updated += 1;
      }
      console.log(`✓ ${table}: synced ${updated} rows from Postgres`);
    }
    console.log('\nUnicode repair done. Refresh browser (Ctrl+Shift+R).');
  } finally {
    await pg.end();
    await pool.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
