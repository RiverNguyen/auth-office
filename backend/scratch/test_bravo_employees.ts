import * as sql from 'mssql';

async function main() {
  const pool = new sql.ConnectionPool({
    server: process.env.SQLSERVER_HOST ?? '',
    port: Number(process.env.SQLSERVER_PORT ?? 1433),
    database: process.env.SQLSERVER_DATABASE ?? '',
    user: process.env.SQLSERVER_USER ?? '',
    password: process.env.SQLSERVER_PASSWORD ?? '',
    options: {
      encrypt: process.env.SQLSERVER_ENCRYPT === 'true',
      trustServerCertificate: process.env.SQLSERVER_TRUST_CERT === 'true',
    },
  });
  await pool.connect();

  const result = await pool.request().query(`
    SELECT TOP 10 Code, Name, Name2, BranchCode, BirthDate
    FROM dbo.vB20Employee_HrmExplore
    ORDER BY Code
  `);

  console.table(result.recordset);
  await pool.close();
}

main().catch(console.error);
