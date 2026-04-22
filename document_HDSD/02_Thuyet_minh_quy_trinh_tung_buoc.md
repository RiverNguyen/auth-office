# THUYẾT MINH QUY TRÌNH NGHIỆP VỤ (THEO TỪNG BƯỚC)
## Tài liệu áp dụng: `document_HDSD/02_Tai_lieu_nghiep_vu.md`

Mục tiêu của bản thuyết minh này là diễn giải luồng nghiệp vụ theo thứ tự thực hiện, dễ đọc cho khách hàng, không đi sâu vào mã nguồn.

## Quy trình chuẩn (áp dụng cho các chức năng trong tài liệu)

1. **Người dùng khởi tạo thao tác** trên giao diện chức năng tương ứng.
2. **Người dùng nhập/chọn dữ liệu đầu vào** theo biểu mẫu nghiệp vụ.
3. **Người dùng gửi yêu cầu** để hệ thống xử lý.
4. **Web client tiếp nhận yêu cầu** và chuyển tiếp đến lớp xử lý API.
5. **Hệ thống xác thực phiên đăng nhập** và kiểm tra quyền thao tác.
6. **Hệ thống kiểm tra dữ liệu đầu vào** (đủ trường, đúng định dạng, đúng miền giá trị).
7. **Hệ thống đối chiếu ràng buộc nghiệp vụ** (trùng dữ liệu, trạng thái, điều kiện quan hệ cha/con, tham chiếu liên quan).
8. **Nếu điều kiện không đạt**, hệ thống dừng xử lý và trả thông báo lỗi phù hợp.
9. **Nếu điều kiện đạt**, hệ thống thực hiện xử lý nghiệp vụ chính (tạo mới/cập nhật/hủy theo chức năng).
10. **Hệ thống ghi nhận nhật ký và tác vụ hậu xử lý** (nếu có).
11. **Hệ thống trả kết quả thành công** về giao diện.
12. **Người dùng nhận kết quả** và kết thúc phiên xử lý của tác vụ đó.

## Quy ước đọc Sequence trong tài liệu

1. Mọi thông điệp từ **Client -> API** được hiểu là bước gửi yêu cầu của người dùng.
2. Các đoạn `alt/else` thể hiện **nhánh điều kiện**:
   - Nhánh sai -> lỗi nghiệp vụ.
   - Nhánh đúng -> đi tiếp sang bước xử lý chính.
3. Các đoạn `opt` thể hiện **bước tùy chọn có điều kiện** (chỉ chạy khi có dữ liệu liên quan).
4. Các bước tương tác với DB/Service trong sequence được diễn giải thành hành động nghiệp vụ tổng quát trong activity.

## Ghi chú

- Bản thuyết minh này dùng để đọc nghiệp vụ theo luồng.
- Chi tiết kỹ thuật (endpoint, mã lỗi cụ thể, cấu trúc payload/response) vẫn theo các bảng đặc tả trong `02_Tai_lieu_nghiep_vu.md`.
