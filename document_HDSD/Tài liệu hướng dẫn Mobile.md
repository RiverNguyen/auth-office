# HƯỚNG DẪN SỬ DỤNG ỨNG DỤNG E-OFFICE (MOBILE)

Tài liệu này hướng dẫn cán bộ nhân viên sử dụng các tính năng cơ bản trên ứng dụng di động E-Office để xử lý văn bản và ký duyệt mọi lúc, mọi nơi.

---

## 1. Đăng nhập hệ thống

1. Mở ứng dụng **E-Office** trên điện thoại.
2. Nhập **Tên đăng nhập** (hoặc Mã nhân viên) và **Mật khẩu** đã được cấp.
3. Nhấn **Đăng nhập**.

> [!TIP]
> Hệ thống hỗ trợ ghi nhớ đăng nhập. Lần sau bạn chỉ cần mở app là có thể vào thẳng màn hình chính.

---

## 2. Quản lý Văn bản chờ xử lý

Màn hình chính sẽ hiển thị danh sách các văn bản đang chờ bạn ký duyệt hoặc cho ý kiến.

- **Tìm kiếm**: Sử dụng thanh tìm kiếm ở phía trên để tìm văn bản theo tên hoặc số hiệu.
- **Lọc**: Có thể lọc văn bản theo mức độ Khẩn (Thường, Khẩn, Hỏa tốc).
- **Xem chi tiết**: Nhấn vào một văn bản trong danh sách để xem nội dung chi tiết, tệp đính kèm và lịch sử xử lý.

---
## 3. Xem và Ký duyệt văn bản (Ký CA)

Đây là tính năng quan trọng nhất dành cho Lãnh đạo và Quản lý.

1. Tại màn hình chi tiết văn bản, nhấn nút **Xem & Ký**.
2. Toàn bộ nội dung văn bản (file PDF) sẽ hiện ra. Bạn có thể vuốt để xem qua các trang.
3. **Thêm chữ ký**:
   - Nhấn vào biểu tượng **Chữ ký** (góc dưới màn hình).
   - Chọn mẫu chữ ký cá nhân của bạn từ danh sách.
   - Nếu muốn dùng **Ký số CA** (VNPT SmartCA, Viettel CA...), hãy nhấn **Thêm chữ ký** -> Chọn nhà cung cấp CA phù hợp.
4. **Căn chỉnh**: Kéo thả khung chữ ký đến vị trí cần ký trên văn bản. Bạn có thể phóng to/thu nhỏ khung chữ ký.
5. **Xác nhận**: Nhấn **Xác nhận ký** để hệ thống gọi sang ứng dụng CA để thực hiện ký số.
6. **Hoàn thành**: Sau khi ký xong, nhấn **Hoàn thành** để chuyển văn bản sang bước tiếp theo trong quy trình.


---

## 4. Từ chối hoặc Cho ý kiến

Nếu văn bản cần sửa đổi hoặc không đồng ý:
1. Nhấn nút **Từ chối** hoặc biểu tượng **Phản hồi**.
2. Nhập lý do hoặc nội dung chỉ đạo.
3. Nhấn **Gửi** để trả văn bản về bước trước đó.

---

## 5. Nhận thông báo (Push Notifications)

Ứng dụng sẽ tự động gửi thông báo đến điện thoại của bạn khi:
- Có văn bản mới cần bạn ký duyệt.
- Văn bản bạn trình đã được cấp trên phê duyệt hoặc bị từ chối.

> [!IMPORTANT]
> Hãy chắc chắn bạn đã "Cho phép" ứng dụng gửi thông báo trong phần cài đặt của điện thoại để không bỏ lỡ thông tin quan trọng.

---

## 6. Cá nhân hóa và Chữ ký

Vào mục **Cá nhân** (Drawer menu bên trái) để:
- Thay đổi ảnh đại diện.
- Xem thông tin tài khoản.
- Quản lý các mẫu chữ ký tay (đã upload lên hệ thống).

---

## 7. Xử lý khi gặp lỗi

- **Ứng dụng không tải được dữ liệu**: Kiểm tra lại kết nối Internet (Wifi/4G).
- **Không thấy nhà cung cấp ký số**: Liên hệ quản trị viên để cấu hình dịch vụ CA cho chi nhánh của bạn.
- **Quên mật khẩu**: Sử dụng tính năng "Quên mật khẩu" trên màn hình đăng nhập hoặc liên hệ phòng IT.

---

## 8. Hướng dẫn Build và Đóng gói (Dành cho Kỹ thuật)

Tài liệu này dành cho các kỹ thuật viên hoặc nhà phát triển cần đóng gói ứng dụng để cài đặt hoặc đẩy lên Store.

### 8.1 Chuẩn bị môi trường

1. **Node.js**: Yêu cầu phiên bản 20 trở lên.
2. **Cài đặt Dependencies**:
   ```bash
   cd mobile
   pnpm install
   ```
3. **EAS CLI**: Để build cloud, cần cài đặt công cụ của Expo:
   ```bash
   npm install -g eas-cli
   ```

### 8.2 Cấu hình API Backend

Trước khi build, hãy đảm bảo ứng dụng trỏ đúng vào server API của doanh nghiệp:
- Mở file `mobile/.env.local` (hoặc tạo mới nếu chưa có).
- Cập nhật dòng: `EXPO_PUBLIC_API_URL=http://your-server-ip:port`
- **Lưu ý**: Nếu build Production cho khách hàng, hãy cấu hình trực tiếp trong `eas.json` hoặc sử dụng biến môi trường khi build.

### 8.3 Đánh số phiên bản (Versioning)

Sử dụng script đi kèm để tự động tăng `versionCode` (Android) và cập nhật `version`:
```powershell
# Tại thư mục mobile/
.\bump-version.ps1 1.0.5
```
*(Thay 1.0.5 bằng phiên bản bạn mong muốn).*

### 8.4 Build thử nghiệm tại Local

Dùng để kiểm tra giao diện và tính năng lập tức trên thiết bị hoặc máy ảo:
- **Android**: `pnpm android` (Yêu cầu Android Studio & Emulator).
- **iOS**: `pnpm ios` (Yêu cầu macOS & Xcode).

### 8.5 Đóng gói bằng EAS Build (Khuyên dùng)

Hệ thống sử dụng **EAS Build** để đóng gói Cloud, giúp tránh các lỗi cấu hình môi trường local.

#### Đối với Android:
1. **Build file APK (Để cài thử nghiệm ngay)**:
   ```bash
   eas build --profile preview --platform android
   ```
2. **Build file AAB (Để đẩy lên Google Play Store)**:
   ```bash
   eas build --profile production --platform android
   ```

#### Đối với iOS:
1. **Build file IPA (Cài thử nghiệm hoặc App Store)**:
   ```bash
   eas build --profile production --platform ios
   ```
   *(Lưu ý: Yêu cầu có tài khoản Apple Developer và cấu hình Certificate trong EAS CLI).*

### 8.6 Một số lưu ý quan trọng

- **Keystore**: Khi build lần đầu, EAS sẽ hỏi tạo Keystore. Hãy chọn **"Yes"** và để EAS quản lý tự động.
- **Dung lượng**: Sau khi build hoàn tất, hệ thống sẽ trả về đường dẫn tải file (APK/IPA) hoặc mã QR để bạn scan và cài đặt trực tiếp.
- **Android Path Length**: Nếu build local trên Windows gặp lỗi đường dẫn quá dài, hãy clone dự án vào thư mục gốc (ví dụ `C:\e-office`) để rút ngắn path.

---
*© 2026 E-Office Bateco - Hệ thống quản lý văn bản và điều hành công việc.*
