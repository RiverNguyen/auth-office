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
  const remote = login.data.remoteSigningAccessToken;
  const userId = login.data.user?.id;
  const cert = '9ebbeacb-f030-413a-88bb-d394cacbb986';

  const urls = [
    `https://testesignappv1.misa.vn/webdev/api/management/api/v1/signature-image/by-cert?certAlias=${cert}`,
    `https://testesignappv1.misa.vn/webdev/api/management/api/v1/esign/signature-images?certAlias=${cert}`,
    `https://testesignappv1.misa.vn/webdev/api/management/api/v1/EsignUserSignature/by-userId?userId=${userId}`,
    `https://testesignappv1.misa.vn/webdev/api/management/api/v1/UserSignatureImage/by-userId?userId=${userId}`,
    `https://testesignappv1.misa.vn/webdev/api/management/api/v1/Signatures/by-userId`,
  ];

  for (const url of urls) {
    for (const [name, token] of [
      ['access', access],
      ['remote', remote],
    ]) {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-clientId': app.clientId,
          'x-clientKey': app.clientSecret,
          AuthorizationRM: `Bearer ${token}`,
          Authorization: `Bearer ${token}`,
        },
      });
      const t = await res.text();
      console.log(`${name} ${res.status} ${url.split('/').slice(-2).join('/')} | ${t.slice(0, 200)}`);
    }
  }
  await p.$disconnect();
}
main();
