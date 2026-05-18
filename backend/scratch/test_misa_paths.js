async function testPaths() {
  const baseURL = 'https://testesignappv1.misa.vn';
  const clientId = 'ae60ffcb-817e-474c-a4a3-212ca13a7984';
  const clientSecret = 'e4f9a275-38c9-4475-9cb6-5436d6aae3e7';
  const userName = 'esign_test_2025_03@yopmail.com';
  const password = '12345678@Abc';

  const loginPaths = [
    '/webdev/api/auth/api/v1/auth/login-api',
    '/api/auth/api/v1/auth/login-api'
  ];

  let token = null;
  console.log('--- 1. Testing Login Paths ---');
  for (const path of loginPaths) {
    const url = `${baseURL}${path}`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userName, password })
      });
      console.log(`POST ${path} -> HTTP ${res.status}`);
      if (res.ok) {
        const data = await res.json();
        const t = data.data?.accessToken || data.accessToken;
        if (t) {
          console.log(`   Success! Token found.`);
          token = t;
        }
      }
    } catch (err) {
      console.log(`   Error POST ${path}: ${err.message}`);
    }
  }

  if (!token) {
    console.log('No token obtained, cannot test certificates.');
    return;
  }

  const certsPaths = [
    '/esrm/service/public/general/api/v1/Certificates/by-userId',
    '/external/esrm/service/general/api/v1/Certificates/by-userId'
  ];

  console.log('\n--- 2. Testing Certificates Paths ---');
  for (const path of certsPaths) {
    const url = `${baseURL}${path}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'x-clientId': clientId,
          'x-clientKey': clientSecret,
          'AuthorizationRM': token // without Bearer
        }
      });
      console.log(`GET ${path} (without Bearer) -> HTTP ${res.status}`);
      const text = await res.text();
      console.log(`   Response length: ${text.length}`);
      console.log(`   Response preview: ${text.slice(0, 300)}`);
    } catch (err) {
      console.log(`   Error GET ${path}: ${err.message}`);
    }
  }

  console.log('\n--- 3. Testing Certificates Paths WITH Bearer ---');
  for (const path of certsPaths) {
    const url = `${baseURL}${path}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'x-clientId': clientId,
          'x-clientKey': clientSecret,
          'AuthorizationRM': `Bearer ${token}` // with Bearer
        }
      });
      console.log(`GET ${path} (with Bearer) -> HTTP ${res.status}`);
      const text = await res.text();
      console.log(`   Response length: ${text.length}`);
      console.log(`   Response preview: ${text.slice(0, 300)}`);
    } catch (err) {
      console.log(`   Error GET ${path}: ${err.message}`);
    }
  }
}

testPaths();
