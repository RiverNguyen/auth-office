const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');
const prisma = new PrismaClient();

function getEncryptionKey() {
  const secret = process.env.JWT_SECRET || 'super_secret_key_123';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function decrypt(text) {
  if (!text) return null;
  try {
    const textParts = text.split(':');
    const iv = Buffer.from(textParts.shift(), 'hex');
    const encryptedText = Buffer.from(textParts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', getEncryptionKey(), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString('utf8');
  } catch (e) {
    return `[Error: ${e.message}]`;
  }
}

async function main() {
  try {
    const users = await prisma.user.findMany({
      where: {
        digitalSignatureUsername: { not: null },
        deletedAt: null
      },
      select: {
        id: true,
        fullName: true,
        digitalSignatureProvider: true,
        digitalSignatureUsername: true,
        digitalSignaturePassword: true
      }
    });
    
    console.log(`Found ${users.length} users with digital signature configurations:`);
    users.forEach(user => {
      console.log(`ID: ${user.id} | Name: ${user.fullName}`);
      console.log(`Provider: ${user.digitalSignatureProvider}`);
      console.log(`Username: ${user.digitalSignatureUsername}`);
      console.log(`Password: ${decrypt(user.digitalSignaturePassword)}`);
      console.log('------------------------------------------');
    });
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
