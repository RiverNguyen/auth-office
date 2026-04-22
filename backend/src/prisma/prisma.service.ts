import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'async_hooks';

// AsyncLocalStorage lưu `branchId` xuyên suốt request
export const contextStorage = new AsyncLocalStorage<{ branchId?: number }>();

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  // Biến chứa client đã được extends
  public readonly extended: ReturnType<
    typeof PrismaService.prototype.createExtendedClient
  >;

  constructor(private configService: ConfigService) {
    super({
      datasources: {
        db: {
          url: configService.get<string>('DATABASE_URL'),
        },
      },
    });
    this.extended = this.createExtendedClient();
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  private createExtendedClient() {
    return this.$extends({
      query: {
        $allModels: {
          async $allOperations({ args, query }) {
            const ctx = contextStorage.getStore();
            const branchId = ctx?.branchId;

            // Nếu không có Context branchId, Prisma bỏ qua RLS Bypass (tuỳ thiết lập role admin)
            if (!branchId) {
              return query(args);
            }

            // Bọc query trong một $transaction và tự set current_setting của PostgreSQL
            // LƯU Ý: Trong Prisma Extension, query(args) mặc định chạy ngữ cảnh gốc.
            // Để an toàn với transaction, NestJS team thường sử dụng tx.$executeRawUnsafe.
            return this.$transaction(async (tx: any) => {
              await tx.$executeRawUnsafe(`
                SET LOCAL app.current_branch_id = '${branchId}';
              `);

              // Trong thiết kế Prisma Client Extension, query(args) sẽ tiếp tục chạy sau khi Session biến.
              return query(args);
            });
          },
        },
      },
    });
  }
}
