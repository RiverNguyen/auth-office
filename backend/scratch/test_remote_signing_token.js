async function testRemoteToken() {
  const baseURL = 'https://testesignappv1.misa.vn';
  const clientId = 'ae60ffcb-817e-474c-a4a3-212ca13a7984';
  const clientSecret = 'e4f9a275-38c9-4475-9cb6-5436d6aae3e7';
  const userName = 'esign_test_2025_03@yopmail.com';
  const password = '12345678@Abc';

  console.log('--- 1. Login to retrieve both tokens ---');
  const loginUrl = `${baseURL}/webdev/api/auth/api/v1/auth/login-api`;
  const loginRes = await fetch(loginUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-clientId': clientId,
      'x-clientKey': clientSecret
    },
    body: JSON.stringify({ userName, password })
  });

  const loginData = await loginRes.json();
  console.log('Login Response:', JSON.stringify(loginData, null, 2).slice(0, 800));

  const accessToken = loginData.data?.accessToken;
  const remoteSigningAccessToken = loginData.data?.remoteSigningAccessToken;

  console.log('\n--- Decoded accessToken Payload ---');
  if (accessToken) {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64').toString('utf8'));
    console.log(payload);
  }

  console.log('\n--- Decoded remoteSigningAccessToken Payload ---');
  if (remoteSigningAccessToken) {
    const payload = JSON.parse(Buffer.from(remoteSigningAccessToken.split('.')[1], 'base64').toString('utf8'));
    console.log(payload);
  } else {
    console.log('remoteSigningAccessToken is NULL/UNDEFINED!');
  }

  const certsUrl = `${baseURL}/external/esrm/service/general/api/v1/Certificates/by-userId`;

  if (remoteSigningAccessToken) {
    console.log('\n--- 2. Call Certificates API with remoteSigningAccessToken ---');
    const res = await fetch(certsUrl, {
      method: 'GET',
      headers: {
        'x-clientId': clientId,
        'x-clientKey': clientSecret,
        'AuthorizationRM': `Bearer ${remoteSigningAccessToken}`
      }
    });
    console.log('HTTP Status:', res.status);
    const text = await res.text();
    console.log('Response:', text);
  }
}

testRemoteToken();
