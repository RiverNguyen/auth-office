const crypto = require('crypto');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.local') });
const { PrismaClient } = require('@prisma/client');

function decrypt(text) {
  const key = crypto.createHash('sha256').update(String(process.env.JWT_SECRET)).digest();
  const [ivHex, ...rest] = text.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(Buffer.from(rest.join(':'), 'hex')), decipher.final()]).toString('utf8');
}

function walk(obj, prefix = '') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => walk(v, `${prefix}[${i}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      const isB64 = v.length > 200 && /^[A-Za-z0-9+/=]+$/.test(v.slice(0, 100));
      const isUrl = /^https?:\/\//.test(v);
      if (isB64 || isUrl || /image|sign|photo|avatar|logo/i.test(k)) {
        console.log(p, '=>', isB64 ? `base64(${v.length})` : v.slice(0, 120));
      }
    } else if (typeof v === 'object') {
      walk(v, p);
    }
  }
}

async function main() {
  const p = new PrismaClient();
  const app = (await p.digitalSignatureApp.findFirst({ where: { code: 'MISA_ESIGN' } })).apiConfig;
  const u = await p.user.findFirst({ where: { username: 'toanvm' } });
  const login = await (
    await fetch('https://testesignappv1.misa.vn/webdev/api/auth/api/v1/auth/login-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userName: u.digitalSignatureUsername,
        password: decrypt(u.digitalSignaturePassword),
        clientId: app.clientId,
        clientKey: app.clientSecret,
      }),
    })
  ).json();
  const token = login.data.remoteSigningAccessToken;
  const res = await fetch('https://testesignappv1.misa.vn/external/esrm/service/general/api/v1/Certificates/by-userId', {
    headers: {
      'x-clientId': app.clientId,
      'x-clientKey': app.clientSecret,
      AuthorizationRM: `Bearer ${token}`,
    },
  });
  const certs = await res.json();
  console.log('cert count', certs.length);
  walk(certs[0]);
  await p.$disconnect();
}
main();
