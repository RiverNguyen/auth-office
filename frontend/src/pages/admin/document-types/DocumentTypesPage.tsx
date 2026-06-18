import React, { useState, useEffect, useMemo } from "react";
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
  FolderOpenOutlined,
} from "@ant-design/icons";
import DocumentTemplateEditor from "@/components/editor/DocumentTemplateEditor";
import documentTypeService, {
  DocumentType,
} from "../../../services/documentTypeService";
import workflowService from "../../../services/workflowService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { showErrorNotification } from "../../../utils/notificationUtils";
import * as mammoth from "mammoth";
import {
  finalizeTemplateHtml,
  finalizeTemplateForTiptapEditor,
} from "@/utils/documentTemplateHtml";
import settingsService from "@/services/settingsService";
import repositoryFileService, {
  RepositoryFile,
} from "@/services/repositoryFileService";
import {
  formatExtList,
  getAllowedTemplateExtensions,
} from "@/utils/allowedFileExtensions";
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
  const [adminTab, setAdminTab] = React.useState<AdminTabKey>("types");
  const [searchParams, setSearchParams] = useSearchParams();

  // URL state
  const search = searchParams.get("q") || "";
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 10;

  const [types, setTypes] = useState<DocumentType[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DocumentType | null>(null);
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();
  const [viewing, setViewing] = useState<DocumentType | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [templateTypeId, setTemplateTypeId] = useState<number | null>(null);
  const [templateDraft, setTemplateDraft] = useState<string>("");
  const [repositoryModalOpen, setRepositoryModalOpen] = useState(false);
  const [repositoryFiles, setRepositoryFiles] = useState<RepositoryFile[]>([]);
  const [repositoryLoading, setRepositoryLoading] = useState(false);
  const [selectedRepositoryFileId, setSelectedRepositoryFileId] = useState<number>();
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<{
    allowedExts?: string;
  } | null>(null);
  const allowedTemplateExts = useMemo(
    () => getAllowedTemplateExtensions(generalSettings?.allowedExts),
    [generalSettings],
  );
  const allowedTemplateAccept = allowedTemplateExts.join(",");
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
      const [typesRes, wfData] = await Promise.all([
        documentTypeService.getDocTypes({ limit: 100 }),
        workflowService.getWorkflows({ limit: 1000 }),
      ]);
      setTypes(typesRes.data);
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
    const first = types.find((t) => t.status === "active") ?? types[0];
    setTemplateTypeId(first?.id ?? null);
  }, [types, templateTypeId]);

  useEffect(() => {
    if (templateTypeId == null) return;
    const t = types.find((x) => x.id === templateTypeId);
    setTemplateDraft(finalizeTemplateForTiptapEditor(t?.template ?? ""));
  }, [templateTypeId, types]);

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
        color: editing.color ?? undefined,
        isActive: editing.status !== "inactive",
      });
    } else {
      form.setFieldsValue({ isActive: true, template: "" });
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

    const reader = new FileReader();
    reader.onload = async (e) => {
      const arrayBuffer = e.target?.result as ArrayBuffer;
      try {
        setLoading(true);
        const result = await mammoth.convertToHtml({
          arrayBuffer: arrayBuffer,
        });
        const html = result.value;

        const normalizedHtml = finalizeTemplateHtml(html);

        await documentTypeService.updateDocType(templateTypeId, {
          template: normalizedHtml,
        });

        setTemplateDraft(normalizedHtml);
        message.success("Đã tải lên và chuyển đổi biểu mẫu Word thành công!");
        fetchTypes();
      } catch (err) {
        console.error("Word conversion error:", err);
        message.error(
          "Không thể chuyển đổi file Word. Vui lòng thử lại hoặc dán nội dung trực tiếp.",
        );
      } finally {
        setLoading(false);
      }
    };
    reader.readAsArrayBuffer(file);
    return false;
  };

  const handleUploadWord = async (file: File) => importWordTemplate(file);

  const openRepositoryTemplateModal = async () => {
    if (templateTypeId == null) {
      message.warning("Vui lòng chọn loại văn bản trước.");
      return;
    }
    setRepositoryModalOpen(true);
    setRepositoryLoading(true);
    try {
      const res = await repositoryFileService.getFiles({ limit: 100, visibility: "all" });
      setRepositoryFiles(
        (res.data ?? []).filter((file) =>
          file.originalName.toLowerCase().endsWith(".docx"),
        ),
      );
    } catch (error: any) {
      messageApi.error(error?.response?.data?.message ?? "Không tải được file từ kho văn bản");
    } finally {
      setRepositoryLoading(false);
    }
  };

  const importTemplateFromRepository = async () => {
    const repoFile = repositoryFiles.find((file) => file.id === selectedRepositoryFileId);
    if (!repoFile) {
      messageApi.warning("Vui lòng chọn file Word trong kho văn bản");
      return;
    }
    try {
      setRepositoryLoading(true);
      const blob = await repositoryFileService.getStoredFileBlob(repoFile);
      if (blob.size === 0) {
        messageApi.error("File trong kho đang rỗng, không thể nhập biểu mẫu.");
        return;
      }
      if (blob.type.includes("application/json") || blob.type.includes("text/html")) {
        const text = await blob.text().catch(() => "");
        try {
          messageApi.error(JSON.parse(text)?.message ?? "Không tải được file từ kho văn bản");
        } catch {
          messageApi.error(text || "Không tải được file từ kho văn bản");
        }
        return;
      }
      if (!repoFile.originalName.toLowerCase().endsWith(".docx")) {
        messageApi.warning("Chỉ hỗ trợ nhập biểu mẫu từ file .docx. File .doc cần mở bằng Word và lưu lại dạng .docx trước.");
        return;
      }
      const file = new File([blob], repoFile.originalName, {
        type: repoFile.mimeType || blob.type,
      });
      await importWordTemplate(file);
      setRepositoryModalOpen(false);
      setSelectedRepositoryFileId(undefined);
    } catch (error: any) {
      messageApi.error(error?.message ?? "Không nhập được biểu mẫu từ kho văn bản");
    } finally {
      setRepositoryLoading(false);
    }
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
      width: 250,
      render: (t: string) => (
        <span className="text-clamp-2 text-sm text-gray-500" title={t}>
          {t ?? "—"}
        </span>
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
          {!r.isSystem && (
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
              <Button
                className="btn-premium-add"
                type="primary"
                icon={<PlusOutlined />}
                onClick={openCreate}
                block={isCompact}
              >
                Thêm loại văn bản
              </Button>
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
                              <Button
                                type="text"
                                icon={<EditOutlined />}
                                onClick={() => openEdit(r)}
                              >
                                Sửa
                              </Button>
                              {!r.isSystem && (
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
                    accept={allowedTemplateAccept || ".doc,.docx"}
                    disabled={allowedTemplateExts.length === 0}
                  >
                    <Button
                      icon={<CloudUploadOutlined />}
                      style={{ borderRadius: 8 }}
                      disabled={allowedTemplateExts.length === 0}
                    >
                      Tải file Word ({allowedTemplateLabel})
                    </Button>
                  </Upload>
                  <Button
                    icon={<FolderOpenOutlined />}
                    style={{ borderRadius: 8 }}
                    disabled={allowedTemplateExts.length === 0}
                    onClick={openRepositoryTemplateModal}
                  >
                    Chọn từ Kho văn bản
                  </Button>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    style={{
                      borderRadius: 8,
                      background: "var(--primary-gradient)",
                      border: "none",
                    }}
                    onClick={async () => {
                      if (templateTypeId == null) {
                        message.warning("Chọn loại văn bản trước.");
                        return;
                      }
                      try {
                        const normalized = finalizeTemplateHtml(templateDraft);
                        await documentTypeService.updateDocType(
                          templateTypeId,
                          {
                            template: normalized.trim()
                              ? normalized
                              : undefined,
                          },
                        );
                        message.success("Đã lưu biểu mẫu thành công!");
                        fetchTypes();
                      } catch (err: any) {
                        const msg =
                          err?.response?.data?.message ?? err?.message;
                        const text = Array.isArray(msg)
                          ? msg[0]
                          : msg || "Lưu thất bại";
                        showErrorNotification(text);
                      }
                    }}
                    disabled={!!selectedTemplateType?.isSystem}
                  >
                    Lưu nội dung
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
                    : "Chỉnh sửa trực tiếp ngay trên khung A4 bên dưới."}
                </div>

                <DocumentTemplateEditor
                  value={templateDraft}
                  onChange={setTemplateDraft}
                  disabled={!!selectedTemplateType?.isSystem}
                  placeholder="Nhập/dán nội dung biểu mẫu tại đây..."
                  previewMinHeight={isCompact ? 520 : 740}
                  previewMaxHeight={isCompact ? 620 : 780}
                />
              </div>
            </Card>
          </div>
        )}
      </div>

      <Modal
        title="Chọn biểu mẫu từ Kho văn bản"
        open={repositoryModalOpen}
        onCancel={() => {
          setRepositoryModalOpen(false);
          setSelectedRepositoryFileId(undefined);
        }}
        onOk={importTemplateFromRepository}
        okText="Nhập biểu mẫu"
        cancelText="Hủy"
        confirmLoading={repositoryLoading}
        destroyOnClose
      >
        <Spin spinning={repositoryLoading}>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Chọn file Word trong kho văn bản"
            value={selectedRepositoryFileId}
            onChange={setSelectedRepositoryFileId}
            style={{ width: "100%" }}
            options={repositoryFiles.map((file) => ({
              value: file.id,
              label: `${file.title} — ${file.originalName}`,
            }))}
            notFoundContent="Không có file Word phù hợp trong kho văn bản"
          />
          <div style={{ marginTop: 10, color: "#64748b", fontSize: 12 }}>
            Chỉ hiển thị các file .docx mà bạn có quyền xem trong Kho văn bản.
          </div>
        </Spin>
      </Modal>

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
                <Select placeholder="Chọn quy trình ký">
                  {workflowOptions.map((w) => (
                    <Option key={w.value} value={w.value}>
                      {w.label}
                    </Option>
                  ))}
                </Select>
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
