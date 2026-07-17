import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'async_hooks';
import { resolveDatabaseUrl } from '../utils/prisma-db.util';
import {
  parseMssqlResult,
  stringifyMssqlArgs,
} from '../utils/prisma-json.util';

// AsyncLocalStorage lưu `branchId` xuyên suốt request (dùng khi service cần scope).
export const contextStorage = new AsyncLocalStorage<{ branchId?: number }>();

/** Bổ sung pool params cho Postgres URL nếu chưa có — tránh timeout khi Promise.all. */
function withPostgresPoolParams(url: string): string {
  if (!url.startsWith('postgresql://') && !url.startsWith('postgres://')) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '25');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '20');
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private configService: ConfigService) {
    const databaseUrl = withPostgresPoolParams(
      resolveDatabaseUrl({
        DATABASE_URL: configService.get<string>('DATABASE_URL'),
        DATABASE_URL_MSSQL: configService.get<string>('DATABASE_URL_MSSQL'),
        DB_PROVIDER: configService.get<string>('DB_PROVIDER'),
      }),
    );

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

    // JSON stringify/parse cho MSSQL. Không bọc mỗi query trong $transaction
    // (SET LOCAL RLS) — Promise.all + nhiều request sẽ cạn connection pool.
    // Lọc branch đã làm ở tầng service (where.branchId) / interceptor context.
    const extended = this.$extends({
      query: {
        $allModels: {
          async $allOperations({ model, args, query }) {
            const preparedArgs = stringifyMssqlArgs(
              model,
              args as Record<string, unknown>,
            );
            const result = await query(preparedArgs);
            return parseMssqlResult(model, result);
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
