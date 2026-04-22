export function unwrapResponse<T = any>(input: any): T {
  let cur = input;
  // Some APIs return nested envelopes: { data: { data: ... } }
  while (
    cur &&
    typeof cur === 'object' &&
    'data' in cur &&
    cur.data !== undefined &&
    cur.data !== null
  ) {
    cur = cur.data;
  }
  return cur as T;
}

export function unwrapList<T = any>(input: any): T[] {
  const data = unwrapResponse<any>(input);
  if (Array.isArray(data)) return data as T[];
  if (Array.isArray(data?.items)) return data.items as T[];
  if (Array.isArray(data?.rows)) return data.rows as T[];
  return [];
}
