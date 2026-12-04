import {
  decodeCursor,
  encodeCursor,
  toMobileItem,
  toMobileText,
  mobileTypeForStep,
  toMobileType,
  toVnIso,
} from './mobile-notification.mapper';

const doc = { referenceType: 'document', referenceId: 5521 };

describe('mobile notification mapper', () => {
  it('classifies by stored mobile_type', () => {
    expect(mobileTypeForStep('sign')).toBe('document.pending_sign');
    expect(mobileTypeForStep('initial_sign')).toBe('document.pending_sign');
    expect(mobileTypeForStep('approve')).toBe('document.pending_sign');
    expect(mobileTypeForStep('review')).toBe('document.pending_review');
    expect(mobileTypeForStep('publish')).toBe('document.pending_review');
    expect(toMobileType({ ...doc, mobileType: 'document.sent_back' })).toBe(
      'document.sent_back',
    );
    expect(toMobileType({ ...doc, mobileType: null })).toBe(
      'document.status_changed',
    );
    expect(
      toMobileType({
        referenceType: 'deadline_reminder_manual',
        referenceId: 9,
        mobileType: null,
      }),
    ).toBe('system.announcement');
    expect(
      toMobileType({
        referenceType: null,
        referenceId: null,
        mobileType: null,
      }),
    ).toBe('system.announcement');
  });

  it('formats items and hides content of non-public documents', () => {
    const row = {
      id: 7,
      title: '[KQ trình ký] - Văn bản [TEST-S124-008] bị trả lại',
      message:
        'Văn bản [TEST-S124-008] bị trả lại. Bấm vào đường dẫn để trình ký lại văn bản cập nhật. Lý do: Sai số liệu',
      mobileType: 'document.sent_back',
      ...doc,
      isRead: false,
      createdAt: new Date('2026-11-12T01:10:00Z'),
    };
    expect(toMobileItem(row, 'cong_khai')).toEqual({
      id: '7',
      source: 'boffice',
      type: 'document.sent_back',
      title: 'Văn bản TEST-S124-008 bị trả lại',
      body: 'Văn bản cần bạn chỉnh và trình ký lại. Lý do: Sai số liệu',
      url: '/system/documents/5521',
      read: false,
      created_at: '2026-11-12T08:10:00+07:00',
      actions: [],
    });
    for (const conf of ['mat', undefined]) {
      expect(toMobileItem(row, conf)).toMatchObject({
        title: 'Văn bản bị trả lại',
        body: 'Văn bản của bạn bị trả lại, cần chỉnh và trình ký lại.',
      });
    }
    const review = { ...row, mobileType: 'document.pending_review' };
    expect(toMobileItem(review, 'cong_khai').url).toBe(
      '/system/signing/5521?from=review',
    );
    expect(
      toMobileText(
        'Văn bản [X-1] đã được phát hành. Bấm vào đường dẫn để xem chi tiết văn bản.',
      ),
    ).toBe('Văn bản X-1 đã được phát hành.');
    expect(toVnIso(new Date('2026-11-12T17:30:00Z'))).toBe(
      '2026-11-13T00:30:00+07:00',
    );
  });

  it('round-trips cursor and rejects garbage', () => {
    const row = { id: 42, createdAt: new Date('2026-11-12T01:10:00.123Z') };
    expect(decodeCursor(encodeCursor(row))).toEqual({
      t: row.createdAt,
      i: 42,
    });
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(undefined)).toBeNull();
  });
});
