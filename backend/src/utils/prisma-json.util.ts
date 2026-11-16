import { Prisma } from '@prisma/client';
import { isSqlServer } from './prisma-db.util';

/** Write JSON columns — string on MSSQL, native Json on Postgres. */
export function jsonInput<T>(value: T | null | undefined): any {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (isSqlServer()) return JSON.stringify(value);
  return value;
}

export function parseJsonValue<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

export const MSSQL_JSON_FIELDS: Record<string, string[]> = {
  User: ['bravoDepartmentIds', 'bravoDepartmentNames', 'misaSignatureImages'],
  AiChatHistory: ['sessionsPayload'],
  Workflow: ['bravoDepartmentIds', 'bravoDepartmentNames'],
  WorkflowStep: ['conditions'],
  Document: [
    'receiverDepartmentIds',
    'receiverBravoDepartmentIds',
    'specificAssignees',
    'stepInitialSignOverrides',
  ],
  DocAttachment: ['signatureZones'],
  DocPublish: ['distributionList', 'emailRecipients'],
  DocHistory: ['oldData', 'newData'],
  SystemLog: ['requestData'],
  SignDelegation: ['scope'],
  AISearchIndex: ['metadata'],
  Domain: ['bravoDepartmentIds'],
  DigitalSignatureApp: ['apiConfig'],
  SigningSession: ['initPayload', 'callbackPayload'],
};

function stringifyRow(model: string, row: Record<string, unknown>) {
  const fields = MSSQL_JSON_FIELDS[model];
  if (!fields) return row;
  const out = { ...row };
  for (const field of fields) {
    const val = out[field];
    if (val !== undefined && val !== null && typeof val !== 'string') {
      out[field] = JSON.stringify(val);
    }
  }
  return out;
}

let relationMap: Record<string, Record<string, string>> | null = null;

/** Quan hệ của model (field → model con) lấy từ Prisma DMMF, để đi xuống include lồng nhau. */
function relationsOf(model: string): Record<string, string> {
  relationMap ??= Object.fromEntries(
    Prisma.dmmf.datamodel.models.map((m) => [
      m.name,
      Object.fromEntries(
        m.fields.filter((f) => f.kind === 'object').map((f) => [f.name, f.type]),
      ),
    ]),
  );
  return relationMap[model] ?? {};
}

function parseRow(model: string, row: unknown): unknown {
  if (!row || typeof row !== 'object') return row;
  const out = { ...(row as Record<string, unknown>) };
  // Parse cả bản ghi lồng (include/select relation), không chỉ cấp ngoài cùng
  for (const [field, childModel] of Object.entries(relationsOf(model))) {
    const rel = out[field];
    if (Array.isArray(rel)) out[field] = rel.map((r) => parseRow(childModel, r));
    else if (rel && typeof rel === 'object') out[field] = parseRow(childModel, rel);
  }
  const fields = MSSQL_JSON_FIELDS[model];
  if (!fields) return out;
  for (const field of fields) {
    const val = out[field];
    if (typeof val === 'string') {
      try {
        out[field] = JSON.parse(val);
      } catch {
        /* keep string */
      }
    }
  }
  return out;
}

function walkArgsData(model: string, data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) {
    return data.map((item) => walkArgsData(model, item));
  }
  const row = stringifyRow(model, data as Record<string, unknown>);
  for (const [field, childModel] of Object.entries(relationsOf(model))) {
    const rel = row[field];
    if (!rel || typeof rel !== 'object') continue;
    const relObj = rel as Record<string, unknown>;
    if (Array.isArray(relObj.create)) {
      relObj.create = relObj.create.map((item) => walkArgsData(childModel, item));
    } else if (relObj.create && typeof relObj.create === 'object') {
      relObj.create = walkArgsData(childModel, relObj.create);
    }
    if (
      relObj.createMany &&
      typeof relObj.createMany === 'object' &&
      Array.isArray((relObj.createMany as { data?: unknown[] }).data)
    ) {
      const createMany = relObj.createMany as { data: unknown[] };
      relObj.createMany = {
        ...createMany,
        data: createMany.data.map((item) => walkArgsData(childModel, item)),
      };
    }
  }
  return row;
}

export function stringifyMssqlArgs(model: string, args: Record<string, unknown>) {
  if (!isSqlServer()) return args;
  const next = { ...args };
  if (next.data !== undefined) {
    next.data = walkArgsData(model, next.data);
  }
  if (Array.isArray(next.data)) {
    next.data = next.data.map((item) =>
      walkArgsData(model, item),
    );
  }
  return next;
}

export function parseMssqlResult(model: string, result: unknown): unknown {
  if (!isSqlServer() || result === null || result === undefined) return result;
  if (Array.isArray(result)) {
    return result.map((row) => parseRow(model, row));
  }
  if (typeof result === 'object' && 'count' in (result as object)) {
    return result;
  }
  return parseRow(model, result);
}
