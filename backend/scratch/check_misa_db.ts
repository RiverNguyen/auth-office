
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const app = await prisma.digitalSignatureApp.findFirst({
    where: { code: 'MISA_ESIGN' }
  });
  console.log(JSON.stringify(app, null, 2));
}
main();
