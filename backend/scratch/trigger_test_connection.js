const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('./dist/src/app.module');
const { DigitalSignatureAppsService } = require('./dist/src/modules/digital-signature-apps/digital-signature-apps.service');

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const service = app.get(DigitalSignatureAppsService);
  
  console.log('--- Triggering testConnection(1) in NestJS Context ---');
  try {
    const result = await service.testConnection(1);
    console.log('Result:', JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('Error thrown:', err);
  } finally {
    await app.close();
  }
}

main().catch(console.error);
