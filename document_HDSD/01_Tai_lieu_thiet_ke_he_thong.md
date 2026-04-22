# TÀI LIỆU YÊU CẦU HỆ THỐNG (BRD)

## E-Office Bateco — Quản trị và văn phòng số

| Thuộc tính | Giá trị |
|------------|---------|
| **Phiên bản tài liệu** | 3.0 |
| **Ngày cập nhật** | 10/04/2026 |
| **Trạng thái** | Bản chính thức (một tài liệu duy nhất) |
| **Phạm vi** | Yêu cầu nghiệp vụ, use case, kiến trúc logic, phụ lục pháp lý — chi tiết màn hình thuộc đặc tả chức năng / kiểm thử |

---

## Mục lục

**[Chương 1. Tổng quan hệ thống và nghiệp vụ](#chương-1-tổng-quan-hệ-thống-và-nghiệp-vụ)**
- [I. Bối cảnh và mục tiêu](#i-bối-cảnh-và-mục-tiêu)
- [II. Yêu cầu nghiệp vụ chính](#ii-yêu-cầu-nghiệp-vụ-chính)
- [III. Đối tượng người dùng và phạm vi vận hành](#iii-đối-tượng-người-dùng-và-phạm-vi-vận-hành)
- [IV. Luồng nghiệp vụ tổng quan](#iv-luồng-nghiệp-vụ-tổng-quan)
- [V. Phạm vi tài liệu](#v-phạm-vi-tài-liệu)

**[Chương 2. Phạm vi use case](#chương-2-phạm-vi-use-case)**
- [I. Danh mục nhóm use case](#i-danh-mục-nhóm-use-case)
- [II. Đóng góp của từng nhóm vào yêu cầu nghiệp vụ](#ii-đóng-góp-của-từng-nhóm-vào-yêu-cầu-nghiệp-vụ)
- [III. Mô tả theo khối chức năng](#iii-mô-tả-theo-khối-chức-năng)

**[C. Kiến trúc hệ thống](#c-kiến-trúc-hệ-thống)**
- [I. Tổng quan kiến trúc](#i-tổng-quan-kiến-trúc)
- [II. Thành phần hệ thống](#ii-thành-phần-hệ-thống)
- [III. Kiến trúc theo lớp nghiệp vụ](#iii-kiến-trúc-theo-lớp-nghiệp-vụ)
- [IV. Yêu cầu bảo mật](#iv-yêu-cầu-bảo-mật)
- [V. Stack công nghệ](#v-stack-công-nghệ)
  - [Web — Frontend](#web-frontend)
  - [Mobile — Ứng dụng di động](#mobile-app)
  - [Backend — API Server](#backend-api-server)
  - [Hạ tầng triển khai](#hạ-tầng)

**[D. Chi tiết use case](#d-chi-tiết-use-case)**
- [UC-1.1 — Quản lý đơn vị tổ chức](#uc-11-quản-lý-đơn-vị-tổ-chức)
- [UC-1.2 — Người dùng và chức danh](#uc-12-người-dùng-và-chức-danh)
- [UC-2.1 — Cấu hình ma trận quyền](#uc-21-cấu-hình-ma-trận-quyền)
- [UC-4.1 — Cấu hình luồng xử lý](#uc-41-cấu-hình-luồng-xử-lý)
- [UC-5.1 — Soạn thảo và trình ký](#uc-51-soạn-thảo-và-trình-ký)
- [UC-5.2 — Chỉnh sửa hồ sơ sau khi bị trả lại](#uc-52-chỉnh-sửa-hồ-sơ-sau-khi-bị-trả-lại)
- [UC-6.1 — Xử lý bước trong luồng](#uc-61-xử-lý-bước-trong-luồng)
- [UC-7.1 — Ký số trên PDF](#uc-71-ký-số-trên-pdf)
- [UC-8.1 — Ban hành văn bản](#uc-81-ban-hành-văn-bản)
- [UC-8.2 — Lưu trữ và tra cứu](#uc-82-lưu-trữ-và-tra-cứu)
- [UC-10.1 — Thông báo và kiểm soát hạn xử lý](#uc-101-thông-báo-và-kiểm-soát-hạn-xử-lý)
- [UC-13.1 — Nhật ký và giám sát](#uc-131-nhật-ký-và-giám-sát)

**[Phụ lục](#phụ-lục)**
- [P.1 — Bảng thuật ngữ](#p1-bảng-thuật-ngữ)
- [P.2 — Vòng đời trạng thái văn bản](#p2-vòng-đời-trạng-thái-văn-bản)
- [P.3 — Danh mục phân hệ](#p3-danh-mục-phân-hệ)
- [P.4 — Stakeholder](#p4-stakeholder)
- [P.5 — Tài khoản kiểm thử](#p5-tài-khoản-kiểm-thử)
- [P.6 — Cấp độ chức danh](#p6-cấp-độ-chức-danh)
- [P.7 — Yêu cầu chức năng chi tiết](#p7-yêu-cầu-chức-năng-chi-tiết)
- [P.8 — Yêu cầu phi chức năng](#p8-yêu-cầu-phi-chức-năng)
- [P.9 — Yêu cầu AI hỗ trợ](#p9-yêu-cầu-ai-hỗ-trợ)
- [P.10 — Mô hình dữ liệu khái niệm](#p10-mô-hình-dữ-liệu-khái-niệm)
- [P.11 — Tích hợp ngoài](#p11-tích-hợp-ngoài)
- [P.12 — Căn cứ pháp lý](#p12-căn-cứ-pháp-lý)
- [P.13 — Lộ trình triển khai](#p13-lộ-trình-triển-khai)
- [P.14 — Tình huống sử dụng đại diện](#p14-tình-huống-sử-dụng-đại-diện)


---

## Chương 1. Tổng quan hệ thống và nghiệp vụ

### I. Bối cảnh và mục tiêu

BATECO hiện chưa có phần mềm quản lý ký số tập trung. Việc ký duyệt văn bản được thực hiện đơn lẻ, không có hệ thống số hóa để theo dõi luồng xử lý và trạng thái từng văn bản. Nhân sự phải tự liên hệ với nhau để xác nhận văn bản đang ở bước nào, đến lượt ai ký và người đó đã ký chưa.

**E-Office Bateco** được xây dựng để chuẩn hóa toàn bộ vòng đời văn bản nội bộ — từ soạn thảo, trình ký, phê duyệt, ký số đến ban hành và lưu trữ — trên một nền tảng thống nhất. Hệ thống dùng tệp PDF làm bản chính cho ký và ban hành, kết hợp chữ ký số và kiểm soát phiên bản tệp nhằm đáp ứng yêu cầu về giao dịch điện tử.

### II. Yêu cầu nghiệp vụ chính

| # | Yêu cầu | Phạm vi đáp ứng |
|---|---------|-----------------|
| 1 | Giảm thời gian luân chuyển hồ sơ; đảm bảo hồ sơ được chuyển đúng người, đúng bước và trong hạn quy định | Luồng xử lý cấu hình theo loại văn bản; cơ chế thông báo và kiểm soát hạn; báo cáo tải xử lý theo đơn vị |
| 2 | Mọi thao tác trên hồ sơ được ghi nhận; trạng thái hồ sơ có thể tra cứu tại bất kỳ thời điểm nào | Nhật ký thao tác; ma trận phân quyền; báo cáo theo luồng và đơn vị |
| 3 | Văn bản ban hành đáp ứng điều kiện giao dịch điện tử; có thể chứng minh tính xác thực và toàn vẹn khi cần | PDF làm bản chính; ký số chuẩn CA; kiểm soát phiên bản tệp theo từng lượt ký; kho lưu trữ có phân loại |

### III. Đối tượng người dùng và phạm vi vận hành

| Nhóm | Vai trò trong hệ thống |
|------|------------------------|
| Nhân viên / chuyên viên | Soạn thảo hồ sơ, đính kèm PDF, trình ký |
| Văn thư | Tiếp nhận, rà soát hình thức, cấp số, ban hành |
| Trưởng đơn vị / Trưởng khối | Xét duyệt nội dung, phê duyệt theo thẩm quyền |
| Lãnh đạo (TGD, PTGD, Chủ tịch) | Ký số và phê duyệt cấp cao |
| Quản trị | Cấu hình tổ chức, phân quyền, luồng, danh mục |

Hệ thống hỗ trợ cơ cấu tổ chức đa cấp (ban, khối, phòng, nhóm) với chức danh và định mức nhân sự. Mỗi loại văn bản được ánh xạ tới một luồng xử lý riêng, bao gồm các bước, hành động, người thụ lý và SLA theo cấu hình.

### IV. Luồng nghiệp vụ tổng quan

Vòng đời một văn bản trải qua năm giai đoạn nối tiếp:

```mermaid
flowchart LR
  S[Soạn thảo PDF] --> X[Xét duyệt]
  X --> H[Phê duyệt / ký nháy]
  H --> K[Ký số lãnh đạo]
  K --> B[Ban hành]
  B --> L[Lưu trữ]
```

Người thụ lý tại mỗi bước được xác định theo cấu hình luồng và quy tắc "nơi nhận". Sơ đồ dưới mô tả logic gán bước:

```mermaid
flowchart TD
  Start[Bắt đầu gán bước] --> Co{Đã chọn nơi nhận?}
  Co -->|Có| DN[Trưởng đơn vị / lãnh đạo đơn vị nhận]
  Co -->|Không| TC[Trưởng đơn vị của người tạo]
  DN --> Hard{Luồng có đích danh vai trò?}
  TC --> Hard
  Hard -->|Có| TT[Gửi thẳng theo cấu hình bước]
  Hard -->|Không| BH{Cần trưởng khối?}
  BH -->|Có| BK[Trưởng khối]
  BH -->|Không| LD{Cần TGD/PTGD?}
  LD -->|Có| TG[TGD / PTGD]
  LD -->|Không| Done[Hoàn tất gán]
  BK --> Done
  TG --> Done
  TT --> Done
```

### V. Phạm vi tài liệu

Tài liệu này mô tả yêu cầu nghiệp vụ và kiến trúc logic. Đặc tả kỹ thuật ở **mục C**; chi tiết từng use case ở **mục D**.

---

## Chương 2. Phạm vi use case

### I. Danh mục nhóm use case

Bảng dưới liệt kê 14 nhóm chức năng với tổng cộng 46 use case. Mức độ "Bắt buộc" xác định phạm vi tối thiểu để hệ thống vận hành được luồng văn bản đầu cuối. Chi tiết từng UC ở mục D.

| STT | Nhóm chức năng | Số UC | Mức độ |
|-----|----------------|-------|--------|
| 1 | Quản trị tổ chức và nhân sự | 6 | Bắt buộc |
| 2 | Phân quyền và ma trận | 3 | Bắt buộc |
| 3 | Cấu hình hệ thống và chi nhánh | 4 | Bắt buộc |
| 4 | Loại văn bản và luồng | 4 | Bắt buộc |
| 5 | Soạn thảo và trình ký | 5 | Bắt buộc |
| 6 | Xét duyệt và phê duyệt | 3 | Bắt buộc |
| 7 | Ký số | 4 | Bắt buộc |
| 8 | Ban hành và lưu trữ | 4 | Bắt buộc |
| 9 | Quản lý đối tác | 2 | Khuyến nghị |
| 10 | Thông báo và hạn xử lý | 3 | Bắt buộc |
| 11 | Báo cáo và dashboard | 2 | Khuyến nghị |
| 12 | AI hỗ trợ | 2 | Khuyến nghị |
| 13 | Nhật ký và giám sát | 2 | Bắt buộc |
| 14 | Tích hợp ngoài | 2 | Bắt buộc / Khuyến nghị |
| | **Tổng** | **46** | |

### II. Đóng góp của từng nhóm vào yêu cầu nghiệp vụ

| Nhóm | Hiệu quả xử lý | Kiểm soát và minh bạch | Tính pháp lý |
|------|----------------|------------------------|--------------|
| Tổ chức, luồng, trình ký, xét duyệt | Trực tiếp | Gián tiếp | — |
| Phân quyền, nhật ký, báo cáo | Gián tiếp | Trực tiếp | Gián tiếp |
| Ký số, ban hành, lưu trữ, tích hợp CA | — | Gián tiếp | Trực tiếp |
| Thông báo, hạn xử lý, dashboard | Trực tiếp | Trực tiếp | — |
| AI, quản lý đối tác | Phụ thuộc phạm vi | Phụ thuộc phạm vi | — |

### III. Mô tả theo khối chức năng

**1. Quản trị và kiểm soát truy cập** (nhóm 1, 2, 3)

Định nghĩa cơ cấu tổ chức, tài khoản người dùng, chức danh, ma trận quyền và cấu hình chi nhánh. Đây là điều kiện tiên quyết để luồng văn bản vận hành đúng thẩm quyền và có thể kiểm tra lại.

**2. Vòng đời văn bản** (nhóm 4, 5, 6, 7, 8)

Bao phủ toàn bộ chu trình từ khi người dùng khởi tạo hồ sơ đến khi văn bản được ban hành và vào kho. Đây là phạm vi nghiệp vụ cốt lõi của hệ thống, gắn trực tiếp với yêu cầu 1 và 3 tại mục II chương 1.

**3. Điều phối và giám sát** (nhóm 10, 11, 13)

Quản lý hạn xử lý, thông báo và nhật ký thao tác. Cung cấp dữ liệu để phát hiện điểm ứ đọng và đo lường hiệu quả vận hành luồng.

**4. Tích hợp và mở rộng** (nhóm 9, 12, 14)

Kết nối nhà cung cấp CA, dịch vụ lưu trữ và kênh gửi thông báo ngoài. Nhóm AI hỗ trợ và quản lý đối tác thuộc phạm vi khuyến nghị, triển khai theo lộ trình sau khi các nhóm bắt buộc đã ổn định.

---

## C. KIẾN TRÚC HỆ THỐNG

### I. Tổng quan kiến trúc

Hệ thống được triển khai theo mô hình client–server trên nền web. Người dùng tương tác qua trình duyệt; toàn bộ nghiệp vụ, phân quyền và giao tiếp với các dịch vụ ngoài (CA, email, SMS, lưu trữ) được xử lý tập trung tại tầng backend.

> Sơ đồ kiến trúc tổng thể sử dụng Mermaid ngay bên dưới để bảo đảm hiển thị ổn định trong tài liệu HTML/PDF, không phụ thuộc tệp ảnh rời.

### II. Thành phần hệ thống

| Thành phần | Vai trò |
|------------|---------|
| Web App (React / Vite) | Giao diện trình duyệt: soạn thảo, xem PDF, đặt tọa độ chữ ký, theo dõi luồng, cấu hình quản trị |
| Mobile App (React Native / Expo) | Ứng dụng iOS/Android: xem trạng thái hồ sơ, ký duyệt, nhận thông báo push |
| API Server (NestJS) | Xử lý toàn bộ nghiệp vụ: luồng, phân quyền, ký số, ban hành, tích hợp CA và kênh thông báo |
| PostgreSQL 14 | Lưu trữ dữ liệu giao dịch; áp dụng Row-Level Security theo chính sách phân quyền |
| Redis 7 | Quản lý phiên JWT, cache tra cứu nhanh, hàng đợi xử lý nền (nhắc hạn, gửi thông báo) |
| Kho tệp | Lưu tệp PDF và đính kèm; mặc định ổ đĩa cục bộ (Docker volume), tùy chọn chuyển sang S3-compatible |
| Tích hợp CA | Kết nối các nhà cung cấp chứng thư số để ký PDF theo chuẩn pháp lý |
| Email / SMS | Gửi thông báo và nhắc việc qua SMTP (Nodemailer) và cổng SMS trong nước hoặc quốc tế |

### III. Kiến trúc theo lớp nghiệp vụ

```mermaid
flowchart TB
  UI[React / Vite]
  AUTH[Xác thực]
  DOC[Văn bản và tệp]
  WF[Luồng xử lý]
  SIG[Ký PDF]
  PUB[Ban hành]
  NT[Thông báo]
  ADM[Quản trị và phân quyền]
  ORM[CSDL + RLS]
  FS2[Lưu tệp]
  CACHE[Redis]
  CA2[CA]
  EM[Email / SMS]
  UI --> AUTH
  UI --> DOC
  DOC --> WF
  WF --> SIG
  WF --> PUB
  WF --> NT
  UI --> ADM
  SIG --> CA2
  NT --> EM
  DOC --> ORM
  DOC --> FS2
  AUTH --> CACHE
```

### IV. Yêu cầu bảo mật

| # | Hạng mục | Yêu cầu |
|---|----------|---------|
| 1 | Xác thực | Đăng nhập có kiểm soát; MFA khuyến nghị cho các bước ký nhạy cảm |
| 2 | Phân quyền | RBAC kết hợp cấp chức danh; kiểm tra tại API và RLS tại cơ sở dữ liệu |
| 3 | Mã hóa | HTTPS toàn bộ; mã hóa tệp nhạy cảm khi lưu trữ |
| 4 | Nhật ký | Ghi nhận các sự kiện: đăng nhập, thay đổi cấu hình, ký, ban hành, truy cập tệp |
| 5 | Bảo vệ giao diện | Tuân thủ biện pháp phòng chống XSS/CSRF theo thực hành chuẩn |
| 6 | CORS | Cấu hình theo môi trường triển khai |
| 7 | Dữ liệu cá nhân | Tuân thủ Nghị định 13/2023/NĐ-CP |
| 8 | Vận hành | Phân quyền vận hành; sao lưu định kỳ; quản lý chứng thư CA |

### V. Stack công nghệ

#### Web (Frontend)

| Thư viện / Framework | Phiên bản | Vai trò |
|----------------------|-----------|---------|
| React | 18 | UI framework |
| Vite | 5 | Build tool, dev server |
| Ant Design + ProComponents | 5 | Component library, layout quản trị |
| React Router | 6 | Client-side routing |
| Zustand | 4 | State management |
| Axios | 1.7 | HTTP client |
| PDF.js + react-pdf | pdfjs-dist 5 / react-pdf 10 | Xem và render PDF |
| react-draggable | 4 | Kéo thả tọa độ đặt chữ ký |
| Recharts | 3 | Biểu đồ thống kê, dashboard |
| Quill + quill-better-table | 1.3 | Rich text editor soạn thảo văn bản |
| exceljs + xlsx + file-saver | — | Xuất báo cáo Excel |
| mammoth | 1.12 | Preview tệp Word (.docx) |
| dayjs | 1.11 | Xử lý ngày giờ |
| TypeScript | 5.5 | Kiểm tra kiểu tĩnh |

#### Mobile (App)

| Thư viện / Framework | Phiên bản | Vai trò |
|----------------------|-----------|---------|
| React Native | 0.81 | Mobile UI framework |
| Expo | 54 | SDK, build toolchain |
| Expo Router | 6 | File-based navigation |
| expo-notifications | 0.32 | Push notification |
| expo-secure-store | 15 | Lưu token bảo mật |
| react-native-pdf | 7 | Xem PDF trên thiết bị |
| react-native-webview | 13 | Nhúng nội dung web |

#### Backend (API Server)

| Thư viện / Framework | Phiên bản | Vai trò |
|----------------------|-----------|---------|
| NestJS | 11 | Framework API, tổ chức module |
| TypeScript | 5.7 | Kiểm tra kiểu tĩnh |
| Prisma ORM | 5.21 | Truy vấn DB, migration, seeding |
| pdf-lib | 1.17 | Thao tác PDF: bake chữ ký, embed metadata |
| pdf-parse | 2.4 | Đọc nội dung văn bản từ PDF |
| Puppeteer | 24 | Tạo PDF từ HTML (render headless) |
| sharp | 0.34 | Xử lý hình ảnh (thumbnail, chuyển đổi) |
| nodemailer | 8 | Gửi email qua SMTP |
| exceljs | 4.4 | Xuất báo cáo Excel |
| archiver | 7 | Đóng gói tệp ZIP |
| @nestjs/schedule | 6 | Cron job: nhắc hạn, deadline |
| @nestjs/jwt + passport-jwt | — | Xác thực JWT |
| bcrypt | 6 | Băm mật khẩu |
| OpenAI SDK | 6 | Giao tiếp với OpenRouter API (Gemini) |

#### Hạ tầng

| Thành phần | Phiên bản | Vai trò |
|------------|-----------|---------|
| PostgreSQL | 14 Alpine | Cơ sở dữ liệu quan hệ, Row-Level Security |
| Redis | 7 Alpine | Cache, quản lý phiên, hàng đợi nền |
| Docker + Docker Compose | — | Container hóa, triển khai đồng nhất |
| Nginx | — | Reverse proxy, serve Web App |
| Harbor Registry | — | Lưu trữ Docker image nội bộ |
| Local disk volume | — | Kho tệp PDF (mặc định); S3-compatible là tùy chọn |

---

## D. CHI TIẾT USE CASE

*Mỗi use case trình bày theo cấu trúc: Mục đích — Tác nhân — Điều kiện tiên quyết — Luồng chính — Ngoại lệ — Mức độ — Sequence diagram.*

---

### UC-1.1 — Quản lý đơn vị tổ chức

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Duy trì cơ cấu tổ chức đa cấp (ban, khối, phòng, nhóm) làm cơ sở định tuyến và phân quyền |
| Tác nhân | Quản trị hệ thống |
| Điều kiện | Đã đăng nhập; có quyền cấu hình tổ chức |
| Luồng chính | 1. Vào màn quản lý tổ chức → 2. Thêm/sửa đơn vị, thiết lập quan hệ cha–con → 3. Lưu |
| Ngoại lệ | Đơn vị đang được tham chiếu bởi người dùng hoặc luồng → cảnh báo, không cho xóa |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor QT as Quản trị
  participant UI as Web
  participant BE as API
  participant DB as Database

  QT->>UI: Vào màn quản lý tổ chức
  UI->>BE: GET /organizations
  BE->>DB: Query danh sách đơn vị
  DB-->>BE: Kết quả
  BE-->>UI: Cây tổ chức hiện tại
  UI-->>QT: Hiển thị

  QT->>UI: Thêm/sửa đơn vị, thiết lập quan hệ cha–con
  UI->>BE: POST/PUT /organizations

  alt Xóa đơn vị đang tham chiếu
    BE->>DB: Kiểm tra ràng buộc
    DB-->>BE: Đang tham chiếu
    BE-->>UI: Cảnh báo, từ chối xóa
  else Hợp lệ
    BE->>DB: Lưu
    DB-->>BE: OK
    BE-->>UI: Cập nhật thành công
  end

  UI-->>QT: Phản hồi kết quả
```

---

### UC-1.2 — Người dùng và chức danh

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Quản lý tài khoản người dùng, gán đơn vị, chức danh và vai trò phục vụ luồng nghiệp vụ và phân quyền |
| Tác nhân | Quản trị hệ thống |
| Điều kiện | Đã đăng nhập; có quyền quản lý người dùng |
| Luồng chính | 1. Tạo/sửa tài khoản → 2. Gán phòng ban, chức danh, vai trò → 3. Nhập thông tin chứng thư CA nếu dùng ký số → 4. Lưu |
| Ngoại lệ | Email hoặc mã nhân viên trùng → từ chối lưu, hiển thị lỗi |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor QT as Quản trị
  participant UI as Web
  participant BE as API
  participant DB as Database

  QT->>UI: Nhập thông tin người dùng (email, mã NV, phòng, chức danh, vai trò)
  QT->>UI: Nhập thông tin chứng thư CA (nếu có)
  UI->>BE: POST/PUT /users

  BE->>DB: Kiểm tra trùng email / mã nhân viên
  alt Trùng
    DB-->>BE: Lỗi unique
    BE-->>UI: Thông báo lỗi
    UI-->>QT: Yêu cầu sửa
  else Hợp lệ
    BE->>DB: Lưu tài khoản + chứng thư
    DB-->>BE: OK
    BE-->>UI: Tạo/cập nhật thành công
    UI-->>QT: Phản hồi thành công
  end
```

---

### UC-2.1 — Cấu hình ma trận quyền

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Kiểm soát tập hành động được phép thực hiện theo từng vai trò |
| Tác nhân | Quản trị hệ thống |
| Điều kiện | Đã đăng nhập; có quyền cấu hình phân quyền |
| Luồng chính | 1. Vào màn ma trận quyền → 2. Bật/tắt từng hành động theo vai trò → 3. Lưu; hệ thống áp dụng ngay |
| Ngoại lệ | Gỡ quyền của vai trò đang thực hiện session → áp dụng ở lần yêu cầu tiếp theo |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor QT as Quản trị
  participant UI as Web
  participant BE as API
  participant DB as Database

  QT->>UI: Vào màn ma trận quyền
  UI->>BE: GET /permissions/matrix
  BE->>DB: Query roles và permissions hiện tại
  DB-->>BE: Ma trận quyền
  BE-->>UI: Hiển thị ma trận
  UI-->>QT: Bảng vai trò × hành động

  QT->>UI: Bật/tắt hành động theo vai trò
  UI->>BE: PUT /permissions/matrix
  BE->>DB: Cập nhật
  DB-->>BE: OK
  BE-->>UI: Áp dụng ngay

  Note over BE,DB: Phiên đang hoạt động của vai trò bị gỡ quyền<br/>sẽ bị ảnh hưởng ở lần request tiếp theo
```

---

### UC-4.1 — Cấu hình luồng xử lý

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Định nghĩa các bước xử lý, hành động tại mỗi bước, người thụ lý và SLA cho từng loại văn bản |
| Tác nhân | Quản trị hệ thống |
| Điều kiện | Không có hồ sơ đang chạy trên luồng cần sửa cấu trúc (thêm/xóa bước) |
| Luồng chính | 1. Tạo luồng mới → 2. Thêm bước, chọn hành động (xét duyệt / phê duyệt / ký số / ban hành) → 3. Gán người thụ lý theo vai trò hoặc quy tắc tổ chức → 4. Đặt SLA (giờ) → 5. Lưu và gán làm mặc định cho loại văn bản |
| Ngoại lệ | Bước ký được gán người thụ lý không có quyền ký → cảnh báo khi lưu |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor QT as Quản trị
  participant UI as Web
  participant BE as API
  participant DB as Database

  QT->>UI: Tạo luồng mới
  UI->>BE: POST /workflows
  BE->>DB: Tạo bản ghi luồng
  DB-->>BE: ID luồng
  BE-->>UI: Luồng tạo thành công

  loop Thêm từng bước
    QT->>UI: Định nghĩa bước (hành động, thụ lý, SLA)
    UI->>BE: POST /workflow-steps

    BE->>DB: Kiểm tra hồ sơ đang chạy trên luồng
    alt Có hồ sơ đang chạy và thay đổi cấu trúc
      DB-->>BE: Đang tham chiếu
      BE-->>UI: Từ chối sửa cấu trúc
    else Hợp lệ
      alt Bước ký — thụ lý thiếu quyền ký
        BE-->>UI: Cảnh báo cấu hình
      end
      BE->>DB: Lưu bước
      DB-->>BE: OK
      BE-->>UI: Bước đã thêm
    end
  end

  QT->>UI: Gán luồng làm mặc định cho loại văn bản
  UI->>BE: PUT /document-types/{id}/workflow
  BE->>DB: Lưu
  DB-->>BE: OK
  BE-->>UI: Cấu hình hoàn tất
```

---

### UC-5.1 — Soạn thảo và trình ký

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Khởi tạo hồ sơ và đưa vào luồng xử lý |
| Tác nhân | Nhân viên / chuyên viên |
| Điều kiện | Đã đăng nhập; có quyền tạo hồ sơ |
| Luồng chính | 1. Nhập thông tin hồ sơ (tiêu đề, trích yếu, nơi nhận, loại văn bản) → 2. Tải lên ít nhất một tệp PDF làm bản chính → 3. Đính kèm tệp bổ sung nếu cần → 4. Chọn luồng xử lý (hệ thống gợi ý mặc định theo loại văn bản) → 5. Trình ký — hệ thống khóa hồ sơ, tạo việc cho bước đầu |
| Ngoại lệ | Thiếu tệp PDF bản chính → không cho phép trình ký |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor NV as Nhân viên
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant FS as Kho tệp
  participant NT as Thông báo

  NV->>UI: Nhập metadata hồ sơ (tiêu đề, trích yếu, nơi nhận, loại văn bản)
  NV->>UI: Tải lên PDF bản chính
  UI->>BE: POST /documents/upload (PDF)
  BE->>FS: Lưu tệp
  FS-->>BE: URL tệp
  BE->>DB: Ghi thông tin tệp
  BE-->>UI: Upload thành công

  opt Có tệp đính kèm bổ sung
    NV->>UI: Tải thêm tệp
    UI->>BE: POST /documents/upload (đính kèm)
    BE->>FS: Lưu tệp
    BE-->>UI: Upload thành công
  end

  UI-->>NV: Gợi ý luồng mặc định theo loại văn bản
  NV->>UI: Xác nhận luồng và trình ký
  UI->>BE: POST /documents/{id}/submit

  BE->>DB: Kiểm tra tồn tại PDF bản chính
  alt Thiếu PDF bản chính
    BE-->>UI: Từ chối, yêu cầu tải PDF
  else Hợp lệ
    BE->>DB: Khóa hồ sơ, chuyển trạng thái "Đang luân chuyển", tạo việc bước 1
    DB-->>BE: OK
    BE->>NT: Gửi thông báo cho thụ lý bước 1
    NT-->>Thụ lý: In-app / Email / SMS
    BE-->>UI: Trình ký thành công
  end
```

---

### UC-5.2 — Chỉnh sửa hồ sơ sau khi bị trả lại

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Cho phép người tạo cập nhật nội dung khi hồ sơ bị từ chối hoặc trả lại |
| Tác nhân | Nhân viên / chuyên viên (người tạo) |
| Điều kiện | Hồ sơ ở trạng thái Nháp (sau từ chối) hoặc trạng thái chờ bổ sung (sau trả lại) |
| Luồng chính | 1. Mở hồ sơ → 2. Xem lý do từ chối / trả lại → 3. Chỉnh sửa nội dung hoặc thay tệp PDF → 4. Trình ký lại |
| Ngoại lệ | Hồ sơ đang ở bước khác không phải trạng thái cho phép → ẩn chức năng sửa |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor NV as Nhân viên
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant NT as Thông báo

  NV->>UI: Mở hồ sơ từ danh sách
  UI->>BE: GET /documents/{id}
  BE->>DB: Lấy hồ sơ + lịch sử + trạng thái
  DB-->>BE: Dữ liệu hồ sơ

  alt Trạng thái không cho phép sửa
    BE-->>UI: Ẩn chức năng chỉnh sửa
  else Nháp (sau từ chối) hoặc Chờ bổ sung (sau trả lại)
    BE-->>UI: Nội dung hồ sơ + lý do từ chối/trả lại
    UI-->>NV: Hiển thị lý do và form chỉnh sửa

    NV->>UI: Chỉnh sửa nội dung / thay PDF
    UI->>BE: PUT /documents/{id}
    BE->>DB: Lưu thay đổi
    DB-->>BE: OK

    NV->>UI: Xác nhận trình ký lại
    UI->>BE: POST /documents/{id}/submit
    BE->>DB: Khởi động lại luồng, tạo việc bước 1
    DB-->>BE: OK
    BE->>NT: Thông báo thụ lý bước 1
    NT-->>Thụ lý: In-app / Email / SMS
    BE-->>UI: Trình ký thành công
  end
```

---

### UC-6.1 — Xử lý bước trong luồng

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Thực hiện hành động tại bước hiện tại (chuyển tiếp, trả lại, từ chối) đúng theo thẩm quyền |
| Tác nhân | Người được giao việc tại bước đó |
| Điều kiện | Đã đăng nhập; được giao việc tại bước hiện tại |
| Luồng chính | 1. Mở hồ sơ từ danh sách việc → 2. Xem PDF và lịch sử xử lý → 3. Thực hiện hành động (chuyển tiếp / trả lại bước trước / từ chối) → 4. Hệ thống cập nhật trạng thái, gửi thông báo cho bước tiếp theo |
| Ngoại lệ | Hồ sơ quá hạn → gắn nhãn cảnh báo; vẫn cho phép xử lý |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor TL as Thụ lý
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant NT as Thông báo

  TL->>UI: Mở việc từ danh sách "Việc của tôi"
  UI->>BE: GET /tasks/{id}
  BE->>DB: Lấy hồ sơ + lịch sử + tệp PDF
  DB-->>BE: Dữ liệu
  BE-->>UI: Chi tiết hồ sơ (có nhãn "Quá hạn" nếu vượt SLA)
  UI-->>TL: Hiển thị hồ sơ, PDF và lịch sử

  TL->>UI: Thực hiện hành động + ghi chú
  UI->>BE: POST /tasks/{id}/action

  BE->>DB: Ghi lịch sử thao tác

  alt Từ chối
    BE->>DB: Trạng thái → Nháp
    BE->>NT: Thông báo người tạo (lý do từ chối)
    NT-->>Người tạo: In-app / Email
  else Trả lại bước trước
    BE->>DB: Trạng thái → bước chỉ định
    BE->>NT: Thông báo thụ lý bước đó
    NT-->>Thụ lý bước trước: In-app / Email
  else Chuyển tiếp
    alt Còn bước tiếp theo
      BE->>DB: Tạo việc bước tiếp theo
      BE->>NT: Thông báo thụ lý bước tiếp
      NT-->>Thụ lý tiếp: In-app / Email / SMS
    else Hoàn tất tất cả bước
      BE->>DB: Trạng thái → Chờ ban hành
      BE->>NT: Thông báo văn thư
      NT-->>Văn thư: In-app / Email
    end
  end

  BE-->>UI: Xử lý thành công
```

---

### UC-7.1 — Ký số trên PDF

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Người ký xác nhận chữ ký số tại vị trí đã chọn trên bản PDF; hệ thống tạo phiên bản tệp mới sau mỗi lượt ký |
| Tác nhân | Người được giao bước ký |
| Điều kiện | Hồ sơ đang ở bước ký; người dùng có chứng thư CA hợp lệ |
| Luồng chính | 1. Mở PDF → 2. Kéo vùng đặt chữ ký, lưu tạm vị trí → 3. Xác nhận ký — hệ thống gọi CA, nhúng chữ ký vào PDF, lưu thành phiên bản mới → 4. Chuyển sang bước tiếp theo |
| Ngoại lệ | Một người không được ký hai lần trên cùng một tệp trong cùng một phiên; CA từ chối xác thực → thông báo lỗi, giữ nguyên trạng thái |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor KY as Người ký
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant FS as Kho tệp
  participant CA as CA Provider
  participant NT as Thông báo

  KY->>UI: Mở hồ sơ tại bước ký
  UI->>BE: GET /documents/{id}/pdf
  BE->>FS: Lấy phiên bản PDF hiện tại
  FS-->>BE: Tệp PDF
  BE-->>UI: Hiển thị PDF để ký

  KY->>UI: Kéo vùng đặt chữ ký, lưu tạm
  UI->>BE: POST /signatures/draft (tọa độ + kích thước)
  BE->>DB: Lưu tạm vị trí
  DB-->>BE: OK
  BE-->>UI: Vị trí đã lưu

  KY->>UI: Xác nhận ký
  UI->>BE: POST /signatures/finalize

  BE->>DB: Kiểm tra ràng buộc (1 người – 1 vị trí – 1 tệp / phiên)
  alt Vi phạm ràng buộc
    DB-->>BE: Đã ký trong phiên này
    BE-->>UI: Từ chối, thông báo lỗi
  else Hợp lệ
    BE->>CA: Gửi yêu cầu ký (hash PDF, tọa độ, chứng thư)
    alt CA từ chối xác thực
      CA-->>BE: Lỗi xác thực
      BE-->>UI: Thông báo lỗi, giữ nguyên trạng thái
    else CA xác nhận
      CA-->>BE: Chữ ký số
      BE->>BE: Nhúng chữ ký vào PDF (baking)
      BE->>FS: Lưu phiên bản tệp mới
      FS-->>BE: OK
      BE->>DB: Ghi phiên bản, cập nhật bước ký
      DB-->>BE: OK
      BE->>NT: Thông báo bước tiếp theo
      NT-->>Thụ lý tiếp: In-app / Email / SMS
      BE-->>UI: Ký thành công
    end
  end
```

---

### UC-8.1 — Ban hành văn bản

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Cấp số và công bố văn bản sau khi đã đủ chữ ký, hoàn tất thể thức |
| Tác nhân | Văn thư |
| Điều kiện | Hồ sơ đã qua tất cả bước ký; văn thư có quyền ban hành |
| Luồng chính | 1. Kiểm tra thể thức → 2. Cấp số văn bản theo quy tắc cấu hình → 3. Xác nhận ban hành → 4. Hệ thống chuyển trạng thái sang "Đã ban hành", thông báo các bên liên quan |
| Ngoại lệ | Thể thức không đúng → từ chối ban hành, ghi chú lý do |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor VT as Văn thư
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant NT as Thông báo

  VT->>UI: Mở hồ sơ "Chờ ban hành"
  UI->>BE: GET /documents/{id}
  BE->>DB: Lấy hồ sơ + PDF đã ký đầy đủ
  DB-->>BE: Dữ liệu
  BE-->>UI: Hiển thị hồ sơ
  UI-->>VT: Xem PDF và thông tin thể thức

  VT->>UI: Kiểm tra thể thức

  alt Thể thức không đúng
    VT->>UI: Ghi chú lý do, từ chối ban hành
    UI->>BE: POST /documents/{id}/publish-reject
    BE->>DB: Ghi nhận lý do
    DB-->>BE: OK
    BE-->>UI: Ghi nhận từ chối
  else Thể thức đúng
    VT->>UI: Xác nhận ban hành
    UI->>BE: POST /documents/{id}/publish
    BE->>DB: Cấp số văn bản theo quy tắc (năm/loại/đơn vị)
    BE->>DB: Cập nhật trạng thái "Đã ban hành"
    DB-->>BE: OK
    BE->>NT: Thông báo người tạo và các bên liên quan
    NT-->>Người liên quan: In-app / Email
    BE-->>UI: Ban hành thành công, hiển thị số văn bản
  end
```

---

### UC-8.2 — Lưu trữ và tra cứu

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Đưa văn bản đã ban hành vào kho lưu trữ theo tiêu chí phân loại; cho phép tra cứu và tải bản đã ký |
| Tác nhân | Văn thư; người dùng có quyền xem |
| Điều kiện | Văn bản đã ban hành |
| Luồng chính | 1. Văn thư (hoặc hệ thống tự động) phân loại văn bản (năm, loại, mức độ khẩn) → 2. Đưa vào kho → 3. Người dùng tra cứu theo bộ lọc → 4. Tải PDF đã ký hoặc gói ZIP theo phân quyền |
| Ngoại lệ | Người dùng không có quyền xem → ẩn hồ sơ khỏi kết quả tìm kiếm (RLS) |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor VT as Văn thư
  actor ND as Người dùng
  participant UI as Web
  participant BE as API
  participant DB as Database
  participant FS as Kho tệp

  rect rgb(240, 248, 255)
    Note over VT,DB: Lưu trữ
    VT->>UI: Mở hồ sơ đã ban hành, chọn phân loại (năm, loại, khẩn)
    UI->>BE: POST /documents/{id}/archive
    BE->>DB: Ghi phân loại, chuyển trạng thái "Đã vào kho"
    DB-->>BE: OK
    BE-->>UI: Lưu trữ thành công
  end

  rect rgb(255, 248, 240)
    Note over ND,FS: Tra cứu và tải
    ND->>UI: Tìm kiếm theo bộ lọc (từ khóa, năm, loại, đơn vị)
    UI->>BE: GET /documents?filters=...
    BE->>DB: Query với RLS (chỉ trả hồ sơ trong phạm vi quyền)
    DB-->>BE: Kết quả phù hợp
    BE-->>UI: Danh sách hồ sơ
    UI-->>ND: Hiển thị kết quả

    ND->>UI: Chọn hồ sơ, yêu cầu tải PDF
    UI->>BE: GET /documents/{id}/download
    BE->>DB: Xác minh quyền tải
    DB-->>BE: Hợp lệ
    BE->>FS: Lấy tệp PDF đã ký
    FS-->>BE: Tệp
    BE-->>UI: Stream tệp về client
    UI-->>ND: Tải về
  end
```

---

### UC-10.1 — Thông báo và kiểm soát hạn xử lý

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Nhắc người thụ lý về việc cần làm và cảnh báo khi hồ sơ sắp hoặc đã quá hạn |
| Tác nhân | Hệ thống (job nền) |
| Điều kiện | Hồ sơ đang trong luồng và chưa được xử lý |
| Luồng chính | 1. Job nền chạy định kỳ → 2. Phát hiện hồ sơ sắp đến hạn → 3. Gửi nhắc nhở (in-app, email, SMS theo cấu hình) → 4. Nếu quá hạn → gắn nhãn "Quá hạn", ghi nhật ký, thông báo bổ sung |
| Ngoại lệ | Kênh thông báo lỗi (email/SMS) → ghi log, thử lại |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  participant JOB as Cron Job
  participant BE as API
  participant DB as Database
  participant NT as Thông báo
  actor TL as Thụ lý

  loop Mỗi chu kỳ (ví dụ: 30 phút)
    JOB->>BE: Trigger kiểm tra hạn
    BE->>DB: Query hồ sơ đang xử lý, so sánh deadline

    DB-->>BE: Danh sách theo trạng thái hạn

    loop Hồ sơ sắp đến hạn
      BE->>NT: Gửi nhắc nhở
      NT->>TL: In-app / Email / SMS
      alt Kênh gửi lỗi
        NT-->>BE: Lỗi gửi
        BE->>DB: Ghi log lỗi, đánh dấu retry
      else Gửi thành công
        BE->>DB: Ghi log nhắc
      end
    end

    loop Hồ sơ đã quá hạn
      BE->>DB: Gắn nhãn "Quá hạn"
      BE->>NT: Gửi cảnh báo quá hạn (In-app + Email + SMS)
      NT->>TL: Thông báo quá hạn
      BE->>DB: Ghi nhật ký sự kiện quá hạn
    end
  end
```

---

### UC-13.1 — Nhật ký và giám sát

| Thuộc tính | Nội dung |
|------------|----------|
| Mục đích | Ghi nhận và cung cấp khả năng tra cứu toàn bộ thao tác nhạy cảm trên hệ thống phục vụ kiểm soát nội bộ và kiểm toán |
| Tác nhân | Quản trị / kiểm soát nội bộ |
| Điều kiện | Đã đăng nhập; có quyền xem nhật ký |
| Luồng chính | 1. Hệ thống ghi nhật ký tự động mỗi thao tác (đăng nhập, thay đổi cấu hình, ký, ban hành, xem/tải tệp) → 2. Quản trị tra cứu nhật ký theo bộ lọc (người dùng, thời gian, loại sự kiện) → 3. Xuất kết quả nếu cần |
| Ngoại lệ | Không áp dụng (nhật ký chỉ đọc, không cho phép sửa/xóa) |
| Mức độ | Bắt buộc |

```mermaid
sequenceDiagram
  actor NSD as Người dùng (bất kỳ)
  participant BE as API
  participant DB as Database
  actor QT as Quản trị / KS nội bộ
  participant UI as Web

  rect rgb(240, 255, 240)
    Note over NSD,DB: Ghi nhật ký tự động (xảy ra với mọi thao tác nhạy cảm)
    NSD->>BE: Thực hiện thao tác (đăng nhập / ký / ban hành / tải tệp / đổi cấu hình)
    BE->>BE: Xử lý nghiệp vụ
    BE->>DB: Ghi nhật ký (người dùng, thời gian, loại sự kiện, IP, kết quả)
    Note over DB: Nhật ký chỉ ghi thêm, không cho phép sửa/xóa
  end

  rect rgb(255, 255, 240)
    Note over QT,DB: Tra cứu và xuất nhật ký
    QT->>UI: Vào màn nhật ký, đặt bộ lọc (người dùng, thời gian, loại sự kiện)
    UI->>BE: GET /audit-logs?filters=...
    BE->>DB: Query theo bộ lọc + kiểm tra quyền xem
    DB-->>BE: Kết quả
    BE-->>UI: Danh sách sự kiện
    UI-->>QT: Hiển thị nhật ký

    opt Xuất báo cáo
      QT->>UI: Yêu cầu xuất
      UI->>BE: GET /audit-logs/export
      BE->>BE: Tổng hợp, tạo tệp (CSV/Excel)
      BE-->>UI: Tải về
      UI-->>QT: Tệp nhật ký
    end
  end
```

---

## Phụ lục

### P.1 Bảng thuật ngữ

| Thuật ngữ | Định nghĩa |
|-----------|------------|
| Bản chính (PDF) | Tệp PDF làm căn cứ ký, ban hành và lưu trữ |
| Trình ký | Hành động gửi hồ sơ vào luồng xử lý |
| Luồng | Chuỗi bước có thứ tự xác định quy trình xử lý một loại văn bản |
| Bước | Đơn vị nhỏ nhất trong luồng; một bước có thể có nhiều người ký theo thứ tự |
| Người thụ lý | Người được hệ thống giao việc tại bước hiện tại |
| Nơi nhận | Đơn vị tiếp nhận văn bản; ảnh hưởng đến logic gán người thụ lý |
| Trưởng đơn vị | Người đứng đầu phòng/ban liên quan, được gán thụ lý theo quy tắc tổ chức |
| Trưởng khối | Người đứng đầu khối chức năng trong cơ cấu tổ chức |
| Ký nháy | Ký xác nhận nội bộ trước bước ký số pháp lý cuối |
| Ký số pháp lý | Ký bằng chứng thư CA đáp ứng Luật Giao dịch điện tử 2023 |
| Ban hành | Cấp số và công bố văn bản chính thức |
| Lưu trữ | Phân loại và đưa văn bản đã ban hành vào kho theo tiêu chí |
| Từ chối | Kết thúc luồng, trả hồ sơ về trạng thái Nháp |
| Trả lại | Gửi hồ sơ ngược về bước trước để bổ sung; luồng tiếp tục sau khi hoàn chỉnh |

### P.2 Vòng đời trạng thái văn bản

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Nhap
  state "Nháp" as Nhap
  state "Đang luân chuyển" as Chay
  state "Chờ ban hành" as Cho
  state "Đã ban hành" as Da
  state "Đã vào kho" as Kho
  Nhap --> Chay: Trình ký
  Chay --> Nhap: Từ chối
  Chay --> Chay: Trả lại / xử lý tiếp
  Chay --> Cho: Hoàn tất tất cả bước
  Cho --> Da: Ban hành
  Da --> Kho: Lưu trữ
```

*Nhãn "Quá hạn" được gắn kèm trạng thái "Đang luân chuyển" khi vượt SLA, không thay đổi trạng thái chính.*

### P.3 Danh mục phân hệ

| STT | Nhóm | Phân hệ | Chức năng chính |
|-----|------|---------|-----------------|
| 1 | Quản trị | Tổ chức | Ban, khối, phòng, nhóm |
| 2 | | Nhân sự | Tài khoản, chức danh, chứng thư |
| 3 | | Phân quyền | RBAC kết hợp cấp chức danh |
| 4 | | Cấu hình | Công ty, chi nhánh, kết nối CA |
| 5 | Luồng | Cấu hình luồng | Bước, hành động, thụ lý, SLA |
| 6 | | Loại văn bản | Hợp đồng, tờ trình, công văn… |
| 7 | | Soạn thảo & trình ký | Hồ sơ, PDF, gửi luồng |
| 8 | | Xét duyệt | Văn thư |
| 9 | | Ký duyệt | Phê duyệt, ký số tuần tự |
| 10 | | Ban hành | Cấp số, công bố |
| 11 | Hỗ trợ | Quản lý đối tác | Hồ sơ đối tác, lịch sử văn bản liên quan |
| 12 | | Lưu trữ | Kho, phân loại, tra cứu |
| 13 | | AI hỗ trợ | Tra cứu, tóm tắt |
| 14 | | Thông báo | In-app, email, SMS |
| 15 | | Nhật ký | Ghi nhận và tra cứu thao tác |

### P.4 Stakeholder

| Đối tượng | Vai trò trong hệ thống | Yêu cầu chính |
|-----------|------------------------|---------------|
| Hội đồng quản trị / Tổng Giám đốc | Ký số cuối cùng, phê duyệt cấp cao | Thao tác ký đơn giản; xem trạng thái hồ sơ cần xử lý |
| Trưởng đơn vị / Trưởng khối | Phê duyệt chuyên môn | Nắm rõ tiến độ hồ sơ trong đơn vị; xử lý nhanh |
| Văn thư | Rà soát thể thức, cấp số, ban hành | Kiểm tra chính xác, kho lưu trữ rõ ràng |
| Nhân viên | Soạn thảo và trình ký | Giao diện trực quan, biết rõ hồ sơ đang ở bước nào |
| Đối tác / Khách hàng | Nhận văn bản đã ký | Nhận thông báo kịp thời, có thể tra cứu bản được gửi |
| Quản trị hệ thống | Cấu hình toàn bộ | Cấu hình linh hoạt, không cần can thiệp mã nguồn |

### P.5 Tài khoản kiểm thử

*Dùng cho môi trường kiểm thử / UAT. Thay đổi mật khẩu trước khi đưa vào môi trường sản xuất.*

| Tài khoản | Vai trò | Ghi chú |
|-----------|---------|---------|
| admin | Quản trị toàn hệ thống | Cấu hình tổ chức, luồng, phân quyền |
| giamdoc | Lãnh đạo (TGD) | Ký số, phê duyệt cấp cao |
| truongphong | Trưởng đơn vị | Xét duyệt, phê duyệt theo thẩm quyền |
| vanthu | Văn thư | Ban hành, lưu trữ |
| nhanvien | Nhân viên | Soạn thảo, trình ký |

### P.6 Cấp độ chức danh

| Mã | Tên | Cấp | Ghi chú |
|----|-----|-----|---------|
| POS_TGD | Tổng Giám đốc | 6 | Phê duyệt cao nhất |
| POS_PTGD | Phó Tổng Giám đốc | 5 | Cấp khối |
| POS_TK | Trưởng khối | 4 | Khối chuyên môn |
| POS_QTVHT | Quản trị vận hành | 3 | Vận hành hệ thống |
| POS_QLNV | Quản lý nghiệp vụ | 3 | Trưởng bộ phận |
| POS_CV | Chuyên viên | 2 | Thực hiện |
| POS_NV | Nhân viên | 1 | Thực hiện |

### P.7 Yêu cầu chức năng chi tiết

**7.1 Tổ chức và người dùng**
- Hỗ trợ cơ cấu đa cấp: ban → khối → phòng → nhóm.
- Một phòng có thể thuộc nhiều lĩnh vực nghiệp vụ.
- Mỗi người dùng được gán chứng thư CA (nhà cung cấp, serial) để thực hiện ký số.
- Định mức nhân sự được cấu hình theo phòng.

**7.2 Cấu hình luồng**
- Mỗi bước trong luồng có: loại hành động (xét duyệt / phê duyệt / ký số / ban hành), người thụ lý (theo vai trò, người cụ thể, trưởng đơn vị, trưởng khối, TGD/PTGD), và SLA tính theo giờ.
- Một bước có thể có nhiều người ký theo thứ tự.
- Không cho phép thay đổi cấu trúc luồng (thêm/xóa bước) khi còn hồ sơ đang xử lý trên luồng đó.
- Loại văn bản được gán luồng mặc định; người tạo có thể chọn luồng khác nếu được phép.

**7.3 Soạn thảo và trình ký**
- Hồ sơ phải có ít nhất một tệp PDF làm bản chính; không cho phép trình ký khi thiếu.
- Cho phép đính kèm tối đa 10 tệp bổ sung; tổng dung lượng theo chính sách cấu hình.
- Hồ sơ ở trạng thái Nháp cho đến khi người tạo chủ động trình ký.

**7.4 Ký số và phê duyệt**
- Trong một bước có nhiều người ký, thứ tự ký phải tuân theo cấu hình bước.
- Quá trình ký gồm hai bước liên tiếp: đặt vị trí chữ ký (lưu tạm) → xác nhận ký (tạo phiên bản tệp mới với chữ ký nhúng).
- Mỗi người chỉ được ký một lần tại một vị trí trên một tệp trong một phiên.
- Từ chối đưa hồ sơ về Nháp; trả lại đưa về bước chỉ định và tiếp tục luồng sau khi xử lý xong.

**7.5 Quản lý đối tác**
- Lưu trữ hồ sơ đối tác/khách hàng cơ bản.
- Liên kết văn bản đã ban hành với đối tác liên quan.

**7.6 Ban hành và lưu trữ**
- Cấp số tự động theo quy tắc cấu hình (năm, loại, đơn vị).
- Kho lưu trữ phân loại theo năm, loại văn bản và mức độ khẩn.
- Phân quyền xem/tải theo RLS; hỗ trợ tải đơn lẻ hoặc gói ZIP.

**7.7 Chính sách ký số**
- Hệ thống chỉ cho phép ký số qua API của nhà cung cấp CA được cấu hình hợp lệ; không hỗ trợ tải lên ảnh chữ ký cá nhân để thay thế chữ ký số.
- Vùng hiển thị chữ ký trên PDF là signature appearance do hệ thống sinh từ kết quả ký CA và metadata chứng thư.
- Trạng thái chứng thư CA hiển thị khi thực hiện ký số.

**7.8 Cảnh báo hạn xử lý**
- Job nền chạy định kỳ (ví dụ: mỗi 30 phút).
- Gửi nhắc nhở trước hạn xử lý (ví dụ: trước 2 giờ).
- Khi quá hạn: gắn nhãn trên hồ sơ, ghi nhật ký, gửi thông báo bổ sung.

**7.9 Quản trị**
- Ma trận quyền cấu hình theo vai trò.
- Cấu hình SMTP, SMS gateway, kết nối CA.
- Quản lý chi nhánh và thông tin công ty.
- Nhật ký ghi đầy đủ các thao tác nhạy cảm.

### P.8 Yêu cầu phi chức năng

| # | Hạng mục | Yêu cầu |
|---|----------|---------|
| 1 | Hiệu năng | Thời gian phản hồi API nghiệp vụ thông thường dưới 2 giây ở tải bình thường |
| 2 | Tính sẵn sàng | Uptime tối thiểu 99% trong giờ hành chính; cấu hình HA theo môi trường triển khai |
| 3 | Khả năng mở rộng | Hỗ trợ tăng số người dùng đồng thời mà không cần thay đổi kiến trúc |
| 4 | Bảo mật | Tuân thủ các yêu cầu tại mục C.IV |
| 5 | Tính toàn vẹn dữ liệu | Nhật ký không thể sửa/xóa; phiên bản tệp PDF không thể ghi đè sau khi ký |
| 6 | Khả năng sử dụng | Giao diện tương thích desktop và tablet; hỗ trợ PWA |
| 7 | Khả năng kiểm thử | Mỗi nghiệp vụ chính có kịch bản kiểm thử tương ứng trong tài liệu test plan |
| 8 | Sao lưu | Sao lưu cơ sở dữ liệu và kho tệp định kỳ; có quy trình khôi phục đã kiểm thử |

### P.9 Yêu cầu AI hỗ trợ

Tính năng AI được triển khai theo lộ trình, sau khi lõi nghiệp vụ (nhóm 1–8 và 13) đã ổn định.

| Tính năng | Mô tả | Ràng buộc |
|-----------|-------|-----------|
| Hỏi đáp trên kho văn bản | Người dùng đặt câu hỏi tự nhiên; hệ thống trả lời có trích dẫn nguồn văn bản | Chỉ trả lời trên tập văn bản người dùng có quyền xem |
| Tóm tắt nội dung | Tóm tắt hồ sơ tại màn hình chi tiết | Theo phân quyền; không lưu kết quả vào hồ sơ nếu không được xác nhận |
| Gợi ý luồng | Đề xuất luồng phù hợp khi người tạo chọn loại văn bản | Dựa trên lịch sử và cấu hình; người dùng xác nhận cuối cùng |

### P.10 Mô hình dữ liệu khái niệm

Các cụm dữ liệu chính và quan hệ giữa chúng:

- **Tổ chức:** người dùng, đơn vị, chức danh, vai trò, quyền
- **Luồng:** định nghĩa luồng, bước, gán thụ lý
- **Văn bản:** hồ sơ, tệp đính kèm, phiên bản tệp
- **Xử lý:** lịch sử duyệt, lịch sử ký, ban hành
- **Nhóm:** nhóm phòng ban
- **Đối tác:** hồ sơ khách hàng

```mermaid
erDiagram
  USER ||--o{ DOCUMENT : creates
  DOCUMENT ||--o{ DOCUMENT_ATTACHMENT : has
  DOCUMENT ||--o{ DOC_HISTORY : logs
  WORKFLOW ||--o{ WORKFLOW_STEP : contains
  WORKFLOW_STEP ||--o{ WORKFLOW_STEP_ASSIGNEE : assigns
  DOCUMENT }o--|| WORKFLOW : uses
```

### P.11 Tích hợp ngoài

| Loại | Nhà cung cấp / Giao thức | Ghi chú |
|------|--------------------------|---------|
| Nhà cung cấp CA | VNPT SmartCA, Viettel-CA, FPT-CA, BKAV-CA, MISA eSign | Cấu hình qua giao diện quản trị; hỗ trợ đồng thời nhiều CA |
| Email | SMTP tiêu chuẩn (Nodemailer) | Tương thích Gmail, Office 365, Mailgun, SendGrid và bất kỳ SMTP nào |
| SMS | eSMS.vn, SpeedSMS, Twilio | Cấu hình chọn nhà cung cấp theo môi trường triển khai |
| Lưu trữ tệp | Local disk (Docker volume) — mặc định; S3-compatible (MinIO, AWS S3) — tuỳ chọn | Chuyển đổi không cần thay đổi mã nguồn |

### P.12 Căn cứ pháp lý

| Văn bản | Yêu cầu liên quan | Gợi ý kiểm chứng |
|---------|-------------------|------------------|
| Luật Giao dịch điện tử 2023 | Chữ ký số, bằng chứng ký | Kịch bản ký — tải bản ký — đối chiếu chứng thư |
| Nghị định 30/2020/NĐ-CP | Thể thức và kỹ thuật trình bày văn bản | Kiểm tra mẫu số, thể thức ban hành |
| Luật Lưu trữ 2011 | Thời hạn và phân loại lưu trữ | Kiểm tra phân loại kho, thời hạn bảo quản |
| Nghị định 13/2023/NĐ-CP | Bảo vệ dữ liệu cá nhân | Kiểm tra RLS và phân quyền xem theo vai trò |

**Cam kết kỹ thuật:** chữ ký được nhúng trực tiếp vào tệp PDF (không tách rời); nhật ký thao tác lưu tối thiểu 5 năm cho các sự kiện nhạy cảm; hỗ trợ TSA (dấu thời gian tin cậy) theo cấu hình triển khai.

### P.13 Lộ trình triển khai

| Giai đoạn | Phạm vi | Mục tiêu |
|-----------|---------|---------|
| 1 — Nền tảng | Tổ chức, người dùng, phân quyền, cấu hình hệ thống | Hệ thống có thể cấu hình và quản lý người dùng |
| 2 — Luồng và ký | PDF, cấu hình luồng, trình ký, xét duyệt, ký số, ban hành | Vận hành được luồng văn bản đầu cuối |
| 3 — Mở rộng | Báo cáo, AI hỗ trợ, quản lý đối tác, dashboard nâng cao | Nâng cao hiệu quả vận hành và phân tích |
| 4 — Vận hành | Đào tạo người dùng, chuyển đổi tài liệu giấy sang điện tử | Chuyển đổi hoàn toàn sang môi trường số |

### P.14 Tình huống sử dụng đại diện

**Tình huống 1 — Luồng thông thường**
Nhân viên soạn hồ sơ, tải PDF, trình ký → văn thư xét duyệt thể thức → trưởng phòng phê duyệt nội dung → lãnh đạo ký số → văn thư cấp số ban hành → hệ thống lưu vào kho.

**Tình huống 2 — Từ chối**
Trưởng phòng từ chối với lý do → hồ sơ về Nháp → hệ thống ghi lý do vào lịch sử → người tạo sửa và trình ký lại.

**Tình huống 3 — Trả lại**
Lãnh đạo trả lại về bước xét duyệt để bổ sung thông tin → văn thư bổ sung → luồng tiếp tục từ bước đó.

**Tình huống 4 — Ký tuần tự nhiều người**
Hồ sơ có hai người ký trong cùng một bước → người ký thứ nhất ký trên phiên bản hiện tại → phiên bản mới được tạo → người ký thứ hai ký trên phiên bản đã có chữ ký thứ nhất.

**Tình huống 5 — Tra cứu sau ban hành**
Người dùng tìm kiếm văn bản theo từ khóa hoặc bộ lọc → kết quả chỉ hiển thị hồ sơ trong phạm vi quyền → tải PDF đã ký hoặc liên kết với hồ sơ đối tác.

---
