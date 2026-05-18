const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const fs = require('fs');
const path = require('path');

async function main() {
  try {
    const user = await prisma.user.findUnique({
      where: { id: 31 },
      select: {
        id: true,
        fullName: true,
        signatureImage: true
      }
    });

    console.log('==================================================');
    console.log(`USER SIGNATURE IMAGE CHECK:`);
    console.log(`User ID: ${user.id}`);
    console.log(`Full Name: ${user.fullName}`);
    console.log(`Signature Image Field: "${user.signatureImage}"`);
    if (user.signatureImage) {
      const fullPath = path.join(__dirname, '..', user.signatureImage.replace(/^\/+/, ''));
      console.log(`Full Path on Disk: ${fullPath}`);
      console.log(`File Exists: ${fs.existsSync(fullPath) ? 'YES' : 'NO'}`);
      if (fs.existsSync(fullPath)) {
        const stats = fs.statSync(fullPath);
        console.log(`File Size: ${stats.size} bytes`);
      }
    } else {
      console.log('No signatureImage path configured for this user!');
    }
    console.log('==================================================');
  } catch (error) {
    console.error('Error querying user:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
