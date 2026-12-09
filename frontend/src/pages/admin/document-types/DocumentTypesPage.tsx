import React, { useState, useEffect, useMemo } from "react";
import { validateUploadFile } from "@/utils/allowedFileExtensions";
import { useSearchParams } from "react-router-dom";
import {
  Table,
  Button,
  Modal,
  Form,
  Input,
  Select,
  Switch,
  Tag,
  message,
  Tooltip,
  Popconfirm,
  Badge,
  Descriptions,
  Spin,
  Card,
  Pagination,
  Tabs,
  Upload,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  FileTextOutlined,
  CodeOutlined,
  TagOutlined,
  EyeOutlined,
  SearchOutlined,
  CloudUploadOutlined,
  SaveOutlined,
} from "@ant-design/icons";
import { OnlyOfficeEditorFrame } from "@/components/editor/OnlyOfficeEditorModal";
import documentTypeService, {
  DocumentType,
} from "../../../services/documentTypeService";
import workflowService from "../../../services/workflowService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePermissions } from "@/hooks/usePermissions";
import { showErrorNotification } from "../../../utils/notificationUtils";
import settingsService from "@/services/settingsService";
import departmentService from "@/services/departmentService";
import type { BravoDeptTreeNode } from "@/services/departmentService";
import onlyOfficeTemplateService, {
  OnlyOfficeTemplateConfig,
} from "@/services/onlyOfficeTemplateService";
import {
  formatExtList,
  getAllowedTemplateExtensions,
} from "@/utils/allowedFileExtensions";
import {
  buildBravoDepartmentNameMap,
  flattenBravoDepartmentSelectOptions,
} from "@/utils/bravoDepartment";
import { useAuthStore } from "@/store/authStore";
const { Option } = Select;

type AdminTabKey = "types" | "templates";

const COLOR_OPTIONS = [
  { value: "blue", label: "🔵 Xanh dương" },
  { value: "green", label: "🟢 Xanh lá" },
  { value: "purple", label: "🟣 Tím" },
  { value: "orange", label: "🟠 Cam" },
  { value: "cyan", label: "🩵 Xanh cyan" },
  { value: "volcano", label: "🔴 Đỏ" },
  { value: "gold", label: "🟡 Vàng" },
  { value: "magenta", label: "🌸 Hồng" },
];

const DocumentTypesPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const { hasPermission } = usePermissions();
  const currentUser = useAuthStore((s) => s.user);
  const canCreateDocType = hasPermission("DOC_TYPE_CREATE");
  const canUpdateDocType = hasPermission("DOC_TYPE_UPDATE");
  const canDeleteDocType = hasPermission("DOC_TYPE_DELETE");
  const isDocTypeOwner = (r: DocumentType) => {
    const me = String(currentUser?.username ?? currentUser?.id ?? "").trim();
    const creator = String(r.createdByUsername ?? "").trim();
    return !!me && !!creator && me.toLowerCase() === creator.toLowerCase();
  };
  const canEditDocType = (r: DocumentType) =>
    canUpdateDocType && isDocTypeOwner(r);
  const canRemoveDocType = (r: DocumentType) =>
    canDeleteDocType && isDocTypeOwner(r) && !r.isSystem;
  const [adminTab, setAdminTab] = React.useState<AdminTabKey>("types");
  const [searchParams, setSearchParams] = useSearchParams();

  // URL state
  const search = searchParams.get("q") || "";
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 10;

  const [types, setTypes] = useState<DocumentType[]>([]);
  const [loading, setLoading] = useState(false);
  const [templateUploadLoading, setTemplateUploadLoading] = useState(false);
  const [templateForceSaving, setTemplateForceSaving] = useState(false);
  const [onlyOfficeConfig, setOnlyOfficeConfig] = useState<OnlyOfficeTemplateConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentType | null>(null);
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();
  const [viewing, setViewing] = useState<DocumentType | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [bravoDepartmentTree, setBravoDepartmentTree] = useState<
    BravoDeptTreeNode[]
  >([]);
  const bravoDepartmentOptions = useMemo(
    () => flattenBravoDepartmentSelectOptions(bravoDepartmentTree),
    [bravoDepartmentTree],
  );
  const bravoDepartmentNameMap = useMemo(
    () => buildBravoDepartmentNameMap(bravoDepartmentTree),
    [bravoDepartmentTree],
  );
  const [templateTypeId, setTemplateTypeId] = useState<number | null>(null);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<{
    allowedExts?: string;
  } | null>(null);
  const allowedTemplateExts = useMemo(
    () => getAllowedTemplateExtensions(generalSettings?.allowedExts),
    [generalSettings],
  );
  const allowedTemplateLabel = formatExtList(
    allowedTemplateExts,
    "chưa cấu hình",
  );

  const selectedTemplateType =
    templateTypeId != null
      ? (types.find((t) => t.id === templateTypeId) ?? null)
      : null;

  useEffect(() => {
    settingsService
      .getByGroup("general")
      .then(setGeneralSettings)
      .catch(() => {});
  }, []);

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        value === "" ||
        (key === "page" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const fetchTypes = async () => {
    try {
      setLoading(true);
      const [typesRes, wfData, bravoTreeRes] = await Promise.all([
        documentTypeService.getDocTypes({ limit: 100 }),
        workflowService.getWorkflows({ limit: 1000 }),
        departmentService.getBravoTree().catch(() => ({ data: [] })),
      ]);
      setTypes(typesRes.data);
      setBravoDepartmentTree(bravoTreeRes.data ?? []);
      const wfList = Array.isArray(wfData)
        ? wfData
        : ((wfData as any).data ?? []);
      setWorkflowOptions(
        wfList.map((w: any) => ({
          value: String(w.id),
          label: `${w.name} (${w.WorkflowSteps?.length ?? 0} bước)`,
        })),
      );
    } catch {
      showErrorNotification("Không thể tải danh sách loại văn bản!");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTypes();
  }, []);

  useEffect(() => {
    if (templateTypeId != null) return;
    if (types.length === 0) return;
    const owned =
      types.find((t) => t.status === "active" && isDocTypeOwner(t)) ??
      types.find((t) => isDocTypeOwner(t));
    const first =
      owned ?? types.find((t) => t.status === "active") ?? types[0];
    setTemplateTypeId(first?.id ?? null);
  }, [types, templateTypeId]);

  useEffect(() => {
    if (templateTypeId == null) return;
    setOnlyOfficeConfig(null);
    onlyOfficeTemplateService
      .getConfig(templateTypeId)
      .then(setOnlyOfficeConfig)
      .catch(() => setOnlyOfficeConfig(null));
  }, [templateTypeId]);

  useEffect(() => {
    if (!isSearchComposing) {
      setSearchInput(search);
    }
  }, [search, isSearchComposing]);

  const commitSearch = (value: string) => {
    updateParams({ q: value, page: 1 });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    if (!isSearchComposing) {
      commitSearch(value);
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

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };

  const departmentScopeLabel = (docType?: Partial<DocumentType> | null) => {
    if (!docType) return "Tất cả phòng ban";
    const scopedIds =
      Array.isArray(docType.departmentIds) && docType.departmentIds.length > 0
        ? docType.departmentIds
        : docType.departmentId != null
          ? [docType.departmentId]
          : [];
    const names = scopedIds
      .map((id) => bravoDepartmentNameMap.get(Number(id)))
      .filter(Boolean);
    if (names.length > 0) return names.join(", ");
    if (docType.departmentName) return docType.departmentName;
    return "Tất cả phòng ban";
  };

  const openEdit = (r: DocumentType) => {
    setEditing(r);
    setOpen(true);
  };

  const handleAfterOpen = (visible: boolean) => {
    if (!visible) return;
    form.resetFields();
    if (editing) {
      form.setFieldsValue({
        code: editing.code ?? "",
        name: editing.name ?? "",
        prefix: editing.prefix ?? `${editing.code}-{YYYY}-{SEQ}`,
        description: editing.description ?? "",
        template: editing.template ?? "",
        defaultWorkflow: editing.defaultWorkflowId
          ? String(editing.defaultWorkflowId)
          : undefined,
        scopeMode:
          Array.isArray(editing.departmentIds) && editing.departmentIds.length > 0
            ? "selected"
            : "all",
        departmentIds:
          Array.isArray(editing.departmentIds) && editing.departmentIds.length > 0
            ? editing.departmentIds
            : editing.departmentId != null
              ? [editing.departmentId]
              : [],
        color: editing.color ?? undefined,
        isActive: editing.status !== "inactive",
      });
    } else {
      form.setFieldsValue({
        isActive: true,
        template: "",
        scopeMode: "all",
        departmentIds: [],
      });
    }
  };

  const handleClose = () => {
    setOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const importWordTemplate = async (file: File) => {
    if (templateTypeId == null) {
      message.warning("Vui lòng chọn loại văn bản trước khi tải lên biểu mẫu!");
      return false;
    }

    const ext =
      "." +
      String(file.name ?? "")
        .split(".")
        .pop()
        ?.toLowerCase();
    if (!allowedTemplateExts.includes(ext)) {
      messageApi.warning(
        `Định dạng ${ext} không được phép. Biểu mẫu Word chỉ chấp nhận: ${allowedTemplateLabel}`,
      );
      return false;
    }

    if (ext !== ".docx") {
      messageApi.warning("ONLYOFFICE chỉ hỗ trợ chỉnh sửa biểu mẫu .docx. Vui lòng lưu file Word sang .docx rồi tải lại.");
      return false;
    }

    try {
      setTemplateUploadLoading(true);
      const config = await onlyOfficeTemplateService.upload(templateTypeId, file);
      setOnlyOfficeConfig(config);
      message.success("Đã tải file Word lên ONLYOFFICE. Bạn có thể chỉnh trực tiếp bên dưới.");
    } catch (err: any) {
      console.error("ONLYOFFICE upload error:", err);
      messageApi.error(err?.response?.data?.message ?? "Không tải được file Word lên ONLYOFFICE.");
    } finally {
      setTemplateUploadLoading(false);
    }
    return false;
  };

  const openOnlyOfficeTemplate = async () => {
    if (templateTypeId == null) {
      message.warning("Vui lòng chọn loại văn bản trước.");
      return;
    }
    try {
      setTemplateUploadLoading(true);
      const config = await onlyOfficeTemplateService.getConfig(templateTypeId);
      setOnlyOfficeConfig(config);
    } catch (error: any) {
      messageApi.error(error?.response?.data?.message ?? "Không mở được ONLYOFFICE cho biểu mẫu này.");
    } finally {
      setTemplateUploadLoading(false);
    }
  };

  const forceSaveOnlyOfficeTemplate = async () => {
    if (templateTypeId == null) {
      message.warning("Vui lòng chọn loại văn bản trước.");
      return;
    }
    try {
      setTemplateForceSaving(true);
      const result = await onlyOfficeTemplateService.forceSave(templateTypeId);
      if (result.success === false) {
        messageApi.warning(result.message ?? "ONLYOFFICE chưa lưu được định dạng hiện tại.");
        return;
      }
      messageApi.success("Đã gửi yêu cầu lưu định dạng loại văn bản.");
      await openOnlyOfficeTemplate();
    } catch (error: any) {
      messageApi.error(error?.response?.data?.message ?? "Không lưu được định dạng loại văn bản.");
    } finally {
      setTemplateForceSaving(false);
    }
  };

  const handleUploadWord = async (file: File) => {
    const unsafeErr = await validateUploadFile(file);
    if (unsafeErr) {
      messageApi.error(unsafeErr);
      return false;
    }
    return importWordTemplate(file);
  };

  const onSave = () => {
    form.validateFields().then(async (values) => {
      const payload = {
        name: values.name as string,
        code: values.code as string,
        description: (values.description as string) || undefined,
        prefix: (values.prefix as string) || undefined,
        template: (values.template as string) || undefined,
        color: (values.color as string) || undefined,
        defaultWorkflowId: values.defaultWorkflow
          ? Number(values.defaultWorkflow)
          : undefined,
        status: (values.isActive ? "active" : "inactive") as
          | "active"
          | "inactive",
        departmentIds:
          values.scopeMode === "selected"
            ? ((values.departmentIds as number[] | undefined) ?? []).map(Number)
            : [],
      };
      try {
        if (editing) {
          await documentTypeService.updateDocType(editing.id, payload);
          messageApi.success("Đã cập nhật loại văn bản");
        } else {
          await documentTypeService.createDocType(payload);
          messageApi.success("Đã thêm loại văn bản mới");
        }
        handleClose();
        fetchTypes();
      } catch (err: any) {
        console.error("DocumentType save error:", err);
        const msg = err?.response?.data?.message;
        const text = Array.isArray(msg)
          ? msg[0]
          : msg || "Thao tác thất bại, vui lòng thử lại";
        showErrorNotification(text);
      }
    });
  };

  const onDelete = async (r: DocumentType) => {
    try {
      await documentTypeService.deleteDocType(r.id);
      messageApi.success("Đã xóa loại văn bản");
      fetchTypes();
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const text = Array.isArray(msg)
        ? msg[0]
        : msg || "Không thể xóa loại văn bản này";
      showErrorNotification(text);
    }
  };

  const columns = [
    {
      title: "Mã loại",
      dataIndex: "code",
      width: 100,
      render: (code: string, r: DocumentType) => (
        <Tag
          color={r.color || "blue"}
          style={{
            fontWeight: 700,
            fontSize: 13,
            minWidth: 40,
            textAlign: "center",
            margin: 0,
            borderRadius: 999,
            padding: "2px 10px",
          }}
        >
          {code}
        </Tag>
      ),
    },
    {
      title: "Tên loại văn bản",
      dataIndex: "name",
      width: 200,
      render: (name: string, r: DocumentType) => (
        <span
          className="text-clamp-1 font-semibold text-gray-800"
          style={{ cursor: "pointer" }}
          onClick={() => setViewing(r)}
          title={name}
        >
          {name}
        </span>
      ),
    },
    {
      title: "Mô tả",
      dataIndex: "description",
      width: 220,
      render: (t: string) => (
        <span className="text-clamp-2 text-sm text-gray-500" title={t}>
          {t ?? "—"}
        </span>
      ),
    },
    {
      title: "Người tạo",
      width: 170,
      render: (_: unknown, r: DocumentType) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontWeight: 700, color: "#334155" }}>
            {r.creatorName || "—"}
          </span>
          <span style={{ color: "#94a3b8", fontSize: 11 }}>
            {departmentScopeLabel(r)}
          </span>
        </div>
      ),
    },
    {
      title: "Lượt dùng",
      width: 100,
      align: "center" as const,
      render: (_: unknown, r: DocumentType) => (
        <Badge
          count={r.docCount ?? 0}
          showZero
          color={(r.docCount ?? 0) > 0 ? "var(--primary)" : "#94a3b8"}
          style={{ fontSize: 11 }}
        />
      ),
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 120,
      render: (v: string) => (
        <span
          className={`status-badge ${v === "active" ? "active" : "inactive"}`}
        >
          {v === "active" ? "Hoạt động" : "Ngừng"}
        </span>
      ),
    },
    {
      title: "",
      width: 100,
      fixed: "right" as const,
      render: (_: unknown, r: DocumentType) => (
        <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
          <Tooltip title="Xem chi tiết">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setViewing(r)}
              style={{ borderRadius: 8 }}
            />
          </Tooltip>
          {canEditDocType(r) && (
            <Tooltip title="Chỉnh sửa">
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => openEdit(r)}
                style={{
                  border: "1px solid #e2e8f0",
                  background: "#fff",
                  borderRadius: 8,
                }}
              />
            </Tooltip>
          )}
          {canRemoveDocType(r) && (
            <Tooltip title="Xóa">
              <Popconfirm
                title="Xóa loại văn bản?"
                description={`Xóa "${r.name}"?`}
                onConfirm={() => onDelete(r)}
                okText="Xóa"
                okType="danger"
                cancelText="Hủy"
              >
                <Button
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  danger
                  style={{
                    border: "1px solid #fee2e2",
                    background: "#fff",
                    borderRadius: 8,
                  }}
                />
              </Popconfirm>
            </Tooltip>
          )}
        </div>
      ),
    },
  ];

  const filteredData = types.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.code.toLowerCase().includes(search.toLowerCase()),
  );

  const pagedForMobile = (() => {
    const start = (page - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  })();

  return (
    <div>
      {contextHolder}
      <div className="content-card">
        <Tabs
          className="document-types-main-tabs"
          activeKey={adminTab}
          onChange={(k) => setAdminTab(k as AdminTabKey)}
          items={[
            { key: "types", label: "Loại văn bản" },
            { key: "templates", label: "Biểu mẫu" },
          ]}
        />

        {adminTab === "types" ? (
          <>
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
              <Input
                placeholder="Tìm theo tên hoặc mã loại..."
                prefix={<SearchOutlined />}
                style={{ width: isCompact ? "100%" : 280, borderRadius: 8 }}
                allowClear
                value={searchInput}
                onChange={handleSearchChange}
                onCompositionStart={handleSearchCompositionStart}
                onCompositionEnd={handleSearchCompositionEnd}
              />
              {canCreateDocType && (
                <Button
                  className="btn-premium-add"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={openCreate}
                  block={isCompact}
                >
                  Thêm loại văn bản
                </Button>
              )}
            </div>
            <Spin spinning={loading}>
              {isCompact ? (
                <div style={{ padding: "12px 12px 16px" }}>
                  {pagedForMobile.length === 0 ? (
                    <div
                      style={{
                        padding: 24,
                        textAlign: "center",
                        color: "var(--gray-400)",
                      }}
                    >
                      Không có loại văn bản
                    </div>
                  ) : (
                    <>
                      {pagedForMobile.map((r) => (
                        <Card
                          key={r.id}
                          size="small"
                          style={{
                            marginBottom: 12,
                            opacity: r.status !== "active" ? 0.6 : 1,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 12,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <Tag
                                  color={r.color || "blue"}
                                  style={{ margin: 0, fontWeight: 800 }}
                                >
                                  {r.code}
                                </Tag>
                                <div
                                  style={{
                                    fontWeight: 900,
                                    color: "var(--gray-800)",
                                    cursor: "pointer",
                                  }}
                                  onClick={() => setViewing(r)}
                                >
                                  <span
                                    style={{
                                      display: "inline-block",
                                      maxWidth: 220,
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                      verticalAlign: "bottom",
                                    }}
                                  >
                                    {r.name}
                                  </span>
                                </div>
                                <span
                                  className={`status-badge ${r.status === "active" ? "active" : "inactive"}`}
                                >
                                  {r.status === "active"
                                    ? "Hoạt động"
                                    : "Ngừng"}
                                </span>
                              </div>
                              <div
                                style={{
                                  marginTop: 8,
                                  color: "var(--gray-600)",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                  overflow: "hidden",
                                }}
                              >
                                {r.description || "—"}
                              </div>
                              <div
                                style={{
                                  marginTop: 8,
                                  color: "var(--gray-500)",
                                  fontSize: 12,
                                }}
                              >
                                Người tạo: <strong>{r.creatorName || "—"}</strong>
                                {` · ${departmentScopeLabel(r)}`}
                              </div>
                              <div
                                style={{
                                  marginTop: 4,
                                  color: "var(--gray-500)",
                                  fontSize: 12,
                                }}
                              >
                                Lượt dùng: <strong>{r.docCount ?? 0}</strong>
                              </div>
                            </div>
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <Button
                                type="text"
                                icon={<EyeOutlined />}
                                onClick={() => setViewing(r)}
                              >
                                Xem
                              </Button>
                              {canEditDocType(r) && (
                                <Button
                                  type="text"
                                  icon={<EditOutlined />}
                                  onClick={() => openEdit(r)}
                                >
                                  Sửa
                                </Button>
                              )}
                              {canRemoveDocType(r) && (
                                <Popconfirm
                                  title="Xóa loại văn bản?"
                                  description={`Xóa "${r.name}"?`}
                                  onConfirm={() => onDelete(r)}
                                  okText="Xóa"
                                  okType="danger"
                                  cancelText="Hủy"
                                >
                                  <Button
                                    type="text"
                                    danger
                                    icon={<DeleteOutlined />}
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
                        <Pagination
                          current={page}
                          pageSize={pageSize}
                          total={filteredData.length}
                          onChange={(p, ps) =>
                            updateParams({ page: p, limit: ps })
                          }
                          showSizeChanger
                          pageSizeOptions={["5", "10", "15", "20", "50"]}
                        />
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <Table
                  columns={columns}
                  dataSource={filteredData}
                  rowKey="id"
                  pagination={{
                    current: page,
                    pageSize: pageSize,
                    showSizeChanger: true,
                    pageSizeOptions: ["5", "10", "15", "20"],
                    onChange: (p, ps) => updateParams({ page: p, limit: ps }),
                  }}
                  size="middle"
                  rowClassName={(r) =>
                    r.status !== "active" ? "opacity-50" : ""
                  }
                  className="responsive-table"
                  scroll={{ x: "max-content", y: 400 }}
                />
              )}
            </Spin>
          </>
        ) : (
          <div
            className="template-admin-wrap"
            style={{ padding: isCompact ? "12px 12px 16px" : "16px 24px" }}
          >
            <Card
              size="small"
              className="template-admin-card template-admin-preview-card"
              title={
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: "#64748b",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <FileTextOutlined /> CHỈNH SỬA & XEM TRỰC TIẾP
                </span>
              }
              style={{ borderRadius: 12 }}
              bodyStyle={{ padding: 12 }}
            >
              <div
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <Select
                  showSearch
                  placeholder="Chọn loại để chỉnh template"
                  value={
                    templateTypeId != null ? String(templateTypeId) : undefined
                  }
                  onChange={(v) => setTemplateTypeId(Number(v))}
                  style={{ width: isCompact ? "100%" : 420, maxWidth: "100%" }}
                  options={types.map((t) => ({
                    value: String(t.id),
                    label: `${t.code} - ${t.name}`,
                  }))}
                />

                <div
                  className="template-admin-actions"
                  style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                >
                  <Upload
                    beforeUpload={handleUploadWord}
                    showUploadList={false}
                    accept=".docx"
                    disabled={
                      templateUploadLoading ||
                      !selectedTemplateType ||
                      !canEditDocType(selectedTemplateType)
                    }
                  >
                    <Button
                      icon={<CloudUploadOutlined />}
                      style={{ borderRadius: 8 }}
                      disabled={
                        templateUploadLoading ||
                        !selectedTemplateType ||
                        !canEditDocType(selectedTemplateType)
                      }
                      loading={templateUploadLoading}
                    >
                      {templateUploadLoading
                        ? "Đang tải lên ONLYOFFICE..."
                        : "Tải file Word (.docx)"}
                    </Button>
                  </Upload>
                  <Button
                    icon={<FileTextOutlined />}
                    style={{ borderRadius: 8 }}
                    loading={templateUploadLoading}
                    onClick={openOnlyOfficeTemplate}
                    disabled={
                      templateTypeId == null ||
                      !selectedTemplateType ||
                      !canEditDocType(selectedTemplateType)
                    }
                  >
                    Tải lại ONLYOFFICE
                  </Button>
                  <Button
                    type="primary"
                    icon={<SaveOutlined />}
                    style={{ borderRadius: 8 }}
                    loading={templateForceSaving}
                    onClick={forceSaveOnlyOfficeTemplate}
                    disabled={
                      templateTypeId == null ||
                      !onlyOfficeConfig ||
                      !selectedTemplateType ||
                      !canEditDocType(selectedTemplateType) ||
                      !!selectedTemplateType?.isSystem
                    }
                  >
                    Lưu định dạng loại văn bản
                  </Button>
                </div>

                <div
                  style={{
                    color: "#64748b",
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  {selectedTemplateType?.isSystem
                    ? "Loại hệ thống: chỉ xem, không chỉnh sửa."
                    : !canUpdateDocType
                      ? "Bạn chưa có quyền chỉnh sửa biểu mẫu loại văn bản."
                      : selectedTemplateType &&
                          !isDocTypeOwner(selectedTemplateType)
                        ? "Chỉ người tạo loại văn bản này mới được chỉnh sửa biểu mẫu."
                    : "Có thể soạn mới trực tiếp bằng ONLYOFFICE hoặc tải file .docx có sẵn để chỉnh sửa."}
                </div>

                <Spin
                  spinning={templateUploadLoading}
                  tip="Đang tải file Word lên ONLYOFFICE..."
                >
                  <OnlyOfficeEditorFrame
                    onlyOffice={onlyOfficeConfig}
                    height={isCompact ? "68vh" : "78vh"}
                    emptyText="Chọn loại văn bản để mở ONLYOFFICE và soạn biểu mẫu."
                  />
                </Spin>
              </div>
            </Card>
          </div>
        )}
      </div>

      <Modal
        title={
          <div className="flex items-center gap-2">
            <FileTextOutlined style={{ color: "#4f46e5" }} />
            <span>
              {editing ? `Sửa loại — ${editing.name}` : "Thêm loại văn bản mới"}
            </span>
          </div>
        }
        open={open}
        onOk={onSave}
        onCancel={handleClose}
        okText={editing ? "Cập nhật" : "Thêm mới"}
        cancelText="Hủy"
        width={isCompact ? "100%" : 900}
        centered
        afterOpenChange={handleAfterOpen}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isCompact ? "1fr" : "1fr 1fr",
              gap: 20,
            }}
          >
            <div>
              <Form.Item
                name="code"
                label={
                  <>
                    <CodeOutlined /> Mã loại
                  </>
                }
                rules={[
                  { required: true, message: "Nhập mã loại" },
                  {
                    pattern: /^[A-Z]{2,6}$/,
                    message: "Chỉ gồm 2-6 chữ IN HOA",
                  },
                ]}
              >
                <Input
                  placeholder="VD: CV, QD, TB..."
                  style={{
                    fontFamily: "monospace",
                    fontWeight: 700,
                    textTransform: "uppercase",
                  }}
                  disabled={!!editing && !!editing.isSystem}
                  onChange={(e) => {
                    const v = e.target.value.toUpperCase();
                    form.setFieldValue("code", v);
                    if (!editing)
                      form.setFieldValue("prefix", `${v}-{YYYY}-{SEQ}`);
                  }}
                />
              </Form.Item>

              <Form.Item
                name="name"
                label={
                  <>
                    <TagOutlined /> Tên loại
                  </>
                }
                rules={[{ required: true, message: "Nhập tên loại" }]}
              >
                <Input placeholder="Công văn, Quyết định..." />
              </Form.Item>

              <Form.Item
                name="prefix"
                label={
                  <>
                    <CodeOutlined /> Tiền tố số hiệu
                  </>
                }
                tooltip="{YYYY} = năm, {SEQ} = số thứ tự tự tăng"
                rules={[{ required: true, message: "Nhập tiền tố" }]}
              >
                <Input
                  placeholder="VD: CV-{YYYY}-{SEQ}"
                  style={{ fontFamily: "monospace" }}
                />
              </Form.Item>

              <Form.Item name="description" label="Mô tả">
                <Input.TextArea
                  rows={4}
                  placeholder="Mô tả ngắn về loại văn bản này..."
                />
              </Form.Item>
            </div>

            <div>
              <Form.Item name="defaultWorkflow" label="Quy trình mặc định">
                <Select
                  showSearch
                  allowClear
                  placeholder="Chọn quy trình ký"
                  optionFilterProp="label"
                  filterOption={(input, option) =>
                    String(option?.label ?? "")
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                >
                  {workflowOptions.map((w) => (
                    <Option key={w.value} value={w.value} label={w.label}>
                      {w.label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item
                name="scopeMode"
                label="Phạm vi sử dụng"
                rules={[{ required: true, message: "Chọn phạm vi sử dụng" }]}
              >
                <Select
                  options={[
                    { value: "all", label: "Dùng cho tất cả phòng ban" },
                    { value: "selected", label: "Chỉ dùng cho một hoặc nhiều phòng ban" },
                  ]}
                />
              </Form.Item>

              <Form.Item noStyle shouldUpdate={(prev, curr) => prev.scopeMode !== curr.scopeMode}>
                {({ getFieldValue }) =>
                  getFieldValue("scopeMode") === "selected" ? (
                    <Form.Item
                      name="departmentIds"
                      label="Phòng ban được sử dụng"
                      rules={[
                        {
                          validator: async (_, value) => {
                            if (getFieldValue("scopeMode") !== "selected") return;
                            if (Array.isArray(value) && value.length > 0) return;
                            throw new Error("Chọn ít nhất một phòng ban");
                          },
                        },
                      ]}
                    >
                      <Select
                        mode="multiple"
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="Chọn một hoặc nhiều phòng ban"
                      >
                        <Select.OptGroup label="Tất cả phòng ban Bravo">
                          {bravoDepartmentOptions.map((dept) => (
                            <Option
                              key={dept.value}
                              value={dept.value}
                              label={dept.label}
                            >
                              {dept.label}
                            </Option>
                          ))}
                        </Select.OptGroup>
                      </Select>
                    </Form.Item>
                  ) : null
                }
              </Form.Item>

              <Form.Item name="color" label="Màu nhãn">
                <Select>
                  {COLOR_OPTIONS.map((c) => (
                    <Option key={c.value} value={c.value}>
                      <Tag color={c.value}>{c.label}</Tag>
                    </Option>
                  ))}
                </Select>
              </Form.Item>

              <Form.Item
                name="isActive"
                label="Trạng thái"
                valuePropName="checked"
              >
                <Switch checkedChildren="Hoạt động" unCheckedChildren="Ngừng" />
              </Form.Item>

              <Form.Item noStyle shouldUpdate>
                {() => {
                  const code = form.getFieldValue("code") || "CV";
                  const color = form.getFieldValue("color") || "blue";
                  const name = form.getFieldValue("name") || "Công văn";
                  const prefix =
                    form.getFieldValue("prefix") || "CV-{YYYY}-{SEQ}";
                  const previewNumber = prefix
                    .replace("{YYYY}", "2026")
                    .replace("{SEQ}", "0042");
                  return (
                    <div
                      style={{
                        padding: "14px 16px",
                        background: "linear-gradient(135deg, #f8fafc, #f1f5f9)",
                        border: "1px solid #e2e8f0",
                        borderRadius: 10,
                        marginTop: 8,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginBottom: 8,
                          fontWeight: 600,
                          letterSpacing: 0.5,
                        }}
                      >
                        XEM TRƯỚC
                      </div>
                      <div className="flex items-center gap-3">
                        <Tag
                          color={color}
                          style={{ fontWeight: 700, fontSize: 13 }}
                        >
                          {code}
                        </Tag>
                        <span className="font-semibold text-gray-800">
                          {name}
                        </span>
                        <span
                          style={{
                            marginLeft: "auto",
                            fontFamily: "monospace",
                            fontSize: 12,
                            color: "#7c3aed",
                            background: "#f5f3ff",
                            padding: "2px 10px",
                            borderRadius: 4,
                          }}
                        >
                          {previewNumber}
                        </span>
                      </div>
                    </div>
                  );
                }}
              </Form.Item>
            </div>
          </div>
        </Form>
      </Modal>

      <Modal
        title={viewing ? `Chi tiết loại văn bản — ${viewing.name}` : ""}
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={null}
        width={isCompact ? "100%" : 720}
      >
        {viewing && (
          <Descriptions column={isCompact ? 1 : 2} bordered size="small">
            <Descriptions.Item label="Mã loại">
              <Tag color={viewing.color} style={{ fontWeight: 700 }}>
                {viewing.code}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Tên loại văn bản">
              {viewing.name}
            </Descriptions.Item>
            <Descriptions.Item label="Tiền tố số hiệu" span={2}>
              <code style={{ fontFamily: "monospace", color: "#7c3aed" }}>
                {viewing.prefix || "—"}
              </code>
            </Descriptions.Item>
            <Descriptions.Item label="Quy trình mặc định" span={2}>
              {workflowOptions.find(
                (w) => w.value === String(viewing.defaultWorkflowId),
              )?.label ??
                (viewing.defaultWorkflowId || "—")}
            </Descriptions.Item>
            <Descriptions.Item label="Người tạo">
              {viewing.creatorName || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Phòng ban áp dụng">
              {departmentScopeLabel(viewing)}
            </Descriptions.Item>
            <Descriptions.Item label="Văn bản đã dùng">
              <Badge
                count={viewing.docCount ?? 0}
                showZero
                color={(viewing.docCount ?? 0) > 0 ? "#4f46e5" : "#94a3b8"}
              />
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <span
                className={`status-badge ${viewing.status === "active" ? "active" : "inactive"}`}
              >
                {viewing.status === "active" ? "Hoạt động" : "Ngưng"}
              </span>
            </Descriptions.Item>
            <Descriptions.Item label="Loại hệ thống" span={2}>
              {viewing.isSystem ? "Có (không thể xóa)" : "Không"}
            </Descriptions.Item>
            <Descriptions.Item label="Mô tả" span={2}>
              {viewing.description || (
                <span className="text-empty">Chưa có mô tả</span>
              )}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default DocumentTypesPage;
