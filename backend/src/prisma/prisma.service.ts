import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'async_hooks';
import { isSqlServer, resolveDatabaseUrl } from '../utils/prisma-db.util';
import {
  parseMssqlResult,
  stringifyMssqlArgs,
} from '../utils/prisma-json.util';

// AsyncLocalStorage lưu `branchId` xuyên suốt request
export const contextStorage = new AsyncLocalStorage<{ branchId?: number }>();

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private configService: ConfigService) {
    const databaseUrl = resolveDatabaseUrl({
      DATABASE_URL: configService.get<string>('DATABASE_URL'),
      DATABASE_URL_MSSQL: configService.get<string>('DATABASE_URL_MSSQL'),
      DB_PROVIDER: configService.get<string>('DB_PROVIDER'),
    });

    // Giữ process.env đồng bộ cho isSqlServer() và các helper khác
    process.env.DATABASE_URL = databaseUrl;
    if (configService.get<string>('DB_PROVIDER')) {
      process.env.DB_PROVIDER = configService.get<string>('DB_PROVIDER')!;
    }

    super({
      datasources: {
        db: {
          url: databaseUrl,
        },
      },
      transactionOptions: {
        maxWait: 10000,
        timeout: 30000,
      },
    });

    // Mọi query đi qua extension (JSON stringify/parse cho MSSQL)
    const extended = this.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, args, query }) {
            const preparedArgs = stringifyMssqlArgs(
              model,
              args as Record<string, unknown>,
            );

            const runQuery = async () => {
              const result = await query(preparedArgs);
              return parseMssqlResult(model, result);
            };

            const ctx = contextStorage.getStore();
            const branchId = ctx?.branchId;

            // MSSQL trial: no Postgres RLS session vars
            if (!branchId || isSqlServer()) {
              return runQuery();
            }

            return extended.$transaction(async (tx) => {
              await tx.$executeRawUnsafe(`
                SET LOCAL app.current_branch_id = '${branchId}';
              `);
              const result = await query(preparedArgs);
              return parseMssqlResult(model, result);
            });
          },
        },
      },
    });

    return extended as unknown as PrismaService;
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
