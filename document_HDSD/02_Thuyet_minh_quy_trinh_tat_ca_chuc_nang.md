# THUYẾT MINH CHI TIẾT TẤT CẢ CHỨC NĂNG
## Nguồn dữ liệu: document_HDSD/02_Tai_lieu_nghiep_vu.md

Tài liệu này diễn giải toàn bộ chức năng FR theo từng bước, bao gồm: tác nhân, action, luồng xử lý, validation, nhánh if/else, success/fail/error.

Tổng số chức năng FR được thuyết minh: **53**

---

### FR-ORG-001 — Tạo đơn vị tổ chức

**Tác nhân chính:** Quản trị viên

**Action nghiệp vụ:** 1. Quản trị viên truy cập "Cơ cấu tổ chức" → "Thêm đơn vị".

**Luồng xử lý theo từng bước**
1. **Nhận request** (API Controller) - điều kiện: —; kết quả: Tiếp tục; lỗi: —
2. **Xác thực JWT** (AuthGuard) - điều kiện: Token hợp lệ, chưa hết hạn; kết quả: userId trích xuất; lỗi: 401
3. **Kiểm tra quyền** (RolesGuard) - điều kiện: Có quyền MANAGE_ORG; kết quả: Tiếp tục; lỗi: 403
4. **Validate dữ liệu đầu vào** (OrgSvc) - điều kiện: Tất cả trường hợp lệ; kết quả: Tiếp tục; lỗi: 400
5. **Kiểm tra trùng mã** (DB (org_units)) - điều kiện: Không trùng code; kết quả: Tiếp tục; lỗi: 409
6. **Kiểm tra trùng tên cùng cấp** (DB (org_units)) - điều kiện: Không trùng name+parentId; kết quả: Tiếp tục; lỗi: 409
7. **Kiểm tra đơn vị cha** (DB (org_units)) - điều kiện: parentId tồn tại và active; kết quả: Tiếp tục; lỗi: 404/400
8. **Kiểm tra trưởng đơn vị** (DB (users)) - điều kiện: headId tồn tại và active; kết quả: Tiếp tục; lỗi: 404
9. **Tạo bản ghi** (DB (org_units)) - điều kiện: Không lỗi DB; kết quả: Record được tạo; lỗi: 500
10. **Gán lĩnh vực** (DB (org_unit_domains)) - điều kiện: domainIds hợp lệ; kết quả: Liên kết tạo; lỗi: 500
11. **Ghi nhật ký** (Log Service) - điều kiện: —; kết quả: Log entry bất biến; lỗi: Không block
12. **Trả kết quả** (API Controller) - điều kiện: —; kết quả: 201 + data; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo đơn vị tổ chức | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 6 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 9 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 10 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 13 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 14 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 17 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 18 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 21 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 22 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 23 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 24 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 27 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 28 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 30 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 31 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 33 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 35 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Xác thực JWT -> điều kiện: Token hợp lệ, chưa hết hạn; lỗi khi vi phạm: 401
- [Bước 3] Kiểm tra quyền -> điều kiện: Có quyền MANAGE_ORG; lỗi khi vi phạm: 403
- [Bước 4] Validate dữ liệu đầu vào -> điều kiện: Tất cả trường hợp lệ; lỗi khi vi phạm: 400
- [Bước 5] Kiểm tra trùng mã -> điều kiện: Không trùng code; lỗi khi vi phạm: 409
- [Bước 6] Kiểm tra trùng tên cùng cấp -> điều kiện: Không trùng name+parentId; lỗi khi vi phạm: 409
- [Bước 7] Kiểm tra đơn vị cha -> điều kiện: parentId tồn tại và active; lỗi khi vi phạm: 404/400
- [Bước 8] Kiểm tra trưởng đơn vị -> điều kiện: headId tồn tại và active; lỗi khi vi phạm: 404
- [Bước 10] Gán lĩnh vực -> điều kiện: domainIds hợp lệ; lỗi khi vi phạm: 500

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Nhận request -> kết quả thành công: Tiếp tục
- [Bước 3] Kiểm tra quyền -> kết quả thành công: Tiếp tục
- [Bước 4] Validate dữ liệu đầu vào -> kết quả thành công: Tiếp tục
- [Bước 5] Kiểm tra trùng mã -> kết quả thành công: Tiếp tục
- [Bước 6] Kiểm tra trùng tên cùng cấp -> kết quả thành công: Tiếp tục
- [Bước 7] Kiểm tra đơn vị cha -> kết quả thành công: Tiếp tục
- [Bước 8] Kiểm tra trưởng đơn vị -> kết quả thành công: Tiếp tục
- [Bước 12] Trả kết quả -> kết quả thành công: 201 + data

**Case Fail / Error**
- [Bước 2] Xác thực JWT -> lỗi: 401
- [Bước 3] Kiểm tra quyền -> lỗi: 403
- [Bước 4] Validate dữ liệu đầu vào -> lỗi: 400
- [Bước 5] Kiểm tra trùng mã -> lỗi: 409
- [Bước 6] Kiểm tra trùng tên cùng cấp -> lỗi: 409
- [Bước 7] Kiểm tra đơn vị cha -> lỗi: 404/400
- [Bước 8] Kiểm tra trưởng đơn vị -> lỗi: 404
- [Bước 9] Tạo bản ghi -> lỗi: 500
- [Bước 10] Gán lĩnh vực -> lỗi: 500
- [Bước 11] Ghi nhật ký -> lỗi: Không block

**Danh sách lỗi rút ra từ sequence**
- Phản hồi lỗi phân quyền
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- NotFoundException
- BadRequestException
- Phản hồi lỗi


---

### FR-ORG-002 — Sửa thông tin đơn vị

**Tác nhân chính:** Quản trị viên

**Action nghiệp vụ:** Quản trị viên chọn đơn vị → chỉnh sửa các trường cho phép → lưu → hệ thống ghi nhật ký thay đổi (giá trị trước/sau).

**Luồng xử lý theo từng bước**
1. **Yêu cầu cập nhật đơn vị tổ chức** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Cập nhật dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
12. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
13. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
14. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
16. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
17. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
18. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
20. **oldValue = unit hiện tại** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
22. **Trả kết quả ghi dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
23. **Xóa dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Xóa dữ liệu; lỗi: —
24. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
25. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
26. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
27. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
28. **Trả kết quả ghi dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
29. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu cập nhật đơn vị tổ chức | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 16 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 19 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 20 | oldValue = unit hiện tại | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Xóa dữ liệu | Xóa dữ liệu theo quy tắc nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 9] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 14] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 18] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] oldValue = unit hiện tại -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 25] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 26] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 28] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 11] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 15] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409
- [Bước 19] Phản hồi không tìm thấy dữ liệu -> lỗi: 404

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi


---

### FR-ORG-003 — Vô hiệu hóa đơn vị

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu cập nhật đơn vị tổ chức** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **deactivateOrgUnit()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
11. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
15. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **childCount** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
19. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
20. **Trả kết quả ghi dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
21. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
23. **Trả kết quả ghi dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
24. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu cập nhật đơn vị tổ chức | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | deactivateOrgUnit() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / deactivateOrgUnit() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | childCount | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] deactivateOrgUnit() -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] childCount -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 21] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 23] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 14] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409
- [Bước 18] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi


---

### FR-ORG-004 — Di chuyển đơn vị trong cây

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu cập nhật đơn vị tổ chức** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **moveOrgUnit()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
10. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
11. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
13. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
15. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
17. **descendantIds** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
20. **oldParentId = unit.parentId** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
22. **Trả kết quả ghi dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
23. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
24. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
25. **Trả kết quả ghi dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
26. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu cập nhật đơn vị tổ chức | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | moveOrgUnit() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / moveOrgUnit() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 12 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 13 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | descendantIds | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 20 | oldParentId = unit.parentId | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 15] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] moveOrgUnit() -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 11] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] descendantIds -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] oldParentId = unit.parentId -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 23] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 24] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 25] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 12] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 14] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 19] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- Phản hồi lỗi


---

### FR-ORG-005 — Xem cơ cấu tổ chức

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tra cứu đơn vị tổ chức** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **getOrgTree(filters)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **flatList** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Chuyển flatList sang tree structure dựa trên parentId** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Lọc nodes khớp keyword; giữ nguyên ancestors để hiển thị đường dẫn** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **treeData** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tra cứu đơn vị tổ chức | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | getOrgTree(filters) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / getOrgTree() | Tuân thủ các rule nghiệp vụ của chức năng | filters.* |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | flatList | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | Chuyển flatList sang tree structure dựa trên parentId | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | Lọc nodes khớp keyword; giữ nguyên ancestors để hiển thị đường dẫn | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | treeData | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Yêu cầu tra cứu đơn vị tổ chức -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] getOrgTree(filters) -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] flatList -> kết quả thành công: Tiếp tục xử lý
- [Bước 7] Chuyển flatList sang tree structure dựa trên parentId -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Lọc nodes khớp keyword; giữ nguyên ancestors để hiển thị đường dẫn -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] treeData -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Phản hồi lỗi


---

### FR-USER-001 — Tạo người dùng

**Tác nhân chính:** Quản trị viên

**Action nghiệp vụ:** 1. Nhập thông tin người dùng.

**Luồng xử lý theo từng bước**
1. **Xác thực JWT + quyền** (AuthGuard + RolesGuard) - điều kiện: Token hợp lệ, MANAGE_USERS; kết quả: Tiếp tục; lỗi: 401/403
2. **Validate đầu vào** (UserSvc) - điều kiện: Tất cả trường hợp lệ; kết quả: Tiếp tục; lỗi: 400
3. **Kiểm tra trùng username** (DB (users)) - điều kiện: Không tồn tại; kết quả: Tiếp tục; lỗi: 409
4. **Kiểm tra trùng email** (DB (users)) - điều kiện: Không tồn tại; kết quả: Tiếp tục; lỗi: 409
5. **Kiểm tra trùng mã nhân viên** (DB (users)) - điều kiện: Không tồn tại; kết quả: Tiếp tục; lỗi: 409
6. **Kiểm tra đơn vị** (DB (org_units)) - điều kiện: active; kết quả: Tiếp tục; lỗi: 404
7. **Kiểm tra chức danh** (DB (positions)) - điều kiện: active; kết quả: Tiếp tục; lỗi: 404
8. **Hash mật khẩu** (bcrypt (rounds=12)) - điều kiện: —; kết quả: passwordHash; lỗi: —
9. **Tạo user** (DB (users)) - điều kiện: Không lỗi DB; kết quả: Record tạo; lỗi: 500
10. **Lưu lịch sử mật khẩu** (DB (password_history)) - điều kiện: —; kết quả: Bản ghi tạo; lỗi: —
11. **Ghi nhật ký** (Log) - điều kiện: —; kết quả: USER_CREATED; lỗi: —
12. **Trả kết quả (không có passwordHash)** (API) - điều kiện: —; kết quả: 201; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo người dùng | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 16 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 20 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 23 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 24 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 27 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 28 | passwordHash = bcrypt.hash() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / hash() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 30 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 31 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 33 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 35 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 36 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 1] Xác thực JWT + quyền -> điều kiện: Token hợp lệ, MANAGE_USERS; lỗi khi vi phạm: 401/403
- [Bước 2] Validate đầu vào -> điều kiện: Tất cả trường hợp lệ; lỗi khi vi phạm: 400
- [Bước 3] Kiểm tra trùng username -> điều kiện: Không tồn tại; lỗi khi vi phạm: 409
- [Bước 4] Kiểm tra trùng email -> điều kiện: Không tồn tại; lỗi khi vi phạm: 409
- [Bước 5] Kiểm tra trùng mã nhân viên -> điều kiện: Không tồn tại; lỗi khi vi phạm: 409
- [Bước 6] Kiểm tra đơn vị -> điều kiện: active; lỗi khi vi phạm: 404
- [Bước 7] Kiểm tra chức danh -> điều kiện: active; lỗi khi vi phạm: 404

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Xác thực JWT + quyền -> kết quả thành công: Tiếp tục
- [Bước 2] Validate đầu vào -> kết quả thành công: Tiếp tục
- [Bước 3] Kiểm tra trùng username -> kết quả thành công: Tiếp tục
- [Bước 4] Kiểm tra trùng email -> kết quả thành công: Tiếp tục
- [Bước 5] Kiểm tra trùng mã nhân viên -> kết quả thành công: Tiếp tục
- [Bước 6] Kiểm tra đơn vị -> kết quả thành công: Tiếp tục
- [Bước 7] Kiểm tra chức danh -> kết quả thành công: Tiếp tục
- [Bước 11] Ghi nhật ký -> kết quả thành công: USER_CREATED
- [Bước 12] Trả kết quả (không có passwordHash) -> kết quả thành công: 201

**Case Fail / Error**
- [Bước 1] Xác thực JWT + quyền -> lỗi: 401/403
- [Bước 2] Validate đầu vào -> lỗi: 400
- [Bước 3] Kiểm tra trùng username -> lỗi: 409
- [Bước 4] Kiểm tra trùng email -> lỗi: 409
- [Bước 5] Kiểm tra trùng mã nhân viên -> lỗi: 409
- [Bước 6] Kiểm tra đơn vị -> lỗi: 404
- [Bước 7] Kiểm tra chức danh -> lỗi: 404
- [Bước 9] Tạo user -> lỗi: 500

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- NotFoundException
- Phản hồi lỗi


---

### FR-USER-002 — Sửa thông tin người dùng

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-USER-003 — Vô hiệu hóa tài khoản

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-USER-004 — Đăng nhập

**Tác nhân chính:** Tất cả người dùng

**Action nghiệp vụ:** 1. Nhập tên đăng nhập và mật khẩu.

**Luồng xử lý theo từng bước**
1. **Validate đầu vào** (AuthSvc) - điều kiện: username và password không rỗng; kết quả: Tiếp tục; lỗi: 400
2. **Kiểm tra lockout** (Redis) - điều kiện: Không có key lockout; kết quả: Tiếp tục; lỗi: 429
3. **Tìm user theo username** (DB (users)) - điều kiện: User tồn tại; kết quả: user record; lỗi: 401
4. **Kiểm tra trạng thái** (AuthSvc) - điều kiện: status = active; kết quả: Tiếp tục; lỗi: 401
5. **Xác thực mật khẩu** (bcrypt.compare) - điều kiện: Match; kết quả: Tiếp tục; lỗi: 401
5a. **Tăng bộ đếm thất bại** (Redis) - điều kiện: Mật khẩu sai; kết quả: count++; lỗi: —
5b. **Khóa tài khoản (≥5 lần)** (Redis + Email) - điều kiện: count ≥ 5; kết quả: Khóa 30 phút + gửi email; lỗi: 429
6. **Reset bộ đếm** (Redis) - điều kiện: Đăng nhập thành công; kết quả: del key; lỗi: —
7. **Tạo JWT tokens** (AuthSvc) - điều kiện: —; kết quả: accessToken + refreshToken; lỗi: —
8. **Lưu refreshToken** (Redis) - điều kiện: —; kết quả: Token cached; lỗi: —
9. **Ghi nhật ký** (Log) - điều kiện: —; kết quả: LOGIN_SUCCESS; lỗi: —
10. **Trả token và thông tin user** (API) - điều kiện: —; kết quả: 200; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu đăng nhập | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | login() | Ghi nhận vết kiểm toán nghiệp vụ | Nội bộ hệ thống / login() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 5 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 6 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | TooManyRequestsException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 9 | Phản hồi giới hạn tần suất | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | incr(failAttempt:) TTL 30 phút | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / incr() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 14 | UnauthorizedException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 15 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | UnauthorizedException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 18 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | bcrypt.compare() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / compare() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | incr(failAttempt:) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / incr() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | TooManyRequestsException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 26 | Phản hồi giới hạn tần suất | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | UnauthorizedException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 29 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 30 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 31 | Tạo JWT accessToken (exp: 30 phút) và refreshToken (exp: 7 ngày) | Kiểm tra định danh và phiên đăng nhập hợp lệ | Nội bộ hệ thống / accessToken() | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 32 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 33 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 1] Validate đầu vào -> điều kiện: username và password không rỗng; lỗi khi vi phạm: 400
- [Bước 2] Kiểm tra lockout -> điều kiện: Không có key lockout; lỗi khi vi phạm: 429
- [Bước 4] Kiểm tra trạng thái -> điều kiện: status = active; lỗi khi vi phạm: 401
- [Bước 5] Xác thực mật khẩu -> điều kiện: Match; lỗi khi vi phạm: 401

**Nhánh if/else**
- Nếu count >= 5 thì nhánh A, ngược lại count < 5 thì nhánh B.

**Case Success**
- [Bước 1] Validate đầu vào -> kết quả thành công: Tiếp tục
- [Bước 2] Kiểm tra lockout -> kết quả thành công: Tiếp tục
- [Bước 4] Kiểm tra trạng thái -> kết quả thành công: Tiếp tục
- [Bước 5] Xác thực mật khẩu -> kết quả thành công: Tiếp tục
- [Bước 7] Tạo JWT tokens -> kết quả thành công: accessToken + refreshToken
- [Bước 8] Lưu refreshToken -> kết quả thành công: Token cached
- [Bước 10] Trả token và thông tin user -> kết quả thành công: 200

**Case Fail / Error**
- [Bước 1] Validate đầu vào -> lỗi: 400
- [Bước 2] Kiểm tra lockout -> lỗi: 429
- [Bước 3] Tìm user theo username -> lỗi: 401
- [Bước 4] Kiểm tra trạng thái -> lỗi: 401
- [Bước 5] Xác thực mật khẩu -> lỗi: 401
- [Bước 5b] Khóa tài khoản (≥5 lần) -> lỗi: 429

**Danh sách lỗi rút ra từ sequence**
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- TooManyRequestsException
- UnauthorizedException
- Phản hồi lỗi


---

### FR-USER-005 — Đăng xuất

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-USER-006 — Đổi mật khẩu

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu đổi mật khẩu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **changePassword()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
11. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
12. **user** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **bcrypt.compare()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **UnauthorizedException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
18. **recentHashes** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **bcrypt.compare()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
22. **newHash = bcrypt.hash()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
24. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
25. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
26. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
27. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
28. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
29. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
30. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu đổi mật khẩu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | changePassword() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / changePassword() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | user | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | bcrypt.compare() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / compare() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | UnauthorizedException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 16 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | recentHashes | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | bcrypt.compare() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / compare() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 21 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 22 | newHash = bcrypt.hash() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / hash() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 30 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 16] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Yêu cầu đổi mật khẩu -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] changePassword() -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] user -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] bcrypt.compare() -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] UnauthorizedException -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] recentHashes -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] bcrypt.compare() -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] newHash = bcrypt.hash() -> kết quả thành công: Tiếp tục xử lý
- [Bước 24] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 26] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 27] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 28] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 29] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 10] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 21] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- BadRequestException
- UnauthorizedException
- Phản hồi lỗi


---

### FR-USER-007 — Quản lý chức danh

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-USER-008 — Ủy quyền ký

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo ủy quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
6. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
7. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
10. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
11. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
12. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
14. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
16. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
17. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
18. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
20. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
21. **delegation** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
24. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
25. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
26. **delegation** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
27. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo ủy quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 6 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 9 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 10 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 13 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 14 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 16 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 20 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | delegation | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | delegation | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 1] Yêu cầu tạo ủy quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 4] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403
- [Bước 7] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 7] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 12] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 18] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] delegation -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 24] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 25] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 26] delegation -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 5] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 9] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 13] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 15] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 19] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- Phản hồi lỗi phân quyền
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- NotFoundException
- BadRequestException
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi


---

### FR-AUTH-001 — Quản lý vai trò

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo vai trò** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
10. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
12. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
13. **role** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **role** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
17. **Yêu cầu xóa vai trò** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Xóa dữ liệu; lỗi: —
18. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **deactivateRole()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
21. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
22. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
24. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
25. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
26. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
27. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
28. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
29. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
30. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
31. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
32. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
33. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
34. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo vai trò | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | role | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 14 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | role | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 16 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Yêu cầu xóa vai trò | Xóa dữ liệu theo quy tắc nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | deactivateRole() | Kiểm tra quyền nghiệp vụ của người thực hiện | Nội bộ hệ thống / deactivateRole() | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 20 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 23 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 24 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 25 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 26 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 29 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 30 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 31 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 33 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 18] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 25] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 10] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] role -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] role -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] deactivateRole() -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 22] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 24] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 26] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 28] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 31] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 32] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 33] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 11] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409
- [Bước 23] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 25] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 29] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi
- NotFoundException
- ForbiddenException
- Phản hồi lỗi phân quyền


---

### FR-AUTH-002 — Cấu hình ma trận quyền theo vai trò

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu cập nhật vai trò** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Cập nhật dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
11. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
12. **validPerms** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
15. **Xóa dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Xóa dữ liệu; lỗi: —
16. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
17. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
18. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
19. **Thao tác cache** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
21. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
23. **Trả kết quả ghi dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
24. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu cập nhật vai trò | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 11 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | validPerms | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Xóa dữ liệu | Xóa dữ liệu theo quy tắc nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 10] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] validPerms -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 18] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 19] Thao tác cache -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 21] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 23] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 14] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- ForbiddenException
- Phản hồi lỗi phân quyền
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- Phản hồi lỗi


---

### FR-AUTH-003 — Gán vai trò cho người dùng

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-AUTH-004 — Row-Level Security

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-CAT-001 — Quản lý loại văn bản

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo document types** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
10. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
12. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
15. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
16. **docType** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **docType** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
20. **Yêu cầu cập nhật document types** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
21. **deactivateDocType()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **activeCount** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
24. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
25. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
26. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
27. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
28. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo document types | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | docType | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | docType | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | Yêu cầu cập nhật document types | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | deactivateDocType() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / deactivateDocType() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | activeCount | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Kiểm tra trạng thái bản ghi trước khi xử lý | Không tác động DB trực tiếp |
| 24 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 25 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 26 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 12] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 10] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] docType -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] docType -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] deactivateDocType() -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] activeCount -> kết quả thành công: Tiếp tục xử lý
- [Bước 24] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 11] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409
- [Bước 14] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 25] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- BadRequestException
- Phản hồi lỗi


---

### FR-CAT-002 — Quản lý lĩnh vực (Domain)

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-CAT-003 — Quản lý mẫu tài liệu (Template)

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-WF-001 — Tạo luồng xử lý

**Tác nhân chính:** Quản trị viên

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo luồng xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
10. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
12. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
15. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
17. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
20. **Kiểm tra điều kiện nghiệp vụ** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
22. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
24. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
25. **workflow** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
26. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
27. **steps** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
28. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
29. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo luồng xử lý | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 15 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 16 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 17 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 20 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 23 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 24 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | workflow | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | steps | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 12] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 17] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 20] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 10] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 22] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 25] workflow -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] steps -> kết quả thành công: Tiếp tục xử lý
- [Bước 28] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 11] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409
- [Bước 14] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 16] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 19] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 23] Phản hồi không tìm thấy dữ liệu -> lỗi: 404

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- BadRequestException
- NotFoundException
- Phản hồi lỗi


---

### FR-WF-002 — Tạo phiên bản mới cho luồng đang sử dụng

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-WF-003 — Vô hiệu hóa luồng

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-WF-004 — Xem và mô phỏng luồng

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-DOC-001 — Tạo hồ sơ mới

**Tác nhân chính:** Nhân viên, Trưởng đơn vị

**Action nghiệp vụ:** 1. Chọn loại văn bản; hệ thống lọc danh sách luồng phù hợp.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo cases** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Error** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
13. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Error** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
17. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Error** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
22. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
23. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
24. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
25. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
26. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
27. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
28. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
29. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
30. **saveFile(mainPdfFile)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
31. **fileRecord** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
32. **saveFile(attachment)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
33. **fileRecord** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
34. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
35. **caseRecord** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
36. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
37. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
38. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
39. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
40. **caseRecord** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
41. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo cases | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Error | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 12 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 13 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | Error | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 16 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 17 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Error | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 21 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 22 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 25 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 26 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 29 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 30 | saveFile(mainPdfFile) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / saveFile() | Tuân thủ các rule nghiệp vụ của chức năng | case_files (role=main) |
| 31 | fileRecord | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | saveFile(attachment) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / saveFile() | Tuân thủ các rule nghiệp vụ của chức năng | attachment.* |
| 33 | fileRecord | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 35 | caseRecord | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 36 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 37 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 38 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 39 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 40 | caseRecord | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 41 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 9] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 13] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 17] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 18] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Error -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] Error -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] Error -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 24] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 25] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 28] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 29] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 30] saveFile(mainPdfFile) -> kết quả thành công: Tiếp tục xử lý
- [Bước 31] fileRecord -> kết quả thành công: Tiếp tục xử lý
- [Bước 32] saveFile(attachment) -> kết quả thành công: Tiếp tục xử lý
- [Bước 33] fileRecord -> kết quả thành công: Tiếp tục xử lý
- [Bước 35] caseRecord -> kết quả thành công: Tiếp tục xử lý
- [Bước 38] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 39] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 40] caseRecord -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 12] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 16] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 21] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 25] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 29] Phản hồi không tìm thấy dữ liệu -> lỗi: 404

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- Error
- BadRequestException
- NotFoundException
- Phản hồi lỗi


---

### FR-DOC-002 — Chỉnh sửa hồ sơ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-DOC-003 — Huỷ hồ sơ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-DOC-004 — Xem hồ sơ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-DOC-005 — Tìm kiếm hồ sơ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-PROC-001 — Danh sách hồ sơ cần xử lý

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-PROC-002 — Phê duyệt / Đồng ý chuyển bước

**Tác nhân chính:** Thụ lý bước với hành động review · approve

**Action nghiệp vụ:** 1. Thụ lý xem hồ sơ và tệp PDF.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo case steps** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Thực hiện hành động nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
11. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
13. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
14. **completedStep** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
17. **moveToNextStep()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
19. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
20. **Xác định assignees theo assigneeType của nextStep** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
22. **newCaseStep** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
24. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
25. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
26. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo case steps | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Thực hiện hành động nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 12 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 13 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | completedStep | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | moveToNextStep() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / moveToNextStep() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | Xác định assignees theo assigneeType của nextStep | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | newCaseStep | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 12] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Nếu Có bước tiếp theo thì nhánh A, ngược lại Hết bước — hoàn thành luồng thì nhánh B.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] Thực hiện hành động nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] completedStep -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 17] moveToNextStep() -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 20] Xác định assignees theo assigneeType của nextStep -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] newCaseStep -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 24] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 12] Phản hồi lỗi phân quyền -> lỗi: 403

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ForbiddenException
- Phản hồi lỗi phân quyền
- Phản hồi lỗi


---

### FR-PROC-003 — Trả lại hồ sơ

**Tác nhân chính:** Thụ lý bất kỳ bước nào

**Action nghiệp vụ:** 1. Nhấn "Trả lại"; nhập lý do (bắt buộc).

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo case steps** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Thực hiện hành động nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
10. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
12. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
14. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
16. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
17. **cancelledCount** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
19. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
20. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
21. **Trả kết quả ghi dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
22. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
24. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
25. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
26. **Trả kết quả ghi dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
27. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo case steps | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Thực hiện hành động nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 11 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 12 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 13 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 14 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 16 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | cancelledCount | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Trả kết quả ghi dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 15] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] Thực hiện hành động nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 10] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] cancelledCount -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 21] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 22] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 23] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 24] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 25] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 26] Trả kết quả ghi dữ liệu -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 11] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 13] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 15] Phản hồi lỗi phân quyền -> lỗi: 403

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- NotFoundException
- BadRequestException
- ForbiddenException
- Phản hồi lỗi phân quyền
- Phản hồi lỗi


---

### FR-PROC-004 — Chuyển tiếp cho người khác

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-SIGN-001 — Đặt tọa độ chữ ký

**Tác nhân chính:** Thụ lý bước có hành động `sign`

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo case steps** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **setSignaturePosition()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
9. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
11. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
13. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
15. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
18. **upsert()** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **position** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **position** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo case steps | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | setSignaturePosition() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / setSignaturePosition() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 12 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 13 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 15 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 17 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 18 | upsert() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / upsert() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 19 | position | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | position | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 14] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403
- [Bước 15] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] setSignaturePosition() -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 18] upsert() -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] position -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] position -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 8] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 12] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 14] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 17] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ForbiddenException
- Phản hồi lỗi phân quyền
- Phản hồi lỗi


---

### FR-SIGN-002 — Thực hiện ký số qua CA

**Tác nhân chính:** Thụ lý bước `sign` có chứng thư CA hợp lệ

**Action nghiệp vụ:** 1. Người ký xác nhận vị trí chữ ký → nhấn "Ký số".

**Luồng xử lý theo từng bước**
1. **Xác thực JWT** (AuthGuard) - điều kiện: Token hợp lệ; kết quả: actorId; lỗi: 401
2. **Tìm case_step** (DB) - điều kiện: Tồn tại; actionType=sign; kết quả: stepRecord; lỗi: 404/400
3. **Kiểm tra trạng thái** (—) - điều kiện: status=pending; kết quả: Tiếp tục; lỗi: 400
4. **Kiểm tra quyền** (assignees) - điều kiện: actorId thuộc list; kết quả: Tiếp tục; lỗi: 403
5. **Kiểm tra vị trí chữ ký** (DB) - điều kiện: signaturePosition tồn tại; kết quả: Tiếp tục; lỗi: 400
6. **Kiểm tra chứng thư CA** (DB (user_ca_certs)) - điều kiện: active với caProvider; kết quả: cert; lỗi: 400
7. **Xác thực chứng thư** (CA API) - điều kiện: valid, chưa hết hạn, chưa thu hồi; kết quả: Tiếp tục; lỗi: 400
8. **Đọc tệp PDF** (FileSvc) - điều kiện: —; kết quả: pdfBuffer; lỗi: 500
9. **Hash tệp trước ký** (SignSvc) - điều kiện: —; kết quả: sha256Before; lỗi: —
10. **Gọi CA thực hiện ký** (CA API) - điều kiện: Response trong 30s; kết quả: signatureData; lỗi: 503
11. **Nhúng chữ ký vào PDF** (pdf-lib) - điều kiện: —; kết quả: signedPdfBuffer; lỗi: 500
12. **Hash tệp sau ký** (SignSvc) - điều kiện: —; kết quả: sha256After; lỗi: —
13. **Lưu tệp PDF mới** (FileSvc) - điều kiện: —; kết quả: newFileRecord; lỗi: 500
14. **Lưu bản ghi chữ ký** (DB (signatures)) - điều kiện: —; kết quả: signatureRecord; lỗi: 500
15. **Ghi nhật ký kiểm toán** (Log) - điều kiện: Bao gồm sha256Before và sha256After; kết quả: DOCUMENT_SIGNED; lỗi: —
16. **Chuyển bước tiếp** (WorkflowEngine) - điều kiện: —; kết quả: case_step mới hoặc published; lỗi: 500

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo case steps | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Thực hiện nghiệp vụ ký số | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | NotFoundException/BadRequestException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 9 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 11 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 12 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 13 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 14 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 15 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Yêu cầu tạo verify cert | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 20 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 21 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 22 | readFile(mainFile.path) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / readFile() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | pdfBuffer | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | sha256Before = sha256(pdfBuffer) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / sha256() | Tuân thủ các rule nghiệp vụ của chức năng | pdfbuffer.* |
| 25 | Yêu cầu tạo sign | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | ServiceUnavailableException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 27 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Nhúng signatureData vào PDF tại tọa độ () bằng pdf-lib | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | sha256After = sha256(signedPdfBuffer) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / sha256() | Tuân thủ các rule nghiệp vụ của chức năng | signedpdfbuffer.* |
| 30 | saveFile(signedPdfBuffer) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / saveFile() | Tuân thủ các rule nghiệp vụ của chức năng | signedpdfbuffer.* |
| 31 | newFileRecord | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 33 | newCaseFile | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 34 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 35 | Thực hiện nghiệp vụ ký số | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 36 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 37 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 38 | moveToNextStep() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / moveToNextStep() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 39 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 40 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 1] Xác thực JWT -> điều kiện: Token hợp lệ; lỗi khi vi phạm: 401
- [Bước 3] Kiểm tra trạng thái -> điều kiện: status=pending; lỗi khi vi phạm: 400
- [Bước 4] Kiểm tra quyền -> điều kiện: actorId thuộc list; lỗi khi vi phạm: 403
- [Bước 5] Kiểm tra vị trí chữ ký -> điều kiện: signaturePosition tồn tại; lỗi khi vi phạm: 400
- [Bước 6] Kiểm tra chứng thư CA -> điều kiện: active với caProvider; lỗi khi vi phạm: 400
- [Bước 7] Xác thực chứng thư -> điều kiện: valid, chưa hết hạn, chưa thu hồi; lỗi khi vi phạm: 400

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 3] Kiểm tra trạng thái -> kết quả thành công: Tiếp tục
- [Bước 4] Kiểm tra quyền -> kết quả thành công: Tiếp tục
- [Bước 5] Kiểm tra vị trí chữ ký -> kết quả thành công: Tiếp tục
- [Bước 7] Xác thực chứng thư -> kết quả thành công: Tiếp tục
- [Bước 10] Gọi CA thực hiện ký -> kết quả thành công: signatureData

**Case Fail / Error**
- [Bước 1] Xác thực JWT -> lỗi: 401
- [Bước 2] Tìm case_step -> lỗi: 404/400
- [Bước 3] Kiểm tra trạng thái -> lỗi: 400
- [Bước 4] Kiểm tra quyền -> lỗi: 403
- [Bước 5] Kiểm tra vị trí chữ ký -> lỗi: 400
- [Bước 6] Kiểm tra chứng thư CA -> lỗi: 400
- [Bước 7] Xác thực chứng thư -> lỗi: 400
- [Bước 8] Đọc tệp PDF -> lỗi: 500
- [Bước 10] Gọi CA thực hiện ký -> lỗi: 503
- [Bước 11] Nhúng chữ ký vào PDF -> lỗi: 500
- [Bước 13] Lưu tệp PDF mới -> lỗi: 500
- [Bước 14] Lưu bản ghi chữ ký -> lỗi: 500
- [Bước 16] Chuyển bước tiếp -> lỗi: 500

**Danh sách lỗi rút ra từ sequence**
- NotFoundException/BadRequestException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ForbiddenException
- Phản hồi lỗi phân quyền
- ServiceUnavailableException
- Phản hồi lỗi


---

### FR-SIGN-003 — Xác minh chữ ký số

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-PUB-001 — Thực hiện ban hành

**Tác nhân chính:** Văn thư (bước `publish`)

**Action nghiệp vụ:** 1. Văn thư xem hồ sơ trong danh sách chờ ban hành.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo cases** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Thực hiện hành động nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
9. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
11. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **Thực hiện nghiệp vụ ký số** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
16. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
17. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
18. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
19. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
20. **SELECT MAX(seq) WHERE docTypeId AND YEAR(publishedAt)=currentYear** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
21. **lastSeq** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **documentNumber = renderPattern(prefixPattern, )** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
23. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
24. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
25. **Thực hiện hành động nghiệp vụ** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
26. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
27. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
28. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
29. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
30. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
31. **Thực hiện hành động nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
32. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo cases | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Thực hiện hành động nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 8 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 9 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 11 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Thực hiện nghiệp vụ ký số | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 16 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 20 | SELECT MAX(seq) WHERE docTypeId AND YEAR(publishedAt)=currentYear | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / MAX() | Tuân thủ các rule nghiệp vụ của chức năng | seq.*, publishedat.* |
| 21 | lastSeq | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 22 | documentNumber = renderPattern(prefixPattern, ) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / renderPattern() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 24 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 25 | Thực hiện hành động nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 26 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 27 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 28 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 29 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 30 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 31 | Thực hiện hành động nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 32 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 10] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Nếu Trùng số văn bản thì nhánh A, ngược lại Tự sinh từ prefixPattern thì nhánh B.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] Thực hiện hành động nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Thực hiện nghiệp vụ ký số -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 18] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 20] SELECT MAX(seq) WHERE docTypeId AND YEAR(publishedAt)=currentYear -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] lastSeq -> kết quả thành công: Tiếp tục xử lý
- [Bước 22] documentNumber = renderPattern(prefixPattern, ) -> kết quả thành công: Tiếp tục xử lý
- [Bước 25] Thực hiện hành động nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 26] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 27] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 28] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 29] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 30] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 31] Thực hiện hành động nghiệp vụ -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 8] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 10] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 15] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 19] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ForbiddenException
- Phản hồi lỗi phân quyền
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi


---

### FR-PUB-002 — Cấu hình pattern số văn bản

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-ARC-001 — Kho lưu trữ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-ARC-002 — Lịch sử phiên bản tệp PDF

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tra cứu cases** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **getFileVersions()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
5. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
6. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
8. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
11. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
12. **fileVersions** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **fileVersions** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tra cứu cases | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | getFileVersions() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / getFileVersions() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 7 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 11 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | fileVersions | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | fileVersions | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 10] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Yêu cầu tra cứu cases -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] getFileVersions() -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 6] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 7] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] fileVersions -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] fileVersions -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi phân quyền -> lỗi: 403

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- ForbiddenException
- Phản hồi lỗi phân quyền
- Phản hồi lỗi


---

### FR-ARC-003 — Xuất hồ sơ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tra cứu tệp đính kèm** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **downloadFile()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
5. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
6. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
8. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
11. **readStream(caseFile.file.path)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **fileStream** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
15. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
17. **fileStream + headers** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tra cứu tệp đính kèm | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | downloadFile() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / downloadFile() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 7 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 8 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 10 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 11 | readStream(caseFile.file.path) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / readStream() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | fileStream | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 14 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 15 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | fileStream + headers | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 10] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Yêu cầu tra cứu tệp đính kèm -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] downloadFile() -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 6] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 7] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] readStream(caseFile.file.path) -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] fileStream -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 17] fileStream + headers -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 10] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 14] Phản hồi không tìm thấy dữ liệu -> lỗi: 404

**Danh sách lỗi rút ra từ sequence**
- NotFoundException
- ForbiddenException
- Phản hồi lỗi phân quyền
- Phản hồi lỗi


---

### FR-NOTI-001 — Gửi thông báo theo sự kiện

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **emit(event:)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Xác định template thông báo theo event.type** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
4. **users** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
6. **notif** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **|** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
9. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
10. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
11. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | emit(event:) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / emit() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Xác định template thông báo theo event.type | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | users | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | users.* |
| 5 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | notif | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | | | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Nếu Lỗi gửi email thì nhánh A, ngược lại Thành công thì nhánh B.

**Case Success**
- [Bước 1] emit(event:) -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Xác định template thông báo theo event.type -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] users -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] notif -> kết quả thành công: Tiếp tục xử lý
- [Bước 7] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 8] | -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-NOTI-002 — Kiểm soát SLA và nhắc hạn

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **checkDeadlines()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
3. **warningSteps** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
6. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
7. **newOverdueSteps** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
9. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **|** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
13. **repeatSteps** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Gửi thông báo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Cập nhật dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Cập nhật dữ liệu; lỗi: —
16. **Trả kết quả xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | checkDeadlines() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / checkDeadlines() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | warningSteps | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | newOverdueSteps | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | | | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | repeatSteps | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | Gửi thông báo | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Cập nhật dữ liệu | Cập nhật dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] checkDeadlines() -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] warningSteps -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 7] newOverdueSteps -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] | -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] repeatSteps -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] Gửi thông báo -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-RPT-001 — Bảng điều hành

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tra cứu dashboard** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **getDashboard()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Thao tác cache** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **cached** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
9. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **AVG(processingTime) GROUP BY workflowId** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Tổng hợp thành dashboardDto** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Thao tác cache** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **dashboardDto** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tra cứu dashboard | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | getDashboard() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / getDashboard() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | cached | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 8 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | AVG(processingTime) GROUP BY workflowId | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / AVG() | Tuân thủ các rule nghiệp vụ của chức năng | processingtime.* |
| 15 | Tổng hợp thành dashboardDto | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Thao tác cache | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | dashboardDto | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Yêu cầu tra cứu dashboard -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] getDashboard() -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Thao tác cache -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] cached -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] AVG(processingTime) GROUP BY workflowId -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Tổng hợp thành dashboardDto -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] Thao tác cache -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] dashboardDto -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Phản hồi lỗi


---

### FR-RPT-002 — Báo cáo chi tiết theo kỳ

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tra cứu báo cáo** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Tạo dữ liệu phục vụ xử lý** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **cases** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **new Workbook() — addWorksheet("Danh sách hồ sơ")** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **addHeaders()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **addRow()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
13. **autoFitColumns(); applyStyles()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **buffer** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **excel buffer + Content-Type header** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
17. **cases** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tra cứu báo cáo | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Tạo dữ liệu phục vụ xử lý | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | cases | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | new Workbook() — addWorksheet("Danh sách hồ sơ") | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / Workbook() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | addHeaders() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / addHeaders() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | addRow() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / addRow() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | autoFitColumns(); applyStyles() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / autoFitColumns() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | buffer | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | excel buffer + Content-Type header | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | cases | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Nếu format = excel thì nhánh A, ngược lại format = json thì nhánh B.

**Case Success**
- [Bước 1] Yêu cầu tra cứu báo cáo -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] cases -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] new Workbook() — addWorksheet("Danh sách hồ sơ") -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] addHeaders() -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] addRow() -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] autoFitColumns(); applyStyles() -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] buffer -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] excel buffer + Content-Type header -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] cases -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- Phản hồi lỗi


---

### FR-RPT-003 — Báo cáo thời gian xử lý

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-PART-001 — Danh mục đối tác

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo partners** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
10. **ConflictException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **Phản hồi lỗi xung đột dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 409
12. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
13. **partner** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
15. **Trả kết quả xử lý** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
16. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **partner** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo partners | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | ConflictException | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 11 | Phản hồi lỗi xung đột dữ liệu | Phát hiện xung đột dữ liệu và chặn xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Không được vi phạm ràng buộc unique/nghiệp vụ | Không tác động DB trực tiếp |
| 12 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | partner | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Trả kết quả xử lý | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | partner | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 10] ConflictException -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] partner -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Trả kết quả xử lý -> kết quả thành công: Trả kết quả thành công
- [Bước 16] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] partner -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400
- [Bước 11] Phản hồi lỗi xung đột dữ liệu -> lỗi: 409

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- ConflictException
- Phản hồi lỗi xung đột dữ liệu
- Phản hồi lỗi


---

### FR-PART-002 — Lịch sử văn bản trao đổi

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-AI-001 — Tóm tắt tệp PDF

**Tác nhân chính:** Tất cả người dùng

**Action nghiệp vụ:** 1. Người dùng xem hồ sơ → nhấn "Tóm tắt bằng AI".

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo cases** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **summarizePdf()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
6. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
7. **ForbiddenException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
8. **Phản hồi lỗi phân quyền** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 403
9. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
10. **Trả kết quả tra cứu dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —
11. **NotFoundException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi không tìm thấy dữ liệu** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: 404
13. **readFile(fileRecord.path)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **pdfBuffer** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **Trích xuất văn bản từ PDF bằng pdf-parse** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **text = parsedText.trim()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
18. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
19. **Cắt bớt text nếu > 8000 tokens** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
20. **Yêu cầu tạo v1** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
21. **ServiceUnavailableException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
22. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
23. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo cases | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | summarizePdf() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / summarizePdf() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 7 | ForbiddenException | Trả phản hồi lỗi theo quy ước API | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 8 | Phản hồi lỗi phân quyền | Kiểm tra quyền nghiệp vụ của người thực hiện | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc đúng quyền theo chức năng | Không tác động DB trực tiếp |
| 9 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Trả kết quả tra cứu dữ liệu | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | NotFoundException | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 12 | Phản hồi không tìm thấy dữ liệu | Phát hiện thiếu dữ liệu bắt buộc | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bản ghi tham chiếu phải tồn tại | Không tác động DB trực tiếp |
| 13 | readFile(fileRecord.path) | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / readFile() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | pdfBuffer | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | Trích xuất văn bản từ PDF bằng pdf-parse | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | text = parsedText.trim() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / trim() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 19 | Cắt bớt text nếu > 8000 tokens | Kiểm tra định danh và phiên đăng nhập hợp lệ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Bắt buộc token hợp lệ, còn hạn | Không tác động DB trực tiếp |
| 20 | Yêu cầu tạo v1 | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 21 | ServiceUnavailableException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 22 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 23 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 8] Phản hồi lỗi phân quyền -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: 403

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] summarizePdf() -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 7] ForbiddenException -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Trả kết quả tra cứu dữ liệu -> kết quả thành công: Trả kết quả thành công
- [Bước 11] NotFoundException -> kết quả thành công: Tiếp tục xử lý
- [Bước 12] Phản hồi không tìm thấy dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] readFile(fileRecord.path) -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] pdfBuffer -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] Trích xuất văn bản từ PDF bằng pdf-parse -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] text = parsedText.trim() -> kết quả thành công: Tiếp tục xử lý
- [Bước 17] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 19] Cắt bớt text nếu > 8000 tokens -> kết quả thành công: Tiếp tục xử lý
- [Bước 21] ServiceUnavailableException -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 8] Phản hồi lỗi phân quyền -> lỗi: 403
- [Bước 12] Phản hồi không tìm thấy dữ liệu -> lỗi: 404
- [Bước 18] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- ForbiddenException
- Phản hồi lỗi phân quyền
- NotFoundException
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- ServiceUnavailableException
- Phản hồi lỗi


---

### FR-AI-002 — Chat hỗ trợ soạn thảo

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. Chưa có bảng bước xử lý chi tiết trong SRS cho mục này.

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
_Chưa có dữ liệu sequence để lập bảng đặc tả nghiệp vụ._

**Các case Validation**
- Không tách riêng mục validation trong bảng bước.

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- Thành công cuối cùng: hệ thống trả kết quả hợp lệ cho người dùng.

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-AI-003 — Tra cứu văn bản bằng ngôn ngữ tự nhiên

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Yêu cầu tạo ai** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **naturalLanguageSearch()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **BadRequestException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Yêu cầu tạo v1** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
9. **Fallback — dùng query thô làm keyword** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
11. **cases** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Yêu cầu tạo ai | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | naturalLanguageSearch() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / naturalLanguageSearch() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | BadRequestException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Xử lý an toàn lỗi hệ thống, rollback khi cần | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Yêu cầu tạo v1 | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | Fallback — dùng query thô làm keyword | Tra cứu dữ liệu phục vụ xử lý | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | cases | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] naturalLanguageSearch() -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] BadRequestException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] Fallback — dùng query thô làm keyword -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] cases -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- BadRequestException
- Phản hồi lỗi dữ liệu đầu vào
- Phản hồi lỗi


---

### FR-LOG-001 — Ghi nhật ký thao tác

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Chuẩn hóa dữ liệu nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **Ghi dữ liệu mới** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
5. **logEntry** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **Trả kết quả thành công** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả kết quả thành công; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Chuẩn hóa dữ liệu nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | Ghi dữ liệu mới | Tạo mới dữ liệu nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | logEntry | Ghi nhận vết kiểm toán nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | Trả kết quả thành công | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Không có nhánh if/else rõ ràng trong sequence.

**Case Success**
- [Bước 1] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Chuẩn hóa dữ liệu nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] logEntry -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] Trả kết quả thành công -> kết quả thành công: Trả kết quả thành công

**Case Fail / Error**
- Chưa khai báo lỗi chi tiết trong bảng bước.

**Danh sách lỗi rút ra từ sequence**
- Lỗi được tổng hợp từ cột "Lỗi" trong bảng bước.


---

### FR-LOG-002 — Xem và tìm kiếm nhật ký

**Tác nhân chính:** Người dùng nghiệp vụ

**Action nghiệp vụ:** Thực hiện tác vụ theo chức năng đã chọn và nhận phản hồi từ hệ thống.

**Luồng xử lý theo từng bước**
1. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
2. **Ghi nhật ký nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
3. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
4. **searchLogs(filters, format)** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
5. **Kiểm tra điều kiện nghiệp vụ** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
6. **ValidationException** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
7. **Phản hồi lỗi dữ liệu đầu vào** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: 400
8. **Truy vấn dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Đọc dữ liệu; lỗi: —
9. **logs** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
10. **Thống kê dữ liệu** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
11. **total** (Cơ sở dữ liệu) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
12. **Tạo workbook — addSheet("Nhật ký kiểm toán")** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tạo dữ liệu; lỗi: —
13. **addHeaders()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
14. **addRow()** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
15. **buffer** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
16. **excel buffer** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Tiếp tục xử lý; lỗi: —
17. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —
18. **Phản hồi lỗi** (Hệ thống) - điều kiện: Theo quy tắc nghiệp vụ của chức năng; kết quả: Trả lỗi cho người dùng; lỗi: —

**Bảng đặc tả nghiệp vụ (bám 1-1 theo Sequence)**
| # | Bước trên Sequence | Ý nghĩa nghiệp vụ | API/Hàm tác động | Validation/Nghiệp vụ đáng chú ý | Tác động DB (bảng.trường) |
|---|---|---|---|---|---|
| 1 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 2 | Ghi nhật ký nghiệp vụ | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 3 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 4 | searchLogs(filters, format) | Ghi nhận vết kiểm toán nghiệp vụ | Nội bộ hệ thống / searchLogs() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 5 | Kiểm tra điều kiện nghiệp vụ | Thực hiện kiểm tra điều kiện/ràng buộc đầu vào | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 6 | ValidationException | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 7 | Phản hồi lỗi dữ liệu đầu vào | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Dữ liệu đầu vào đúng schema + rule nghiệp vụ | Không tác động DB trực tiếp |
| 8 | Truy vấn dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 9 | logs | Ghi nhận vết kiểm toán nghiệp vụ | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 10 | Thống kê dữ liệu | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 11 | total | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 12 | Tạo workbook — addSheet("Nhật ký kiểm toán") | Tạo mới dữ liệu nghiệp vụ | Nội bộ hệ thống / addSheet() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 13 | addHeaders() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / addHeaders() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 14 | addRow() | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Nội bộ hệ thống / addRow() | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 15 | buffer | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 16 | excel buffer | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 17 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |
| 18 | Phản hồi lỗi | Thực hiện bước xử lý nghiệp vụ theo luồng chức năng | Theo service nghiệp vụ / Theo hàm xử lý nội bộ | Tuân thủ các rule nghiệp vụ của chức năng | Không tác động DB trực tiếp |

**Các case Validation**
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> điều kiện: Theo quy tắc nghiệp vụ của chức năng; lỗi khi vi phạm: —

**Nhánh if/else**
- Nếu format = excel thì nhánh A, ngược lại format = json thì nhánh B.

**Case Success**
- [Bước 1] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 2] Ghi nhật ký nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 3] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 4] searchLogs(filters, format) -> kết quả thành công: Tiếp tục xử lý
- [Bước 5] Kiểm tra điều kiện nghiệp vụ -> kết quả thành công: Tiếp tục xử lý
- [Bước 6] ValidationException -> kết quả thành công: Tiếp tục xử lý
- [Bước 9] logs -> kết quả thành công: Tiếp tục xử lý
- [Bước 10] Thống kê dữ liệu -> kết quả thành công: Tiếp tục xử lý
- [Bước 11] total -> kết quả thành công: Tiếp tục xử lý
- [Bước 13] addHeaders() -> kết quả thành công: Tiếp tục xử lý
- [Bước 14] addRow() -> kết quả thành công: Tiếp tục xử lý
- [Bước 15] buffer -> kết quả thành công: Tiếp tục xử lý
- [Bước 16] excel buffer -> kết quả thành công: Tiếp tục xử lý

**Case Fail / Error**
- [Bước 7] Phản hồi lỗi dữ liệu đầu vào -> lỗi: 400

**Danh sách lỗi rút ra từ sequence**
- ValidationException
- Phản hồi lỗi dữ liệu đầu vào
- Phản hồi lỗi

