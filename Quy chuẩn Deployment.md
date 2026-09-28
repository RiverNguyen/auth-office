# E-Office Bateco - Quy Chuẩn Triển Khai (2026)

Tài liệu này hướng dẫn quy trình triển khai ứng dụng E-Office lên server Production theo tiêu chuẩn: **Kiểm tra tại máy Local**, **Đóng gói Image chuyển vùng**, và **Tự động hóa hoàn toàn**.

---

## 1. Nguyên tắc bắt buộc

1. **Không để Source Code trên Server**: Chỉ đẩy Docker Image đã đóng gói (`.tar`) hoặc kéo từ Registry. Tuyệt đối không `git pull` trên server Production trừ khi có ngoại lệ đặc biệt.
2. **Kiểm tra tại Local trước**: Bắt buộc build và chạy thử trên Docker Local để xác nhận code không lỗi trước khi đóng gói gửi lên server.
3. **Cấu hình độc lập**:
   - Root: local `.env.local` / deploy `.env.production` (compose + `fast-deploy`)
   - Frontend: local `.env.development` (`npm run dev`) / deploy `.env.production` (Docker `vite build`)
   - Backend: local `.env.local` (`pnpm start:local`) / `.env.production` (NODE_ENV=production)
   - Không dùng chung một file giữa local và SSH.
4. **Cập nhật DB tự động**: Migration Prisma phải được commit vào Git và sẽ tự động chạy `deploy` khi container Backend khởi động.

---

## 2. Quy trình kiểm tra tại máy Local (Bắt buộc)

Trước khi thực hiện deploy lên server thật, bạn phải đảm bảo hệ thống chạy ổn định trên máy cá nhân với cấu hình tương đương Production.

**Câu lệnh thực hiện:**
```bash
# Env local (port/DB khác production) — không đẩy lên server
cp .env.example .env.local   # lần đầu
docker compose --env-file .env.local -f docker-compose.local.yml up -d --build
```

**Mục tiêu kiểm tra:**
- [ ] Backend build thành công (`production` target).
- [ ] Frontend build và kết nối được với API Backend.
- [ ] Database (Postgres) và Cache (Redis) khởi tạo thành công.
- [ ] Không có lỗi runtime nghiêm trọng trong log (`docker compose -f docker-compose.local.yml logs -f`).

---

## 3. Quy trình triển khai Production tự động

Khi local đã ổn định, sử dụng script PowerShell để tự động hóa việc build, đóng gói và đẩy lên server.

### 3.1 Sử dụng script `fast-deploy.ps1`

Mở PowerShell tại thư mục gốc dự án và chạy:
```powershell
.\fast-deploy.ps1
```

**Script sẽ thực hiện các bước:**
1. **Build**: Build image Backend & Frontend với tag `:latest`.
2. **Archive**: Xuất các image ra file `backend.tar` và `frontend.tar`.
3. **Transfer**: Dùng `scp` để đẩy 2 file tar, `.env.production` (thành `.env` trên server) và `docker-compose.clean.yml`.
4. **Deploy**: SSH vào server để `docker load` image và `docker compose up -d`.
5. **Clean**: Xóa các file tạm tại local.

### 3.2 Cấu hình thông số Server

Nếu server thay đổi IP hoặc User, hãy cập nhật các biến sau trong đầu file `fast-deploy.ps1`:
```powershell
$SERVER_IP = "192.168.10.3"
$SERVER_USER = "bateco"
$REMOTE_PATH = "~/E-Office-Bateco"
```

---

## 4. Quy trình triển khai thủ công (Khi cần thiết)

Nếu không thể dùng script, thực hiện trình tự sau:

### Bước 1: Đóng gói tại Local
```bash
# Build
docker build -t eoffice-backend:latest ./backend --target production
docker build -t eoffice-frontend:latest ./frontend

# Save
docker save -o backend.tar eoffice-backend:latest
docker save -o frontend.tar eoffice-frontend:latest
```

### Bước 2: Đẩy file lên Server
```bash
scp backend.tar frontend.tar .env docker-compose.clean.yml user@192.168.10.3:~/E-Office-Bateco/
```

### Bước 3: Thực thi trên Server
```bash
ssh user@192.168.10.3
cd ~/E-Office-Bateco
mv docker-compose.clean.yml docker-compose.yml
docker load -i backend.tar
docker load -i frontend.tar
docker compose up -d --force-recreate
```

---

## 5. Xác thực (Verification) sau khi Deploy

Sau khi deploy xong, hãy kiểm tra các thông số sau:

1. **Truy cập URL**: `http://192.168.10.3:8888` (hoặc port đã cấu hình).
2. **Kiểm tra Logs**:
   ```bash
   docker logs --tail 100 eoffice_backend_prod
   ```
3. **Kiểm tra biến môi trường**:
   ```bash
   docker exec eoffice_backend_prod env | grep DATABASE_URL
   ```

---

## 6. Xử lý lỗi thường gặp

- **Lỗi SSH/SCP**: Kiểm tra kết nối mạng (VPN) và quyền truy cập SSH (Public Key hoặc Password).
- **Lỗi Docker Load**: Thường do ổ cứng server đầy. Kiểm tra bằng `df -h` và dọn dẹp bằng `docker system prune -a`.
- **Backend không khởi động được**: Kiểm tra kết nối tới Postgres/Redis trong file `.env`. Đảm bảo các container link được với nhau qua network của compose.

---
*Tài liệu được cập nhật ngày: 2026-04-16*