/** True when backend runs against SQL Server (DB_PROVIDER in .env.local). */
export function isSqlServer(): boolean {
  const provider = process.env.DB_PROVIDER?.toLowerCase();
  if (provider === 'sqlserver' || provider === 'mssql') return true;
  const url = process.env.DATABASE_URL ?? '';
  return url.startsWith('sqlserver://') || url.startsWith('sqlserver:');
}

export function resolveDatabaseUrl(env: {
  DATABASE_URL?: string;
  DATABASE_URL_MSSQL?: string;
  DB_PROVIDER?: string;
}): string {
  const provider = env.DB_PROVIDER?.toLowerCase();
  const databaseUrl = env.DATABASE_URL;
  const mssqlUrl = env.DATABASE_URL_MSSQL;

  const useMssql =
    provider === 'sqlserver' ||
    provider === 'mssql' ||
    databaseUrl?.startsWith('sqlserver://') ||
    databaseUrl?.startsWith('sqlserver:');

  if (useMssql) {
    const url = mssqlUrl || databaseUrl;
    if (!url?.startsWith('sqlserver')) {
      throw new Error(
        'DB_PROVIDER=sqlserver nhưng thiếu URL sqlserver://. Chạy: pnpm run start:dev:mssql',
      );
    }
    return url;
  }

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set');
  }
  return databaseUrl;
}

export function containsIns(value: string) {
  return isSqlServer()
    ? { contains: value }
    : { contains: value, mode: 'insensitive' as const };
}

export function equalsIns(value: string) {
  return isSqlServer()
    ? { equals: value }
    : { equals: value, mode: 'insensitive' as const };
}

export function inIns(values: string[]) {
  return isSqlServer()
    ? { in: values }
    : { in: values, mode: 'insensitive' as const };
}

/** JSON array membership — Postgres jsonb vs MSSQL NVARCHAR JSON string. */
export function jsonArrayContains(id: number): any {
  if (isSqlServer()) {
    return { contains: `"${id}"` };
  }
  return { array_contains: id };
}

/** String element inside a JSON array column. */
export function jsonStringArrayContains(value: string): any {
  if (isSqlServer()) {
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return { contains: `"${escaped}"` };
  }
  return { array_contains: value };
}

export function createManySkipDuplicates(): { skipDuplicates?: true } {
  return isSqlServer() ? {} : { skipDuplicates: true as const };
}
