const crypto = require('crypto');

const secret = 'super_secret_key_123';
const encrypted = '8b15f4f6eef2848849a3cf5233ca4949:f59cf26a452d30bcf43c8c6057b5d853';

function getEncryptionKey() {
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function decrypt(text) {
  const textParts = text.split(':');
  const iv = Buffer.from(textParts.shift(), 'hex');
  const encryptedText = Buffer.from(textParts.join(':'), 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', getEncryptionKey(), iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

const password = decrypt(encrypted);
console.log('Decrypted Password:', password);

const payload = {
  userName: 'esign_test_2025_03@yopmail.com',
  password: password,
  clientId: '7668ced1-d66a-4875-9673-0bb6fa47c272',
  clientKey: '05f727c7-4981-4ef9-883c-8c628b7ca727'
};

const loginUrl = 'https://testesignappv1.misa.vn/webdev/api/auth/api/v1/auth/login-api';

async function getToken() {
  console.log('Fetching token from:', loginUrl);
  try {
    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    console.log('Response Status:', response.status);
    console.log('Response Data:', JSON.stringify(data, null, 2));
    
    if (data.data && data.data.accessToken) {
      const accessToken = data.data.accessToken;
      console.log('\n--- FULL CURL COMMAND ---');
      console.log(`curl -X POST ${loginUrl} \\`);
      console.log(`     -H "Content-Type: application/json" \\`);
      console.log(`     -d '${JSON.stringify(payload, null, 2)}'`);
      
      console.log('\n--- TOKEN RECEIVED ---');
      console.log(accessToken);

      await getCertificates(accessToken);
    }
  } catch (error) {
    console.error('Error in getToken:', error.message);
  }
}

async function getCertificates(token) {
  const certUrl = 'https://testesignappv1.misa.vn/esrm/service/public/general/api/v1/Certificates/by-userId';
  console.log('\nFetching certificates from:', certUrl);
  
  try {
    const response = await fetch(certUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-clientId': payload.clientId,
        'x-clientKey': payload.clientKey,
        'AuthorizationRM': token
      }
    });
    
    const data = await response.json();
    console.log('Certificates Response Status:', response.status);
    console.log('Certificates Response Data:', JSON.stringify(data, null, 2));

    if (response.status === 200) {
      console.log('\n--- CERTIFICATES CURL COMMAND ---');
      console.log(`curl -X GET ${certUrl} \\`);
      console.log(`     -H "Content-Type: application/json" \\`);
      console.log(`     -H "x-clientId: ${payload.clientId}" \\`);
      console.log(`     -H "x-clientKey: ${payload.clientKey}" \\`);
      console.log(`     -H "AuthorizationRM: ${token}"`);
    }
  } catch (error) {
    console.error('Error in getCertificates:', error.message);
  }
}

getToken();
