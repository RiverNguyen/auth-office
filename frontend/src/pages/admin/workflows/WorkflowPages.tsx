import React, { useEffect, useMemo, useState } from "react";
import {
  Table,
  Button,
  Tag,
  Space,
  Form,
  Input,
  Select,
  Popconfirm,
  message,
  Tooltip,
  Divider,
  Spin,
  Card,
  Pagination,
  Popover,
  Alert,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  EyeOutlined,
  CopyOutlined,
  ArrowLeftOutlined,
  SaveOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import workflowService from "../../../services/workflowService";
import type { WorkflowStep } from "../../../services/workflowService";
import documentTypeService from "../../../services/documentTypeService";
import type { DocumentType } from "../../../services/documentTypeService";
import roleService, { Role } from "../../../services/roleService";
import departmentService from "../../../services/departmentService";
import type { Department } from "../../../services/departmentService";
import positionService, { Position } from "../../../services/positionService";
import userService, { BackendUser } from "../../../services/userService";
import customerService, { Customer } from "../../../services/customerService";
import { flattenBravoDepartmentSelectOptions } from "@/utils/bravoDepartment";
import { mergePositionCatalog } from "@/utils/positionCatalog";
import { useAuthStore } from "@/store/authStore";
import {
  isWorkflowStepInitialSignOnly,
  normalizeWorkflowStepAction,
} from "@/utils/workflowStepSigning";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  getApiErrorMessage,
  showErrorNotification,
  workflowSaveErrorHint,
} from "../../../utils/notificationUtils";
import WorkflowStepsInlineEditor from "@/components/workflows/WorkflowStepsInlineEditor";
import WorkflowStepDesignModal from "@/components/workflows/WorkflowStepDesignModal";

type WorkflowStatus = "active" | "draft" | "inactive";
interface Workflow {
  id: number;
  name: string;
  code: string;
  docType: string;
  steps: number;
  status: WorkflowStatus;
  createdAt: string;
  usedCount: number;
  createdBy?: string | number;
  createdByName?: string;
  description?: string;
  isDocumentInstance?: boolean;
  documentTypeId?: number;
  documentTypeIds?: number[];
  bravoDepartmentIds?: number[];
  bravoDepartmentNames?: string[];
  WorkflowSteps?: WorkflowStep[];
}

const getWorkflowDepartmentNames = (workflow: {
  bravoDepartmentNames?: string[];
  bravoDepartmentIds?: number[];
}) => {
  const names = workflow.bravoDepartmentNames ?? [];
  if (names.length > 0) return names;
  const ids = workflow.bravoDepartmentIds ?? [];
  return ids.map((id) => `Phòng ban #${id}`);
};

const isGlobalWorkflow = (workflow: {
  bravoDepartmentIds?: number[];
  bravoDepartmentNames?: string[];
}) => getWorkflowDepartmentNames(workflow).length === 0;

const STATUS_MAP: Record<WorkflowStatus, { color: string; label: string }> = {
  active: { color: "green", label: "Hoạt động" },
  draft: { color: "default", label: "Nháp" },
  inactive: { color: "red", label: "Ngừng" },
};

const DOCUMENT_INSTANCE_DESCRIPTIONS = new Set([
  "[document-instance]",
  "Luồng riêng được tạo tự động cho một văn bản",
]);

// --- Workflow List ---
export const WorkflowListPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 10;
  const search = searchParams.get("q") || "";
  const statusFilter =
    (searchParams.get("status") as "all" | WorkflowStatus) || "all";
  const docTypeFilter = Number(searchParams.get("docType")) || 0;
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [docTypeOptions, setDocTypeOptions] = useState<DocumentType[]>([]);
  const [copyingWorkflowId, setCopyingWorkflowId] = useState<number | null>(null);

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        value === "" ||
        value === "all" ||
        (key === "page" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const fetchWorkflows = async (
    p = page,
    ps = pageSize,
    q = search,
    status = statusFilter,
    docType = docTypeFilter,
  ) => {
    try {
      setLoading(true);
      const [wfRes, dtRes] = await Promise.all([
        workflowService.getWorkflows({
          page: p,
          limit: ps,
          search: q.trim() || undefined,
          status: status !== "all" ? status : undefined,
          documentTypeId: docType > 0 ? docType : undefined,
          // Quản trị: xem mọi luồng (kể cả theo phòng ban cụ thể)
          scoped: false,
        }),
        documentTypeService.getDocTypes({ limit: 100 }),
      ]);

      const dtListRaw: any = dtRes as any;
      const dtInner: any = Array.isArray(dtListRaw?.data)
        ? dtListRaw.data
        : dtListRaw;
      const dtList: DocumentType[] = Array.isArray(dtInner)
        ? dtInner
        : (dtInner?.data ?? []);
      setDocTypeOptions(dtList.filter((d) => d.status === "active"));
      const dtMap = new Map(dtList.map((dt) => [dt.id, dt.name]));

      const workflowsData = wfRes.data || [];
      const mapped = workflowsData.map((w) => {
        const creatorName =
          w.Creator?.fullName?.trim() || w.Creator?.username?.trim() || "—";
        const documentTypeIds = w.documentTypeIds?.length
          ? w.documentTypeIds
          : w.documentTypeId
            ? [w.documentTypeId]
            : [];
        return {
          id: w.id,
          name: w.name,
          code: w.code,
          docType: documentTypeIds.length
            ? documentTypeIds
                .map((id) => dtMap.get(id) ?? `#${id}`)
                .join(", ")
            : "Tất cả loại VB",
          steps: w.WorkflowSteps?.length ?? 0,
          status: (w.status as WorkflowStatus) || "active",
          createdAt: new Date(w.createdAt).toLocaleDateString("vi-VN"),
          createdBy: w.Creator?.username ?? w.Creator?.id,
          createdByName: creatorName,
          usedCount: w._count?.Documents ?? 0,
          description: w.description,
          isDocumentInstance: DOCUMENT_INSTANCE_DESCRIPTIONS.has(
            String(w.description ?? ""),
          ),
          documentTypeId: w.documentTypeId,
          bravoDepartmentIds: w.bravoDepartmentIds ?? [],
          bravoDepartmentNames: w.bravoDepartmentNames ?? [],
          WorkflowSteps: w.WorkflowSteps,
        };
      });

      setWorkflows(mapped);
      setTotal(wfRes.metadata?.total || mapped.length);
    } catch (err) {
      console.error("Load workflows failed:", err);
      setWorkflows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflows(page, pageSize, search, statusFilter, docTypeFilter);
  }, [page, pageSize, search, statusFilter, docTypeFilter]);

  useEffect(() => {
    if (!isSearchComposing) {
      setSearchInput(search);
    }
  }, [search, isSearchComposing]);

  const commitSearch = (value: string) => {
    updateParams({ q: value, page: 1 });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchInput(val);
    if (!isSearchComposing) {
      commitSearch(val);
    }
  };

  const handleSearchCompositionStart = () => {
    setIsSearchComposing(true);
  };

  const handleSearchCompositionEnd = (
    e: React.CompositionEvent<HTMLInputElement>,
  ) => {
    const value = e.currentTarget.value;
    setIsSearchComposing(false);
    setSearchInput(value);
    commitSearch(value);
  };

  const handleStatusChange = (val: "all" | WorkflowStatus) => {
    updateParams({ status: val, page: 1 });
  };
  const handleDocTypeChange = (val?: number) => {
    updateParams({ docType: val || undefined, page: 1 });
  };
  const handleView = (r: Workflow) =>
    navigate(`/admin/workflows/${r.id}`, { state: r });

  const canManageWorkflow = (workflow: Pick<Workflow, "createdBy">) => {
    const current = String(authUser?.id ?? authUser?.username ?? "")
      .trim()
      .toLowerCase();
    const owner = String(workflow.createdBy ?? "")
      .trim()
      .toLowerCase();
    return Boolean(current && owner && current === owner);
  };

  const handleDelete = (r: Workflow) => {
    workflowService
      .deleteWorkflow(r.id)
      .then(() => {
        fetchWorkflows(); // Refresh data after deletion
        message.success(`Đã xóa "${r.name}"`);
      })
      .catch((err) => {
        const msg = err?.response?.data?.message ?? "Xóa thất bại";
        showErrorNotification(msg);
      });
  };

  const handleCopy = async (r: Workflow) => {
    if (copyingWorkflowId != null) return;
    setCopyingWorkflowId(r.id);
    try {
      await workflowService.cloneWorkflow(r.id);
      message.success("Đã sao chép quy trình thành bản nháp");
      await fetchWorkflows();
    } catch (err: any) {
      showErrorNotification(err?.response?.data?.message ?? "Sao chép quy trình thất bại");
    } finally {
      setCopyingWorkflowId(null);
    }
  };

  const columns = [
    {
      title: "Tên quy trình",
      dataIndex: "name",
      render: (t: string, r: Workflow) => (
        <div>
          <span
            className="font-semibold text-gray-800 cursor-pointer hover:text-blue-600 transition-colors"
            onClick={() => handleView(r)}
          >
            {t}
          </span>
          {r.isDocumentInstance ? (
            <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">
              Luồng riêng văn bản
            </p>
          ) : r.description ? (
            <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">
              {r.description}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      title: "Loại VB",
      dataIndex: "docType",
      width: 150,
      render: (value: string) => {
        if (value === "Tất cả loại VB") {
          return <Tag color="blue" style={{ margin: 0 }}>Tất cả loại VB</Tag>;
        }
        const names = value.split(", ").filter(Boolean);
        const visibleName = names[0] || "Không rõ";
        const hiddenCount = Math.max(0, names.length - 1);
        const content = (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxWidth: 280 }}>
            {names.map((name) => (
              <Tag key={name} color="geekblue" style={{ margin: 0 }}>{name}</Tag>
            ))}
          </div>
        );
        return (
          <Popover content={content} trigger="hover" placement="topLeft">
            <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
              <Tag
                color="geekblue"
                style={{
                  margin: 0,
                  maxWidth: 112,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {visibleName}
              </Tag>
              {hiddenCount > 0 && <Tag style={{ margin: 0 }}>+{hiddenCount}</Tag>}
            </div>
          </Popover>
        );
      },
    },
    {
      title: "Phòng ban",
      width: 180,
      render: (_: unknown, r: Workflow) => {
        if (isGlobalWorkflow(r)) {
          return (
            <Tag
              style={{ margin: 0, color: "#64748b", borderColor: "#e2e8f0" }}
            >
              Tất cả
            </Tag>
          );
        }
        const names = getWorkflowDepartmentNames(r);
        const content = (
          <div style={{ padding: "8px 4px", maxWidth: 320 }}>
            <div
              style={{
                fontWeight: 700,
                marginBottom: 8,
                fontSize: 13,
                borderBottom: "1px solid #f1f5f9",
                paddingBottom: 4,
              }}
            >
              Phòng ban áp dụng
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {names.map((name) => (
                <Tag
                  key={name}
                  color="cyan"
                  style={{ margin: 0, borderRadius: 4, fontWeight: 500 }}
                >
                  {name}
                </Tag>
              ))}
            </div>
          </div>
        );
        const preview = names.slice(0, 2).join(", ");
        const suffix = names.length > 2 ? ` +${names.length - 2}` : "";
        return (
          <Popover content={content} trigger="click" placement="bottomLeft">
            <Tag
              color="cyan"
              style={{
                cursor: "pointer",
                borderRadius: 6,
                padding: "2px 10px",
                fontWeight: 600,
                margin: 0,
                maxWidth: 170,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {preview}
              {suffix}
            </Tag>
          </Popover>
        );
      },
    },
    {
      title: "Số bước",
      dataIndex: "steps",
      width: 90,
      render: (v: number) => <Tag color="blue">{v} bước</Tag>,
    },
    {
      title: "Đã dùng",
      dataIndex: "usedCount",
      width: 90,
      render: (v: number) => (
        <span className={v > 0 ? "font-semibold" : "text-gray-400"}>{v}</span>
      ),
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 110,
      render: (s: WorkflowStatus) => (
        <Tag color={STATUS_MAP[s]?.color}>{STATUS_MAP[s]?.label}</Tag>
      ),
    },
    {
      title: "Người tạo",
      dataIndex: "createdByName",
      width: 160,
      render: (v?: string) => v || "—",
    },
    { title: "Ngày tạo", dataIndex: "createdAt", width: 110 },
    {
      title: "Thao tác",
      width: 140,
      render: (_: unknown, r: Workflow) => (
        <Space size={2}>
          <Button
            type="text"
            icon={<EyeOutlined />}
            size="small"
            title="Xem chi tiết"
            onClick={() => handleView(r)}
          />
          {canManageWorkflow(r) && (
            <Button
              type="text"
              icon={<EditOutlined />}
              size="small"
              title="Chỉnh sửa"
              onClick={() => navigate(`/admin/workflows/${r.id}/edit`)}
            />
          )}
          <Button
            type="text"
            icon={<CopyOutlined />}
            size="small"
            title="Sao chép"
            loading={copyingWorkflowId === r.id}
            disabled={copyingWorkflowId != null}
            onClick={() => handleCopy(r)}
          />
          {canManageWorkflow(r) && (
            <Popconfirm
              title="Xóa quy trình"
              description={
                r.usedCount > 0
                  ? `Quy trình đã được dùng ${r.usedCount} lần. Vẫn tiếp tục xóa?`
                  : "Bạn chắc chắn muốn xóa quy trình này?"
              }
              icon={<ExclamationCircleOutlined style={{ color: "red" }} />}
              okText="Xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDelete(r)}
              disabled={r.status !== "draft" && r.status !== "inactive"}
              overlayStyle={
                isCompact ? { maxWidth: "calc(100vw - 24px)" } : undefined
              }
            >
              <Tooltip
                title={
                  r.status === "active"
                    ? "Chỉ có thể xóa quy trình Nháp hoặc Ngừng hoạt động"
                    : "Xóa"
                }
              >
                <Button
                  type="text"
                  icon={<DeleteOutlined />}
                  size="small"
                  danger
                  disabled={r.status !== "draft" && r.status !== "inactive"}
                />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const paginationProps = {
    current: page,
    pageSize,
    total,
    showSizeChanger: true as const,
    pageSizeOptions: ["5", "10", "15", "20", "50"] as string[],
    onChange: (p: number, ps?: number) => {
      updateParams({ page: p, limit: ps });
    },
  };

  return (
    <div>
      <div className="content-card">
        <div
          style={{
            padding: isCompact ? "12px 12px" : "16px 24px",
            borderBottom: "1px solid var(--border-light)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: isCompact ? "stretch" : "center",
            flexDirection: isCompact ? "column" : "row",
            gap: isCompact ? 12 : 0,
          }}
        >
          <Space
            wrap
            direction={isCompact ? "vertical" : "horizontal"}
            style={isCompact ? { width: "100%" } : undefined}
          >
            <Input
              placeholder="Tìm kiếm quy trình..."
              prefix={<SearchOutlined />}
              style={{ width: isCompact ? "100%" : 280, borderRadius: 8 }}
              value={searchInput}
              onChange={handleSearchChange}
              onCompositionStart={handleSearchCompositionStart}
              onCompositionEnd={handleSearchCompositionEnd}
              allowClear
            />
            <Select
              value={statusFilter}
              onChange={handleStatusChange}
              style={{ width: isCompact ? "100%" : 160 }}
              options={[
                { value: "all", label: "Tất cả trạng thái" },
                { value: "draft", label: "Nháp" },
                { value: "active", label: "Hoạt động" },
                { value: "inactive", label: "Ngừng" },
              ]}
            />
            <Select
              value={docTypeFilter || undefined}
              onChange={handleDocTypeChange}
              style={{ width: isCompact ? "100%" : 180 }}
              placeholder="Tất cả loại VB"
              allowClear
              options={docTypeOptions.map((d) => ({
                value: d.id,
                label: d.name,
              }))}
            />
          </Space>
          <Button
            className="btn-premium-add"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate("/admin/workflows/create")}
            block={isCompact}
          >
            Tạo quy trình
          </Button>
        </div>
        <Spin spinning={loading}>
          {isCompact ? (
            <div style={{ padding: "12px 12px 16px" }}>
              {workflows.length === 0 && !loading ? (
                <div
                  style={{
                    padding: 24,
                    textAlign: "center",
                    color: "var(--gray-400)",
                  }}
                >
                  Không có quy trình phù hợp
                </div>
              ) : (
                <>
                  {workflows.map((r) => (
                    <Card key={r.id} size="small" style={{ marginBottom: 12 }}>
                      {/* mobile: thao tác xuống hàng dưới để tên quy trình dùng hết bề ngang */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 900,
                              color: "var(--gray-800)",
                              cursor: "pointer",
                            }}
                            onClick={() => handleView(r)}
                          >
                            <span
                              style={{
                                display: "inline-block",
                                maxWidth: "100%",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                verticalAlign: "bottom",
                              }}
                            >
                              {r.name}
                            </span>
                          </div>
                          {r.isDocumentInstance ? (
                            <div
                              style={{
                                marginTop: 4,
                                color: "var(--gray-500)",
                                fontSize: 13,
                              }}
                            >
                              Luồng riêng văn bản
                            </div>
                          ) : r.description ? (
                            <div
                              style={{
                                marginTop: 4,
                                color: "var(--gray-500)",
                                fontSize: 13,
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                            >
                              {r.description}
                            </div>
                          ) : null}

                          <div
                            style={{
                              marginTop: 10,
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 8,
                            }}
                          >
                            <Tag style={{ margin: 0 }}>{r.docType}</Tag>
                            {isGlobalWorkflow(r) ? (
                              <Tag
                                style={{
                                  margin: 0,
                                  color: "#64748b",
                                  borderColor: "#e2e8f0",
                                }}
                              >
                                Tất cả PB
                              </Tag>
                            ) : (
                              <Tag color="cyan" style={{ margin: 0 }}>
                                {getWorkflowDepartmentNames(r).length} PB
                              </Tag>
                            )}
                            <Tag color="blue" style={{ margin: 0 }}>
                              {r.steps} bước
                            </Tag>
                            <Tag
                              color={STATUS_MAP[r.status]?.color}
                              style={{ margin: 0 }}
                            >
                              {STATUS_MAP[r.status]?.label}
                            </Tag>
                            <Tag style={{ margin: 0 }}>
                              Đã dùng: {r.usedCount}
                            </Tag>
                          </div>

                          <div
                            style={{
                              marginTop: 8,
                              color: "var(--gray-500)",
                              fontSize: 12,
                            }}
                          >
                            Người tạo: {r.createdByName || "—"}
                          </div>
                          <div
                            style={{
                              marginTop: 4,
                              color: "var(--gray-500)",
                              fontSize: 12,
                            }}
                          >
                            Ngày tạo: {r.createdAt}
                          </div>
                        </div>

                        <div
                          className="wf-card-actions"
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 0,
                            margin: "0 -8px",
                            paddingTop: 6,
                            borderTop: "1px solid var(--border-color)",
                          }}
                        >
                          <Button
                            type="text"
                            icon={<EyeOutlined />}
                            onClick={() => handleView(r)}
                          >
                            Xem
                          </Button>
                          {canManageWorkflow(r) && (
                            <Button
                              type="text"
                              icon={<EditOutlined />}
                              onClick={() =>
                                navigate(`/admin/workflows/${r.id}/edit`)
                              }
                            >
                              Sửa
                            </Button>
                          )}
                          <Button
                            type="text"
                            icon={<CopyOutlined />}
                            onClick={() => handleCopy(r)}
                          >
                            Sao chép
                          </Button>
                          {canManageWorkflow(r) && (
                            <Popconfirm
                              title="Xóa quy trình"
                              description={
                                r.usedCount > 0
                                  ? `Quy trình đã được dùng ${r.usedCount} lần. Vẫn tiếp tục xóa?`
                                  : "Bạn chắc chắn muốn xóa quy trình này?"
                              }
                              icon={
                                <ExclamationCircleOutlined
                                  style={{ color: "red" }}
                                />
                              }
                              okText="Xóa"
                              cancelText="Hủy"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => handleDelete(r)}
                              disabled={
                                r.status !== "draft" && r.status !== "inactive"
                              }
                              overlayStyle={{ maxWidth: "calc(100vw - 24px)" }}
                            >
                              <Button
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                disabled={
                                  r.status !== "draft" &&
                                  r.status !== "inactive"
                                }
                              >
                                Xóa
                              </Button>
                            </Popconfirm>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      paddingTop: 4,
                    }}
                  >
                    <Pagination {...paginationProps} size="small" />
                  </div>
                </>
              )}
            </div>
          ) : (
            <Table
              columns={columns}
              dataSource={workflows}
              rowKey="id"
              pagination={{ ...paginationProps, size: "small" }}
              size="middle"
              className="responsive-table"
              scroll={{ x: 1180, y: 400 }}
            />
          )}
        </Spin>
      </div>
    </div>
  );
};

// --- Workflow Create ---

type StepAssigneeType =
  | "role"
  | "department_head"
  | "user"
  | "position"
  | "block_head"
  | "tgd"
  | "ptgd";

interface FlowSubAssignee {
  signOrder: number;
  assigneeType: StepAssigneeType;
  assigneeId?: string | number;
  deadline: number;
  allowDelegate: boolean;
}

interface FlowStep {
  id: string;
  order: number;
  name: string;
  action: string;
  assigneeType: StepAssigneeType;
  assigneeId?: string | number;
  deadline: number;
  allowDelegate: boolean;
  condition?: string;
  subAssignees?: FlowSubAssignee[];
  sendBackToStep?: number;
  /** Người nhận bước chỉ thấy giao diện ký nháy (ảnh), không ký số CA */
  initialSignOnly?: boolean;
  /** Raw JSON stored on workflow step (used for notifications, triggers, etc.) */
  conditions?: any;
  /** Convenience array of recipients for email notifications (format: "type:id") */
  notificationRecipients?: string[];
}

/** Mã phòng ban không dùng làm "Trưởng phòng cụ thể" (Ban GĐ trong seed vẫn type department). */
const DEPT_HEAD_PICKER_EXCLUDED_CODES = new Set([
  "DEPT_HDQT",
  "DEPT_BGD",
  "DEPT_TGD",
  "DEPT_PTGD_1",
  "DEPT_PTGD_2",
]);

/** Loại phòng không được chọn làm Trưởng phòng cụ thể trong cấu hình luồng. */
function isExcludedTruongPhongCucThe(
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

const getNotificationRecipientsFromConditions = (conditions: any): string[] => {
  const recipients = conditions?.notifications?.email?.recipients;
  if (Array.isArray(recipients))
    return recipients.filter((r) => typeof r === "string");
  return [];
};

const INIT_STEPS: FlowStep[] = [
  {
    id: "1",
    order: 1,
    name: "Trình ký văn bản",
    action: "submit",
    assigneeType: "role",
    deadline: 0,
    allowDelegate: false,
  },
  {
    id: "2",
    order: 2,
    name: "Ký duyệt văn bản",
    action: "approve",
    assigneeType: "role",
    deadline: 48,
    allowDelegate: false,
  },
  {
    id: "3",
    order: 3,
    name: "Ký số văn bản",
    action: "sign",
    assigneeType: "role",
    deadline: 24,
    allowDelegate: false,
  },
];

export const WorkflowCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const isEdit = !!id;
  const authUser = useAuthStore((state) => state.user);
  const [form] = Form.useForm();
  const [steps, setSteps] = useState<FlowStep[]>(INIT_STEPS);
  const [stepModal, setStepModal] = useState(false);
  const [editingStep, setEditingStep] = useState<FlowStep | null>(null);
  const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  /** Khách hàng trong màn Quản lý khách hàng (bảng customers) — dùng email chuẩn cho thông báo */
  const [crmCustomers, setCrmCustomers] = useState<Customer[]>([]);
  const [bravoDepartmentOptions, setBravoDepartmentOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [referenceDataReady, setReferenceDataReady] = useState(!isEdit);
  const [workflowLoading, setWorkflowLoading] = useState(isEdit);
  const [canManageCurrentWorkflow, setCanManageCurrentWorkflow] =
    useState(!isEdit);

  const creatorBravoDepartmentIds = useMemo(() => {
    const authKey = authUser?.id != null ? String(authUser.id) : "";
    if (!authKey) return [];
    const backendUser = users.find(
      (item) =>
        String(item.id) === authKey || String(item.username) === authKey,
    );
    return (backendUser?.bravoDepartmentIds ?? [])
      .map((deptId) => Number(deptId))
      .filter((deptId) => Number.isFinite(deptId) && deptId > 0);
  }, [authUser?.id, users]);

  const isMobile = useMediaQuery("(max-width: 1024px)");

  const isInvalidDepartmentHeadTarget = React.useCallback(
    (departmentId?: string | number) => {
      if (departmentId == null || departmentId === "") return false;
      const dept = departments.find((d) => d.id === Number(departmentId));
      if (!dept) return false;
      return dept.type !== "department" || isExcludedTruongPhongCucThe(dept);
    },
    [departments],
  );

  const mapWfStepsToFlowSteps = React.useCallback(
    (wfSteps: WorkflowStep[]): FlowStep[] => {
      return wfSteps
        .slice()
        .sort((a, b) => a.stepOrder - b.stepOrder)
        .map((s) => {
          const subs: FlowSubAssignee[] = (s.Assignees ?? []).map((sa) => ({
            signOrder: sa.signOrder,
            assigneeType: sa.assigneeType as StepAssigneeType,
            assigneeId: sa.assigneeId,
            deadline: sa.deadlineHours ?? 0,
            allowDelegate: sa.allowDelegate ?? false,
          }));
          const recipients = getNotificationRecipientsFromConditions(
            s.conditions,
          );
          const initialSignOnly = isWorkflowStepInitialSignOnly({
            actionType: s.actionType,
            conditions: s.conditions,
          });
          const action = normalizeWorkflowStepAction(s.actionType);
          return {
            id: String(s.id),
            order: s.stepOrder,
            name: s.stepName,
            action,
            assigneeType: s.assigneeType as StepAssigneeType,
            assigneeId: s.assigneeId,
            deadline: s.deadlineHours ?? 0,
            allowDelegate: s.allowDelegate ?? false,
            subAssignees: subs.length > 0 ? subs : undefined,
            sendBackToStep: s.sendBackToStep ?? undefined,
            initialSignOnly,
            conditions: s.conditions,
            notificationRecipients: recipients.length ? recipients : undefined,
          };
        });
    },
    [],
  );

  useEffect(() => {
    Promise.all([
      documentTypeService.getDocTypes({ limit: 100 }),
      roleService.getRoles(),
      departmentService.getDepartments(),
      userService.getUsers({ limit: 1000 }),
      positionService.getPositions({ includeInactive: true }).catch(() => []),
      customerService
        .getCustomers({ limit: 10000, status: "active" })
        .catch(() => ({ data: [] })),
      departmentService.getBravoTree().catch(() => ({ data: [] })),
    ])
      .then(
        ([
          dtRes,
          roleRes,
          deptRes,
          userRes,
          positionRes,
          custRes,
          bravoRes,
        ]) => {
          // Document Types
          const dtData = Array.isArray(dtRes)
            ? dtRes
            : (dtRes as any).data || [];
          // Giữ cả loại không còn active để form chỉnh sửa vẫn hiển thị tên thay vì raw ID.
          setDocTypes(dtData);

          // Roles
          setRoles(Array.isArray(roleRes) ? roleRes : []);

          // Departments
          setDepartments(Array.isArray(deptRes) ? deptRes : []);

          // Positions — gộp chức danh đang gán user (giống form user admin)
          const userList = userRes.data || [];
          setUsers(userList);
          const positionCatalog = mergePositionCatalog(
            Array.isArray(positionRes) ? positionRes : [],
            userList,
          );
          setPositions(positionCatalog);

          // Bước 1 luôn giao cho chức danh của người tạo luồng.
          if (!isEdit) {
            const authKey = String(authUser?.id ?? authUser?.username ?? "")
              .trim()
              .toLowerCase();
            const creator = userList.find(
              (item) =>
                String(item.id).trim().toLowerCase() === authKey ||
                String(item.username).trim().toLowerCase() === authKey,
            );
            const creatorPositionRowId = String(
              creator?.bravoJobPositionRowId ?? "",
            )
              .trim()
              .toLowerCase();
            const creatorPositionName = String(
              creator?.bravoJobTitleName ??
                creator?.Position?.name ??
                authUser?.positionName ??
                "",
            )
              .trim()
              .toLowerCase();
            const creatorPosition = positionCatalog.find((position) => {
              const rowId = String(position.bravoRowId ?? "")
                .trim()
                .toLowerCase();
              const name = String(position.name ?? "")
                .trim()
                .toLowerCase();
              return (
                (creatorPositionRowId && rowId === creatorPositionRowId) ||
                (creatorPositionName && name === creatorPositionName)
              );
            });
            const creatorPositionId =
              creator?.Position?.id ??
              creatorPosition?.localId ??
              creatorPosition?.id;
            if (creatorPositionId && Number(creatorPositionId) > 0) {
              setSteps((current) =>
                current.map((step, index) =>
                  index === 0
                    ? {
                        ...step,
                        assigneeType: "position",
                        assigneeId: String(creatorPositionId),
                      }
                    : step,
                ),
              );
            }
          }

          // CRM Customers
          const custData = Array.isArray(custRes)
            ? custRes
            : (custRes as any).data || [];
          setCrmCustomers(custData);

          setBravoDepartmentOptions(
            flattenBravoDepartmentSelectOptions(bravoRes?.data ?? []),
          );
        },
      )
      .catch((err) => {
        console.error("WorkflowCreatePage initial load error:", err);
      })
      .finally(() => setReferenceDataReady(true));
  }, []);

  useEffect(() => {
    if (isEdit || creatorBravoDepartmentIds.length === 0) return;
    const current = form.getFieldValue("bravoDepartmentIds");
    if (!Array.isArray(current) || current.length === 0) {
      form.setFieldsValue({ bravoDepartmentIds: creatorBravoDepartmentIds });
    }
  }, [creatorBravoDepartmentIds, form, isEdit]);

  // Load workflow when editing by ID
  useEffect(() => {
    if (!isEdit || !id || !referenceDataReady) return;
    workflowService
      .getWorkflowById(Number(id))
      .then((wf) => {
        const current = String(authUser?.id ?? authUser?.username ?? "")
          .trim()
          .toLowerCase();
        const owner = String(wf.Creator?.username ?? wf.Creator?.id ?? "")
          .trim()
          .toLowerCase();
        const canManage = Boolean(current && owner && current === owner);
        setCanManageCurrentWorkflow(canManage);
        if (!canManage) {
          message.error("Chỉ người tạo luồng trình ký mới được phép chỉnh sửa");
          navigate("/admin/workflows", { replace: true });
          return;
        }
        form.setFieldsValue({
          name: wf.name,
          code:
            String(wf.code ?? "").trim().toLowerCase() === "undefined"
              ? ""
              : wf.code ?? "",
          description: wf.description,
          documentTypeIds: wf.documentTypeIds?.length
            ? wf.documentTypeIds.map(Number).filter((value) => value > 0)
            : wf.documentTypeId
              ? [wf.documentTypeId]
              : [],
          status: wf.status,
          bravoDepartmentIds: (wf.bravoDepartmentIds ?? [])
            .map(Number)
            .filter((value) => value > 0),
        });
        const mapped = mapWfStepsToFlowSteps(wf.WorkflowSteps || []);
        setSteps(mapped.length ? mapped : INIT_STEPS);
      })
      .catch(() => {
        message.error("Không thể tải dữ liệu quy trình");
      })
      .finally(() => setWorkflowLoading(false));
  }, [
    isEdit,
    id,
    form,
    mapWfStepsToFlowSteps,
    authUser?.id,
    navigate,
    referenceDataReady,
  ]);

  const openAdd = () => {
    setEditingStep(null);
    setStepModal(true);
  };

  const openEdit = (s: FlowStep) => {
    setEditingStep(s);
    setStepModal(true);
  };

  const saveWorkflow = async () => {
    if (isEdit && !canManageCurrentWorkflow) {
      message.error("Chỉ người tạo luồng trình ký mới được phép chỉnh sửa");
      return;
    }
    try {
      const values = await form.validateFields();
      if (steps.length === 0) {
        message.error({
          content: (
            <div style={{ textAlign: "center", minWidth: 280 }}>
              <div className="font-semibold" style={{ fontSize: "15px" }}>
                Quy trình trống.
              </div>
              <div style={{ marginTop: 8, fontSize: "13px" }}>
                Vui lòng thêm ít nhất 1 bước.
              </div>
            </div>
          ),
          style: { marginTop: "25vh" },
          duration: 5,
        });
        return;
      }

      // Validate "người thực hiện chính" để tránh tạo luồng bị thiếu người xử lý.
      for (const s of steps) {
        if (
          (s.assigneeType === "role" ||
            s.assigneeType === "user" ||
            s.assigneeType === "position" ||
            s.assigneeType === "department_head") &&
          !s.assigneeId
        ) {
          message.error({
            content: (
              <div style={{ textAlign: "center", minWidth: 280 }}>
                <div className="font-semibold" style={{ fontSize: "15px" }}>
                  Thiếu thông tin.
                </div>
                <div style={{ marginTop: 8, fontSize: "13px" }}>
                  Bước "{s.name}": Vui lòng chọn người thực hiện chính.
                </div>
              </div>
            ),
            style: { marginTop: "25vh" },
            duration: 5,
          });
          return;
        }
        if (
          s.assigneeType === "department_head" &&
          isInvalidDepartmentHeadTarget(s.assigneeId)
        ) {
          message.error({
            content: (
              <div style={{ textAlign: "center", minWidth: 280 }}>
                <div className="font-semibold" style={{ fontSize: "15px" }}>
                  Sai loại đơn vị.
                </div>
                <div style={{ marginTop: 8, fontSize: "13px" }}>
                  Bước "{s.name}": Vui lòng chọn phòng ban nghiệp vụ.
                </div>
              </div>
            ),
            style: { marginTop: "25vh" },
            duration: 5,
          });
          return;
        }

        for (const sa of s.subAssignees ?? []) {
          if (
            (sa.assigneeType === "role" ||
              sa.assigneeType === "user" ||
              sa.assigneeType === "position" ||
              sa.assigneeType === "department_head") &&
            !sa.assigneeId
          ) {
            message.error({
              content: (
                <div style={{ textAlign: "center", minWidth: 280 }}>
                  <div className="font-semibold" style={{ fontSize: "15px" }}>
                    Thiếu thông tin.
                  </div>
                  <div style={{ marginTop: 8, fontSize: "13px" }}>
                    Bước "{s.name}" (người ký #{sa.signOrder ?? ""}): Vui lòng
                    chọn người cụ thể trong ký tuần tự.
                  </div>
                </div>
              ),
              style: { marginTop: "25vh" },
              duration: 5,
            });
            return;
          }
          if (
            sa.assigneeType === "department_head" &&
            isInvalidDepartmentHeadTarget(sa.assigneeId)
          ) {
            message.error({
              content: (
                <div style={{ textAlign: "center", minWidth: 280 }}>
                  <div className="font-semibold" style={{ fontSize: "15px" }}>
                    Sai loại đơn vị.
                  </div>
                  <div style={{ marginTop: 8, fontSize: "13px" }}>
                    Bước "{s.name}" (người ký #{sa.signOrder}): Vui lòng chọn
                    phòng ban nghiệp vụ.
                  </div>
                </div>
              ),
              style: { marginTop: "25vh" },
              duration: 5,
            });
            return;
          }
        }
      }

      const validActions = ["submit", "review", "approve", "sign", "publish"];
      const selectedBravoDepartmentIds = Array.isArray(
        values.bravoDepartmentIds,
      )
        ? values.bravoDepartmentIds
            .map((deptId: number) => Number(deptId))
            .filter((deptId: number) => Number.isFinite(deptId) && deptId > 0)
        : [];
      const payload = {
        name: values.name,
        code: String(values.code ?? "").trim().toUpperCase() || undefined,
        description: values.description,
        documentTypeIds: Array.isArray(values.documentTypeIds)
          ? values.documentTypeIds
          : [],
        documentTypeId: Array.isArray(values.documentTypeIds)
          ? values.documentTypeIds[0]
          : undefined,
        bravoDepartmentIds:
          selectedBravoDepartmentIds.length > 0
            ? selectedBravoDepartmentIds
            : !isEdit
              ? creatorBravoDepartmentIds
              : [],
        status: values.status,
        steps: steps.map((s, i) => {
          const action = normalizeWorkflowStepAction(s.action);
          const actionType = validActions.includes(action) ? action : "review";
          return {
            stepOrder: i + 1,
            stepName: s.name,
            actionType,
            assigneeType: s.assigneeType,
            assigneeId: s.assigneeId,
            deadlineHours: s.deadline > 0 ? s.deadline : undefined,
            allowDelegate: s.allowDelegate ?? false,
            sendBackToStep: s.sendBackToStep || undefined,
            conditions: (() => {
              const base =
                s.conditions && typeof s.conditions === "object"
                  ? { ...(s.conditions as Record<string, unknown>) }
                  : {};
              const initialOnly = s.initialSignOnly;
              if (initialOnly) base.initialSignOnly = true;
              else delete base.initialSignOnly;
              return Object.keys(base).length ? base : undefined;
            })(),
            assignees: s.subAssignees?.length
              ? s.subAssignees.map((sa) => ({
                  signOrder: sa.signOrder,
                  assigneeType: sa.assigneeType,
                  assigneeId: sa.assigneeId,
                  deadlineHours: sa.deadline > 0 ? sa.deadline : undefined,
                  allowDelegate: sa.allowDelegate,
                }))
              : undefined,
          };
        }),
      };

      setSaving(true);
      if (isEdit) {
        await workflowService.updateWorkflow(Number(id), payload);
      } else {
        const createdRes: any = await workflowService.createWorkflow(payload);
        const createdId =
          Number(createdRes?.data?.id ?? createdRes?.id ?? 0) || null;
        if (createdId) {
          message.success("Đã tạo quy trình");
          // Điều hướng sang trang chi tiết để tránh cảm giác "mất" do filter/pagination.
          navigate(`/admin/workflows/${createdId}`);
          return;
        }
      }
      message.success(isEdit ? "Đã cập nhật quy trình" : "Đã tạo quy trình");
      navigate("/admin/workflows");
    } catch (err: unknown) {
      const msg = getApiErrorMessage(err, "Lưu quy trình thất bại");
      showErrorNotification(msg, "Lưu quy trình thất bại", {
        hint: workflowSaveErrorHint(msg),
        duration: 8,
      });
    } finally {
      setSaving(false);
    }
  };

  const totalHours = useMemo(
    () => steps.reduce((a, s) => a + (s.deadline || 0), 0),
    [steps],
  );

  if (isEdit && workflowLoading) {
    return (
      <div
        style={{
          minHeight: "calc(100vh - 64px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f8fafc",
        }}
      >
        <Spin size="large" tip="Đang tải thông tin quy trình..." />
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "calc(100vh - 64px)",
        background: "#f8fafc",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Sticky Header */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          background: "white",
          borderBottom: "1px solid #e2e8f0",
          padding: isMobile ? "10px 12px" : "12px 24px",
          display: "flex",
          alignItems: isMobile ? "stretch" : "center",
          justifyContent: "space-between",
          flexDirection: isMobile ? "column" : "row",
          gap: isMobile ? 12 : 0,
          boxShadow: "0 1px 8px rgba(0,0,0,.04)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            minWidth: 0,
          }}
        >
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#0f172a" }}>
              {isEdit ? "Chỉnh sửa quy trình" : "Tạo quy trình mới"}
            </div>
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Cấu hình luồng xử lý và các bước phê duyệt
            </div>
          </div>
        </div>

        <div
          style={{
            width: isMobile ? "100%" : 100,
            textAlign: isMobile ? "left" : "right",
          }}
        >
          <Button onClick={() => navigate(-1)} block={isMobile}>
            Hủy
          </Button>
        </div>
      </div>

      <div
        style={{
          maxWidth: 1400,
          margin: "0 auto",
          padding: isMobile ? "16px 12px" : "24px 16px",
          width: "100%",
          flex: 1,
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile ? "1fr" : "1fr 600px",
            gap: isMobile ? 16 : 24,
          }}
        >
          {/* Left Column: General Configuration */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                background: "white",
                borderRadius: 16,
                border: "1px solid #e2e8f0",
                padding: isMobile ? "16px 12px 10px" : "24px 24px 10px 24px",
                boxShadow: "0 1px 4px rgba(0,0,0,.04)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    width: 4,
                    height: 20,
                    background: "var(--primary)",
                    borderRadius: 4,
                  }}
                />
                <span
                  style={{ fontWeight: 700, fontSize: 15, color: "#1e293b" }}
                >
                  Thông tin cấu hình
                </span>
              </div>

              <Form form={form} layout="vertical" size="middle">
                <Form.Item
                  label="Tên quy trình"
                  name="name"
                  rules={[{ required: true, message: "Nhập tên quy trình" }]}
                  style={{ marginBottom: 5 }}
                >
                  <Input placeholder="VD: Quy trình ký..." />
                </Form.Item>
                <Form.Item
                  label="Mã quy trình"
                  name="code"
                  rules={[
                    { max: 20, message: "Mã quy trình tối đa 20 ký tự" },
                  ]}
                  help="Để trống sẽ tự sinh mã."
                  style={{ marginBottom: 5 }}
                >
                  <Input
                    placeholder="Tự sinh nếu để trống"
                    maxLength={20}
                    style={{ textTransform: "uppercase" }}
                  />
                </Form.Item>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                    gap: 5,
                  }}
                >
                  <Form.Item
                    label="Loại văn bản"
                    name="documentTypeIds"
                    style={{ marginBottom: 5 }}
                    extra="Để trống = luồng dùng cho tất cả loại văn bản"
                  >
                    <Select
                      mode="multiple"
                      placeholder="Tất cả loại VB"
                      allowClear
                      style={{ width: "100%" }}
                    >
                      {docTypes.map((dt) => (
                        <Select.Option key={dt.id} value={dt.id}>
                          {dt.name}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                  <Form.Item
                    label="Trạng thái"
                    name="status"
                    initialValue={isEdit ? undefined : "active"}
                    style={{ marginBottom: 5 }}
                    extra={
                      !isEdit
                        ? "Chọn “Hoạt động” để luồng hiện khi tạo văn bản"
                        : undefined
                    }
                  >
                    <Select
                      options={[
                        { value: "draft", label: "Nháp" },
                        { value: "active", label: "Hoạt động" },
                        { value: "inactive", label: "Đã ngưng" },
                      ]}
                    />
                  </Form.Item>
                </div>
                <Form.Item
                  label="Phòng ban áp dụng"
                  name="bravoDepartmentIds"
                  initialValue={[]}
                  style={{ marginBottom: 5 }}
                  extra="Mặc định áp dụng phòng ban của người tạo. Để trống sẽ tự gán phòng ban người tạo. Chọn phòng ban cha sẽ áp dụng cho cả phòng ban con."
                >
                  <Select
                    mode="multiple"
                    placeholder="Chọn một hoặc nhiều phòng ban Bravo..."
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    options={bravoDepartmentOptions}
                  />
                </Form.Item>
                <Form.Item
                  label="Mô tả"
                  name="description"
                  style={{ marginBottom: 0 }}
                >
                  <Input.TextArea rows={3} placeholder="Mô tả tóm tắt..." />
                </Form.Item>
              </Form>
            </div>

            <div
              style={{
                background: "white",
                borderRadius: 16,
                border: "1px solid #e2e8f0",
                padding: "20px",
                boxShadow: "0 1px 4px rgba(0,0,0,.04)",
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 14,
                  color: "#1e293b",
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <SyncOutlined style={{ color: "#4f46e5" }} /> Tổng quát
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <span style={{ fontSize: 13, color: "#64748b" }}>Số bước</span>
                <span
                  style={{ fontWeight: 800, fontSize: 16, color: "#4f46e5" }}
                >
                  {steps.length}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: 16,
                }}
              >
                <span style={{ fontSize: 13, color: "#64748b" }}>
                  Tổng thời gian
                </span>
                <span
                  style={{ fontWeight: 700, fontSize: 13, color: "#3b82f6" }}
                >
                  {totalHours} giờ
                </span>
              </div>

              {steps.length > 0 && (
                <>
                  <Divider style={{ margin: "12px 0" }} />
                  <div
                    style={{
                      fontSize: 11,
                      color: "#64748b",
                      marginBottom: 10,
                      fontWeight: 600,
                    }}
                  >
                    CẤU TRÚC LUỒNG
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "8px 12px",
                    }}
                  >
                    {steps.map((s, idx) => (
                      <div
                        key={s.id}
                        style={{
                          display: "flex",
                          gap: 6,
                          alignItems: "center",
                          background: "#f8fafc",
                          padding: "4px 10px",
                          borderRadius: 8,
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 4,
                            background: "#4f46e5",
                            color: "white",
                            fontSize: 8,
                            fontWeight: 800,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {idx + 1}
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            color: "#475569",
                            fontWeight: 600,
                          }}
                        >
                          {s.name}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right Column: Step Designer */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                background: "white",
                borderRadius: 16,
                border: "1px solid #e2e8f0",
                padding: isMobile ? "16px 12px 10px" : "24px 24px 10px 24px",
                boxShadow: "0 1px 4px rgba(0,0,0,.04)",
                flex: 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: isMobile ? "stretch" : "center",
                  justifyContent: "space-between",
                  marginBottom: 24,
                  flexDirection: isMobile ? "column" : "row",
                  gap: isMobile ? 10 : 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 4,
                      height: 20,
                      background: "#3b82f6",
                      borderRadius: 4,
                    }}
                  />
                  <span
                    style={{ fontWeight: 700, fontSize: 15, color: "#1e293b" }}
                  >
                    Thiết kế luồng xử lý
                  </span>
                </div>
              </div>

              {steps.some(
                (s) => s.order === 1 && s.assigneeType === "block_head",
              ) &&
                steps.some(
                  (s) => s.action === "sign" && s.assigneeType === "tgd",
                ) && (
                  <Alert
                    message="Cảnh báo: Tiềm ẩn sự trùng lặp vai trò"
                    description="Quy trình này có nhiều bước phê duyệt/ký số có thể hội tụ về cùng một người (ví dụ: Trưởng khối đồng thời là Tổng Giám đốc). Nếu điều này xảy ra, một người sẽ phải thực hiện ký nhiều lần trên cùng một văn bản. Vui lòng kiểm tra lại luồng hoặc thiết lập người ký thay phù hợp."
                    type="warning"
                    showIcon
                    style={{ marginBottom: 20, borderRadius: 12 }}
                  />
                )}

              <WorkflowStepsInlineEditor
                steps={steps}
                onChange={setSteps}
                externalStepEditor
                onEditStep={openEdit}
                onAddStep={openAdd}
                roles={roles}
                departments={departments}
                users={users}
                positions={positions}
                maxHeight={isMobile ? 420 : 640}
              />
            </div>
          </div>
        </div>
      </div>

      <WorkflowStepDesignModal
        open={stepModal}
        onClose={() => setStepModal(false)}
        steps={steps}
        editingStep={editingStep}
        onStepsChange={setSteps}
        roles={roles}
        departments={departments}
        users={users}
        positions={positions}
        crmCustomers={crmCustomers}
        isMobile={isMobile}
      />

      {/* Sticky Footer */}
      <div
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 20,
          background: "color-mix(in srgb, var(--bg-card) 92%, transparent)",
          backdropFilter: "blur(8px)",
          borderTop: "1px solid var(--border-color)",
          padding: isMobile ? "12px" : "12px 24px",
          display: "flex",
          alignItems: "stretch",
          justifyContent: "space-between",
          flexDirection: isMobile ? "column" : "row",
          gap: isMobile ? 10 : 0,
          boxShadow: "0 -1px 8px rgba(0,0,0,.04)",
        }}
      >
        <Button
          size="large"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate(-1)}
          style={{ borderRadius: 8 }}
          block={isMobile}
        >
          Hủy bỏ
        </Button>

        <div
          style={{
            display: "flex",
            gap: 12,
            flexDirection: isMobile ? "column" : "row",
            width: isMobile ? "100%" : "auto",
          }}
        >
          <Button
            type="primary"
            size="large"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={saveWorkflow}
            block={isMobile}
            style={{
              background: "var(--primary-gradient)",
              border: "none",
              borderRadius: 8,
              padding: isMobile ? undefined : "0 40px",
              fontWeight: 700,
            }}
          >
            {isEdit ? "Cập nhật quy trình" : "Lưu quy trình mới"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default WorkflowListPage;
