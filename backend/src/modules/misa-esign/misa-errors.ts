import { BadRequestException } from '@nestjs/common';

/**
 * Mã lỗi ổn định cho client (mobile/web) — response 400: { statusCode, message, code, data: null }.
 * message vẫn là tiếng Việt để hiển thị; client rẽ nhánh theo code, không dò message.
 */
export type MisaErrorCode =
  | 'MISA_APP_NOT_CONFIGURED' // admin chưa bật/cấu hình ứng dụng MISA_ESIGN
  | 'MISA_NOT_CONFIGURED' // người dùng chưa lưu tài khoản MISA (thiếu username/mật khẩu)
  | 'MISA_OTP_REQUIRED' // tài khoản MISA bật OTP đăng nhập (quy định: phải tắt)
  | 'MISA_AUTH_FAILED' // sai mật khẩu, tài khoản khoá, phiên/token hết hạn
  | 'MISA_CERT_NOT_FOUND' // không thấy chứng thư / chứng thư thiếu dữ liệu
  | 'MISA_NO_SIGNATURE_IMAGE' // chưa có ảnh chữ ký mẫu
  | 'MISA_NO_SIGNATURE_POSITION' // file chưa đặt vị trí chữ ký (save-draft)
  | 'MISA_FILE_NOT_FOUND' // văn bản không có PDF / attachmentId sai
  | 'MISA_SESSION_NOT_FOUND' // finalize: không thấy phiên initiate tương ứng
  | 'MISA_TX_PENDING' // finalize khi người ký chưa xác nhận
  | 'MISA_TX_REJECTED' // người ký từ chối trên app MISA
  | 'MISA_TX_EXPIRED' // giao dịch hết hạn
  | 'MISA_TX_FAILED' // giao dịch lỗi / trạng thái không xác định
  | 'MISA_PROVIDER_ERROR'; // MISA trả lỗi hoặc phản hồi không hợp lệ

export const misaError = (code: MisaErrorCode, message: string) =>
  new BadRequestException({ statusCode: 400, message, code });

/** Trạng thái giao dịch (từ status/:txId) → mã lỗi khi finalize mà chưa success. */
export const misaTxErrorCode = (status: string): MisaErrorCode =>
  status === 'pending'
    ? 'MISA_TX_PENDING'
    : status === 'rejected'
      ? 'MISA_TX_REJECTED'
      : status === 'expired'
        ? 'MISA_TX_EXPIRED'
        : 'MISA_TX_FAILED';
