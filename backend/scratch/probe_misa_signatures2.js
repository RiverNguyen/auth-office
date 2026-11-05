const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
const { PrismaClient } = require('@prisma/client');

const BASE = 'https://testesignappv1.misa.vn';

function decrypt(text) {
  const secret = process.env.JWT_SECRET || 'super_secret_key_123';
  const key = crypto.createHash('sha256').update(String(secret)).digest();
  const [ivHex, ...rest] = text.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const encryptedText = Buffer.from(rest.join(':'), 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

async function tryReq(label, url, opts) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(10000) });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text.slice(0, 200); }
    const ok = res.status >= 200 && res.status < 300;
  const hasImg = /image|base64|signature/i.test(text) && text.length > 500;
    console.log(`${ok ? '✅' : '❌'} [${res.status}] ${label}${hasImg ? ' *** HAS IMAGE DATA ***' : ''}`);
    if (ok || res.status === 401) console.log(JSON.stringify(json).slice(0, 800));
  } catch (e) {
    console.log(`ERR ${label}: ${e.message}`);
  }
}

async function main() {
  const p = new PrismaClient();
  const app = (await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } }))?.apiConfig || {};
  const user = await p.user.findFirst({ where: { username: 'toanvm' } });
  const clientId = app.clientId;
  const clientKey = app.clientSecret;
  const userName = user.digitalSignatureUsername;
  const password = decrypt(user.digitalSignaturePassword);

  const loginRes = await fetch(`${BASE}/webdev/api/auth/api/v1/auth/login-api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName, password, clientId, clientKey }),
  });
  const login = await loginRes.json();
  const access = login.data?.accessToken;
  const remote = login.data?.remoteSigningAccessToken;
  const userId = login.data?.user?.id;

  const esrm = `${BASE}/external/esrm/service/general`;
  const hdr = (token) => ({
    'x-clientId': clientId,
    'x-clientKey': clientKey,
    AuthorizationRM: `Bearer ${token}`,
    Authorization: `Bearer ${token}`,
  });

  const certsRes = await fetch(`${esrm}/api/v1/Certificates/by-userId`, { headers: hdr(remote) });
  const certs = await certsRes.json();
  const cert = certs[0];
  const certAlias = cert.keyAlias;
  const certClientId = cert.clientId;
  console.log('certAlias', certAlias, 'certClientId', certClientId, 'misaUserId', userId);

  const paths = [
    `${BASE}/webdev/api/management/api/v1/esign/signature-images`,
    `${BASE}/webdev/api/management/api/v1/esign/signature-images/by-user`,
    `${BASE}/webdev/api/management/api/v1/esign/signature-images/by-cert?certAlias=${certAlias}`,
    `${BASE}/webdev/api/management/api/v1/esign/signature-images?certAlias=${certAlias}`,
    `${BASE}/webdev/api/management/api/v1/EsignUserSignature`,
    `${BASE}/webdev/api/management/api/v1/EsignUserSignature/by-userId`,
    `${BASE}/webdev/api/management/api/v1/EsignUserSignature/GetByUserId?userId=${userId}`,
    `${BASE}/webdev/api/management/api/v1/UserSignatureImage`,
    `${BASE}/webdev/api/management/api/v1/UserSignatureImage/by-userId`,
    `${BASE}/webdev/api/management/api/v1/CertificateSignatureImage?certAlias=${certAlias}`,
    `${BASE}/webdev/api/management/api/v1/CertificateSignatureImage/by-certAlias?certAlias=${certAlias}`,
    `${BASE}/webdev/api/management/api/v1/RemoteSigning/SignatureImages`,
    `${BASE}/webdev/api/management/api/v1/RemoteSigning/SignatureImages/by-userId`,
    `${BASE}/webdev/api/management/api/v1/signature-image`,
    `${BASE}/webdev/api/management/api/v1/signature-image/by-user`,
    `${BASE}/webdev/api/management/api/v1/signature-image/by-cert?certAlias=${certAlias}`,
    `${esrm}/api/v1/SignatureImage/by-userId`,
    `${esrm}/api/v1/SignatureImage/by-certId?certAlias=${certAlias}`,
    `${esrm}/api/v1/SignatureImages/GetByCertId?certAlias=${certAlias}`,
    `${BASE}/external/esrm/service/profile/api/v1/signature-images`,
    `${BASE}/external/esrm/service/profile/api/v1/users/${userId}/signature-images`,
  ];

  for (const tokenName of ['access', 'remote']) {
    const token = tokenName === 'access' ? access : remote;
    console.log(`\n=== ${tokenName} token ===`);
    for (const url of paths) {
      await tryReq(url.replace(BASE, ''), url, { method: 'GET', headers: hdr(token) });
    }
    // try with cert's clientId
    const h2 = {
      'x-clientId': certClientId || clientId,
      'x-clientKey': clientKey,
      AuthorizationRM: `Bearer ${token}`,
    };
    await tryReq('certClientId: signature-image/by-cert', `${BASE}/webdev/api/management/api/v1/signature-image/by-cert?certAlias=${certAlias}`, { method: 'GET', headers: h2 });
  }

  await p.$disconnect();
}

main().catch(console.error);
