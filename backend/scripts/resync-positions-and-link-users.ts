import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { BravoPositionSyncService } from '../src/modules/sync/bravo-position-sync.service';
import { BravoAccountSyncService } from '../src/modules/sync/bravo-account-sync.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const positionSync = app.get(BravoPositionSyncService);
    const accountSync = app.get(BravoAccountSyncService);

    const positions = await positionSync.syncPositions();
    console.log('Position sync:', positions);

    const stored = await accountSync.backfillUserPositionsFromStoredFields();
    console.log('User position backfill (stored):', stored);

    const bravo = await accountSync.backfillExistingUserOrgFields();
    console.log('User org backfill (Bravo):', bravo);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
