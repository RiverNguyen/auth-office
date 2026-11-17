import { misaSessionFiles, pickMisaSignature } from './misa-esign.service';

const doc = (id: string) => ({ documentId: id }) as any;

describe('MISA ký nhiều PDF trong 1 giao dịch', () => {
  it('phiên cũ chỉ có 1 file vẫn đọc được', () => {
    expect(misaSessionFiles({ attachmentId: 7, hashDoc: doc('DOC-1-7') } as any)).toEqual([
      { attachmentId: 7, hashDoc: doc('DOC-1-7') },
    ]);
  });

  it('nhiều file: lấy đúng chữ ký theo DocumentId, không đoán khi thiếu', () => {
    const status = {
      signatures: [
        { DocumentId: 'DOC-1-8', signature: 'sig8' },
        { documentId: 'DOC-1-7', signature: 'sig7' },
      ],
      signatureHash: 'khac',
    };
    expect(pickMisaSignature(doc('DOC-1-7'), status, false)).toBe('sig7');
    expect(pickMisaSignature(doc('DOC-1-8'), status, false)).toBe('sig8');
    // File thứ 3 MISA không trả chữ ký → undefined (không gắn chữ ký của file khác)
    expect(pickMisaSignature(doc('DOC-1-9'), status, false, 'client')).toBeUndefined();
  });

  it('1 file: giữ cách cũ (chữ ký client gửi / chữ ký đầu tiên)', () => {
    expect(pickMisaSignature(doc('X'), { signatures: [{ signature: 's0' }] }, true)).toBe('s0');
    expect(pickMisaSignature(doc('X'), { signatures: [] }, true, 'client')).toBe('client');
    expect(pickMisaSignature(doc('X'), { signatureHash: 'h' }, true)).toBe('h');
  });
});

import { misaError, misaTxErrorCode } from './misa-errors';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter';

describe('Mã lỗi MISA ổn định', () => {
  it('response 400 có code + message tiếng Việt', () => {
    const json = jest.fn();
    const res = { headersSent: false, status: jest.fn(() => ({ json })) };
    const host = { switchToHttp: () => ({ getResponse: () => res }) } as any;
    new HttpExceptionFilter().catch(misaError('MISA_OTP_REQUIRED', 'Cần OTP'), host);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ statusCode: 400, message: 'Cần OTP', code: 'MISA_OTP_REQUIRED', data: null });
  });

  it('trạng thái giao dịch → mã lỗi finalize', () => {
    expect(['pending', 'rejected', 'expired', 'failed', 'unknown'].map(misaTxErrorCode)).toEqual([
      'MISA_TX_PENDING',
      'MISA_TX_REJECTED',
      'MISA_TX_EXPIRED',
      'MISA_TX_FAILED',
      'MISA_TX_FAILED',
    ]);
  });
});
