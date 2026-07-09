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

/** Mở rộng ID phòng ban Bravo đã chọn để gồm cả phòng ban con/cháu trong cây. */
export function expandBravoDepartmentIdsWithDescendantsFromTree(
  nodes: BravoDeptTreeNode[],
  departmentIds: number[],
): number[] {
  const childrenByParent = new Map<number, number[]>();
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.children?.length) {
      childrenByParent.set(
        node.id,
        node.children.map((child) => child.id),
      );
      stack.push(...node.children);
    }
  }

  const out = new Set<number>();
  const expandStack = departmentIds.filter((id) => Number.isFinite(id) && id > 0);
  while (expandStack.length > 0) {
    const id = expandStack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    for (const childId of childrenByParent.get(id) ?? []) {
      expandStack.push(childId);
    }
  }
  return Array.from(out);
}

/** Kiểm tra user/receiver có thuộc phạm vi phòng ban của luồng (cha bao gồm con). */
export function isBravoDepartmentWithinWorkflowScope(
  workflowDepartmentIds: number[],
  targetDepartmentIds: number[],
  tree: BravoDeptTreeNode[],
): boolean {
  if (workflowDepartmentIds.length === 0) return true;
  if (targetDepartmentIds.length === 0) return false;
  const expandedScope = new Set(
    expandBravoDepartmentIdsWithDescendantsFromTree(tree, workflowDepartmentIds),
  );
  return targetDepartmentIds.some((id) => expandedScope.has(id));
}
