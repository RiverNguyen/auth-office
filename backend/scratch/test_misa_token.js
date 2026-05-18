/**
 * Test lấy Access Token MISA eSign theo logic mới đã tối ưu
 * Logic: 
 * 1. Base URL: https://testesignappv1.misa.vn
 * 2. Auth URL: Base + /webdev/api/auth
 * 3. Endpoint: Auth + /api/v1/auth/login-api
 * 4. Credentials: Gửi trong body (JSON)
 */

const CONFIG = {
  clientId: 'ae60ffcb-817e-474c-a4a3-212ca13a7984',
  clientKey: 'e4f9a275-38c9-4475-9cb6-5436d6aae3e7',
  initApiUrl: 'https://testesignappv1.misa.vn'
};

const USER = {
  userName: 'esign_test_2025_03@yopmail.com',
  password: '12345678@Abc'
};

async function testGetAccessToken() {
  const baseURL = CONFIG.initApiUrl.replace(/\/+$/, '');
  const authApiUrl = `${baseURL}/webdev/api/auth`;
  const loginUrl = `${authApiUrl}/api/v1/auth/login-api`;
  
  console.log(`[TEST] URL: ${loginUrl}`);
  console.log(`[TEST] Body: ${JSON.stringify(USER)}`);

  try {
    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        userName: USER.userName,
        password: USER.password
      })
    });

    const status = response.status;
    const data = await response.json();
    
    console.log(`\n[RESULT] HTTP ${status}`);
    const accessToken = data.data?.accessToken;
    const remoteSigningAccessToken = data.data?.remoteSigningAccessToken;

    if (status === 200 && remoteSigningAccessToken) {
      console.log('✅ Lấy remoteSigningAccessToken THÀNH CÔNG!');
      console.log('Token:', remoteSigningAccessToken.substring(0, 50) + '...');

      // Tiến hành test lấy danh sách chứng thư số từ endpoint external
      const certUrl = `${baseURL}/external/esrm/service/general/api/v1/Certificates/by-userId`;
      console.log(`\n[TEST] Gọi API lấy chứng thư số (external): ${certUrl}`);
      const certResponse = await fetch(certUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-clientId': CONFIG.clientId,
          'x-clientKey': CONFIG.clientKey,
          'AuthorizationRM': `Bearer ${remoteSigningAccessToken}`
        }
      });

      const certStatus = certResponse.status;
      const certData = await certResponse.json();
      console.log(`[RESULT] Certificates HTTP ${certStatus}`);
      if (certStatus === 200) {
        console.log('✅ Lấy chứng thư số THÀNH CÔNG!');
        console.log('Danh sách chứng thư số:', JSON.stringify(certData.data || certData || [], null, 2));
      } else {
        console.log('❌ Lấy chứng thư số THẤT BẠI!');
        console.log('Response:', JSON.stringify(certData, null, 2));
      }
    } else {
      console.log('❌ Lấy token THẤT BẠI!');
      console.log('Response:', JSON.stringify(data, null, 2));
    }
  } catch (error) {
    console.error('❌ Lỗi kết nối:', error.message);
  }
}

testGetAccessToken();
