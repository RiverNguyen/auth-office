# Quản trị vai trò B-Office

Tài liệu mô tả cách phần mềm quản lý vai trò và quyền, để bên vận hành hoặc bên tích hợp đọc cùng mã nguồn. Phạm vi là vai trò của B-Office (E-Office), không phải vai trò trên Supplier Auth.

Đăng nhập và hồ sơ người dùng nằm ở Supplier. B-Office chỉ giữ một bản ghi vai trò theo `username` trong bảng `user_roles`. Mỗi tài khoản có đúng một vai trò B-Office.

## 1. Ai được quản trị

Chỉ tài khoản có vai trò `ROLE_ADMIN` (mã hiển thị trên giao diện: `ADMIN`) mới vào được màn quản trị.

Đường vào hàng ngày:

1. Đăng nhập B-Office.
2. Menu **Cài đặt hệ thống** (`/admin/settings`). Menu này hiện khi tài khoản có quyền `PERM_MANAGE`.
3. Tab **Vai trò** — tạo, sửa, xóa vai trò.
4. Tab **Phân quyền** — bật hoặc tắt quyền của từng vai trò.

Tab Phân quyền trong Cài đặt chỉ cho sửa hai nhóm **Văn bản** và **Luồng trình ký**. Các nhóm quyền còn lại hiện trên bảng để xem, không bật tắt được ở tab này.

## 2. Vai trò hệ thống

Năm vai trò sau được seed sẵn, đánh dấu `isSystem = true`. Không sửa tên, không xóa trên giao diện và trên API.

| Mã | Tên | Ý nghĩa | Quyền mặc định khi seed |
|---|---|---|---|
| `ROLE_ADMIN` | Quản trị hệ thống | Toàn quyền quản trị | Mọi quyền trong danh mục |
| `ROLE_DIRECTOR` | Lãnh đạo | Ký và ban hành văn bản | `DOC_VIEW`, `DOC_CREATE`, `DOC_SIGN`, `DOC_PUBLISH`, `REPORT_VIEW` |
| `ROLE_MANAGER` | Trưởng phòng | Ký duyệt cấp phòng, ban hành trong phạm vi phòng | `DOC_VIEW`, `DOC_CREATE`, `DOC_SIGN`, `DOC_PUBLISH`, `REPORT_VIEW` |
| `ROLE_EMPLOYEE` | Nhân viên | Soạn thảo và xem văn bản | `DOC_VIEW`, `DOC_CREATE` |
| `ROLE_CUSTOMER` | Người dùng ngoài | Nộp và theo dõi đơn | `DOC_VIEW`, `DOC_CREATE` |

`ROLE_SECRETARY` (Văn thư) là vai trò cũ. Seed hiện tại chuyển người đang giữ vai trò này sang `ROLE_EMPLOYEE`, chuyển bước luồng đang gán vai trò này sang `ROLE_DIRECTOR`, rồi đặt trạng thái `inactive`. Danh sách vai trò đang hoạt động không còn hiện vai trò này.

Tài khoản quản trị seed: `TUANDH` gắn `ROLE_ADMIN`.

Nếu tạo người dùng B-Office mà không chọn vai trò, hệ thống gán `ROLE_EMPLOYEE`.

## 3. Vai trò tự tạo

Quản trị viên tạo thêm vai trò tại tab **Vai trò**.

| Trường | Quy tắc |
|---|---|
| Mã (`code`) | Bắt buộc khi tạo. Viết hoa, không dấu, không khoảng trắng. Không đổi sau khi tạo. Duy nhất trong cùng chi nhánh. |
| Tên (`name`) | Bắt buộc. Duy nhất trong cùng chi nhánh. |
| Mô tả | Không bắt buộc. |
| Hệ thống (`isSystem`) | Vai trò tạo trên giao diện không phải vai trò hệ thống. |

Ràng buộc xóa:

- Vai trò hệ thống không xóa được.
- Vai trò còn người dùng (`user_roles`) không xóa được. Phải gán người đó sang vai trò khác trước.

Vai trò tự tạo không có menu cố định. Menu hiện theo quyền được gán (mục 6).

## 4. Gán vai trò cho người dùng

Trên màn **Sửa tài khoản nội bộ**, trường **Vai trò B-Office** đọc danh sách vai trò đang hoạt động và ghi vào B-Office.

| Thao tác | API |
|---|---|
| Tải danh sách vai trò cho dropdown | `GET /api/v1/roles` |
| Tìm tài khoản B-Office theo username | `GET /api/v1/users?search={username}` |
| Ghi vai trò | `PUT /api/v1/users/{username}` với `roleId` |

`roleId` là số id của bảng `roles`, không phải mã `ROLE_*`.

Phòng ban, quản lý trực tiếp, quản lý gián tiếp và chức danh Bravo ghi sang Supplier (`PATCH /api/system/internal-users/{id}`). Vai trò B-Office không nằm trong request đó.

Người dùng phải đăng nhập lại thì menu và API dùng vai trò mới. JWT lúc đăng nhập đã mang `roleCode`, `roleId` và danh sách mã quyền.

## 5. Danh mục quyền

Quyền là danh mục cố định, seed vào bảng `permissions`. Giao diện không tạo quyền mới. Quản trị viên chỉ gán hoặc gỡ quyền đã có cho từng vai trò.

| Mã | Tên | Nhóm |
|---|---|---|
| `USER_VIEW` | Xem danh sách người dùng | Người dùng |
| `USER_CREATE` | Tạo người dùng | Người dùng |
| `USER_UPDATE` | Cập nhật người dùng | Người dùng |
| `USER_DELETE` | Xóa người dùng | Người dùng |
| `DEPT_VIEW` | Xem phòng ban | Phòng ban |
| `DEPT_MANAGE` | Quản lý phòng ban | Phòng ban |
| `ROLE_VIEW` | Xem vai trò | Vai trò |
| `ROLE_MANAGE` | Quản lý vai trò | Vai trò |
| `PERM_MANAGE` | Phân quyền | Phân quyền |
| `settings:view` | Xem cài đặt hệ thống | Cài đặt |
| `settings:edit` | Chỉnh sửa cài đặt hệ thống | Cài đặt |
| `DOC_VIEW` | Xem văn bản | Văn bản |
| `DOC_CREATE` | Tạo văn bản | Văn bản |
| `DOC_APPROVE` | Duyệt văn bản | Văn bản |
| `DOC_SIGN` | Ký văn bản | Văn bản |
| `DOC_PUBLISH` | Ban hành văn bản | Văn bản |
| `DOC_TYPE_CREATE` | Tạo loại văn bản | Văn bản |
| `DOC_TYPE_UPDATE` | Chỉnh sửa loại văn bản | Văn bản |
| `DOC_TYPE_DELETE` | Xóa loại văn bản | Văn bản |
| `WORKFLOW_MANAGE` | Quản lý luồng phê duyệt | Luồng trình ký |
| `ADMIN_DASHBOARD` | Xem dashboard quản trị | Hệ thống |
| `SYSTEM_LOG` | Xem nhật ký hệ thống | Hệ thống |
| `REPORT_VIEW` | Xem báo cáo thống kê | Báo cáo |

Khi lưu ma trận, API thay toàn bộ quyền của vai trò bằng danh sách gửi lên. Gửi mảng rỗng thì vai trò không còn quyền nào.

Hai ràng buộc chỉ có trên giao diện tab Phân quyền:

- `DOC_PUBLISH` chỉ bật cho `ROLE_ADMIN`, `ROLE_DIRECTOR`, `ROLE_MANAGER`.
- `DOC_APPROVE` chỉ bật cho `ROLE_ADMIN`, `ROLE_DIRECTOR`, `ROLE_MANAGER`, `ROLE_EMPLOYEE`.

API `POST /api/v1/permissions/assign` không kiểm tra hai ràng buộc này.

Sau khi lưu, thông báo yêu cầu người dùng đăng nhập lại. Phiên của chính quản trị viên được tải lại quyền ngay.

## 6. Menu theo vai trò

Menu hệ thống lọc thêm theo quyền: mục có `requiredPermissions` chỉ hiện khi tài khoản có ít nhất một quyền trong danh sách.

| Vai trò | Menu gốc |
|---|---|
| Quản trị | Trang chủ quản trị, Văn bản, Người dùng, Khách hàng, Phòng ban, Chức danh, Loại văn bản, Luồng trình ký, Cài đặt hệ thống, Nhật ký. Không có Trợ lý AI. Tài khoản `tuandh` không hiện mục Văn bản. |
| Lãnh đạo | Trang chủ (báo cáo), Văn bản, Tạo văn bản, Chờ ký duyệt, Chờ ban hành, Trợ lý AI. |
| Trưởng phòng | Trang chủ, Văn bản, Tạo văn bản, Chờ ký duyệt, Chờ ban hành, Báo cáo, Trợ lý AI. |
| Nhân viên và người dùng ngoài | Trang chủ, Văn bản, Tạo văn bản, Trợ lý AI. |
| Vai trò tự tạo | Trang chủ, cộng các mục chức năng mà quyền của vai trò đó cho phép. |

Nếu vai trò hệ thống được gán thêm quyền ngoài menu gốc, các mục tương ứng được ghép thêm (ví dụ Nhân viên có `DOC_APPROVE` thì thấy **Chờ xét duyệt**).

Mọi vai trò còn có **Thông báo** và **Hồ sơ cá nhân**. Quản trị không có mục Thông báo trên menu.

## 7. Cách hệ thống chặn quyền

Có hai lớp, cùng đọc từ JWT.

**Quyền (`permissions`).** API có `@RequirePermissions` chấp nhận nếu tài khoản có ít nhất một mã trong danh sách. Thiếu quyền thì HTTP 403. Màn hình làm tương tự và chuyển tới `/403`.

**Vai trò (`roleCode`).** Một số API ghi thêm `@Roles('ROLE_ADMIN')` hoặc `ROLE_ADMIN` kèm `ROLE_MANAGER`. Màn quản trị (người dùng, phòng ban, vai trò, phân quyền, nhật ký, dashboard quản trị) còn yêu cầu vai trò quản trị. Không đúng vai trò thì giao diện đưa về `/dashboard`.

Quyền trên JWT lấy từ bảng `role_permissions` lúc đăng nhập, theo mã vai trò đang hoạt động. Đổi ma trận không đổi phiên đang mở.

Vai trò còn được luồng trình ký dùng làm người thụ lý khi bước cấu hình `assigneeType = role` và `assigneeId` là id vai trò. Đó là định tuyến hồ sơ, tách khỏi quyền vào màn hình.

## 8. API

Tiền tố B-Office: `/api/v1`. Mọi API dưới đây cần Bearer token đăng nhập.

### Vai trò

| Method | Đường dẫn | Ai gọi được | Việc làm |
|---|---|---|---|
| `GET` | `/roles` | Đã đăng nhập | Vai trò `status = active` của chi nhánh (kèm vai trò không gắn chi nhánh). Kèm số người dùng và số quyền. |
| `GET` | `/roles/{id}` | Đã đăng nhập | Chi tiết vai trò và danh sách quyền. |
| `POST` | `/roles` | `ROLE_ADMIN` | Tạo vai trò. Body: `code`, `name`, `description?`, `isSystem?`. |
| `PUT` | `/roles/{id}` | `ROLE_ADMIN` | Sửa tên và mô tả. Từ chối nếu `isSystem`. Không đổi `code`. |
| `DELETE` | `/roles/{id}` | `ROLE_ADMIN` | Xóa. Từ chối nếu là vai trò hệ thống hoặc còn người dùng. |

### Phân quyền

| Method | Đường dẫn | Ai gọi được | Việc làm |
|---|---|---|---|
| `GET` | `/permissions` | Có `PERM_MANAGE` | Toàn bộ danh mục quyền. |
| `GET` | `/permissions/matrix` | Có `PERM_MANAGE` | Ma trận vai trò × quyền. |
| `POST` | `/permissions/assign` | `ROLE_ADMIN` và có `PERM_MANAGE` | Body: `roleId`, `permissionIds` (mảng số, có thể rỗng). Thay toàn bộ quyền của vai trò đó. |

### Gán cho người dùng

| Method | Đường dẫn | Ai gọi được | Việc làm |
|---|---|---|---|
| `PUT` | `/users/{username}` | `ROLE_ADMIN` hoặc `ROLE_MANAGER`, và có `USER_UPDATE` | Body có `roleId` thì đổi vai trò B-Office của username đó. |

## 9. Dữ liệu

| Bảng | Nội dung |
|---|---|
| `roles` | Vai trò. Khóa duy nhất `(branch_id, code)` và `(branch_id, name)`. |
| `permissions` | Danh mục quyền. `code` duy nhất toàn hệ thống. |
| `role_permissions` | Gán quyền cho vai trò. Một cặp `(role_id, permission_id)` chỉ một dòng. |
| `user_roles` | Một dòng một username. Cột `role_id` là vai trò B-Office hiện tại. |

Xóa vai trò trên API là xóa bản ghi, không phải chuyển `inactive`. Vai trò hệ thống bị ngừng (như Văn thư) được giữ lại với `status = inactive` bằng script seed, không qua màn hình.
