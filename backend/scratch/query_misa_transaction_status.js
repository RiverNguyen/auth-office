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
  const transactionId = 'c11189d8-934d-4889-b7e6-5cf9bcf42ddd';
  const userId = 31; // Vũ Minh Toàn

  try {
    console.log('1. Diagnostic: keys of prisma client:');
    const prismaKeys = Object.keys(prisma).filter(k => !k.startsWith('_'));
    console.log(prismaKeys);

    console.log('2. Querying user signature credentials from User model...');
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        fullName: true,
        digitalSignatureProvider: true,
        digitalSignatureUsername: true,
        digitalSignaturePassword: true
      }
    });

    if (!user) {
      console.error(`User with ID ${userId} not found.`);
      return;
    }

    console.log(`- User: ${user.fullName}`);
    console.log(`- DS Provider: ${user.digitalSignatureProvider}`);
    console.log(`- DS Username: ${user.digitalSignatureUsername}`);

    const userName = user.digitalSignatureUsername;
    const password = decrypt(user.digitalSignaturePassword);

    // Let's get the MISA app config
    // In our diagnostics, we can check if it's called digitalSignatureApp or digitalSignatureApps
    const modelName = prismaKeys.find(k => k.toLowerCase().includes('digitalsignatureapp'));
    console.log(`- Model property name on prisma client: ${modelName}`);

    if (!modelName) {
      console.error('Could not find DigitalSignatureApp model on prisma client.');
      return;
    }

    const app = await prisma[modelName].findFirst({
      where: { code: 'MISA_ESIGN', isEnabled: true },
    });

    if (!app) {
      console.error('MISA eSign is not enabled in digital signature apps.');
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

    console.log(`- MISA eSign Base URL: ${baseURL}`);
    
    // Login to MISA to get accessToken
    const loginUrl = `${authApiUrl}${loginEndpoint}`;
    console.log(`3. Requesting Access Token from: ${loginUrl}`);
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

    // Query status
    const esrmSigningUrl = esrmApiUrl.replace(/\/general\/?$/i, '/signing');
    const statusUrl = `${esrmSigningUrl}/api/v1/Signing/status/${transactionId}`;
    console.log(`4. Querying MISA Transaction Status from: ${statusUrl}`);
    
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
    console.log('RAW TRANSACTION STATUS RESPONSE FROM MISA:');
    try {
      const parsed = JSON.parse(statusText);
      console.log(JSON.stringify(parsed, null, 2));
    } catch {
      console.log(statusText);
    }
    console.log('==================================================');

  } catch (error) {
    console.error('Error executing status check:', error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
