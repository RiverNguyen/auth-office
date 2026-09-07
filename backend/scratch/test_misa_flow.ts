import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const prisma = new PrismaClient();

const secret = process.env.JWT_SECRET || 'default_super_secret_key_123';
function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function decrypt(text: string): string {
  const textParts = text.split(':');
  const iv = Buffer.from(textParts.shift()!, 'hex');
  const encryptedText = Buffer.from(textParts.join(':'), 'hex');
  const decipher = crypto.createDecipheriv(
    'aes-256-cbc',
    getEncryptionKey(),
    iv,
  );
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

async function main() {
  const user = await prisma.user.findFirst({
    where: { username: 'toanvm' },
  });
  if (!user) {
    console.error('User toanvm not found');
    return;
  }

  const app = await prisma.digitalSignatureApp.findFirst({
    where: { code: 'MISA_ESIGN', isEnabled: true },
  });
  if (!app) {
    console.error('MISA eSign app not found');
    return;
  }

  const apiConfig = (app.apiConfig || {}) as any;
  const clientId = apiConfig.clientId || apiConfig.xClientId;
  const clientKey =
    apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;
  const baseURL = (
    apiConfig.initApiUrl || 'https://testesignappv1.misa.vn'
  ).replace(/\/+$/, '');
  const authApiUrl = (
    apiConfig.authApiUrl || `${baseURL}/webdev/api/auth`
  ).replace(/\/+$/, '');
  const esrmApiUrl = (
    apiConfig.esrmApiUrl || `${baseURL}/external/esrm/service/general`
  ).replace(/\/+$/, '');

  const userName = user.digitalSignatureUsername;
  const password = decrypt(user.digitalSignaturePassword);

  // 1. Login
  const loginUrl = `${authApiUrl}/api/v1/auth/login-api`;
  const loginRes = await fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName, password }),
  });
  const loginData = await loginRes.json();
  const accessToken =
    loginData?.data?.remoteSigningAccessToken ||
    loginData?.data?.accessToken ||
    loginData?.accessToken;

  if (!accessToken) {
    console.error('Could not get access token from MISA login:', loginData);
    return;
  }

  // 2. Fetch certificates
  const certsUrl = `${esrmApiUrl}/api/v1/Certificates/by-userId`;
  const certsRes = await fetch(certsUrl, {
    method: 'GET',
    headers: {
      'x-clientId': clientId,
      'x-clientKey': clientKey,
      AuthorizationRM: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  });
  const certsData = await certsRes.json();
  const certs = Array.isArray(certsData) ? certsData : certsData?.data || [];
  const activeCerts = certs.filter((c: any) => {
    const status = String(
      c?.keyStatus || c?.certStatus || 'ACTIVE',
    ).toUpperCase();
    return status === 'ACTIVE';
  });

  if (activeCerts.length === 0) {
    console.error('No ACTIVE certificates found');
    return;
  }

  const cert = activeCerts[0];
  const certAlias = cert.keyAlias || cert.certAlias;
  const certUserId = cert.userId;
  const certValue = cert.certificate;
  const certChain = Array.isArray(cert.certificateChain)
    ? cert.certificateChain
    : [cert.certificateChain].filter(Boolean);

  // 3. Find a PDF attachment that actually exists on disk!
  const attachments = await prisma.docAttachment.findMany({
    where: { fileType: 'pdf', deletedAt: null },
  });

  let attachment: any = null;
  let existingPath = '';
  for (const att of attachments) {
    const pathsToTry = [
      join(process.cwd(), att.filePath.replace(/^\/+/, '')),
      join(process.cwd(), 'uploads', att.filePath.replace(/^\/+/, '')),
    ];
    for (const p of pathsToTry) {
      if (existsSync(p)) {
        attachment = att;
        existingPath = p;
        break;
      }
    }
    if (attachment) break;
  }

  if (!attachment) {
    console.error(
      'No existing PDF attachment found on disk in any path candidate!',
    );
    return;
  }

  console.log('Testing initiate signing with existing PDF:', {
    documentId: attachment.documentId,
    attachmentId: attachment.id,
    filePath: existingPath,
    fileName: attachment.fileName,
  });

  // 4. Hash Document
  const esrmDocumentUrl = esrmApiUrl.replace(/\/general\/?$/i, '/document');
  const hashUrl = `${esrmDocumentUrl}/api/v1/documents/hash`;
  console.log(`\n--- Calling MISA hash PDF: ${hashUrl} ---`);

  const fileBytes = readFileSync(existingPath);
  const fileBase64 = fileBytes.toString('base64');

  const signatureImage =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const signatureInfo = {
    TextColor: 0,
    PositionX: 100,
    PositionY: 100,
    Width: 150,
    Height: 60,
    FontSize: 12,
    Page: 1,
    SignatureName: 'Vũ Minh Toàn',
    HashAlgorithm: 'SHA256',
    SignatureImage: signatureImage,
    LogoImage: signatureImage,
    RenderingMode: 2,
    SignatureDescription: {
      SignedBy: 'Vũ Minh Toàn',
      ShowSignedDate: true,
      Location: 'E-Office',
      Reason: 'Ky van ban E-Office',
      Contact: 'toanvm@bateco.vn',
    },
    SignaturePosInfos: [],
  };

  const hashBody = {
    certificate: certValue,
    certificateChain: certChain,
    pdfDocs: [
      {
        DocumentId: `DOC-${attachment.documentId}-${attachment.id}`,
        FileToSign: fileBase64,
        SignatureInfo: signatureInfo,
      },
    ],
  };

  const hashRes = await fetch(hashUrl, {
    method: 'POST',
    headers: {
      'x-clientId': clientId,
      'x-clientKey': clientKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(hashBody),
  });

  const hashText = await hashRes.text();
  console.log('Hash HTTP Status:', hashRes.status);
  console.log('Hash Body (first 800 chars):', hashText.slice(0, 800));

  let hashData: any;
  try {
    hashData = JSON.parse(hashText);
  } catch (e) {
    console.error('Failed to parse hash response');
    return;
  }

  const pdfDocsResult = hashData?.pdfDocs || hashData?.data?.pdfDocs || [];
  const hashDoc = pdfDocsResult[0];
  const digest = hashDoc?.digest || hashDoc?.Digest;

  if (!hashDoc || !digest) {
    console.error('MISA hash did not return a valid digest.');
    return;
  }

  // 5. Initiate Signing (Signing/hash)
  const esrmSigningUrl = esrmApiUrl.replace(/\/general\/?$/i, '/signing');
  const signUrl = `${esrmSigningUrl}/api/v1/Signing/hash`;
  console.log(`\n--- Calling MISA initiate signing: ${signUrl} ---`);

  const signBody = {
    DataToBeDisplayed: 'Xác nhận ký văn bản trên hệ thống E-Office',
    UserId: certUserId,
    CertAlias: certAlias,
    Documents: [
      {
        DocumentId: hashDoc.documentId || hashDoc.DocumentId,
        FileToSign: digest,
        DocumentName: attachment.fileName,
      },
    ],
  };

  const signRes = await fetch(signUrl, {
    method: 'POST',
    headers: {
      'x-clientId': clientId,
      'x-clientKey': clientKey,
      AuthorizationRM: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(signBody),
  });

  const signText = await signRes.text();
  console.log('Sign HTTP Status:', signRes.status);
  console.log('Sign Body:', signText);

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
