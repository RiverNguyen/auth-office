import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { BravoAccountSyncService } from '../src/modules/sync/bravo-account-sync.service';
import { BravoPositionSyncService } from '../src/modules/sync/bravo-position-sync.service';
import { purgeLocalPositions } from './purge-local-positions';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const prisma = app.get(PrismaService);
    const sync = app.get(BravoPositionSyncService);
    const accountSync = app.get(BravoAccountSyncService);

    const before = await prisma.position.count();
    console.log(`Positions before purge: ${before}`);

    const purgeResult = await purgeLocalPositions(prisma);
    console.log(
      `Purged positions: deleted=${purgeResult.deletedPositions}, ` +
        `clearedUsers=${purgeResult.clearedUsers}, ` +
        `clearedWorkflowSteps=${purgeResult.clearedWorkflowSteps}, ` +
        `clearedStepAssignees=${purgeResult.clearedStepAssignees}`,
    );

    const afterPurge = await prisma.position.count();
    console.log(`Positions after purge: ${afterPurge}`);

    console.log('Running Bravo position sync...');
    const syncResult = await sync.syncPositions();
    console.log(
      `Sync done: created=${syncResult.created}, updated=${syncResult.updated}, skipped=${syncResult.skipped}`,
    );
    if (syncResult.errors.length > 0) {
      console.log('Sync notes:');
      for (const err of syncResult.errors.slice(0, 20)) {
        console.log(`  - ${err}`);
      }
      if (syncResult.errors.length > 20) {
        console.log(`  ... and ${syncResult.errors.length - 20} more`);
      }
    }

    const afterSync = await prisma.position.count();
    console.log(`Positions after sync: ${afterSync}`);

    const storedBackfill = await accountSync.backfillUserPositionsFromStoredFields();
    const bravoBackfill = await accountSync.backfillExistingUserOrgFields();
    console.log(
      `User position link: stored=${storedBackfill.updated}, bravo=${bravoBackfill.updated}`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
