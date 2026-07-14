import React from "react";
import { Select } from "antd";
import { TeamOutlined } from "@ant-design/icons";
import type { WorkflowStep } from "@/services/workflowService";
import type { Department } from "@/services/departmentService";
import type { Position } from "@/services/positionService";
import type { BackendUser } from "@/services/userService";
import {
  findPositionByAssigneeId,
  findUsersByPositionIdForAction,
  formatPositionLabel,
} from "@/components/workflows/workflowStepEditorShared";

const { Option } = Select;

const assigneeBoxStyle: React.CSSProperties = {
  marginTop: 12,
  marginBottom: 16,
  padding: "20px 20px 22px",
  minHeight: 132,
  width: "100%",
  maxWidth: "none",
  boxSizing: "border-box",
  background: "linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)",
  borderRadius: 14,
  border: "1.5px solid #e2e8f0",
  boxShadow: "0 2px 8px rgba(15, 23, 42, 0.04)",
};

const assigneeFieldGap: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  flex: 1,
};

const assigneeSubtitleStyle: React.CSSProperties = {
  fontWeight: 600,
  fontSize: 13,
  color: "#64748b",
  lineHeight: 1.45,
};

const selectCommonProps = {
  size: "large" as const,
  style: { width: "100%" },
  showSearch: true,
  optionFilterProp: "children" as const,
};

export type WorkflowStepAssigneeExtrasProps = {
  step: WorkflowStep;
  sortedSteps: WorkflowStep[];
  specificAssignees: Record<string, string | number>;
  setSpecificAssignees: React.Dispatch<
    React.SetStateAction<Record<string, string | number>>
  >;
  users: BackendUser[];
  departments: Department[];
  positions?: Position[];
  directorRoleId?: number | null;
  managerRoleId?: number | null;
  secretaryRoleId?: number | null;
  getLeadershipCandidates: (
    type: "tgd" | "ptgd" | "block_head",
  ) => BackendUser[];
  directorCandidates: BackendUser[];
  managerCandidates: BackendUser[];
  secretaryCandidates: BackendUser[];
  publisherCandidates: BackendUser[];
  resolveStepAssigneeUserId: (
    step: WorkflowStep,
  ) => string | number | null | undefined;
  /** Thứ tự hiển thị sau khi ẩn bước trùng người trình ký */
  displayStepOrder?: number;
};

export const WorkflowStepAssigneeExtras: React.FC<
  WorkflowStepAssigneeExtrasProps
> = ({
  step,
  sortedSteps,
  specificAssignees,
  setSpecificAssignees,
  users,
  departments,
  positions = [],
  directorRoleId,
  managerRoleId,
  secretaryRoleId,
  getLeadershipCandidates,
  directorCandidates,
  managerCandidates,
  secretaryCandidates,
  publisherCandidates,
  resolveStepAssigneeUserId,
  displayStepOrder,
}) => {
  const stepNo = displayStepOrder ?? step.stepOrder;
  const sectionTitle =
    step.actionType === "publish"
      ? `Chọn người ban hành (bước ${stepNo})`
      : step.assigneeType === "position"
        ? `Chọn người theo chức danh (bước ${stepNo})`
        : `Chọn lãnh đạo phê duyệt (bước ${stepNo})`;

  const prevStep = sortedSteps.find((s) => s.stepOrder === step.stepOrder - 1);
  const prevUserId = prevStep ? resolveStepAssigneeUserId(prevStep) : null;
  const thisUserId = resolveStepAssigneeUserId(step);
  const showConflict =
    prevStep &&
    ["approve", "review"].includes(prevStep.actionType) &&
    step.actionType === "sign" &&
    prevUserId &&
    thisUserId &&
    prevUserId === thisUserId;
  const conflictUserName =
    users.find(
      (u) =>
        String(u.id) === String(prevUserId) ||
        String(u.username) === String(prevUserId),
    )?.fullName ?? "";

  return (
    <>
      <div className="wf-step-assignee-box" style={assigneeBoxStyle}>
        <div
          style={{
            fontWeight: 700,
            fontSize: 14,
            color: "#334155",
            marginBottom: 14,
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <TeamOutlined style={{ color: "var(--primary)", fontSize: 16 }} />
          {sectionTitle}
        </div>
        {step.assigneeType === "role" &&
        directorRoleId != null &&
        Number(step.assigneeId) === directorRoleId ? (
          (() => {
            const stepKey = String(step.id);
            const selectedUid = specificAssignees[stepKey];
            const tgdUsers = getLeadershipCandidates("tgd");
            const ptgdUsers = getLeadershipCandidates("ptgd");
            const blockHeadUsers = getLeadershipCandidates("block_head");
            return (
              <div style={assigneeFieldGap}>
                <div style={assigneeSubtitleStyle}>
                  Chọn lãnh đạo (TGD / PTGD / Trưởng khối)
                </div>
                <Select
                  {...selectCommonProps}
                  placeholder="Chọn lãnh đạo phê duyệt"
                  onChange={(val) =>
                    setSpecificAssignees((prev) => ({
                      ...prev,
                      [stepKey]: val,
                    }))
                  }
                  value={selectedUid}
                  showSearch
                  optionFilterProp="children"
                >
                  <Select.OptGroup label="Tổng Giám đốc (TGD)">
                    {tgdUsers.map((u) => (
                      <Option key={`tgd-${u.id}`} value={u.id}>
                        {u.fullName} -{" "}
                        {departments.find(
                          (d) =>
                            String(d.managerId ?? "") === String(u.id) &&
                            d.code === "DEPT_TGD",
                        )?.name || "Tổng Giám đốc"}
                      </Option>
                    ))}
                  </Select.OptGroup>
                  <Select.OptGroup label="Phó Tổng Giám đốc (PTGD)">
                    {ptgdUsers.map((u) => (
                      <Option key={`ptgd-${u.id}`} value={u.id}>
                        {u.fullName} -{" "}
                        {departments.find(
                          (d) =>
                            String(d.managerId ?? "") === String(u.id) &&
                            d.code?.startsWith("DEPT_PTGD"),
                        )?.name || "Phó Tổng Giám đốc"}
                      </Option>
                    ))}
                  </Select.OptGroup>
                  <Select.OptGroup label="Trưởng khối">
                    {blockHeadUsers.map((u) => (
                      <Option key={`block-${u.id}`} value={u.id}>
                        {u.fullName} -{" "}
                        {departments.find(
                          (d) =>
                            d.type === "block" &&
                            String(d.managerId ?? "") === String(u.id),
                        )?.name || "—"}
                      </Option>
                    ))}
                  </Select.OptGroup>
                </Select>
              </div>
            );
          })()
        ) : step.assigneeType === "ptgd" ? (
          (() => {
            const ptgdUsers = getLeadershipCandidates("ptgd");
            const selectedId = specificAssignees[String(step.id)];
            return (
              <Select
                {...selectCommonProps}
                placeholder="Chọn Phó Tổng Giám đốc (PTGD)"
                onChange={(val) =>
                  setSpecificAssignees((prev) => ({
                    ...prev,
                    [String(step.id)]: val,
                  }))
                }
                value={selectedId}
              >
                {ptgdUsers.map((u) => (
                  <Option key={`ptgd-${u.id}`} value={u.id}>
                    {u.fullName} - {u.Department?.name || "—"}
                  </Option>
                ))}
              </Select>
            );
          })()
        ) : step.assigneeType === "tgd" ? (
          (() => {
            const tgdUsers = getLeadershipCandidates("tgd");
            const selectedId = specificAssignees[String(step.id)];
            return (
              <Select
                {...selectCommonProps}
                placeholder="Chọn Tổng Giám đốc (TGD)"
                onChange={(val) =>
                  setSpecificAssignees((prev) => ({
                    ...prev,
                    [String(step.id)]: val,
                  }))
                }
                value={selectedId}
              >
                {tgdUsers.map((u) => (
                  <Option key={`tgd-${u.id}`} value={u.id}>
                    {u.fullName} - {u.Department?.name || "—"}
                  </Option>
                ))}
              </Select>
            );
          })()
        ) : step.assigneeType === "block_head" ? (
          (() => {
            const blockUsers = getLeadershipCandidates("block_head");
            const selectedId = specificAssignees[String(step.id)];
            return (
              <Select
                {...selectCommonProps}
                placeholder="Chọn Trưởng khối"
                onChange={(val) =>
                  setSpecificAssignees((prev) => ({
                    ...prev,
                    [String(step.id)]: val,
                  }))
                }
                value={selectedId}
              >
                {blockUsers.map((u) => (
                  <Option key={`block-${u.id}`} value={u.id}>
                    {u.fullName} -{" "}
                    {departments.find(
                      (d) =>
                        d.type === "block" &&
                        String(d.managerId ?? "") === String(u.id),
                    )?.name || "—"}
                  </Option>
                ))}
              </Select>
            );
          })()
        ) : step.assigneeType === "position" && step.assigneeId ? (
          (() => {
            const positionId = Number(step.assigneeId);
            const position = findPositionByAssigneeId(
              positions,
              step.assigneeId,
            );
            const candidates = findUsersByPositionIdForAction(
              users,
              step.assigneeId,
              step.actionType,
              positions,
            );
            const stepKey = String(step.id);
            const selectedId = specificAssignees[stepKey];
            return (
              <div style={assigneeFieldGap}>
                <div style={assigneeSubtitleStyle}>
                  Chức danh: {formatPositionLabel(position, positionId)}
                </div>
                <Select
                  {...selectCommonProps}
                  placeholder="Chọn người theo chức danh"
                  onChange={(val) =>
                    setSpecificAssignees((prev) => ({
                      ...prev,
                      [stepKey]: val,
                    }))
                  }
                  value={selectedId}
                  showSearch
                  optionFilterProp="children"
                  notFoundContent="Chưa có nhân viên active với chức danh này và đủ quyền xử lý bước"
                >
                  {candidates.map((u) => (
                    <Option key={`pos-${u.id}`} value={u.id}>
                      {u.fullName}
                      {u.Department?.name ? ` — ${u.Department.name}` : ""}
                    </Option>
                  ))}
                </Select>
              </div>
            );
          })()
        ) : step.actionType === "publish" ? (
          (() => {
            const stepKey = String(step.id);
            const selectedId = specificAssignees[stepKey];
            let candidates = publisherCandidates;
            let title =
              "Chọn người ban hành (Văn thư / Trưởng phòng / Lãnh đạo)";

            if (Number(step.assigneeId) === directorRoleId) {
              candidates = directorCandidates;
              title = "Chọn lãnh đạo ban hành";
            } else if (Number(step.assigneeId) === managerRoleId) {
              candidates = managerCandidates;
              title = "Chọn trưởng phòng ban hành";
            } else if (Number(step.assigneeId) === secretaryRoleId) {
              candidates = secretaryCandidates;
              title = "Chọn văn thư ban hành";
            }

            return (
              <div style={assigneeFieldGap}>
                <div style={assigneeSubtitleStyle}>{title}</div>
                <Select
                  {...selectCommonProps}
                  placeholder="Chọn người thực hiện ban hành"
                  onChange={(val) =>
                    setSpecificAssignees((prev) => ({
                      ...prev,
                      [stepKey]: val,
                    }))
                  }
                  value={selectedId}
                  showSearch
                  optionFilterProp="children"
                >
                  {candidates.map((u) => (
                    <Option key={`pub-${u.id}`} value={u.id}>
                      {u.fullName} - {u.Role?.name} ({u.Department?.name || "—"}
                      )
                    </Option>
                  ))}
                </Select>
              </div>
            );
          })()
        ) : (
          <div
            style={{
              color: "#94a3b8",
              fontSize: 13,
              minHeight: 48,
              display: "flex",
              alignItems: "center",
            }}
          >
            —
          </div>
        )}
      </div>

      {showConflict && prevStep && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 12px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: 8,
            fontSize: 12,
            color: "#dc2626",
            fontWeight: 600,
          }}
        >
          ⚠️ Bước {prevStep.stepOrder} ({prevStep.stepName}) và Bước{" "}
          {step.stepOrder} ({step.stepName}) đang cùng 1 người: &quot;
          {conflictUserName}&quot;. Vui lòng chọn lãnh đạo khác.
        </div>
      )}
    </>
  );
};

export default WorkflowStepAssigneeExtras;
