const crypto = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });
const { PrismaClient } = require('@prisma/client');
const BASE = 'https://testesignappv1.misa.vn';

function decrypt(text) {
  const key = crypto.createHash('sha256').update(String(process.env.JWT_SECRET || 'super_secret_key_123')).digest();
  const [ivHex, ...rest] = text.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(Buffer.from(rest.join(':'), 'hex')), decipher.final()]).toString('utf8');
}

async function main() {
  const p = new PrismaClient();
  const app = (await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } }))?.apiConfig || {};
  const user = await p.user.findFirst({ where: { username: 'toanvm' } });
  const clientId = app.clientId;
  const clientKey = app.clientSecret;
  const password = decrypt(user.digitalSignaturePassword);
  const login = await (await fetch(`${BASE}/webdev/api/auth/api/v1/auth/login-api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: user.digitalSignatureUsername, password, clientId, clientKey }),
  })).json();
  const access = login.data?.accessToken;
  const remote = login.data?.remoteSigningAccessToken;
  const certAlias = '9ebbeacb-f030-413a-88bb-d394cacbb986';
  const url = `${BASE}/webdev/api/management/api/v1/signature-image/by-cert?certAlias=${certAlias}`;

  const variants = [
    { label: 'Bearer access', headers: { Authorization: `Bearer ${access}` } },
    { label: 'Bearer remote', headers: { Authorization: `Bearer ${remote}` } },
    { label: 'RM access', headers: { AuthorizationRM: access } },
    { label: 'RM Bearer access', headers: { AuthorizationRM: `Bearer ${access}` } },
    { label: 'x-client + Bearer access', headers: { 'x-clientId': clientId, 'x-clientKey': clientKey, Authorization: `Bearer ${access}` } },
    { label: 'x-client + RM access', headers: { 'x-clientId': clientId, 'x-clientKey': clientKey, AuthorizationRM: `Bearer ${access}` } },
    { label: 'clientId header + access query', headers: { clientId, clientKey }, url: `${url}&accessToken=${encodeURIComponent(access)}` },
    { label: 'all headers', headers: { 'x-clientId': clientId, 'x-clientKey': clientKey, clientId, clientKey, Authorization: `Bearer ${access}`, AuthorizationRM: `Bearer ${access}` } },
  ];

  for (const v of variants) {
    const res = await fetch(v.url || url, { headers: v.headers });
    const text = await res.text();
    console.log(`\n${v.label}: HTTP ${res.status} len=${text.length}`);
    console.log(text.slice(0, 500));
  }
  await p.$disconnect();
}
main();
