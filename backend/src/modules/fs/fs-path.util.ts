import { BadRequestException } from '@nestjs/common';

export const FS_ROOT_PATH = '/';

/** Đường dẫn đầy đủ của node: "/Hop-dong/2026" (folder) hoặc "/Hop-dong/2026/a.pdf" (file). */
export function joinFsPath(
  parentPath: string | null | undefined,
  name: string,
) {
  const base = parentPath && parentPath !== FS_ROOT_PATH ? parentPath : '';
  return `${base}/${name}`;
}

/** true nếu `path` chính là `ancestor` hoặc nằm trong cây con của nó. */
export function isSameOrInside(path: string, ancestor: string) {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

export function normalizeFsName(raw: unknown) {
  const name = String(raw ?? '').trim();
  if (!name || name === '.' || name === '..') {
    throw new BadRequestException('Tên không hợp lệ');
  }
  if (name.length > 255) throw new BadRequestException('Tên tối đa 255 ký tự');
  // "/" là ký tự phân cách path; ký tự điều khiển làm hỏng header Content-Disposition
  if (/[\\/\u0000-\u001f]/.test(name)) {
    throw new BadRequestException(
      'Tên không được chứa / \\ hoặc ký tự điều khiển',
    );
  }
  return name;
}

/** Tên chưa bị dùng trong thư mục, kiểu Explorer: "a.pdf" → "a (1).pdf". `taken` là tên đã lowercase. */
export function nextFreeFsName(
  name: string,
  taken: Set<string>,
  isFolder = false,
) {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = isFolder ? -1 : name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
