import type { BravoDeptTreeNode } from "@/services/departmentService";

export interface BravoDepartmentSelectOption {
  value: number;
  label: string;
}

export function flattenBravoDepartmentSelectOptions(
  nodes: BravoDeptTreeNode[],
  depth = 0,
): BravoDepartmentSelectOption[] {
  const out: BravoDepartmentSelectOption[] = [];
  for (const node of nodes) {
    const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
    out.push({
      value: node.id,
      label: `${prefix}${node.name}${node.code ? ` (${node.code})` : ""}`,
    });
    if (node.children?.length) {
      out.push(...flattenBravoDepartmentSelectOptions(node.children, depth + 1));
    }
  }
  return out;
}

export function buildBravoDepartmentNameMap(
  nodes: BravoDeptTreeNode[],
): Map<number, string> {
  const map = new Map<number, string>();
  const walk = (items: BravoDeptTreeNode[]) => {
    for (const node of items) {
      const name = node.name?.trim();
      if (name) {
        map.set(node.id, name);
        if (node.bravoId && node.bravoId !== node.id) {
          map.set(node.bravoId, name);
        }
      }
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return map;
}

export function resolveBravoDepartmentName(
  id: number | null | undefined,
  nameById: Map<number, string>,
): string {
  if (id == null || id <= 0) return "";
  return nameById.get(id) ?? "";
}
