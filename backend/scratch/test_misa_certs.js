/**
 * Test lấy danh sách chứng thư số MISA eSign
 * Quy trình:
 * 1. Lấy Access Token (Login)
 * 2. Dùng Token để gọi API Certificates (GET /esrm/service/public/general/api/v1/Certificates/by-userId)
 */

const CONFIG = {
  clientId: '7668ced1-d66a-4875-9673-0bb6fa47c272',
  clientKey: '05f727c7-4981-4ef9-883c-8c628b7ca727',
  initApiUrl: 'https://testesignappv1.misa.vn'
};

const USER = {
  userName: 'esign_test_2025_03@yopmail.com',
  password: '12345678@Abc'
};

async function main() {
  const baseURL = CONFIG.initApiUrl.replace(/\/+$/, '');
  
  // 1. LẤY ACCESS TOKEN
  const loginUrl = `${baseURL}/webdev/api/auth/api/v1/auth/login-api`;
  console.log(`[1] Đang đăng nhập... ${loginUrl}`);
  
  const loginRes = await fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userName: USER.userName,
      password: USER.password,
      clientId: CONFIG.clientId,
      clientKey: CONFIG.clientKey
    })
  });
  
  const loginData = await loginRes.json();
  const token = loginData?.data?.accessToken;
  
  if (!token) {
    console.log('❌ Lỗi đăng nhập:', JSON.stringify(loginData));
    return;
  }
  console.log('✅ Đăng nhập thành công. Token đã sẵn sàng.');

  // 2. LẤY CHỨNG THƯ SỐ (ESRM)
  const esrmUrl = `${baseURL}/esrm/service/public/general/api/v1/Certificates/by-userId`;
  console.log(`\n[2] Đang lấy chứng thư... ${esrmUrl}`);
  
  const certRes = await fetch(esrmUrl, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-clientId': CONFIG.clientId,
      'x-clientKey': CONFIG.clientKey,
      'AuthorizationRM': token
    }
  });

  const status = certRes.status;
  const certData = await certRes.json();

  console.log(`[RESULT] HTTP ${status}`);
  if (status === 200 && certData.data) {
    console.log('✅ Lấy chứng thư THÀNH CÔNG!');
    console.log('Số lượng:', Array.isArray(certData.data) ? certData.data.length : 1);
    console.log('Danh sách:', JSON.stringify(certData.data, null, 2));
  } else {
    console.log('❌ Thất bại!');
    console.log('Thông báo lỗi:', certData.userMsg || certData.message || JSON.stringify(certData));
    
    if (status === 401) {
      console.log('\n💡 GỢI Ý: Lỗi 401 "Không tìm thấy client" thường do Client ID này chưa được MISA cấp quyền ESRM (Remote Signing).');
      console.log('Vui lòng liên hệ MISA để kích hoạt quyền "Partner API" cho Client ID này.');
    }
  }
}

main().catch(console.error);
