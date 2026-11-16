import { mergePermissionOverrides } from './permission-overrides.util';

describe('mergePermissionOverrides', () => {
  it('giữ nguyên quyền vai trò khi không có quyền riêng', () => {
    expect(mergePermissionOverrides(['DOC_VIEW'], [])).toEqual(['DOC_VIEW']);
  });

  it('grant thêm quyền vai trò không có', () => {
    expect(
      mergePermissionOverrides(
        ['DOC_VIEW'],
        [{ effect: 'grant', code: 'FS_VIEW' }],
      ).sort(),
    ).toEqual(['DOC_VIEW', 'FS_VIEW']);
  });

  it('deny gỡ quyền vai trò có', () => {
    expect(
      mergePermissionOverrides(
        ['DOC_VIEW', 'DOC_SIGN'],
        [{ effect: 'deny', code: 'DOC_SIGN' }],
      ),
    ).toEqual(['DOC_VIEW']);
  });

  it('deny thắng grant khi cùng một quyền, không phụ thuộc thứ tự', () => {
    expect(
      mergePermissionOverrides(
        [],
        [
          { effect: 'deny', code: 'FS_VIEW' },
          { effect: 'grant', code: 'FS_VIEW' },
        ],
      ),
    ).toEqual([]);
  });

  it('bỏ qua effect lạ', () => {
    expect(
      mergePermissionOverrides(
        ['DOC_VIEW'],
        [{ effect: 'x', code: 'FS_VIEW' }],
      ),
    ).toEqual(['DOC_VIEW']);
  });
});
