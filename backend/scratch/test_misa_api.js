/**
 * MISA eSign - Test Certificates với các cách truyền clientId khác
 * Token đã lấy được. ESRM 401 "Không tìm thấy client" → cần tìm cách đúng
 */

const CLIENT_ID  = '7668ced1-d66a-4875-9673-0bb6fa47c272';
const CLIENT_KEY = '05f727c7-4981-4ef9-883c-8c628b7ca727';
const USER_NAME  = 'esign_test_2025_03@yopmail.com';
const PASSWORD   = '12345678@Abc';
const AUTH_URL   = 'https://testesignappv1.misa.vn/webdev/api/auth/api/v1/auth/login-api';

async function getToken() {
  const r = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: USER_NAME, password: PASSWORD, clientId: CLIENT_ID, clientKey: CLIENT_KEY }),
  });
  const j = await r.json();
  return j?.data?.accessToken;
}

async function tryGet(label, url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  const preview = (j ? JSON.stringify(j) : text).replace(/\s+/g,' ').slice(0, 250);
  console.log(`[${label}] ${r.status} | ${preview}`);
  const certs = j?.data;
  if (Array.isArray(certs) && certs.length > 0) console.log(`✅ ${certs.length} chứng thư!`, JSON.stringify(certs[0], null, 2));
  return j;
}

async function main() {
  console.log('Getting token...');
  const token = await getToken();
  if (!token) { console.log('❌ No token'); return; }
  console.log(`✅ Token: ${token.slice(0,60)}...\n`);

  const ESRM = 'https://testesignappv1.misa.vn/esrm/service/public/general';
  const WEBDEV = 'https://testesignappv1.misa.vn/webdev/api';

  // Thử mọi cách truyền clientId cho ESRM
  await tryGet('ESRM + body clientId trong querystring',
    `${ESRM}/api/v1/Certificates/by-userId?clientId=${CLIENT_ID}&clientKey=${CLIENT_KEY}`,
    { 'AuthorizationRM': token, 'Content-Type': 'application/json' });

  await tryGet('ESRM + Authorization Bearer',
    `${ESRM}/api/v1/Certificates/by-userId`,
    { 'Authorization': `Bearer ${token}`, 'x-clientId': CLIENT_ID, 'x-clientKey': CLIENT_KEY });

  await tryGet('ESRM + client_ prefix headers',
    `${ESRM}/api/v1/Certificates/by-userId`,
    { 'AuthorizationRM': token, 'client_id': CLIENT_ID, 'client_key': CLIENT_KEY });

  // Thử path khác trên webdev (đã lấy token từ webdev nên có thể webdev cũng có certs)
  await tryGet('WEBDEV management + AuthorizationRM',
    `${WEBDEV}/management/api/v1/Certificates/by-userId`,
    { 'AuthorizationRM': token, 'Content-Type': 'application/json' });

  await tryGet('WEBDEV management + Bearer',
    `${WEBDEV}/management/api/v1/Certificates/by-userId`,
    { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' });

  // Thử webdev certificates không có /by-userId
  await tryGet('WEBDEV management certs list',
    `${WEBDEV}/management/api/v1/Certificates`,
    { 'AuthorizationRM': token, 'Content-Type': 'application/json' });

  await tryGet('WEBDEV management certs list Bearer',
    `${WEBDEV}/management/api/v1/Certificates`,
    { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' });

  // Thử ESRM với JWT thay vì AuthorizationRM
  await tryGet('ESRM + JWT header',
    `${ESRM}/api/v1/Certificates/by-userId`,
    { 'JWT': token, 'x-clientId': CLIENT_ID });

  // Thử path public khác
  await tryGet('ESRM public certs',
    `${ESRM}/api/v1/Certificates`,
    { 'AuthorizationRM': token, 'x-clientId': CLIENT_ID, 'x-clientKey': CLIENT_KEY });

  console.log('\nDone.');
}
main();
