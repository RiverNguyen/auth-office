async function run() {
  const base = 'http://localhost:8010/api/v1';
  
  console.log('--- Step 1: Logging in as admin ---');
  const loginRes = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'Admin@123' }),
  });
  
  console.log('Login HTTP Status:', loginRes.status);
  const loginResult = await loginRes.json();
  const token = loginResult.data?.accessToken;
  if (!token) {
    console.error('Failed to login:', loginResult);
    return;
  }
  console.log('JWT Token retrieved:', token.slice(0, 15) + '...');
  
  console.log('\n--- Step 2: Calling test-connection endpoint ---');
  const testRes = await fetch(`${base}/digital-signature-apps/1/test-connection`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });
  
  console.log('Test Connection HTTP Status:', testRes.status);
  const testResult = await testRes.json();
  console.log('Response payload:', JSON.stringify(testResult, null, 2));
}

run().catch(console.error);
