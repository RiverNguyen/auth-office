# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)
## E-Office Bateco — Quản trị và Văn phòng số

| Thuộc tính | Giá trị |
|-----------|---------|
| **Phiên bản** | 2.0 |
| **Ngày cập nhật** | 11/04/2026 |
| **Trạng thái** | Bản chính thức |
| **Dựa trên** | Tài liệu yêu cầu hệ thống (BRD) E-Office Bateco, phiên bản 3.0 |
| **Tác giả** | UNICOM Technology Solutions Co., Ltd |

---

## Mục lục

**[1. Giới thiệu tài liệu](#1-giới-thiệu-tài-liệu)**
- [1.1 Mục đích](#11-mục-đích)
- [1.2 Phạm vi hệ thống](#12-phạm-vi-hệ-thống)
- [1.3 Định nghĩa và viết tắt](#13-định-nghĩa-và-viết-tắt)
- [1.4 Các tài liệu liên quan](#14-các-tài-liệu-liên-quan)

**[2. Mô tả tổng quan hệ thống](#2-mô-tả-tổng-quan-hệ-thống)**
- [2.1 Bối cảnh](#21-bối-cảnh)
- [2.2 Đối tượng người dùng](#22-đối-tượng-người-dùng)
- [2.3 Vòng đời hồ sơ](#23-vòng-đời-hồ-sơ)
- [2.4 Ràng buộc hệ thống](#24-ràng-buộc-hệ-thống)

**[3. Yêu cầu chức năng](#3-yêu-cầu-chức-năng)**
- [3.1 MOD-ORG — Quản lý cơ cấu tổ chức](#31-mod-org--quản-lý-cơ-cấu-tổ-chức)
- [3.2 MOD-USER — Quản lý người dùng và chức danh](#32-mod-user--quản-lý-người-dùng-và-chức-danh)
- [3.3 MOD-AUTH — Phân quyền](#33-mod-auth--phân-quyền)
- [3.4 MOD-CAT — Danh mục hệ thống](#34-mod-cat--danh-mục-hệ-thống)
- [3.5 MOD-WF — Cấu hình luồng xử lý](#35-mod-wf--cấu-hình-luồng-xử-lý)
- [3.6 MOD-DOC — Soạn thảo và trình ký](#36-mod-doc--soạn-thảo-và-trình-ký)
- [3.7 MOD-PROC — Xử lý bước trong luồng](#37-mod-proc--xử-lý-bước-trong-luồng)
- [3.8 MOD-SIGN — Ký số trên PDF](#38-mod-sign--ký-số-trên-pdf)
- [3.9 MOD-PUB — Ban hành văn bản](#39-mod-pub--ban-hành-văn-bản)
- [3.10 MOD-ARC — Lưu trữ và tra cứu](#310-mod-arc--lưu-trữ-và-tra-cứu)
- [3.11 MOD-NOTI — Thông báo và kiểm soát hạn xử lý](#311-mod-noti--thông-báo-và-kiểm-soát-hạn-xử-lý)
- [3.12 MOD-RPT — Báo cáo và thống kê](#312-mod-rpt--báo-cáo-và-thống-kê)
- [3.13 MOD-PART — Quản lý đối tác](#313-mod-part--quản-lý-đối-tác)
- [3.14 MOD-AI — Trợ lý AI](#314-mod-ai--trợ-lý-ai)
- [3.15 MOD-LOG — Nhật ký và kiểm toán](#315-mod-log--nhật-ký-và-kiểm-toán)

**[4. Yêu cầu phi chức năng](#4-yêu-cầu-phi-chức-năng)**
- [4.1 NFR-SEC — Bảo mật](#41-nfr-sec--bảo-mật)
- [4.2 NFR-PERF — Hiệu năng](#42-nfr-perf--hiệu-năng)
- [4.3 NFR-AVAIL — Khả dụng và phục hồi](#43-nfr-avail--khả-dụng-và-phục-hồi)
- [4.4 NFR-COMPAT — Tương thích thiết bị và trình duyệt](#44-nfr-compat--tương-thích-thiết-bị-và-trình-duyệt)
- [4.5 NFR-INFRA — Hạ tầng triển khai](#45-nfr-infra--hạ-tầng-triển-khai)
- [4.6 NFR-DATA — Toàn vẹn và lưu trữ dữ liệu](#46-nfr-data--toàn-vẹn-và-lưu-trữ-dữ-liệu)

**[5. Yêu cầu giao diện ngoài](#5-yêu-cầu-giao-diện-ngoài)**
- [5.1 Nhà cung cấp CA ký số](#51-nhà-cung-cấp-ca-ký-số)
- [5.2 Email SMTP](#52-email-smtp)
- [5.3 SMS Gateway](#53-sms-gateway)
- [5.4 OpenRouter AI](#54-openrouter-ai)

**[6. Ràng buộc nghiệp vụ tổng quát](#6-ràng-buộc-nghiệp-vụ-tổng-quát)**

**[Phụ lục A — Sơ đồ tương tác và mô tả luồng](#3-yêu-cầu-chức-năng)** *(nằm trong mục 3, theo từng chức năng)*

---

## 1. Giới thiệu tài liệu

### 1.1 Mục đích

Tài liệu này mô tả yêu cầu chức năng, yêu cầu phi chức năng và các ràng buộc nghiệp vụ của **E-Office Bateco**. Dùng làm căn cứ khi thiết kế chi tiết, lập trình, kiểm thử và nghiệm thu. Mỗi yêu cầu có thể kiểm tra được và có thể đối chiếu với BRD.

Người đọc chính: lập trình viên, kiểm thử, vận hành hệ thống, quản lý dự án và đại diện kỹ thuật phía khách hàng.

### 1.2 Phạm vi hệ thống

**E-Office Bateco** là phần mềm quản lý văn bản và văn phòng số cho BATECO. Hệ thống xử lý trọn vòng đời hồ sơ nội bộ: soạn thảo, trình ký, xét duyệt, phê duyệt, ký số, ban hành và lưu trữ, trên một nền tảng chung, dùng qua trình duyệt web và ứng dụng di động.

Tệp PDF là định dạng bản chính cho mọi giao dịch ký và ban hành. Chữ ký số được nhúng trực tiếp vào tệp PDF; phiên bản tệp được kiểm soát sau mỗi lượt ký nhằm đáp ứng yêu cầu pháp lý về giao dịch điện tử.

**Trong phạm vi:**

| Nhóm chức năng | Mô tả |
|----------------|-------|
| Cơ cấu tổ chức | Quản lý đơn vị đa cấp, người dùng, chức danh, định mức |
| Phân quyền | RBAC kết hợp cấp chức danh và Row-Level Security |
| Danh mục | Loại văn bản, lĩnh vực, mẫu tài liệu |
| Luồng xử lý | Cấu hình bước, hành động, người thụ lý, SLA linh hoạt |
| Vòng đời hồ sơ | Soạn thảo → trình ký → xét duyệt → phê duyệt → ký số → ban hành → lưu trữ |
| Ký số PDF | Tích hợp 5 nhà cung cấp CA; đặt tọa độ chữ ký; nhúng chữ ký vào PDF |
| Thông báo | Trong ứng dụng, email (SMTP), SMS (eSMS/SpeedSMS/Twilio) |
| Báo cáo | Thống kê hồ sơ, thời gian xử lý, xuất Excel |
| Đối tác | Danh mục đối tác, lịch sử văn bản trao đổi |
| Trợ lý AI | Tóm tắt văn bản, hỗ trợ soạn thảo (OpenRouter · Gemini 2.0 Flash) |
| Kiểm toán | Nhật ký bất biến cho toàn bộ thao tác nhạy cảm |
| Di động | Ứng dụng React Native (Expo 54) cho iOS và Android |

**Ngoài phạm vi:** Quản lý nhân sự (HRM), kế toán/tài chính, quản lý dự án, cổng thông tin công khai.

### 1.3 Định nghĩa và viết tắt

| Thuật ngữ | Giải thích |
|-----------|-----------|
| Hồ sơ | Đơn vị xử lý trong luồng; gồm tiêu đề, nội dung, tệp PDF, metadata và lịch sử xử lý |
| Luồng xử lý | Chuỗi bước được cấu hình sẵn mà một hồ sơ phải trải qua từ khi trình ký đến khi ban hành |
| Bước | Một đơn vị xử lý trong luồng, xác định loại hành động, người/nhóm thụ lý và SLA |
| Hành động | Loại xử lý tại một bước: xét duyệt (review), phê duyệt (approve), ký số (sign), ban hành (publish) |
| SLA | Thời hạn tối đa cho phép xử lý một bước, tính bằng giờ |
| Tọa độ ký | Vị trí (x, y, trang) trên tệp PDF nơi đặt hình ảnh chữ ký hiển thị |
| Ký nháy | Ký xác nhận nội dung chuyên môn bởi cấp trung gian; không phải ký ban hành cuối |
| Chứng thư số | Chứng thư PKI do CA cấp, liên kết với danh tính người ký |
| CA | Certificate Authority — nhà cung cấp dịch vụ chứng thư và ký số |
| Ban hành | Hành động chính thức hóa văn bản đã ký đầy đủ; gán số văn bản và phân phối đến nơi nhận |
| Số văn bản | Mã định danh chính thức được cấp tại bước ban hành; có thể cấu hình pattern tự động |
| Định mức | Giới hạn nhân sự và phạm vi thẩm quyền phê duyệt gắn theo chức danh |
| RLS | Row-Level Security — kiểm soát quyền truy cập dữ liệu ở cấp hàng trong PostgreSQL |
| RBAC | Role-Based Access Control — phân quyền theo vai trò |
| JWT | JSON Web Token — phương thức xác thực không trạng thái |
| SMTP | Simple Mail Transfer Protocol — giao thức gửi email |
| FR | Functional Requirement — yêu cầu chức năng |
| NFR | Non-Functional Requirement — yêu cầu phi chức năng |
| MOD | Module — phân hệ chức năng trong hệ thống |

### 1.4 Các tài liệu liên quan

| # | Tài liệu | Phiên bản |
|---|---------|----------|
| 1 | BRD_E-Office_Bateco | v3.0 |
| 2 | Luật Giao dịch điện tử số 20/2023/QH15 | — |
| 3 | Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân | — |
| 4 | Nghị định 30/2020/NĐ-CP về công tác văn thư | — |
| 5 | Thông tư 01/2019/TT-BNV hướng dẫn nghị định 30 | — |

---

## 2. Mô tả tổng quan hệ thống

### 2.1 Bối cảnh

BATECO đang vận hành quy trình ký duyệt văn bản thủ công, không có công cụ số hóa tập trung để theo dõi luồng xử lý và trạng thái hồ sơ. Nhân sự phải tự liên hệ với nhau để xác nhận trạng thái, gây chậm trễ và thiếu minh bạch trong quản trị.

E-Office Bateco thay thế quy trình này. Hệ thống vận hành theo mô hình client–server, bao gồm ứng dụng web (SPA) và ứng dụng di động kết nối đến API backend thống nhất. Toàn bộ dữ liệu nghiệp vụ được lưu trong PostgreSQL với Row-Level Security. Redis phục vụ cache phiên đăng nhập và hàng đợi xử lý nền.

### 2.2 Đối tượng người dùng

| Actor | Chức năng chính |
|-------|----------------|
| **Nhân viên / Chuyên viên** | Soạn thảo hồ sơ, đính kèm PDF, trình ký, theo dõi tiến độ hồ sơ của mình |
| **Văn thư** | Tiếp nhận hồ sơ trình ký, rà soát hình thức, cấp số văn bản, ban hành, lưu trữ |
| **Trưởng đơn vị / Trưởng khối** | Xét duyệt nội dung chuyên môn, ký nháy, theo dõi tải xử lý của đơn vị |
| **Lãnh đạo** (TGD, PTGD, Chủ tịch) | Phê duyệt và ký số cuối cùng; ủy quyền ký khi vắng mặt |
| **Quản trị viên** | Cấu hình cơ cấu tổ chức, phân quyền, danh mục, luồng xử lý; giám sát hệ thống |

### 2.3 Vòng đời hồ sơ

Một hồ sơ di chuyển tuần tự qua các trạng thái sau; nhánh trả lại có thể xuất hiện tại bất kỳ bước xử lý nào:

```mermaid
stateDiagram-v2
    [*] --> draft : Tạo hồ sơ
    draft --> submitted : Trình ký
    submitted --> processing : Tiếp nhận bước đầu
    processing --> processing : Chuyển bước tiếp
    processing --> rejected : Trả lại
    rejected --> draft : Chỉnh sửa lại
    draft --> cancelled : Huỷ
    processing --> signed : Ký số hoàn tất
    signed --> publishing : Văn thư tiếp nhận ban hành
    publishing --> published : Ban hành
    published --> [*]
```

**Bảng trạng thái hồ sơ:**

| Trạng thái | Ý nghĩa |
|-----------|---------|
| `draft` | Bản nháp — đang soạn thảo hoặc chờ chỉnh sửa lại sau khi bị trả |
| `submitted` | Đã trình ký — chờ bước đầu tiên trong luồng tiếp nhận |
| `processing` | Đang xử lý — hồ sơ đang ở một bước trong luồng |
| `rejected` | Bị trả lại — cần chỉnh sửa rồi trình lại |
| `signed` | Đã ký số đủ các lượt theo luồng |
| `publishing` | Đang chờ ban hành — văn thư đang thực hiện bước cuối |
| `published` | Đã ban hành chính thức |
| `cancelled` | Đã huỷ — không thể thực hiện thêm thao tác |

> **Trạng thái quá hạn** là trạng thái động: khi thời gian hiện tại vượt deadline của bước đang xử lý, hệ thống gắn cờ `overdue` và kích hoạt gửi thông báo nhắc nhở. Trạng thái này không thay thế trạng thái chính.

### 2.4 Ràng buộc hệ thống

| Ràng buộc | Mô tả |
|----------|-------|
| Định dạng bản chính | Tệp PDF là duy nhất được phép ký số và ban hành |
| Toàn vẹn tệp | Sau khi ký, tệp PDF không được phép chỉnh sửa; hệ thống lưu phiên bản riêng sau mỗi lượt ký |
| Pháp lý ký số | Chữ ký số phải qua CA được Bộ TT&TT công nhận; tuân thủ Luật GDĐT 2023 |
| Dữ liệu cá nhân | Xử lý và lưu trữ tuân thủ NĐ 13/2023 về bảo vệ dữ liệu cá nhân |
| Nhật ký | Mọi thao tác nhạy cảm phải được ghi nhật ký bất biến |
| Phiên đăng nhập | Tự động hết hạn sau 30 phút không hoạt động |
| Kiến trúc triển khai | Docker Compose; Nginx làm reverse proxy; không phụ thuộc cloud provider cụ thể |

---

## 3. Yêu cầu chức năng

> **Quy ước mã yêu cầu:** `FR-[MODULE]-[NNN]` — ví dụ: FR-ORG-001  
> **Mức ưu tiên:** Cao (đợt 1) · Trung bình (đợt 2) · Thấp (để sau)
>
> **Cách đọc bảng “Diễn biến nghiệp vụ”** (đi kèm sơ đồ tương tác ngay phía trên):  
> — **Tương tác:** việc người dùng và hệ thống làm, lần lượt theo sơ đồ.  
> — **Điều kiện / quy tắc:** ghi rõ điều có thể kiểm tra; nhánh lỗi thì ghi rõ *khi nào* xảy ra lỗi (tránh câu chung chung). Dòng API, hàm xử lý, tên bảng chỉ để **tham khảo khi code**, không thay cho mô tả nghiệp vụ.  
> — **Kết quả hoặc lỗi:** luồng chạy tiếp / thành công, hoặc hệ thống từ chối và lý do có thể kiểm thử.  
> Chi tiết từng trường dữ liệu nằm ở các bảng **Đặc tả trường** / **Đặc tả bước kiểm chứng** bên dưới (nếu có).

---

### 3.1 MOD-ORG — Quản lý cơ cấu tổ chức

Phân hệ cho phép quản trị viên xây dựng và duy trì cây tổ chức đa cấp của BATECO. Mỗi đơn vị có thể là ban, khối, phòng, nhóm hoặc bất kỳ cấp nào theo thực tế tổ chức.

#### FR-ORG-001 — Tạo đơn vị tổ chức

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Quản trị viên |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Đã đăng nhập với quyền quản trị tổ chức |
| **Điều kiện hậu** | Đơn vị mới tồn tại trong cây tổ chức; ghi nhật ký |

**Dữ liệu đầu vào:**

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên đơn vị | VARCHAR(200) | Có | Duy nhất trong cùng cấp cha; 2–200 ký tự |
| Mã đơn vị | VARCHAR(30) | Có | Duy nhất toàn hệ thống; chỉ chữ cái, số, gạch nối |
| Đơn vị cha | FK → org_units | Không | Nếu để trống, là gốc cây tổ chức |
| Lĩnh vực | FK[] → domains | Không | Danh sách lĩnh vực chuyên môn đơn vị tham gia |
| Trưởng đơn vị | FK → users | Không | Phải là người dùng đang hoạt động |
| Mô tả | TEXT | Không | Tối đa 500 ký tự |
| Trạng thái | ENUM | Có | active · inactive |

**Luồng chính:**
1. Quản trị viên truy cập "Cơ cấu tổ chức" → "Thêm đơn vị".
2. Nhập thông tin; chọn đơn vị cha nếu không phải cấp gốc.
3. Hệ thống kiểm tra trùng mã, trùng tên trong cùng cấp cha.
4. Lưu bản ghi; cập nhật cây tổ chức ngay lập tức.
5. Ghi nhật ký: actor, đơn vị tạo, timestamp.

**Quy tắc nghiệp vụ:**
- Cây tổ chức không giới hạn số cấp.
- Mã đơn vị không được thay đổi sau khi tạo.
- Đơn vị ở trạng thái inactive không xuất hiện trong danh sách lựa chọn khi gán người dùng hoặc cấu hình luồng.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo đơn vị tổ chức
    alt JWT không hợp lệ hoặc hết hạn
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Không có quyền
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng mã đơn vị
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng tên trong cùng cấp cha
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    opt parentId có giá trị
        alt Đơn vị cha không tồn tại
            SYS->>U: Phản hồi không tìm thấy dữ liệu
        end
        alt Đơn vị cha đang inactive
            SYS->>U: Phản hồi lỗi dữ liệu đầu vào
        end
    end
    opt headId có giá trị
        alt Người dùng không tồn tại hoặc inactive
            SYS->>U: Phản hồi không tìm thấy dữ liệu
        end
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo đơn vị tổ chức — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Gợi ý kỹ thuật (API / hàm / bảng): POST /api/org-units / createOrgUnit() · Thực thể dữ liệu: org_units.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 4 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 5 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 6 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 7 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 8 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 9 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 10 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 11 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |

---

#### FR-ORG-002 — Sửa thông tin đơn vị

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Quản trị viên |
| **Ưu tiên** | Cao |

**Luồng chính:** Quản trị viên chọn đơn vị → chỉnh sửa các trường cho phép → lưu → hệ thống ghi nhật ký thay đổi (giá trị trước/sau).

**Quy tắc:** Mã đơn vị không thể sửa. Thay đổi đơn vị cha thực hiện qua FR-ORG-004.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu cập nhật đơn vị tổ chức
    alt Lỗi xác thực hoặc quyền
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    opt name thay đổi
        SYS->>DB: Truy vấn dữ liệu
        DB->>SYS: Trả kết quả tra cứu dữ liệu
        alt Trùng tên
            SYS->>U: Phản hồi lỗi xung đột dữ liệu
        end
    end
    opt headId thay đổi
        alt Không hợp lệ
            SYS->>U: Phản hồi không tìm thấy dữ liệu
        end
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu cập nhật đơn vị tổ chức — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Gợi ý kỹ thuật (API / hàm / bảng): PATCH /api/org-units/:id / updateOrgUnit() · Thực thể dữ liệu: org_units.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 6 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 7 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 8 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |

---

#### FR-ORG-003 — Vô hiệu hóa đơn vị

**Quy tắc:** Không vô hiệu hóa khi còn nhân sự active hoặc đơn vị con active. Soft delete (status → inactive). Lịch sử hồ sơ không bị ảnh hưởng.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu cập nhật đơn vị tổ chức
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt Đơn vị đã inactive
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Thống kê dữ liệu
    DB->>SYS: Thống kê dữ liệu
    alt Còn nhân sự active
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu cập nhật đơn vị tổ chức — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Gợi ý kỹ thuật (API / hàm / bảng): PATCH /api/org-units/:id / updateOrgUnit() · Thực thể dữ liệu: org_units.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 6 | Thống kê dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 7 | Thống kê dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
---

#### FR-ORG-004 — Di chuyển đơn vị trong cây

**Quy tắc:** Không di chuyển đơn vị thành con của chính nó hoặc con của nhánh của nó (tránh vòng lặp). Ghi nhật ký: đơn vị cha cũ, đơn vị cha mới.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu cập nhật đơn vị tổ chức
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Đơn vị cha mới không tồn tại
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt Đơn vị cha mới inactive
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu cập nhật đơn vị tổ chức — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Gợi ý kỹ thuật (API / hàm / bảng): PATCH /api/org-units/:id / updateOrgUnit() · Thực thể dữ liệu: org_units.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 6 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 7 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
---

#### FR-ORG-005 — Xem cơ cấu tổ chức

**Chức năng:** Tree view có thể mở/đóng từng nhánh. Thông tin mỗi node: tên, mã, số nhân sự, trưởng đơn vị. Tìm kiếm theo tên/mã; highlight trong cây. Lọc theo trạng thái.

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tra cứu đơn vị tổ chức
    alt JWT không hợp lệ
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: flatList
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tra cứu đơn vị tổ chức — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Gợi ý kỹ thuật (API / hàm / bảng): GET /api/org-units / getOrgTree() · Thực thể dữ liệu: org_units.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 4 | flatList — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
**Đặc tả trường response:**

| Trường | Nguồn | Mô tả |
|--------|-------|-------|
| id | org_units.id | UUID đơn vị |
| name | org_units.name | Tên đơn vị |
| code | org_units.code | Mã đơn vị |
| status | org_units.status | active / inactive |
| head | users (join) | Thông tin trưởng đơn vị (id, fullName) |
| userCount | COUNT(users WHERE status=active) | Số nhân sự đang hoạt động |
| children | recursiveArray | Mảng đơn vị con đệ quy |
| domains | domains[] | Danh sách lĩnh vực |

---

### 3.2 MOD-USER — Quản lý người dùng và chức danh

#### FR-USER-001 — Tạo người dùng

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Quản trị viên |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Đơn vị tổ chức và chức danh đích đã tồn tại |
| **Điều kiện hậu** | Tài khoản tạo thành công; mật khẩu mã hoá bcrypt; ghi nhật ký |

**Dữ liệu đầu vào:**

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Họ và tên | VARCHAR(100) | Có | 2–100 ký tự |
| Tên đăng nhập | VARCHAR(50) | Có | Duy nhất; 4–50 ký tự; chỉ chữ-số-gạch dưới |
| Mật khẩu khởi tạo | VARCHAR | Có | ≥8 ký tự; ≥1 chữ hoa; ≥1 số |
| Email | VARCHAR(100) | Có | Hợp lệ; duy nhất |
| Số điện thoại | VARCHAR(15) | Có | Định dạng Việt Nam 10–11 chữ số |
| Mã nhân viên | VARCHAR(20) | Có | Duy nhất |
| Đơn vị | FK → org_units | Có | Đơn vị đang active |
| Chức danh | FK → positions | Có | Chức danh đang active |
| Ngày vào công ty | DATE | Có | ≤ ngày hiện tại |
| Trạng thái | ENUM | Có | active · inactive |
| SĐT nhận SMS | VARCHAR(15) | Không | Nếu khác SĐT chính |

**Luồng chính:**
1. Nhập thông tin người dùng.
2. Kiểm tra trùng tên đăng nhập, email, mã nhân viên.
3. Mã hoá mật khẩu bcrypt.
4. Lưu; ghi nhật ký tạo tài khoản.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo người dùng
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng username
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng email
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    alt Không hợp lệ
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo người dùng — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | Thực thể dữ liệu: users.* | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 6 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 7 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 8 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |

---

#### FR-USER-002 — Sửa thông tin người dùng

**Trường được sửa:** Họ tên, email, SĐT, đơn vị, chức danh, trạng thái, SĐT SMS.  
**Không được sửa:** Tên đăng nhập, mã nhân viên.  
**Quy tắc:** Ghi nhật ký thay đổi từng trường (giá trị trước/sau).

#### FR-USER-003 — Vô hiệu hóa tài khoản

**Quy tắc:** Soft delete (status → inactive). Phiên đang hoạt động bị huỷ ngay. Không vô hiệu hóa quản trị viên cuối cùng còn active. Lịch sử, hồ sơ liên quan giữ nguyên.

#### FR-USER-004 — Đăng nhập

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Tất cả người dùng |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Tài khoản active |
| **Điều kiện hậu** | JWT access token (30 phút) + refresh token cấp; ghi nhật ký đăng nhập |

**Luồng chính:**
1. Nhập tên đăng nhập và mật khẩu.
2. Xác thực; kiểm tra trạng thái tài khoản.
3. Cấp token; ghi nhật ký (timestamp, IP, user-agent).
4. Chuyển đến dashboard.

**Trường hợp đặc biệt:** Sai mật khẩu 5 lần liên tiếp → khoá 30 phút và gửi email cảnh báo. Tài khoản inactive → báo liên hệ quản trị viên.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu đăng nhập
    alt Thiếu thông tin
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt Tài khoản đang bị khóa
        SYS->>U: Phản hồi giới hạn tần suất
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt User không tồn tại
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Mật khẩu sai
        alt count >= 5
            SYS->>U: Phản hồi giới hạn tần suất
        else count < 5
            SYS->>U: Phản hồi lỗi xác thực
        end
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu đăng nhập — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 3 | Phản hồi giới hạn tần suất — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 6 | Phản hồi giới hạn tần suất — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 7 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
---

#### FR-USER-005 — Đăng xuất

Thu hồi access token và refresh token trên server. Ghi nhật ký đăng xuất. Xóa thông tin phiên trên client.

#### FR-USER-006 — Đổi mật khẩu

**Tự đổi:** Xác nhận mật khẩu cũ → nhập mới → kiểm tra không trùng 3 mật khẩu gần nhất → lưu mã hoá → ghi nhật ký.

**Admin reset:** Sinh mật khẩu tạm thời → gửi email → đặt cờ yêu cầu đổi lần đăng nhập kế.

**Chính sách:** ≥8 ký tự; ≥1 chữ hoa; ≥1 chữ thường; ≥1 số; không trùng 3 mật khẩu gần nhất.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu đổi mật khẩu
    alt JWT không hợp lệ
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Không đủ độ phức tạp
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: user
    alt Mật khẩu hiện tại sai
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: recentHashes
    loop Kiểm tra từng hash gần nhất
        alt Trùng mật khẩu cũ
            SYS->>U: Phản hồi lỗi dữ liệu đầu vào
        end
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu đổi mật khẩu — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 5 | user — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Thực thể dữ liệu: users.* | Tiếp tục |
| 6 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 7 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 8 | recentHashes — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 9 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |

---

#### FR-USER-007 — Quản lý chức danh

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên chức danh | VARCHAR(100) | Có | Duy nhất |
| Mã chức danh | VARCHAR(30) | Có | Duy nhất |
| Cấp bậc | INT | Có | 1–10; cao hơn = thẩm quyền cao hơn |
| Định mức nhân sự | INT | Không | Số người tối đa giữ chức danh trong một đơn vị |
| Trạng thái | ENUM | Có | active · inactive |

**Quy tắc:** Cấp bậc ảnh hưởng logic gán bước "theo chức danh cao nhất". Không xóa chức danh đang gán cho user active.

#### FR-USER-008 — Ủy quyền ký

Lãnh đạo tạo lệnh ủy quyền cho người khác ký thay trong khoảng thời gian xác định. Cấu hình phạm vi: loại hồ sơ, đơn vị, thời hạn hiệu lực. Khi hết hạn, hồ sơ chưa xử lý chuyển lại cho người ủy quyền. Không cho phép ủy quyền tiếp (chuyển ủy quyền lần hai). Ghi nhật ký đầy đủ.

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo ủy quyền
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Không có quyền ký
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt Thời hạn không hợp lệ
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Người được ủy quyền không tồn tại
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt delegateeId = delegatorId
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Delegatee đang có ủy quyền khác
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo ủy quyền — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 4 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 5 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 6 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 7 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 8 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 9 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |

---

### 3.3 MOD-AUTH — Phân quyền

#### FR-AUTH-001 — Quản lý vai trò

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên vai trò | VARCHAR(100) | Có | Duy nhất |
| Mã vai trò | VARCHAR(50) | Có | Duy nhất; chỉ chữ hoa, số, gạch dưới |
| Trạng thái | ENUM | Có | active · inactive |

**Quy tắc:** Không xóa vai trò đang gán cho user active. Vai trò hệ thống không thể xóa. Một người dùng mang nhiều vai trò.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo vai trò
    alt Lỗi xác thực
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng code
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    SYS->>DB: Ghi dữ liệu mới
    DB->>SYS: role
    U->>SYS: Yêu cầu xóa vai trò
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt role.isSystem = true
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt Còn user active đang dùng role
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo vai trò — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 6 | Ghi dữ liệu mới — Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 7 | role — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Yêu cầu xóa vai trò — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 9 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 10 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 11 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
---

#### FR-AUTH-002 — Cấu hình ma trận quyền theo vai trò

| Thuộc tính | Mô tả |
|-----------|-------|
| **Điều kiện hậu** | Quyền mới có hiệu lực ngay với các phiên đang hoạt động |

**Chức năng:** Bảng ma trận vai trò × quyền dạng checkbox. Quyền nhóm theo module. Hỗ trợ sao chép cấu hình từ vai trò này sang vai trò khác. Ghi nhật ký thay đổi quyền chi tiết.

**Quy tắc:** Vai trò ADMIN luôn có toàn quyền. Thay đổi quyền không cần đăng nhập lại.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu cập nhật vai trò
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt role.code = ADMIN
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: validPerms
    alt Có ID không tồn tại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu cập nhật vai trò — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 6 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 7 | validPerms — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Thành công: dữ liệu hoặc tệp đầu ra sẵn sàng cho bước kế |
| 8 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
**Đặc tả bước kiểm chứng (ánh xạ kỹ thuật / test):**

| # | Bước | Điều kiện | Kết quả | Lỗi |
|---|------|-----------|---------|-----|
| 1 | Xác thực JWT + quyền | MANAGE_PERMISSIONS | Tiếp tục | 401/403 |
| 2 | Tìm vai trò | Tồn tại | Tiếp tục | 404 |
| 3 | Kiểm tra vai trò ADMIN | Không phải ADMIN | Tiếp tục | 403 |
| 4 | Validate permissionIds | Tất cả ID tồn tại | Tiếp tục | 400 |
| 5 | Xóa quyền cũ | Không lỗi | role_permissions rỗng | 500 |
| 6 | Tạo quyền mới | — | role_permissions cập nhật | 500 |
| 7 | Xóa cache quyền | Redis | Cache invalidated | — |
| 8 | Ghi nhật ký | — | old/new permIds | — |

---

#### FR-AUTH-003 — Gán vai trò cho người dùng

Gán một hoặc nhiều vai trò; có thể kèm phạm vi (toàn hệ thống hoặc giới hạn đơn vị). Ghi nhật ký.

#### FR-AUTH-004 — Row-Level Security

RLS kích hoạt ở tầng PostgreSQL:

| Đối tượng | Quy tắc hiển thị |
|---------|-----------------|
| Hồ sơ | Người tạo; thụ lý bước hiện tại; người đã xử lý bước trước; lãnh đạo đơn vị tạo |
| Nhật ký | Quản trị viên: toàn bộ; người dùng: chỉ nhật ký liên quan mình |
| Báo cáo | Lãnh đạo đơn vị: số liệu đơn vị mình; quản trị viên: toàn tổ chức |

---

### 3.4 MOD-CAT — Danh mục hệ thống

Tất cả danh mục hỗ trợ CRUD với soft delete.

#### FR-CAT-001 — Quản lý loại văn bản

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên loại | VARCHAR(200) | Có | Duy nhất |
| Mã loại | VARCHAR(20) | Có | Duy nhất; dùng trong prefix số văn bản |
| Mẫu prefix số VB | VARCHAR(50) | Không | Ví dụ: `QĐ/{YEAR}/{SEQ}` |
| Trạng thái | ENUM | Có | active · inactive |

**Quy tắc:** Không vô hiệu hóa loại văn bản khi còn hồ sơ đang xử lý dùng loại này.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo document types
    alt Lỗi xác thực
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng code
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    opt prefixPattern có giá trị
        alt Pattern không hợp lệ
            SYS->>U: Phản hồi lỗi dữ liệu đầu vào
        end
    end
    SYS->>DB: Ghi dữ liệu mới
    DB->>SYS: docType
    U->>SYS: Yêu cầu cập nhật document types
    alt Còn hồ sơ đang xử lý
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo document types — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 6 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 7 | Ghi dữ liệu mới — Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 8 | docType — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Thành công: dữ liệu hoặc tệp đầu ra sẵn sàng cho bước kế |
| 9 | Yêu cầu cập nhật document types — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 10 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
**Đặc tả trường:**

| Trường | Bảng.Cột | Validation | Lỗi khi sai |
|--------|---------|-----------|------------|
| name | document_types.name | 2–200 ký tự | "Tên loại văn bản phải từ 2 đến 200 ký tự" |
| code | document_types.code | 2–20 ký tự; chỉ chữ hoa, số, gạch ngang; duy nhất | "Mã loại văn bản không hợp lệ / đã tồn tại" |
| prefixPattern | document_types.prefixPattern | Biến hợp lệ: {YEAR},{MONTH},{SEQ:Nd} | "Cú pháp pattern không hợp lệ" |
| status | document_types.status | active / inactive | "Trạng thái không hợp lệ" |

---

#### FR-CAT-002 — Quản lý lĩnh vực (Domain)

Lĩnh vực là thẻ phân loại chuyên môn gán cho đơn vị và luồng xử lý. Hệ thống lọc danh sách luồng phù hợp khi người dùng tạo hồ sơ: chỉ hiển thị luồng thuộc lĩnh vực đơn vị người dùng hoặc luồng dùng chung (không gán lĩnh vực).

#### FR-CAT-003 — Quản lý mẫu tài liệu (Template)

Tải lên Word/PDF làm mẫu; gán cho loại văn bản. Lưu phiên bản; mẫu cũ được archived, không xóa.

---

### 3.5 MOD-WF — Cấu hình luồng xử lý

#### FR-WF-001 — Tạo luồng xử lý

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Quản trị viên |
| **Ưu tiên** | Cao |
| **Điều kiện hậu** | Luồng active; sẵn sàng sử dụng khi tạo hồ sơ |

**Dữ liệu luồng:**

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên luồng | VARCHAR(200) | Có | Duy nhất |
| Mã luồng | VARCHAR(30) | Có | Duy nhất |
| Loại văn bản áp dụng | FK → document_types | Không | Để trống = dùng chung |
| Lĩnh vực | FK → domains | Không | Để trống = dùng chung |
| Trạng thái | ENUM | Có | active · inactive |

**Dữ liệu bước:**

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Số thứ tự | INT | Có | ≥1; duy nhất trong luồng |
| Tên bước | VARCHAR(200) | Có | |
| Loại hành động | ENUM | Có | review · approve · sign · publish |
| Kiểu xác định thụ lý | ENUM | Có | fixed_user · fixed_role · position_level · sender_dept_head |
| Tham chiếu thụ lý | FK | Phụ thuộc kiểu | |
| SLA (giờ) | INT | Không | ≥1; 0 = không giới hạn |
| Cho phép ủy quyền | BOOLEAN | Có | Mặc định: true |

**Kiểu xác định người thụ lý:**

| Kiểu | Mô tả |
|------|-------|
| `fixed_user` | Chỉ định đích danh một người dùng |
| `fixed_role` | Tất cả người mang vai trò này |
| `position_level` | Người có cấp bậc chức danh ≥ ngưỡng trong đơn vị liên quan |
| `sender_dept_head` | Trưởng đơn vị của người tạo hồ sơ (xác định tại runtime) |

**Quy tắc:**
- Luồng phải có ≥1 bước `sign` và kết thúc bằng bước `publish`.
- Không sửa trực tiếp khi đang có hồ sơ chưa hoàn tất; dùng FR-WF-002.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo luồng xử lý
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Trùng code
        SYS->>U: Phản hồi lỗi xung đột dữ liệu
    end
    alt Thiếu bước sign
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    loop Mỗi bước có assigneeType = fixed_user / fixed_role / position_level
        SYS->>DB: Kiểm tra điều kiện nghiệp vụ
        DB->>SYS: Trả kết quả tra cứu dữ liệu
        alt Không tồn tại
            SYS->>U: Phản hồi không tìm thấy dữ liệu
        end
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo luồng xử lý — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 6 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 7 | Kiểm tra điều kiện nghiệp vụ — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Trả kết quả tra cứu dữ liệu — DB trả dữ liệu để hệ thống quyết định nhánh xử lý | — | Tiếp tục: đã có tập kết quả để quyết định nhánh |
| 9 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |

---

#### FR-WF-002 — Tạo phiên bản mới cho luồng đang sử dụng

Tạo bản sao luồng (version mới), chỉnh sửa bản sao, kích hoạt bản mới. Hồ sơ đang xử lý tiếp tục dùng phiên bản cũ; hồ sơ mới dùng phiên bản mới.

#### FR-WF-003 — Vô hiệu hóa luồng

Không vô hiệu hóa khi còn hồ sơ đang xử lý. Ghi nhật ký.

#### FR-WF-004 — Xem và mô phỏng luồng

Hiển thị sơ đồ bước-hành động-thụ lý. Mô phỏng dry-run: nhập người tạo, đơn vị → hệ thống tính toán và hiển thị danh sách thụ lý từng bước.

---

### 3.6 MOD-DOC — Soạn thảo và trình ký

#### FR-DOC-001 — Tạo hồ sơ mới

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Nhân viên, Trưởng đơn vị |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Đã đăng nhập; có quyền tạo hồ sơ |
| **Điều kiện hậu** | Hồ sơ tạo với trạng thái `draft`; ghi nhật ký |

**Dữ liệu đầu vào:**

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tiêu đề | VARCHAR(500) | Có | 5–500 ký tự |
| Loại văn bản | FK → document_types | Có | Đang active |
| Tệp PDF bản chính | File | Có | PDF; tối đa 50 MB |
| Nội dung tóm tắt | TEXT | Không | Rich-text editor |
| Tệp đính kèm | File[] | Không | Mỗi tệp ≤50 MB; PDF·DOC·DOCX·XLS·XLSX·PNG·JPG |
| Nơi nhận | FK → org_units | Không | Đơn vị nhận sau ban hành |
| Mức độ ưu tiên | ENUM | Có | normal · urgent · express |
| Độ mật | ENUM | Có | public · confidential · secret |
| Luồng xử lý | FK → workflows | Có | Hệ thống lọc theo lĩnh vực đơn vị người dùng |
| Ghi chú trình ký | TEXT | Không | Hiển thị cho thụ lý bước đầu |

**Luồng chính:**
1. Chọn loại văn bản; hệ thống lọc danh sách luồng phù hợp.
2. Tải lên tệp PDF bản chính và các tệp đính kèm.
3. Nhập tiêu đề, mức độ, độ mật, nơi nhận.
4. Xem trước các bước trong luồng đã chọn.
5. Nhấn "Lưu nháp" hoặc "Trình ký".
6. Hệ thống validate → lưu → ghi nhật ký.
7. Nếu "Trình ký": chuyển trạng thái → `submitted`; kích hoạt bước đầu tiên.

**Ngoại lệ:**
- Tệp PDF > 50 MB → "Tệp vượt quá dung lượng cho phép".
- Tệp bản chính không phải PDF → "Bản chính phải là tệp PDF".


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo cases
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tồn tại
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tồn tại
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo cases — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 6 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 7 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |

---

#### FR-DOC-002 — Chỉnh sửa hồ sơ

Chỉ chỉnh sửa khi trạng thái là `draft`. Mỗi lần lưu tạo revision entry. Khi thay tệp PDF bản chính, tệp cũ lưu trong revision history.

#### FR-DOC-003 — Huỷ hồ sơ

Người tạo hoặc quản trị viên huỷ khi trạng thái `draft` hoặc `submitted`. Chuyển → `cancelled`. Soft delete.

#### FR-DOC-004 — Xem hồ sơ

Hiển thị: metadata, nội dung tóm tắt, tệp PDF nhúng (PDF.js), timeline xử lý, danh sách tệp đính kèm, danh sách phiên bản PDF, thông tin chữ ký số.

**Phân quyền xem:** Người tạo; thụ lý bước hiện tại; người đã xử lý bước trước; lãnh đạo đơn vị tạo; quản trị viên.

#### FR-DOC-005 — Tìm kiếm hồ sơ

Full-text search trong tiêu đề và tóm tắt. Bộ lọc: loại, trạng thái, đơn vị, người tạo, khoảng thời gian, mức độ/độ mật. Kết quả tuân thủ RLS.

---

### 3.7 MOD-PROC — Xử lý bước trong luồng

#### FR-PROC-001 — Danh sách hồ sơ cần xử lý

Hiển thị hồ sơ mà người dùng đang là thụ lý bước hiện tại. Thông tin: tiêu đề, loại, người tạo, đơn vị, ngày trình, thời hạn còn lại. Cảnh báo màu khi gần hạn (<4 giờ) và quá hạn. Lọc và sắp xếp theo thời hạn.

#### FR-PROC-002 — Phê duyệt / Đồng ý chuyển bước

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Thụ lý bước với hành động review · approve |
| **Ưu tiên** | Cao |
| **Điều kiện hậu** | Bước hiện tại đóng; bước kế tiếp kích hoạt; thụ lý kế nhận thông báo |

**Luồng chính:**
1. Thụ lý xem hồ sơ và tệp PDF.
2. Nhấn "Phê duyệt"; nhập ý kiến (không bắt buộc).
3. Hệ thống ghi kết quả bước; kích hoạt bước kế; gửi thông báo; cập nhật timeline.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo case steps
    alt JWT lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt caseStep.status != pending
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt actorId không thuộc assignees và không có ủy quyền hợp lệ
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Cập nhật dữ liệu
    DB->>SYS: completedStep
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo case steps — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 6 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 7 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 8 | completedStep — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

#### FR-PROC-003 — Trả lại hồ sơ

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Thụ lý bất kỳ bước nào |
| **Điều kiện hậu** | Hồ sơ → `draft`; người tạo nhận thông báo kèm lý do |

**Luồng chính:**
1. Nhấn "Trả lại"; nhập lý do (bắt buộc).
2. Đóng tất cả bước đang xử lý.
3. Ghi nhật ký: ai trả, bước nào, lý do.
4. Gửi thông báo cho người tạo.

**Quy tắc:** Khi trình ký lại, luồng khởi động từ bước 1; lịch sử trả lại giữ trong timeline.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo case steps
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Thiếu lý do
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt caseStep.status != pending
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt actorId không thuộc assignees
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Cập nhật dữ liệu
    DB->>SYS: cancelledCount
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo case steps — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 6 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 7 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 8 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 9 | cancelledCount — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
**Đặc tả trường:**

| Trường | Validation | Lỗi khi sai |
|--------|-----------|------------|
| reason | 5–500 ký tự; không rỗng | "Vui lòng nhập lý do trả lại (5–500 ký tự)" |

---

#### FR-PROC-004 — Chuyển tiếp cho người khác

Thụ lý chuyển hồ sơ cho người khác cùng đơn vị xử lý trong phạm vi bước hiện tại. Ghi nhật ký.

---

### 3.8 MOD-SIGN — Ký số trên PDF

#### FR-SIGN-001 — Đặt tọa độ chữ ký

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Thụ lý bước có hành động `sign` |
| **Ưu tiên** | Cao |

**Chức năng:**
- Hiển thị PDF bản chính trong trình xem nhúng (PDF.js).
- Người ký kéo-thả vùng chữ ký đến vị trí mong muốn (react-draggable).
- Hệ thống ghi tọa độ (x, y), số trang, kích thước vùng ký.
- Xem trước vị trí trước khi xác nhận.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo case steps
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt workflowStep.actionType != sign
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt actorId không thuộc assignees
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt Tọa độ ngoài trang
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: upsert()
    DB->>SYS: position
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo case steps — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 6 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 7 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 8 | upsert() — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 9 | position — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |

---

#### FR-SIGN-002 — Thực hiện ký số qua CA

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Thụ lý bước `sign` có chứng thư CA hợp lệ |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Tọa độ chữ ký đã xác định; chứng thư còn hiệu lực |
| **Điều kiện hậu** | Chữ ký nhúng vào bản sao PDF mới; bản gốc lưu lại; ghi nhật ký ký số |

**Luồng chính:**
1. Người ký xác nhận vị trí chữ ký → nhấn "Ký số".
2. Hệ thống gọi API nhà cung cấp CA tương ứng với cấu hình người dùng.
3. CA xác thực danh tính; trả về signature token/certificate.
4. pdf-lib nhúng chữ ký vào tọa độ đã chỉ định; tạo phiên bản PDF mới.
5. Lưu tệp PDF đã ký; liên kết với hồ sơ dưới dạng phiên bản mới.
6. Ghi nhật ký: người ký, thời gian, serial chứng thư, nhà cung cấp CA, hash tệp trước và sau ký.
7. Chuyển bước kế; gửi thông báo.

**Nhà cung cấp CA được hỗ trợ:** VNPT SmartCA · Viettel-CA · FPT-CA · BKAV CA · MISA eSign — tất cả qua REST API HTTPS.

**Quy tắc:**
- Mỗi lượt ký tạo phiên bản PDF mới; tệp trước không bị ghi đè.
- Hash SHA-256 của tệp trước và sau ký phải được ghi lại.
- Chứng thư phải còn hiệu lực tại thời điểm ký; từ chối nếu hết hạn hoặc bị thu hồi.
- Thông tin phiên ký CA không lưu sau khi hoàn tất.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo case steps
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy hoặc actionType != sign
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt caseStep.status != pending
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt actorId không thuộc assignees
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt signaturePosition không tồn tại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không có chứng thư hợp lệ
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo case steps — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 5 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 6 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 7 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 8 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 9 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
---

#### FR-SIGN-003 — Xác minh chữ ký số

Xem thông tin chữ ký nhúng trong PDF: tên người ký, tổ chức, CA, thời gian ký, trạng thái chứng thư. Kiểm tra toàn vẹn tệp bằng cách so sánh hash hiện tại với hash ghi tại lúc ký.

---

### 3.9 MOD-PUB — Ban hành văn bản

#### FR-PUB-001 — Thực hiện ban hành

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Văn thư (bước `publish`) |
| **Ưu tiên** | Cao |
| **Điều kiện tiên quyết** | Tất cả bước ký số hoàn thành; hồ sơ đang ở bước `publish` |
| **Điều kiện hậu** | Trạng thái → `published`; số văn bản được cấp; ghi nhật ký |

**Luồng chính:**
1. Văn thư xem hồ sơ trong danh sách chờ ban hành.
2. Xem tệp PDF đã ký; kiểm tra chữ ký và nội dung.
3. Cấu hình số văn bản (hệ thống tự sinh hoặc nhập thủ công).
4. Chọn nơi nhận nội bộ (nếu cần gửi thông báo).
5. Nhấn "Ban hành".
6. Ghi số văn bản; chuyển trạng thái → `published`; gửi thông báo; ghi nhật ký.

**Quy tắc:**
- Số văn bản duy nhất trong phạm vi loại văn bản và năm.
- Sau khi ban hành: chỉ đọc; không sửa, huỷ, hay thực hiện thêm bước.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo cases
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không có bước ban hành đang chờ
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt actorId không thuộc publishStep.assignees
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Thống kê dữ liệu
    DB->>SYS: Thực hiện nghiệp vụ ký số
    alt signedCount < requiredSignCount
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    alt dto.documentNumber có giá trị
        alt Trùng số văn bản
            SYS->>U: Phản hồi lỗi xung đột dữ liệu
        end
    else Tự sinh từ prefixPattern
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo cases — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 5 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 6 | Thống kê dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 7 | Thực hiện nghiệp vụ ký số — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 9 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
---

#### FR-PUB-002 — Cấu hình pattern số văn bản

Quản trị viên cấu hình pattern cho từng loại văn bản. Biến hỗ trợ: `{YEAR}`, `{MONTH}`, `{SEQ:Nd}` (N = số chữ số). Ví dụ: `QĐ-{YEAR}-{SEQ:04d}` → `QĐ-2026-0001`. Bộ đếm reset theo năm hoặc tháng.

---

### 3.10 MOD-ARC — Lưu trữ và tra cứu

#### FR-ARC-001 — Kho lưu trữ

Tự động đưa hồ sơ vào kho khi ban hành. Phân loại tự động theo: năm, loại văn bản, đơn vị tạo. Chỉ đọc; không sửa, xoá, hay thay đổi tệp.

#### FR-ARC-002 — Lịch sử phiên bản tệp PDF

Hiển thị danh sách phiên bản PDF theo thứ tự thời gian ký. Mỗi phiên bản: ai ký, thời điểm, CA, hash. Tải về bất kỳ phiên bản nào kể cả bản gốc.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tra cứu cases
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt Không có quyền
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: fileVersions
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tra cứu cases — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 3 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 4 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 5 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 6 | fileVersions — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

#### FR-ARC-003 — Xuất hồ sơ

Tải PDF đã ký đầy đủ. Tải tệp đính kèm. Xuất danh sách hồ sơ ra Excel. Xuất gói hồ sơ ZIP (PDF + đính kèm + metadata JSON).

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tra cứu tệp đính kèm
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không tìm thấy
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt Không có quyền
        SYS->>U: Phản hồi lỗi phân quyền
    end
    alt File không tồn tại trên storage
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tra cứu tệp đính kèm — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 3 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 4 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 5 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
---

### 3.11 MOD-NOTI — Thông báo và kiểm soát hạn xử lý

#### FR-NOTI-001 — Gửi thông báo theo sự kiện

| Sự kiện | Người nhận | Kênh |
|---------|-----------|------|
| Hồ sơ đến bước mới | Thụ lý bước mới | Trong app + Email |
| Hồ sơ bị trả lại | Người tạo | Trong app + Email |
| Hồ sơ được ban hành | Người tạo + nơi nhận | Trong app + Email |
| Hồ sơ bị huỷ | Người tạo | Trong app |
| Nhận ủy quyền ký | Người được ủy quyền | Trong app + Email |

Thông báo trong app lưu với trạng thái đọc/chưa đọc.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant Trigger as Event Trigger
    participant N as NotificationSvc
    participant DB as Database
    participant E as Email (Nodemailer)
    participant SM as SMS Gateway

    Trigger->>N: emit(event:)
    N->>N: Xác định template thông báo theo event.type
    N->>DB: Truy vấn dữ liệu
    DB-->>N: users
    loop Mỗi user nhận thông báo
        N->>DB: Ghi dữ liệu mới
        DB-->>N: notif
        alt user.notifPreferences.email = true
            N->>E: Gửi thông báo
            E-->>N: |
            alt Lỗi gửi email
                N->>DB: Cập nhật dữ liệu
            else Thành công
                N->>DB: Cập nhật dữ liệu
            end
        end
    end
    N-->>Trigger: Trả kết quả xử lý






```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | emit(event:) — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 2 | Xác định template thông báo theo event.type — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 3 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 4 | users — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Thực thể dữ liệu: users.* | Tiếp tục |
| 5 | Ghi dữ liệu mới — Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 6 | notif — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 7 | Gửi thông báo — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Xử lý nghiệp vụ nội bộ — Hệ thống chạy bước trong luồng | Theo quy tắc chức năng; API/hàm/bảng chỉ để tham khảo khi lập trình | Tiếp tục |
| 9 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 10 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 11 | Trả kết quả xử lý — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

#### FR-NOTI-002 — Kiểm soát SLA và nhắc hạn

Scheduler chạy mỗi 15 phút. Tính thời gian còn lại cho mỗi bước có SLA. Gửi nhắc nhở khi còn ≤4 giờ (cấu hình được). Gắn cờ `overdue` và gửi thông báo trong app + SMS khi vượt deadline. Lặp gửi SMS mỗi 2 giờ (cấu hình) cho hồ sơ tiếp tục quá hạn.

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant SCH as Scheduler (15 phút)
    participant S as DeadlineSvc
    participant DB as Database
    participant N as NotificationSvc
    participant SM as SMS Gateway

    SCH->>S: checkDeadlines()
    S->>DB: Truy vấn dữ liệu
    DB-->>S: warningSteps
    loop Mỗi bước sắp quá hạn
        S->>N: Gửi thông báo
        N-->>S: Trả kết quả xử lý
    end
    S->>DB: Truy vấn dữ liệu
    DB-->>S: newOverdueSteps
    loop Mỗi bước mới quá hạn
        S->>DB: Cập nhật dữ liệu
        S->>N: Gửi thông báo
        S->>SM: Gửi thông báo
        SM-->>S: |
    end
    S->>DB: Truy vấn dữ liệu
    DB-->>S: repeatSteps
    loop Nhắc lại các bước quá hạn chưa xử lý
        S->>SM: Gửi thông báo
        S->>DB: Cập nhật dữ liệu
    end
    S-->>SCH: Trả kết quả xử lý






```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | checkDeadlines() — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 2 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 3 | warningSteps — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 4 | Gửi thông báo — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 5 | Trả kết quả xử lý — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 6 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 7 | newOverdueSteps — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 8 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 9 | Gửi thông báo — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 10 | Gửi thông báo — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 11 | Xử lý nghiệp vụ nội bộ — Hệ thống chạy bước trong luồng | Theo quy tắc chức năng; API/hàm/bảng chỉ để tham khảo khi lập trình | Tiếp tục |
| 12 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 13 | repeatSteps — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 14 | Gửi thông báo — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 15 | Cập nhật dữ liệu — Hệ thống cập nhật dữ liệu theo trạng thái nghiệp vụ | — | Tiếp tục |
| 16 | Trả kết quả xử lý — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
**Đặc tả trường liên quan deadline:**

| Trường | Bảng.Cột | Kiểu | Mô tả |
|--------|---------|------|-------|
| slaDeadline | case_steps.slaDeadline | TIMESTAMPTZ | createdAt + slaHours; null nếu sla=0 |
| isOverdue | case_steps.isOverdue | BOOLEAN | true khi đã vượt slaDeadline |
| overdueAt | case_steps.overdueAt | TIMESTAMPTZ | Thời điểm phát hiện quá hạn |
| lastSmsSentAt | case_steps.lastSmsSentAt | TIMESTAMPTZ | Thời điểm gửi SMS nhắc lần cuối |

---

### 3.12 MOD-RPT — Báo cáo và thống kê

#### FR-RPT-001 — Bảng điều hành

| Widget | Mô tả | Quyền xem |
|--------|-------|-----------|
| Hồ sơ đang xử lý | Tổng số đang trong luồng (RLS) | Tất cả |
| Hồ sơ chờ tôi xử lý | Chờ người dùng hiện tại | Tất cả |
| Hồ sơ quá hạn | Đã vượt SLA | Lãnh đạo, Quản trị viên |
| Hồ sơ ban hành theo tháng | Biểu đồ cột (Recharts) | Lãnh đạo, Quản trị viên |
| Phân bổ theo loại văn bản | Biểu đồ tròn | Lãnh đạo, Quản trị viên |
| Thời gian xử lý trung bình | Theo luồng, theo đơn vị | Lãnh đạo, Quản trị viên |


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tra cứu dashboard
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    par Truy vấn song song
        SYS->>DB: Thống kê dữ liệu
        SYS->>DB: AVG(processingTime) GROUP BY workflowId
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tra cứu dashboard — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Thống kê dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 4 | AVG(processingTime) GROUP BY workflowId — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

#### FR-RPT-002 — Báo cáo chi tiết theo kỳ

Chọn khoảng thời gian; lọc theo loại, đơn vị, trạng thái. Xuất Excel: tiêu đề, số văn bản, loại, đơn vị, người tạo, ngày ban hành, thời gian xử lý.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tra cứu báo cáo
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Khoảng thời gian quá lớn
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: cases
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tra cứu báo cáo — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 5 | cases — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

#### FR-RPT-003 — Báo cáo thời gian xử lý

Thống kê thời gian trung bình từng bước theo luồng. Phát hiện bước hay bị quá hạn (nút thắt cổ chai). Xuất Excel theo đơn vị và người xử lý.

---

### 3.13 MOD-PART — Quản lý đối tác

#### FR-PART-001 — Danh mục đối tác

| Trường | Kiểu | Bắt buộc | Ràng buộc |
|--------|------|----------|-----------|
| Tên đối tác | VARCHAR(200) | Có | |
| Mã số thuế | VARCHAR(20) | Không | Duy nhất nếu có |
| Loại | ENUM | Có | supplier · customer · partner · government |
| Lĩnh vực | FK[] → domains | Không | |
| Địa chỉ, SĐT, Email | VARCHAR | Không | |
| Trạng thái | ENUM | Có | active · inactive |

CRUD với soft delete; tìm kiếm và lọc theo loại, lĩnh vực.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo partners
    alt Lỗi
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    opt taxCode có giá trị
        SYS->>DB: Truy vấn dữ liệu
        DB->>SYS: Trả kết quả tra cứu dữ liệu
        alt Trùng mã số thuế
            SYS->>U: Phản hồi lỗi xung đột dữ liệu
        end
    end
    SYS->>DB: Ghi dữ liệu mới
    DB->>SYS: partner
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo partners — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 5 | Phản hồi lỗi xung đột dữ liệu — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: vi phạm duy nhất (mã, tên, cặp khóa nghiệp vụ) hoặc trùng lặp theo rule đã công bố. | Từ chối: vi phạm duy nhất hoặc trùng lặp theo quy tắc nghiệp vụ |
| 6 | Ghi dữ liệu mới — Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 7 | partner — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
**Đặc tả trường:**

| Trường | Bảng.Cột | Validation | Lỗi khi sai |
|--------|---------|-----------|------------|
| name | partners.name | 2–200 ký tự | "Tên đối tác phải từ 2 đến 200 ký tự" |
| taxCode | partners.taxCode | Duy nhất nếu có; chỉ số và gạch ngang | "Mã số thuế đã tồn tại" |
| type | partners.type | supplier / customer / partner / government | "Loại đối tác không hợp lệ" |
| email | partners.email | Định dạng email hợp lệ nếu có | "Email không hợp lệ" |
| phone | partners.phone | 10–15 ký tự nếu có | "Số điện thoại không hợp lệ" |

---

#### FR-PART-002 — Lịch sử văn bản trao đổi

Từ trang chi tiết đối tác, xem danh sách hồ sơ đã ban hành gắn thẻ đối tác này. Liên kết trực tiếp đến hồ sơ.

---

### 3.14 MOD-AI — Trợ lý AI

#### FR-AI-001 — Tóm tắt tệp PDF

| Thuộc tính | Mô tả |
|-----------|-------|
| **Actor** | Tất cả người dùng |
| **Ưu tiên** | Trung bình |

**Luồng chính:**
1. Người dùng xem hồ sơ → nhấn "Tóm tắt bằng AI".
2. Hệ thống trích xuất văn bản từ tệp PDF (pdf-parse).
3. Gửi nội dung đến OpenRouter API (model: google/gemini-2.0-flash) kèm prompt tóm tắt.
4. Hiển thị kết quả; người dùng có thể sao chép.

**Quy tắc:** Thực hiện theo yêu cầu, không tự động. Chỉ truyền văn bản đã trích xuất, không truyền tệp gốc. Nếu PDF không trích xuất được văn bản (scan/hình ảnh), thông báo rõ.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo cases
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không có quyền xem
        SYS->>U: Phản hồi lỗi phân quyền
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: Trả kết quả tra cứu dữ liệu
    alt Không có tệp
        SYS->>U: Phản hồi không tìm thấy dữ liệu
    end
    alt text rỗng (PDF scan hoặc hình ảnh)
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo cases — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 4 | Phản hồi lỗi phân quyền — Hệ thống kiểm tra quyền thực hiện chức năng | Điều kiện lỗi: người dùng không có quyền nghiệp vụ bắt buộc cho thao tác. | Từ chối: không đủ quyền thực hiện |
| 5 | Hệ thống tra cứu CSDL để xét điều kiện cho bước tiếp theo. | Truy vấn theo ngữ cảnh bước trước; dùng để chọn nhánh xử lý tiếp. | Tiếp tục: đã truy vấn CSDL và có tập kết quả cho nhánh quyết định |
| 6 | Phản hồi không tìm thấy dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | Lỗi: bản ghi liên quan không có hoặc không hợp lệ (ví dụ đã vô hiệu). | Từ chối: không có bản ghi liên quan |
| 7 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
---

#### FR-AI-002 — Chat hỗ trợ soạn thảo

Giao diện chat trong ứng dụng. Hỗ trợ: giải thích điều khoản, gợi ý câu từ, tóm tắt nội dung. Lịch sử chat theo phiên; không lưu lâu dài.

#### FR-AI-003 — Tra cứu văn bản bằng ngôn ngữ tự nhiên

Nhập câu hỏi → hệ thống chuyển thành tham số tìm kiếm → full-text search trong PostgreSQL → trả về danh sách hồ sơ liên quan. Tuân thủ RLS.

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Yêu cầu tạo ai
    alt Lỗi JWT
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Không hợp lệ
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: cases
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Yêu cầu tạo ai — Người dùng gửi yêu cầu nghiệp vụ vào hệ thống | — | Tiếp tục: yêu cầu được tiếp nhận |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 5 | cases — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
---

### 3.15 MOD-LOG — Nhật ký và kiểm toán

#### FR-LOG-001 — Ghi nhật ký thao tác

**Danh mục sự kiện:**

| Nhóm | Sự kiện |
|------|---------|
| Xác thực | Đăng nhập/thất bại, đăng xuất, đổi mật khẩu, reset mật khẩu |
| Tài khoản | Tạo/sửa/vô hiệu hóa người dùng; thay đổi vai trò; thay đổi quyền |
| Cấu hình | Tạo/sửa/vô hiệu hóa đơn vị, luồng, loại văn bản, lĩnh vực |
| Hồ sơ | Tạo, sửa, trình ký, xử lý bước, trả lại, ban hành, huỷ |
| Ký số | Thực hiện ký (người ký, thời gian, CA, serial, hash tệp) |
| Tệp | Tải lên, tải về tệp PDF đã ký |
| Hệ thống | Thay đổi cấu hình SMTP/SMS/CA; scheduler chạy |

**Cấu trúc bản ghi:**

| Trường | Kiểu | Mô tả |
|--------|------|-------|
| id | UUID | Định danh duy nhất |
| timestamp | TIMESTAMPTZ | Thời gian sự kiện (UTC) |
| actor_id | FK → users | Người thực hiện |
| action | VARCHAR(100) | Mã hành động |
| entity_type | VARCHAR(50) | Loại đối tượng bị tác động |
| entity_id | VARCHAR(50) | ID đối tượng |
| old_value | JSONB | Giá trị trước thay đổi |
| new_value | JSONB | Giá trị sau thay đổi |
| ip_address | INET | Địa chỉ IP |
| user_agent | TEXT | Thông tin trình duyệt/ứng dụng |
| result | ENUM | success · failed |
| detail | TEXT | Ghi chú bổ sung |

**Quy tắc bất biến:** Không bao giờ cập nhật hay xóa. Không có API nào cấp phép thao tác này kể cả ADMIN. Lưu trữ tối thiểu 5 năm.


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant SVC as Bất kỳ Service
    participant L as AuditLogSvc
    participant DB as Database

    SVC->>L: Ghi nhật ký nghiệp vụ
    L->>L: Kiểm tra điều kiện nghiệp vụ
    L->>L: Chuẩn hóa dữ liệu nghiệp vụ
    L->>DB: Ghi dữ liệu mới
    Note over DB: Bản ghi nhật ký: không có quyền UPDATE hoặc DELETE
    DB-->>L: logEntry
    Note over L: Nếu ghi log thất bại — chỉ ghi stderr, KHÔNG throw exception để block business
    L-->>SVC: Trả kết quả thành công






```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Ghi nhật ký nghiệp vụ — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 2 | Kiểm tra điều kiện nghiệp vụ — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 3 | Chuẩn hóa dữ liệu nghiệp vụ — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 4 | Ghi dữ liệu mới — Hệ thống ghi bản ghi mới theo quy tắc nghiệp vụ | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 5 | logEntry — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 6 | Trả kết quả thành công — Hệ thống trả kết quả thành công cho người dùng | — | Tiếp tục |
---

#### FR-LOG-002 — Xem và tìm kiếm nhật ký

Lọc theo: nhóm sự kiện, người thực hiện, đối tượng, khoảng thời gian, kết quả. Hiển thị bảng có phân trang; sắp xếp theo thời gian giảm dần. Xem chi tiết old/new value dạng JSON. Xuất Excel.

---


**Sơ đồ tương tác:**


```mermaid
sequenceDiagram
    autonumber
    participant U as Người dùng (theo vai trò chức năng)
    participant SYS as Hệ thống
    participant DB as Cơ sở dữ liệu

    U->>SYS: Ghi nhật ký nghiệp vụ
    alt Lỗi xác thực hoặc quyền
        SYS->>U: Phản hồi lỗi xác thực
    end
    alt Validation thất bại
        SYS->>U: Phản hồi lỗi dữ liệu đầu vào
    end
    SYS->>DB: Truy vấn dữ liệu
    DB->>SYS: logs
    SYS->>DB: Thống kê dữ liệu
    DB->>SYS: total
```

**Diễn biến nghiệp vụ (theo sơ đồ):**

| # | Tương tác | Điều kiện / quy tắc | Kết quả hoặc lỗi |
|---|---------|--------|--------|
| 1 | Ghi nhật ký nghiệp vụ — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Thành công: cập nhật trạng thái nghiệp vụ / nhật ký |
| 2 | Phản hồi lỗi xác thực — Hệ thống kiểm tra định danh và phiên đăng nhập | Điều kiện lỗi: JWT không hợp lệ, đã hết hạn hoặc thiếu; yêu cầu bị từ chối. | Từ chối: chưa xác thực hoặc phiên không hợp lệ |
| 3 | Phản hồi lỗi dữ liệu đầu vào — Hệ thống trả lỗi nghiệp vụ cho người dùng | Điều kiện lỗi: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ đã công bố. | Từ chối: dữ liệu không thỏa schema hoặc quy tắc nghiệp vụ |
| 4 | Truy vấn dữ liệu — Hệ thống đọc dữ liệu để đối soát điều kiện | — | Tiếp tục: đọc CSDL phục vụ kiểm tra điều kiện |
| 5 | logs — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 6 | Thống kê dữ liệu — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
| 7 | total — Hệ thống thực hiện một bước xử lý nghiệp vụ trong luồng | — | Tiếp tục |
**Đặc tả bộ lọc tìm kiếm nhật ký:**

| Tham số | Kiểu | Validation | Mô tả |
|---------|------|-----------|-------|
| action | VARCHAR | Mã hành động hợp lệ nếu có | Lọc theo loại hành động |
| actorId | UUID | FK → users nếu có | Lọc theo người thực hiện |
| entityType | VARCHAR | — | Lọc theo loại đối tượng (CASE, USER, ROLE...) |
| entityId | VARCHAR | — | Lọc theo ID đối tượng cụ thể |
| fromDate | DATE | <= toDate | Từ ngày |
| toDate | DATE | >= fromDate | Đến ngày |
| result | ENUM | success / failed | Lọc theo kết quả xử lý |
| limit | INT | 1–500; mặc định 50 | Số bản ghi trả về |

## 4. Yêu cầu phi chức năng

### 4.1 NFR-SEC — Bảo mật

| Mã | Yêu cầu | Mức |
|----|---------|-----|
| NFR-SEC-001 | Toàn bộ giao tiếp client–server qua HTTPS (TLS 1.2+) | Cao |
| NFR-SEC-002 | Xác thực JWT; access token hết hạn sau 30 phút; refresh token sau 7 ngày | Cao |
| NFR-SEC-003 | Mật khẩu lưu bằng bcrypt, work factor ≥ 12 | Cao |
| NFR-SEC-004 | Khoá tài khoản 30 phút sau 5 lần đăng nhập sai liên tiếp; gửi email cảnh báo | Cao |
| NFR-SEC-005 | Phân quyền RBAC kiểm tra tại tầng API mọi endpoint; không tin dữ liệu từ client | Cao |
| NFR-SEC-006 | RLS kích hoạt trên PostgreSQL cho các bảng nhạy cảm | Cao |
| NFR-SEC-007 | Validate và sanitize mọi dữ liệu đầu vào; chống SQL injection, XSS | Cao |
| NFR-SEC-008 | Rate limiting trên API nhạy cảm (Redis): ≤100 request/phút/IP | Cao |
| NFR-SEC-009 | Mật khẩu SMTP, API key CA, API key SMS mã hoá AES-256 trước khi lưu | Cao |
| NFR-SEC-010 | Kiểm tra hiệu lực chứng thư CA trước khi cho ký; từ chối nếu hết hạn hoặc bị thu hồi | Cao |
| NFR-SEC-011 | Hash SHA-256 của tệp PDF ghi lại sau mỗi lượt ký; có thể xác minh toàn vẹn khi cần | Cao |
| NFR-SEC-012 | Tuân thủ NĐ 13/2023: không thu thập dữ liệu cá nhân vượt phạm vi; có cơ chế xuất/xoá theo yêu cầu | Trung bình |

### 4.2 NFR-PERF — Hiệu năng

| Mã | Yêu cầu | Ngưỡng |
|----|---------|--------|
| NFR-PERF-001 | Phản hồi API CRUD thông thường | P95 < 500 ms |
| NFR-PERF-002 | Tải trang web (First Contentful Paint) | < 3 giây trên đường truyền 10 Mbps |
| NFR-PERF-003 | Tìm kiếm hồ sơ full-text | < 2 giây với ≤500,000 hồ sơ |
| NFR-PERF-004 | Người dùng đồng thời tối thiểu | 500 user giờ cao điểm |
| NFR-PERF-005 | Nhúng chữ ký vào PDF | < 10 giây cho tệp ≤10 MB |
| NFR-PERF-006 | Tạo báo cáo Excel 1,000 hồ sơ | < 30 giây |
| NFR-PERF-007 | Cache phiên JWT bằng Redis; không truy vấn DB cho mỗi request xác thực | — |

### 4.3 NFR-AVAIL — Khả dụng và phục hồi

| Mã | Yêu cầu |
|----|---------|
| NFR-AVAIL-001 | Uptime ≥ 99,5% (không tính bảo trì có lịch) |
| NFR-AVAIL-002 | Sao lưu PostgreSQL tự động mỗi ngày; lưu ≥30 ngày |
| NFR-AVAIL-003 | Recovery Time Objective (RTO) < 4 giờ |
| NFR-AVAIL-004 | Recovery Point Objective (RPO) < 1 giờ |
| NFR-AVAIL-005 | Tất cả container Docker có health check và auto-restart |
| NFR-AVAIL-006 | Kiểm tra phục hồi từ backup ít nhất mỗi quý |

### 4.4 NFR-COMPAT — Tương thích thiết bị và trình duyệt

| Mã | Yêu cầu |
|----|---------|
| NFR-COMPAT-001 | Trình duyệt web: Chrome ≥100, Firefox ≥95, Edge ≥100, Safari ≥15 |
| NFR-COMPAT-002 | Giao diện web responsive; không vỡ layout từ 320px đến 2560px |
| NFR-COMPAT-003 | Ứng dụng di động React Native/Expo chạy trên iOS ≥15 và Android ≥10 |
| NFR-COMPAT-004 | Xem PDF nhúng hoạt động trên tất cả nền tảng (Web: PDF.js; Mobile: react-native-pdf) |
| NFR-COMPAT-005 | Push notification trên di động qua Expo Notifications (APNs/FCM) |
| NFR-COMPAT-006 | Toàn bộ giao diện hỗ trợ Unicode; hiển thị tiếng Việt đầy đủ dấu |

### 4.5 NFR-INFRA — Hạ tầng triển khai

| Mã | Yêu cầu |
|----|---------|
| NFR-INFRA-001 | Tất cả dịch vụ (API, PostgreSQL, Redis, Nginx) được container hoá bằng Docker |
| NFR-INFRA-002 | Quản lý vòng đời container bằng Docker Compose; hỗ trợ mở rộng lên Kubernetes |
| NFR-INFRA-003 | Nginx đảm nhận reverse proxy, SSL termination và phục vụ static assets |
| NFR-INFRA-004 | Image Docker lưu trữ và quản lý phiên bản trên Harbor Registry |
| NFR-INFRA-005 | Cấu hình môi trường qua biến môi trường; không hard-code bất kỳ secret nào |
| NFR-INFRA-006 | Thư mục tệp PDF và đính kèm mount vào Docker volume; không lưu trong container layer |
| NFR-INFRA-007 | Triển khai được trên on-premise và private cloud; không phụ thuộc cloud provider cụ thể |

### 4.6 NFR-DATA — Toàn vẹn và lưu trữ dữ liệu

| Mã | Yêu cầu |
|----|---------|
| NFR-DATA-001 | Toàn bộ quan hệ trong PostgreSQL có ràng buộc khoá ngoại; không có orphaned records |
| NFR-DATA-002 | Migration cơ sở dữ liệu quản lý bằng Prisma Migrate; versioned và rollback được |
| NFR-DATA-003 | Tệp PDF bản chính và các phiên bản ký không bao giờ bị xóa vật lý |
| NFR-DATA-004 | Nhật ký kiểm toán không bao giờ bị sửa hay xóa; không có API nào cấp phép |
| NFR-DATA-005 | Tạo/sửa dữ liệu nghiệp vụ quan trọng nằm trong transaction; rollback nếu lỗi |

---

## 5. Yêu cầu giao diện ngoài

### 5.1 Nhà cung cấp CA ký số

Hệ thống tích hợp với nhà cung cấp CA qua REST API. Cấu hình kết nối (endpoint, API key) được quản trị viên thiết lập và lưu mã hoá.

| Nhà cung cấp | Phương thức |
|-------------|------------|
| VNPT SmartCA | REST API HTTPS |
| Viettel-CA | REST API HTTPS |
| FPT-CA | REST API HTTPS |
| BKAV CA | REST API HTTPS |
| MISA eSign | REST API HTTPS |

**Yêu cầu tích hợp:**
- Xử lý lỗi CA timeout (<30 giây); thông báo rõ ràng cho người dùng.
- Kết quả ký từ CA phải được xác minh trước khi nhúng vào PDF.
- Thông tin phiên ký (session token CA) xoá ngay sau khi hoàn tất; không lưu lâu dài.

### 5.2 Email SMTP

Hỗ trợ bất kỳ SMTP server nào (Gmail, Exchange, Postfix...) qua Nodemailer. Cấu hình: host, port, TLS/SSL, tài khoản, mật khẩu (mã hoá AES-256 khi lưu). Nút "Gửi email kiểm thử" để xác nhận cấu hình.

**Yêu cầu nội dung email:** Template HTML hiển thị tốt trên Gmail/Outlook/Apple Mail. Bao gồm: tiêu đề hồ sơ, loại thao tác, người thực hiện, thời gian, link truy cập. Không đính kèm tệp PDF trong email thông báo.

### 5.3 SMS Gateway

| Nhà cung cấp | Phương thức |
|-------------|------------|
| eSMS | REST API |
| SpeedSMS | REST API |
| Twilio | REST API |

Quản trị viên chọn một nhà cung cấp; nhập API key và brandname (lưu mã hoá). SMS chỉ dùng cho nhắc hạn và cảnh báo quá hạn.

### 5.4 OpenRouter AI

Mô hình: google/gemini-2.0-flash. API key lưu mã hoá; gọi từ backend, không expose ra frontend. Timeout mỗi request: 60 giây. Không gửi thông tin cá nhân trong prompt; chỉ gửi nội dung văn bản đã lọc. Fallback thông báo lỗi thân thiện khi API không khả dụng.

---

## 6. Ràng buộc nghiệp vụ tổng quát

| # | Ràng buộc | Phạm vi |
|---|----------|---------|
| BR-01 | Tệp PDF là định dạng bắt buộc cho bản chính hồ sơ; không ký số định dạng khác | MOD-DOC, MOD-SIGN |
| BR-02 | Mỗi lượt ký tạo phiên bản PDF mới; tệp trước không bị ghi đè hay xóa | MOD-SIGN, MOD-ARC |
| BR-03 | Hồ sơ đã ban hành là bất biến: không sửa, không xóa, không ký thêm | MOD-PUB, MOD-ARC |
| BR-04 | Số văn bản chỉ được cấp tại bước ban hành, không cấp trước | MOD-PUB |
| BR-05 | Một hồ sơ tại một thời điểm chỉ có duy nhất một bước đang chờ xử lý | MOD-PROC |
| BR-06 | Người thụ lý bước ký số phải có chứng thư CA hợp lệ được cấu hình trong hệ thống | MOD-SIGN |
| BR-07 | Ủy quyền ký không được ủy quyền tiếp (không cho phép chuyển ủy quyền lần hai) | MOD-USER |
| BR-08 | Mọi thay đổi cấu hình hệ thống phải ghi nhật ký đầy đủ | MOD-LOG |
| BR-09 | Dữ liệu người dùng không xóa vật lý; chỉ vô hiệu hóa | MOD-USER |
| BR-10 | Lịch sử xử lý hồ sơ và nhật ký kiểm toán không bao giờ bị xóa hay sửa | MOD-LOG |
| BR-11 | Hệ thống không lưu thông tin xác thực tạm thời của CA sau khi phiên ký kết thúc | MOD-SIGN |
| BR-12 | Kết quả tìm kiếm và danh sách hồ sơ luôn tuân thủ RLS | MOD-AUTH |

---

*Tài liệu được duy trì bởi UNICOM Technology Solutions Co., Ltd. Mọi thay đổi phải được ghi lịch sử phiên bản và phê duyệt bởi trưởng nhóm phân tích hệ thống.*


---

