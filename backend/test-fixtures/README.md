# Fixtures kiểm thử upload an toàn

- `sample-pe.exe.jpg` — bytes đầu kiểu PE (MZ) + đuôi `.jpg` giả.
  Dùng để xác nhận hệ thống **từ chối** cả double-extension lẫn nội dung thực thi
  (kể cả khi Windows ẩn đuôi `.exe`).

Không đưa các file này vào thư mục upload production.
