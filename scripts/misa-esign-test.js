/* eslint-disable no-console */
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const ask = (question) => new Promise((resolve) => rl.question(question, resolve));

const toJson = (obj) => JSON.stringify(obj);

const pick = (obj, path, fallback) => {
  try {
    return path.split('.').reduce((acc, key) => (acc ? acc[key] : undefined), obj) ?? fallback;
  } catch {
    return fallback;
  }
};

async function main() {
  const baseUrl = (await ask('Backend base URL (default http://localhost:4000): ')) || 'http://localhost:4000';
  const username = await ask('E-Office username/email: ');
  const password = await ask('E-Office password: ');

  const authRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: toJson({ username, password }),
  });
  const authJson = await authRes.json();
  const jwt = pick(authJson, 'data.accessToken', authJson.accessToken);
  if (!jwt) throw new Error('No JWT returned from /auth/login');
  console.log('Logged in OK');

  const headers = { Authorization: `Bearer ${jwt}` };

  const providersRes = await fetch(`${baseUrl}/api/v1/signatures/providers`, { headers });
  const providersJson = await providersRes.json();
  console.log('Providers:', (providersJson?.data?.providers || []).map((p) => `${p.code}:${p.enabled}`));

  const misaUser = await ask('MISA ID (email/phone): ');
  const misaPass = await ask('MISA password: ');

  const misaLoginRes = await fetch(`${baseUrl}/api/v1/misa-esign/login`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: toJson({ userName: misaUser, password: misaPass }),
  });
  const misaLoginJson = await misaLoginRes.json();

  let misaToken = misaLoginJson.accessToken;
  if (misaLoginJson.requiresOtp) {
    console.log('MISA OTP required');
    const otp = await ask('Enter OTP SMS: ');
    const otpRes = await fetch(`${baseUrl}/api/v1/misa-esign/verify-otp`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: toJson({ userName: misaLoginJson.userName || misaUser, code: otp, otpType: 1 }),
    });
    const otpJson = await otpRes.json();
    misaToken = otpJson.accessToken;
  }

  if (!misaToken) throw new Error('No MISA access token');

  const certsRes = await fetch(`${baseUrl}/api/v1/misa-esign/certificates`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: toJson({ accessToken: misaToken }),
  });
  const certsJson = await certsRes.json();
  const certs = certsJson?.data || [];
  console.log(`MISA cert count: ${certs.length}`);
  if (certs.length > 0) {
    const first = certs[0];
    const label = first.certName || first.subjectName || first.serialNumber || 'N/A';
    console.log(`First cert: ${label}`);
  }

  const docIdRaw = await ask('Document ID to initiate signing (blank to skip): ');
  if (docIdRaw) {
    const certId = certs[0]?.certKey || certs[0]?.id;
    if (!certId) throw new Error('No certId found in first certificate');
    const initRes = await fetch(`${baseUrl}/api/v1/misa-esign/initiate`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: toJson({ documentId: Number(docIdRaw), certificateId: certId, accessToken: misaToken }),
    });
    const initJson = await initRes.json();
    console.log(`Transaction ID: ${initJson.transactionId}`);
  }

  rl.close();
}

main().catch((err) => {
  console.error(err.message || err);
  rl.close();
});
