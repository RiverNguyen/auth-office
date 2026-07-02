/**
 * Copy data PostgreSQL -> SQL Server without touching source Postgres.
 *
 * Usage:
 *   1. docker compose -f docker-compose.mssql.yml up -d
 *   2. cp backend/.env.mssql.example backend/.env.mssql  (adjust if needed)
 *   3. npm run db:push:mssql
 *   4. npm run db:migrate:pg-to-mssql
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

const MSSQL_URL = process.env.DATABASE_URL_MSSQL;

/** Insert order respects FK dependencies (parents before children). */
const TABLE_ORDER = [
  'branches',
  'permissions',
  'roles',
  'positions',
  'departments',
  'domains',
  'department_domains',
  'department_groups',
  'customers',
  'document_categories',
  'workflows',
  'workflow_steps',
  'workflow_step_assignees',
  'users',
  'department_group_members',
  'password_history',
  'document_types',
  'documents',
  'doc_attachments',
  'doc_approvals',
  'doc_signatures',
  'doc_publish',
  'doc_history',
  'doc_revisions',
  'notifications',
  'system_logs',
  'user_certificates',
  'sign_delegations',
  'ai_search_index',
  'ai_chat_histories',
  'system_settings',
  'document_archives',
  'digital_signature_apps',
  'signing_sessions',
  'password_resets',
  'user_device_tokens',
  'role_permissions',
  'document_repository_folders',
  'document_repository_files',
  'document_repository_file_viewers',
] as const;

const IDENTITY_TABLES = new Set<string>(
  TABLE_ORDER.filter((t) => t !== 'signing_sessions'),
);

function parseMssqlUrl(url: string): sql.config {
  const raw = url.replace(/^sqlserver:\/\//, '');
  const parts = raw.split(';').filter(Boolean);
  const cfg: sql.config = {
    server: 'localhost',
    options: {
      encrypt: true,
      trustServerCertificate: true,
    },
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
    else if (k === 'encrypt') {
      cfg.options!.encrypt = value === 'true';
    } else if (k === 'trustservercertificate') {
      cfg.options!.trustServerCertificate = value === 'true';
    }
  }

  if (!cfg.server && parts[0]?.includes(':')) {
    const [host, port] = parts[0].split(':');
    cfg.server = host;
    cfg.port = Number(port);
  } else if (!cfg.server && parts[0]) {
    cfg.server = parts[0];
  }

  return cfg;
}

function normalizeCell(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

function sqlLiteral(value: unknown): string {
  const v = normalizeCell(value);
  if (v === null) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (v instanceof Date) {
    return `'${v.toISOString().slice(0, 23).replace('T', ' ')}'`;
  }
  if (Buffer.isBuffer(v)) return `0x${v.toString('hex')}`;
  const text = String(v).replace(/'/g, "''");
  return `N'${text}'`;
}

function buildInsertBatch(
  table: string,
  columns: string[],
  rows: Record<string, unknown>[],
  useIdentity: boolean,
): string {
  const colList = columns.map((c) => `[${c}]`).join(', ');
  const valueGroups = rows
    .map((row) => {
      const vals = columns.map((col) => sqlLiteral(row[col]));
      return `(${vals.join(', ')})`;
    })
    .join(',\n');

  const insert = `INSERT INTO [${table}] (${colList}) VALUES\n${valueGroups};`;
  if (!useIdentity) return insert;
  return `SET IDENTITY_INSERT [${table}] ON;\n${insert}\nSET IDENTITY_INSERT [${table}] OFF;`;
}

async function tableExists(
  pool: sql.ConnectionPool,
  table: string,
): Promise<boolean> {
  const res = await pool
    .request()
    .input('table', sql.NVarChar, table)
    .query(
      `SELECT 1 AS ok FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = @table`,
    );
  return (res.recordset?.length ?? 0) > 0;
}

async function getRowCount(
  pool: sql.ConnectionPool,
  table: string,
): Promise<number> {
  const res = await pool
    .request()
    .query(`SELECT COUNT(*) AS c FROM [${table}]`);
  return Number(res.recordset[0]?.c ?? 0);
}

async function disableAllConstraints(pool: sql.ConnectionPool) {
  await pool.request().query(`
    EXEC sp_MSforeachtable 'ALTER TABLE ? NOCHECK CONSTRAINT ALL';
  `);
}

async function enableAllConstraints(pool: sql.ConnectionPool) {
  await pool.request().query(`
    EXEC sp_MSforeachtable 'ALTER TABLE ? WITH CHECK CHECK CONSTRAINT ALL';
  `);
}

async function reseedIdentity(
  pool: sql.ConnectionPool,
  table: string,
  pg: PgClient,
) {
  if (!IDENTITY_TABLES.has(table)) return;
  const maxRes = await pg.query(
    `SELECT COALESCE(MAX(id), 0) AS max_id FROM "${table}"`,
  );
  const maxId = Number(maxRes.rows[0]?.max_id ?? 0);
  if (maxId > 0) {
    await pool
      .request()
      .query(`DBCC CHECKIDENT ('[${table}]', RESEED, ${maxId})`);
  }
}

async function copyTable(
  pg: PgClient,
  pool: sql.ConnectionPool,
  table: string,
): Promise<{ copied: number; skipped: boolean }> {
  if (!(await tableExists(pool, table))) {
    console.warn(
      `  skip ${table}: table not found on SQL Server (run db:push:mssql first)`,
    );
    return { copied: 0, skipped: true };
  }

  const existing = await getRowCount(pool, table);
  if (existing > 0) {
    console.log(`  skip ${table}: already has ${existing} rows`);
    return { copied: 0, skipped: true };
  }

  const { rows } = await pg.query(`SELECT * FROM "${table}"`);
  if (!rows.length) {
    console.log(`  ${table}: 0 rows`);
    return { copied: 0, skipped: false };
  }

  const columns = Object.keys(rows[0] as Record<string, unknown>);
  const useIdentity = IDENTITY_TABLES.has(table);
  const chunkSize = 50;
  let copied = 0;

  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize) as Record<string, unknown>[];
    const batchSql = buildInsertBatch(table, columns, chunk, useIdentity);
    await pool.request().batch(batchSql);
    copied += chunk.length;
  }

  await reseedIdentity(pool, table, pg);
  console.log(`  ${table}: copied ${copied} rows`);
  return { copied, skipped: false };
}

async function main() {
  if (!MSSQL_URL) {
    throw new Error(
      'DATABASE_URL_MSSQL is required (see backend/.env.mssql.example)',
    );
  }

  console.log('Source (Postgres):', PG_URL.replace(/:[^:@]+@/, ':***@'));
  console.log(
    'Target (SQL Server):',
    MSSQL_URL.replace(/password=[^;]+/i, 'password=***'),
  );

  const pg = new PgClient({ connectionString: PG_URL });
  await pg.connect();

  const mssqlConfig = parseMssqlUrl(MSSQL_URL);
  const pool = await sql.connect(mssqlConfig);

  try {
    console.log('\nDisabling FK checks on SQL Server...');
    await disableAllConstraints(pool);

    const summary: { table: string; pg: number; mssql: number }[] = [];

    for (const table of TABLE_ORDER) {
      await copyTable(pg, pool, table);
      const pgCount = Number(
        (await pg.query(`SELECT COUNT(*)::int AS c FROM "${table}"`)).rows[0]
          ?.c ?? 0,
      );
      const msCount = await getRowCount(pool, table);
      summary.push({ table, pg: pgCount, mssql: msCount });
    }

    console.log('\nRe-enabling FK checks...');
    await enableAllConstraints(pool);

    console.log('\n=== Row count comparison ===');
    let mismatches = 0;
    for (const { table, pg: pgC, mssql: msC } of summary) {
      const ok = pgC === msC;
      if (!ok) mismatches += 1;
      console.log(`${ok ? '✓' : '✗'} ${table}: pg=${pgC} mssql=${msC}`);
    }

    if (mismatches > 0) {
      console.warn(
        `\n${mismatches} table(s) with count mismatch — review above.`,
      );
      process.exitCode = 1;
    } else {
      console.log('\nMigration completed. PostgreSQL was not modified.');
    }
  } finally {
    await pg.end();
    await pool.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
