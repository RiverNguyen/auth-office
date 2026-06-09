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

  const cols = await pool.request().query(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME = 'vB20Employee_HrmExplore'
      AND COLUMN_NAME IN ('DeptId0','DeptName0','RowId_JobPosition0','JobTitleName0','Name2')
    ORDER BY COLUMN_NAME
  `);
  console.log('columns:', cols.recordset);

  const sample = await pool.request().query(`
    SELECT TOP 8 Code, Name, Name2, DeptId0, DeptName0, RowId_JobPosition0, JobTitleName0
    FROM dbo.vB20Employee_HrmExplore
    WHERE IsGroup = 0
    ORDER BY Code
  `);
  console.table(sample.recordset);
  await pool.close();
}

main().catch(console.error);
