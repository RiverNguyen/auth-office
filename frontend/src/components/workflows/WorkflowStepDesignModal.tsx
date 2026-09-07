import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Switch,
  Tag,
  Tooltip,
  message,
} from "antd";
import {
  MailOutlined,
  MinusCircleOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  RollbackOutlined,
  TeamOutlined,
  UserSwitchOutlined,
} from "@ant-design/icons";
import type { Department } from "@/services/departmentService";
import type { Position } from "@/services/positionService";
import type { Role } from "@/services/roleService";
import type { BackendUser } from "@/services/userService";
import type { Customer } from "@/services/customerService";
import {
  canConfigureInitialSignForAction,
  isWorkflowActionSelectableInDesign,
  normalizeWorkflowStepAction,
} from "@/utils/workflowStepSigning";
import {
  type FlowStep,
  type FlowSubAssignee,
  createAssigneeLabelResolver,
  decodeAssignee,
  encodeAssignee,
} from "./workflowStepEditorShared";
import {
  WORKFLOW_ACTION_CFG,
  buildFilteredAssigneeOptions,
  getAssigneeHelpText,
  isInvalidDepartmentHeadTarget,
  type BuildAssigneeOptionsParams,
} from "./workflowStepAssigneeOptions";

export type WorkflowStepDesignModalProps = {
  open: boolean;
  onClose: () => void;
  steps: FlowStep[];
  editingStep: FlowStep | null;
  onStepsChange: (steps: FlowStep[]) => void;
  roles: Role[];
  departments: Department[];
  users: BackendUser[];
  positions?: Position[];
  crmCustomers?: Customer[];
  isMobile?: boolean;
  /** Khi soạn văn bản: lọc người xử lý theo cấp người trình ký */
  assigneeOptionsParams?: BuildAssigneeOptionsParams;
};

export const WorkflowStepDesignModal: React.FC<
  WorkflowStepDesignModalProps
> = ({
  open,
  onClose,
  steps,
  editingStep,
  onStepsChange,
  roles,
  departments,
  users,
  positions = [],
  crmCustomers = [],
  isMobile = false,
  assigneeOptionsParams,
}) => {
  const [stepForm] = Form.useForm();
  const [modalAction, setModalAction] = useState("");
  const [subAssigneesList, setSubAssigneesList] = useState<FlowSubAssignee[]>(
    [],
  );
  const [enableSendBack, setEnableSendBack] = useState(false);

  const getAssigneeLabel = useMemo(
    () => createAssigneeLabelResolver(roles, departments, users, positions),
    [roles, departments, users, positions],
  );

  const assigneeOptions = useMemo(
    () =>
      buildFilteredAssigneeOptions(
        modalAction,
        roles,
        departments,
        users,
        positions,
        assigneeOptionsParams,
      ),
    [modalAction, roles, departments, users, positions, assigneeOptionsParams],
  );

  const internalEmployeeOptions = useMemo(
    () =>
      users
        .filter((u) => u.status === "active" && u.email)
        .map((u) => ({
          label: `${u.fullName} (${u.email})`,
          value: `user:${u.id}`,
        })),
    [users],
  );

  const crmCustomerOptions = useMemo(
    () =>
      crmCustomers
        .filter((c) => c.status === "active")
        .map((c) => ({
          label: `${c.fullName} (${c.email})`,
          value: `crm_customer:${c.id}`,
        })),
    [crmCustomers],
  );

  const customerUserOptions = useMemo(
    () =>
      users
        .filter((u) => u.Role?.code === "ROLE_CUSTOMER")
        .map((u) => ({
          label: `${u.fullName} (${u.email || "chưa có email"}) — tài khoản ngoài`,
          value: `customer:${u.id}`,
        })),
    [users],
  );

  const notificationOptions = useMemo(() => {
    const departmentOptions = departments.map((d) => ({
      label: `${d.name} (gửi cả phòng)`,
      value: `department:${d.id}`,
    }));
    return [
      { label: "Nhân viên trong công ty", options: internalEmployeeOptions },
      { label: "Khách hàng (Quản lý khách hàng)", options: crmCustomerOptions },
      { label: "Tài khoản người dùng ngoài", options: customerUserOptions },
      { label: "Theo phòng ban", options: departmentOptions },
    ];
  }, [
    crmCustomerOptions,
    customerUserOptions,
    departments,
    internalEmployeeOptions,
  ]);

  const getNotificationLabel = (rec: string) => {
    const [type, raw] = rec.split(":");
    const id = Number(raw);
    if (type === "crm_customer" || type === "crm") {
      const c = crmCustomers.find((x) => x.id === id);
      return c ? `KH (danh bạ): ${c.fullName}` : `KH danh bạ #${id}`;
    }
    if (type === "customer") {
      const u = users.find(
        (u) => String(u.id) === String(id) || String(u.username) === String(id),
      );
      return u ? `TK ngoài: ${u.fullName}` : `TK ngoài #${id}`;
    }
    if (type === "department") {
      const d = departments.find((d) => d.id === id);
      return d ? `PB: ${d.name}` : `PB #${id}`;
    }
    if (type === "user") {
      const u = users.find(
        (u) => String(u.id) === String(id) || String(u.username) === String(id),
      );
      return u ? u.fullName : `Người dùng #${id}`;
    }
    return rec;
  };

  const isFinalStep = (order: number) => {
    const maxOrder = steps.length;
    if (!editingStep) return order === maxOrder + 1;
    return order === maxOrder;
  };

  useEffect(() => {
    if (!open) return;
    if (editingStep) {
      const action = normalizeWorkflowStepAction(editingStep.action);
      setModalAction(action);
      setSubAssigneesList(editingStep.subAssignees ?? []);
      setEnableSendBack(!!editingStep.sendBackToStep);
      stepForm.setFieldsValue({
        ...editingStep,
        name: editingStep.name,
        action,
        assigneeValue: encodeAssignee(
          editingStep.assigneeType,
          editingStep.assigneeId,
        ),
        notificationRecipients: editingStep.notificationRecipients ?? [],
        minValue: (editingStep.conditions as { minValue?: number })?.minValue,
        allowDelegate: editingStep.allowDelegate ?? false,
        initialSignOnly: editingStep.initialSignOnly ?? false,
        sendBackToStep: editingStep.sendBackToStep,
      });
    } else {
      setModalAction("");
      setSubAssigneesList([]);
      setEnableSendBack(false);
      stepForm.resetFields();
      stepForm.setFieldsValue({
        deadline: 24,
        notificationRecipients: [],
        allowDelegate: false,
        initialSignOnly: false,
        order: steps.length + 1,
      });
    }
  }, [open, editingStep, stepForm, steps.length]);

  const saveStep = () => {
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
      const missingSubAssignee = subAssigneesList.find(
        (sa) =>
          ["role", "user", "position", "department_head"].includes(
            sa.assigneeType,
          ) && !sa.assigneeId,
      );
      if (missingSubAssignee) {
        message.error("Vui lòng chọn đầy đủ người ký tuần tự");
        return;
      }
      const extras: Partial<FlowStep> = {
        assigneeType: aType,
        assigneeId: aId,
      };
      const selectedRecipients: string[] = vals.notificationRecipients || [];
      const prevConditions =
        editingStep?.conditions && typeof editingStep.conditions === "object"
          ? { ...(editingStep.conditions as Record<string, unknown>) }
          : {};
      const stepAction = normalizeWorkflowStepAction(vals.action);
      const initialSignOnly = Boolean(vals.initialSignOnly);
      extras.initialSignOnly = initialSignOnly;
      extras.conditions = {
        ...prevConditions,
        ...(selectedRecipients.length
          ? { notifications: { email: { recipients: selectedRecipients } } }
          : {}),
        ...(vals.minValue ? { minValue: Number(vals.minValue) } : {}),
      };
      if (initialSignOnly) {
        (extras.conditions as Record<string, unknown>).initialSignOnly = true;
      } else {
        delete (extras.conditions as Record<string, unknown>).initialSignOnly;
      }
      if (Object.keys(extras.conditions as object).length === 0)
        extras.conditions = undefined;
      extras.subAssignees = subAssigneesList.map((sa, i) => ({
        ...sa,
        signOrder: i + 1,
      }));
      extras.sendBackToStep =
        enableSendBack && vals.sendBackToStep ? vals.sendBackToStep : undefined;

      if (editingStep) {
        let arr = steps.map((s) =>
          s.id === editingStep.id
            ? {
                ...editingStep,
                ...vals,
                name: vals.name,
                action: stepAction,
                deadline: vals.deadline ?? 0,
                allowDelegate: vals.allowDelegate ?? false,
                ...extras,
                order: vals.order,
              }
            : s,
        );
        if (vals.order !== editingStep.order) {
          const targetIdx = Math.max(
            0,
            Math.min(arr.length - 1, vals.order - 1),
          );
          const currentIdx = arr.findIndex((s) => s.id === editingStep.id);
          const [moved] = arr.splice(currentIdx, 1);
          arr.splice(targetIdx, 0, moved);
        }
        arr = arr.map((s, i) => ({ ...s, order: i + 1 }));
        onStepsChange(arr);
        message.success("Đã cập nhật bước");
      } else {
        const newStep: FlowStep = {
          id: Date.now().toString(),
          order: vals.order,
          name: vals.name,
          action: stepAction,
          assigneeType: aType,
          assigneeId: aId,
          deadline: vals.deadline ?? 0,
          allowDelegate: vals.allowDelegate ?? false,
          condition: vals.condition,
          ...extras,
        };
        const targetIdx = Math.max(0, Math.min(steps.length, vals.order - 1));
        const arr = [...steps];
        arr.splice(targetIdx, 0, newStep);
        onStepsChange(arr.map((s, i) => ({ ...s, order: i + 1 })));
        message.success("Đã thêm bước mới");
      }
      onClose();
    });
  };

  return (
    <>
      {/* Add/Edit Step Modal — form đầy đủ (Admin luồng trình ký) */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 4,
                height: 18,
                background: "#3b82f6",
                borderRadius: 4,
              }}
            />
            <span style={{ fontWeight: 700 }}>
              {editingStep ? "Chỉnh sửa bước" : "Thêm bước mới"}
            </span>
          </div>
        }
        open={open}
        onOk={saveStep}
        onCancel={onClose}
        okText="Lưu bước"
        cancelText="Hủy"
        width={isMobile ? "100%" : 950}
        style={
          isMobile
            ? { top: 8, maxWidth: "100vw", margin: "0 auto", paddingBottom: 0 }
            : undefined
        }
        styles={
          isMobile
            ? { body: { maxHeight: "calc(100dvh - 140px)", overflow: "auto" } }
            : undefined
        }
        okButtonProps={{ size: "large", block: isMobile }}
        cancelButtonProps={{ size: "large", block: isMobile }}
      >
        <Form
          form={stepForm}
          layout="vertical"
          size="middle"
          style={{ marginTop: 16 }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
              gap: isMobile ? 16 : 24,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 80px",
                  gap: 12,
                }}
              >
                <Form.Item
                  label="Tên bước"
                  name="name"
                  rules={[{ required: true, message: "Nhập tên bước" }]}
                  style={{ marginBottom: 12 }}
                >
                  <Input
                    placeholder="VD: Xét duyệt, Ký số..."
                    disabled={
                      !!editingStep &&
                      steps.findIndex((step) => step.id === editingStep.id) === 0
                    }
                  />
                </Form.Item>
                <Form.Item
                  label="Thứ tự"
                  name="order"
                  initialValue={steps.length + 1}
                  style={{ marginBottom: 12 }}
                >
                  <InputNumber
                    min={1}
                    max={steps.length + 1}
                    disabled={
                      !!editingStep &&
                      steps.findIndex((step) => step.id === editingStep.id) === 0
                    }
                    style={{ width: "100%" }}
                  />
                </Form.Item>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: 12,
                }}
              >
                <Form.Item
                  label="Hành động"
                  name="action"
                  rules={[{ required: true, message: "Chọn hành động" }]}
                  style={{ marginBottom: 12 }}
                >
                  <Select
                    placeholder="Chọn hành động"
                    disabled={
                      !!editingStep &&
                      steps.findIndex((step) => step.id === editingStep.id) === 0
                    }
                    onChange={(v: string) => {
                      setModalAction(v);
                      stepForm.setFieldsValue({
                        assigneeValue: undefined,
                        allowDelegate: ["approve", "sign"].includes(v),
                      });
                    }}
                  >
                    {Object.entries(WORKFLOW_ACTION_CFG)
                      .filter(([key]) =>
                        isWorkflowActionSelectableInDesign(key),
                      )
                      .map(([key, cfg]) => (
                        <Select.Option key={key} value={key}>
                          <span
                            style={{
                              color: cfg.color,
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            {cfg.icon} {cfg.label}
                          </span>
                        </Select.Option>
                      ))}
                  </Select>
                </Form.Item>
                <Form.Item
                  label="Thời hạn (giờ)"
                  name="deadline"
                  style={{ marginBottom: 12 }}
                >
                  <InputNumber
                    min={0}
                    max={720}
                    placeholder="0 = không giới hạn"
                    style={{ width: "100%" }}
                  />
                </Form.Item>
              </div>

              <Form.Item
                label="Người thực hiện chính"
                name="assigneeValue"
                rules={[{ required: true, message: "Chọn người thực hiện" }]}
                style={{ marginBottom: 12 }}
                help={getAssigneeHelpText(modalAction)}
              >
                <Select
                  placeholder={
                    !modalAction
                      ? "Vui lòng chọn hành động trước"
                      : "Chọn vai trò / phòng ban cụ thể"
                  }
                  showSearch
                  optionFilterProp="label"
                  options={assigneeOptions}
                  disabled={!modalAction}
                />
              </Form.Item>

              {["approve", "sign"].includes(modalAction) && (
                <Form.Item
                  name="allowDelegate"
                  label={
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 6 }}
                    >
                      <span>Cho phép ký hộ / ủy quyền</span>
                      <Tooltip title="Cho phép người xử lý chuyển văn bản cho người khác ký thay">
                        <UserSwitchOutlined style={{ color: "#64748b" }} />
                      </Tooltip>
                    </div>
                  }
                  valuePropName="checked"
                  style={{ marginBottom: 12 }}
                >
                  <Switch />
                </Form.Item>
              )}

              <Form.Item
                label="Điều kiện kích hoạt (mô tả)"
                name="condition"
                style={{ marginBottom: 12 }}
              >
                <Input.TextArea
                  rows={2}
                  placeholder="VD: Áp dụng khi giá trị hợp đồng > 1 tỷ đồng"
                />
              </Form.Item>

              <Form.Item
                label="Giá trị hợp đồng tối thiểu (VNĐ)"
                name="minValue"
                style={{ marginBottom: 0 }}
              >
                <InputNumber
                  min={0}
                  style={{ width: "100%" }}
                  placeholder="Ví dụ: 1000000000"
                  formatter={(value) =>
                    `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
                  }
                  parser={(value) =>
                    (value ? value.replace(/\$\s?|(,*)/g, "") : "") as any
                  }
                />
              </Form.Item>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {canConfigureInitialSignForAction(modalAction) && (
                <div
                  style={{
                    background: "#fffbeb",
                    borderRadius: 12,
                    border: "1px solid #fde68a",
                    padding: "12px 16px",
                  }}
                >
                  <Form.Item
                    name="initialSignOnly"
                    valuePropName="checked"
                    style={{ marginBottom: 0 }}
                  >
                    <Checkbox>
                      <span style={{ fontWeight: 600 }}>Ký nháy</span>
                      <span
                        style={{
                          display: "block",
                          fontSize: 11,
                          color: "#92400e",
                          fontWeight: 400,
                          marginTop: 2,
                        }}
                      >
                        Người nhận bước này chỉ thấy ô ký nháy (ảnh), không hiện
                        ký số / CA.
                      </span>
                    </Checkbox>
                  </Form.Item>
                </div>
              )}

              {/* Ký tuần tự — ẩn tạm */}
              {false && ["approve", "sign"].includes(modalAction) && (
                <div
                  style={{
                    background: "#f8fafc",
                    borderRadius: 12,
                    border: "1px solid #e2e8f0",
                    padding: "16px",
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 12,
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          background: "#e0e7ff",
                          color: "#4f46e5",
                          borderRadius: 8,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <TeamOutlined style={{ fontSize: 16 }} />
                      </div>
                      <div>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            color: "#1e293b",
                          }}
                        >
                          Ký tuần tự
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          Thêm nhiều người ký cho bước này
                        </div>
                      </div>
                    </div>
                    <Tooltip title="Văn bản chuyển tuần tự từ người đầu tiên đến cuối cùng.">
                      <QuestionCircleOutlined
                        style={{ color: "#94a3b8", fontSize: 14 }}
                      />
                    </Tooltip>
                  </div>

                  {subAssigneesList.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        marginBottom: 12,
                      }}
                    >
                      {subAssigneesList.map((sa, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: isMobile ? "wrap" : "nowrap",
                            background: "white",
                            padding: "8px",
                            borderRadius: 8,
                            border: "1px solid #e2e8f0",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 800,
                              color: "#4f46e5",
                              fontSize: 11,
                              width: 18,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <Select
                            size="small"
                            style={{ flex: 1 }}
                            value={encodeAssignee(
                              sa.assigneeType,
                              sa.assigneeId,
                            )}
                            placeholder="Chọn..."
                            showSearch
                            optionFilterProp="label"
                            options={buildFilteredAssigneeOptions(
                              modalAction,
                              roles,
                              departments,
                              users,
                              positions,
                            )}
                            onChange={(v) => {
                              const { type, id: newId } = decodeAssignee(v);
                              setSubAssigneesList((prev) =>
                                prev.map((s, i) =>
                                  i === idx
                                    ? {
                                        ...s,
                                        assigneeType: type,
                                        assigneeId: newId,
                                      }
                                    : s,
                                ),
                              );
                            }}
                          />
                          <InputNumber
                            size="small"
                            min={0}
                            max={720}
                            value={sa.deadline}
                            style={{ width: 65 }}
                            placeholder="h"
                            onChange={(v) =>
                              setSubAssigneesList((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, deadline: v ?? 0 } : s,
                                ),
                              )
                            }
                          />
                          <Tooltip title="Cho phép ủy quyền">
                            <Switch
                              size="small"
                              checked={sa.allowDelegate}
                              onChange={(v) =>
                                setSubAssigneesList((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, allowDelegate: v } : s,
                                  ),
                                )
                              }
                            />
                          </Tooltip>
                          <Button
                            type="text"
                            danger
                            size="small"
                            icon={<MinusCircleOutlined />}
                            onClick={() =>
                              setSubAssigneesList((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                          />
                        </div>
                      ))}

                      <Form.Item
                        shouldUpdate={(prev, curr) =>
                          prev.assigneeValue !== curr.assigneeValue
                        }
                        noStyle
                      >
                        {({ getFieldValue }) => {
                          const val = getFieldValue("assigneeValue");
                          if (!val) return null;
                          const { type, id } = decodeAssignee(val);
                          return (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                background: "#f0fdf4",
                                padding: "8px",
                                borderRadius: 8,
                                border: "1px dashed #22c55e",
                              }}
                            >
                              <span
                                style={{
                                  fontWeight: 800,
                                  color: "#16a34a",
                                  fontSize: 11,
                                  width: 18,
                                }}
                              >
                                {subAssigneesList.length + 1}
                              </span>
                              <div
                                style={{
                                  flex: 1,
                                  fontSize: 12,
                                  color: "#15803d",
                                  fontWeight: 600,
                                }}
                              >
                                Ký chính: {getAssigneeLabel(type, id)}
                              </div>
                              <Tag
                                color="success"
                                style={{ margin: 0, fontSize: 10 }}
                              >
                                Người thực hiện chính
                              </Tag>
                            </div>
                          );
                        }}
                      </Form.Item>
                    </div>
                  )}
                  <Button
                    type="dashed"
                    icon={<PlusOutlined />}
                    block
                    onClick={() =>
                      setSubAssigneesList((prev) => [
                        ...prev,
                        {
                          signOrder: prev.length + 1,
                          assigneeType: "role",
                          assigneeId: undefined,
                          deadline: 24,
                          allowDelegate: false,
                        },
                      ])
                    }
                    style={{ borderRadius: 8 }}
                  >
                    Thêm người thực hiện
                  </Button>
                </div>
              )}

              {/* Thông báo qua email — ẩn tạm */}
              {false && <Form.Item shouldUpdate>
                {() => {
                  const order =
                    stepForm.getFieldValue("order") ??
                    editingStep?.order ??
                    steps.length + 1;
                  const showNotificationField =
                    ["approve", "sign", "publish"].includes(modalAction) &&
                    isFinalStep(order);
                  return showNotificationField ? (
                    <div
                      style={{
                        background: "#f0f9ff",
                        borderRadius: 12,
                        border: "1px solid #bae6fd",
                        padding: "16px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            background: "#e0f2fe",
                            color: "#0284c7",
                            borderRadius: 8,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <MailOutlined style={{ fontSize: 16 }} />
                        </div>
                        <div>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: 13,
                              color: "#0c4a6e",
                            }}
                          >
                            Thông báo qua email (bước cuối)
                          </div>
                          <div style={{ fontSize: 11, color: "#0369a1" }}>
                            Khi bước này hoàn thành, hệ thống gửi email qua SMTP
                          </div>
                        </div>
                      </div>
                      <Form.Item
                        name="notificationRecipients"
                        style={{ marginBottom: 0 }}
                        help="Chọn nhân viên hoặc khách hàng nhận email."
                      >
                        <Select
                          mode="multiple"
                          placeholder="Chọn người nhận email..."
                          options={notificationOptions}
                          optionFilterProp="label"
                          showSearch
                          listHeight={320}
                          tagRender={(props) => {
                            const { label, value, closable, onClose } = props;
                            const v = String(value ?? "");
                            const text =
                              typeof label === "string" && label
                                ? label
                                : getNotificationLabel(v);
                            return (
                              <Tag
                                closable={closable}
                                onClose={onClose}
                                style={{ marginRight: 4 }}
                                color="blue"
                              >
                                {text}
                              </Tag>
                            );
                          }}
                        />
                      </Form.Item>
                    </div>
                  ) : null;
                }}
              </Form.Item>}

              <Form.Item
                shouldUpdate={(prev, curr) => prev.order !== curr.order}
              >
                {() => {
                  const order = stepForm.getFieldValue("order");
                  if (order === 1) return null;

                  return (
                    <div
                      style={{
                        background: "#fef2f2",
                        borderRadius: 12,
                        border: "1px solid #fecaca",
                        padding: "16px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: enableSendBack ? 12 : 0,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              background: "#fee2e2",
                              color: "#ef4444",
                              borderRadius: 8,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <RollbackOutlined style={{ fontSize: 16 }} />
                          </div>
                          <div>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: 13,
                                color: "#991b1b",
                              }}
                            >
                              Từ chối
                            </div>
                            <div style={{ fontSize: 11, color: "#dc2626" }}>
                              Cho phép từ chối và trả về bước trước
                            </div>
                          </div>
                        </div>
                        <Switch
                          size="small"
                          checked={enableSendBack}
                          onChange={setEnableSendBack}
                        />
                      </div>
                      {enableSendBack && (
                        <Form.Item
                          label="Từ chối về bước"
                          name="sendBackToStep"
                          style={{ marginBottom: 0, marginTop: 12 }}
                        >
                          <Select
                            placeholder="Chọn bước đích"
                            allowClear
                            style={{ width: "100%" }}
                          >
                            {steps
                              .filter((s) => s.order < order)
                              .map((s) => (
                                <Select.Option key={s.order} value={s.order}>
                                  Bước {s.order}: {s.name}
                                </Select.Option>
                              ))}
                          </Select>
                        </Form.Item>
                      )}
                    </div>
                  );
                }}
              </Form.Item>
            </div>
          </div>
        </Form>
      </Modal>
    </>
  );
};

export default WorkflowStepDesignModal;
