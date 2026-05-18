const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

async function main() {
  const app = await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  if (!app) { console.log('Not found'); return; }
  
  // Tối ưu lại: Chỉ giữ các field cần thiết. 
  // Các URL prefix sẽ được code tự suy luận từ initApiUrl.
  const cfg = {
    clientId: "7668ced1-d66a-4875-9673-0bb6fa47c272",
    clientSecret: "05f727c7-4981-4ef9-883c-8c628b7ca727",
    initApiUrl: "https://testesignappv1.misa.vn",
    timeoutMs: 15000,
    // Xóa các headers/body mẫu không cần thiết vì code đã handle API nội bộ
  };
  
  const updated = await p.digitalSignatureApp.update({
    where: { id: app.id },
    data: { apiConfig: cfg }
  });
  console.log('✅ Cleaned up apiConfig:', JSON.stringify(updated.apiConfig, null, 2));
}

main().catch(console.error).finally(() => p.$disconnect());
