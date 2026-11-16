import { parseMssqlResult } from './prisma-json.util';

describe('parseMssqlResult', () => {
  const prev = process.env.DB_PROVIDER;
  afterEach(() => {
    process.env.DB_PROVIDER = prev;
  });

  it('parses JSON columns inside nested relations on SQL Server', () => {
    process.env.DB_PROVIDER = 'sqlserver';
    const result = parseMssqlResult('DocApproval', [
      {
        id: 1,
        Document: {
          receiverDepartmentIds: '[1,2]',
          DocAttachments: [{ signatureZones: '[{"page":1}]' }],
        },
      },
    ]) as any[];

    expect(result[0].Document.receiverDepartmentIds).toEqual([1, 2]);
    expect(result[0].Document.DocAttachments[0].signatureZones).toEqual([{ page: 1 }]);
  });

  it('leaves results untouched on Postgres', () => {
    process.env.DB_PROVIDER = 'postgresql';
    const row = { Document: { receiverDepartmentIds: [1, 2] } };
    expect(parseMssqlResult('DocApproval', row)).toBe(row);
  });
});
