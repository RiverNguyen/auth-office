import {
  decodeCursor,
  encodeCursor,
  toMobileActions,
  toMobileItem,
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

  it('only gives actions matching the caller pending step', () => {
    expect(
      toMobileActions('document.pending_sign', 5521, 'sign').map((a) => a.key),
    ).toEqual(['sign', 'reject']);
    expect(
      toMobileActions('document.pending_review', 5521, 'review').map(
        (a) => a.key,
      ),
    ).toEqual(['approve', 'reject']);
    expect(toMobileActions('document.pending_sign', 5521, 'review')).toEqual(
      [],
    );
    expect(toMobileActions('document.pending_sign', 5521, undefined)).toEqual(
      [],
    );
  });

  it('formats items per A7 and hides body of non-public documents', () => {
    const row = {
      id: 7,
      title: '🔵 Văn bản cần Duyệt',
      message: 'Văn bản "Kế hoạch mật" đang chờ bạn xét duyệt',
      mobileType: 'document.pending_review',
      ...doc,
      isRead: false,
      createdAt: new Date('2026-11-12T01:10:00Z'),
    };
    const item = toMobileItem(row, 'review', 'cong_khai');
    expect(item).toMatchObject({
      id: '7',
      source: 'boffice',
      type: 'document.pending_review',
      body: row.message,
      url: '/system/signing/5521?from=review',
      read: false,
      created_at: '2026-11-12T08:10:00+07:00',
    });
    expect(item.actions[0].ref).toEqual({ kind: 'document', id: '5521' });
    expect(toMobileItem(row, undefined, 'mat').body).toBe(
      'Bạn có văn bản mới cần xử lý.',
    );
    expect(toMobileItem(row, undefined, undefined).body).toBe(
      'Bạn có văn bản mới cần xử lý.',
    );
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
