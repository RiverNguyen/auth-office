# E-Office Bateco - Backend Service

Hệ thống quản lý văn bản và cơ cấu tổ chức tập đoàn Bateco (NestJS + Prisma + PostgreSQL).

## 🛠 Yêu cầu hệ thống thiết yếu
- **Docker Desktop** (bắt buộc, phải đang chạy màu xanh)
- **Node.js** v20+ & **npm** v10+ (Đã cài sẵn Node.js để chạy seed db hoặc frontend)

---

## 🏁 Hướng dẫn cho người mới (First-Time Setup)

Nếu bạn vừa pull code này từ Git về, hãy làm 3 bước sau để chạy được dự án ngay lập tức:

### 1. Tạo file cấu hình (.env)
Copy các file ví dụ thành file chạy chính thức (đã cấu hình sẵn port 4000/3000):
- Tại `backend/`: Copy `.env.example` -> `.env.local`
- Tại `frontend/`: Copy `.env.example` -> `.env.local`

### 2. Khởi động hạ tầng Docker
Yêu cầu bạn đã cài và mở **Docker Desktop**. Tại thư mục `backend/`:
```bash
docker-compose up -d --build
```

### 3. Cài đặt và Khởi tạo dữ liệu
Tại thư mục `backend/`, chạy các lệnh sau để cài thư viện local (cho Prisma) và tạo dữ liệu:
```bash
npm install
npx prisma db push
npm run seed
```

---

## 🚀 Cách chạy ứng dụng hàng ngày

Hệ thống đã được thiết kế sẵn để chạy "Out-of-the-box" (chỉ cần Docker Desktop đang chạy). Nó bao gồm:
- **Backend (NestJS API)**
- **Database (PostgreSQL)**
- **Cache (Redis)**
- **pgAdmin (Quản lý Database UI)**

### Bước 1: Khởi động toàn bộ Stack
Mở terminal tại thư mục `backend` và chạy lệnh sau để build và khởi động toàn hệ thống:
```bash
docker-compose up -d --build
```
*Đợi khoảng 30s-1p để các container (đặc biệt là Database) khởi động hoàn toàn.*

### Bước 2: Khởi tạo dữ liệu (Seeding)
Sau khi container đã chạy ổn định, bạn cần chạy 1 lệnh duy nhất để tự tạo các bảng và dữ liệu mẫu:
Mở terminal mới tại thư mục `backend` và chạy lệnh:
```bash
npm install
npx prisma db push
npm run seed
```
*(File seed sẽ tạo cấu trúc phòng ban và 5 tài khoản test bao gồm `admin`, `giamdoc`, `manager`, `vanthu`, `nhanvien` - mật khẩu chung là `Admin@123`)*

---

## 🌍 Truy cập các dịch vụ

Sau khi làm xong 2 bước trên, bạn có thể truy cập:

- **Frontend (Giao diện React)**: Chạy lệnh `npm install && npm run dev` tại thư mục `frontend` -> Truy cập [http://localhost:3000](http://localhost:3000)
- **Backend API Docs (Swagger)**: Đang chạy qua Docker tại [http://localhost:4000/api-docs](http://localhost:4000/api-docs)
- **pgAdmin (Quản lý Database)**: Đang chạy qua Docker tại [http://localhost:5050](http://localhost:5050)
  - *Email*: `admin@bateco.vn`
  - *Password*: `admin`

---

## 🛠 Cấu hình môi trường (.env)

Hệ thống đã được config sẵn. Nếu bạn muốn chạy riêng Backend không qua Docker, hãy copy file `.env.example` thành `.env.local` tại thư mục `backend`.

**Lưu ý các Port mặc định:**
- `Backend`: 4000
- `Frontend`: 3000
- `PostgreSQL`: 5432
- `Redis`: 6379 

## 🧹 Xóa trắng dữ liệu (Nếu cần làm lại từ đầu)
Nếu bạn thay đổi cấu trúc DB hoặc gặp lỗi dữ liệu, bạn có thể drop DB từ pgAdmin hoặc dùng lệnh:
```bash
docker-compose exec postgres psql -U bateco_admin -d eoffice_local -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
```
Sau đó chạy lại `npx prisma db push` và `npm run seed`.
