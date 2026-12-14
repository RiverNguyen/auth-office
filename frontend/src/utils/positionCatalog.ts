import type { Position } from "@/services/positionService";
import type { BackendUser } from "@/services/userService";

// Một chức danh có thể lộ nhiều định danh (Bravo RowId, local id, code); trả về
// TẤT CẢ để khử trùng chéo giữa bản từ API (keyed theo rowId) và bản suy ra từ
// user (chỉ có id/code) — nếu chỉ lấy 1 key theo ưu tiên thì chúng không trùng nhau.
function positionDedupeKeys(
  p: Pick<Position, "bravoRowId" | "localId" | "id" | "code">,
): string[] {
  const keys: string[] = [];
  const rowId = String(p.bravoRowId ?? "").trim().toLowerCase();
  if (rowId) keys.push(`row:${rowId}`);
  const localId = p.localId ?? p.id;
  if (localId != null && Number.isFinite(Number(localId)) && Number(localId) !== 0) {
    keys.push(`id:${localId}`);
  }
  const code = String(p.code ?? "").trim().toLowerCase();
  if (code) keys.push(`code:${code}`);
  return keys;
}

/**
 * Giống form user admin: catalog từ API + chức danh đang gán trên user (Bravo RowId / tên)
 * kể cả khi không còn trong danh mục Bravo active.
 */
export function mergePositionCatalog(
  positions: Position[],
  users: BackendUser[] = [],
): Position[] {
  const seen = new Set<string>();
  const out: Position[] = [];

  const push = (p: Position) => {
    const keys = positionDedupeKeys(p);
    if (keys.some((k) => seen.has(k))) return;
    keys.forEach((k) => seen.add(k));
    out.push(p);
  };

  for (const p of positions) push(p);

  for (const u of users) {
    const rowId = String(u.bravoJobPositionRowId ?? "").trim();
    const name = String(u.bravoJobTitleName ?? u.Position?.name ?? "").trim();
    const localId = u.Position?.id ?? null;
    if (!rowId && !name && localId == null) continue;

    push({
      id: localId ?? 0,
      localId,
      bravoId: null,
      code:
        (u.Position?.code ?? rowId) ||
        (localId != null ? String(localId) : ""),
      name: name || rowId || (localId != null ? `Chức danh #${localId}` : "Chức danh"),
      bravoRowId: rowId || null,
      status: "inactive",
    });
  }

  return out;
}
