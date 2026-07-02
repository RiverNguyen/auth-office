/** Parse JSON array columns (MSSQL stores as NVARCHAR string). */
export function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    const raw = value.trim();
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item).trim()).filter(Boolean);
        }
      } catch {
        /* fall through */
      }
    }
    return [raw].filter(Boolean);
  }
  return [];
}

/** Parse JSON number array columns (MSSQL stores as NVARCHAR string). */
export function parseNumberArray(value: unknown): number[] {
  const toIds = (items: unknown[]) =>
    Array.from(
      new Set(
        items
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );

  if (Array.isArray(value)) return toIds(value);
  if (typeof value === 'number' && value > 0) return [value];
  if (typeof value === 'string' && value.trim()) {
    const raw = value.trim();
    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return toIds(parsed);
      } catch {
        /* fall through */
      }
    }
    const single = Number(raw);
    if (Number.isInteger(single) && single > 0) return [single];
  }
  return [];
}
