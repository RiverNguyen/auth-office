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

async function tryUrl(label, url, headers) {
  const res = await fetch(url, { headers: { Accept: 'application/json', ...headers } });
  const t = await res.text();
  console.log(`${label} ${res.status} | ${t.slice(0, 300)}`);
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
  const access = login.data.accessToken;
  const base = 'https://testesignappv1.misa.vn/webdev/api/management/api/v1';
  const paths = ['users/me', 'user/me', 'User/me', 'esign/user-profile', 'esign/signature-images', 'SignatureImage', 'signature-images'];
  for (const path of paths) {
    await tryUrl(path, `${base}/${path}`, { Authorization: `Bearer ${access}` });
  }
  await p.$disconnect();
}
main();
