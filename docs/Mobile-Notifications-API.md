# API Thông báo Mobile (B-Office)

Theo tài liệu **"BATECO · Thông báo mobile · B-Office" (02/12/2026)** và **"API Mobile notification tokens"** của Gateway.
Code nguồn: `backend/src/modules/notifications/` (`mobile-notifications.*`, `mobile-notification.mapper.ts`, `mobile-push.interceptor.ts`).

## 1. Quy ước chung

| Mục | Quy định |
|---|---|
| Base URL | `{B_OFFICE_HOST}/api/mobile/v1` (bản `/api/mobile/v1/mobile/notifications*` chỉ còn là alias, không dùng) |
| Xác thực | `Authorization: Bearer <token mobile do Auth Gateway cấp>` (Swagger: `MobileBearerAuth`). Cookie JWT web không dùng được dưới `/api/mobile/`. |
| `user_id` | id user Bateco Supplier (`dbo.users.id`, = `supplierUserId` của phiên, = `user_id` của Gateway), chuỗi khớp `^[1-9]\d{0,17}$`. Không dùng id nhân viên. |
| Thời gian | ISO 8601 có `+07:00`. |
| `title` / `body` | ≤ 100 / ≤ 240 ký tự, văn bản thuần, không URL. |
| `type`, `url` | Chỉ các cặp trong bảng mục 5. `url` là path trong app bắt đầu bằng `/`, hoặc `null`. |
| Body thành công | 4 route thông báo trả **object gốc**, không bọc `{ statusCode, message, data }`. |

## 2. Danh sách: `GET /notifications`

| Query | Quy định |
|---|---|
| `limit` | Mặc định 20, tối đa 50. Thiếu, sai hoặc < 1 → 20; > 50 → 50. |
| `cursor` | Lấy nguyên văn từ `next_cursor` trang trước. Cursor hỏng → trả trang đầu. |
| `unread=true` | Chỉ lấy chưa đọc. |

**200**

```json
{
  "items": [
    {
      "id": "11672",
      "source": "boffice",
      "type": "document.sent_back",
      "title": "Văn bản TEST-S124-008 bị trả lại",
      "body": "Văn bản cần bạn chỉnh và trình ký lại.",
      "url": "/system/documents/389",
      "read": false,
      "created_at": "2026-12-02T09:30:00+07:00",
      "actions": []
    }
  ],
  "next_cursor": "eyJ0Ijo...",
  "unread": 3
}
```

- Mới nhất trước. 9 trường của item luôn có mặt; `url` có thể `null`; `actions` hiện luôn là `[]`.
- `id` chuỗi ≤ 64, trùng `id` trong khoá `push`. `read` dùng chung web và app.
- `next_cursor` là `null` khi hết dữ liệu. `unread` = tổng chưa đọc của người gọi trên mọi trang.

**Nội dung** — văn bản có Độ mật (`confidentiality`) khác `cong_khai`: dùng câu chung, không lộ số, trích yếu hay lý do.

| `type` | Công khai (ví dụ) | Không công khai |
|---|---|---|
| `document.sent_back` | `Văn bản TEST-S124-008 bị trả lại` / `Văn bản cần bạn chỉnh và trình ký lại. Lý do: …` | `Văn bản bị trả lại` / `Văn bản của bạn bị trả lại, cần chỉnh và trình ký lại.` |
| `document.pending_sign` | tiêu đề/nội dung gốc (đã bỏ tiền tố `[...] - `, câu "Bấm vào đường dẫn…") | `Văn bản cần ký` / `Bạn có văn bản mới cần xử lý.` |
| `document.pending_review` | như trên | `Văn bản cần xem xét` / `Bạn có văn bản mới cần xử lý.` |
| `document.status_changed` | như trên | `Văn bản có cập nhật` / `Văn bản của bạn có cập nhật trạng thái.` |

## 3. Đã đọc, đọc tất cả, đếm chưa đọc

| Route | 200 |
|---|---|
| `PUT /notifications/{id}/read` | `{ "id": "11672", "read": true }`. Gọi lại vẫn 200. |
| `PUT /notifications/mark-all-read` | `{ "read": true }` |
| `POST /notifications/unread-counts` | Ví dụ dưới |

```json
{ "user_ids": ["501", "502"] }
```

```json
{ "items": [ { "user_id": "501", "unread": 5 }, { "user_id": "502", "unread": 0 } ] }
```

- Mọi user đã đăng nhập gọi được cho id bất kỳ (app người thao tác hỏi badge cho người nhận). Chỉ trả số đếm.
- `user_ids` 1–100, không trùng, đúng regex mục 1; sai → 400 `VALIDATION_ERROR`.
- Trả đủ mọi id, đúng thứ tự; người không có tài khoản ở B-Office → 0.
- Số của một người bằng `unread` người đó thấy ở danh sách, kể cả thông báo vừa tạo.
- 60 request/phút mỗi người gọi; vượt → 429 `RATE_LIMITED` + header `Retry-After`.

## 4. Lỗi của 4 route thông báo

Giữ envelope lỗi, thêm `code`. App đọc HTTP status và `code`, không hiện `message`.

```json
{ "statusCode": 404, "message": "Notification #999 not found", "data": null, "code": "NOTIFICATION_NOT_FOUND" }
```

| HTTP | `code` | Khi nào |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body `unread-counts` sai. |
| 404 | `NOTIFICATION_NOT_FOUND` | Đánh dấu đọc id không có, không thuộc người gọi, hoặc sai định dạng. |
| 429 | `RATE_LIMITED` | `unread-counts` quá 60/phút. |
| 503 | `UNREAD_COUNT_UNAVAILABLE` | `unread-counts` không tra được người dùng Supplier. App ẩn badge, không hiện 0. |
| 401, 403, 503 | Mã mobile hiện có | Như mọi route `/api/mobile/` (body `{ "error", "code" }`): `MOBILE_TOKEN_MISSING`, `MOBILE_TOKEN_INVALID`, `MOBILE_TOKEN_EXPIRED`, `MOBILE_SESSION_REVOKED`, `MOBILE_APP_NOT_ALLOWED`, `TOKEN_APP_MISMATCH`, `PASSWORD_CHANGE_REQUIRED`, `MOBILE_APP_SESSION_UNAVAILABLE`. |

## 5. Khoá `push` trong response thao tác

Chỉ trên các route ghi dưới đây khi gọi qua `/api/mobile/v1` và trả 2xx. Đặt ở gốc body, cạnh các khoá đang có. Không có gì để gửi thì **không có** khoá `push`.

`POST /approvals/{id}/approve`, `reject`, `send-back`, `delegate`; `POST /signatures/{id}/sign`, `finalize`, `finalize-otp`, `reject`.

```json
{
  "statusCode": 201,
  "message": "Thành công",
  "data": { "...": "kết quả như hiện tại" },
  "push": {
    "v": 1,
    "notifications": [
      {
        "id": "11672",
        "source": "boffice",
        "type": "document.sent_back",
        "title": "Văn bản TEST-S124-008 bị trả lại",
        "body": "Văn bản cần bạn chỉnh và trình ký lại.",
        "url": "/system/documents/389",
        "channel": "requests",
        "created_at": "2026-12-02T09:31:00+07:00",
        "actions": [],
        "recipients": [
          {
            "user_id": "502",
            "tokens": [
              { "token": "ExponentPushToken[xxxxxxxx]", "platform": "ios" },
              { "token": "ExponentPushToken[xxxxxxxx]", "platform": null }
            ]
          }
        ]
      }
    ]
  }
}
```

- `id`, `title`, `body`, `url`, `created_at` giống hệt dòng danh sách của người nhận. `v` là 1; `channel`, `actions` luôn có.
- Không gửi cho người vừa thao tác. Người không có token → bỏ người đó; thông báo không còn người nhận → bỏ thông báo.
- Giới hạn 20 thông báo, 200 người nhận, 500 token cả khoá; vượt → bỏ khoá.
- Response có `push` đặt `Cache-Control: no-store`.

| `type` | `url` | `channel` | Người nhận |
|---|---|---|---|
| `document.pending_sign` | `/system/signing/{docId}` | `approvals` | Người được giao bước ký |
| `document.pending_review` | `/system/signing/{docId}?from=review` | `approvals` | Người được giao bước xem xét |
| `document.sent_back` | `/system/documents/{docId}` | `requests` | Người tạo hoặc bước trước |
| `document.status_changed` | `/system/documents/{docId}` | `requests` | Người tạo văn bản |
| `system.announcement` | `null` | `default` | Chỉ danh sách, không push |

## 6. Lấy token từ Gateway (phía server)

```
POST {LOGIN_URL}/mobile/auth/notification-tokens
Authorization: Bearer <token mobile của request thao tác (chuyển tiếp nguyên header)>
{ "user_ids": ["501", "502"] }
```

| Mục | Quy định |
|---|---|
| Cấu hình | `LOGIN_URL` sẵn có. Token là Bearer token mobile app gửi trong request thao tác; B-Office chuyển tiếp, không lưu, không log. Gateway từ chối → không có khoá `push`. |
| Gọi | Một lần mỗi response, với hợp mọi người nhận (đã bỏ người thao tác, gộp trùng). Hơn 200 id → không gọi. Timeout 2 giây, không thử lại. |
| Đổi sang khoá push | `mobile_notification_token` → `token`; `platform` chữ thường, khác `ios`/`android` → `null`; bỏ token trùng và token không khớp `^ExponentPushToken\[[^\]]+\]$`. |
| Lỗi | 401, 403, 422, 5xx, timeout, JSON sai → nghiệp vụ vẫn 2xx, bỏ khoá `push`, log warn (status, số id). Không log token. |

Thay route cũ `/internal/device-tokens/lookup`. Gateway trả cả token của máy đã gỡ app; B-Office không lọc thêm.
