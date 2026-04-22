# Quy trình thêm Bảng mới và Dữ liệu mới - Update bảng mới với prisma

Khi bạn muốn thêm một bảng mới (ví dụ: bảng Category) và muốn nạp dữ liệu cho nó mà không ảnh hưởng bảng cũ:

- Tại Local: Sửa file schema.prisma -> Chạy npx prisma migrate dev --name add_category. Prisma sẽ tạo ra một file .sql trong thư mục prisma/migrations.

- Tại Seed: Viết thêm logic upsert cho bảng Category vào file seed.ts/seed-local.ts hoặc tạo hẳn file seed mới dạng .ts để lưu trữ dữ liệu seed.

- Cách chỉnh npm run seed:prod (Ctrl + F để tìm)

    - backend\package.json -> "scripts": {
    "seed": "ts-node prisma/seed.ts",
    "seed:prod": "ts-node prisma/seed-prod.ts"
  },
    
    - Nếu chạy: npm run seed:prod - thì sẽ chạy file seed-prod.ts
    - Nếu chạy: npm run seed - thì sẽ chạy file seed.ts

- Khi Chạy local:

    - Lệnh npx prisma migrate dev sẽ tự động đọc file .sql mới và tạo bảng Category trên server mà không đụng vào dữ liệu các bảng khác.

    - Lệnh seed sẽ chỉ nạp thêm dữ liệu vào bảng Category nhờ cơ chế upsert.


## 🚀 Triển khai nhanh cho Doanh nghiệp (Production)

  1. Cơ chế Migration Delta (Chỉ thêm, không xóa)

    + Không bao giờ sửa file full_init_schema cũ (backend\prisma\migrations\20260318015929_full_init_schema\migration.sql)
    
    + Khi bạn thêm tính năng mới (ví dụ: bảng tasks), bạn chạy npx prisma migrate dev --name add_tasks ở Local.

    + Prisma sẽ sinh file .sql mới: File này chỉ chứa lệnh CREATE TABLE tasks. 
    
    + Khi bạn deploy lên Server, lệnh migrate deploy chỉ chạy file mới này, giữ nguyên dữ liệu ở các bảng cũ.

  2. Chiến lược "Granular Seeding" (Seed theo từng phần)
    - Thay vì dùng một khối if (docCount === 0) duy nhất, bạn nên nâng cấp seed-prod.ts thành các khối kiểm tra riêng biệt cho từng bảng:
    
    `` TypeScript
    // Ví dụ logic Seed thông minh cho tương lai
    async function main() {
    // Khối 1: Luôn chạy Upsert cho dữ liệu hệ thống (Roles, Permissions)
    // Upsert sẽ cập nhật nếu có rồi, tạo mới nếu chưa có -> An toàn tuyệt đối
    await seedSystemRoles(); 

    // Khối 2: Chỉ Seed dữ liệu mẫu nếu bảng đó thực sự trống
    const customerCount = await prisma.customer.count();
    if (customerCount === 0) {
      await seedSampleCustomers(); // Chỉ chạy lần đầu, sau này khách hàng thêm vào thì count > 0 -> Bỏ qua
    }

    // Khối 3: Tính năng mới cho v1.2
    const taskCount = await prisma.task.count();
    if (taskCount === 0) {
      await seedInitialTasks(); // Chỉ chạy khi bạn vừa nâng cấp lên v1.2
      }
    }
    ``

  3. Duy trì Persistence (Tính bền vững)
    - Tuyệt đối không dùng cờ -v: Từ sau bản v1.1, khi deploy bạn chỉ dùng docker-compose down (không có -v) hoặc đơn giản là docker-compose up -d.

    - Volume Mount: Docker sẽ luôn giữ dữ liệu trong Volume eoffice_pgdata_prod giữa các lần restart hay cập nhật Image.

- Khi Deploy:

    - Lệnh npx prisma migrate deploy sẽ tự động đọc file .sql mới và tạo bảng Category trên server mà không đụng vào dữ liệu các bảng khác.

    - Lệnh seed:prod sẽ chỉ nạp thêm dữ liệu vào bảng Category nhờ cơ chế upsert.

- Tại Production: Chạy npx prisma migrate deploy. Prisma sẽ chạy file .sql vừa tạo ra trong thư mục prisma/migrations.

## 🌱 Ví dụ trong file seed-prod.ts Khi tạo table mới và seed mới cho table đó

`` TypeScript
    // Ví dụ logic Seed thông minh cho tương lai
    async function main() {
    // Khối 1: Luôn chạy Upsert cho dữ liệu hệ thống (Roles, Permissions)
    // Upsert sẽ cập nhật nếu có rồi, tạo mới nếu chưa có -> An toàn tuyệt đối
    await seedSystemRoles(); 

    // Khối 2: Chỉ Seed dữ liệu mẫu nếu bảng đó thực sự trống
    const customerCount = await prisma.customer.count();
    if (customerCount === 0) {
      await seedSampleCustomers(); // Chỉ chạy lần đầu, sau này khách hàng thêm vào thì count > 0 -> Bỏ qua
    }

    // Khối 3: Tính năng mới cho v1.2
    const taskCount = await prisma.task.count();
    if (taskCount === 0) {
      await seedInitialTasks(); // Chỉ chạy khi bạn vừa nâng cấp lên v1.2
      }
    }
    ``