import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { UsersService } from '../src/modules/users/users.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const users = app.get(UsersService);
  const started = Date.now();
  const result = await users.findAll(
    { page: 1, limit: 5 },
    {
      sub: 1,
      username: 'admin',
      branchId: 1,
      roleCode: 'ROLE_ADMIN',
      roleId: 1,
      fullName: 'Admin',
    },
  );
  const elapsed = Date.now() - started;
  console.log('ms', elapsed, 'total', result.metadata?.total, 'rows', result.data.length);
  if (result.data[0]) {
    const row = result.data[0] as { username?: string; fullName?: string };
    console.log('sample', row.username, row.fullName);
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
