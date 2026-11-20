import {
  hasBofficeAbilities,
  hashMobileAccessToken,
  isBlockedMobileAuthPath,
  isPast,
  rewriteMobileUrl,
  singleFlight,
} from './mobile-access.util';

describe('mobile access adapter', () => {
  it('hashes the mobile token as lowercase hex', () => {
    const hash = hashMobileAccessToken('plain-token', 'hash-key');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(hashMobileAccessToken('plain-token', 'hash-key'));
    expect(hash).not.toBe(hashMobileAccessToken('other', 'hash-key'));
  });

  it('requires both PAT abilities', () => {
    expect(hasBofficeAbilities(['api:access', 'boffice:access'])).toBe(true);
    expect(hasBofficeAbilities('["api:access","portal:access"]')).toBe(false);
    expect(hasBofficeAbilities(null)).toBe(false);
  });

  it('maps /api/mobile/* onto the existing API', () => {
    expect(rewriteMobileUrl('/api/mobile/v1/documents?page=1')).toEqual({
      path: '/api/v1/documents',
      search: '?page=1',
    });
    expect(rewriteMobileUrl('/api/mobile/documents')).toEqual({
      path: '/api/v1/documents',
      search: '',
    });
    expect(rewriteMobileUrl('/api/mobile/api/v1/users/1')).toEqual({
      path: '/api/v1/users/1',
      search: '',
    });
    expect(rewriteMobileUrl('/api/mobile/uploads/signed/a.pdf')).toEqual({
      path: '/uploads/signed/a.pdf',
      search: '',
    });
    expect(rewriteMobileUrl('/api/v1/documents')).toBeNull();
    expect(rewriteMobileUrl('/api/mobile/v1/notifications?limit=5')).toEqual({
      path: '/api/v1/mobile/notifications',
      search: '?limit=5',
    });
    expect(rewriteMobileUrl('/api/mobile/v1/notifications/12/read')?.path).toBe(
      '/api/v1/mobile/notifications/12/read',
    );
    expect(rewriteMobileUrl('/api/mobile/v1/notifications/unread-counts')?.path).toBe(
      '/api/v1/mobile/notifications/unread-counts',
    );
    expect(rewriteMobileUrl('/api/mobile/v1/notifications/preferences')?.path).toBe(
      '/api/v1/notifications/preferences',
    );
    expect(isBlockedMobileAuthPath('/api/v1/auth/login')).toBe(true);
    expect(isBlockedMobileAuthPath('/api/v1/auth/change-password')).toBe(true);
    expect(isBlockedMobileAuthPath('/api/v1/auth/logout')).toBe(true);
    expect(isBlockedMobileAuthPath('/api/v1/auth/profile')).toBe(false);
    expect(isBlockedMobileAuthPath('/api/v1/auth/my-permissions')).toBe(false);
  });

  it('treats null expiry as still valid', () => {
    expect(isPast(null)).toBe(false);
    expect(isPast('2000-01-01T00:00:00.000Z', Date.parse('2020-01-01'))).toBe(true);
  });

  it('runs one downstream refresh for concurrent callers', async () => {
    const flights = new Map<string, Promise<number>>();
    let calls = 0;
    const run = () =>
      singleFlight(flights, '1:2', async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return calls;
      });
    const [a, b] = await Promise.all([run(), run()]);
    expect(calls).toBe(1);
    expect(a).toBe(1);
    expect(b).toBe(1);
  });
});
