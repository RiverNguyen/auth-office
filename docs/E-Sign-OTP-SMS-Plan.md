Ke hoach toi uu ky MISA eSign voi OTP SMS (khong can app)

Muc tieu
- Nguoi dung ky ngay trong he thong, khong can mo app MISA.
- Su dung OTP SMS (otpType=1) de xac thuc 2FA trong luong dang nhap.
- Giu luong ky tu xa (remote signing) dung theo API MISA.
- Hien thi anh chu ky trong UI va dong dau anh chu ky sau khi ky.

Pham vi
- Backend: luong dang nhap + 2FA, luong lay CTS, luong ky hash, luong lay trang thai, luong gan chu ky.
- Frontend: UI nhap OTP SMS, UI chon CTS co anh chu ky mau.
- PDF: dam bao co anh chu ky tren PDF sau khi ky thanh cong.

Gia thiet va rang buoc
- Tai khoan MISA duoc phep OTP SMS (otpType=1).
- MISA khong cung cap khoa rieng, vi vay khong the ky local.
- He thong van phai goi MISA de ky tu xa.

Luong tong quat (toan bo trong he thong cua minh)
1) Dang nhap MISA eSign qua API login.
2) Neu can 2FA: hien thi UI nhap OTP SMS va goi two-factor-auth voi otpType=1.
3) Lay danh sach CTS, loc keyStatus=ACTIVE.
4) Hien thi UI chon CTS (co anh chu ky mau cua user).
5) Hash file (hoac goi API hash), goi Signing/hash.
6) Poll status hoac webhook, neu SUCCESS thi gan chu ky vao file.
7) Dong dau anh chu ky (visible image) neu can, luu PDF cuoi.

Ke hoach trien khai (theo giai doan)
Giai doan 1: Kiem tra thiet lap MISA
- Xac nhan tai khoan duoc OTP SMS.
- Xac nhan endpoint sandbox va clientId/clientKey.

Giai doan 2: Backend OTP SMS
- Them luong xu ly login->2FA OTP SMS.
- Ho tro resend OTP.
- Luu remoteSigningAccessToken va refreshToken theo session nguoi dung.

Giai doan 3: CTS + UI chon CTS
- API lay CTS (by-userId) va chi tra cert ACTIVE.
- UI modal chon CTS, hien anh chu ky mau ben trai + list CTS ben phai.

Giai doan 4: Ky tu xa
- Hash file + Signing/hash.
- Lay trang thai ky (polling hoac webhook).
- Gan chu ky vao file (documents/attachment).

Giai doan 5: Dong dau anh chu ky
- Dung SignatureInfo.SignatureImage khi hash (uu tien).
- Hoac xu ly sau ky (Sharp + PDF-lib) de dong dau anh chu ky.

Giai doan 6: Hoan thien UX
- Canh bao ro rang khi OTP het han.
- Giao dien thong nhat cho web va mobile.

Checklist chi tiet
A. Thiet lap va cau hinh
- [ ] Co clientId/clientKey cho sandbox va production.
- [ ] Tai khoan MISA cho phep OTP SMS (otpType=1).
- [ ] Webhook (neu dung) duoc dang ky IP/URL.

B. Backend - OTP SMS
- [ ] Goi login-api va nhan remoteSigningAccessToken.
- [ ] Neu can 2FA, goi two-factor-auth voi otpType=1 (SMS).
- [ ] Ho tro resend-otp-auth.
- [ ] Refresh token khi 401.

C. Backend - CTS va ky
- [ ] Lay danh sach CTS (by-userId) va loc ACTIVE.
- [ ] Luu cert va cert chain de dung trong hash/attachment.
- [ ] Hash file (SHA256) va goi Signing/hash.
- [ ] Lay trang thai ky (status) den khi SUCCESS.
- [ ] Gan chu ky vao file (documents/attachment).

D. Frontend - OTP va UI
- [ ] Modal OTP SMS: gui ma, dem nguoc het han, nhap ma, resend.
- [ ] Modal chon CTS: ben trai hien anh chu ky mau, ben phai list CTS.
- [ ] Fix canh bao React key cho list CTS.

E. PDF va dong dau anh chu ky
- [ ] Dua SignatureImage vao SignatureInfo de hien anh chu ky.
- [ ] Neu can, xu ly dong dau anh chu ky sau ky (Sharp + PDF-lib).
- [ ] Luu PDF cuoi vao storage (uploads/signed/).

F. Kiem thu
- [ ] Ky thanh cong khong can app.
- [ ] OTP SMS nhap sai/het han -> hien thong bao ro.
- [ ] PDF ket qua co anh chu ky.
- [ ] Regression: flow ky noi bo cu van hoat dong.

Tai lieu API lien quan (MISA)
- login-api: /api/auth/api/v1/auth/login-api
- two-factor-auth (OTP SMS): /api/auth/api/v1/auth/two-factor-auth
- resend-otp-auth: /api/auth/api/v1/auth/resend-otp-auth
- Certificates/by-userId: /external/esrm/service/general/api/v1/Certificates/by-userId
- documents/hash: /external/esrm/service/document/api/v1/documents/hash
- Signing/hash: /external/esrm/service/signing/api/v1/Signing/hash
- Signing/status: /external/esrm/service/signing/api/v1/Signing/status/{transactionId}
- documents/attachment: /external/esrm/service/document/api/v1/documents/attachment

Rui ro va phuong an
- Neu MISA bat buoc otpType=2 (app): khong the bo app.
- Neu OTP SMS bi gioi han: can co thong bao ro va co flow resend.

Buoc tiep theo
- Xac nhan OTP SMS duoc bat trong tai khoan MISA.
- Neu dong y, bat dau trien khai backend truoc, sau do UI va PDF.
