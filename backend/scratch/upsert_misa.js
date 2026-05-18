const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  const app = await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  if (!app) { console.log('Not found'); return; }
  
  const cfg = (app.apiConfig || {});
  // Cập nhật các URL dựa trên kết quả test thực tế
  cfg.initApiUrl       = 'https://testesignappv1.misa.vn';
  cfg.authApiUrl       = 'https://testesignappv1.misa.vn/webdev/api/auth';
  cfg.esrmApiUrl       = 'https://testesignappv1.misa.vn/esrm/service/public/general';
  cfg.loginEndpoint    = '/api/v1/auth/login-api';
  cfg.credentialMode   = 'body'; // clientId+clientKey đi trong body, không phải header
  
  const updated = await p.digitalSignatureApp.update({
    where: { id: app.id },
    data: { apiConfig: cfg }
  });
  console.log('✅ Updated apiConfig:', JSON.stringify(updated.apiConfig, null, 2));
}

main().catch(console.error).finally(() => p.$disconnect());
