import { parseClamdReply } from './virus-scan.service';

describe('parseClamdReply', () => {
  it('accepts OK', () => {
    expect(parseClamdReply('stream: OK\0')).toBe('ok');
    expect(parseClamdReply('stream: OK')).toBe('ok');
  });

  it('returns virus name on FOUND', () => {
    expect(parseClamdReply('stream: Eicar-Test-Signature FOUND')).toBe(
      'Eicar-Test-Signature',
    );
  });

  it('throws on unexpected reply', () => {
    expect(() => parseClamdReply('stream: ERROR')).toThrow(/ERROR/);
  });
});
