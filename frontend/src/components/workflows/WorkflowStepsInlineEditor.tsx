import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Select,
  Switch,
  Tag,
  Tooltip,
  message,
} from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import type { Department } from "@/services/departmentService";
import type { Position } from "@/services/positionService";
import type { Role } from "@/services/roleService";
import type { BackendUser } from "@/services/userService";
import {
  canConfigureInitialSignForAction,
  isWorkflowActionSelectableInDesign,
  normalizeWorkflowStepAction,
} from "@/utils/workflowStepSigning";
import {
  type FlowStep,
  createAssigneeLabelResolver,
  decodeAssignee,
  encodeAssignee,
} from "./workflowStepEditorShared";
import {
  buildFilteredAssigneeOptions,
  isInvalidDepartmentHeadTarget,
} from "./workflowStepAssigneeOptions";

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
    label: "Ký duyệt",
    color: "#10b981",
    bg: "#ecfdf5",
    border: "#a7f3d0",
    icon: <CheckCircleOutlined />,
  },
  initial_sign: {
    label: "Ký nháy",
    color: "#d97706",
    bg: "#fffbeb",
    border: "#fcd34d",
    icon: <CheckCircleOutlined />,
  },
  sign: {
    label: "Ký số",
    color: "#4f46e5",
    bg: "#eef2ff",
    border: "#c7d2fe",
    icon: <SafetyCertificateOutlined />,
  },
  publish: {
    label: "Ban hành",
    color: "#8b5cf6",
    bg: "#f5f3ff",
    border: "#ddd6fe",
    icon: <SendOutlined />,
  },
};

export type WorkflowStepsInlineEditorProps = {
  steps: FlowStep[];
  onChange: (steps: FlowStep[]) => void;
  roles: Role[];
  departments: Department[];
  users: BackendUser[];
  positions?: Position[];
  maxHeight?: number | "none";
  showAddButton?: boolean;
  /** Admin: dùng modal chỉnh sửa bước của trang cha */
  externalStepEditor?: boolean;
  onEditStep?: (step: FlowStep) => void;
  onAddStep?: () => void;
  onInitialSignOnlyChange?: (stepId: string, checked: boolean) => void;
  initialSignOverrides?: Record<string, boolean>;
  renderAfterStep?: (step: FlowStep) => React.ReactNode;
  /** Ghi đè nhãn người xử lý (vd. bước 1 = người tạo văn bản) */
  resolveAssigneeDisplayLabel?: (step: FlowStep) => string | undefined;
  /** Ẩn bước trùng người trình ký; thứ tự hiển thị đánh lại 1, 2, 3… */
  isStepVisible?: (step: FlowStep) => boolean;
};

export type WorkflowStepsInlineEditorHandle = {
  openAddStep: () => void;
};

export const WorkflowStepsInlineEditor = forwardRef<
  WorkflowStepsInlineEditorHandle,
  WorkflowStepsInlineEditorProps
>(function WorkflowStepsInlineEditor(
  {
    steps,
    onChange,
    roles,
    departments,
    users,
    positions = [],
    maxHeight = 480,
    showAddButton = true,
    externalStepEditor = false,
    onEditStep,
    onAddStep,
    onInitialSignOnlyChange,
    initialSignOverrides,
    renderAfterStep,
    resolveAssigneeDisplayLabel,
    isStepVisible,
  },
  ref,
) {
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [stepForm] = Form.useForm();
  const [formAction, setFormAction] = useState("");

  const getAssigneeLabel = useMemo(
    () => createAssigneeLabelResolver(roles, departments, users, positions),
    [roles, departments, users, positions],
  );

  const assigneeOptions = useMemo(
    () =>
      buildFilteredAssigneeOptions(
        formAction,
        roles,
        departments,
        users,
        positions,
      ),
    [formAction, roles, departments, users, positions],
  );

  const moveStep = (id: string, dir: "up" | "down") => {
    const idx = steps.findIndex((s) => s.id === id);
    // Bước đầu là bước hệ thống bắt buộc, luôn giữ ở vị trí đầu tiên.
    if (idx <= 0 || (dir === "up" && idx <= 1)) return;
    if (dir === "down" && idx >= steps.length - 1) return;
    const arr = [...steps];
    const swap = dir === "up" ? idx - 1 : idx + 1;
    [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
    onChange(arr.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const deleteStep = (id: string) => {
    const idx = steps.findIndex((s) => s.id === id);
    if (idx <= 0) return;
    onChange(
      steps.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })),
    );
    if (inlineEditId === id) setInlineEditId(null);
    message.success("Đã xóa bước");
  };

  const setStepInitialSignOnly = (stepId: string, checked: boolean) => {
    if (onInitialSignOnlyChange) {
      onInitialSignOnlyChange(stepId, checked);
      return;
    }
    onChange(
      steps.map((s) => {
        if (s.id !== stepId) return s;
        const conditions =
          s.conditions && typeof s.conditions === "object"
            ? { ...(s.conditions as Record<string, unknown>) }
            : {};
        if (checked) conditions.initialSignOnly = true;
        else delete conditions.initialSignOnly;
        return {
          ...s,
          initialSignOnly: checked,
          conditions: Object.keys(conditions).length ? conditions : undefined,
        };
      }),
    );
  };

  const openEdit = (s: FlowStep) => {
    if (externalStepEditor) {
      onEditStep?.(s);
      return;
    }
    const action = normalizeWorkflowStepAction(s.action);
    setInlineEditId(s.id);
    setFormAction(action);
    stepForm.setFieldsValue({
      name: s.name,
      order: s.order,
      action,
      assigneeValue: encodeAssignee(s.assigneeType, s.assigneeId),
      deadline: s.deadline,
      allowDelegate: s.allowDelegate ?? false,
      initialSignOnly: s.initialSignOnly ?? false,
    });
  };

  const openAdd = useCallback(() => {
    if (externalStepEditor) {
      onAddStep?.();
      return;
    }
    const newId = `new-${Date.now()}`;
    setInlineEditId(newId);
    setFormAction("review");
    stepForm.setFieldsValue({
      name: "",
      order: steps.length + 1,
      action: "review",
      assigneeValue: undefined,
      deadline: 24,
      allowDelegate: false,
      initialSignOnly: false,
    });
  }, [externalStepEditor, onAddStep, stepForm, steps.length]);

  useImperativeHandle(ref, () => ({ openAddStep: openAdd }), [openAdd]);

  const cancelInline = () => {
    setInlineEditId(null);
    stepForm.resetFields();
    setFormAction("");
  };

  const saveInline = () => {
    stepForm.validateFields().then((vals) => {
      const { type: aType, id: aId } = decodeAssignee(vals.assigneeValue);
      if (
        (aType === "role" ||
          aType === "user" ||
          aType === "position" ||
          aType === "department_head") &&
        !aId
      ) {
        message.error("Vui lòng chọn người thực hiện chính");
        return;
      }
      if (
        aType === "department_head" &&
        isInvalidDepartmentHeadTarget(departments, aId)
      ) {
        message.error("Vui lòng chọn phòng ban nghiệp vụ");
        return;
      }
      const stepAction = normalizeWorkflowStepAction(vals.action);
      const initialSignOnly = Boolean(vals.initialSignOnly);
      const conditions: Record<string, unknown> = {};
      if (initialSignOnly) conditions.initialSignOnly = true;

      const patch: Partial<FlowStep> = {
        name: vals.name,
        action: stepAction,
        assigneeType: aType,
        assigneeId: aId,
        deadline: vals.deadline ?? 0,
        allowDelegate: vals.allowDelegate ?? false,
        initialSignOnly,
        conditions: Object.keys(conditions).length ? conditions : undefined,
      };

      const isNew = String(inlineEditId).startsWith("new-");
      if (isNew) {
        const newStep: FlowStep = {
          id: inlineEditId!,
          order: vals.order,
          name: vals.name,
          action: stepAction,
          assigneeType: aType,
          assigneeId: aId,
          deadline: vals.deadline ?? 0,
          allowDelegate: vals.allowDelegate ?? false,
          initialSignOnly,
          conditions: patch.conditions,
        };
        const targetIdx = Math.max(0, Math.min(steps.length, vals.order - 1));
        const arr = [...steps];
        arr.splice(targetIdx, 0, newStep);
        onChange(arr.map((s, i) => ({ ...s, order: i + 1 })));
        message.success("Đã thêm bước");
      } else {
        let arr = steps.map((s) =>
          s.id === inlineEditId ? { ...s, ...patch, order: vals.order } : s,
        );
        const moved = arr.find((s) => s.id === inlineEditId);
        if (moved && vals.order !== moved.order) {
          const targetIdx = Math.max(
            0,
            Math.min(arr.length - 1, vals.order - 1),
          );
          const currentIdx = arr.findIndex((s) => s.id === inlineEditId);
          const [item] = arr.splice(currentIdx, 1);
          arr.splice(targetIdx, 0, item);
        }
        onChange(arr.map((s, i) => ({ ...s, order: i + 1 })));
        message.success("Đã cập nhật bước");
      }
      cancelInline();
    });
  };

  const renderInlineForm = (anchorId: string) => {
    if (externalStepEditor || inlineEditId !== anchorId) return null;
    return (
      <div
        style={{
          margin: "8px 0 16px",
          padding: 16,
          borderRadius: 12,
          border: "2px solid #3b82f6",
          background: "#f8fafc",
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 12, color: "#1e40af" }}>
          {String(anchorId).startsWith("new-")
            ? "Thêm bước mới"
            : "Chỉnh sửa bước"}
        </div>
        <Form form={stepForm} layout="vertical" size="middle">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 80px",
              gap: 12,
            }}
          >
            <Form.Item
              label="Tên bước"
              name="name"
              rules={[{ required: true, message: "Nhập tên bước" }]}
            >
              <Input placeholder="VD: Văn thư xem xét" />
            </Form.Item>
            <Form.Item label="Thứ tự" name="order">
              <InputNumber
                min={1}
                max={steps.length + 1}
                style={{ width: "100%" }}
              />
            </Form.Item>
          </div>
          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}
          >
            <Form.Item
              label="Hành động"
              name="action"
              rules={[{ required: true, message: "Chọn hành động" }]}
            >
              <Select
                onChange={(v: string) => {
                  const action = normalizeWorkflowStepAction(v);
                  setFormAction(action);
                  stepForm.setFieldsValue({
                    assigneeValue: undefined,
                    allowDelegate: ["approve", "sign"].includes(action),
                  });
                }}
              >
                {Object.entries(ACTION_CFG)
                  .filter(([key]) => isWorkflowActionSelectableInDesign(key))
                  .map(([key, cfg]) => (
                    <Select.Option key={key} value={key}>
                      {cfg.label}
                    </Select.Option>
                  ))}
              </Select>
            </Form.Item>
            <Form.Item label="Thời hạn (giờ)" name="deadline">
              <InputNumber
                min={0}
                max={720}
                style={{ width: "100%" }}
                placeholder="0 = không giới hạn"
              />
            </Form.Item>
          </div>
          <Form.Item
            label="Người thực hiện chính"
            name="assigneeValue"
            rules={[{ required: true, message: "Chọn người thực hiện" }]}
          >
            <Select
              placeholder="Chọn vai trò / phòng ban / người"
              showSearch
              optionFilterProp="label"
              options={assigneeOptions}
              disabled={!formAction}
            />
          </Form.Item>
          {["approve", "sign"].includes(formAction) && (
            <Form.Item
              name="allowDelegate"
              valuePropName="checked"
              label="Cho phép ủy quyền"
            >
              <Switch />
            </Form.Item>
          )}
          {canConfigureInitialSignForAction(formAction) &&
            !onInitialSignOnlyChange && (
              <Form.Item name="initialSignOnly" valuePropName="checked">
                <Checkbox>Ký nháy (chỉ ô ảnh, không ký số CA)</Checkbox>
              </Form.Item>
            )}
        </Form>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button onClick={cancelInline}>Hủy</Button>
          <Button type="primary" onClick={saveInline}>
            Lưu bước
          </Button>
        </div>
      </div>
    );
  };

  const stepFormBusy = !externalStepEditor && inlineEditId !== null;

  const visibleSteps = useMemo(
    () => steps.filter((s) => isStepVisible?.(s) ?? true),
    [steps, isStepVisible],
  );

  return (
    <div
      className="wf-steps-inline"
      style={
        maxHeight === "none"
          ? { width: "100%", paddingRight: 4 }
          : { width: "100%", maxHeight, overflowY: "auto", paddingRight: 4 }
      }
    >
      {showAddButton && (
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginBottom: 12,
          }}
        >
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            onClick={openAdd}
            disabled={stepFormBusy}
          >
            Thêm bước
          </Button>
        </div>
      )}

      <div
        style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}
      >
        <div
          style={{
            padding: "4px 14px",
            borderRadius: 999,
            background: "#10b981",
            color: "#fff",
            fontSize: 11,
            fontWeight: 800,
          }}
        >
          ● BẮT ĐẦU
        </div>
      </div>

      {visibleSteps.length === 0 && !stepFormBusy && (
        <div style={{ textAlign: "center", color: "#94a3b8", padding: 24 }}>
          Chưa có bước — nhấn Thêm bước
        </div>
      )}

      {visibleSteps.map((step, idx) => {
        const isRequiredFirstStep =
          steps.findIndex((candidate) => candidate.id === step.id) === 0;
        const isInitialSignOnly = onInitialSignOnlyChange
          ? (initialSignOverrides?.[step.id] ?? !!step.initialSignOnly)
          : !!step.initialSignOnly;
        const cfg = isInitialSignOnly
          ? ACTION_CFG.initial_sign
          : ACTION_CFG[step.action] || ACTION_CFG.review;
        const displayOrder = idx + 1;
        const assigneeLabel =
          resolveAssigneeDisplayLabel?.(step) ??
          getAssigneeLabel(step.assigneeType, step.assigneeId);
        return (
          <div key={step.id}>
            <div
              className="wf-step-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                width: "100%",
                boxSizing: "border-box",
                borderRadius: 12,
                padding: "10px 14px",
                border: `1.5px solid ${cfg.border}`,
                background: cfg.bg,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: cfg.color,
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {displayOrder}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 14 }}>
                    {step.name}
                  </span>
                  <Tag style={{ margin: 0, fontSize: 10 }}>{cfg.label}</Tag>
                </div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                  👤 {assigneeLabel} · ⏱{" "}
                  {step.deadline > 0 ? `${step.deadline}h` : "Không giới hạn"}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  flexShrink: 0,
                }}
              >
                {canConfigureInitialSignForAction(step.action) && (
                  <Tooltip title="Ký nháy">
                    <Checkbox
                      checked={
                        onInitialSignOnlyChange
                          ? (initialSignOverrides?.[step.id] ??
                            !!step.initialSignOnly)
                          : !!step.initialSignOnly
                      }
                      onChange={(e) =>
                        setStepInitialSignOnly(step.id, e.target.checked)
                      }
                      style={{ fontSize: 11 }}
                    >
                      Ký nháy
                    </Checkbox>
                  </Tooltip>
                )}
                {!isRequiredFirstStep && (
                  <>
                    <Button
                      type="text"
                      size="small"
                      icon={<ArrowUpOutlined />}
                      disabled={stepFormBusy}
                      onClick={() => moveStep(step.id, "up")}
                    />
                    <Button
                      type="text"
                      size="small"
                      icon={<ArrowDownOutlined />}
                      disabled={idx === steps.length - 1 || stepFormBusy}
                      onClick={() => moveStep(step.id, "down")}
                    />
                  </>
                )}
                <Button
                  type="text"
                  size="small"
                  icon={<EditOutlined />}
                  disabled={stepFormBusy}
                  onClick={() => openEdit(step)}
                />
                {!isRequiredFirstStep && (
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    disabled={stepFormBusy}
                    onClick={() => deleteStep(step.id)}
                  />
                )}
              </div>
            </div>
            {renderInlineForm(step.id)}
            {renderAfterStep?.(step)}
            {idx < visibleSteps.length - 1 && (
              <div
                style={{
                  textAlign: "center",
                  color: "#cbd5e1",
                  padding: "6px 0",
                }}
              >
                ↓
              </div>
            )}
          </div>
        );
      })}

      {!externalStepEditor && inlineEditId?.startsWith("new-")
        ? renderInlineForm(inlineEditId)
        : null}
    </div>
  );
});

export default WorkflowStepsInlineEditor;
