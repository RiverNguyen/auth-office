import React, { useEffect, useState } from "react";
import { Button, Descriptions, Tag, Spin, Tooltip, message } from "antd";
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  SyncOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  TeamOutlined,
  RollbackOutlined,
  UserSwitchOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import workflowService, {
  Workflow as WF,
  WorkflowStep,
} from "@/services/workflowService";
import documentTypeService, {
  DocumentType,
} from "@/services/documentTypeService";
import roleService, { Role } from "@/services/roleService";
import departmentService, { Department } from "@/services/departmentService";
import userService, { BackendUser } from "@/services/userService";
import positionService, { Position } from "@/services/positionService";
import { findPositionByAssigneeId, formatPositionLabel } from "@/components/workflows/workflowStepEditorShared";
import { mergePositionCatalog } from "@/utils/positionCatalog";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAuthStore } from "@/store/authStore";

type LocalWorkflow = WF & { docTypeName?: string; usedCount?: number };

const STEP_ACTION_LABEL: Record<string, string> = {
  submit: "Trình ký",
  review: "Xét duyệt",
  approve: "Phê duyệt",
  sign: "Ký số",
  initial_sign: "Ký duyệt (ký nháy)",
  publish: "Ban hành",
};

const ACTION_CFG: Record<
  string,
  {
    label: string;
    color: string;
    bg: string;
    border: string;
    icon: React.ReactNode;
  }
> = {
  submit: {
    label: "Trình ký",
    color: "#0ea5e9",
    bg: "#f0f9ff",
    border: "#bae6fd",
    icon: <SendOutlined />,
  },
  review: {
    label: "Xét duyệt",
    color: "#3b82f6",
    bg: "#eff6ff",
    border: "#bfdbfe",
    icon: <SyncOutlined />,
  },
  approve: {
    label: "Phê duyệt",
    color: "#10b981",
    bg: "#ecfdf5",
    border: "#a7f3d0",
    icon: <CheckCircleOutlined />,
  },
  sign: {
    label: "Ký số",
    color: "#4f46e5",
    bg: "#eef2ff",
    border: "#c7d2fe",
    icon: <SafetyCertificateOutlined />,
  },
  initial_sign: {
    label: "Ký duyệt (ký nháy)",
    color: "#10b981",
    bg: "#ecfdf5",
    border: "#a7f3d0",
    icon: <CheckCircleOutlined />,
  },
  publish: {
    label: "Ban hành",
    color: "#8b5cf6",
    bg: "#f5f3ff",
    border: "#ddd6fe",
    icon: <SendOutlined />,
  },
  reject: {
    label: "Từ chối",
    color: "#ef4444",
    bg: "#fef2f2",
    border: "#fecaca",
    icon: <CloseCircleOutlined />,
  },
  request: {
    label: "Yêu cầu TT",
    color: "#f59e0b",
    bg: "#fffbeb",
    border: "#fde68a",
    icon: <QuestionCircleOutlined />,
  },
};

const STATUS_MAP: Record<WF["status"], { color: string; label: string }> = {
  active: { color: "green", label: "Hoạt động" },
  draft: { color: "default", label: "Nháp" },
  inactive: { color: "red", label: "Ngừng" },
};

const WorkflowDetailPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const fromState = (location.state as Partial<LocalWorkflow> | null) || null;
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.user);
  const [workflow, setWorkflow] = useState<LocalWorkflow | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const [wf, dtRes, roleRes, deptRes, userRes, positionRes] =
          await Promise.all([
            workflowService.getWorkflowById(Number(id)),
            documentTypeService
              .getDocTypes({ limit: 200 })
              .catch(() => [] as DocumentType[]),
            roleService.getRoles().catch(() => []),
            departmentService.getDepartments().catch(() => []),
            userService.getUsers({ limit: 1000 }).catch(() => ({ data: [] })),
            positionService
              .getPositions({ includeInactive: true })
              .catch(() => []),
          ]);
        const dtList: DocumentType[] = Array.isArray(dtRes)
          ? dtRes
          : ((dtRes as any).data ?? []);
        const dtMap = new Map(dtList.map((d) => [d.id, d.name]));
        setRoles(Array.isArray(roleRes) ? roleRes : []);
        setDepartments(Array.isArray(deptRes) ? deptRes : []);
        const userList = userRes.data || [];
        setUsers(userList);
        setPositions(
          mergePositionCatalog(
            Array.isArray(positionRes) ? positionRes : [],
            userList,
          ),
        );
        const documentTypeIds = wf.documentTypeIds?.length
          ? wf.documentTypeIds
          : wf.documentTypeId
            ? [wf.documentTypeId]
            : [];
        setWorkflow({
          ...(fromState || wf),
          ...wf,
          docTypeName: documentTypeIds.length
            ? documentTypeIds
                .map((id) => dtMap.get(id) ?? `#${id}`)
                .join(", ")
            : "Tất cả loại VB",
          usedCount:
            wf._count?.Documents ??
            fromState?.usedCount ??
            (wf as any).usedCount ??
            0,
        });
      } catch {
        message.error("Không thể tải chi tiết quy trình");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, fromState]);

  const steps: WorkflowStep[] = workflow?.WorkflowSteps ?? [];
  const canManageWorkflow = (() => {
    const current = String(authUser?.id ?? authUser?.username ?? "")
      .trim()
      .toLowerCase();
    const owner = String(
      workflow?.Creator?.username ?? workflow?.Creator?.id ?? "",
    )
      .trim()
      .toLowerCase();
    return Boolean(current && owner && current === owner);
  })();

  const getAssigneeLabel = React.useCallback(
    (aType: string, aId?: string | number): string => {
      const ASSIGN_TYPES_ALLOW_NO_ID = [
        "department_head",
        "tgd",
        "ptgd",
        "block_head",
      ];
      if (!aId && !ASSIGN_TYPES_ALLOW_NO_ID.includes(aType)) return "Chưa chọn";

      if (aType === "department_head") {
        const dept = aId ? departments.find((d) => d.id === Number(aId)) : null;
        return dept
          ? `Trưởng phòng: ${dept.name}`
          : "Trưởng phòng (tương ứng bộ phận)";
      }
      if (aType === "role") {
        const role = roles.find((r) => r.id === Number(aId));
        return role?.name ?? `Vai trò #${aId}`;
      }
      if (aType === "user") {
        const user = users.find(
          (u) =>
            String(u.id) === String(aId) || String(u.username) === String(aId),
        );
        return user?.fullName ?? `Người dùng #${aId}`;
      }
      if (aType === "position" && aId) {
        const position = findPositionByAssigneeId(positions, aId);
        return `Chức danh: ${formatPositionLabel(position, aId)}`;
      }
      if (aType === "tgd") {
        const tgdDept = departments.find((d) => d.code === "DEPT_TGD");
        if (tgdDept?.managerId) {
          const manager = users.find(
            (u) =>
              String(u.id) === String(tgdDept.managerId ?? "") ||
              String(u.username) === String(tgdDept.managerId ?? ""),
          );
          if (manager) return `Tổng Giám đốc: ${manager.fullName}`;
        }
        return "Tổng Giám đốc";
      }
      if (aType === "ptgd") {
        if (aId) {
          const dept = departments.find((d) => d.id === aId);
          if (dept?.managerId) {
            const manager = users.find((u) => u.id === dept.managerId);
            if (manager) return `Phó Tổng Giám đốc: ${manager.fullName}`;
          }
          return dept ? `Phó Tổng Giám đốc: ${dept.name}` : "Phó Tổng Giám đốc";
        }
        return "Phó Tổng Giám đốc";
      }
      if (aType === "block_head") {
        if (aId) {
          const dept = departments.find((d) => d.id === aId);
          if (dept?.managerId) {
            const manager = users.find((u) => u.id === dept.managerId);
            if (manager) return `Trưởng khối: ${manager.fullName}`;
          }
          return dept ? `Trưởng khối: ${dept.name}` : "Trưởng khối";
        }
        return "Trưởng khối (tương ứng bộ phận)";
      }
      return aId ? `#${aId}` : "—";
    },
    [roles, departments, users, positions],
  );

  return (
    <div>
      <div
        className="page-header compact"
        style={{
          flexWrap: isCompact ? "wrap" : "nowrap",
          gap: isCompact ? 8 : 0,
        }}
      >
        <div
          style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
        >
          <Button
            type="text"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate(-1)}
            size="small"
            style={{ paddingLeft: 0 }}
          >
            Quay lại
          </Button>
          <span className="page-title">Chi tiết luồng trình ký</span>
        </div>
        {workflow && canManageWorkflow && (
          <Button
            size="small"
            type="primary"
            onClick={() => navigate(`/admin/workflows/${workflow.id}/edit`)}
            block={isCompact}
          >
            Chỉnh sửa
          </Button>
        )}
      </div>

      <Spin spinning={loading}>
        {workflow && (
          <div
            className="content-card"
            style={{ padding: isCompact ? 12 : 24 }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isCompact
                  ? "minmax(0, 1fr)"
                  : "minmax(0, 1.1fr) minmax(0, 1.2fr)",
                gap: isCompact ? 12 : 24,
                alignItems: "flex-start",
              }}
            >
              <div>
                <Descriptions column={isCompact ? 1 : 2} bordered size="small">
                  <Descriptions.Item label="Tên quy trình" span={2}>
                    <strong>{workflow.name}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Mã quy trình">
                    <code style={{ color: "var(--primary)", fontWeight: 600 }}>
                      {workflow.code}
                    </code>
                  </Descriptions.Item>
                  <Descriptions.Item label="Loại văn bản">
                    {workflow.docTypeName ?? "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Phòng ban áp dụng">
                    {(workflow.bravoDepartmentNames ?? []).length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {(workflow.bravoDepartmentNames ?? []).map((name) => (
                          <Tag key={name} color="cyan">
                            {name}
                          </Tag>
                        ))}
                      </div>
                    ) : (
                      <Tag>Tất cả phòng ban</Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Trạng thái">
                    <Tag color={STATUS_MAP[workflow.status].color}>
                      {STATUS_MAP[workflow.status].label}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Số bước">
                    <Tag color="blue">{steps.length} bước</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Lượt dùng">
                    {workflow.usedCount ?? 0}
                  </Descriptions.Item>
                  <Descriptions.Item label="Ngày tạo" span={2}>
                    {new Date(workflow.createdAt).toLocaleDateString("vi-VN")}
                  </Descriptions.Item>
                  <Descriptions.Item label="Mô tả" span={2}>
                    {workflow.description || (
                      <span style={{ color: "#94a3b8", fontStyle: "italic" }}>
                        Chưa có mô tả
                      </span>
                    )}
                  </Descriptions.Item>
                </Descriptions>
              </div>

              <div
                style={
                  isCompact
                    ? { minHeight: 160 }
                    : {
                        borderLeft: "1px dashed var(--border-light)",
                        paddingLeft: 20,
                        minHeight: 160,
                      }
                }
              >
                <h3 style={{ marginBottom: 12, fontWeight: 700 }}>
                  Các bước xử lý
                </h3>
                {steps.length === 0 ? (
                  <p style={{ color: "#94a3b8", fontStyle: "italic" }}>
                    Chưa có dữ liệu chi tiết các bước.
                  </p>
                ) : (
                  <>
                    <div style={{ paddingTop: 4 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "center",
                          marginBottom: 10,
                        }}
                      >
                        <div
                          style={{
                            padding: "4px 14px",
                            borderRadius: 999,
                            background: "#10b981",
                            color: "#fff",
                            fontSize: 11,
                            fontWeight: 800,
                            letterSpacing: 1,
                            boxShadow: "0 2px 8px rgba(16,185,129,.25)",
                          }}
                        >
                          ● BẮT ĐẦU
                        </div>
                      </div>

                      {steps
                        .slice()
                        .sort((a, b) => a.stepOrder - b.stepOrder)
                        .map((step, idx, arr) => {
                          const cfg =
                            ACTION_CFG[
                              step.actionType as keyof typeof ACTION_CFG
                            ] || ACTION_CFG.review;
                          const assigneeLabel = getAssigneeLabel(
                            step.assigneeType,
                            step.assigneeId,
                          );
                          const subs = step.Assignees ?? [];
                          const hasSubs = subs.length > 0;
                          const hasSendBack = !!step.sendBackToStep;
                          const sendBackTarget = hasSendBack
                            ? arr.find(
                                (s) => s.stepOrder === step.sendBackToStep,
                              )
                            : null;

                          return (
                            <div key={step.id}>
                              <div
                                style={{
                                  borderRadius: 14,
                                  padding: "10px 12px",
                                  border: `2px solid ${cfg.border}`,
                                  background: cfg.bg,
                                  marginBottom: 4,
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: isCompact
                                      ? "flex-start"
                                      : "center",
                                    gap: 12,
                                  }}
                                >
                                  <div
                                    style={{
                                      width: 32,
                                      height: 32,
                                      borderRadius: 10,
                                      background: cfg.color,
                                      color: "#fff",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontWeight: 900,
                                      fontSize: 14,
                                      flexShrink: 0,
                                      boxShadow: `0 2px 10px ${cfg.color}40`,
                                    }}
                                  >
                                    {step.stepOrder}
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        flexWrap: "wrap",
                                        marginBottom: 4,
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontWeight: 800,
                                          color: "#0f172a",
                                        }}
                                      >
                                        {step.stepName}
                                      </span>
                                      <Tag
                                        style={{
                                          color: cfg.color,
                                          borderColor: cfg.border,
                                          background: "#fff",
                                          fontSize: 11,
                                          lineHeight: "18px",
                                          marginInlineEnd: 0,
                                        }}
                                      >
                                        {cfg.icon}{" "}
                                        {STEP_ACTION_LABEL[step.actionType] ??
                                          step.actionType}
                                      </Tag>
                                      {hasSubs && (
                                        <Tag
                                          icon={<TeamOutlined />}
                                          color="processing"
                                          style={{
                                            fontSize: 10,
                                            marginInlineEnd: 0,
                                          }}
                                        >
                                          {subs.length} người ký
                                        </Tag>
                                      )}
                                      {hasSendBack && (
                                        <Tag
                                          icon={<RollbackOutlined />}
                                          color="error"
                                          style={{
                                            fontSize: 10,
                                            marginInlineEnd: 0,
                                          }}
                                        >
                                          Từ chối
                                        </Tag>
                                      )}
                                    </div>
                                    <div
                                      style={{
                                        display: "flex",
                                        gap: 16,
                                        fontSize: 12,
                                        color: "#64748b",
                                        flexWrap: "wrap",
                                      }}
                                    >
                                      <span
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 4,
                                        }}
                                      >
                                        <span style={{ fontSize: 13 }}>👤</span>{" "}
                                        {assigneeLabel}
                                      </span>
                                      <span>
                                        ⏱{" "}
                                        {step.deadlineHours
                                          ? `${step.deadlineHours} giờ`
                                          : "Không giới hạn"}
                                      </span>
                                      {step.allowDelegate && (
                                        <Tag
                                          color="orange"
                                          style={{
                                            fontSize: 10,
                                            marginInlineEnd: 0,
                                          }}
                                        >
                                          Ủy quyền: Có
                                        </Tag>
                                      )}
                                      {(() => {
                                        if (!step.conditions) return null;
                                        try {
                                          const conds =
                                            typeof step.conditions === "string"
                                              ? JSON.parse(step.conditions)
                                              : step.conditions;
                                          const hasConditions = !!(
                                            conds.minValue ||
                                            conds.conditionDesc
                                          );
                                          const hasNotifications =
                                            !!conds.notifications;
                                          const title = JSON.stringify(
                                            conds,
                                            null,
                                            2,
                                          );

                                          if (hasConditions) {
                                            return (
                                              <Tooltip
                                                title={
                                                  <pre
                                                    style={{
                                                      fontSize: 10,
                                                      margin: 0,
                                                    }}
                                                  >
                                                    {title}
                                                  </pre>
                                                }
                                              >
                                                <Tag
                                                  color="magenta"
                                                  style={{
                                                    fontSize: 10,
                                                    marginInlineEnd: 0,
                                                  }}
                                                >
                                                  Điều kiện
                                                </Tag>
                                              </Tooltip>
                                            );
                                          }
                                          if (hasNotifications) {
                                            return (
                                              <Tooltip
                                                title={
                                                  <pre
                                                    style={{
                                                      fontSize: 10,
                                                      margin: 0,
                                                    }}
                                                  >
                                                    {title}
                                                  </pre>
                                                }
                                              >
                                                <Tag
                                                  color="blue"
                                                  style={{
                                                    fontSize: 10,
                                                    marginInlineEnd: 0,
                                                  }}
                                                >
                                                  Thông báo
                                                </Tag>
                                              </Tooltip>
                                            );
                                          }
                                        } catch (e) {
                                          return (
                                            <Tooltip
                                              title={String(step.conditions)}
                                            >
                                              <Tag
                                                color="magenta"
                                                style={{
                                                  fontSize: 10,
                                                  marginInlineEnd: 0,
                                                }}
                                              >
                                                Điều kiện
                                              </Tag>
                                            </Tooltip>
                                          );
                                        }
                                        return null;
                                      })()}
                                    </div>
                                  </div>
                                </div>

                                {/* Sub-assignees detail */}
                                {hasSubs && (
                                  <div
                                    style={{
                                      marginTop: 8,
                                      paddingTop: 8,
                                      borderTop: `1px dashed ${cfg.border}`,
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: 10,
                                        fontWeight: 700,
                                        color: "#64748b",
                                        marginBottom: 4,
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 4,
                                      }}
                                    >
                                      <TeamOutlined /> KÝ TUẦN TỰ
                                    </div>
                                    <div
                                      style={{
                                        display: "flex",
                                        gap: 6,
                                        flexWrap: "wrap",
                                        alignItems: "center",
                                      }}
                                    >
                                      {subs
                                        .sort(
                                          (a, b) => a.signOrder - b.signOrder,
                                        )
                                        .map((sa, si) => {
                                          const isLast = si === subs.length - 1;
                                          return (
                                            <React.Fragment key={si}>
                                              <div
                                                style={{
                                                  display: "flex",
                                                  alignItems: "center",
                                                  gap: 4,
                                                  background: isLast
                                                    ? "#eef2ff"
                                                    : "white",
                                                  padding: "2px 8px",
                                                  borderRadius: 6,
                                                  border: isLast
                                                    ? "2px solid #818cf8"
                                                    : "1px solid #e2e8f0",
                                                  fontSize: 11,
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    fontWeight: 800,
                                                    color: cfg.color,
                                                    fontSize: 10,
                                                  }}
                                                >
                                                  {sa.signOrder}.
                                                </span>
                                                <span
                                                  style={{
                                                    color: "#475569",
                                                    overflowWrap: "anywhere",
                                                  }}
                                                >
                                                  {getAssigneeLabel(
                                                    sa.assigneeType,
                                                    sa.assigneeId,
                                                  )}
                                                </span>
                                                {isLast && (
                                                  <Tag
                                                    color="purple"
                                                    style={{
                                                      fontSize: 9,
                                                      padding: "0 4px",
                                                      lineHeight: "16px",
                                                      marginInlineEnd: 0,
                                                    }}
                                                  >
                                                    Ký chính
                                                  </Tag>
                                                )}
                                                {sa.deadlineHours && (
                                                  <span
                                                    style={{ color: "#94a3b8" }}
                                                  >
                                                    ({sa.deadlineHours}h)
                                                  </span>
                                                )}
                                                {sa.allowDelegate && (
                                                  <Tooltip title="Có thể ủy quyền">
                                                    <UserSwitchOutlined
                                                      style={{
                                                        color: "#f59e0b",
                                                        fontSize: 10,
                                                      }}
                                                    />
                                                  </Tooltip>
                                                )}
                                              </div>
                                              {si < subs.length - 1 && (
                                                <span
                                                  style={{ color: "#cbd5e1" }}
                                                >
                                                  →
                                                </span>
                                              )}
                                            </React.Fragment>
                                          );
                                        })}
                                    </div>
                                  </div>
                                )}

                                {/* Send-back info */}
                                {/* Send-back info */}
                                {hasSendBack && sendBackTarget && (
                                  <div
                                    style={{
                                      marginTop: 6,
                                      fontSize: 11,
                                      color: "#ef4444",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 4,
                                    }}
                                  >
                                    <RollbackOutlined /> Sau khi từ chối quay
                                    về: Bước {sendBackTarget.stepOrder}
                                  </div>
                                )}
                              </div>

                              {/* Connector */}
                              {idx < arr.length - 1 && (
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "center",
                                    padding: "4px 0",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      flexDirection: "column",
                                      alignItems: "center",
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: 2,
                                        height: 14,
                                        background: "#cbd5e1",
                                      }}
                                    />
                                    <div
                                      style={{
                                        width: 0,
                                        height: 0,
                                        borderLeft: "6px solid transparent",
                                        borderRight: "6px solid transparent",
                                        borderTop: "8px solid #cbd5e1",
                                      }}
                                    />
                                  </div>
                                </div>
                              )}

                              {idx === arr.length - 1 && (
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "center",
                                    marginTop: 8,
                                  }}
                                >
                                  <div
                                    style={{
                                      padding: "4px 14px",
                                      borderRadius: 999,
                                      background: "#475569",
                                      color: "#fff",
                                      fontSize: 11,
                                      fontWeight: 800,
                                      letterSpacing: 1,
                                      boxShadow:
                                        "0 2px 8px rgba(71,85,105,.25)",
                                    }}
                                  >
                                    ■ KẾT THÚC
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </Spin>
    </div>
  );
};

export default WorkflowDetailPage;
