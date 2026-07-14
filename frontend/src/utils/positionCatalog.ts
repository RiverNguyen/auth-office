import type { Position } from "@/services/positionService";
import type { BackendUser } from "@/services/userService";

function positionDedupeKey(
  p: Pick<Position, "bravoRowId" | "localId" | "id" | "code">,
): string {
  const rowId = String(p.bravoRowId ?? "").trim().toLowerCase();
  if (rowId) return `row:${rowId}`;
  const localId = p.localId ?? p.id;
  if (localId != null && Number.isFinite(Number(localId))) {
    return `id:${localId}`;
  }
  const code = String(p.code ?? "").trim().toLowerCase();
  if (code) return `code:${code}`;
  return "";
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
    const key = positionDedupeKey(p);
    if (key) {
      if (seen.has(key)) return;
      seen.add(key);
    }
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
