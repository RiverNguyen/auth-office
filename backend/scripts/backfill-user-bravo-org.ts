import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { BravoAccountSyncService } from '../src/modules/sync/bravo-account-sync.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const sync = app.get(BravoAccountSyncService);
    const result = await sync.backfillExistingUserOrgFields();
    console.log(
      `Backfill done: updated=${result.updated}, skipped=${result.skipped}`,
    );
    if (result.errors.length > 0) {
      for (const err of result.errors) console.log(`  - ${err}`);
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
