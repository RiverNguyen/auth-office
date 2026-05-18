const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const fs = require('fs');
const path = require('path');

async function main() {
  try {
    const lastSignature = await prisma.docSignature.findFirst({
      where: {
        signMethod: 'MISA_ESIGN',
        status: 'success'
      },
      orderBy: {
        signTime: 'desc'
      },
      include: {
        Document: {
          include: {
            DocAttachments: true
          }
        },
        Signer: true
      }
    });

    if (!lastSignature) {
      console.log('No MISA_ESIGN signatures found in database.');
      return;
    }

    console.log('==================================================');
    console.log('LAST MISA_ESIGN SIGNATURE FOUND:');
    console.log(`Signature ID: ${lastSignature.id}`);
    console.log(`Document ID: ${lastSignature.documentId}`);
    console.log(`Document Title: "${lastSignature.Document.title}"`);
    console.log(`Signer: ${lastSignature.Signer.fullName} (ID: ${lastSignature.signerId})`);
    console.log(`Sign Time: ${lastSignature.signTime}`);
    console.log(`Cert Serial: ${lastSignature.certSerial}`);
    console.log(`Cert Subject: ${lastSignature.certSubject}`);
    console.log(`Signature Hash (Truncated log): ${lastSignature.signatureHash}`);
    console.log(`Device/Transaction Info: ${lastSignature.deviceInfo}`);
    console.log('--------------------------------------------------');
    console.log('ATTACHMENTS FOR THIS DOCUMENT:');

    const attachments = lastSignature.Document.DocAttachments;
    for (const att of attachments) {
      const fullPath = path.join(__dirname, '..', att.filePath);
      const exists = fs.existsSync(fullPath);
      console.log(`- File Name: ${att.fileName}`);
      console.log(`  Path: ${att.filePath}`);
      console.log(`  Full Path: ${fullPath}`);
      console.log(`  File Exists: ${exists ? 'YES' : 'NO'}`);
      if (exists) {
        const stats = fs.statSync(fullPath);
        console.log(`  File Size: ${stats.size} bytes`);
        console.log(`  Last Modified: ${stats.mtime}`);
      }
    }
    console.log('==================================================');
  } catch (error) {
    console.error('Error querying data:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
