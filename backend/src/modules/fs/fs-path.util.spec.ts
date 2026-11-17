import { BadRequestException } from '@nestjs/common';
import {
  isSameOrInside,
  joinFsPath,
  nextFreeFsName,
  normalizeFsName,
} from './fs-path.util';

describe('fs-path.util', () => {
  it('joinFsPath', () => {
    expect(joinFsPath(null, 'A')).toBe('/A');
    expect(joinFsPath('/', 'A')).toBe('/A');
    expect(joinFsPath('/A/B', 'c.pdf')).toBe('/A/B/c.pdf');
  });

  it('isSameOrInside chặn move vòng nhưng không nhầm tiền tố tên', () => {
    expect(isSameOrInside('/A', '/A')).toBe(true);
    expect(isSameOrInside('/A/B', '/A')).toBe(true);
    expect(isSameOrInside('/AB', '/A')).toBe(false);
  });

  it('normalizeFsName', () => {
    expect(normalizeFsName('  a.pdf ')).toBe('a.pdf');
    for (const bad of ['', '..', 'a/b', 'a\\b', 'a\nb', 'x'.repeat(256)]) {
      expect(() => normalizeFsName(bad)).toThrow(BadRequestException);
    }
  });

  it('nextFreeFsName', () => {
    const taken = new Set(['a.pdf', 'a (1).pdf', 'docs', 'v1.0']);
    expect(nextFreeFsName('b.pdf', taken)).toBe('b.pdf');
    expect(nextFreeFsName('A.PDF', taken)).toBe('A (2).PDF');
    expect(nextFreeFsName('docs', taken, true)).toBe('docs (1)');
    expect(nextFreeFsName('v1.0', taken, true)).toBe('v1.0 (1)');
    expect(nextFreeFsName('.env', new Set(['.env']))).toBe('.env (1)');
  });
});
