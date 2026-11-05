const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });

const BASE = 'https://testesignappv1.misa.vn';

function decrypt(text) {
  const secret = process.env.JWT_SECRET || 'default_super_secret_key_123';
  const key = crypto.createHash('sha256').update(String(secret)).digest();
  const textParts = text.split(':');
  const iv = Buffer.from(textParts.shift(), 'hex');
  const encryptedText = Buffer.from(textParts.join(':'), 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

async function login(cfg) {
  const url = `${cfg.authApiUrl || BASE + '/webdev/api/auth'}/api/v1/auth/login-api`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userName: cfg.userName,
      password: cfg.password,
      clientId: cfg.clientId,
      clientKey: cfg.clientKey,
    }),
  });
  const data = await res.json();
  const token = data?.data?.remoteSigningAccessToken || data?.data?.accessToken;
  if (!token) throw new Error('login failed: ' + JSON.stringify(data).slice(0, 300));
  return token;
}

async function tryGet(label, url, headers) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text.slice(0, 400); }
    const keys = json && typeof json === 'object' ? Object.keys(json) : [];
    const dataKeys = json?.data && typeof json.data === 'object' && !Array.isArray(json.data)
      ? Object.keys(json.data)
      : Array.isArray(json?.data) ? [`array(${json.data.length})`] : [];
    console.log(`\n[${label}] ${res.status}`);
    console.log('  keys:', keys.join(', '), dataKeys.length ? `data: ${dataKeys.join(', ')}` : '');
    const preview = JSON.stringify(json, null, 2);
    console.log(preview.slice(0, 2500));
    if (preview.length > 2500) console.log('  ...truncated');
    return { status: res.status, json };
  } catch (e) {
    console.log(`\n[${label}] ERR ${e.message}`);
    return null;
  }
}

async function main() {
  const p = new PrismaClient();
  const app = await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } });
  const api = app?.apiConfig || {};
  const clientId = api.clientId || api.xClientId;
  const clientKey = api.clientSecret || api.clientKey || api.xClientKey;
  const user = await p.user.findFirst({
    where: { username: 'toanvm' },
    select: { digitalSignatureUsername: true, digitalSignaturePassword: true },
  });
  const userName = api.userName || user?.digitalSignatureUsername;
  const password = api.password || (user?.digitalSignaturePassword ? decrypt(user.digitalSignaturePassword) : null);
  if (!userName || !password) {
    console.log('No userName/password');
    process.exit(1);
  }
  console.log('Login as', userName, 'pwd len', password?.length);
  const loginUrl = `${api.authApiUrl || BASE + '/webdev/api/auth'}/api/v1/auth/login-api`;
  const loginRes = await fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName, password, clientId, clientKey }),
  });
  const loginJson = await loginRes.json();
  const remoteToken = loginJson?.data?.remoteSigningAccessToken;
  const accessToken = loginJson?.data?.accessToken;
  console.log('remoteToken', remoteToken?.length, 'accessToken', accessToken?.length);
  console.log('login user keys', loginJson?.data?.user ? Object.keys(loginJson.data.user) : 'none');
  console.log('login data keys', loginJson?.data ? Object.keys(loginJson.data) : 'none');
  const token = remoteToken || accessToken;

  const hdr = {
    'Content-Type': 'application/json',
    'x-clientId': clientId,
    'x-clientKey': clientKey,
    AuthorizationRM: token.startsWith('Bearer ') ? token : `Bearer ${token}`,
  };

  const esrm = (api.esrmApiUrl || `${BASE}/external/esrm/service/general`).replace(/\/+$/, '');
  const webdev = `${BASE}/webdev/api`;

  await tryGet('certs by-userId', `${esrm}/api/v1/Certificates/by-userId`, hdr);

  const certsRes = await fetch(`${esrm}/api/v1/Certificates/by-userId`, { headers: hdr });
  const certsJson = await certsRes.json();
  const certs = Array.isArray(certsJson) ? certsJson : (certsJson?.data || []);
  const cert = certs[0];
  if (!cert) {
    console.log('No certs');
    process.exit(0);
  }
  const certAlias = cert.keyAlias || cert.certAlias;
  console.log('\nFirst cert keys:', Object.keys(cert));
  console.log('certAlias:', certAlias);

  await tryGet('cert by-certId', `${esrm}/api/v1/Certificates/by-certId?certAlias=${certAlias}`, hdr);

  const certKey = cert.certKey;
  const paths = [
    `${webdev}/management/api/v1/Signatures`,
    `${webdev}/management/api/v1/Signatures/by-userId`,
    `${webdev}/management/api/v1/SignatureImages`,
    `${webdev}/management/api/v1/SignatureImages/by-userId`,
    `${webdev}/management/api/v1/SignatureImages/by-certId?certAlias=${certAlias}`,
    `${webdev}/management/api/v1/SignatureSamples`,
    `${webdev}/management/api/v1/SignatureSamples/by-userId`,
    `${webdev}/management/api/v1/UserSignatures`,
    `${webdev}/management/api/v1/Certificates/${certAlias}/signatures`,
    `${webdev}/management/api/v1/Certificates/${certAlias}/signature-images`,
    `${esrm}/api/v1/Certificates/${certAlias}/signatures`,
    `${esrm}/api/v1/SignatureSamples/by-userId`,
    `${esrm}/api/v1/SignatureSamples/by-certId?certAlias=${certAlias}`,
    `${BASE}/webdev/api/management/api/v1/signature-image/by-user`,
    `${BASE}/webdev/api/management/api/v1/signature-image?certKey=${certKey}`,
  ];

  for (const tokLabel of ['remote', 'access']) {
    const t = tokLabel === 'remote' ? remoteToken : accessToken;
    if (!t) continue;
    const h = {
      'Content-Type': 'application/json',
      'x-clientId': clientId,
      'x-clientKey': clientKey,
      clientId,
      clientKey,
      AuthorizationRM: t.startsWith('Bearer ') ? t : `Bearer ${t}`,
      Authorization: `Bearer ${t}`,
    };
    console.log(`\n===== TOKEN: ${tokLabel} =====`);
    for (const path of paths.slice(0, 8)) {
      await tryGet(`${tokLabel}:${path.replace(BASE, '')}`, path, h);
    }
  }

  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
