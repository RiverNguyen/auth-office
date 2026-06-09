import * as sql from 'mssql';

async function main() {
  const pool = new sql.ConnectionPool({
    server: process.env.SQLSERVER_HOST ?? '',
    port: Number(process.env.SQLSERVER_PORT ?? 1433),
    database: process.env.SQLSERVER_DATABASE ?? '',
    user: process.env.SQLSERVER_USER ?? '',
    password: process.env.SQLSERVER_PASSWORD ?? '',
    connectionTimeout: Number(process.env.SQLSERVER_CONNECTION_TIMEOUT ?? 5000),
    requestTimeout: Number(process.env.SQLSERVER_REQUEST_TIMEOUT ?? 10000),
    options: {
      encrypt: process.env.SQLSERVER_ENCRYPT === 'true',
      trustServerCertificate: process.env.SQLSERVER_TRUST_CERT === 'true',
    },
  });
  await pool.connect();

  const all = await pool.request().query(`
    SELECT Id, ParentId, IsGroup, IsActive, RowId, Code, Name, Type
    FROM dbo.vB20HrmOther_JobPosition
    WHERE ISNULL(IsActive, 0) = 1
      AND Code IS NOT NULL
      AND LTRIM(RTRIM(Code)) <> ''
    ORDER BY Id
  `);

  const rows = all.recordset as Array<{
    Id: number;
    ParentId: number | null;
    IsGroup: number | null;
    Code: string;
    Name: string;
    Type: string | null;
    RowId: string | null;
  }>;

  const alpha = rows.filter((r) => /[A-Za-z]/.test(r.Code));
  const leaf = rows.filter((r) => !r.IsGroup);
  const leafAlpha = leaf.filter((r) => /[A-Za-z]/.test(r.Code));

  console.log('total active with code:', rows.length);
  console.log('alpha codes:', alpha.length);
  console.log('IsGroup=0:', leaf.length, 'alpha in leaf:', leafAlpha.length);
  console.log('alpha samples:', alpha.slice(0, 25));
  console.log('leaf numeric samples:', leaf.filter((r) => !/[A-Za-z]/.test(r.Code)).slice(0, 5));

  const currentQuery = await pool.request().query(`
    SELECT Id, Code, Name, RowId, Type, IsGroup
    FROM dbo.vB20HrmOther_JobPosition
    WHERE
      ISNULL(IsGroup, 0) = 0
      AND ISNULL(IsActive, 0) = 1
      AND Code IS NOT NULL
      AND LTRIM(RTRIM(Code)) <> ''
      AND Name IS NOT NULL
      AND LTRIM(RTRIM(Name)) <> ''
    ORDER BY Id
  `);
  console.log('current sync query count:', currentQuery.recordset.length);

  await pool.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
