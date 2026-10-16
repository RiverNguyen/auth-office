import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/supplierAuthClient', () => ({
  resolveSupplierBaseUrl: () => 'https://supplier.example',
  default: {},
}));

vi.mock('@/utils/authTokenStorage', () => ({
  getSupplierAccessToken: () => null,
}));

import {
  avatarZipPath,
  decodeProfileImage,
  resolveProfileImageUrl,
} from './UserListPage';

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('resolveProfileImageUrl', () => {
  it('keeps absolute urls and prefixes relative paths with the supplier host', () => {
    expect(resolveProfileImageUrl('  ')).toBe('');
    expect(resolveProfileImageUrl('https://cdn.example/a.png')).toBe(
      'https://cdn.example/a.png',
    );
    expect(resolveProfileImageUrl('/storage/a.png')).toBe(
      'https://supplier.example/storage/a.png',
    );
    expect(resolveProfileImageUrl('storage/a.png')).toBe(
      'https://supplier.example/storage/a.png',
    );
  });

  it('decodes a base64 avatar without turning it into a URL', () => {
    const fromData = decodeProfileImage(`data:image/png;base64,${PNG_1X1}`);
    const fromRaw = decodeProfileImage(PNG_1X1);
    expect(fromData?.contentType).toBe('image/png');
    expect(fromRaw?.bytes).toEqual(fromData?.bytes);
    expect(resolveProfileImageUrl(`data:image/png;base64,${PNG_1X1}`)).toBe('');
    expect(resolveProfileImageUrl(PNG_1X1)).toBe('');
  });

  it('names the zip file from the original type, without re-encoding', () => {
    expect(avatarZipPath('nguyen.a', 'image/jpeg', 'https://cdn/a.png')).toBe(
      'avatars/nguyen.a.jpg',
    );
    expect(avatarZipPath('nguyen a', '', 'https://cdn/a.PNG?x=1')).toBe(
      'avatars/nguyen_a.png',
    );
  });
});
