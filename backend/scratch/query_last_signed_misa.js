const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const crypto = require('crypto');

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
    return null;
  }
}

async function main() {
  try {
    console.log('1. Finding the latest MISA eSign transaction in database...');
    const lastSig = await prisma.docSignature.findFirst({
      where: {
        signMethod: 'MISA_ESIGN',
        status: 'success'
      },
      orderBy: {
        signTime: 'desc'
      },
      include: {
        Signer: true,
        Document: true
      }
    });

    if (!lastSig) {
      console.error('No MISA_ESIGN signatures found in database.');
      return;
    }

    const txMatch = (lastSig.deviceInfo || '').match(/MISA Transaction:\s*([a-f0-9-]+)/i);
    const transactionId = txMatch ? txMatch[1] : null;

    if (!transactionId) {
      console.error(`Found signature record with ID ${lastSig.id} but could not extract transaction ID from: "${lastSig.deviceInfo}"`);
      return;
    }

    console.log(`- Document ID: ${lastSig.documentId} ("${lastSig.Document.title}")`);
    console.log(`- Signer: ${lastSig.Signer.fullName} (ID: ${lastSig.signerId})`);
    console.log(`- Transaction ID extracted: ${transactionId}`);
    console.log(`- Local Sign Time: ${lastSig.signTime}`);

    const user = lastSig.Signer;
    const userName = user.digitalSignatureUsername;
    const password = decrypt(user.digitalSignaturePassword);

    const app = await prisma.digitalSignatureApp.findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      console.error('MISA eSign app configuration is not enabled.');
      return;
    }

    const apiConfig = app.apiConfig || {};
    const baseURL = (apiConfig.initApiUrl || 'https://testesignappv1.misa.vn').replace(/\/+$/, '');
    const isSandbox = baseURL.toLowerCase().includes('testesignapp');
    const defaultAuthPrefix = isSandbox ? '/webdev/api/auth' : '/api/auth';
    const authApiUrl = (apiConfig.authApiUrl || `${baseURL}${defaultAuthPrefix}`).replace(/\/+$/, '');
    const defaultEsrmPrefix = '/external/esrm/service/general';
    const esrmApiUrl = (apiConfig.esrmApiUrl || `${baseURL}${defaultEsrmPrefix}`).replace(/\/+$/, '');
    const clientId = apiConfig.clientId || apiConfig.xClientId;
    const clientKey = apiConfig.clientSecret || apiConfig.clientKey || apiConfig.xClientKey;
    const loginEndpoint = apiConfig.loginEndpoint || '/api/v1/auth/login-api';

    const loginUrl = `${authApiUrl}${loginEndpoint}`;
    console.log(`2. Logging in to MISA Sandbox API at: ${loginUrl}`);
    const loginRes = await fetch(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName, password })
    });

    const loginData = await loginRes.json();
    if (!loginRes.ok || loginData.status?.error) {
      console.error('Failed to log in to MISA API:', loginData);
      return;
    }

    const accessToken = loginData.data?.remoteSigningAccessToken || loginData.data?.accessToken || loginData.accessToken;
    console.log('✅ Access Token retrieved successfully.');

    const esrmSigningUrl = esrmApiUrl.replace(/\/general\/?$/i, '/signing');
    const statusUrl = `${esrmSigningUrl}/api/v1/Signing/status/${transactionId}`;
    console.log(`3. Querying transaction status from MISA: ${statusUrl}`);

    const statusRes = await fetch(statusUrl, {
      method: 'GET',
      headers: {
        'x-clientId': clientId,
        'x-clientKey': clientKey,
        AuthorizationRM: accessToken.startsWith('Bearer ') ? accessToken : `Bearer ${accessToken}`,
      }
    });

    const statusText = await statusRes.text();
    console.log('==================================================');
    console.log('LIVE TRANSACTION STATUS RESPONSE FROM MISA:');
    try {
      const parsed = JSON.parse(statusText);
      console.log(JSON.stringify(parsed, null, 2));
    } catch {
      console.log(statusText);
    }
    console.log('==================================================');

  } catch (error) {
    console.error('Error running status check:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
