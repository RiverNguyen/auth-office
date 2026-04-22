# Danh sách chức năng hệ thống

> Nội dung tái tạo từ `03_Danh_sach_chuc_nang_he_thong.html` (khôi phục sau mất bản .md chi tiết).

---

### CN-01. Đăng nhập hệ thống

Mục tiêu: Xác thực danh tính người dùng và cấp phiên làm việc có phạm vi quyền theo vai trò.

Người dùng: Tất cả vai trò.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-01. Đăng nhập hệ thống | Xác thực danh tính người dùng và cấp phiên làm việc có phạm vi quyền theo vai trò. | Username/email không được để trống · Mật khẩu không được để trống · Sau 5 lần sai / 15 phút: khóa 30 phút. |


#### CN-01. Đăng nhập hệ thống (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Truy cập URL hệ thống]) --> B[Nhập username/email\nvà mật khẩu]
    B --> C[Nhấn Đăng nhập]
    C --> D{Tài khoản\ntồn tại?}
    D -- Không --> E[Lỗi: Tên đăng nhập\nhoặc MK không đúng]
    E --> F[Tăng bộ đếm sai\nlên 1]
    F --> G{Đã sai ≥ 5 lần\ntrong 15 phút?}
    G -- Có --> H[Khóa tài khoản 30 phút\nThông báo thời điểm mở]
    G -- Không --> B
    D -- Có --> I{Tài khoản\nđang active?}
    I -- Locked --> J[Thông báo: Tài khoản\nbị khóa, liên hệ Admin]
    I -- Active --> K{Mật khẩu đúng?}
    K -- Không --> E
    K -- Đúng --> L{mustChangePassword\n= true?}
    L -- Có --> M[Bắt đổi mật khẩu\ntrước khi vào]
    L -- Không --> N[Cấp JWT access token\nvà refresh token]
    N --> O[Reset bộ đếm sai về 0]
    O --> P[Ghi nhật ký: IP, thời gian, user-agent]
    P --> Q([Chuyển đến Dashboard])
    EndFlow_clgkmx5q([Kết thúc luồng])
    H --> EndFlow_clgkmx5q
    J --> EndFlow_clgkmx5q
    M --> EndFlow_clgkmx5q
```

---

### CN-02. Đăng xuất

Mục tiêu: Kết thúc phiên làm việc an toàn, vô hiệu hóa token phía server.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-02. Đăng xuất | Kết thúc phiên làm việc an toàn, vô hiệu hóa token phía server. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-02. Đăng xuất (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Đăng xuất]) --> B[Gọi API /auth/logout\ngửi refresh token]
    B --> C[Server đưa token\nvào blacklist Redis]
    C --> D[Xóa token khỏi\nbộ nhớ client]
    D --> E([Chuyển về\nmàn hình đăng nhập])
```

---

### CN-03. Đổi mật khẩu (tự thực hiện)

Mục tiêu: Người dùng chủ động thay mật khẩu để tăng bảo mật.

Người dùng: Tất cả (đang đăng nhập).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-03. Đổi mật khẩu (tự thực hiện) | Người dùng chủ động thay mật khẩu để tăng bảo mật. | Tối thiểu 8 ký tự · Phải có chữ hoa, chữ thường, số · Không trùng 3 MK gần nhất · Khác MK hiện tại. |


#### CN-03. Đổi mật khẩu (tự thực hiện) (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Tài khoản → Đổi MK]) --> B[Nhập mật khẩu hiện tại]
    B --> C[Nhập mật khẩu mới\nvà xác nhận lại]
    C --> D{MK hiện tại đúng?}
    D -- Không --> E[Lỗi: Mật khẩu hiện tại\nkhông đúng]
    E --> B
    D -- Đúng --> F{MK mới thỏa\nchính sách?}
    F -- Không --> G[Hiển thị điều kiện\nchưa đạt]
    G --> C
    F -- Đúng --> H{MK mới ≠ 3 MK\ngần nhất?}
    H -- Trùng --> I[Lỗi: Không được dùng\n3 MK gần nhất]
    I --> C
    H -- Khác --> J[Cập nhật hash bcrypt\nHủy tất cả refresh token]
    J --> K([Thành công\nYêu cầu đăng nhập lại])
```

---

### CN-04. Đặt lại mật khẩu người dùng (Admin reset)

Mục tiêu: Hỗ trợ khôi phục truy cập khi người dùng không tự reset được.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-04. Đặt lại mật khẩu người dùng (Admin reset) | Hỗ trợ khôi phục truy cập khi người dùng không tự reset được. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-04. Đặt lại mật khẩu người dùng (Admin reset) (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Admin mở hồ sơ tài khoản]) --> B[Nhấn Đặt lại MK]
    B --> C[Xác nhận thao tác]
    C --> D[Tạo MK tạm ngẫu nhiên\n12 ký tự đủ mạnh]
    D --> E[Gửi MK tạm qua email\ncủa người dùng]
    E --> F[Đặt mustChangePassword = true]
    F --> G[Ghi nhật ký hoạt động]
    G --> H([Hoàn tất])
```

---

### CN-05. Quản lý phiên đăng nhập

Mục tiêu: Người dùng kiểm soát các phiên đang hoạt động trên nhiều thiết bị.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-05. Quản lý phiên đăng nhập | Người dùng kiểm soát các phiên đang hoạt động trên nhiều thiết bị. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-05. Quản lý phiên đăng nhập (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Tài khoản → Phiên đăng nhập]) --> B[Hiển thị danh sách phiên\nThiết bị · IP · Thời gian]
    B --> C{Chọn hành động}
    C -- Đăng xuất 1 thiết bị --> D[Đưa refresh token vào blacklist]
    C -- Đăng xuất tất cả khác --> E[Hủy tất cả refresh token\ntrừ phiên hiện tại]
    D --> F([Thiết bị đó bị đăng xuất\nkhi token hết hạn])
    E --> F
```

---

### CN-06. Xác thực hai yếu tố (2FA)

Mục tiêu: Tăng cường bảo mật, đặc biệt cho tài khoản Admin và ký số.

Người dùng: Tất cả (tuỳ chọn hoặc bắt buộc theo vai trò).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-06. Xác thực hai yếu tố (2FA) | Tăng cường bảo mật, đặc biệt cho tài khoản Admin và ký số. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-06. Xác thực hai yếu tố (2FA) (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Bật 2FA trong Cài đặt]) --> B[Quét QR bằng\nGoogle/Microsoft Authenticator]
    B --> C[Nhập mã OTP 6 số\nxác nhận thiết lập]
    C --> D{Mã OTP đúng?}
    D -- Không --> E[Thử lại\ntối đa 3 lần]
    D -- Đúng --> F[Lưu mã dự phòng\nbackup codes]
    F --> G([2FA đã bật])
    G --> H[Lần đăng nhập tiếp theo\nSau nhập đúng MK]
    H --> I[Hệ thống yêu cầu mã OTP\nhết hạn sau 30 giây]
    I --> J{OTP hợp lệ?}
    J -- Không --> K[Từ chối đăng nhập]
    J -- Đúng --> L([Cấp token · Vào hệ thống])
    E --> C
    EndFlow_37ffavac([Kết thúc luồng])
    K --> EndFlow_37ffavac
```

---

### CN-07. Xem danh sách người dùng

Mục tiêu: Tra cứu và quản lý tất cả tài khoản trong hệ thống.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-07. Xem danh sách người dùng | Tra cứu và quản lý tất cả tài khoản trong hệ thống. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-07. Xem danh sách người dùng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Quản lý Người dùng]) --> B[Hiển thị danh sách\nphân trang 20 dòng/trang]
    B --> C{Dùng bộ lọc?}
    C -- Có --> D[Lọc theo: tên / email /\nđơn vị / vai trò / trạng thái]
    D --> E[Cập nhật danh sách\ntheo điều kiện lọc]
    C -- Không --> E
    E --> F{Chọn thao tác}
    F -- Xem chi tiết --> G[Mở hồ sơ người dùng]
    F -- Sửa --> H[Mở form chỉnh sửa]
    F -- Khóa/Mở khóa --> I([CN-10 · Khóa / Mở khóa tài khoản\n— kết thúc minh họa luồng])
    F -- Xuất Excel --> J[Tải file .xlsx danh sách]
    EndFlow_izq8zdq7([Kết thúc luồng])
    G --> EndFlow_izq8zdq7
    H --> EndFlow_izq8zdq7
    J --> EndFlow_izq8zdq7
```

---

### CN-08. Thêm người dùng mới

Mục tiêu: Tạo tài khoản hệ thống cho nhân sự mới.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-08. Thêm người dùng mới | Tạo tài khoản hệ thống cho nhân sự mới. | Họ tên 2–100 ký tự · Mã NV unique 3–20 ký tự · Email định dạng hợp lệ unique · Username chữ thường+số+gạch dưới 4–30 ký tự unique · Ít nhất 1 vai trò. |


#### CN-08. Thêm người dùng mới (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Thêm người dùng]) --> B[Điền form:\nHọ tên · Mã NV · Email\nUsername · Đơn vị · Chức danh · Vai trò]
    B --> C{Validation tất cả\ntrường bắt buộc}
    C -- Lỗi --> D[Highlight trường lỗi\nHiển thị thông báo cụ thể]
    D --> B
    C -- Hợp lệ --> E{Email / Username /\nMã NV đã tồn tại?}
    E -- Trùng --> F[Thông báo: trường nào trùng]
    F --> B
    E -- Duy nhất --> G{Cách tạo MK}
    G -- Gửi link email --> H[Tạo link đặt MK\nhết hạn sau 24h\nGửi email]
    G -- Nhập MK tạm --> I[Nhập MK tạm cho user\nĐặt mustChangePassword = true]
    H --> J([Tài khoản tạo thành công\nStatus = active])
    I --> J
```

---

### CN-09. Cập nhật thông tin người dùng

Mục tiêu: Chỉnh sửa thông tin khi có thay đổi nhân sự.

Người dùng: Admin (mọi trường) · Người dùng tự sửa (chỉ: họ tên, SĐT, avatar).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-09. Cập nhật thông tin người dùng | Chỉnh sửa thông tin khi có thay đổi nhân sự. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-09. Cập nhật thông tin người dùng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở chi tiết tài khoản]) --> B{Ai đang sửa?}
    B -- Admin --> C[Có thể sửa tất cả trường]
    B -- Người dùng tự sửa --> D[Chỉ sửa: Họ tên · SĐT · Avatar]
    C --> E[Sửa các trường cần thay đổi]
    D --> E
    E --> F{Đổi email?}
    F -- Có --> G[Gửi email xác nhận\nđến địa chỉ MỚI\nChờ xác nhận trước khi cập nhật]
    F -- Không --> H{Validation}
    G --> H
    H -- Lỗi --> I[Hiển thị lỗi cụ thể]
    H -- Hợp lệ --> J[Lưu thay đổi]
    J --> K[Ghi nhật ký: trường nào thay đổi]
    K --> L([Cập nhật thành công])
    EndFlow_ggkmrcky([Kết thúc luồng])
    I --> EndFlow_ggkmrcky
```

---

### CN-10. Khóa / Mở khóa tài khoản

Mục tiêu: Kiểm soát quyền truy cập khi nhân sự nghỉ việc hoặc vi phạm.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-10. Khóa / Mở khóa tài khoản | Kiểm soát quyền truy cập khi nhân sự nghỉ việc hoặc vi phạm. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-10. Khóa / Mở khóa tài khoản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A{Chọn hành động} 
    A -- Khóa tài khoản --> B[Nhập lý do khóa\nbắt buộc]
    B --> C[Xác nhận]
    C --> D[Đặt status = locked]
    D --> E[Thu hồi tất cả refresh token\nđang active]
    E --> F[Ghi nhật ký hoạt động]
    F --> G([User bị đăng xuất\nkhi token hết hạn])
    A -- Mở khóa --> H[Xác nhận mở khóa]
    H --> I[Đặt status = active]
    I --> J([Tài khoản có thể\nđăng nhập trở lại])
```

---

### CN-11. Quản lý chứng thư số CA

Mục tiêu: Đăng ký và theo dõi chứng thư PKI để thực hiện ký số.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-11. Quản lý chứng thư số CA | Đăng ký và theo dõi chứng thư PKI để thực hiện ký số. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-11. Quản lý chứng thư số CA (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ user → Tab Chứng thư]) --> B[Nhấn Thêm chứng thư]
    B --> C{Cách nhập}
    C -- Nhập thủ công --> D[Chọn CA provider\nNhập serial, ngày cấp, ngày HH]
    C -- Tải tệp .cer --> E[Upload file .cer\nHệ thống tự phân tích]
    D --> F[Gọi CA API xác minh\nchứng thư ngay lập tức]
    E --> F
    F --> G{Chứng thư hợp lệ?}
    G -- Không --> H[Thông báo lỗi: hết hạn / không hợp lệ]
    G -- Đúng --> I[Lưu chứng thư với status = valid]
    I --> J([Người dùng có thể ký số\nbằng chứng thư này])
    J --> K{30 ngày trước hết hạn}
    K -- Gần HH --> L[Gửi cảnh báo email\nkhuyến nghị gia hạn]
    EndFlow_fesmvuun([Kết thúc luồng])
    H --> EndFlow_fesmvuun
    L --> EndFlow_fesmvuun
```

---

### CN-12. Ủy quyền ký

Mục tiêu: Người có thẩm quyền ký ủy quyền tạm thời khi vắng mặt.

Người dùng: Người có quyền ký (level ≥ 4).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-12. Ủy quyền ký | Người có thẩm quyền ký ủy quyền tạm thời khi vắng mặt. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-12. Ủy quyền ký (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Cài đặt → Ủy quyền ký]) --> B[Chọn người được ủy quyền]
    B --> C{Người được ủy quyền\nđang nhận ủy quyền\ntừ người khác?}
    C -- Có --> D[Lỗi: Không thể ủy quyền\ncho người đang bị ủy quyền]
    D --> B
    C -- Không --> E[Đặt thời hạn:\nNgày bắt đầu và kết thúc]
    E --> F[Chọn phạm vi ủy quyền:\nTất cả / Theo loại VB / Theo đơn vị]
    F --> G[Xác nhận tạo ủy quyền]
    G --> H[Gửi thông báo\ncho người được ủy quyền]
    H --> I([Ủy quyền có hiệu lực])
    I --> J{Hết hạn hoặc thu hồi?}
    J -- Hết hạn tự động --> K([Ủy quyền vô hiệu])
    J -- Thu hồi thủ công --> L[Người ủy quyền vào hủy] --> K
    EndFlow_ofxek26a([Kết thúc luồng])
    L --> EndFlow_ofxek26a
```

---

### CN-13. Xem hồ sơ cá nhân

Mục tiêu: Hiển thị thông tin tài khoản và cho phép cá nhân hoá.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-13. Xem hồ sơ cá nhân | Hiển thị thông tin tài khoản và cho phép cá nhân hoá. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-13. Xem hồ sơ cá nhân (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Avatar → Hồ sơ của tôi]) --> B[Hiển thị: Tên · Mã NV · Email\nĐơn vị · Chức danh · Vai trò\nChứng thư CA · Ngày tạo TK]
    B --> C{Chỉnh sửa?}
    C -- Sửa thông tin --> D[Sửa: Họ tên · SĐT · Avatar]
    C -- Đổi MK --> E([CN-03 · Đổi mật khẩu · tự thực hiện\n— kết thúc minh họa luồng])
    C -- Xem phiên --> F([CN-05 · Quản lý phiên đăng nhập\n— kết thúc minh họa luồng])
    D --> G{Validation}
    G -- Hợp lệ --> H([Lưu thành công])
    G -- Lỗi --> I[Hiển thị lỗi]
    EndFlow_7al37wex([Kết thúc luồng])
    I --> EndFlow_7al37wex
```

---

### CN-14. Quản lý thiết bị di động (Push)

Mục tiêu: Đăng ký thiết bị để nhận push notification.

Người dùng: Người dùng app mobile.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-14. Quản lý thiết bị di động (Push) | Đăng ký thiết bị để nhận push notification. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-14. Quản lý thiết bị di động (Push) (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở app lần đầu]) --> B[Xin quyền thông báo]
    B --> C{Người dùng đồng ý?}
    C -- Không --> D([Không nhận push])
    C -- Đồng ý --> E[Lấy FCM/APNs device token]
    E --> F[Gửi lên server\nAPI /devices/register]
    F --> G([Server lưu deviceToken\nliên kết với userId])
    G --> H{Sự kiện xảy ra\nvd: hồ sơ mới đến lượt}
    H --> I[Server gửi push\nqua FCM/APNs]
    I --> J([Người dùng nhận\nnotification trên điện thoại])
```

---

### CN-15. Xem cây tổ chức

Mục tiêu: Hiển thị cấu trúc phân cấp đơn vị — nền tảng cho cấu hình luồng và RLS.

Người dùng: Admin (xem + sửa) · Người dùng (xem phần liên quan đến mình).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-15. Xem cây tổ chức | Hiển thị cấu trúc phân cấp đơn vị — nền tảng cho cấu hình luồng và RLS. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-15. Xem cây tổ chức (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Quản trị → Tổ chức]) --> B[Render cây tổ chức\ndạng collapsible]
    B --> C{Tương tác}
    C -- Click đơn vị --> D[Hiển thị chi tiết:\nTên · Mã · Trưởng · Số người]
    C -- Mở rộng/thu gọn --> E[Toggle hiển thị đơn vị con]
    D --> F[Tab Thành viên: danh sách\nnhân sự thuộc đơn vị]
    EndFlow_74ndoq0e([Kết thúc luồng])
    E --> EndFlow_74ndoq0e
    F --> EndFlow_74ndoq0e
```

---

### CN-16. Thêm đơn vị tổ chức

Mục tiêu: Mở rộng cây khi có phòng ban mới.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-16. Thêm đơn vị tổ chức | Mở rộng cây khi có phòng ban mới. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-16. Thêm đơn vị tổ chức (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Thêm đơn vị]) --> B[Chọn đơn vị cha\ntrên cây tổ chức]
    B --> C[Nhập Tên · Mã đơn vị · Mô tả\nTrưởng đơn vị tuỳ chọn]
    C --> D{Validation}
    D -- Trùng tên trong cùng đơn vị cha --> E[Lỗi: Tên đã tồn tại]
    D -- Trùng mã đơn vị toàn hệ thống --> F[Lỗi: Mã đã tồn tại]
    D -- Hợp lệ --> G[Tạo đơn vị với status = active]
    G --> H([Đơn vị xuất hiện\ntrên cây tổ chức])
    H --> I[Mã đơn vị BẤT BIẾN\nsau khi tạo]
    EndFlow_qpk6aclp([Kết thúc luồng])
    E --> EndFlow_qpk6aclp
    F --> EndFlow_qpk6aclp
    I --> EndFlow_qpk6aclp
```

---

### CN-17. Cập nhật đơn vị tổ chức

Mục tiêu: Sửa thông tin đơn vị khi có thay đổi.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-17. Cập nhật đơn vị tổ chức | Sửa thông tin đơn vị khi có thay đổi. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-17. Cập nhật đơn vị tổ chức (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn đơn vị → Sửa]) --> B[Cho phép sửa:\nTên · Mô tả · Trưởng đơn vị · Trạng thái]
    B --> C[Không cho sửa: Mã đơn vị]
    C --> D{Đổi đơn vị cha\ndi chuyển nhánh?}
    D -- Có --> E{Tạo vòng lặp\ntrên cây?}
    E -- Có --> F[Từ chối: lỗi logic cây]
    E -- Không --> G[Cho phép di chuyển]
    G --> H([Lưu thành công])
    D -- Không --> H
    EndFlow_8yp0twrn([Kết thúc luồng])
    C --> EndFlow_8yp0twrn
    F --> EndFlow_8yp0twrn
```

---

### CN-18. Vô hiệu hóa đơn vị

Mục tiêu: Ẩn đơn vị đã giải thể khỏi các danh sách lựa chọn.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-18. Vô hiệu hóa đơn vị | Ẩn đơn vị đã giải thể khỏi các danh sách lựa chọn. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-18. Vô hiệu hóa đơn vị (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn đơn vị → Vô hiệu]) --> B{Còn người dùng\nactive thuộc đơn vị?}
    B -- Có --> C[Từ chối: Di chuyển người dùng\ntrước khi vô hiệu hóa]
    B -- Không --> D{Còn đơn vị con\nactive?}
    D -- Có --> E[Từ chối: Vô hiệu đơn vị con\ntrước]
    D -- Không --> F[Đặt status = inactive]
    F --> G([Đơn vị ẩn khỏi\ntất cả dropdown lựa chọn])
    EndFlow_yl90pm96([Kết thúc luồng])
    C --> EndFlow_yl90pm96
    E --> EndFlow_yl90pm96
```

---

### CN-19. Quản lý danh mục chức danh

Mục tiêu: Duy trì danh sách chức danh và cấp bậc (level) cho cấu hình luồng.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-19. Quản lý danh mục chức danh | Duy trì danh sách chức danh và cấp bậc (level) cho cấu hình luồng. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-19. Quản lý danh mục chức danh (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Danh mục → Chức danh]) --> B[Danh sách chức danh\nvới level 1–6]
    B --> C{Thao tác}
    C -- Thêm --> D[Nhập Tên · Level · Đơn vị\nValidation: level là số nguyên dương\nTên không trùng trong đơn vị]
    C -- Sửa --> E[Sửa tên và mô tả\nKhông đổi level nếu đang\ngán cho người dùng]
    C -- Xóa --> F{Có user đang\ndùng chức danh?}
    F -- Có --> G[Từ chối xóa]
    F -- Không --> H[Xóa chức danh]
    D --> I([Lưu thành công])
    E --> I
    H --> I
    EndFlow_9p76qvji([Kết thúc luồng])
    G --> EndFlow_9p76qvji
```

---

### CN-20. Xem định mức thẩm quyền

Mục tiêu: Xác định phạm vi phê duyệt của từng chức danh.

Người dùng: Admin (cấu hình) · Tất cả (xem quy định của mình).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-20. Xem định mức thẩm quyền | Xác định phạm vi phê duyệt của từng chức danh. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-20. Xem định mức thẩm quyền (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Chức danh → Tab Thẩm quyền]) --> B[Hiển thị định mức:\nLoại VB được duyệt\nHạn mức giá trị\nPhạm vi đơn vị]
    B --> C{Admin?}
    C -- Có --> D[Nhấn Sửa → cập nhật định mức\nLưu → áp dụng ngay]
    C -- Không --> E([Chỉ đọc])
    EndFlow_s2hlr424([Kết thúc luồng])
    D --> EndFlow_s2hlr424
```

---

### CN-21. Xem danh sách vai trò

Mục tiêu: Tra cứu các nhóm quyền hiện có.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-21. Xem danh sách vai trò | Tra cứu các nhóm quyền hiện có. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-21. Xem danh sách vai trò (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Quản trị → Vai trò]) --> B[Danh sách vai trò:\nTên · Mô tả · Số user · Quyền]
    B --> C{Chọn vai trò}
    C --> D[Xem chi tiết:\nDanh sách quyền đã bật/tắt]
    D --> E{Admin muốn\nchỉnh sửa?}
    E -- Có --> F([CN-22 · Tạo / Cập nhật vai trò\n— kết thúc minh họa luồng])
    E -- Không --> G([Chỉ đọc])
```

---

### CN-22. Tạo / Cập nhật vai trò

Mục tiêu: Định nghĩa nhóm quyền mới hoặc điều chỉnh quyền hiện có.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-22. Tạo / Cập nhật vai trò | Định nghĩa nhóm quyền mới hoặc điều chỉnh quyền hiện có. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-22. Tạo / Cập nhật vai trò (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Tạo vai trò / Sửa vai trò]) --> B[Nhập Tên và Mô tả vai trò]
    B --> C[Cấu hình quyền theo danh mục:\nQuản trị · Hồ sơ · Xử lý · Báo cáo]
    C --> D[Bật tắt từng quyền\nbằng toggle switch]
    D --> E{Validation:\nTên không để trống\nKhông trùng tên existing}
    E -- Lỗi --> F[Hiển thị lỗi]
    F --> B
    E -- Hợp lệ --> G[Lưu vai trò]
    G --> H{Đây là update\nvai trò đang có user?}
    H -- Có --> I[Thay đổi có hiệu lực\nở lần đăng nhập tiếp theo]
    H -- Không --> J([Lưu thành công])
    I --> J
```

---

### CN-23. Gán / Gỡ vai trò cho người dùng

Mục tiêu: Phân công quyền hệ thống cho từng tài khoản.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-23. Gán / Gỡ vai trò cho người dùng | Phân công quyền hệ thống cho từng tài khoản. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-23. Gán / Gỡ vai trò cho người dùng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ user → Tab Vai trò]) --> B[Hiển thị vai trò hiện có\nvà dropdown chọn thêm]
    B --> C{Thao tác}
    C -- Thêm vai trò --> D{User đã có tối đa\nvai trò cho phép?}
    D -- Vượt giới hạn --> E[Thông báo giới hạn]
    D -- Còn có thể thêm --> F[Thêm vào danh sách]
    C -- Gỡ vai trò --> G{User vẫn còn\nít nhất 1 vai trò?}
    G -- Không --> H[Từ chối: ít nhất 1 vai trò]
    G -- Có --> I[Gỡ vai trò]
    F --> J([Lưu · Có hiệu lực\nlần đăng nhập tiếp])
    I --> J
    EndFlow_eb6k7nrm([Kết thúc luồng])
    E --> EndFlow_eb6k7nrm
    H --> EndFlow_eb6k7nrm
```

---

### CN-24. Cấu hình phạm vi RLS

Mục tiêu: Xác định phạm vi dữ liệu mỗi vai trò được truy cập theo cây tổ chức.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-24. Cấu hình phạm vi RLS | Xác định phạm vi dữ liệu mỗi vai trò được truy cập theo cây tổ chức. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-24. Cấu hình phạm vi RLS (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn vai trò → Phạm vi RLS]) --> B[Chọn kiểu phạm vi]
    B --> C{Kiểu RLS}
    C -- own_only --> D[Chỉ xem dữ liệu\ndo mình tạo]
    C -- dept_only --> E[Xem trong\nđơn vị trực tiếp]
    C -- dept_and_sub --> F[Xem đơn vị + tất cả\nđơn vị con]
    C -- all --> G[Xem toàn bộ hệ thống]
    D --> H([Lưu · Áp dụng vào\nPostgreSQL RLS Policy])
    E --> H
    F --> H
    G --> H
```

---

### CN-25. Xem nhật ký thay đổi quyền

Mục tiêu: Theo dõi lịch sử thay đổi phân quyền (ai gán/gỡ quyền gì, khi nào).

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-25. Xem nhật ký thay đổi quyền | Theo dõi lịch sử thay đổi phân quyền (ai gán/gỡ quyền gì, khi nào). | Chi tiết theo luồng xử lý bên dưới. |


#### CN-25. Xem nhật ký thay đổi quyền (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Nhật ký → Lọc: Phân quyền]) --> B[Danh sách sự kiện:\nAi gán quyền gì cho ai · Khi nào]
    B --> C[Bộ lọc: Khoảng thời gian\nNgười thực hiện · Người bị tác động]
    C --> D[Kết quả: Thời gian · Admin · User\nThay đổi cụ thể · IP]
    EndFlow_u7wy057g([Kết thúc luồng])
    D --> EndFlow_u7wy057g
```

---

### CN-26. Quản lý loại văn bản

Mục tiêu: Chuẩn hóa phân loại hồ sơ và pattern số văn bản.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-26. Quản lý loại văn bản | Chuẩn hóa phân loại hồ sơ và pattern số văn bản. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-26. Quản lý loại văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Danh mục → Loại văn bản]) --> B[Danh sách: Tên · Mã · Pattern số · Luồng mặc định]
    B --> C{Thao tác}
    C -- Thêm/Sửa --> D[Nhập Tên · Mã · Pattern số văn bản\nChọn luồng mặc định]
    D --> E{Validation:\nMã unique · Pattern hợp lệ}
    E -- Lỗi --> F[Hiển thị lỗi]
    E -- Hợp lệ --> G([Lưu · Áp dụng ngay\nkhi tạo hồ sơ mới])
    C -- Vô hiệu --> H{Có hồ sơ đang dùng\nloại văn bản này?}
    H -- Có --> I[Cảnh báo: Loại VB đang\ncó N hồ sơ đang xử lý]
    I --> J{Xác nhận?}
    J -- Có --> K([Vô hiệu loại VB])
    J -- Không --> B
    EndFlow_kpgh2y4n([Kết thúc luồng])
    F --> EndFlow_kpgh2y4n
```

---

### CN-27. Quản lý lĩnh vực văn bản

Mục tiêu: Phân loại hồ sơ theo nội dung để lọc và báo cáo.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-27. Quản lý lĩnh vực văn bản | Phân loại hồ sơ theo nội dung để lọc và báo cáo. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-27. Quản lý lĩnh vực văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Danh mục → Lĩnh vực]) --> B[Danh sách lĩnh vực\nNhân sự · Tài chính · Pháp lý · Kinh doanh...]
    B --> C{Thêm / Sửa / Vô hiệu}
    C --> D{Validation: Tên không trùng}
    D -- Hợp lệ --> E([Lưu thành công])
    D -- Lỗi --> F[Hiển thị lỗi]
    EndFlow_39lskkvr([Kết thúc luồng])
    F --> EndFlow_39lskkvr
```

---

### CN-28. Quản lý mẫu văn bản (Template)

Mục tiêu: Cung cấp bản mẫu chuẩn để người dùng tạo hồ sơ đúng định dạng.

Người dùng: Admin (quản lý) · Tất cả (sử dụng khi tạo hồ sơ).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-28. Quản lý mẫu văn bản (Template) | Cung cấp bản mẫu chuẩn để người dùng tạo hồ sơ đúng định dạng. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-28. Quản lý mẫu văn bản (Template) (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Admin: Tạo template mới]) --> B[Nhập tên · Chọn loại VB\nTải lên tệp DOCX hoặc PDF mẫu\nNhập hướng dẫn sử dụng]
    B --> C[Publish template]
    C --> D([Template xuất hiện\ntrong danh sách chọn khi tạo hồ sơ])
    D --> E([Người dùng: Tạo hồ sơ mới])
    E --> F[Chọn Dùng mẫu có sẵn\nChọn template phù hợp]
    F --> G[Tải template về\nĐiền nội dung\nTải lên lại làm PDF bản chính]
    EndFlow_jv6j7hyw([Kết thúc luồng])
    G --> EndFlow_jv6j7hyw
```

---

### CN-29. Cấu hình pattern số văn bản

Mục tiêu: Tự động sinh số văn bản khi ban hành theo quy tắc cấu hình.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-29. Cấu hình pattern số văn bản | Tự động sinh số văn bản khi ban hành theo quy tắc cấu hình. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-29. Cấu hình pattern số văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn loại VB → Cấu hình số]) --> B[Nhập pattern sử dụng biến:\nSEQ-Nd · YEAR · MONTH · DEPT]
    B --> C[Preview ví dụ kết quả\nvd: 001/BATECO/2026/CV]
    C --> D{Pattern hợp lệ?}
    D -- Không --> E[Thông báo lỗi cú pháp]
    D -- Có --> F[Lưu · Cấu hình Reset counter:\nTự reset về 1 đầu mỗi năm]
    F --> G([Áp dụng cho hồ sơ\nmới ban hành])
    EndFlow_7a17cr87([Kết thúc luồng])
    E --> EndFlow_7a17cr87
```

---

### CN-30. Quản lý nhà cung cấp CA

Mục tiêu: Cấu hình kết nối đến dịch vụ CA để thực hiện ký số.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-30. Quản lý nhà cung cấp CA | Cấu hình kết nối đến dịch vụ CA để thực hiện ký số. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-30. Quản lý nhà cung cấp CA (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Danh mục → Nhà cung cấp CA]) --> B[Danh sách: VNPT · Viettel · FPT · BKAV · MISA]
    B --> C[Chọn CA → Cấu hình:\nEndpoint URL · API key · Timeout]
    C --> D[Nhấn Test kết nối]
    D --> E{CA phản hồi\ntrong thời gian timeout?}
    E -- Không --> F[Hiển thị lỗi kết nối\nKiểm tra URL / API key]
    E -- Có --> G[Thông báo: Kết nối thành công]
    G --> H[Lưu cấu hình · Bật trạng thái]
    H --> I([CA sẵn sàng sử dụng\ncho ký số])
    EndFlow_ueom7l0r([Kết thúc luồng])
    F --> EndFlow_ueom7l0r
```

---

### CN-31. Cấu hình email và SMS

Mục tiêu: Thiết lập kênh gửi thông báo email và SMS.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-31. Cấu hình email và SMS | Thiết lập kênh gửi thông báo email và SMS. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-31. Cấu hình email và SMS (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Cài đặt → Email SMTP]) --> B[Nhập: Host · Port · Username · MK\nTên người gửi · Template HTML]
    B --> C[Gửi email test]
    C --> D{Email test\nthành công?}
    D -- Không --> E[Hiển thị lỗi SMTP]
    D -- Có --> F[Lưu cấu hình SMTP]
    G([Cài đặt → SMS Gateway]) --> H[Chọn provider: eSMS / SpeedSMS / Twilio\nNhập API key · Sender ID]
    H --> I[Gửi SMS test]
    I --> J{SMS test OK?}
    J -- Không --> K[Lỗi gateway]
    J -- Có --> L[Lưu cấu hình SMS]
    EndFlow_jpyy9kb1([Kết thúc luồng])
    E --> EndFlow_jpyy9kb1
    F --> EndFlow_jpyy9kb1
    K --> EndFlow_jpyy9kb1
    L --> EndFlow_jpyy9kb1
```

---

### CN-32. Xem danh sách luồng

Mục tiêu: Tra cứu tất cả workflow đang cấu hình trong hệ thống.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-32. Xem danh sách luồng | Tra cứu tất cả workflow đang cấu hình trong hệ thống. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-32. Xem danh sách luồng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Quản trị → Cấu hình luồng]) --> B[Danh sách luồng:\nTên · Loại VB · Số bước · Số hồ sơ đã dùng · Trạng thái]
    B --> C{"Tương tác — chọn đúng 1 hành động\nkhông chạy song song"}
    C -- Chọn luồng --> D[Xem chi tiết cấu hình\ncác bước]
    C -- Sửa --> E([CN-33 · Tạo / Cập nhật cấu hình luồng\n— kết thúc minh họa luồng])
    C -- Nhân bản --> F[Tạo bản sao\nĐổi tên, chỉnh sửa độc lập]
    C -- Tạo mới --> G([CN-33 · Tạo / Cập nhật cấu hình luồng\n— kết thúc minh họa luồng])
    EndFlow_ztpbq9m6([Kết thúc luồng])
    D --> EndFlow_ztpbq9m6
    F --> EndFlow_ztpbq9m6
```

---

### CN-33. Tạo / Cập nhật cấu hình luồng

Mục tiêu: Định nghĩa workflow với đầy đủ bước, người xử lý và SLA.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-33. Tạo / Cập nhật cấu hình luồng | Định nghĩa workflow với đầy đủ bước, người xử lý và SLA. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-33. Tạo / Cập nhật cấu hình luồng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Tạo luồng mới / Sửa luồng]) --> B[Nhập tên · Chọn loại VB áp dụng]
    B --> C[Thêm ít nhất 2 bước]
    C --> D{Với mỗi bước}
    D --> E[Chọn loại hành động:\nreview / approve / sign / publish]
    E --> F[Cấu hình SLA: N giờ]
    F --> G[Cấu hình kiểu phân công]
    G --> H{"Kiểu phân công — chọn đúng 1\nmỗi bước chỉ một kiểu"}
    H -- fixed_user --> I[Chọn cụ thể 1 người]
    H -- fixed_role --> J[Chọn vai trò cụ thể]
    H -- position_level --> K[Nhập level tối thiểu\nvd: người thụ lý phải ≥ Lv4]
    H -- sender_dept_head --> L[Tự động = Trưởng đơn vị\ncủa người trình ký]
    I & J & K & L --> M{Thêm bước nữa?}
    M -- Có --> C
    M -- Không --> N{Validation:\n≥ 1 bước sign\n≥ 1 bước publish\nSLA > 0 cho mọi bước}
    N -- Lỗi --> O[Hiển thị lỗi cụ thể]
    O --> C
    N -- Hợp lệ --> P[Lưu luồng với status = active]
    P --> Q([Luồng sẵn sàng sử dụng\nkhi tạo hồ sơ])
    Q --> EndFlow_1l6f9vp5([Kết thúc luồng])
```

---

### CN-34. Vô hiệu hóa luồng

Mục tiêu: Ngừng sử dụng một luồng đã lỗi thời.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-34. Vô hiệu hóa luồng | Ngừng sử dụng một luồng đã lỗi thời. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-34. Vô hiệu hóa luồng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn luồng → Vô hiệu]) --> B{Có hồ sơ đang trong\nluồng này?}
    B -- Có --> C[Cảnh báo: N hồ sơ đang xử lý\nKhông thể vô hiệu]
    B -- Không --> D[Xác nhận vô hiệu]
    D --> E[Đặt status = inactive]
    E --> F([Luồng ẩn khỏi danh sách\nchọn khi tạo hồ sơ])
    EndFlow_jnixic1k([Kết thúc luồng])
    C --> EndFlow_jnixic1k
```

---

### CN-35. Xem lịch sử thay đổi luồng

Mục tiêu: Theo dõi lịch sử thay đổi cấu hình luồng (ai sửa gì, khi nào).

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-35. Xem lịch sử thay đổi luồng | Theo dõi lịch sử thay đổi cấu hình luồng. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-35. Xem lịch sử thay đổi luồng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn luồng → Lịch sử]) --> B[Danh sách phiên bản:\nPhiên bản · Ngày sửa · Người sửa · Hành động]
    B --> C[Chọn phiên bản cũ → Xem diff]
    C --> D[Hiển thị thay đổi từng bước:\nGiá trị cũ ↔ Giá trị mới]
    EndFlow_tpdnenux([Kết thúc luồng])
    D --> EndFlow_tpdnenux
```

---

### CN-36. Nhân bản luồng

Mục tiêu: Tạo nhanh luồng mới từ luồng đã có.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-36. Nhân bản luồng | Tạo nhanh luồng mới từ luồng đã có. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-36. Nhân bản luồng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn luồng → Nhân bản]) --> B[Tạo bản sao hoàn chỉnh\nvới tên: Tên gốc - Bản sao]
    B --> C[Mở form chỉnh sửa\ntrên bản sao]
    C --> D[Sửa theo nhu cầu]
    D --> E([Lưu · Bản sao độc lập\nvới luồng gốc])
```

---

### CN-37. Kiểm tra khả năng phân công bước

Mục tiêu: Trước khi trình ký, kiểm tra xem có đủ người đáp ứng mỗi bước.

Người dùng: Hệ thống (tự động khi user chọn luồng).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-37. Kiểm tra khả năng phân công bước | Trước khi trình ký, kiểm tra xem có đủ người đáp ứng mỗi bước. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-37. Kiểm tra khả năng phân công bước (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([User chọn luồng\nvà nhấn Trình ký]) --> B[Hệ thống duyệt từng bước]
    B --> C{Với mỗi bước}
    C -- fixed_user --> D{User đó đang\nactive?}
    D -- Không --> E[Cảnh báo:\nNgười thụ lý bước N không khả dụng]
    D -- Có --> F[OK]
    C -- position_level --> G{Có người dùng nào\ntrong đơn vị ≥ level yêu cầu?}
    G -- Không --> H[Cảnh báo:\nKhông tìm được người thụ lý phù hợp]
    G -- Có --> F
    E & H --> I{Cho phép tiếp\nhay dừng?}
    I -- Dừng --> J([Hủy trình ký · Hiển thị lỗi])
    I -- Cảnh báo nhưng cho qua --> K([Tiến hành trình ký])
    F --> K
    J --> EndFlow_to1ub3vn([Kết thúc luồng])
    K --> EndFlow_to1ub3vn
```

---

### CN-38. Tạo hồ sơ mới

Mục tiêu: Khởi tạo hồ sơ văn bản — đây là bước đầu tiên của mọi luồng xử lý.

Người dùng: Nhân viên · Văn thư.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-38. Tạo hồ sơ mới | Khởi tạo hồ sơ văn bản — đây là bước đầu tiên của mọi luồng xử lý. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-38. Tạo hồ sơ mới (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Tạo hồ sơ mới]) --> B[Điền thông tin:\nTiêu đề · Loại VB · Lĩnh vực\nƯu tiên · Độ mật · Đối tác · Ghi chú]
    B --> C[Tải lên tệp PDF bản chính\nbắt buộc]
    C --> D{Validation tệp PDF:\nDịnh dạng .pdf · Kích thước ≤ 50MB\nChưa có chữ ký số nhúng}
    D -- Lỗi --> E[Hiển thị lỗi cụ thể]
    D -- Hợp lệ --> F[Tải lên tệp đính kèm bổ sung\ntuỳ chọn, tối đa 10 tệp]
    F --> G[Chọn luồng xử lý\nbắt buộc]
    G --> H{Validation tổng thể\nMọi trường bắt buộc}
    H -- Lỗi --> I[Highlight trường lỗi]
    H -- Hợp lệ --> J{Hành động}
    J -- Lưu nháp --> K[Lưu status = draft\nChưa khởi động luồng]
    J -- Trình ký ngay --> L([CN-41 · Trình ký hồ sơ\n— kết thúc minh họa luồng])
    EndFlow_aclub116([Kết thúc luồng])
    E --> EndFlow_aclub116
    I --> EndFlow_aclub116
    K --> EndFlow_aclub116
```

---

### CN-39. Lưu nháp hồ sơ

Mục tiêu: Lưu hồ sơ chưa hoàn chỉnh để tiếp tục sau.

Người dùng: Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-39. Lưu nháp hồ sơ | Lưu hồ sơ chưa hoàn chỉnh để tiếp tục sau. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-39. Lưu nháp hồ sơ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Lưu nháp\nhoặc Ctrl+S]) --> B{Có tiêu đề không?}
    B -- Không --> C[Thông báo:\nNhập tiêu đề tối thiểu]
    B -- Có --> D[Lưu status = draft\nVới toàn bộ thông tin đã nhập]
    D --> E([Hiển thị thông báo\nLưu nháp thành công])
    E --> F[Tự động lưu lại\nmỗi 60 giây]
    EndFlow_5ug2jzo5([Kết thúc luồng])
    C --> EndFlow_5ug2jzo5
    F --> EndFlow_5ug2jzo5
```

---

### CN-40. Chỉnh sửa hồ sơ nháp

Mục tiêu: Tiếp tục chỉnh sửa hồ sơ chưa trình ký.

Người dùng: Người tạo hồ sơ (chỉ status = draft).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-40. Chỉnh sửa hồ sơ nháp | Tiếp tục chỉnh sửa hồ sơ chưa trình ký. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-40. Chỉnh sửa hồ sơ nháp (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Hồ sơ của tôi → Nháp]) --> B[Chọn hồ sơ draft\nNhấn Tiếp tục soạn]
    B --> C{Hồ sơ có status = draft\nvà mình là người tạo?}
    C -- Không --> D[Từ chối truy cập]
    C -- Đúng --> E[Mở form chỉnh sửa\nvới dữ liệu hiện tại]
    E --> F[Thay đổi bất kỳ trường nào\nKể cả tệp PDF]
    F --> G{Lưu nháp / Trình ký}
    G -- Lưu nháp --> H([Cập nhật draft])
    G -- Trình ký --> I([CN-41 · Trình ký hồ sơ\n— kết thúc minh họa luồng])
    EndFlow_ymks2ork([Kết thúc luồng])
    D --> EndFlow_ymks2ork
```

---

### CN-41. Trình ký hồ sơ

Mục tiêu: Khởi động luồng xử lý, hệ thống phân công người xử lý bước đầu tiên.

Người dùng: Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-41. Trình ký hồ sơ | Khởi động luồng xử lý, hệ thống phân công người xử lý bước đầu tiên. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-41. Trình ký hồ sơ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Trình ký]) --> B[Xác nhận hành động]
    B --> C[Hệ thống thực hiện CN-37 · Kiểm tra khả năng phân công bước:\nKiểm tra khả năng phân công]
    C --> D{Tất cả bước có\nngười xử lý?}
    D -- Không --> E[Thông báo lỗi cụ thể]
    D -- Có --> F[Chuyển status = processing]
    F --> G[Tạo step instance\nBước 1 · Gán người thụ lý · Đặt SLA deadline]
    G --> H[Gửi thông báo: email + in-app + push\ncho người xử lý bước 1]
    H --> I[Ghi audit log: trình ký\nVới snapshot luồng tại thời điểm đó]
    I --> J([Hồ sơ vào trạng thái\nĐang xử lý])
    EndFlow_4qsr25f5([Kết thúc luồng])
    E --> EndFlow_4qsr25f5
```

---

### CN-42. Thu hồi hồ sơ đang xử lý

Mục tiêu: Người tạo rút hồ sơ về khi cần sửa, trước khi có bước nào được xử lý.

Người dùng: Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-42. Thu hồi hồ sơ đang xử lý | Người tạo rút hồ sơ về khi cần sửa, trước khi có bước nào được xử lý. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-42. Thu hồi hồ sơ đang xử lý (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Hồ sơ đang processing]) --> B{Có bước nào\nđã được xử lý chưa?}
    B -- Đã có bước được xử lý --> C[Không cho thu hồi\nHiển thị hướng dẫn: Trả lại qua luồng]
    B -- Chưa bước nào xử lý --> D[Nhấn Thu hồi\nNhập lý do bắt buộc]
    D --> E[Xác nhận thu hồi]
    E --> F[Hủy tất cả step instances chưa xử lý]
    F --> G[Chuyển status = draft]
    G --> H[Thông báo cho người\nthụ lý bước 1 đang chờ]
    H --> I([Hồ sơ trở về nháp\nCó thể chỉnh sửa lại])
    EndFlow_r3vlaare([Kết thúc luồng])
    C --> EndFlow_r3vlaare
```

---

### CN-43. Xem danh sách hồ sơ của tôi

Mục tiêu: Theo dõi tất cả hồ sơ do mình tạo và trạng thái hiện tại.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-43. Xem danh sách hồ sơ của tôi | Theo dõi tất cả hồ sơ do mình tạo và trạng thái hiện tại. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-43. Xem danh sách hồ sơ của tôi (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Hồ sơ của tôi]) --> B[Danh sách: Nháp · Đang xử lý\nĐã ban hành · Bị trả lại]
    B --> C{Dùng tab / filter}
    C -- Tab Nháp --> D[Hồ sơ status = draft\nNút: Tiếp tục soạn / Xóa]
    C -- Tab Đang xử lý --> E[Hiển thị bước hiện tại\nAi đang giữ · Còn bao lâu deadline]
    C -- Tab Bị trả lại --> F[Xem nhận xét trả lại\nNút: Sửa và trình lại]
    C -- Tab Đã ban hành --> G[Xem + tải PDF bản chính đã ký]
    EndFlow_dy5pbk1f([Kết thúc luồng])
    D --> EndFlow_dy5pbk1f
    E --> EndFlow_dy5pbk1f
    F --> EndFlow_dy5pbk1f
    G --> EndFlow_dy5pbk1f
```

---

### CN-44. Xóa hồ sơ nháp

Mục tiêu: Dọn dẹp hồ sơ nháp không còn cần thiết.

Người dùng: Người tạo hồ sơ (chỉ status = draft).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-44. Xóa hồ sơ nháp | Dọn dẹp hồ sơ nháp không còn cần thiết. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-44. Xóa hồ sơ nháp (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn hồ sơ nháp → Xóa]) --> B{Status = draft\nvà là người tạo?}
    B -- Không --> C[Từ chối]
    B -- Đúng --> D[Hộp thoại xác nhận\nXóa vĩnh viễn, không khôi phục được]
    D --> E[Xóa hồ sơ và\ntệp đính kèm]
    E --> F([Thành công])
    EndFlow_xl3on0rv([Kết thúc luồng])
    C --> EndFlow_xl3on0rv
```

---

### CN-45. Trình ký lại sau khi bị trả lại

Mục tiêu: Chỉnh sửa và gửi lại hồ sơ đã bị từ chối ở một bước nào đó.

Người dùng: Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-45. Trình ký lại sau khi bị trả lại | Chỉnh sửa và gửi lại hồ sơ đã bị từ chối ở một bước nào đó. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-45. Trình ký lại sau khi bị trả lại (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Hồ sơ bị trả lại\nstatus = returned]) --> B[Xem nhận xét của\nngười trả lại]
    B --> C[Chỉnh sửa hồ sơ\nvà/hoặc thay tệp PDF]
    C --> D{Có thể thay đổi\nluồng xử lý không?}
    D -- Có --> E[Cho phép chọn lại luồng\nnếu Admin bật tính năng này]
    D -- Không --> F[Giữ nguyên luồng]
    E & F --> G[Nhấn Trình ký lại]
    G --> H[Luồng restart từ đầu\nBước 1 · Gán người mới · SLA mới]
    H --> I([Thông báo cho\nngười xử lý bước 1])
    I --> EndFlow_k2hf2ss6([Kết thúc luồng])
```

---

### CN-46. Xem toàn bộ timeline xử lý

Mục tiêu: Theo dõi lịch sử xử lý chi tiết từng bước của hồ sơ.

Người dùng: Tất cả có quyền xem hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-46. Xem toàn bộ timeline xử lý | Theo dõi lịch sử xử lý chi tiết từng bước của hồ sơ. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-46. Xem toàn bộ timeline xử lý (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở chi tiết hồ sơ\nTab Timeline]) --> B[Hiển thị từng bước:\nSố thứ tự · Tên bước · Người xử lý\nHành động · Thời gian · Nhận xét]
    B --> C{Xem chi tiết bước}
    C -- Bước đã hoàn thành --> D[Xem: Thời gian thực hiện\nNhận xét · Chữ ký nếu có]
    C -- Bước đang xử lý --> E[Xem: Người đang giữ\nSLA còn lại]
    C -- Bước chưa đến lượt --> F[Hiển thị: Pending\nThông tin người thụ lý dự kiến]
    EndFlow_l8re9kzy([Kết thúc luồng])
    D --> EndFlow_l8re9kzy
    E --> EndFlow_l8re9kzy
    F --> EndFlow_l8re9kzy
```

---

### CN-47. Xem danh sách cần xử lý

Mục tiêu: Tổng hợp tất cả hồ sơ đang chờ hành động từ người dùng hiện tại.

Người dùng: Người thụ lý bước trong luồng.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-47. Xem danh sách cần xử lý | Tổng hợp tất cả hồ sơ đang chờ hành động từ người dùng hiện tại. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-47. Xem danh sách cần xử lý (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Cần xử lý]) --> B[Hệ thống query:\nTất cả step instance đang assigned = user_id\nvà status = pending]
    B --> C[Hiển thị danh sách với:\nTiêu đề · Loại VB · Bước hiện tại · Người trình\nDeadline · Thời gian còn lại]
    C --> D{Phân nhóm theo\ntình trạng thời hạn}
    D -- Quá hạn --> E[Đánh dấu đỏ\nSắp xếp lên đầu]
    D -- Còn < 4h --> F[Đánh dấu cam]
    D -- Còn hạn --> G[Hiển thị bình thường]
    E & F & G --> H{Chọn hồ sơ}
    H --> I[Mở chi tiết hồ sơ]
    I --> EndFlow_vvjw07zm([Kết thúc luồng])
```

---

### CN-48. Phê duyệt / Xét duyệt bước

Mục tiêu: Xem xét nội dung hồ sơ và quyết định cho qua hay trả lại.

Người dùng: Người được phân công bước approve / review.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-48. Phê duyệt / Xét duyệt bước | Xem xét nội dung hồ sơ và quyết định cho qua hay trả lại. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-48. Phê duyệt / Xét duyệt bước (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ cần xử lý]) --> B[Đọc thông tin hồ sơ\nXem PDF bản chính]
    B --> C[Đọc các nhận xét\ntừ bước trước nếu có]
    C --> D{Quyết định}
    D -- Đồng ý / Phê duyệt --> E[Nhập nhận xét tuỳ chọn]
    E --> F[Gọi API /steps/:id/approve]
    F --> G[Đánh dấu bước này hoàn thành]
    G --> H[Tạo step instance bước tiếp theo\nGán người xử lý · Đặt SLA mới]
    H --> I[Thông báo người xử lý bước sau]
    I --> J([Hồ sơ tiến sang bước tiếp])
    D -- Trả lại --> K[Nhập lý do trả lại bắt buộc]
    K --> L[Gọi API /steps/:id/reject]
    L --> M[Hủy tất cả step instance\nchưa xử lý phía sau]
    M --> N[Chuyển status hồ sơ = returned]
    N --> O([Thông báo người tạo\nvới nhận xét trả lại])
```

---

### CN-49. Giao lại bước cho người khác

Mục tiêu: Chuyển bước đang giữ cho người khác khi cần thiết.

Người dùng: Người đang được giao bước.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-49. Giao lại bước cho người khác | Chuyển bước đang giữ cho người khác khi cần thiết. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-49. Giao lại bước cho người khác (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Giao lại]) --> B{Luồng có cho phép\ngiao lại không?}
    B -- Không --> C[Nút ẩn / Thông báo không cho phép]
    B -- Có --> D[Chọn người nhận bàn giao]
    D --> E{Người nhận có\ntồn tại và active?}
    E -- Không --> F[Lỗi: Tài khoản không hợp lệ]
    E -- Có --> G[Nhập lý do giao lại\nbắt buộc]
    G --> H[Cập nhật step instance:\nassigned_to = người mới]
    H --> I[Thông báo cho người nhận]
    I --> J[Ghi nhật ký: ai giao lại cho ai · lý do]
    J --> K([Bước chuyển sang\nngười mới])
    EndFlow_1c7br9ps([Kết thúc luồng])
    C --> EndFlow_1c7br9ps
    F --> EndFlow_1c7br9ps
```

---

### CN-50. Yêu cầu bổ sung hồ sơ

Mục tiêu: Yêu cầu người trình ký bổ sung thông tin thiếu mà không trả lại hồ sơ.

Người dùng: Người thụ lý bước.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-50. Yêu cầu bổ sung hồ sơ | Yêu cầu người trình ký bổ sung thông tin thiếu mà không trả lại hồ sơ. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-50. Yêu cầu bổ sung hồ sơ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhấn Yêu cầu bổ sung]) --> B[Nhập nội dung yêu cầu cụ thể\nbắt buộc, tối thiểu 20 ký tự]
    B --> C[Tạo sub-task trên hồ sơ\nvới nội dung yêu cầu]
    C --> D[Thông báo người tạo hồ sơ\nvới chi tiết yêu cầu]
    D --> E([Hồ sơ chuyển trạng thái\nChờ bổ sung\nDeadline bước TẠM DỪNG])
    E --> F([Người tạo bổ sung tài liệu\nrồi phản hồi])
    F --> G([Hồ sơ quay lại người\nthụ lý để tiếp tục xử lý])
```

---

### CN-51. Tra cứu lịch sử xử lý bước

Mục tiêu: Xem lại toàn bộ hành động đã thực hiện tại một bước cụ thể.

Người dùng: Tất cả có quyền xem hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-51. Tra cứu lịch sử xử lý bước | Xem lại toàn bộ hành động đã thực hiện tại một bước cụ thể. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-51. Tra cứu lịch sử xử lý bước (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn bước trong timeline]) --> B[Xem chi tiết:\nNgười xử lý ban đầu · Người thực sự xử lý\nThời gian nhận · Thời gian xử lý\nHành động · Nhận xét]
    B --> C{Có giao lại?}
    C -- Có --> D[Hiển thị chuỗi giao lại:\nAi → ai → ai với lý do]
    C -- Không --> E([Hiển thị thông tin đơn])
    EndFlow_32av8aqk([Kết thúc luồng])
    D --> EndFlow_32av8aqk
```

---

### CN-52. Xem hồ sơ do bước mình đang giữ

Mục tiêu: Kiểm tra PDF và tài liệu đính kèm trước khi quyết định.

Người dùng: Người được giao bước.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-52. Xem hồ sơ do bước mình đang giữ | Kiểm tra PDF và tài liệu đính kèm trước khi quyết định. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-52. Xem hồ sơ do bước mình đang giữ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ trong danh sách CN xử lý]) --> B[Xem thông tin hồ sơ đầy đủ]
    B --> C[Mở PDF viewer online\nXem nội dung văn bản]
    C --> D[Tải xuống tệp đính kèm\nnếu cần]
    D --> E[Xem nhận xét từ các\nbước trước]
    E --> F{Đủ thông tin\nquyết định?}
    F -- Không --> G([CN-50 · Yêu cầu bổ sung hồ sơ: Yêu cầu bổ sung\n— kết thúc minh họa luồng])
    F -- Có --> H[Thực hiện hành động: CN-48 · Phê duyệt / Xét duyệt bước]
    EndFlow_cryp73uz([Kết thúc luồng])
    H --> EndFlow_cryp73uz
```

---

### CN-53. Xem hồ sơ theo SLA

Mục tiêu: Giám sát hồ sơ sắp hoặc đã quá hạn SLA.

Người dùng: Admin · Trưởng phòng.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-53. Xem hồ sơ theo SLA | Giám sát hồ sơ sắp hoặc đã quá hạn SLA. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-53. Xem hồ sơ theo SLA (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Báo cáo → Giám sát SLA]) --> B[Danh sách hồ sơ với:\nMàu đỏ = quá hạn · Cam = dưới 4 giờ\nXanh = còn hạn]
    B --> C{"Bộ lọc — chọn đúng 1 tiêu chí\nkhông gộp song song"}
    C -- Theo đơn vị --> D[Lọc hồ sơ trong đơn vị tôi]
    C -- Theo người --> E[Lọc theo người đang giữ bước]
    C -- Quá hạn --> F[Chỉ hiển thị quá hạn]
    D & E & F --> G[Xem chi tiết · Gửi nhắc nhở\nGiao lại nếu được phép]
    G --> EndFlow_786kevl7([Kết thúc luồng])
```

---

### CN-54. Kéo thả vùng chữ ký trên PDF

Mục tiêu: Người ký tự xác định vị trí hiển thị chữ ký trực quan trên PDF.

Người dùng: Người ký số (step.action = 'sign').

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-54. Kéo thả vùng chữ ký trên PDF | Người ký tự xác định vị trí hiển thị chữ ký trực quan trên PDF. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-54. Kéo thả vùng chữ ký trên PDF (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ → Nhấn Ký số]) --> B[Hệ thống load PDF trong trình xem tích hợp]
    B --> C{Đã có vị trí ký\ncấu hình sẵn trong luồng?}
    C -- Có --> D[Hiển thị vùng ký\nở vị trí mặc định]
    C -- Không --> E[Người ký kéo thả\nvùng chữ ký vào đúng vị trí mong muốn]
    D --> F[Điều chỉnh vị trí/kích thước\nnếu cần]
    E --> F
    F --> G[Lưu tọa độ:\npage · x · y · width · height]
    G --> H([Sẵn sàng thực hiện ký số CN-55 · Thực hiện ký số PDF])
```

---

### CN-55. Thực hiện ký số PDF

Mục tiêu: Nhúng chữ ký số PKI hợp lệ vào file PDF theo chuẩn PAdES.

Người dùng: Người ký số (có chứng thư CA hợp lệ).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-55. Thực hiện ký số PDF | Nhúng chữ ký số PKI hợp lệ vào file PDF theo chuẩn PAdES. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-55. Thực hiện ký số PDF (tiếp theo — Luồng xử lý)

Ghi chú chính sách: Chỉ hỗ trợ ký số qua API CA; không hỗ trợ tải lên ảnh chữ ký cá nhân để thay thế chữ ký số PKI.

```mermaid
flowchart TD
    A([Nhấn Ký số ngay]) --> B{Có chứng thư CA\nhợp lệ, chưa hết hạn?}
    B -- Không --> C[Từ chối: Đăng ký chứng thư\ntrước khi ký]
    B -- Có --> D{Tọa độ vùng ký\nđã xác định?}
    D -- Không --> E[Yêu cầu kéo thả\nvùng ký trước CN-54 · Kéo thả vùng chữ ký trên PDF]
    D -- Có --> F[Backend: Gọi CA API\ngửi hash của PDF]
    F --> G{CA trả về\nsignature blob?}
    G -- Lỗi CA --> H[Thông báo lỗi CA\nThử lại hoặc đổi CA]
    G -- Thành công --> I[Dùng pdf-lib nhúng chữ ký\nvào đúng tọa độ đã xác định]
    I --> J[Tạo phiên bản PDF mới\n_signed_vN.pdf]
    J --> K[Tính hash SHA-256\nphiên bản mới để xác minh]
    K --> L[Ghi nhật ký hoạt động\nKhông thể sửa xóa]
    L --> M[Chuyển bước sang tiếp theo\nnếu còn bước]
    M --> N([Ký số thành công])
    EndFlow_7axn7jhz([Kết thúc luồng])
    C --> EndFlow_7axn7jhz
    E --> EndFlow_7axn7jhz
    H --> EndFlow_7axn7jhz
```

---

### CN-56. Xác minh chữ ký số đã nhúng

Mục tiêu: Kiểm tra tính hợp lệ của các chữ ký đã được nhúng trong PDF.

Người dùng: Tất cả có quyền xem hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-56. Xác minh chữ ký số đã nhúng | Kiểm tra tính hợp lệ của các chữ ký đã được nhúng trong PDF. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-56. Xác minh chữ ký số đã nhúng (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở PDF → Nhấn Xác minh chữ ký]) --> B[Hệ thống đọc chứng thư\ntrong PDF]
    B --> C[Gọi CA API\nxác minh trạng thái]
    C --> D{"Kết quả CA — đúng 1 trong 4 case\nloại trừ lẫn nhau"}
    D -- Hợp lệ · Chưa hết hạn · Không bị thu hồi --> E[Hiển thị thông tin ký:\nNgười ký · CA · Thời gian · Trạng thái]
    D -- Hết hạn --> F[Cảnh báo: Chứng thư đã hết hạn\nVăn bản vẫn được chấp nhận\nnếu ký trước khi hết hạn]
    D -- Bị thu hồi --> G[Cảnh báo nghiêm trọng:\nChứng thư bị thu hồi]
    D -- PDF bị sửa sau ký --> H[Chữ ký KHÔNG HỢP LỆ\nNội dung đã bị thay đổi]
    EndFlow_kpih94ie([Kết thúc luồng])
    E --> EndFlow_kpih94ie
    F --> EndFlow_kpih94ie
    G --> EndFlow_kpih94ie
    H --> EndFlow_kpih94ie
```

---

### CN-57. Xem lịch sử các phiên bản PDF

Mục tiêu: Theo dõi phiên bản PDF qua từng lần ký.

Người dùng: Tất cả có quyền xem.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-57. Xem lịch sử các phiên bản PDF | Theo dõi phiên bản PDF qua từng lần ký. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-57. Xem lịch sử các phiên bản PDF (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chi tiết hồ sơ → Lịch sử phiên bản]) --> B[Danh sách phiên bản:\nvN: Ngày · Sự kiện · Hash SHA-256]
    B --> C{Chọn phiên bản}
    C -- Xem --> D[Mở PDF viewer tương ứng]
    C -- So sánh --> E[So sánh 2 phiên bản\nHighlight vùng khác nhau]
    C -- Tải về --> F[Download PDF phiên bản cụ thể]
    EndFlow_p6omc9wf([Kết thúc luồng])
    D --> EndFlow_p6omc9wf
    E --> EndFlow_p6omc9wf
    F --> EndFlow_p6omc9wf
```

---

### CN-58. Ký số từ app di động

Mục tiêu: Thực hiện ký số trên điện thoại khi không dùng máy tính.

Người dùng: Người ký số (có app).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-58. Ký số từ app di động | Thực hiện ký số trên điện thoại khi không dùng máy tính. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-58. Ký số từ app di động (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhận push notification\nCó hồ sơ cần ký]) --> B[Mở app · Vào Cần ký số]
    B --> C[Xem PDF trên mobile\nthu nhỏ vừa màn hình]
    C --> D[Vùng ký đã được xác định\ntự động bởi cấu hình luồng]
    D --> E{Xác nhận ký?}
    E -- Không --> F([Bỏ qua\nSẽ nhắc lại sau])
    E -- Có --> G[Xác thực sinh trắc học\nVân tay / Face ID]
    G --> H{Xác thực thành công?}
    H -- Không --> I[Từ chối · Yêu cầu\nthử lại hoặc nhập mã PIN]
    H -- Có --> J[Gọi API ký số\nTương tự CN-55 · Thực hiện ký số PDF nhưng trigger từ mobile]
    J --> K([Ký thành công\nNotification xác nhận])
    EndFlow_c97jf6iy([Kết thúc luồng])
    F --> EndFlow_c97jf6iy
    I --> EndFlow_c97jf6iy
    K --> EndFlow_c97jf6iy
```

---

### CN-59. Ban hành văn bản

Mục tiêu: Hoàn thành luồng, cấp số văn bản chính thức và lưu vào kho.

Người dùng: Văn thư (bước publish).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-59. Ban hành văn bản | Hoàn thành luồng, cấp số văn bản chính thức và lưu vào kho. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-59. Ban hành văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Hồ sơ đến bước publish]) --> B[Văn thư mở hồ sơ\nKiểm tra PDF đã ký đầy đủ]
    B --> C[Kiểm tra thông tin ban hành:\nNgày ban hành · Hiệu lực · Nơi nhận]
    C --> D[Hệ thống tự động sinh\nsố văn bản theo pattern]
    D --> E[Preview số văn bản\nvd: 001/BATECO/2026/HDKT]
    E --> F{Văn thư xác nhận\nban hành?}
    F -- Không --> G[Sửa trước khi ban hành]
    F -- Đúng → Ban hành --> H[Nhúng số VB và ngày\nvào metadata PDF]
    H --> I[Chuyển status = published]
    I --> J[Tạo bản lưu trữ bất biến\nbộ nhớ dài hạn]
    J --> K[Gửi thông báo: Người tạo\nvà tất cả người tham gia luồng]
    K --> L([Văn bản chính thức\nxuất hiện trong kho lưu trữ])
    EndFlow_g5xtjzmd([Kết thúc luồng])
    G --> EndFlow_g5xtjzmd
```

---

### CN-60. Gửi văn bản đến nơi nhận

Mục tiêu: Phân phát văn bản đã ban hành đến các đầu mối liên quan.

Người dùng: Văn thư.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-60. Gửi văn bản đến nơi nhận | Phân phát văn bản đã ban hành đến các đầu mối liên quan. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-60. Gửi văn bản đến nơi nhận (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Văn bản đã ban hành]) --> B[Nhấn Gửi văn bản]
    B --> C[Chọn nơi nhận:\nNội bộ đơn vị · Người dùng cụ thể\nĐối tác ngoài]
    C --> D{Phân loại nơi nhận}
    D -- Nội bộ --> E[Tạo bản sao trong inbox\ncủa đơn vị/người nhận]
    D -- Email ngoài --> F[Gửi email với PDF đính kèm\nQua SMTP]
    D -- SMS thông báo --> G[Gửi SMS qua gateway]
    E --> H[Ghi nhật ký: gửi đến đâu · khi nào]
    F --> H
    G --> H
    H --> I([Hoàn tất phân phát])
    I --> EndFlow_b9de8hqv([Kết thúc luồng])
```

---

### CN-61. Thu hồi văn bản đã ban hành

Mục tiêu: Hủy hiệu lực văn bản sai hoặc cần thay thế.

Người dùng: Admin · Giám đốc.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-61. Thu hồi văn bản đã ban hành | Hủy hiệu lực văn bản sai hoặc cần thay thế. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-61. Thu hồi văn bản đã ban hành (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn văn bản đã ban hành → Thu hồi]) --> B[Nhập lý do thu hồi\nbắt buộc]
    B --> C[Chọn văn bản thay thế\ntuỳ chọn]
    C --> D[Xác nhận thu hồi]
    D --> E[Đổi status = recalled]
    E --> F[Đánh dấu THU HỒI\nvào metadata PDF]
    F --> G[Thông báo đến tất cả\nnơi đã nhận văn bản]
    G --> H[Ghi nhật ký hoạt động\nKhông thể xóa lịch sử]
    H --> I([Văn bản vẫn xem được\nnhưng có nhãn THU HỒI rõ ràng])
```

---

### CN-62. Xem trạng thái phân phát

Mục tiêu: Kiểm tra văn bản đã đến tay người nhận chưa.

Người dùng: Văn thư · Người tạo.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-62. Xem trạng thái phân phát | Kiểm tra văn bản đã đến tay người nhận chưa. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-62. Xem trạng thái phân phát (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Văn bản đã ban hành → Tab Phân phát]) --> B[Danh sách nơi nhận:\nTrạng thái: Đã gửi · Đã xem · Lỗi gửi]
    B --> C{Có lỗi gửi?}
    C -- Có --> D[Gửi lại]
    D --> E{Thành công?}
    E -- Có --> F([Cập nhật trạng thái: Đã gửi])
    E -- Không --> G[Thông báo lỗi · Kiểm tra email/gateway]
    C -- Không --> H([Đang phân phát đúng])
    EndFlow_8hm1jnvq([Kết thúc luồng])
    G --> EndFlow_8hm1jnvq
```

---

### CN-63. Tra cứu văn bản đã ban hành

Mục tiêu: Tìm kiếm văn bản trong kho theo nhiều tiêu chí.

Người dùng: Tất cả (phạm vi kết quả theo RLS).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-63. Tra cứu văn bản đã ban hành | Tìm kiếm văn bản trong kho theo nhiều tiêu chí. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-63. Tra cứu văn bản đã ban hành (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Kho lưu trữ]) --> B[Nhập từ khoá và/hoặc chọn bộ lọc:\nLoại VB · Đơn vị · Ngày · Trạng thái]
    B --> C[Query database với\nRLS filter theo user]
    C --> D[Hiển thị kết quả phân trang\n20 bản ghi/trang]
    D --> E{Tương tác}
    E -- Xem chi tiết --> F[Mở hồ sơ đầy đủ]
    E -- Tải PDF --> G{Đã ký và published?}
    G -- Có --> H[Tải PDF bản chính\nGhi nhật ký tải xuống]
    G -- Không --> I[Từ chối: chỉ tải bản đã ban hành]
    E -- Xuất Excel --> J[Xuất danh sách kết quả\nra file .xlsx]
    EndFlow_i38zxokq([Kết thúc luồng])
    F --> EndFlow_i38zxokq
    H --> EndFlow_i38zxokq
    I --> EndFlow_i38zxokq
    J --> EndFlow_i38zxokq
```

---

### CN-64. Tra cứu văn bản qua AI Chat

Mục tiêu: Hỗ trợ người dùng **tìm nhanh văn bản đã ban hành** và nhận **câu trả lời ngắn** dựa trên danh sách tìm được (không thay thế tra cứu nâng cao trên màn Lưu trữ).

Người dùng: Tất cả (trong phạm vi quyền xem văn bản).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-64. Tra cứu văn bản qua AI Chat | Hỗ trợ người dùng **tìm nhanh văn bản đã ban hành** và nhận **câu trả lời ngắn** dựa trên danh sách tìm được (không thay thế tra cứu nâng cao trên màn Lưu trữ). | Chi tiết theo luồng xử lý bên dưới. |


#### CN-64. Tra cứu văn bản qua AI Chat (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở AI Chat, nhập câu hỏi / từ khóa]) --> B[Truy vấn DB: văn bản published\ntitle hoặc số VB chứa chuỗi nhập]
    B --> C{"Có nhánh xử lý đặc biệt?\nIntent · hướng dẫn · tra cứu syntax · v.v."}
    C -- Có --> R[Trả lời theo luồng cố định\nhoặc tra danh sách theo code]
    C -- Không --> D{"Đã cấu hình\nOPENROUTER_API_KEY?"}
    D -- Không --> E[Thông báo AI chưa cấu hình\n+ danh sách văn bản khớp nếu có]
    D -- Có --> F[Gửi câu hỏi + danh sách gợn ý\nđến LLM OpenRouter]
    F --> G([Hiển thị câu trả lời ngắn\nvà thẻ văn bản liên quan])
    R --> Z([Kết thúc])
    E --> Z
    G --> Z
```

---

### CN-65. Xem chi tiết văn bản lưu trữ

Mục tiêu: Xem đầy đủ thông tin và PDF của văn bản đã ban hành.

Người dùng: Tất cả có quyền truy cập.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-65. Xem chi tiết văn bản lưu trữ | Xem đầy đủ thông tin và PDF của văn bản đã ban hành. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-65. Xem chi tiết văn bản lưu trữ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn văn bản trong kho]) --> B[Hiển thị: Tiêu đề · Số VB · Ngày ban hành\nLoại · Lĩnh vực · Người ký · Timeline]
    B --> C[Mở PDF viewer online\nHiển thị chứng thư số đã nhúng]
    C --> D{"Thao tác — chọn đúng 1\nkhông gộp song song"}
    D -- Tải xuống --> E[Tải PDF · Ghi nhật ký download]
    D -- Chia sẻ --> F[Tạo link chia sẻ có thời hạn]
    D -- Xác minh chữ ký --> G([CN-56 · Xác minh chữ ký số đã nhúng\n— kết thúc minh họa luồng])
    D -- Xem phiên bản --> H([CN-57 · Xem lịch sử các phiên bản PDF\n— kết thúc minh họa luồng])
    EndFlow_yaqi3zjs([Kết thúc luồng])
    E --> EndFlow_yaqi3zjs
    F --> EndFlow_yaqi3zjs
```

---

### CN-66. Chia sẻ văn bản

Mục tiêu: Gửi link xem văn bản cho người bên ngoài hệ thống.

Người dùng: Người có quyền xem văn bản.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-66. Chia sẻ văn bản | Gửi link xem văn bản cho người bên ngoài hệ thống. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-66. Chia sẻ văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chọn văn bản → Chia sẻ]) --> B{Văn bản có độ mật = Mật?}
    B -- Có --> C[Từ chối chia sẻ ra ngoài\nChỉ nội bộ mới xem được]
    B -- Không --> D[Tạo share link token\nvới thời hạn: 7 ngày / 30 ngày]
    D --> E{Có đặt mật khẩu\ncho link?}
    E -- Có --> F[Gửi link + MK riêng cho người nhận]
    E -- Không --> G[Gửi link trực tiếp]
    F --> H[Ghi nhật ký: ai chia sẻ · cho ai · hạn]
    G --> H
    H --> I([Người nhận mở link\nxem PDF online, không tải về])
    EndFlow_2t8qgqeu([Kết thúc luồng])
    C --> EndFlow_2t8qgqeu
    I --> EndFlow_2t8qgqeu
```

---

### CN-67. Đặt nhắc nhở hiệu lực văn bản

Mục tiêu: Nhắc nhở khi văn bản (hợp đồng) sắp hết hiệu lực.

Người dùng: Người tạo · Văn thư.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-67. Đặt nhắc nhở hiệu lực văn bản | Nhắc nhở khi văn bản (hợp đồng) sắp hết hiệu lực. | Mô tả nghiệp vụ “nhắc hết hiệu lực hợp đồng” có thể khác chi tiết triển khai trong code (hiện có module deadline nhắc hạn xử lý bước theo chu kỳ cron, không nhất thiết gắn trường “ngày hết hiệu lực văn bản” như sơ đồ). Sơ đồ trên thể hiện luồng UX mong muốn; cần đồng bộ với backlog nếu bổ sung field và scheduler riêng. |


#### CN-67. Đặt nhắc nhở hiệu lực văn bản (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Chi tiết VB → Nhắc nhở hiệu lực]) --> B[Nhập ngày hết hiệu lực\nvà số ngày nhắc trước]
    B --> C{Ngày hết hiệu lực > ngày hiện tại?}
    C -- Không --> D[Lỗi: Ngày không hợp lệ]
    D --> B
    C -- Có --> E[Lưu cấu hình nhắc nhở]
    E --> F[Job định kỳ kiểm tra\nví dụ mỗi 30 phút / theo cấu hình]
    F --> G{Còn N ngày\nđến hết hiệu lực?}
    G -- Đúng --> H[Gửi email + in-app notification\ncho người thiết lập]
    G -- Chưa --> F
    H --> I([Người dùng nhận cảnh báo])
    I --> J([Kết thúc luồng])
```

---

### CN-68. Nhận thông báo in-app

Mục tiêu: Hiển thị thông báo trực tiếp trong ứng dụng khi có sự kiện mới.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-68. Nhận thông báo in-app | Hiển thị thông báo trực tiếp trong ứng dụng khi có sự kiện mới. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-68. Nhận thông báo in-app (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Sự kiện xảy ra\nvd: hồ sơ đến lượt]) --> B[Backend tạo notification record\nTrong bảng notifications]
    B --> C[Gửi qua WebSocket/SSE\nđến client đang online]
    C --> D[Badge số đỏ xuất hiện\ntrên icon chuông]
    D --> E([User click chuông\nHiển thị danh sách thông báo])
    E --> F{Tương tác}
    F -- Click 1 thông báo --> G[Đánh dấu đã đọc\nNavigation đến đối tượng liên quan]
    F -- Đánh dấu tất cả đã đọc --> H[Cập nhật tất cả\nread_at = now]
    F -- Xóa --> I[Ẩn khỏi danh sách]
    EndFlow_p6s6xoff([Kết thúc luồng])
    G --> EndFlow_p6s6xoff
    H --> EndFlow_p6s6xoff
    I --> EndFlow_p6s6xoff
```

---

### CN-69. Nhận email thông báo

Mục tiêu: Gửi email đến hộp thư cá nhân cho các sự kiện quan trọng.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-69. Nhận email thông báo | Gửi email đến hộp thư cá nhân cho các sự kiện quan trọng. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-69. Nhận email thông báo (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Sự kiện quan trọng\nvd: hồ sơ quá hạn SLA]) --> B{User có\nbật nhận email không?}
    B -- Tắt --> C([Không gửi])
    B -- Bật --> D[Render template HTML email\nvới thông tin cụ thể]
    D --> E[Gửi qua nodemailer\nqua SMTP đã cấu hình]
    E --> F{Gửi thành công?}
    F -- Thành công --> G[Ghi log: gửi email OK]
    F -- Thất bại --> H[Thêm vào retry queue\nThử lại sau 5 phút, tối đa 3 lần]
    H --> I{Retry thành công?}
    I -- Có --> G
    I -- Không --> J[Ghi log lỗi]
    EndFlow_ai6kdsdk([Kết thúc luồng])
    G --> EndFlow_ai6kdsdk
    J --> EndFlow_ai6kdsdk
```

---

### CN-70. Gửi cảnh báo quá hạn SLA

Mục tiêu: Tự động nhắc nhở trước khi hết hạn và khi đã quá hạn.

Người dùng: Hệ thống (scheduler job).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-70. Gửi cảnh báo quá hạn SLA | Tự động nhắc nhở trước khi hết hạn và khi đã quá hạn. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-70. Gửi cảnh báo quá hạn SLA (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Scheduler chạy mỗi 15 phút]) --> B[Query tất cả step instances\nstatus = pending]
    B --> C{Phân loại theo thời gian còn lại}
    C -- Còn 2h → Chưa nhắc lần 1 --> D[Gửi nhắc 1: Email + in-app\nCòn 2 giờ đến deadline]
    C -- Còn 30 phút → Chưa nhắc lần 2 --> E[Gửi nhắc 2: Email + push]
    C -- Quá hạn → Chưa nhắc quá hạn --> F[Gửi cảnh báo: Email + push + SMS\nCho cả người xử lý lẫn cấp trên]
    D --> G[Đánh dấu đã gửi nhắc\nTránh gửi trùng]
    E --> G
    F --> G
    G --> H([Kết thúc lần chạy])
    H --> EndFlow_a5e3n45m([Kết thúc luồng])
```

---

### CN-71. Cấu hình kênh thông báo cá nhân

Mục tiêu: Người dùng tự điều chỉnh kênh nhận thông báo.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-71. Cấu hình kênh thông báo cá nhân | Người dùng tự điều chỉnh kênh nhận thông báo. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-71. Cấu hình kênh thông báo cá nhân (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Cài đặt → Thông báo]) --> B[Danh sách loại sự kiện:\nCần xử lý · Hồ sơ ban hành · Cảnh báo SLA...]
    B --> C[Với mỗi loại sự kiện\nToggle: In-app · Email · SMS · Push]
    C --> D[Lưu cài đặt]
    D --> E([Hệ thống áp dụng ngay\ncho các thông báo tiếp theo])
```

---

### CN-72. Báo cáo tổng quan

Mục tiêu: Dashboard thống kê cấp quản lý về tình hình xử lý văn bản.

Người dùng: Admin · Trưởng phòng · Giám đốc.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-72. Báo cáo tổng quan | Dashboard thống kê cấp quản lý về tình hình xử lý văn bản. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-72. Báo cáo tổng quan (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào Báo cáo]) --> B[Chọn kỳ báo cáo:\nTháng / Quý / Năm / Tuỳ chỉnh]
    B --> C[Chọn phạm vi:\nToàn công ty / Đơn vị / Cá nhân]
    C --> D[Tính toán KPI:\nTổng hồ sơ · Đã ban hành · Trả lại\nQuá hạn · TG xử lý TB · SLA pct]
    D --> E[Vẽ biểu đồ:\nCột theo tháng · Tròn theo loại VB\nProgression bars theo đơn vị]
    E --> F{Xuất báo cáo?}
    F -- Có --> G{Định dạng}
    G -- Excel --> H[Tải .xlsx với dữ liệu chi tiết]
    G -- PDF --> I[Render PDF báo cáo\nvới biểu đồ và bảng]
    EndFlow_9vsdipal([Kết thúc luồng])
    H --> EndFlow_9vsdipal
    I --> EndFlow_9vsdipal
```

---

### CN-73. Báo cáo hiệu suất xử lý

Mục tiêu: Đánh giá hiệu suất từng người và đơn vị.

Người dùng: Admin · Trưởng phòng.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-73. Báo cáo hiệu suất xử lý | Đánh giá hiệu suất từng người và đơn vị. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-73. Báo cáo hiệu suất xử lý (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Báo cáo → Hiệu suất xử lý]) --> B[Bảng xếp hạng:\nSố hồ sơ xử lý · Đúng hạn pct\nTG TB / hồ sơ · Số lần trả lại]
    B --> C[Lọc: Theo đơn vị\nTheo kỳ báo cáo]
    C --> D{Xuất?}
    D -- Có --> E[Tải Excel với chi tiết từng hồ sơ]
    D -- Không --> F([Chỉ xem trên màn hình])
    EndFlow_3h7m1joi([Kết thúc luồng])
    E --> EndFlow_3h7m1joi
```

---

### CN-74. Báo cáo trạng thái hồ sơ

Mục tiêu: Theo dõi tất cả hồ sơ trong khoảng thời gian theo trạng thái.

Người dùng: Admin · Trưởng phòng · Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-74. Báo cáo trạng thái hồ sơ | Theo dõi tất cả hồ sơ trong khoảng thời gian theo trạng thái. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-74. Báo cáo trạng thái hồ sơ (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Báo cáo → Trạng thái hồ sơ]) --> B[Chọn kỳ và phạm vi]
    B --> C[Dữ liệu phân loại:\nDraft · Processing · Published\nReturned · Recalled]
    C --> D{Drill down?}
    D -- Click loại trạng thái --> E[Danh sách chi tiết\nhồ sơ trong nhóm đó]
    E --> F[Click 1 hồ sơ → Mở CN-46 · Xem toàn bộ timeline xử lý]
    D -- Không --> G([Tổng quan đủ])
    EndFlow_3rzamb2w([Kết thúc luồng])
    F --> EndFlow_3rzamb2w
```

---

### CN-75. Quản lý danh mục đối tác

Mục tiêu: Duy trì danh sách tổ chức bên ngoài liên quan đến văn bản.

Người dùng: Admin · Văn thư.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-75. Quản lý danh mục đối tác | Duy trì danh sách tổ chức bên ngoài liên quan đến văn bản. | Chi tiết theo luồng xử lý bên dưới. |

```mermaid
flowchart TD
    A([Danh mục → Đối tác]) --> B[Danh sách: Tên · MST · Địa chỉ · Loại]
    B --> C{Thao tác}
    C -- Thêm --> D[Nhập: Tên · MST · Địa chỉ · Email\nSĐT · Loại đối tác\nValidation: MST unique 10/13 số]
    D --> E([Lưu])
    C -- Sửa --> F[Sửa thông tin\nLịch sử thay đổi được ghi lại]
    C -- Tìm kiếm --> G[Tìm theo tên hoặc MST\nHighlight kết quả]
    EndFlow_x0ph5dsm([Kết thúc luồng])
    F --> EndFlow_x0ph5dsm
    G --> EndFlow_x0ph5dsm
```

---

### CN-76. Liên kết đối tác với hồ sơ

Mục tiêu: Gắn đối tác vào hồ sơ để theo dõi và báo cáo.

Người dùng: Người tạo hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-76. Liên kết đối tác với hồ sơ | Gắn đối tác vào hồ sơ để theo dõi và báo cáo. | Chi tiết theo luồng xử lý bên dưới. |

```mermaid
flowchart TD
    A([Tạo / Sửa hồ sơ → Trường Đối tác]) --> B[Gõ tên hoặc MST tìm kiếm]
    B --> C[Autocomplete gợi ý\ntừ danh mục đối tác]
    C --> D[Chọn đối tác phù hợp]
    D --> E{Đối tác chưa có?}
    E -- Có thể thêm nhanh --> F[Thêm mới đối tác\nngay trong form]
    F & D --> G([Đối tác được gắn\nvào hồ sơ])
    G --> EndFlow_nbfjad5p([Kết thúc luồng])
```

---

### CN-77. Tra cứu hồ sơ theo đối tác

Mục tiêu: Xem tất cả văn bản liên quan đến một đối tác cụ thể.

Người dùng: Tất cả.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-77. Tra cứu hồ sơ theo đối tác | Xem tất cả văn bản liên quan đến một đối tác cụ thể. | Chi tiết theo luồng xử lý bên dưới. |

```mermaid
flowchart TD
    A([Chọn đối tác → Tab Hồ sơ liên quan]) --> B[Danh sách hồ sơ đã liên kết\nvới đối tác này]
    B --> C[Lọc theo: Loại VB · Năm · Trạng thái]
    C --> D[Tổng hợp: Số lượng · Giá trị hợp đồng]
    D --> E([Xem chi tiết từng hồ sơ])
```

---

### CN-78. Tóm tắt nội dung văn bản bằng AI

Mục tiêu: Tạo tóm tắt tự động cho văn bản dài giúp người đọc nắm nhanh nội dung.

Người dùng: Tất cả có quyền xem hồ sơ.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-78. Tóm tắt nội dung văn bản bằng AI | Tạo tóm tắt tự động cho văn bản dài giúp người đọc nắm nhanh nội dung. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-78. Tóm tắt nội dung văn bản bằng AI (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Mở hồ sơ → Nhấn Tóm tắt bằng AI]) --> B{Đã có bản tóm tắt\ntrong cache không?}
    B -- Có → Cache còn hạn --> C([Trả về tóm tắt từ cache\nNhiệt cost = 0])
    B -- Không --> D[Trích xuất text từ PDF\nbằng pdf-parse]
    D --> E{Text > 4000 token?}
    E -- Có --> F[Chia nhỏ theo đoạn\nTóm tắt từng phần]
    E -- Không --> G[Gọi Gemini API\nqua OpenRouter]
    F --> G
    G --> H{API trả về\nthành công?}
    H -- Lỗi API --> I[Hiển thị thông báo\nThử lại sau]
    H -- Thành công --> J[Hiển thị tóm tắt\nvà lưu vào cache 24h]
    J --> K([User đọc tóm tắt])
    EndFlow_v7vuizn7([Kết thúc luồng])
    I --> EndFlow_v7vuizn7
```

---

### CN-79. Xem nhật ký hoạt động

Mục tiêu: Xem lại các thao tác quan trọng trên hệ thống (đăng nhập, ký số, phân quyền, tải file…) theo thời gian và người thực hiện.

Người dùng: Admin (toàn bộ) · Trưởng phòng (đơn vị mình).

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-79. Xem nhật ký hoạt động | Xem lại thao tác người dùng và sự kiện hệ thống theo thời gian, người, IP. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-79. Xem nhật ký hoạt động (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Vào mục Nhật ký hoạt động]) --> B[Hiển thị timeline sự kiện:\nThời gian · Người · Hành động · IP · Kết quả]
    B --> C{Bộ lọc}
    C -- Theo thời gian --> D[Chọn khoảng ngày]
    C -- Theo loại sự kiện --> E[Đăng nhập · Ký số · Phân quyền\nBan hành · Tải xuống...]
    C -- Theo người dùng --> F[Lọc theo username]
    C -- Theo IP --> G[Tìm hành động từ IP cụ thể]
    D --> H[Kết quả không thể sửa xóa\nTính bất biến đảm bảo bởi INSERT-only policy]
    E --> H
    F --> H
    G --> H
    H --> I{Xuất?}
    I -- Có --> J[Tải Excel / CSV]
    I -- Không --> EndFlow_cqp2455o([Kết thúc luồng])
    J --> EndFlow_cqp2455o
```

---

### CN-80. Cấu hình mức độ ghi nhật ký

Mục tiêu: Admin điều chỉnh loại sự kiện nào được ghi vào nhật ký.

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-80. Cấu hình mức độ ghi nhật ký | Admin điều chỉnh loại sự kiện nào được ghi vào nhật ký. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-80. Cấu hình mức độ ghi nhật ký (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Cài đặt → Nhật ký]) --> B[Danh sách loại sự kiện\nvà toggle Bật/Tắt]
    B --> C{Sự kiện bắt buộc ghi\ntheo yêu cầu pháp lý}
    C -- Bắt buộc --> D[Toggle bị vô hiệu\nluôn bật, không tắt được\nvd: Ký số · Phân quyền · Ban hành]
    C -- Tuỳ chọn --> E[Admin có thể tắt\nvd: Xem hồ sơ · Đăng nhập thành công]
    D --> F([Lưu cấu hình])
    E --> F
    F --> EndFlow_dc3mqwyc([Kết thúc luồng])
```

---

### CN-81. Xuất nhật ký có chứng thực

Mục tiêu: Tạo bộ file xuất (dữ liệu + mã băm + chữ ký số của hệ thống) để lưu trữ hoặc giao cho bên thứ ba đối soát khi cần (kiểm tra nội bộ, cơ quan có thẩm quyền…).

Người dùng: Admin.

| Tên chức năng | Mục đích | Chức năng / thao tác liên quan |
| --- | --- | --- |
| CN-81. Xuất nhật ký có chứng thực | File xuất kèm hash và chữ ký hệ thống, phục vụ lưu trữ và đối soát bên ngoài. | Chi tiết theo luồng xử lý bên dưới. |


#### CN-81. Xuất nhật ký có chứng thực (tiếp theo — Luồng xử lý)

```mermaid
flowchart TD
    A([Nhật ký → Xuất file có chứng thực]) --> B[Chọn khoảng thời gian\nLoại sự kiện cần xuất]
    B --> C[Hệ thống tạo file Export\nbao gồm: Tất cả bản ghi trong khoảng]
    C --> D[Tính hash SHA-256\ncủa toàn bộ file export]
    D --> E[Ký số file export\nbằng private key hệ thống]
    E --> F([Tải xuống:\nFile CSV/Excel + file chứng thực hash\nĐể đối soát và kiểm tra tính toàn vẹn])
```

---

