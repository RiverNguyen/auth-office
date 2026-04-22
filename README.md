# E-Office Bateco

Hệ thống Quản lý & Ký số Văn bản doanh nghiệp (Bateco Enterprise Document Management System).

## 🚀 Triển khai nhanh cho Doanh nghiệp (Production)

Để chạy hệ thống nhanh nhất trên máy chủ bằng Docker (1-Click Deployment), hãy xem:
👉 **[Hướng dẫn triển khai Production (DEPLOYMENT.md)](./DEPLOYMENT.md)**

## 💻 Phát triển (Development)

Dành cho nhà phát triển muốn can thiệp vào mã nguồn:

1. **Yêu cầu**: Cài đặt NodeJS v20+, PostgreSQL, Redis.
2. **Cài đặt**:
   ```bash
   pnpm install
   ```
3. **Cấu hình**: Xem file `.env.example` trong thư mục `backend/` và `frontend/`.
4. **Chạy Debug**:
   ```bash
   pnpm run dev
   ```

## 🛠 Công nghệ sử dụng
- **Backend**: NestJS, Prisma, PostgreSQL, Redis.
- **Frontend**: Vite, React, TailwindCSS.
- **Mobile (đề xuất)**: React Native (Expo) – xem tài liệu trong `docs/`.
- **DevOps**: Docker, Nginx (Nginx làm Reverse Proxy an toàn).

---
© 2026 BATECO v1.0 - Made in Vietnam 🇻🇳