# TÀI LIỆU KIỂM THỬ VÀ KẾ HOẠCH KIỂM THỬ
## E-Office Bateco — Quản trị và Văn phòng số

| Thuộc tính | Giá trị |
|-----------|---------|
| **Phiên bản** | 1.0 |
| **Ngày cập nhật** | 22/04/2026 |
| **Trạng thái** | Bản làm việc |
| **Căn cứ yêu cầu** | Đặc tả yêu cầu phần mềm (SRS) E-Office Bateco; Tài liệu thiết kế hệ thống E-Office Bateco |
| **Tác giả** | UNICOM Technology Solutions Co., Ltd |

> **Ghi chú:** Trong một file gồm kế hoạch kiểm thử, mô tả ca kiểm thử, cách chạy và cách báo cáo kết quả. Nếu sau này chuyển sang Jira/Azure DevOps thì giữ nguyên mã TC để đối chiếu.

---

## Mục lục

**[1. Giới thiệu tài liệu](#1-giới-thiệu-tài-liệu)**
- [1.1 Mục đích](#11-mục-đích)
- [1.2 Phạm vi tài liệu](#12-phạm-vi-tài-liệu)
- [1.3 Tài liệu liên quan](#13-tài-liệu-liên-quan)
- [1.4 Thuật ngữ và viết tắt](#14-thuật-ngữ-và-viết-tắt)

**[2. Kế hoạch và chiến lược kiểm thử](#2-kế-hoạch-và-chiến-lược-kiểm-thử)**
- [2.1 Mục tiêu kiểm thử](#21-mục-tiêu-kiểm-thử)
- [2.2 Phạm vi kiểm thử (đợt này)](#22-phạm-vi-kiểm-thử-đợt-này)
- [2.3 Giả định và phụ thuộc](#23-giả-định-và-phụ-thuộc)

**[3. Rủi ro, tiêu chí vào / ra](#3-rủi-ro-tiêu-chí-vào--ra)**

**[4. Môi trường, dữ liệu và tài khoản kiểm thử](#4-môi-trường-dữ-liệu-và-tài-khoản-kiểm-thử)**

**[5. Ma trận truy vết yêu cầu — test case](#5-ma-trận-truy-vết-yêu-cầu--test-case)**

**[6. Đặc tả test case theo nhóm](#6-đặc-tả-test-case-theo-nhóm)**
- [6.1 Đăng nhập và phân quyền](#61-đăng-nhập-và-phân-quyền)
- [6.2 Hồ sơ văn bản](#62-hồ-sơ-văn-bản)
- [6.3 Xét duyệt và luồng xử lý](#63-xét-duyệt-và-luồng-xử-lý)
- [6.4 Ký số và ban hành](#64-ký-số-và-ban-hành)
- [6.5 Lưu trữ, tra cứu, thông báo](#65-lưu-trữ-tra-cứu-thông-báo)
- [6.6 Báo cáo, nhật ký và AI](#66-báo-cáo-nhật-ký-và-ai)

**[7. Kịch bản end-to-end và tiêu chí nghiệm thu](#7-kịch-bản-end-to-end-và-tiêu-chí-nghiệm-thu)**

**[8. Báo cáo tiến độ, hoàn tất và quản lý sai lệch](#8-báo-cáo-tiến-độ-hoàn-tất-và-quản-lý-sai-lệch)**

**[Phụ lục A — Mẫu tổng hợp kết quả theo đợt](#phụ-lục-a--mẫu-tổng-hợp-kết-quả-theo-đợt)**

---

## 1. Giới thiệu tài liệu

### 1.1 Mục đích

Ghi rõ **cách kiểm thử** **E-Office Bateco** so với SRS: phạm vi, cách tổ chức đợt test, điều kiện bắt đầu và kết thúc, môi trường, **ca kiểm thử** có mã, vài luồng E2E, tiêu chí nghiệm thu và cách **ghi lỗi / ghi kết quả**.

### 1.2 Phạm vi tài liệu

| Trong phạm vi | Ngoài phạm vi (đợt này) |
|----------------|-------------------------|
| Kiểm thử chức năng thủ công trên Web theo các nhóm đã liệt kê | Kiểm thử bảo mật chuyên sâu (pentest), fuzzing |
| Kiểm thử tích hợp nghiệp vụ và E2E tối thiểu | Kiểm thử tải dài hạn, hỗn hợp 10.000+ người dùng đồng thời |
| Ghi nhận kết quả phục vụ nghiệm thu | Tự động hóa hồi quy (regression) toàn bộ — có thể bổ sung sau |

### 1.3 Tài liệu liên quan

| # | Tài liệu | Ghi chú |
|---|----------|---------|
| 1 | Đặc tả yêu cầu phần mềm (SRS) E-Office Bateco | Theo mã FR trong SRS |
| 2 | Tài liệu thiết kế hệ thống E-Office Bateco | Kiến trúc, ràng buộc kỹ thuật |
| 3 | (Tuỳ chọn) Quy định nội bộ về kiểm thử của BATECO/UNICOM | Bổ sung nếu có |

### 1.4 Thuật ngữ và viết tắt

| Thuật ngữ | Ý nghĩa |
|-----------|--------|
| **TC** | Ca kiểm thử, có một mã cố định |
| **SUT** | Hệ thống đang được kiểm thử |
| **Đạt / Không đạt** | Kết quả thực thi so với kết quả mong đợi |
| **Sai lệch (lỗi)** | Thực tế khác với mong đợi, cần xử lý |
| **Truy vết** | Liên kết TC ↔ FR (hoặc mục SRS) để kiểm soát phạm vi |

---

## 2. Kế hoạch và chiến lược kiểm thử

### 2.1 Mục tiêu kiểm thử

1. Xác minh luồng văn bản (soạn → trình → xét duyệt → ký → ban hành → lưu trữ) hoạt động đúng với SRS.  
2. Xác minh **RBAC** và **RLS** (ở mức kiểm thử chức năng: người dùng chỉ thấy/thao tác được phép).  
3. Xác minh dữ liệu ghi nhận, tra cứu, thông báo và nhật ký ở mức nghiệp vụ đã mô tả.

### 2.2 Phạm vi kiểm thử (đợt này)

- Đăng nhập, phiên, phân quyền cơ bản.  
- Hồ sơ / văn bản: tạo, sửa, gửi trình, hủy nháp.  
- Xét duyệt, chuyển bước, trả lại.  
- Ký số (theo cấu hình CA), ban hành, số văn bản.  
- Lưu trữ, tra cứu, thông báo, dashboard, nhật ký, AI cơ bản.

### 2.3 Giả định và phụ thuộc

- Có môi trường **staging** (hoặc UAT) tương đương production về phiên bản ứng dụng và cấu hình tích hợp (CA, SMTP, SMS, AI) hoặc bản **mock** được ghi rõ trong biên bản.  
- Có tài khoản và dữ liệu mẫu theo mục 4.  
- Người thực thi nắm được quy trình nghiệp vụ BATECO.

---

## 3. Rủi ro, tiêu chí vào / ra

| Rủi ro | Tác động | Giảm thiểu |
|--------|----------|------------|
| Thiếu tài khoản / luồng mẫu | Không chạy hết TC | Chuẩn bị trước theo mục 4; ghi *blocked* trên báo cáo |
| CA / SMTP / SMS không cấu hình | Không kiểm được tích hợp thật | Ghi rõ *skipped* + lý do; ưu tiên môi trường có cấu hình |
| Dữ liệu cũ không đồng bất ngờ | Kết quả TC không tái lập | Ghi *precondition* và snapshot môi trường trong biên bản đợt |

**Tiêu chí vào (entry):** build đã triển khai; smoke test passed; dữ liệu mẫu sẵn sàng; danh sách TC được phê duyệt cho đợt.

**Tiêu chí ra (exit):** tất cả TC **bắt buộc** (cột trong ma trận §5) đã có trạng thái Đạt hoặc đã có sai lệch đã xử lý / chấp nhận rủi ro có phê duyệt; E2E mục §7 đã chạy; báo cáo hoàn tất đợt đã ký (mục 8).

---

## 4. Môi trường, dữ liệu và tài khoản kiểm thử

**Môi trường đề xuất**

| Hạng mục | Yêu cầu tối thiểu |
|----------|-------------------|
| Trình duyệt | Chrome bản ổn định mới nhất (hoặc trình duyệt được dự án chấp thuận) |
| Mạng | Kết nối ổn định tới môi trường kiểm thử |
| Thời gian server | Đồng bộ múi giờ; ghi nhận múi giờ trong biên bản |

**Tài khoản tối thiểu**

| Vai trò nghiệp vụ | Ghi chú |
|-------------------|--------|
| Quản trị viên | Cấu hình tổ chức, quyền, danh mục |
| Văn thư | Xét duyệt, ban hành |
| Trưởng đơn vị / Trưởng phòng | Ký nháy / bước trung gian |
| Lãnh đạo | Phê duyệt / ký cuối |
| Nhân viên | Soạn thảo, trình ký |

**Dữ liệu mẫu tối thiểu**

- Ít nhất **3 loại văn bản** khác nhau; mỗi loại có **ít nhất một luồng** đang `active`.  
- Tối thiểu **10 hồ sơ** phục vụ tra cứu (trạng thái khác nhau: nháp, đã gửi, đang xử lý, đã ban hành nếu có).  
- Có ít nhất một hồ sơ **đủ điều kiện ban hành** để kiểm thử ban hành và email (nếu bật SMTP).

---

## 5. Ma trận truy vết yêu cầu — test case

Quy ước: cột **Bắt buộc** = *Yes* thì phải có kết quả trước khi nghiệm thu đợt này.

| Mã TC | Truy vết (FR / nhóm SRS) | Tên tóm tắt | Bắt buộc |
|-------|---------------------------|-------------|----------|
| TC-AUTH-01 … TC-AUTH-06 | FR-USER-004, FR-USER-005, FR-AUTH-001 … FR-AUTH-003 | Đăng nhập, đăng xuất, chặn URL admin, quyền tạo văn bản, đổi quyền role | Yes |
| TC-DOC-01 … TC-DOC-06 | FR-DOC-001 … FR-DOC-003 | Tạo, nháp, sửa, xóa nháp, gửi trình, validation | Yes |
| TC-FLOW-01 … TC-FLOW-04 | FR-PROC-001, FR-PROC-002, FR-PROC-003 | Danh sách chờ xử lý, đồng ý, từ chối có lý do | Yes |
| TC-SIGN-01 … TC-SIGN-05 | FR-SIGN-001, FR-SIGN-002, FR-PROC-002 | Danh sách ký, đồng ý, ký cuối, từ chối, xem metadata ký | Yes |
| TC-PUB-01 … TC-PUB-04 | FR-PUB-001, FR-PUB-002 | Chờ ban hành, ban hành, email, tra cứu sau ban hành | Yes |
| TC-ARC-01 … TC-ARC-05 | FR-DOC-005, FR-ARC-001 … FR-ARC-003 | Tìm theo số/tiêu đề, lọc trạng thái, lịch sử, tải đính kèm | Yes |
| TC-NOTI-01 … TC-NOTI-04 | FR-NOTI-001, FR-USER-006 | Hồ sơ, đổi mật khẩu, thông báo, đánh dấu đã đọc | Yes |
| TC-RPT-01 … TC-RPT-03 | FR-RPT-001 … FR-RPT-003 | Dashboard tổng quan, cá nhân, xuất log | Trung bình |
| TC-AI-01 … TC-AI-02 | FR-AI-001, FR-AI-003 | AI tra cứu / tóm tắt cơ bản | Trung bình |

Chi tiết từng TC: bảng tại **mục 6**. Khi nhập công cụ quản lý test, **ID cột 1** giữ nguyên để truy vết.

---

## 6. Đặc tả test case theo nhóm

**Cách đọc các bảng ca kiểm thử:**

| Cột | Nội dung |
|-----|----------|
| **Mã TC** | Định danh duy nhất |
| **Truy vết** | FR hoặc mục SRS |
| **Tiền điều kiện** | Trạng thái hệ thống / dữ liệu cần có trước khi test |
| **Các bước** | Thứ tự hành động người thử / kích hoạt hệ thống |
| **Kết quả mong đợi** | Có thể nhìn thấy và đối chiếu với SRS |
| **Phương pháp xác minh** | Demo / Kiểm tra / Phân tích log |

### 6.1 Đăng nhập và phân quyền

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-AUTH-01 | FR-USER-004 | Tài khoản hợp lệ, hệ thống hoạt động | Đăng nhập đúng user/password | Vào workspace đúng vai trò; có phiên | Demo |
| TC-AUTH-02 | FR-USER-004 | — | Nhập sai mật khẩu nhiều lần theo cấu hình | Thông báo lỗi rõ; không vào được hệ thống; khóa nếu có cấu hình | Kiểm tra |
| TC-AUTH-03 | FR-USER-005 | Đã đăng nhập | Đăng xuất | Về màn hình đăng nhập; phiên hết hiệu lực | Demo |
| TC-AUTH-04 | FR-AUTH-002, FR-AUTH-003 | User không phải admin | Truy cập trực tiếp URL màn hình quản trị | HTTP 403 hoặc chuyển hướng từ chối | Kiểm tra |
| TC-AUTH-05 | FR-DOC-001, FR-AUTH-003 | User không có quyền tạo hồ sơ | Mở danh sách và thử thao tác tạo mới | Nút ẩn hoặc thông báo không đủ quyền | Demo |
| TC-AUTH-06 | FR-AUTH-002 | Đăng nhập admin | Đổi quyền của một role; đăng nhập lại user thuộc role | Quyền mới có hiệu lực đúng API/UI | Kiểm tra |

### 6.2 Hồ sơ văn bản

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-DOC-01 | FR-DOC-001 | Đủ quyền, có loại văn bản & luồng | Tạo hồ sơ điền đủ trường bắt buộc, đính kèm PDF | Hồ sơ tạo thành công; trạng thái nháp hoặc đã lưu theo thiết kế | Demo |
| TC-DOC-02 | FR-DOC-001 | — | Lưu nháp | Dữ liệu không mất; trạng thái nháp | Demo |
| TC-DOC-03 | FR-DOC-002 | Hồ sơ ở trạng thái cho phép sửa | Sửa tiêu đề/metadata | Lưu thành công; lịch sử cập nhật (nếu có) | Kiểm tra |
| TC-DOC-04 | FR-DOC-002 | Hồ sơ nháp | Xóa / hủy nháp theo UI | Hồ sơ biến mất khỏi danh sách nháp hoặc đánh dấu đã hủy | Demo |
| TC-DOC-05 | FR-DOC-001 | Hồ sơ hợp lệ | Gửi trình | Chuyển trạng thái chờ xử lý; có bản ghi bước đầu | Kiểm tra |
| TC-DOC-06 | FR-DOC-001 | Thiếu trường bắt buộc | Gửi trình | Thông báo lỗi rõ ràng; không đổi trạng thái sai | Demo |

### 6.3 Xét duyệt và luồng xử lý

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-FLOW-01 | FR-PROC-001 | Có hồ sơ chờ bước văn thư | Mở danh sách chờ xử lý đúng vai trò | Thấy đúng hồ sơ cần xử lý | Demo |
| TC-FLOW-02 | FR-PROC-002 | Văn thư là thụ lý bước hiện tại | Đồng ý / chuyển bước | Hồ sơ sang bước kế; lịch sử ghi nhận | Kiểm tra |
| TC-FLOW-03 | FR-PROC-003 | — | Từ chối có nhập lý do | Người soạn thấy lý do; trạng thái trả về đúng quy tắc | Demo |
| TC-FLOW-04 | FR-PROC-004 | Cấu hình cho phép chuyển tiếp | Chuyển tiếp cho người khác | Thụ lý bước cập nhật đúng | Kiểm tra |

### 6.4 Ký số và ban hành

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-SIGN-01 | FR-PROC-001 | Hồ sơ đang chờ ký trưởng phòng | Mở danh sách ký | Hiển thị đúng hồ sơ | Demo |
| TC-SIGN-02 | FR-PROC-002 | Trưởng phòng là thụ lý | Đồng ý / chuyển bước ký | Luồng tiến đúng thứ tự | Kiểm tra |
| TC-SIGN-03 | FR-PROC-002 | Hồ sơ ở bước lãnh đạo | Lãnh đạo ký bước cuối | Đủ điều kiện chuyển ban hành (theo SRS) | Kiểm tra |
| TC-SIGN-04 | FR-PROC-003 | — | Lãnh đạo từ chối ký | Hồ sơ quay về đúng bước / trạng thái | Demo |
| TC-SIGN-05 | FR-SIGN-003 | Đã có tệp đã ký | Xem thông tin ký / xác minh (theo UI) | Hiển thị người ký, thời điểm, trạng thái hợp lệ | Kiểm tra |

### 6.5 Lưu trữ, tra cứu, thông báo

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-PUB-01 | FR-PUB-001 | Có hồ sơ đủ điều kiện ban hành | Văn thư mở danh sách chờ ban hành | Thấy hồ sơ đúng điều kiện | Demo |
| TC-PUB-02 | FR-PUB-001 | — | Thực hiện ban hành | Trạng thái đã ban hành; số văn bản gán (theo cấu hình) | Kiểm tra |
| TC-PUB-03 | FR-PUB-001, NFR (SMTP) | SMTP đã cấu hình | Ban hành có gửi email | Người nhận nhận email (hoặc log SMTP) | Kiểm tra / log |
| TC-PUB-04 | FR-DOC-005 | Đã có văn bản vừa ban hành | Tra cứu theo số / tiêu đề | Tìm thấy đúng bản ghi | Demo |
| TC-ARC-01 | FR-DOC-005 | Có số hiệu đã biết | Tìm theo số hiệu | Kết quả đúng | Demo |
| TC-ARC-02 | FR-DOC-005 | — | Tìm theo tiêu đề | Kết quả đúng | Demo |
| TC-ARC-03 | FR-DOC-005 | — | Lọc theo trạng thái | Danh sách khớp điều kiện | Demo |
| TC-ARC-04 | FR-ARC-002 | Hồ sơ có lịch sử xử lý | Mở lịch sử / timeline | Đủ các mốc xử lý | Kiểm tra |
| TC-ARC-05 | FR-ARC-003 | Có tệp đính kèm | Tải tệp | Tệp tải được, checksum khớp (nếu đo) | Kiểm tra |
| TC-NOTI-01 | FR-USER-006 | Đăng nhập | Sửa thông tin cá nhân hợp lệ | Lưu thành công | Demo |
| TC-NOTI-02 | FR-USER-006 | — | Đổi mật khẩu theo chính sách | Đăng nhập lại được bằng mật khẩu mới | Kiểm tra |
| TC-NOTI-03 | FR-NOTI-001 | Có hồ sơ mới tới lượt user | Quan sát biểu tượng / danh sách thông báo | Có thông báo phù hợp sự kiện | Demo |
| TC-NOTI-04 | FR-NOTI-001 | Có thông báo chưa đọc | Đánh dấu đã đọc | Số chưa đọc giảm | Demo |

### 6.6 Báo cáo, nhật ký và AI

| Mã TC | Truy vết | Tiền điều kiện | Các bước | Kết quả mong đợi | Phương pháp xác minh |
|-------|----------|----------------|----------|------------------|----------------------|
| TC-RPT-01 | FR-RPT-001 | User admin | Mở dashboard tổng quan | Số liệu tổng hợp hiển thị; không lỗi 500 | Demo |
| TC-RPT-02 | FR-RPT-001 | User thường | Mở dashboard cá nhân | Chỉ thấy việc liên quan user | Kiểm tra |
| TC-RPT-03 | FR-LOG-002 | User có quyền xem log | Mở nhật ký / xuất log | Có bản ghi gần đây; file xuất tải được (nếu có) | Kiểm tra |
| TC-AI-01 | FR-AI-003 | Có văn bản trong phạm vi cho phép | Hỏi AI theo nội dung tồn tại | Trả lời có liên quan; không lộ dữ liệu ngoài phạm vi | Demo / Phân tích |
| TC-AI-02 | FR-AI-003 | — | Hỏi nội dung không tồn tại | Thông báo không tìm thấy hoặc trả lời trung tính | Demo |

---

## 7. Kịch bản end-to-end và tiêu chí nghiệm thu

**Kịch bản E2E tối thiểu** (có thể tách thành tài liệu “cách chạy từng bước” riêng nếu cần):

1. **Luồng thành công:** Tạo hồ sơ → Gửi trình → Văn thư duyệt → Trưởng phòng ký → Lãnh đạo ký → Ban hành → Tra cứu theo số.  
2. **Luồng từ chối văn thư:** Gửi trình → Văn thư từ chối có lý do → Sửa → Gửi lại → Hoàn tất.  
3. **Luồng từ chối lãnh đạo:** Đến bước lãnh đạo → Từ chối → Sửa → Gửi lại → Hoàn tất.

**Tiêu chí đề xuất đạt nghiệm thu đợt này**

1. Toàn bộ TC có cờ **Bắt buộc = Yes** trong ma trận §5 đạt trạng thái **Đạt** hoặc đã có quyết định xử lý sai lệch được phê duyệt.  
2. Ba kịch bản E2E trên chạy thông suốt không kẹt bước nghiệm vụ.  
3. Không còn sai lệch **mức 1** (xem §8) mở.  
4. Tra cứu và dữ liệu hiển thị đúng với kịch bản đã chạy.

---

## 8. Báo cáo tiến độ, hoàn tất và quản lý sai lệch

Cuối mỗi **đợt kiểm thử** nên có đủ thông tin sau (có thể là một biên bản hoặc vài mẫu in sẵn):

| Bản ghi | Nội dung tối thiểu |
|----------|---------------------|
| **Báo cáo tiến độ** | Đã chạy bao nhiêu % ca; ca nào bị chặn; môi trường; rủi ro phát sinh |
| **Báo cáo kết thúc đợt** | Tóm tắt phạm vi đã test; kết luận đạt hay chưa đạt nghiệm thu; lỗi còn mở / đã xử lý |
| **Phiếu / ticket lỗi** | Tiêu đề; cách tái hiện; mong đợi và thực tế; mức nghiêm trọng; trạng thái; người xử lý |

**Mức ưu tiên xử lý sai lệch (gợi ý)**

| Mức | Mô tả |
|-----|--------|
| 1 — Rất gấp | Chặn gửi trình / duyệt / ban hành / ký |
| 2 — Gấp | Sai quyền, sai dữ liệu hiển thị quan trọng |
| 3 — Trung bình | UI, thông điệp chưa rõ |
| 4 — Thấp | Gợi ý cải thiện trải nghiệm |

**Ghi nhận kết quả mỗi ca (tối thiểu):** Mã ca; người test; ngày; môi trường; **Đạt / Không đạt / Bị chặn / Bỏ qua**; bằng chứng (ảnh màn hình, mã log, mã lỗi nếu có).

---

## Phụ lục A — Mẫu tổng hợp kết quả theo đợt

| Đợt kiểm thử | Số TC đạt | Số TC không đạt | Số TC blocked | Defect mức 1 | Defect mức 2 | Ghi chú |
|---------------|-----------|-----------------|----------------|--------------|--------------|---------|
| Đợt 1 | | | | | | |
| Đợt 2 | | | | | | |

---

*Có thể bổ sung sau: bộ dữ liệu test chi tiết, yêu cầu phòng lab, và tự động hoá test hồi quy trên CI/CD nếu dự án triển khai.*
