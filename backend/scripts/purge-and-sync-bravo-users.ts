import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { BravoAccountSyncService } from '../src/modules/sync/bravo-account-sync.service';
import { purgeNonAdminUsers } from './purge-non-admin-users';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const prisma = app.get(PrismaService);
    const sync = app.get(BravoAccountSyncService);

    const before = await prisma.user.count({ where: { deletedAt: null } });
    console.log(`Users before purge: ${before}`);

    const purgeResult = await purgeNonAdminUsers(prisma);
    console.log(
      `Purged ${purgeResult.deletedUsers} user(s). Kept admin id=${purgeResult.adminId}.`,
    );

    const afterPurge = await prisma.user.count({ where: { deletedAt: null } });
    console.log(`Users after purge: ${afterPurge}`);

    console.log('Running Bravo account sync...');
    const syncResult = await sync.syncAccounts();
    console.log(
      `Sync done: created=${syncResult.created}, skipped=${syncResult.skipped}`,
    );
    if (syncResult.errors.length > 0) {
      console.log('Skipped details:');
      for (const err of syncResult.errors.slice(0, 20)) {
        console.log(`  - ${err}`);
      }
      if (syncResult.errors.length > 20) {
        console.log(`  ... and ${syncResult.errors.length - 20} more`);
      }
    }

    const afterSync = await prisma.user.count({ where: { deletedAt: null } });
    console.log(`Users after sync: ${afterSync}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
