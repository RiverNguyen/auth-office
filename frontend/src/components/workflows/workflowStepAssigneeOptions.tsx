import React from "react";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import type { Department } from "@/services/departmentService";
import type { Position } from "@/services/positionService";
import type { Role } from "@/services/roleService";
import type { BackendUser } from "@/services/userService";

export const WORKFLOW_ACTION_CFG: Record<
  string,
  { label: string; color: string; icon: React.ReactNode }
> = {
  submit: {
    label: "Trình ký",
    color: "#0ea5e9",
    icon: React.createElement(SendOutlined),
  },
  review: {
    label: "Xét duyệt",
    color: "#3b82f6",
    icon: React.createElement(SyncOutlined),
  },
  approve: {
    label: "Ký duyệt",
    color: "#10b981",
    icon: React.createElement(CheckCircleOutlined),
  },
  sign: {
    label: "Ký số",
    color: "#4f46e5",
    icon: React.createElement(SafetyCertificateOutlined),
  },
  /** @deprecated Chỉ để hiển thị bước cũ — thiết kế mới dùng approve + checkbox Ký nháy */
  initial_sign: {
    label: "Ký duyệt (ký nháy)",
    color: "#10b981",
    icon: React.createElement(CheckCircleOutlined),
  },
  publish: {
    label: "Ban hành",
    color: "#8b5cf6",
    icon: React.createElement(SendOutlined),
  },
  reject: {
    label: "Từ chối",
    color: "#ef4444",
    icon: React.createElement(CloseCircleOutlined),
  },
  request: {
    label: "Yêu cầu TT",
    color: "#f59e0b",
    icon: React.createElement(QuestionCircleOutlined),
  },
};

const DEPT_HEAD_PICKER_EXCLUDED_CODES = new Set([
  "DEPT_HDQT",
  "DEPT_BGD",
  "DEPT_TGD",
  "DEPT_PTGD_1",
  "DEPT_PTGD_2",
]);

export function isExcludedTruongPhongCucThe(
  d: Pick<Department, "code" | "name" | "type"> | undefined,
): boolean {
  if (!d) return false;
  if (d.type === "board" || d.type === "block") return true;
  const code = String(d.code || "");
  if (DEPT_HEAD_PICKER_EXCLUDED_CODES.has(code)) return true;
  const n = String(d.name || "").toLowerCase();
  const t = String(d.name || "").trim();
  return (
    /hội\s*đồng\s*quản\s*trị/.test(n) ||
    /ban\s*giám\s*đốc/.test(n) ||
    /^tổng\s*giám\s*đốc$/i.test(t) ||
    /^phó\s*tổng\s*giám\s*đốc/i.test(t)
  );
}

export function getAssigneeHelpText(
  action: string,
): React.ReactNode | undefined {
  if (!action) return undefined;
  return (
    <span style={{ color: "#0f766e", fontSize: 11 }}>
      Người thực hiện được chọn theo Chức danh từ danh mục Chức danh.
    </span>
  );
}

export type BuildAssigneeOptionsParams = {
  /** Tham số giữ lại để tương thích với caller hiện tại. */
  submitterRoleId?: number;
};

export function buildFilteredAssigneeOptions(
  _action: string,
  _roles: Role[],
  _departments: Department[],
  _users: BackendUser[],
  positions: Position[] = [],
  _params?: BuildAssigneeOptionsParams,
) {
  // Giống form user admin: hiện cả bản active từ Bravo + bản local còn mirror
  // (kể cả inactive) khi list đã merge từ API includeInactive.
  const positionGroup = positions
    .filter((p) => p.status === "active" || p.status === "inactive")
    .map((p) => {
      // Prefer local positions.id so UserOrg.positionId matches; fall back to Bravo Id.
      const assigneeKey = p.localId ?? p.id;
      const rowId = String(p.bravoRowId ?? "").trim();
      const name = String(p.name ?? "").trim() || rowId || String(assigneeKey);
      const label =
        rowId && rowId !== name
          ? `${name} (${rowId})`
          : p.code && p.code !== name
            ? `${name} (${p.code})`
            : name;
      return {
        label,
        value: `position:${assigneeKey}`,
      };
    });

  return [{ label: "Theo chức danh", options: positionGroup }];
}

export function isInvalidDepartmentHeadTarget(
  departments: Department[],
  departmentId?: number,
): boolean {
  if (!departmentId) return false;
  const dept = departments.find((d) => d.id === departmentId);
  if (!dept) return false;
  return dept.type !== "department" || isExcludedTruongPhongCucThe(dept);
}
