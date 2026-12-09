import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Form,
  Input,
  Select,
  Button,
  Upload,
  Steps,
  message,
  Radio,
  Tooltip,
  Tag,
  DatePicker,
  Spin,
  InputNumber,
  Tabs,
  Checkbox,
} from "antd";
import { Modal } from "antd";
import { getUnsafeUploadFilenameError, validateUploadFile } from "@/utils/allowedFileExtensions";
import {
  ArrowLeftOutlined,
  SaveOutlined,
  SendOutlined,
  FileTextOutlined,
  SettingOutlined,
  PaperClipOutlined,
  UserOutlined,
  CalendarOutlined,
  InfoCircleOutlined,
  TeamOutlined,
  ApartmentOutlined,
  LeftOutlined,
  RightOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  SafetyCertificateOutlined,
  PlusOutlined,
  FileWordOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import WorkflowStepAssigneeExtras from "@/components/documents/WorkflowStepAssigneeExtras";
import WorkflowStepsInlineEditor from "@/components/workflows/WorkflowStepsInlineEditor";
import WorkflowStepDesignModal from "@/components/workflows/WorkflowStepDesignModal";
import documentTypeService, {
  DocumentType,
} from "@/services/documentTypeService";
import workflowService, {
  Workflow,
  WorkflowStep,
} from "@/services/workflowService";
import documentService from "@/services/documentService";
import departmentService, {
  type BravoDeptTreeNode,
  Department,
} from "@/services/departmentService";
import roleService, { Role } from "@/services/roleService";
import userService, { BackendUser } from "@/services/userService";
import positionService, { Position } from "@/services/positionService";
import customerService, { Customer } from "@/services/customerService";
import {
  type FlowStep,
  buildWorkflowStepsPayload,
  findPositionByAssigneeId,
  findUsersByPositionId,
  findUsersByPositionIdForAction,
  flowStepToWorkflowStepView,
  formatPositionLabel,
  mapWfStepsToFlowSteps,
  remapStepKeyedOverrides,
} from "@/components/workflows/workflowStepEditorShared";
import settingsService from "@/services/settingsService";
import dayjs from "dayjs";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { OnlyOfficeEditorFrame } from "@/components/editor/OnlyOfficeEditorModal";
import type { OnlyOfficeTemplateConfig } from "@/services/onlyOfficeTemplateService";
import PDFZoneEditor, {
  SignatureZone,
} from "@/components/pdf-signing/PDFZoneEditor";
import { renderPdfUploadListItem } from "@/components/pdf-signing/renderPdfUploadListItem";
import { parseDocAttachmentSignatureZones } from "@/utils/parseDocAttachmentSignatureZones";
import type { UploadFile } from "antd/es/upload/interface";
import {
  buildStepInitialSignOverridesPayload,
  canConfigureInitialSignForAction,
  isWorkflowStepInitialSignOnly,
} from "@/utils/workflowStepSigning";
import {
  findDepartmentHeadUser,
  formatNearestParentBravoDepartmentName,
  formatNearestParentDepartmentName,
  resolveUserLocalDepartment,
  userBelongsToDepartment,
} from "@/utils/userDepartment";
import { isBravoDepartmentWithinWorkflowScope } from "@/utils/bravoDepartment";
import { mergePositionCatalog } from "@/utils/positionCatalog";

const { Option } = Select;

const WORKFLOW_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444"];
const URGENCY_MAP: Record<string, string> = {
  normal: "thuong",
  urgent: "khan",
  express: "hoa_toc",
};
const REVERSE_URGENCY_MAP: Record<string, string> = {
  thuong: "normal",
  khan: "urgent",
  hoa_toc: "express",
};
const SECURITY_MAP: Record<string, string> = {
  public: "cong_khai",
  secret: "mat",
  top_secret: "toi_mat",
};
const REVERSE_SECURITY_MAP: Record<string, string> = {
  cong_khai: "public",
  mat: "secret",
  toi_mat: "top_secret",
};

interface BravoDepartmentOption {
  value: number;
  label: string;
  node: BravoDeptTreeNode;
}

const flattenBravoDepartmentOptions = (
  nodes: BravoDeptTreeNode[],
  depth = 0,
): BravoDepartmentOption[] => {
  const out: BravoDepartmentOption[] = [];
  for (const node of nodes) {
    const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
    out.push({
      value: node.id,
      label: `${prefix}${node.name}${node.code ? ` (${node.code})` : ""}`,
      node,
    });
    if (node.children?.length) {
      out.push(...flattenBravoDepartmentOptions(node.children, depth + 1));
    }
  }
  return out;
};

const normalizeSelectSearchText = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

const resolveInitialEditStep = (search: string, isUploadOnly: boolean) => {
  const raw = new URLSearchParams(search).get("step") ?? "content";
  const key = raw.trim().toLowerCase();
  const requested =
    key === "info" || key === "thong-tin"
      ? 0
      : key === "workflow" || key === "luong-ky"
        ? 2
        : 1;
  return isUploadOnly ? Math.min(requested, 1) : requested;
};

const DocumentEditPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();
  const canEditWorkflow = hasPermission("WORKFLOW_MANAGE");
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isNarrowMobile = useMediaQuery("(max-width: 480px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const [form] = Form.useForm();
  const watchedReceiverDepartmentId = Form.useWatch(
    "receiverDepartmentId",
    form,
  );
  const watchedReceiverBravoDepartmentId = Form.useWatch(
    "receiverBravoDepartmentId",
    form,
  );
  const watchedWorkflowId = Form.useWatch("workflow", form);
  const watchedDocType = Form.useWatch("docType", form);
  const watchedTitle = Form.useWatch("title", form);
  const watchedNumber = Form.useWatch("number", form);
  const watchedUploadAudience = Form.useWatch("uploadAudience", form);
  const watchedReceiverAudience = Form.useWatch("receiverAudience", form);
  const watchedViewerEnabled = Form.useWatch("viewerEnabled", form);
  const watchedViewerAudience = Form.useWatch("viewerAudience", form);
  const watchedSecurity = Form.useWatch("security", form);
  const requiresDesignatedAudience =
    watchedSecurity === "secret" || watchedSecurity === "top_secret";
  const requiresPeopleOnlyAudience = watchedSecurity === "top_secret";
  const [receiverInlineAlert, setReceiverInlineAlert] = React.useState<
    string | null
  >(null);
  const [workflowSelectionSource, setWorkflowSelectionSource] = useState<
    "none" | "auto" | "manual" | "loaded"
  >("none");
  const [messageApi, contextHolder] = message.useMessage();
  const [currentStep, setCurrentStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [selectedWf, setSelectedWf] = useState<number | null>(null);
  const [workflowSearch, setWorkflowSearch] = useState("");
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [docTypes, setDocTypes] = useState<DocumentType[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [bravoDepartmentOptions, setBravoDepartmentOptions] = useState<
    BravoDepartmentOption[]
  >([]);
  const [bravoDepartmentTree, setBravoDepartmentTree] = useState<
    BravoDeptTreeNode[]
  >([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loadingOpts, setLoadingOpts] = useState(false);
  const [fileList, setFileList] = useState<any[]>([]);
  const [initialAttachmentIds, setInitialAttachmentIds] = useState<number[]>(
    [],
  );
  const [specificAssignees, setSpecificAssignees] = useState<
    Record<string, string | number>
  >({});
  const [stepInitialSignOverrides, setStepInitialSignOverrides] = useState<
    Record<string, boolean>
  >({});
  const [flowEditSteps, setFlowEditSteps] = useState<FlowStep[]>([]);
  const [savingWorkflowTemplate, setSavingWorkflowTemplate] = useState(false);
  const [stepModal, setStepModal] = useState(false);
  const [editingStep, setEditingStep] = useState<FlowStep | null>(null);
  const [crmCustomers, setCrmCustomers] = useState<Customer[]>([]);
  const [contentTab, setContentTab] = useState<"pdf" | "template">("template");
  const [uploadOnlyEdit, setUploadOnlyEdit] = useState(false);
  const [officeDraftKey, setOfficeDraftKey] = useState<string | null>(null);
  const [officeDraftConfig, setOfficeDraftConfig] =
    useState<OnlyOfficeTemplateConfig | null>(null);
  const [officeDraftLoading, setOfficeDraftLoading] = useState(false);
  const [zoneEditorOpen, setZoneEditorOpen] = useState(false);
  const [selectedAttachmentUrl, setSelectedAttachmentUrl] = useState<
    string | null
  >(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [zoneEditorAttachmentId, setZoneEditorAttachmentId] = useState<
    number | null
  >(null);
  const [zoneEditorPreparing, setZoneEditorPreparing] = useState(false);
  const [pendingSignatureZones, setPendingSignatureZones] = useState<
    Record<string, SignatureZone[]>
  >({});
  const [zoneEditorInitialZones, setZoneEditorInitialZones] = useState<
    SignatureZone[]
  >([]);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<any>(null);
  useEffect(() => {
    settingsService
      .getByGroup("general")
      .then(setGeneralSettings)
      .catch(() => {});
  }, []);

  const allowedDocAccept = useMemo(() => {
    if (!generalSettings?.allowedExts) return ".pdf";
    const exts = generalSettings.allowedExts
      .split(",")
      .map((s: string) => s.trim().toLowerCase());
    const docExts = exts.filter((x: string) => x === ".pdf");
    return docExts.length > 0 ? docExts.join(",") : ".pdf";
  }, [generalSettings]);

  useEffect(() => {
    if (uploadOnlyEdit && watchedUploadAudience === "public") {
      form.setFieldsValue({
        receiverDepartmentId: undefined,
        receiverDepartmentIds: [],
        receiverBravoDepartmentId: undefined,
        receiverBravoDepartmentIds: [],
        uploadRecipientUserIds: [],
      });
    }
  }, [form, uploadOnlyEdit, watchedUploadAudience]);

  useEffect(() => {
    if (uploadOnlyEdit) return;
    if (watchedReceiverAudience === "public") {
      form.setFieldsValue({
        receiverBravoDepartmentId: undefined,
        receiverBravoDepartmentIds: [],
        receiverDepartmentId: undefined,
        receiverDepartmentIds: [],
        uploadRecipientUserIds: [],
      });
    }
  }, [form, uploadOnlyEdit, watchedReceiverAudience]);

  useEffect(() => {
    if (!watchedViewerEnabled) return;
    if (watchedViewerAudience === "public") {
      form.setFieldsValue({
        viewerBravoDepartmentIds: [],
        viewerUserIds: [],
      });
    }
  }, [form, watchedViewerEnabled, watchedViewerAudience]);

  useEffect(() => {
    if (!requiresDesignatedAudience) return;
    form.setFieldsValue({
      ...(uploadOnlyEdit
        ? { uploadAudience: "custom" }
        : { receiverAudience: "custom" }),
    });
  }, [form, uploadOnlyEdit, requiresDesignatedAudience]);

  useEffect(() => {
    if (!requiresPeopleOnlyAudience) return;
    form.setFieldsValue({
      ...(uploadOnlyEdit
        ? { uploadAudience: "custom" }
        : { receiverAudience: "custom" }),
      receiverBravoDepartmentId: undefined,
      receiverBravoDepartmentIds: [],
      receiverDepartmentId: undefined,
      receiverDepartmentIds: [],
      viewerBravoDepartmentIds: [],
      ...(form.getFieldValue("viewerEnabled")
        ? { viewerAudience: "custom" }
        : {}),
    });
  }, [form, uploadOnlyEdit, requiresPeopleOnlyAudience]);

  const apiBase =
    (import.meta as ImportMeta & { env: Record<string, string> }).env
      .VITE_API_URL || "";
  const uploadBase = (() => {
    const normalized = apiBase.trim();
    if (/^https?:\/\//i.test(normalized)) {
      return normalized
        .replace(/\/api\/v1\/?$/i, "")
        .replace(/\/api\/?$/i, "")
        .replace(/\/$/, "");
    }
    return "";
  })();

  const closeZoneEditorModal = React.useCallback(() => {
    setZoneEditorOpen(false);
    setSelectedAttachmentUrl((prev) => {
      if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
    setSelectedFileName(null);
    setZoneEditorAttachmentId(null);
    setZoneEditorInitialZones([]);
  }, []);

  const openZoneEditorWithPdfFile = React.useCallback(
    (
      file: File,
      fileName: string,
      initialZones: SignatureZone[] = [],
      attachmentId: number | null = null,
    ) => {
      setSelectedAttachmentUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setSelectedFileName(fileName);
      setZoneEditorAttachmentId(attachmentId);
      setZoneEditorInitialZones(initialZones);
      setZoneEditorOpen(true);
    },
    [],
  );

  const openZoneEditorFromFileList = React.useCallback(
    (file: UploadFile & { savedSignatureZones?: SignatureZone[] }) => {
      const fileName = file.name ?? "";
      if (file.originFileObj) {
        openZoneEditorWithPdfFile(
          file.originFileObj as File,
          fileName,
          pendingSignatureZones[fileName] ?? [],
        );
        return;
      }
      const filePath = file.url ?? "";
      const attachmentId = Number(file.uid);
      if (!filePath || !Number.isFinite(attachmentId) || attachmentId <= 0) {
        messageApi.warning("Không mở được file này để vẽ vùng ký");
        return;
      }
      setSelectedAttachmentUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return encodeURI(`${uploadBase}${filePath}`);
      });
      setSelectedFileName(fileName);
      setZoneEditorAttachmentId(attachmentId);
      setZoneEditorInitialZones(file.savedSignatureZones ?? []);
      setZoneEditorOpen(true);
    },
    [messageApi, openZoneEditorWithPdfFile, pendingSignatureZones, uploadBase],
  );

  // Resolve "phòng ban người tạo" theo đúng văn bản đang sửa (createdBy), tránh lấy theo người đang đăng nhập.
  const directorRoleId = roles.find((r) => r.code === "ROLE_DIRECTOR")?.id;
  const managerRoleId = roles.find((r) => r.code === "ROLE_MANAGER")?.id;
  const secretaryRoleId = undefined; /* ROLE_SECRETARY removed */
  const [docCreatedById, setDocCreatedById] = useState<string | null>(null);
  const stepTopRef = useRef<HTMLDivElement | null>(null);
  const uploadRef = useRef<HTMLDivElement | null>(null);

  const scrollToAnchor = React.useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  useEffect(() => {
    setLoadingOpts(true);
    documentTypeService
      .getDocTypes({ limit: 100 })
      .then((dtRes) => {
        const dtList = Array.isArray(dtRes)
          ? dtRes
          : ((dtRes as any).data ?? []);
        setDocTypes(dtList.filter((d: DocumentType) => d.status === "active"));
      })
      .catch(() => setDocTypes([]));
    departmentService.getDepartments().then(setDepartments).catch(() => setDepartments([]));
    departmentService
      .getBravoTree()
      .then((result) => {
        const tree = result.data ?? [];
        setBravoDepartmentTree(tree);
        setBravoDepartmentOptions(flattenBravoDepartmentOptions(tree));
      })
      .catch(() => setBravoDepartmentTree([]));
    Promise.all([
      workflowService.getWorkflows({ limit: 1000 }),
      roleService.getRoles().catch(() => []),
      userService.getUsers({ limit: 1000 }).catch(() => ({ data: [] })),
      positionService.getPositions({ includeInactive: true }).catch(() => []),
      customerService
        .getCustomers({ limit: 10000, status: "active" })
        .catch(() => ({ data: [] })),
    ])
      .then(
        ([
          wfs,
          roleRes,
          userRes,
          positionRes,
          custRes,
        ]) => {
          const wfList = Array.isArray(wfs) ? wfs : ((wfs as any).data ?? []);
          setWorkflows(wfList.filter((w: any) => w.status === "active"));
          setRoles(Array.isArray(roleRes) ? roleRes : []);
          const userList = userRes.data || [];
          setUsers(userList);
          setPositions(
            mergePositionCatalog(
              Array.isArray(positionRes) ? positionRes : [],
              userList,
            ),
          );
          setCrmCustomers(
            Array.isArray(custRes)
              ? custRes
              : ((custRes as { data?: Customer[] }).data ?? []),
          );
        },
      )
      .catch(() =>
        messageApi.error("Không thể tải danh sách loại văn bản / quy trình"),
      )
      .finally(() => setLoadingOpts(false));
  }, [messageApi]);

  const getWorkflowBravoDepartmentIds = React.useCallback((wf: Workflow) => {
    if (wf.bravoDepartmentIds?.length) {
      return wf.bravoDepartmentIds
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0);
    }
    return (wf.Domain?.bravoDepartmentIds ?? [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);
  }, []);

  /** Lọc luồng theo loại VB + phòng ban Bravo (Nơi nhận hoặc PB user). */
  const filteredWorkflows = useMemo(() => {
    const selectedDocTypeId = watchedDocType ? Number(watchedDocType) : null;
    const selectedBravoDeptId = watchedReceiverBravoDepartmentId
      ? Number(watchedReceiverBravoDepartmentId)
      : null;

    const authKey = user?.id != null ? String(user.id) : "";
    const backendUser = users.find(
      (u) => String(u.id) === authKey || String(u.username) === authKey,
    );
    const userBravoDeptIds = (backendUser?.bravoDepartmentIds ?? [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0);

    const matched = workflows.filter((wf) => {
      if (selectedDocTypeId) {
        const docTypeMatch =
          (!wf.documentTypeId && !(wf.documentTypeIds?.length)) ||
          (wf.documentTypeIds?.length
            ? wf.documentTypeIds.includes(selectedDocTypeId)
            : wf.documentTypeId === selectedDocTypeId);
        if (!docTypeMatch) return false;
      }

      const wfBravoDeptIds = getWorkflowBravoDepartmentIds(wf);
      if (wfBravoDeptIds.length === 0) return true;

      if (selectedBravoDeptId) {
        return isBravoDepartmentWithinWorkflowScope(
          wfBravoDeptIds,
          [selectedBravoDeptId],
          bravoDepartmentTree,
        );
      }

      if (userBravoDeptIds.length === 0) return false;
      return isBravoDepartmentWithinWorkflowScope(
        wfBravoDeptIds,
        userBravoDeptIds,
        bravoDepartmentTree,
      );
    });

    const currentId = watchedWorkflowId
      ? Number(watchedWorkflowId)
      : selectedWf;
    if (currentId && !matched.some((w) => w.id === currentId)) {
      const current = workflows.find((w) => w.id === currentId);
      if (current) return [current, ...matched];
    }
    return matched;
  }, [
    workflows,
    watchedDocType,
    watchedReceiverBravoDepartmentId,
    watchedWorkflowId,
    selectedWf,
    users,
    user,
    getWorkflowBravoDepartmentIds,
    bravoDepartmentTree,
  ]);

  const searchableWorkflows = useMemo(() => {
    const q = workflowSearch.trim().toLowerCase();
    if (!q) return filteredWorkflows;
    return filteredWorkflows.filter((wf) => {
      const name = String(wf.name ?? "").toLowerCase();
      const code = String(wf.code ?? "").toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }, [filteredWorkflows, workflowSearch]);

  // Tìm Khối của người dùng hiện tại (dùng chung cho lọc Nơi nhận và Cảnh báo)
  const userBlockId = React.useMemo(() => {
    let currentDeptId: number | null = user?.departmentId
      ? Number(user.departmentId)
      : null;
    let blockId: number | null = null;
    let guard = 0;
    while (currentDeptId && guard < 10) {
      guard++;
      const d = departments.find((x) => x.id === currentDeptId);
      if (!d) break;
      if (d.type === "block") {
        blockId = d.id;
        break;
      }
      currentDeptId = (d.parentId as number | null) ?? null;
    }
    return blockId;
  }, [user?.departmentId, departments]);

  useEffect(() => {
    if (!id) return;
    setFetching(true);
    documentService
      .getDocumentById(Number(id))
      .then((doc: any) => {
        const data = doc.data ?? doc;
        const attachments = data.DocAttachments ?? [];
        // VB từ /documents/upload được mark status = "uploaded".
        // Không dùng __uploadAudience (cũng có trên VB trình ký) hay "có PDF + chưa workflow".
        const isUploadOnly =
          String(data.status ?? "").toLowerCase() === "uploaded";
        setUploadOnlyEdit(isUploadOnly);
        if (isUploadOnly) {
          setContentTab("pdf");
          setOfficeDraftKey(null);
          setOfficeDraftConfig(null);
        }
        const uploadRecipientUserIds = Array.isArray(
          data.specificAssignees?.__uploadRecipientUsernames,
        )
          ? data.specificAssignees.__uploadRecipientUsernames.map(String)
          : Array.isArray(data.specificAssignees?.__uploadRecipientUserIds)
            ? data.specificAssignees.__uploadRecipientUserIds.map(String)
            : [];
        const viewerUserIds = Array.isArray(
          data.specificAssignees?.__viewerUserIds,
        )
          ? data.specificAssignees.__viewerUserIds.map(String)
          : [];
        const viewerBravoDepartmentIds = Array.isArray(
          data.specificAssignees?.__viewerBravoDepartmentIds,
        )
          ? data.specificAssignees.__viewerBravoDepartmentIds.map(Number)
          : [];
        const hasViewerTargets =
          viewerUserIds.length > 0 || viewerBravoDepartmentIds.length > 0;
        const securityValue =
          REVERSE_SECURITY_MAP[data.confidentiality] ?? "public";
        const viewerEnabled = hasViewerTargets;
        const viewerAudience = hasViewerTargets ? "custom" : "public";
        const storedUploadAudience = data.specificAssignees?.__uploadAudience;
        const hasReceiverDepartment =
          data.receiverBravoDepartmentIds?.length ||
          data.receiverBravoDepartmentId ||
          data.receiverDepartmentIds?.length ||
          data.receiverDepartmentId;
        const uploadAudience =
          storedUploadAudience === "public" ||
          (!storedUploadAudience &&
            !uploadRecipientUserIds.length &&
            !hasReceiverDepartment)
            ? "public"
            : "custom";
        const receiverAudience = uploadAudience;
        form.setFieldsValue({
          title: data.title,
          docType: data.documentTypeId,
          number: data.documentNumber,
          urgency: REVERSE_URGENCY_MAP[data.urgency] ?? "normal",
          security: securityValue,
          effectiveDate: data.effectiveDate ? dayjs(data.effectiveDate) : null,
          expiryDate: data.expiryDate ? dayjs(data.expiryDate) : null,
          expiryReminderDays:
            data.expiryReminderDays != null
              ? Number(data.expiryReminderDays)
              : undefined,
          receiverDepartmentId: data.receiverDepartmentId,
          receiverDepartmentIds: data.receiverDepartmentIds?.length
            ? data.receiverDepartmentIds
            : data.receiverDepartmentId
              ? [data.receiverDepartmentId]
              : [],
          receiverBravoDepartmentId: data.receiverBravoDepartmentId,
          receiverBravoDepartmentIds: data.receiverBravoDepartmentIds?.length
            ? data.receiverBravoDepartmentIds
            : data.receiverBravoDepartmentId
              ? [data.receiverBravoDepartmentId]
              : [],
          uploadAudience: isUploadOnly ? uploadAudience : undefined,
          receiverAudience: isUploadOnly ? undefined : receiverAudience,
          viewerEnabled,
          viewerAudience: viewerEnabled ? viewerAudience : undefined,
          uploadRecipientUserIds: uploadRecipientUserIds,
          viewerUserIds,
          viewerBravoDepartmentIds,
          contractValue:
            data.contractValue != null ? Number(data.contractValue) : undefined,
          content: data.content ?? "",
          note: data.notes ?? "",
          workflow: data.workflowId,
        });
        setSelectedWf(data.workflowId);
        setWorkflowSelectionSource(data.workflowId ? "loaded" : "none");
        setSpecificAssignees(data.specificAssignees ?? {});
        setStepInitialSignOverrides(
          (data.stepInitialSignOverrides as Record<string, boolean>) ?? {},
        );
        setCurrentStep(resolveInitialEditStep(location.search, isUploadOnly));
        setDocCreatedById(
          data.createdByUsername ??
            data.createdBy ??
            data.Creator?.username ??
            (data.Creator?.id != null ? String(data.Creator.id) : null) ??
            null,
        );
        // Tab «Tải PDF trình ký» chỉ quản lý PDF. DOCX từ soạn thảo OnlyOffice
        // là nguồn nội dung — không đưa vào danh sách tải PDF (tránh lẫn/duplicate).
        const pdfAttachments = attachments.filter((a: any) => {
          const type = String(a.fileType ?? "").toLowerCase();
          const name = String(a.fileName ?? "").toLowerCase();
          return type === "pdf" || name.endsWith(".pdf");
        });
        setInitialAttachmentIds(pdfAttachments.map((a: any) => Number(a.id)));
        setFileList(
          pdfAttachments.map((a: any) => ({
            uid: a.id.toString(),
            name: a.fileName,
            status: "done",
            url: a.filePath,
            savedSignatureZones:
              parseDocAttachmentSignatureZones(
                a.signatureZones ?? a.signature_zones,
              ) ?? [],
          })),
        );
      })
      .catch((err: any) => {
        console.error("[DocumentEditPage] load failed", err);
        messageApi.error(
          err?.response?.data?.message ||
            err?.message ||
            "Không thể tải thông tin văn bản",
        );
      })
      .finally(() => setFetching(false));
  }, [id, form, messageApi, location.search]);

  const loadOnlyOfficeDraft = React.useCallback(async () => {
    if (!id || uploadOnlyEdit || contentTab !== "template") return;
    setOfficeDraftLoading(true);
    try {
      const res = await documentService.createOfficeDraftFromDocument(
        Number(id),
        {
          title: form.getFieldValue("title"),
        },
      );
      const payload = (res as any)?.data ?? res;
      setOfficeDraftKey(payload.officeDraftKey ?? null);
      setOfficeDraftConfig({
        documentServerUrl: payload.documentServerUrl,
        config: payload.config,
      });
      form.setFieldsValue({ content: "" });
    } catch (err: any) {
      setOfficeDraftKey(null);
      setOfficeDraftConfig(null);
      messageApi.warning(
        err?.response?.data?.message ??
          "Văn bản này chưa có file DOCX hoặc biểu mẫu ONLYOFFICE.",
      );
    } finally {
      setOfficeDraftLoading(false);
    }
  }, [contentTab, form, id, messageApi, uploadOnlyEdit]);

  const uploadOfficeDraftDocx = React.useCallback(
    async (file: File) => {
      const unsafeErr = await validateUploadFile(file);
      if (unsafeErr) {
        messageApi.error(unsafeErr);
        return Upload.LIST_IGNORE;
      }
      const ext = `.${String(file.name ?? "")
        .split(".")
        .pop()
        ?.toLowerCase()}`;
      if (ext !== ".docx") {
        messageApi.error("Chỉ chấp nhận file DOCX để soạn bằng ONLYOFFICE.");
        return Upload.LIST_IGNORE;
      }

      setOfficeDraftLoading(true);
      try {
        const res = await documentService.createOfficeDraftFromUpload(file, {
          documentTypeId: watchedDocType ? Number(watchedDocType) : undefined,
          documentNumber:
            String(form.getFieldValue("number") ?? "").trim() || undefined,
          title: form.getFieldValue("title") || file.name,
        });
        const payload = (res as any)?.data ?? res;
        setOfficeDraftKey(payload.officeDraftKey ?? null);
        setOfficeDraftConfig({
          documentServerUrl: payload.documentServerUrl,
          config: payload.config,
        });
        form.setFieldsValue({ content: "" });
        messageApi.success("Đã tải DOCX và mở ONLYOFFICE để soạn thảo.");
      } catch (err: any) {
        messageApi.error(
          err?.response?.data?.message ||
            "Không thể mở file DOCX bằng ONLYOFFICE.",
        );
      } finally {
        setOfficeDraftLoading(false);
      }

      return Upload.LIST_IGNORE;
    },
    [form, messageApi, watchedDocType],
  );

  useEffect(() => {
    void loadOnlyOfficeDraft();
  }, [loadOnlyOfficeDraft]);

  const wfData =
    selectedWf !== null
      ? (workflows.find((w) => w.id === selectedWf) ?? null)
      : null;

  const sortedWfSteps = useMemo(
    () =>
      [...(wfData?.WorkflowSteps ?? [])].sort(
        (a, b) => a.stepOrder - b.stepOrder,
      ),
    [wfData?.WorkflowSteps],
  );

  useEffect(() => {
    if (wfData?.WorkflowSteps?.length && canEditWorkflow) {
      setFlowEditSteps(mapWfStepsToFlowSteps(wfData.WorkflowSteps));
    } else {
      setFlowEditSteps([]);
    }
  }, [wfData?.id, canEditWorkflow]);

  const workflowTemplateDirty = useMemo(() => {
    if (!wfData?.WorkflowSteps?.length || !flowEditSteps.length) return false;
    const saved = buildWorkflowStepsPayload(
      mapWfStepsToFlowSteps(wfData.WorkflowSteps),
    );
    const draft = buildWorkflowStepsPayload(flowEditSteps);
    return JSON.stringify(saved) !== JSON.stringify(draft);
  }, [wfData?.WorkflowSteps, flowEditSteps]);

  /** Vẽ vùng ký trên PDF: nếu mọi bước ký/duyệt đều bật Ký nháy thì chỉ cho vẽ nháy. */
  const zoneEditorInitialSignOnly = useMemo(() => {
    const signingSteps = flowEditSteps.filter((s) =>
      ["review", "approve", "sign", "initial_sign"].includes(s.action),
    );
    if (signingSteps.length === 0) return false;
    return signingSteps.every((s) => {
      const key = s.id;
      if (stepInitialSignOverrides[key] === true) return true;
      if (stepInitialSignOverrides[key] === false) return false;
      return Boolean(s.initialSignOnly);
    });
  }, [flowEditSteps, stepInitialSignOverrides]);

  const handleFlowStepsChange = React.useCallback((nextSteps: FlowStep[]) => {
    setFlowEditSteps(nextSteps);
  }, []);

  const openAddWorkflowStep = React.useCallback(() => {
    setEditingStep(null);
    setStepModal(true);
  }, []);

  const openEditWorkflowStep = React.useCallback((s: FlowStep) => {
    setEditingStep(s);
    setStepModal(true);
  }, []);

  const creatorDeptResolved = React.useMemo(() => {
    const sourceUserId =
      docCreatedById ?? (user?.id != null ? String(user.id) : null);
    if (sourceUserId) {
      const backendUser = users.find(
        (x) =>
          String(x.id) === String(sourceUserId) ||
          String(x.username) === String(sourceUserId),
      );
      const fromBackend = resolveUserLocalDepartment(backendUser, departments);
      if (fromBackend) return fromBackend;
    }
    return resolveUserLocalDepartment(
      user
        ? {
            departmentId: user.departmentId ? Number(user.departmentId) : null,
            departmentName: user.departmentName,
          }
        : null,
      departments,
    );
  }, [
    docCreatedById,
    user?.id,
    user?.departmentId,
    user?.departmentName,
    departments,
    users,
  ]);

  const docCreatorUser = React.useMemo(() => {
    if (!docCreatedById) return null;
    const key = String(docCreatedById);
    return (
      users.find((u) => String(u.id) === key || String(u.username) === key) ??
      null
    );
  }, [docCreatedById, users]);

  const availableDocTypes = React.useMemo(() => {
    const userBravoDeptIds = Array.isArray(
      (docCreatorUser as any)?.bravoDepartmentIds,
    )
      ? ((docCreatorUser as any).bravoDepartmentIds as unknown[])
          .map(Number)
          .filter(Number.isFinite)
      : Array.isArray((user as any)?.bravoDepartmentIds)
        ? ((user as any).bravoDepartmentIds as unknown[])
            .map(Number)
            .filter(Number.isFinite)
        : [];
    const currentDocTypeId =
      watchedDocType != null ? Number(watchedDocType) : null;
    return docTypes.filter((dt) => {
      if (currentDocTypeId != null && Number(dt.id) === currentDocTypeId) {
        return true;
      }
      const scopedIds =
        Array.isArray(dt.departmentIds) && dt.departmentIds.length > 0
          ? dt.departmentIds.map(Number)
          : dt.departmentId != null
            ? [Number(dt.departmentId)]
            : [];
      if (scopedIds.length === 0) return true;
      if (userBravoDeptIds.length === 0) return false;
      return scopedIds.some((id) => userBravoDeptIds.includes(id));
    });
  }, [docCreatorUser, docTypes, user, watchedDocType]);

  const draftingUnitName = React.useMemo(() => {
    const bravoParentName = formatNearestParentBravoDepartmentName(
      docCreatorUser ?? (user as any),
      bravoDepartmentTree,
    );
    if (bravoParentName) return bravoParentName;
    return formatNearestParentDepartmentName(
      creatorDeptResolved,
      departments,
      creatorDeptResolved?.name || user?.departmentName || "",
    );
  }, [
    docCreatorUser,
    user,
    bravoDepartmentTree,
    creatorDeptResolved,
    departments,
    user?.departmentName,
  ]);

  React.useEffect(() => {
    form.setFieldValue("department", draftingUnitName);
  }, [draftingUnitName, form]);

  /** Get candidates for Leadership roles */
  const getLeadershipCandidates = React.useCallback(
    (aType: string) => {
      if (aType === "tgd") {
        const tgdDept = departments.find((d) => d.code === "DEPT_TGD");
        if (!tgdDept?.managerId) return [];
        return users.filter(
          (u) =>
            u.status === "active" &&
            (String(u.id) === String(tgdDept.managerId) ||
              String(u.username) === String(tgdDept.managerId)),
        );
      }
      if (aType === "ptgd") {
        // Find all PTGD departments
        const ptgdDepts = departments.filter((d) =>
          d.code?.startsWith("DEPT_PTGD"),
        );
        const ptgdManagerIds = ptgdDepts
          .map((d) => d.managerId)
          .filter(Boolean);
        return users.filter(
          (u) => u.status === "active" && ptgdManagerIds.includes(u.id),
        );
      }
      if (aType === "block_head") {
        const blockDepts = departments.filter((d) => d.type === "block");
        const blockManagerIds = blockDepts
          .map((d) => d.managerId)
          .filter(Boolean);
        return users.filter(
          (u) => u.status === "active" && blockManagerIds.includes(u.id),
        );
      }
      return [];
    },
    [departments, users],
  );

  const directorCandidates = React.useMemo(() => {
    if (!directorRoleId) return [];
    return users.filter(
      (u) => u.status === "active" && u.Role?.code === "ROLE_DIRECTOR",
    );
  }, [users, directorRoleId]);

  const managerCandidates = React.useMemo(() => {
    if (!managerRoleId) return [];
    return users.filter(
      (u) => u.status === "active" && u.Role?.code === "ROLE_MANAGER",
    );
  }, [users, managerRoleId]);

  const secretaryCandidates = React.useMemo(() => {
    if (!secretaryRoleId) return [];
    return users.filter(() => false /* ROLE_SECRETARY removed */);
  }, [users, secretaryRoleId]);

  const publisherCandidates = React.useMemo(() => {
    const publisherRoles = ["ROLE_MANAGER", "ROLE_DIRECTOR", "ROLE_ADMIN"];
    return users.filter(
      (u) =>
        u.status === "active" &&
        u.Role?.code &&
        publisherRoles.includes(u.Role.code),
    );
  }, [users]);

  const defaultDirectorUserId = React.useMemo(() => {
    // Ưu tiên PTGD trước (đúng yêu cầu UX)
    const ptgdDepts = departments.filter((d) =>
      d.code?.startsWith("DEPT_PTGD"),
    );
    const ptgdDeptIds = ptgdDepts.map((d) => d.id);
    const anyPtUser = directorCandidates.find((u) =>
      ptgdDeptIds.some((deptId) =>
        userBelongsToDepartment(u, deptId, departments),
      ),
    );
    if (anyPtUser?.id) return anyPtUser.id;

    const tgdDept = departments.find((d) => d.code === "DEPT_TGD");
    if (tgdDept?.id) {
      const anyTgdUser = directorCandidates.find((u) =>
        userBelongsToDepartment(u, tgdDept.id, departments),
      );
      if (anyTgdUser?.id) return anyTgdUser.id;
    }
    return directorCandidates[0]?.id ?? null;
  }, [departments, directorCandidates]);

  const defaultPtgdUserId = React.useMemo(() => {
    const anyPt = departments.find((d) => d.code?.startsWith("DEPT_PTGD"));
    return anyPt?.managerId ?? null;
  }, [departments]);

  const defaultTgdUserId = React.useMemo(() => {
    const tgdDept = departments.find((d) => d.code === "DEPT_TGD");
    return tgdDept?.managerId ?? null;
  }, [departments]);

  const defaultBlockHeadUserId = React.useMemo(() => {
    const startDeptId = watchedReceiverDepartmentId
      ? Number(watchedReceiverDepartmentId)
      : creatorDeptResolved?.id;
    if (!startDeptId) return null;

    let currentDeptId: number | null = startDeptId;
    let guard = 0;
    while (currentDeptId && guard < 20) {
      guard += 1;
      const dept = departments.find((d) => d.id === currentDeptId);
      if (!dept) break;
      if (dept.type === "block") return dept.managerId ?? null;
      currentDeptId = (dept.parentId as number | null | undefined) ?? null;
    }
    return null;
  }, [watchedReceiverDepartmentId, creatorDeptResolved, departments]);

  /**
   * Resolve the expected userId for a workflow step based on its assigneeType/assigneeId.
   */
  const resolveStepAssigneeUserId = React.useCallback(
    (step: WorkflowStep): string | number | null => {
      // Step 1 check (Creator/Submitter)
      if (step.actionType === "submit") {
        // For Edit page, if it's Step 1, it's the person who originally created it (docCreatedById)
        // or the current user if creating a new one (but Edit is for existing docs).
        return docCreatedById ?? (user?.id != null ? String(user.id) : null);
      }

      const overrideId = specificAssignees[String(step.id)];
      if (overrideId) return overrideId;

      const receiverDeptId = form.getFieldValue("receiverDepartmentId");
      const receiverDept = receiverDeptId
        ? departments.find((d) => d.id === receiverDeptId)
        : null;
      const creatorDept = creatorDeptResolved;

      if (step.assigneeType === "department_head") {
        const deptId =
          step.assigneeId ??
          receiverDept?.id ??
          (creatorDept?.type === "department" ? creatorDept.id : null);
        if (!deptId) return null;
        return (
          findDepartmentHeadUser(
            users,
            departments,
            Number(deptId),
            managerRoleId,
          )?.id ?? null
        );
      }
      if (step.assigneeType === "role") {
        const isManager =
          managerRoleId != null && Number(step.assigneeId) === managerRoleId;
        if (isManager) {
          const targetDeptId =
            receiverDept?.id ??
            (creatorDept?.type === "department" ? creatorDept.id : null);
          const managerUser = targetDeptId
            ? users.find(
                (u) =>
                  u.status === "active" &&
                  u.Role?.id === Number(step.assigneeId) &&
                  userBelongsToDepartment(u, targetDeptId, departments),
              )
            : null;
          return managerUser?.id ?? null;
        }
        if (
          directorRoleId != null &&
          Number(step.assigneeId) === directorRoleId
        ) {
          return defaultDirectorUserId ?? null;
        }
        return null;
      }
      if (step.assigneeType === "block_head") {
        return defaultBlockHeadUserId ?? null;
      }
      if (step.assigneeType === "tgd") {
        const dept = departments.find((d) => d.code === "DEPT_TGD");
        return dept?.managerId ?? null;
      }
      if (step.assigneeType === "ptgd") {
        return defaultPtgdUserId ?? null;
      }
      if (step.assigneeType === "user") {
        return step.assigneeId ?? null;
      }
      if (step.assigneeType === "position" && step.assigneeId) {
        const candidates = users.filter(
          (u) =>
            u.status === "active" && u.Position?.id === Number(step.assigneeId),
        );
        if (candidates.length === 1) return candidates[0].id;
        return null;
      }
      return null;
    },
    [
      docCreatedById,
      user?.id,
      specificAssignees,
      form,
      departments,
      creatorDeptResolved,
      managerRoleId,
      users,
      directorRoleId,
      defaultDirectorUserId,
      defaultBlockHeadUserId,
      defaultPtgdUserId,
      defaultTgdUserId,
    ],
  );

  /**
   * Cho phép cùng một người xử lý các bước liền nhau — mỗi bước vẫn thao tác tay.
   */
  const getSamePersonConflict = React.useCallback((): string | null => {
    return null;
  }, []);

  const tpBoardReceiverMismatch = React.useMemo(() => {
    if (!wfData) return false;
    const receiverDept = watchedReceiverDepartmentId
      ? (departments.find(
          (d) => d.id === Number(watchedReceiverDepartmentId),
        ) ?? null)
      : null;
    if (
      !receiverDept ||
      receiverDept.type !== "board" ||
      receiverDept.code === "DEPT_HDQT"
    )
      return false;
    const steps = wfData.WorkflowSteps ?? [];
    const isDeptHeadLike = (s: WorkflowStep) => {
      if (!["review", "approve"].includes(s.actionType)) return false;
      if (s.assigneeType === "department_head") return true;
      if (
        managerRoleId != null &&
        Number(s.assigneeId) === managerRoleId &&
        s.assigneeType === "role"
      )
        return true;
      const r = roles.find((x) => x.id === s.assigneeId);
      return !!(s.assigneeType === "role" && r?.name === "Trưởng phòng");
    };
    const isLeadership = (s: WorkflowStep) => {
      if (["tgd", "ptgd", "block_head"].includes(s.assigneeType)) return true;
      return !!(
        s.assigneeType === "role" &&
        directorRoleId != null &&
        Number(s.assigneeId) === directorRoleId
      );
    };
    const leadOrders = steps.filter(isLeadership).map((s) => s.stepOrder);
    if (leadOrders.length === 0) return false;
    const firstLead = Math.min(...leadOrders);
    return steps.some((s) => isDeptHeadLike(s) && s.stepOrder < firstLead);
  }, [
    wfData,
    watchedReceiverDepartmentId,
    departments,
    roles,
    managerRoleId,
    directorRoleId,
  ]);

  const fixedAssigneeMismatchHint = React.useMemo(() => {
    if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
    const wf =
      workflows.find((w) => w.id === Number(watchedWorkflowId)) ?? null;
    if (!wf) return null;

    const steps = wf.WorkflowSteps ?? [];
    const receiverDeptId = Number(watchedReceiverDepartmentId);

    // Chỉ cảnh báo khi step đã chỉ định cứng theo phòng ban cụ thể (không phải role động theo Nơi nhận).
    const fixedHeadStep = steps.find((s) => {
      if (!["review", "approve", "sign"].includes(s.actionType)) return false;

      if (s.assigneeType === "department_head") {
        return !!s.assigneeId && s.assigneeId !== receiverDeptId;
      }

      if (["block_head", "ptgd", "tgd"].includes(s.assigneeType)) {
        return !!s.assigneeId && s.assigneeId !== receiverDeptId;
      }

      return false;
    });

    if (fixedHeadStep && fixedHeadStep.assigneeId) {
      const targetDept = departments.find(
        (d) => d.id === fixedHeadStep.assigneeId,
      );
      if (targetDept) {
        const title =
          targetDept.type === "block" || targetDept.type === "board"
            ? "Lãnh đạo/Trưởng khối"
            : "Trưởng phòng";
        return `⚠️ Lưu ý: Quy trình này đã cấu hình cố định bước ${title} phê duyệt là của "${targetDept.name}". Việc chọn "Nơi nhận" sẽ không thay đổi người duyệt ở bước này.`;
      }
    }

    return null;
  }, [watchedReceiverDepartmentId, watchedWorkflowId, workflows, departments]);

  const leadStepReceiverHint = React.useMemo(() => {
    if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
    const wf =
      workflows.find((w) => w.id === Number(watchedWorkflowId)) ?? null;
    if (!wf) return null;

    const steps = (wf.WorkflowSteps ?? []).sort(
      (a, b) => a.stepOrder - b.stepOrder,
    );
    const actionableSteps = steps.filter((s) => s.actionType !== "submit");
    if (actionableSteps.length === 0) return null;

    const firstActionStep = actionableSteps[0];
    const isLeadershipStep =
      ["tgd", "ptgd", "block_head"].includes(firstActionStep.assigneeType) ||
      (firstActionStep.assigneeType === "role" &&
        Number(firstActionStep.assigneeId) === directorRoleId);

    if (isLeadershipStep) {
      const receiverDept = departments.find(
        (d) => d.id === Number(watchedReceiverDepartmentId),
      );
      if (receiverDept && receiverDept.type === "department") {
        return `ℹ️ Lưu ý: Văn bản này được cấu hình để Trưởng khối hoặc Lãnh đạo phê duyệt trực tiếp. Việc bạn chọn Nơi nhận là "${receiverDept.name}" giúp bộ phận này tiếp nhận và lưu trữ văn bản sau khi đã hoàn tất phê duyệt.`;
      }
    }
    return null;
  }, [
    watchedReceiverDepartmentId,
    watchedWorkflowId,
    workflows,
    departments,
    directorRoleId,
  ]);

  const workflowDrivenReceiverAlert =
    tpBoardReceiverMismatch ??
    fixedAssigneeMismatchHint ??
    leadStepReceiverHint;
  const shouldShowWorkflowDrivenAlert =
    workflowSelectionSource === "manual" ||
    workflowSelectionSource === "loaded";
  const effectiveReceiverAlert =
    receiverInlineAlert ??
    (shouldShowWorkflowDrivenAlert ? workflowDrivenReceiverAlert : null);

  const getReceiverConflictMessage = React.useCallback(
    (receiverId?: number, wfId?: number): string | null => {
      if (!receiverId || !wfId) return null;
      const receiverDept = departments.find((d) => d.id === receiverId);
      if (
        !receiverDept ||
        !["board", "block"].includes(receiverDept.type ?? "") ||
        receiverDept.code === "DEPT_HDQT"
      ) {
        return null;
      }
      const wf = workflows.find((w) => w.id === wfId);
      if (!wf) return null;
      const directorRoleId = roles.find((r) => r.code === "ROLE_DIRECTOR")?.id;
      const managerRoleId = roles.find((r) => r.code === "ROLE_MANAGER")?.id;
      const steps = wf.WorkflowSteps ?? [];
      const isDeptHeadLike = (s: WorkflowStep) => {
        if (!["review", "approve"].includes(s.actionType)) return false;
        if (s.assigneeType === "department_head") return true;
        if (
          managerRoleId != null &&
          Number(s.assigneeId) === managerRoleId &&
          s.assigneeType === "role"
        )
          return true;
        const r = roles.find((x) => x.id === s.assigneeId);
        return !!(s.assigneeType === "role" && r?.name === "Trưởng phòng");
      };
      const isLeadership = (s: WorkflowStep) => {
        if (["tgd", "ptgd", "block_head"].includes(s.assigneeType)) return true;
        return !!(
          s.assigneeType === "role" &&
          directorRoleId != null &&
          Number(s.assigneeId) === directorRoleId
        );
      };
      const leadOrders = steps.filter(isLeadership).map((s) => s.stepOrder);
      if (leadOrders.length === 0) return null;
      const firstLead = Math.min(...leadOrders);
      if (!steps.some((s) => isDeptHeadLike(s) && s.stepOrder < firstLead))
        return null;

      const receiverLabel =
        receiverDept.type === "board" ? "Ban lãnh đạo" : "Khối";
      const headStep = steps
        .filter((s) => s.stepOrder < firstLead && isDeptHeadLike(s))
        .sort((a, b) => b.stepOrder - a.stepOrder)[0];
      let expectedDept = null as Department | null;
      if (headStep?.assigneeType === "department_head" && headStep.assigneeId) {
        expectedDept =
          departments.find((d) => d.id === headStep.assigneeId) ?? null;
      }
      if (!expectedDept && creatorDeptResolved?.type === "department") {
        expectedDept = creatorDeptResolved;
      }
      return expectedDept
        ? `Quy trình yêu cầu Trưởng phòng của "${expectedDept.name}" trước khi tới bước Lãnh đạo phê duyệt. Hiện bạn đang chọn “Nơi nhận” là ${receiverLabel}. Vui lòng chọn lại “Nơi nhận” để gửi đúng luồng.`
        : `Quy trình yêu cầu Trưởng phòng trước khi tới bước Lãnh đạo phê duyệt. Hiện bạn đang chọn “Nơi nhận” là ${receiverLabel}. Vui lòng chọn lại “Nơi nhận” để gửi đúng luồng.`;
    },
    [departments, workflows, roles, creatorDeptResolved],
  );

  const buildReceiverPayload = (values: any) => {
    const formAudience = uploadOnlyEdit
      ? values.uploadAudience
      : (values.receiverAudience ?? "public");
    const peopleOnly = values.security === "top_secret";
    const deptIds = peopleOnly
      ? []
      : Array.isArray(values.receiverBravoDepartmentIds)
        ? values.receiverBravoDepartmentIds
            .map(Number)
            .filter((id: number) => id > 0)
        : [];
    const peopleIds = Array.isArray(values.uploadRecipientUserIds)
      ? values.uploadRecipientUserIds.map(String).filter(Boolean)
      : [];

    let audience: "public" | "department" | "private" | "mixed" = "public";
    if (formAudience !== "public") {
      if (peopleOnly) audience = "private";
      else if (deptIds.length && peopleIds.length) audience = "mixed";
      else if (deptIds.length) audience = "department";
      else if (peopleIds.length) audience = "private";
      else audience = "department";
    }

    const includeDepartments =
      !peopleOnly && (audience === "department" || audience === "mixed");
    const includePeople =
      audience === "private" || audience === "mixed" || peopleOnly;

    return {
      uploadAudience: audience,
      receiverDepartmentId: undefined,
      receiverDepartmentIds: [],
      receiverBravoDepartmentId: includeDepartments ? deptIds[0] : undefined,
      receiverBravoDepartmentIds: includeDepartments ? deptIds : [],
      uploadRecipientUserIds: includePeople ? peopleIds : [],
    };
  };

  const buildViewerPayload = (values: any) => {
    const viewerEnabled = values.viewerEnabled === true;
    const peopleOnly = values.security === "top_secret";
    const viewerAudience = viewerEnabled
      ? peopleOnly
        ? "custom"
        : (values.viewerAudience ?? "public")
      : "public";
    const viewerBravoDepartmentIds =
      peopleOnly || !Array.isArray(values.viewerBravoDepartmentIds)
        ? []
        : values.viewerBravoDepartmentIds
            .map(Number)
            .filter((id: number) => id > 0);
    const viewerUserIds = Array.isArray(values.viewerUserIds)
      ? values.viewerUserIds.map(String).filter(Boolean)
      : [];

    return {
      viewerBravoDepartmentIds:
        viewerEnabled && viewerAudience === "custom"
          ? viewerBravoDepartmentIds
          : [],
      viewerUserIds:
        viewerEnabled && viewerAudience === "custom" ? viewerUserIds : [],
    };
  };

  const buildEffectiveWindowPayload = (values: any) => ({
    effectiveDate: values.effectiveDate
      ? dayjs(values.effectiveDate).startOf("day").toISOString()
      : undefined,
    expiryDate: values.expiryDate
      ? dayjs(values.expiryDate).endOf("day").toISOString()
      : undefined,
    expiryReminderDays: values.expiryDate ? 7 : undefined,
  });

  const handleSaveDraft = async () => {
    const values = form.getFieldsValue();
    const receiverValidationMsg = getReceiverConflictMessage(
      values.receiverDepartmentId
        ? Number(values.receiverDepartmentId)
        : undefined,
      values.workflow ? Number(values.workflow) : undefined,
    );
    if (receiverValidationMsg) {
      // Cập nhật nháp vẫn cho phép; hiển thị popup cảnh báo.
      showErrorModal(receiverValidationMsg);
      setReceiverInlineAlert(receiverValidationMsg);
    }

    const workflowId = form.getFieldValue("workflow");
    if (!uploadOnlyEdit && !workflowId) {
      if (filteredWorkflows.length === 0) {
        showErrorModal(
          "Không có quy trình nào phù hợp với vai trò và phòng ban của bạn. Vui lòng liên hệ với quản trị viên để được hỗ trợ.",
        );
      } else {
        messageApi.warning("Vui lòng chọn một luồng trình ký để tiếp tục.");
      }
      return;
    }

    if (!values.title?.trim()) {
      messageApi.warning("Vui lòng nhập tiêu đề văn bản");
      return;
    }
    if (uploadOnlyEdit) {
      const hasPdf = fileList.some((f) =>
        (f.name || f.fileName)?.toLowerCase().endsWith(".pdf"),
      );
      if (!hasPdf) {
        messageApi.warning("Vui lòng giữ lại hoặc tải lên ít nhất 1 file PDF.");
        return;
      }
      if (
        values.uploadAudience !== "public" &&
        !values.receiverBravoDepartmentIds?.length &&
        !values.uploadRecipientUserIds?.length
      ) {
        messageApi.warning(
          "Vui lòng chọn ít nhất 1 phòng ban hoặc 1 người nhận.",
        );
        setCurrentStep(0);
        return;
      }
    }
    if (!uploadOnlyEdit) {
      if (
        values.receiverAudience !== "public" &&
        !values.receiverBravoDepartmentIds?.length &&
        !values.uploadRecipientUserIds?.length
      ) {
        messageApi.warning(
          "Vui lòng chọn ít nhất 1 phòng ban hoặc 1 người nhận.",
        );
        setCurrentStep(0);
        return;
      }
    }

    const restrictedSecurity =
      values.security === "secret" || values.security === "top_secret";
    if (restrictedSecurity) {
      const audience = uploadOnlyEdit
        ? values.uploadAudience
        : values.receiverAudience;
      if (audience === "public") {
        messageApi.warning(
          "Văn bản Mật/Tối mật không được gửi tới Tất cả. Vui lòng Chỉ định nơi nhận.",
        );
        setCurrentStep(0);
        return;
      }
      if (values.security === "top_secret") {
        if (!values.uploadRecipientUserIds?.length) {
          messageApi.warning(
            "Văn bản Tối mật phải Chỉ định ít nhất 1 người nhận cụ thể.",
          );
          setCurrentStep(0);
          return;
        }
      } else if (
        !values.receiverBravoDepartmentIds?.length &&
        !values.uploadRecipientUserIds?.length
      ) {
        messageApi.warning(
          "Vui lòng chọn ít nhất 1 phòng ban hoặc 1 người nhận.",
        );
        setCurrentStep(0);
        return;
      }
    }

    const proceedSave = async () => {
      setSaving(true);
      try {
        const workflowSync = uploadOnlyEdit
          ? null
          : await ensureClonedWorkflowForDocument(values.title);
        if (workflowSync?.failed) return;
        const docStepSignPayload = workflowSync
          ? buildStepInitialSignOverridesPayload(
              workflowSync.stepInitialSignOverrides,
              workflowSync.workflowSteps,
            )
          : {};
        await documentService.updateDraft(Number(id), {
          title: values.title,
          documentTypeId: Number(values.docType),
          workflowId: workflowSync?.workflowId,
          content: contentTab === "template" ? "" : (values.content ?? ""),
          officeDraftKey:
            contentTab === "template"
              ? (officeDraftKey ?? undefined)
              : undefined,
          urgency: (URGENCY_MAP[values.urgency] ?? "thuong") as
            | "thuong"
            | "khan"
            | "hoa_toc",
          confidentiality: (SECURITY_MAP[values.security] ?? "cong_khai") as
            | "cong_khai"
            | "mat"
            | "toi_mat",
          ...buildEffectiveWindowPayload(values),
          notes: values.note,
          ...buildReceiverPayload(values),
          ...buildViewerPayload(values),
          contractValue:
            values.contractValue != null
              ? Number(values.contractValue)
              : undefined,
          specificAssignees: uploadOnlyEdit
            ? undefined
            : (workflowSync?.specificAssignees ?? {}),
          stepInitialSignOverrides: docStepSignPayload,
        });
        if (fileList.length > 0) {
          const filesToUpload = fileList
            .map((f) => f.originFileObj as File)
            .filter(Boolean);
          if (filesToUpload.length > 0) {
            try {
              await documentService.uploadAttachments(
                Number(id),
                filesToUpload,
                pendingSignatureZones,
              );
            } catch (err: any) {
              messageApi.error(
                `Lỗi khi lưu file đính kèm: ${err?.response?.data?.message || err.message}`,
              );
            }
          }
        }
        if (uploadOnlyEdit) {
          const currentAttachmentIds = new Set(
            fileList
              .map((f) => Number(f.uid))
              .filter((uid) => Number.isInteger(uid) && uid > 0),
          );
          const removedAttachmentIds = initialAttachmentIds.filter(
            (attachmentId) => !currentAttachmentIds.has(attachmentId),
          );
          for (const attachmentId of removedAttachmentIds) {
            await documentService.deleteAttachment(Number(id), attachmentId);
          }
          await documentService.markUploadedDocument(Number(id));
          const notifyResult = await documentService
            .notifyUploadedDocument(Number(id))
            .catch((error: any) => {
              console.warn(
                "Không gửi được email/thông báo upload văn bản",
                error,
              );
              messageApi.warning(
                "Văn bản đã lưu, nhưng gửi email/thông báo chưa thành công.",
              );
              return null;
            });
          setInitialAttachmentIds(Array.from(currentAttachmentIds));
          if (notifyResult?.newNotified > 0) {
            messageApi.success(
              `Đã lưu văn bản. Gửi thông báo thêm ${notifyResult.newNotified} người nhận mới, email thành công ${notifyResult.emailedThisRound ?? 0}/${notifyResult.emailEligibleThisRound ?? notifyResult.emailedThisRound ?? 0} người.`,
            );
          } else {
            messageApi.success("Đã lưu văn bản");
          }
          navigate(-1);
          return;
        }
        messageApi.success(
          uploadOnlyEdit ? "Đã lưu văn bản" : "Đã lưu bản nháp",
        );
        navigate(-1);
      } catch (err: any) {
        messageApi.error(
          err?.response?.data?.message ?? "Cập nhật nháp thất bại",
        );
      } finally {
        setSaving(false);
      }
    };

    if (leadStepReceiverHint) {
      Modal.confirm({
        title: "Xác nhận lưu bản nháp",
        content: leadStepReceiverHint.replace("ℹ️ Lưu ý: ", ""),
        okText: "Xác nhận lưu",
        cancelText: "Quay lại",
        centered: true,
        onOk: proceedSave,
      });
    } else if (fixedAssigneeMismatchHint) {
      Modal.confirm({
        title: "Xác nhận lưu bản nháp",
        content:
          fixedAssigneeMismatchHint.replace("⚠️ Lưu ý: ", "") +
          " Bạn có chắc chắn muốn tiếp tục?",
        okText: "Xác nhận",
        cancelText: "Hủy",
        onOk: proceedSave,
        centered: true,
      });
    } else {
      await proceedSave();
    }
  };

  const handleSubmit = async () => {
    const workflowId = form.getFieldValue("workflow");
    if (!workflowId) {
      if (filteredWorkflows.length === 0) {
        showErrorModal(
          "Không có quy trình nào phù hợp với vai trò và phòng ban của bạn. Vui lòng liên hệ với quản trị viên để được hỗ trợ.",
        );
      } else {
        messageApi.warning("Vui lòng chọn một luồng trình ký để tiếp tục.");
      }
      return;
    }

    const proceedSubmit = async () => {
      try {
        const values = await form.validateFields();
        const receiverValidationMsg = getReceiverConflictMessage(
          values.receiverDepartmentId
            ? Number(values.receiverDepartmentId)
            : undefined,
          values.workflow ? Number(values.workflow) : undefined,
        );
        if (receiverValidationMsg) {
          showErrorModal(receiverValidationMsg);
          setReceiverInlineAlert(receiverValidationMsg);
          return;
        }

        const samePersonMsg = getSamePersonConflict();
        if (samePersonMsg) {
          showErrorModal(samePersonMsg);
          return;
        }

        if (contentTab === "template") {
          if (!officeDraftKey) {
            messageApi.warning(
              "ONLYOFFICE chưa tạo xong file nháp. Bấm Tải lại ONLYOFFICE rồi thử lại.",
            );
            return;
          }
        }

        if (contentTab === "pdf") {
          const hasPdf = fileList.some((f) =>
            (f.name || f.fileName)?.toLowerCase().endsWith(".pdf"),
          );
          if (!hasPdf) {
            messageApi.warning(
              "Vui lòng tải lên ít nhất 1 file PDF để trình ký.",
            );
            return;
          }
        }

        setSubmitting(true);
        if (contentTab === "template" && officeDraftKey) {
          const documentKey = (officeDraftConfig?.config as { document?: { key?: string } })
            ?.document?.key;
          try {
            await documentService.forceSaveOfficeDraft(
              officeDraftKey,
              typeof documentKey === "string" ? documentKey : undefined,
            );
          } catch {
            // Dùng bản DOCX đã autosave nếu ONLYOFFICE chưa kịp force-save.
          }
        }
        const workflowSync = await ensureClonedWorkflowForDocument(
          values.title,
        );
        if (workflowSync.failed) return;
        if (workflowSync.cloned) {
          messageApi.info(
            "Đã tạo luồng trình ký riêng cho văn bản này (không đổi mẫu chung).",
          );
        }
        const docStepSignPayload = buildStepInitialSignOverridesPayload(
          workflowSync.stepInitialSignOverrides,
          workflowSync.workflowSteps,
        );
        await documentService.updateDraft(Number(id), {
          title: values.title,
          documentTypeId: Number(values.docType),
          workflowId: workflowSync.workflowId,
          content: contentTab === "template" ? "" : (values.content ?? ""),
          officeDraftKey:
            contentTab === "template"
              ? (officeDraftKey ?? undefined)
              : undefined,
          urgency: (URGENCY_MAP[values.urgency] ?? "thuong") as
            | "thuong"
            | "khan"
            | "hoa_toc",
          confidentiality: (SECURITY_MAP[values.security] ?? "cong_khai") as
            | "cong_khai"
            | "mat"
            | "toi_mat",
          ...buildEffectiveWindowPayload(values),
          notes: values.note,
          ...buildReceiverPayload(values),
          ...buildViewerPayload(values),
          contractValue:
            values.contractValue != null
              ? Number(values.contractValue)
              : undefined,
          specificAssignees: workflowSync.specificAssignees,
          stepInitialSignOverrides: docStepSignPayload,
        });
        if (contentTab === "pdf") {
          if (fileList.length > 0) {
            const filesToUpload = fileList
              .map((f) => f.originFileObj as File)
              .filter(Boolean);
            if (filesToUpload.length > 0) {
              try {
                await documentService.uploadAttachments(
                  Number(id),
                  filesToUpload,
                  pendingSignatureZones,
                );
              } catch (err: any) {
                message.error(
                  `Lỗi khi lưu file đính kèm: ${err?.response?.data?.message || err.message}`,
                );
              }
            }
          }
          const currentAttachmentIds = new Set(
            fileList
              .map((f) => Number(f.uid))
              .filter((uid) => Number.isInteger(uid) && uid > 0),
          );
          const removedAttachmentIds = initialAttachmentIds.filter(
            (attachmentId) => !currentAttachmentIds.has(attachmentId),
          );
          for (const attachmentId of removedAttachmentIds) {
            await documentService.deleteAttachment(Number(id), attachmentId);
          }
        }
        await documentService.submitDoc(Number(id));
        setShowSuccessAnim(true);
        setTimeout(() => {
          messageApi.success("Đã trình ký thành công");
          setTimeout(() => navigate("/documents/" + id), 1200);
        }, 1500);
      } catch (err: any) {
        if (err?.errorFields) {
          messageApi.error("Vui lòng kiểm tra lại thông tin");
        } else {
          let rawMsg = err?.response?.data?.message ?? "Trình ký thất bại";
          if (
            err?.response?.status === 413 ||
            rawMsg.toLowerCase().includes("request entity too large")
          ) {
            rawMsg =
              "kích thước ảnh hoặc nội dung quá lớn, vui lòng nén ảnh hoặc chia nhỏ trước khi thao tác.";
          }
          if (rawMsg.includes("Không tìm thấy người xử lý phù hợp")) {
            setReceiverInlineAlert(rawMsg);
          }
          showErrorModal(rawMsg);
        }
      } finally {
        setSubmitting(false);
      }
    };

    if (leadStepReceiverHint) {
      Modal.confirm({
        title: "Xác nhận trình ký",
        content: leadStepReceiverHint.replace("ℹ️ Lưu ý: ", ""),
        okText: "Xác nhận trình ký",
        cancelText: "Quay lại",
        centered: true,
        onOk: proceedSubmit,
      });
    } else if (fixedAssigneeMismatchHint) {
      Modal.confirm({
        title: "Xác nhận trình ký",
        content:
          fixedAssigneeMismatchHint.replace("⚠️ Lưu ý: ", "") +
          " Bạn có chắc chắn muốn tiếp tục?",
        okText: "Xác nhận",
        cancelText: "Hủy",
        onOk: proceedSubmit,
        centered: true,
      });
    } else {
      await proceedSubmit();
    }
  };

  const STEPS = [
    {
      title: "Thông tin",
      description: "Tiêu đề, loại, số hiệu",
      icon: <FileTextOutlined />,
    },
    {
      title: "Nội dung",
      description: "Soạn nội dung, đính kèm",
      icon: <SettingOutlined />,
    },
    {
      title: "Luồng ký",
      description: "Chọn quy trình xử lý",
      icon: <ApartmentOutlined />,
    },
  ].filter((_, index) => !uploadOnlyEdit || index < 2);
  const lastStepIndex = STEPS.length - 1;
  const previousStepTitle =
    currentStep > 0 ? STEPS[currentStep - 1]?.title : "";
  const nextStepTitle =
    currentStep < lastStepIndex ? STEPS[currentStep + 1]?.title : "";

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
    review: {
      label: "Duyệt xét",
      color: "#3b82f6",
      bg: "#eff6ff",
      border: "#bfdbfe",
      icon: <SyncOutlined />,
    },
    approve: {
      label: user?.role === "MANAGER" ? "Ký duyệt" : "Phê duyệt",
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

  const STEP_ACTION_LABEL: Record<string, string> = {
    submit: "Nộp",
    review: "Xét duyệt",
    approve: user?.role === "MANAGER" ? "Ký duyệt" : "Phê duyệt",
    initial_sign: "Ký nháy",
    sign: "Ký số",
    publish: "Ban hành",
  };

  const getAssigneeLabel = React.useCallback(
    (
      aType: string,
      aId?: string | number,
      stepId?: number,
      order?: number,
      actionType?: string,
    ): string => {
      // Bước Trình ký — hiển thị tên người tạo văn bản
      if (order === 1 && actionType === "submit") {
        return user?.fullName ?? "Người tạo";
      }

      // Nếu người dùng đã chọn "lãnh đạo" cho bước này thì ưu tiên hiển thị đúng tên.
      if (stepId != null) {
        const pickedId = specificAssignees[String(stepId)];
        if (pickedId) {
          const pickedUser = users.find(
            (u) =>
              String(u.id) === String(pickedId) ||
              String(u.username) === String(pickedId),
          );
          if (pickedUser) {
            // Apply role prefixes for manually selected users to match auto-resolved style
            if (aType === "role") {
              const role = roles.find((r) => r.id === aId);
              const isManager =
                role &&
                (role.code === "ROLE_MANAGER" || role.name === "Trưởng phòng");
              const isSecretary = role && false;

              if (isManager && order !== 1)
                return `Trưởng phòng — ${pickedUser.fullName}`;
              if (isSecretary) return `Văn thư — ${pickedUser.fullName}`;
            }
            return pickedUser.fullName;
          }
        }
      }

      const ASSIGN_TYPES_ALLOW_NO_ID = [
        "department_head",
        "tgd",
        "ptgd",
        "block_head",
      ];
      if (!ASSIGN_TYPES_ALLOW_NO_ID.includes(aType) && !aId) return "Chưa chọn";

      const receiverDeptId = form.getFieldValue("receiverDepartmentId");
      const receiverDept = receiverDeptId
        ? departments.find((d) => d.id === receiverDeptId)
        : null;
      const creatorDept = creatorDeptResolved;

      const isManagerRole = (r: Role | undefined) =>
        !!(r && (r.code === "ROLE_MANAGER" || r.name === "Trưởng phòng"));

      if (aType === "department_head") {
        // Nếu step đã cấu hình "Trưởng phòng cụ thể" (aId = departmentId) thì luôn ưu tiên hiển thị theo cấu hình.
        const configuredDept = aId
          ? departments.find((d) => d.id === Number(aId))
          : null;
        if (configuredDept) {
          return configuredDept.type === "board"
            ? "Trưởng phòng (Chưa chọn)"
            : `TP. ${configuredDept.name}`;
        }

        // Đối với Bước 1 (Trình văn bản - Sender side)
        const targetDept =
          order === 1 || !receiverDept ? creatorDept : receiverDept;

        if (targetDept) {
          if (targetDept.type === "department") return `TP. ${targetDept.name}`;
          if (targetDept.type === "board" && tpBoardReceiverMismatch)
            return "Trưởng phòng (Chưa chọn)";
        }
        return "Trưởng phòng (Chưa chọn)";
      }
      if (aType === "role") {
        const role = roles.find((r) => r.id === aId);
        if (isManagerRole(role)) {
          // Hiển thị đúng người giữ vai trò "Trưởng phòng" theo phòng ban đích (giống backend resolve).
          // Nếu order === 1, luôn lấy phòng người tạo. Nếu order > 1, ưu tiên phòng nhận.
          const targetDeptId =
            order === 1 || !receiverDept
              ? creatorDept?.type === "department"
                ? creatorDept.id
                : null
              : receiverDept.id;

          const managerUser = targetDeptId
            ? users.find(
                (u) =>
                  u.status === "active" &&
                  u.Role?.id === aId &&
                  userBelongsToDepartment(u, targetDeptId, departments),
              )
            : null;

          if (managerUser?.fullName) {
            // Đối với bước trình ký của người tạo là TP, hiển thị chính xác tên họ
            if (order === 1) return managerUser.fullName;
            return `Trưởng phòng — ${managerUser.fullName}`;
          }

          // Fallback theo loại nơi nhận để tránh nhầm cấp (Ban lãnh đạo / Khối).
          if (receiverDept?.type === "board" && tpBoardReceiverMismatch)
            return "Trưởng phòng (Chưa chọn)";
          if (receiverDept?.type === "department")
            return `Trưởng phòng (${receiverDept.name})`;
          if (creatorDept?.type === "department")
            return `Trưởng phòng (${creatorDept.name})`;
          return role?.name ?? "Trưởng phòng";
        }
        return role?.name ?? `Vai trò #${aId}`;
      }
      if (aType === "user") {
        const u = users.find(
          (u) =>
            String(u.id) === String(aId) || String(u.username) === String(aId),
        );
        return u?.fullName ?? `Người dùng #${aId}`;
      }
      if (aType === "position" && aId) {
        const position = findPositionByAssigneeId(positions, aId);
        const label = formatPositionLabel(position, aId);
        const candidates = findUsersByPositionId(users, aId, positions);
        if (candidates.length === 1)
          return `${label} — ${candidates[0].fullName}`;
        return `Chức danh: ${label}`;
      }
      if (aType === "tgd") {
        const dept = departments.find((d) => d.code === "DEPT_TGD");
        if (dept?.managerId) {
          const m = users.find(
            (u) =>
              String(u.id) === String(dept.managerId) ||
              String(u.username) === String(dept.managerId),
          );
          if (m) return `${m.fullName} — ${dept.name}`;
        }
        return "Tổng Giám đốc";
      }
      if (aType === "ptgd") {
        if (aId) {
          const dept = departments.find((d) => d.id === Number(aId));
          if (dept?.managerId) {
            const m = users.find(
              (u) =>
                String(u.id) === String(dept.managerId) ||
                String(u.username) === String(dept.managerId),
            );
            if (m) return `${m.fullName} — ${dept.name}`;
          }
          return dept ? `Phó TGĐ — ${dept.name}` : "Phó Tổng Giám đốc";
        }
        const managedPtgdDept = departments.find(
          (d) =>
            String(d.managerId ?? "") === String(aId ?? "") &&
            d.code?.startsWith("DEPT_PTGD"),
        );
        if (managedPtgdDept) {
          const m = users.find(
            (u) =>
              String(u.id) === String(aId) ||
              String(u.username) === String(aId),
          );
          if (m) return `${m.fullName} — ${managedPtgdDept.name}`;
        }
        return "Phó Tổng Giám đốc";
      }
      if (aType === "block_head") {
        if (aId) {
          const dept = departments.find((d) => d.id === Number(aId));
          if (dept?.managerId) {
            const m = users.find(
              (u) =>
                String(u.id) === String(dept.managerId) ||
                String(u.username) === String(dept.managerId),
            );
            if (m) return `${m.fullName} — ${dept.name}`;
          }
          return dept ? `Trưởng khối — ${dept.name}` : "Trưởng khối";
        }
        const managedBlockDept = departments.find(
          (d) =>
            String(d.managerId ?? "") === String(aId ?? "") &&
            d.type === "block",
        );
        if (managedBlockDept) {
          const m = users.find(
            (u) =>
              String(u.id) === String(aId) ||
              String(u.username) === String(aId),
          );
          if (m) return `${m.fullName} — ${managedBlockDept.name}`;
        }
        return "Trưởng khối";
      }
      return aId ? `#${aId}` : "—";
    },
    [
      user,
      roles,
      departments,
      users,
      form,
      creatorDeptResolved,
      tpBoardReceiverMismatch,
      specificAssignees,
      positions,
    ],
  );

  const shouldShowLeaderPickerForStep = React.useCallback(
    (step: WorkflowStep) => {
      // 1. Nếu là vai trò Lãnh đạo/Trưởng khối chung (không ID) => Luôn cho chọn người cụ thể (kể cả bước Trình ký)
      if (
        directorRoleId != null &&
        step.assigneeType === "role" &&
        Number(step.assigneeId) === directorRoleId
      )
        return true;
      if (step.assigneeType === "block_head" && !step.assigneeId) return true;
      if (step.assigneeType === "ptgd" && !step.assigneeId) return true;
      if (step.assigneeType === "tgd" && !step.assigneeId) return true;

      // 2. Đặc thù cho bước Ban hành (Publish) gán role chung
      if (step.actionType === "publish" && step.assigneeType === "role") {
        if (!step.assigneeId) return true;
        if (
          secretaryRoleId != null &&
          Number(step.assigneeId) === secretaryRoleId
        )
          return true;
        if (managerRoleId != null && Number(step.assigneeId) === managerRoleId)
          return true;
        if (
          directorRoleId != null &&
          Number(step.assigneeId) === directorRoleId
        )
          return true;
      }

      // 3. Bước "Trình ký" do người soạn thảo thực hiện, không cần chọn người theo chức danh.
      if (step.actionType === "submit") return false;

      // 4. Bước theo chức danh — chọn người cụ thể cho phê duyệt/ký/ban hành.
      if (step.assigneeType === "position" && step.assigneeId) return true;

      return false;
    },
    [directorRoleId, managerRoleId, secretaryRoleId],
  );

  const renderWorkflowStepAssigneeExtras = React.useCallback(
    (
      step: WorkflowStep,
      sortedSteps: WorkflowStep[],
      displayStepOrder?: number,
    ) => {
      if (!shouldShowLeaderPickerForStep(step)) return null;
      return (
        <WorkflowStepAssigneeExtras
          step={step}
          sortedSteps={sortedSteps}
          displayStepOrder={displayStepOrder}
          specificAssignees={specificAssignees}
          setSpecificAssignees={setSpecificAssignees}
          users={users}
          departments={departments}
          positions={positions}
          directorRoleId={directorRoleId}
          managerRoleId={managerRoleId}
          secretaryRoleId={secretaryRoleId}
          getLeadershipCandidates={getLeadershipCandidates}
          directorCandidates={directorCandidates}
          managerCandidates={managerCandidates}
          secretaryCandidates={secretaryCandidates}
          publisherCandidates={publisherCandidates}
          resolveStepAssigneeUserId={resolveStepAssigneeUserId}
        />
      );
    },
    [
      shouldShowLeaderPickerForStep,
      specificAssignees,
      users,
      departments,
      positions,
      directorRoleId,
      managerRoleId,
      secretaryRoleId,
      getLeadershipCandidates,
      directorCandidates,
      managerCandidates,
      secretaryCandidates,
      publisherCandidates,
      resolveStepAssigneeUserId,
    ],
  );

  // Default chọn "lãnh đạo mặc định" để người dùng không phải thao tác nếu không muốn đổi.
  useEffect(() => {
    if (!wfData) return;
    const steps = wfData.WorkflowSteps ?? [];

    setSpecificAssignees((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const step of steps) {
        if (!shouldShowLeaderPickerForStep(step)) continue;
        const key = String(step.id);
        if (next[key]) continue;

        if (
          directorRoleId != null &&
          step.assigneeType === "role" &&
          Number(step.assigneeId) === directorRoleId
        ) {
          if (defaultDirectorUserId != null) {
            next[key] = defaultDirectorUserId;
            changed = true;
          }
        }

        if (step.assigneeType === "block_head" && step.assigneeId == null) {
          if (defaultBlockHeadUserId != null) {
            next[key] = defaultBlockHeadUserId;
            changed = true;
          }
        }

        if (step.assigneeType === "ptgd" && step.assigneeId == null) {
          if (defaultPtgdUserId != null) {
            next[key] = defaultPtgdUserId;
            changed = true;
          }
        }

        if (step.assigneeType === "tgd" && step.assigneeId == null) {
          if (defaultTgdUserId != null) {
            next[key] = defaultTgdUserId;
            changed = true;
          }
        }

        if (step.assigneeType === "position" && step.assigneeId) {
          const candidates = findUsersByPositionIdForAction(
            users,
            step.assigneeId,
            step.actionType,
            positions,
          );
          if (candidates.length === 1) {
            next[key] = candidates[0].id;
            changed = true;
          }
        }
      }

      return changed ? next : prev;
    });
  }, [
    wfData,
    defaultDirectorUserId,
    defaultPtgdUserId,
    defaultTgdUserId,
    defaultBlockHeadUserId,
    shouldShowLeaderPickerForStep,
    directorRoleId,
    users,
  ]);

  const saveSourceWorkflowTemplate =
    React.useCallback(async (): Promise<boolean> => {
      if (!wfData || !canEditWorkflow || !workflowTemplateDirty) return false;

      const previousFlowSteps = flowEditSteps;
      const previousAssignees = { ...specificAssignees };
      const previousSignOverrides = { ...stepInitialSignOverrides };

      setSavingWorkflowTemplate(true);
      try {
        const full = await workflowService.getWorkflowById(wfData.id);
        await workflowService.updateWorkflow(wfData.id, {
          name: full.name,
          code: full.code,
          description: full.description ?? undefined,
          documentTypeId: full.documentTypeId ?? undefined,
          bravoDepartmentIds: full.bravoDepartmentIds ?? [],
          status: full.status,
          steps: buildWorkflowStepsPayload(flowEditSteps),
        });
        const updated = await workflowService.getWorkflowById(wfData.id);
        const savedSteps = updated.WorkflowSteps ?? [];
        setWorkflows((prev) =>
          prev.map((w) => (w.id === updated.id ? updated : w)),
        );
        setFlowEditSteps(mapWfStepsToFlowSteps(savedSteps));
        setSpecificAssignees(
          remapStepKeyedOverrides(
            previousFlowSteps,
            previousAssignees,
            savedSteps,
          ),
        );
        setStepInitialSignOverrides(
          remapStepKeyedOverrides(
            previousFlowSteps,
            previousSignOverrides,
            savedSteps,
          ),
        );
        return true;
      } catch (err: any) {
        showErrorModal(
          err?.response?.data?.message ??
            "Không thể lưu thay đổi luồng trình ký",
        );
        return false;
      } finally {
        setSavingWorkflowTemplate(false);
      }
    }, [
      wfData,
      canEditWorkflow,
      workflowTemplateDirty,
      flowEditSteps,
      specificAssignees,
      stepInitialSignOverrides,
    ]);

  const handleSaveWorkflowTemplate = React.useCallback(async () => {
    if (!workflowTemplateDirty) return;
    const ok = await saveSourceWorkflowTemplate();
    if (ok) messageApi.success("Đã cập nhật mẫu luồng trình ký");
  }, [workflowTemplateDirty, saveSourceWorkflowTemplate, messageApi]);

  const ensureClonedWorkflowForDocument = React.useCallback(
    async (documentLabel?: string) => {
      const fallbackSteps = wfData?.WorkflowSteps ?? [];
      const base = {
        failed: false,
        workflowId: wfData?.id ?? Number(form.getFieldValue("workflow") ?? 0),
        workflowSteps: fallbackSteps,
        specificAssignees,
        stepInitialSignOverrides,
        cloned: false,
      };
      if (!wfData?.id) return { ...base, failed: true };
      if (!canEditWorkflow || !workflowTemplateDirty) return base;

      const previousFlowSteps = flowEditSteps;
      const previousAssignees = { ...specificAssignees };
      const previousSignOverrides = { ...stepInitialSignOverrides };

      try {
        const created = await workflowService.cloneWorkflowForDocument({
          sourceWorkflowId: wfData.id,
          steps: buildWorkflowStepsPayload(flowEditSteps),
          label: documentLabel?.trim() || undefined,
        });
        const savedSteps = created.WorkflowSteps ?? [];
        const nextAssignees = remapStepKeyedOverrides(
          previousFlowSteps,
          previousAssignees,
          savedSteps,
        );
        const nextSignOverrides = remapStepKeyedOverrides(
          previousFlowSteps,
          previousSignOverrides,
          savedSteps,
        );
        setWorkflows((prev) => [
          created,
          ...prev.filter((w) => w.id !== created.id),
        ]);
        setSelectedWf(created.id);
        form.setFieldsValue({ workflow: created.id });
        setFlowEditSteps(mapWfStepsToFlowSteps(savedSteps));
        setSpecificAssignees(nextAssignees);
        setStepInitialSignOverrides(nextSignOverrides);
        return {
          failed: false,
          workflowId: created.id,
          workflowSteps: savedSteps,
          specificAssignees: nextAssignees,
          stepInitialSignOverrides: nextSignOverrides,
          cloned: true,
        };
      } catch (err: any) {
        showErrorModal(
          err?.response?.data?.message ??
            "Không thể tạo luồng riêng cho văn bản",
        );
        return { ...base, failed: true };
      }
    },
    [
      wfData,
      form,
      canEditWorkflow,
      workflowTemplateDirty,
      flowEditSteps,
      specificAssignees,
      stepInitialSignOverrides,
    ],
  );

  function formatPopupLines(
    text: string,
    maxCharsPerLine = 58,
    maxLines = 3,
  ): string[] {
    const cleaned = (text ?? "").replace(/\s+/g, " ").trim();
    if (!cleaned) return [];
    const words = cleaned.split(" ");
    const lines: string[] = [];
    let current = "";
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (next.length > maxCharsPerLine && current) {
        lines.push(current);
        current = w;
      } else {
        current = next;
      }
      if (lines.length >= maxLines) break;
    }
    if (lines.length < maxLines && current) lines.push(current);
    return lines.slice(0, maxLines);
  }

  function showErrorModal(rawMsg: string) {
    const lines = formatPopupLines(rawMsg);
    Modal.error({
      title: "Không thể trình ký",
      content: (
        <div
          style={{
            whiteSpace: "pre-line",
            fontSize: 12,
            lineHeight: 1.35,
            maxWidth: 420,
          }}
        >
          {lines.join("\n")}
        </div>
      ),
      width: isMobile ? "calc(100vw - 24px)" : 420,
      centered: true,
      okText: "Đóng",
    });
  }

  const openOfficeDraftSignatureZoneEditor = React.useCallback(async () => {
    if (!id) return;
    const values = form.getFieldsValue();
    if (!values.title?.trim()) {
      messageApi.warning(
        "Vui lòng nhập tiêu đề văn bản trước khi chèn vùng ký.",
      );
      return;
    }
    if (!officeDraftKey) {
      messageApi.warning(
        "ONLYOFFICE chưa tạo xong file nháp. Bấm Tải lại ONLYOFFICE rồi thử lại.",
      );
      return;
    }
    if (zoneEditorPreparing) return;

    setZoneEditorPreparing(true);
    messageApi.open({
      key: "office-edit-signature-zone",
      type: "loading",
      content: "Đang chuyển Word sang PDF để vẽ vùng ký...",
      duration: 0,
    });
    try {
      await documentService.updateDraft(Number(id), {
        title: values.title,
        documentTypeId: Number(values.docType),
        workflowId: values.workflow ? Number(values.workflow) : undefined,
        content: "",
        officeDraftKey,
        urgency: (URGENCY_MAP[values.urgency] ?? "thuong") as
          | "thuong"
          | "khan"
          | "hoa_toc",
        confidentiality: (SECURITY_MAP[values.security] ?? "cong_khai") as
          | "cong_khai"
          | "mat"
          | "toi_mat",
        ...buildEffectiveWindowPayload(values),
        notes: values.note,
        receiverDepartmentId: values.receiverDepartmentIds?.[0]
          ? Number(values.receiverDepartmentIds[0])
          : undefined,
        receiverDepartmentIds: values.receiverDepartmentIds?.length
          ? values.receiverDepartmentIds.map(Number)
          : undefined,
        contractValue:
          values.contractValue != null
            ? Number(values.contractValue)
            : undefined,
        specificAssignees,
        stepInitialSignOverrides,
      });

      const attRes = await documentService.ensureOfficeDraftPdfAttachment(
        Number(id),
        officeDraftKey,
      );
      const att =
        (attRes as any)?.data ?? (attRes as any)?.attachment ?? attRes;
      const filePath = (att as any)?.filePath ?? "";
      const fileName = (att as any)?.fileName ?? "template.pdf";
      const attachmentId = Number((att as any)?.id ?? 0) || null;

      if (!filePath || !attachmentId) {
        messageApi.open({
          key: "office-edit-signature-zone",
          type: "error",
          content: "Không thể tạo PDF từ DOCX để vẽ vùng ký.",
        });
        return;
      }

      setSelectedAttachmentUrl(encodeURI(`${uploadBase}${filePath}`));
      setSelectedFileName(fileName);
      setZoneEditorAttachmentId(attachmentId);
      setZoneEditorOpen(true);
      messageApi.open({
        key: "office-edit-signature-zone",
        type: "success",
        content: "Đã tạo PDF. Đang mở màn vẽ vùng ký...",
        duration: 2,
      });
    } catch (err: any) {
      const rawMessage =
        err?.response?.data?.message ??
        err?.message ??
        "Không thể chuyển DOCX sang PDF.";
      messageApi.open({
        key: "office-edit-signature-zone",
        type: "error",
        content: Array.isArray(rawMessage)
          ? rawMessage.join("; ")
          : String(rawMessage),
        duration: 6,
      });
    } finally {
      setZoneEditorPreparing(false);
    }
  }, [
    form,
    id,
    messageApi,
    officeDraftKey,
    specificAssignees,
    stepInitialSignOverrides,
    uploadBase,
    zoneEditorPreparing,
  ]);

  React.useEffect(() => {
    setReceiverInlineAlert(null);
  }, [watchedReceiverDepartmentId, watchedWorkflowId]);

  const SectionHeader = ({
    color,
    icon,
    title,
    badge,
    badgeColor,
    mb = 20,
    extra,
  }: {
    color: string;
    icon: React.ReactNode;
    title: string;
    badge: string;
    badgeColor: string;
    mb?: number;
    extra?: React.ReactNode;
  }) => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        marginBottom: mb,
        width: "100%",
        alignSelf: "stretch",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          minWidth: 0,
          flex: 1,
        }}
      >
        <div
          style={{
            width: 4,
            height: 20,
            background: color,
            borderRadius: 4,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontWeight: 700,
            fontSize: 15,
            color: "var(--gray-800)",
            display: "flex",
            alignItems: "center",
            minWidth: 0,
          }}
        >
          <span style={{ marginRight: 6, color }}>{icon}</span>
          {title}
        </span>
      </div>
      <div
        style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}
      >
        {extra}
        <Tag color={badgeColor} style={{ fontSize: 11, margin: 0 }}>
          {badge}
        </Tag>
      </div>
    </div>
  );

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        minHeight: "calc(100vh - 100px)", // Increased subtraction slightly to ensure no scrollbar on small content
      }}
    >
      {/* Success Overlay Animation */}
      {showSuccessAnim && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "color-mix(in srgb, var(--bg-body) 94%, transparent)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            animation: "fadeIn 0.3s ease-out",
          }}
        >
          <CheckCircleOutlined
            style={{
              fontSize: 80,
              color: "#10b981",
              animation: "popIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
            }}
          />
          <h2
            style={{
              marginTop: 24,
              color: "#047857",
              fontWeight: 700,
              fontSize: 24,
              animation: "slideUpFade 0.5s ease-out 0.3s both",
            }}
          >
            Cập nhật & trình ký thành công!
          </h2>
          <p
            style={{
              marginTop: 8,
              color: "var(--gray-500)",
              fontSize: 15,
              animation: "slideUpFade 0.5s ease-out 0.4s both",
            }}
          >
            Hệ thống đang chuyển hướng...
          </p>
          <style>{`
                        @keyframes popIn {
                            0% { transform: scale(0); opacity: 0; }
                            50% { transform: scale(1.2); }
                            100% { transform: scale(1); opacity: 1; }
                        }
                        @keyframes slideUpFade {
                            0% { transform: translateY(20px); opacity: 0; }
                            100% { transform: translateY(0); opacity: 1; }
                        }
                    `}</style>
        </div>
      )}

      <Spin spinning={fetching} tip="Đang tải dữ liệu...">
        <div ref={stepTopRef} />
        <div
          className="page-header"
          style={{
            alignItems: isMobile ? "stretch" : "center",
            flexDirection: isMobile ? "column" : "row",
            gap: isMobile ? 12 : 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              flexShrink: 0,
            }}
          >
            <Button
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate(-1)}
              style={{ borderRadius: 8 }}
            />
            <div>
              <h1 className="page-title" style={{ marginBottom: 2 }}>
                {"Chỉnh sửa văn bản"}
              </h1>
              <p className="page-subtitle" style={{ marginBottom: 0 }}>
                {"Cập nhật nội dung và trình ký văn bản"}
              </p>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              padding: isMobile ? "0" : "0 40px",
              maxWidth: 800,
              width: "100%",
            }}
          >
            <Steps
              current={currentStep}
              items={STEPS.map((s, i) => ({
                title: (
                  <span style={{ fontSize: 13, fontWeight: 700 }}>
                    {s.title}
                  </span>
                ),
                description: isNarrowMobile ? null : (
                  <span style={{ fontSize: 11 }}>{s.description}</span>
                ),
                icon: s.icon,
                disabled: i > currentStep && (!watchedTitle || !watchedDocType),
              }))}
              size="small"
              direction={isNarrowMobile ? "vertical" : "horizontal"}
              responsive
              onChange={async (s) => {
                if (s > currentStep) {
                  try {
                    if (currentStep === 0) {
                      await form.validateFields(["title", "docType"]);
                    }
                    // Rời bước Nội dung sang bước Luồng ký.
                    if (!uploadOnlyEdit && currentStep === 1 && s >= 2) {
                      if (contentTab === "pdf") {
                        const hasPdf = fileList.some((f) =>
                          (f.name || f.fileName)
                            ?.toLowerCase()
                            .endsWith(".pdf"),
                        );
                        if (!hasPdf) {
                          messageApi.warning(
                            "Vui lòng tải lên ít nhất 1 file PDF để tiếp tục.",
                          );
                          return;
                        }
                      } else if (!officeDraftKey) {
                        messageApi.warning(
                          "ONLYOFFICE chưa tạo xong file nháp. Bấm Tải lại ONLYOFFICE rồi thử lại.",
                        );
                        return;
                      }
                      await form.validateFields(["workflow"]);
                    }
                    setCurrentStep(s);
                    if (s === 1)
                      scrollToAnchor(uploadRef.current ?? stepTopRef.current);
                    else scrollToAnchor(stepTopRef.current);
                  } catch (e: any) {
                    if (e.errorFields) {
                      messageApi.error("Vui lòng điền đủ thông tin bắt buộc");
                    } else {
                      console.error(e);
                    }
                  }
                } else {
                  setCurrentStep(s);
                  scrollToAnchor(stepTopRef.current);
                }
              }}
            />
          </div>
        </div>

        {contextHolder}

        <Form
          form={form}
          layout="vertical"
          size="middle"
          className="form-compact"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            maxWidth: "100%",
          }}
          preserve={true}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile || isTablet ? "1fr" : "1fr 344px",
              gap: 16,
              alignItems: currentStep === 2 ? "stretch" : "flex-start",
              flex: 1,
              paddingBottom: isMobile ? 120 : 40,
              minWidth: 0,
              maxWidth: "100%",
              ...(currentStep === 2 && !isMobile
                ? { minHeight: 0, overflow: "hidden" }
                : {}),
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                minWidth: 0,
                ...(currentStep === 2
                  ? {
                      flex: 1,
                      minHeight: 0,
                      height: "100%",
                    }
                  : {}),
              }}
            >
              <div
                className="content-card"
                style={{
                  padding: 24,
                  animation: "fadeIn 0.3s ease-in-out",
                  display: currentStep === 0 ? "block" : "none",
                  overflow: "visible",
                  maxWidth: "100%",
                }}
              >
                <SectionHeader
                  color="var(--primary)"
                  icon={<FileTextOutlined />}
                  title={"Thông tin chung"}
                  badge={"Bước 1"}
                  badgeColor="blue"
                />

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: isMobile
                      ? "minmax(0, 1fr)"
                      : "minmax(0, 1fr) minmax(0, 1fr)",
                    gap: 12,
                  }}
                >
                  <Form.Item
                    label={"Tiêu đề"}
                    name="title"
                    rules={[
                      { required: true, message: "Vui lòng nhập tiêu đề" },
                    ]}
                    style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                  >
                    <Input
                      placeholder={"Nhập tiêu đề văn bản"}
                      showCount
                      maxLength={500}
                      style={{ fontSize: 16 }}
                      suffix={
                        <Tooltip title={"Tóm tắt nội dung chính của văn bản"}>
                          <InfoCircleOutlined style={{ color: "#94a3b8" }} />
                        </Tooltip>
                      }
                    />
                  </Form.Item>

                  <Form.Item
                    label={"Loại văn bản"}
                    name="docType"
                    rules={[
                      { required: true, message: "Vui lòng chọn loại văn bản" },
                    ]}
                  >
                    <Select
                      placeholder={"Chọn loại văn bản"}
                      loading={loadingOpts}
                      showSearch
                      optionFilterProp="children"
                      filterOption={(input, option) =>
                        String(option?.children ?? "")
                          .toLowerCase()
                          .includes(input.trim().toLowerCase())
                      }
                      onChange={(val: number) => {
                        const dt = availableDocTypes.find((d) => d.id === val);

                        // Auto-set default workflow
                        if (dt?.defaultWorkflowId) {
                          const isAllowed = filteredWorkflows.some(
                            (w) => w.id === dt.defaultWorkflowId,
                          );
                          if (isAllowed) {
                            form.setFieldsValue({
                              workflow: dt.defaultWorkflowId,
                            });
                            setSelectedWf(dt.defaultWorkflowId);
                            setWorkflowSelectionSource("auto");
                          }
                        }

                        setOfficeDraftKey(null);
                        setOfficeDraftConfig(null);
                        if (contentTab === "template")
                          void loadOnlyOfficeDraft();
                      }}
                    >
                      {availableDocTypes.map((dt) => (
                        <Select.Option key={dt.id} value={dt.id}>
                          {dt.name}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>

                  <Form.Item
                    label={
                      <>
                        {"Số/Ký hiệu"}{" "}
                        <span
                          style={{
                            color: "#94a3b8",
                            fontWeight: 400,
                            fontSize: 12,
                          }}
                        >
                          {"(Sinh tự động nếu để trống)"}
                        </span>
                      </>
                    }
                    name="number"
                  >
                    <Input
                      placeholder={"Nhập số/ký hiệu (nếu có)"}
                      style={{ fontFamily: "monospace" }}
                      disabled={!!watchedNumber}
                    />
                  </Form.Item>

                  <div
                    style={{
                      gridColumn: isMobile ? "span 1" : "span 2",
                      height: 1,
                      background: "#e2e8f0",
                      margin: "2px 0",
                    }}
                  />
                  <Form.Item
                    label={"Độ khẩn"}
                    name="urgency"
                    initialValue="normal"
                  >
                    <Select
                      labelRender={({ value }) => {
                        if (value === "urgent")
                          return (
                            <Tag color="orange" style={{ margin: 0 }}>
                              Khẩn
                            </Tag>
                          );
                        if (value === "express")
                          return (
                            <Tag color="red" style={{ margin: 0 }}>
                              Hỏa tốc
                            </Tag>
                          );
                        return "Thường";
                      }}
                    >
                      <Option value="normal">Thường</Option>
                      <Option value="urgent">
                        <Tag color="orange" style={{ margin: 0 }}>
                          Khẩn
                        </Tag>
                      </Option>
                      <Option value="express">
                        <Tag color="red" style={{ margin: 0 }}>
                          Hỏa tốc
                        </Tag>
                      </Option>
                    </Select>
                  </Form.Item>

                  <Form.Item
                    label={"Độ mật"}
                    name="security"
                    initialValue="public"
                    extra={
                      requiresPeopleOnlyAudience
                        ? "Tối mật bắt buộc Chỉ định người nhận cụ thể (không chọn phòng ban)."
                        : requiresDesignatedAudience
                          ? "Mật bắt buộc Chỉ định nơi nhận (không gửi Tất cả)."
                          : undefined
                    }
                  >
                    <Select
                      onChange={(value) => {
                        if (value === "secret" || value === "top_secret") {
                          form.setFieldsValue({
                            ...(uploadOnlyEdit
                              ? { uploadAudience: "custom" }
                              : { receiverAudience: "custom" }),
                            ...(value === "top_secret"
                              ? {
                                  receiverBravoDepartmentId: undefined,
                                  receiverBravoDepartmentIds: [],
                                  receiverDepartmentId: undefined,
                                  receiverDepartmentIds: [],
                                  viewerBravoDepartmentIds: [],
                                  ...(form.getFieldValue("viewerEnabled")
                                    ? { viewerAudience: "custom" }
                                    : {}),
                                }
                              : {}),
                          });
                        }
                      }}
                      labelRender={({ value }) => {
                        if (value === "secret")
                          return (
                            <Tag color="blue" style={{ margin: 0 }}>
                              Mật
                            </Tag>
                          );
                        if (value === "top_secret")
                          return (
                            <Tag color="red" style={{ margin: 0 }}>
                              Tối mật
                            </Tag>
                          );
                        return "Công khai";
                      }}
                    >
                      <Option value="public">Công khai</Option>
                      <Option value="secret">
                        <Tag color="blue" style={{ margin: 0 }}>
                          Mật
                        </Tag>
                      </Option>
                      <Option value="top_secret">
                        <Tag color="red" style={{ margin: 0 }}>
                          Tối mật
                        </Tag>
                      </Option>
                    </Select>
                  </Form.Item>

                  <Form.Item
                    label={"Ngày hiệu lực"}
                    name="effectiveDate"
                    tooltip={"Ngày văn bản bắt đầu có hiệu lực"}
                  >
                    <DatePicker
                      style={{ width: "100%" }}
                      placeholder={"Chọn ngày"}
                      format="DD/MM/YYYY"
                      suffixIcon={<CalendarOutlined />}
                    />
                  </Form.Item>

                  <Form.Item
                    label={"Ngày hết hạn"}
                    name="expiryDate"
                    tooltip={"Ngày văn bản hết hiệu lực"}
                  >
                    <DatePicker
                      style={{ width: "100%" }}
                      placeholder={"Chọn ngày"}
                      format="DD/MM/YYYY"
                      suffixIcon={<CalendarOutlined />}
                    />
                  </Form.Item>

                  <Form.Item
                    label={"Phòng ban / Đơn vị soạn thảo"}
                    name="department"
                    initialValue={draftingUnitName}
                  >
                    <Input
                      disabled
                      prefix={<TeamOutlined style={{ color: "#94a3b8" }} />}
                    />
                  </Form.Item>

                  <Form.Item
                    label="Giá trị hợp đồng (nếu có)"
                    name="contractValue"
                  >
                    <InputNumber
                      placeholder="Ví dụ: 1,000,000,000"
                      addonAfter="VNĐ"
                      style={{ width: "100%" }}
                      formatter={(value) =>
                        `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
                      }
                      parser={(value) => value?.replace(/\D/g, "") as any}
                    />
                  </Form.Item>

                  <div
                    style={{
                      gridColumn: isMobile ? "span 1" : "span 2",
                      height: 1,
                      background: "#e2e8f0",
                      margin: "4px 0",
                    }}
                  />
                  {uploadOnlyEdit && (
                    <Form.Item
                      label="Gửi tới"
                      name="uploadAudience"
                      style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                      rules={[
                        {
                          required: true,
                          message: "Vui lòng chọn phạm vi nhận",
                        },
                      ]}
                    >
                      <Radio.Group optionType="button" buttonStyle="solid">
                        <Radio.Button
                          value="public"
                          disabled={requiresDesignatedAudience}
                        >
                          Tất cả
                        </Radio.Button>
                        <Radio.Button value="custom">Chỉ định</Radio.Button>
                      </Radio.Group>
                    </Form.Item>
                  )}

                  {!uploadOnlyEdit && (
                    <Form.Item
                      label="Nơi nhận"
                      name="receiverAudience"
                      style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                      rules={[
                        {
                          required: true,
                          message: "Vui lòng chọn phạm vi nhận",
                        },
                      ]}
                    >
                      <Radio.Group optionType="button" buttonStyle="solid">
                        <Radio.Button
                          value="public"
                          disabled={requiresDesignatedAudience}
                        >
                          Tất cả
                        </Radio.Button>
                        <Radio.Button value="custom">Chỉ định</Radio.Button>
                      </Radio.Group>
                    </Form.Item>
                  )}

                  {((uploadOnlyEdit && watchedUploadAudience === "custom") ||
                    (!uploadOnlyEdit &&
                      watchedReceiverAudience === "custom")) && (
                    <>
                      {!requiresPeopleOnlyAudience && (
                        <Form.Item
                          label="Phòng ban nhận"
                          name="receiverBravoDepartmentIds"
                          style={{ gridColumn: "span 1", minWidth: 0 }}
                          rules={[
                            {
                              validator: async (_, value) => {
                                const people =
                                  form.getFieldValue(
                                    "uploadRecipientUserIds",
                                  ) ?? [];
                                if (
                                  (!Array.isArray(value) ||
                                    value.length === 0) &&
                                  (!Array.isArray(people) ||
                                    people.length === 0)
                                ) {
                                  throw new Error(
                                    "Chọn ít nhất 1 phòng ban hoặc 1 người nhận",
                                  );
                                }
                              },
                            },
                          ]}
                          help={
                            uploadOnlyEdit
                              ? "Gửi tới user thuộc phòng ban đã chọn và phòng ban con."
                              : "Khi ban hành, gửi tới user thuộc phòng ban đã chọn và phòng ban con."
                          }
                        >
                          <Select
                            mode="multiple"
                            placeholder="Chọn một hoặc nhiều phòng ban nhận"
                            allowClear
                            showSearch
                            maxTagCount="responsive"
                            optionFilterProp="label"
                            filterOption={(input, option) =>
                              normalizeSelectSearchText(option?.label).includes(
                                normalizeSelectSearchText(input),
                              )
                            }
                            onChange={(values: number[]) => {
                              form.setFieldValue(
                                "receiverBravoDepartmentId",
                                values?.[0],
                              );
                              form.validateFields([
                                "receiverBravoDepartmentIds",
                                "uploadRecipientUserIds",
                              ]);
                            }}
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
                      )}
                      <Form.Item
                        label="Người nhận cụ thể"
                        name="uploadRecipientUserIds"
                        style={{
                          gridColumn: requiresPeopleOnlyAudience
                            ? isMobile
                              ? "span 1"
                              : "span 2"
                            : "span 1",
                          minWidth: 0,
                        }}
                        rules={[
                          {
                            validator: async (_, value) => {
                              if (requiresPeopleOnlyAudience) {
                                if (
                                  !Array.isArray(value) ||
                                  value.length === 0
                                ) {
                                  throw new Error(
                                    "Tối mật phải chọn ít nhất 1 người nhận cụ thể",
                                  );
                                }
                                return;
                              }
                              const depts =
                                form.getFieldValue(
                                  "receiverBravoDepartmentIds",
                                ) ?? [];
                              if (
                                (!Array.isArray(value) || value.length === 0) &&
                                (!Array.isArray(depts) || depts.length === 0)
                              ) {
                                throw new Error(
                                  "Chọn ít nhất 1 phòng ban hoặc 1 người nhận",
                                );
                              }
                            },
                          },
                        ]}
                        help={
                          requiresPeopleOnlyAudience
                            ? "Tối mật chỉ được chọn người nhận cụ thể."
                            : "Có thể chọn thêm người ngoài các phòng ban trên."
                        }
                      >
                        <Select
                          mode="multiple"
                          placeholder="Chọn một hoặc nhiều người nhận"
                          allowClear
                          showSearch
                          maxTagCount="responsive"
                          optionFilterProp="label"
                          filterOption={(input, option) =>
                            normalizeSelectSearchText(option?.label).includes(
                              normalizeSelectSearchText(input),
                            )
                          }
                          onChange={() => {
                            form.validateFields([
                              "receiverBravoDepartmentIds",
                              "uploadRecipientUserIds",
                            ]);
                          }}
                        >
                          {users
                            .filter(
                              (item) =>
                                item.status === "active" &&
                                String(item.id) !== String(user?.id ?? ""),
                            )
                            .map((item) => {
                              const deptLabel =
                                item.bravoDepartmentNames?.join(", ") ||
                                item.Department?.name ||
                                "Chưa có phòng ban";
                              const label = `${item.fullName} - ${deptLabel}`;
                              return (
                                <Option
                                  key={item.id}
                                  value={item.id}
                                  label={label}
                                >
                                  {label}
                                </Option>
                              );
                            })}
                        </Select>
                      </Form.Item>
                    </>
                  )}
                  <Form.Item
                    label="Viewer"
                    name="viewerEnabled"
                    valuePropName="checked"
                    style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                    initialValue={false}
                  >
                    <Checkbox
                      onChange={(event) => {
                        if (!event.target.checked) {
                          form.setFieldsValue({
                            viewerAudience: undefined,
                            viewerBravoDepartmentIds: [],
                            viewerUserIds: [],
                          });
                          return;
                        }
                        form.setFieldsValue({
                          viewerAudience: requiresPeopleOnlyAudience
                            ? "custom"
                            : (form.getFieldValue("viewerAudience") ??
                              "public"),
                        });
                      }}
                    >
                      Có sử dụng
                    </Checkbox>
                  </Form.Item>
                  {watchedViewerEnabled && !requiresPeopleOnlyAudience && (
                    <Form.Item
                      name="viewerAudience"
                      style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                    >
                      <Radio.Group optionType="button" buttonStyle="solid">
                        <Radio.Button value="public">Tất cả</Radio.Button>
                        <Radio.Button value="custom">Chỉ định</Radio.Button>
                      </Radio.Group>
                    </Form.Item>
                  )}
                  {watchedViewerEnabled &&
                    (requiresPeopleOnlyAudience ||
                      watchedViewerAudience === "custom") && (
                      <>
                        {!requiresPeopleOnlyAudience && (
                          <Form.Item
                            label="Phòng ban được xem"
                            name="viewerBravoDepartmentIds"
                            style={{ gridColumn: "span 1", minWidth: 0 }}
                            help="Phòng ban được phép xem văn bản này."
                          >
                            <Select
                              mode="multiple"
                              placeholder="Chọn phòng ban được xem"
                              allowClear
                              showSearch
                              maxTagCount="responsive"
                              optionFilterProp="label"
                              filterOption={(input, option) =>
                                normalizeSelectSearchText(
                                  option?.label,
                                ).includes(normalizeSelectSearchText(input))
                              }
                            >
                              <Select.OptGroup label="Tất cả phòng ban Bravo">
                                {bravoDepartmentOptions.map((dept) => (
                                  <Option
                                    key={`viewer-dept-${dept.value}`}
                                    value={dept.value}
                                    label={dept.label}
                                  >
                                    {dept.label}
                                  </Option>
                                ))}
                              </Select.OptGroup>
                            </Select>
                          </Form.Item>
                        )}
                        <Form.Item
                          label="Người được xem"
                          name="viewerUserIds"
                          style={{
                            gridColumn: requiresPeopleOnlyAudience
                              ? isMobile
                                ? "span 1"
                                : "span 2"
                              : "span 1",
                            minWidth: 0,
                          }}
                          rules={
                            requiresPeopleOnlyAudience
                              ? [
                                  {
                                    validator: async (_, value) => {
                                      if (
                                        !Array.isArray(value) ||
                                        value.length === 0
                                      ) {
                                        throw new Error(
                                          "Tối mật phải chọn ít nhất 1 người được xem",
                                        );
                                      }
                                    },
                                  },
                                ]
                              : undefined
                          }
                          help={
                            requiresPeopleOnlyAudience
                              ? "Tối mật chỉ được chọn người được xem cụ thể."
                              : "Cá nhân được phép xem văn bản này."
                          }
                        >
                          <Select
                            mode="multiple"
                            placeholder="Chọn người được xem"
                            allowClear
                            showSearch
                            maxTagCount="responsive"
                            optionFilterProp="label"
                            filterOption={(input, option) =>
                              normalizeSelectSearchText(option?.label).includes(
                                normalizeSelectSearchText(input),
                              )
                            }
                          >
                            {users
                              .filter(
                                (item) =>
                                  item.status === "active" &&
                                  String(item.id) !== String(user?.id ?? ""),
                              )
                              .map((item) => {
                                const deptLabel =
                                  item.bravoDepartmentNames?.join(", ") ||
                                  item.Department?.name ||
                                  "Chưa có phòng ban";
                                const label = `${item.fullName} - ${deptLabel}`;
                                return (
                                  <Option
                                    key={`viewer-user-${item.id}`}
                                    value={item.id}
                                    label={label}
                                  >
                                    {label}
                                  </Option>
                                );
                              })}
                          </Select>
                        </Form.Item>
                      </>
                    )}

                  {false && !uploadOnlyEdit && (
                    <Form.Item
                      label="Nơi nhận"
                      name="receiverDepartmentIds"
                      style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                      help={(() => {
                        const receiverId = form.getFieldValue(
                          "receiverDepartmentId",
                        );
                        const dept = departments.find(
                          (d) => d.id === receiverId,
                        );
                        if (
                          !dept ||
                          !["board", "block"].includes(dept?.type ?? "")
                        )
                          return null;
                        if (dept?.code === "DEPT_HDQT") return null;

                        const wfId = form.getFieldValue("workflow");
                        const wf = workflows.find((w) => w.id === wfId);
                        if (!wf) return null;

                        const directorRoleId = roles.find(
                          (r) => r.code === "ROLE_DIRECTOR",
                        )?.id;
                        const directorOrders = (wf?.WorkflowSteps ?? [])
                          .filter(
                            (s) =>
                              s.assigneeType === "role" &&
                              Number(s.assigneeId) === directorRoleId,
                          )
                          .map((s) => s.stepOrder);
                        if (directorOrders.length === 0) return null;
                        const firstDirectorOrder = Math.min(...directorOrders);

                        const deptHeadBeforeDirector = (
                          wf?.WorkflowSteps ?? []
                        ).some(
                          (s) =>
                            s.assigneeType === "department_head" &&
                            s.stepOrder < firstDirectorOrder,
                        );
                        if (!deptHeadBeforeDirector) return null;

                        return (
                          <span style={{ color: "#f59e0b", fontSize: 11 }}>
                            ⚠️ Quy trình cần Trưởng phòng trước khi tới bước
                            Lãnh đạo phê duyệt. Vui lòng chọn “Nơi nhận” phù hợp
                            (không chọn Ban lãnh đạo/Khối).
                          </span>
                        );
                      })()}
                    >
                      <Select
                        mode="multiple"
                        placeholder="Chọn phòng ban nhận (để trống = theo phòng ban của bạn)"
                        allowClear
                        showSearch
                        maxTagCount="responsive"
                        optionFilterProp="label"
                        filterOption={(input, option) =>
                          normalizeSelectSearchText(option?.label).includes(
                            normalizeSelectSearchText(input),
                          )
                        }
                        onChange={(values: number[]) => {
                          form.setFieldValue(
                            "receiverDepartmentId",
                            values?.[0],
                          );
                          form.validateFields(["receiverDepartmentIds"]);
                        }}
                      >
                        {(() => {
                          // Lọc: Chỉ lấy các 'department' nằm trong Khối của User
                          const filteredDepts = departments.filter((d) => {
                            // Loại bỏ các cấp độ không phải nơi nhận văn bản (Khối/Lãnh đạo)
                            if (d.type === "block" || d.type === "board")
                              return false;

                            // Nếu là phòng của chính mình, luôn hiện
                            if (
                              d.id ===
                              (user?.departmentId
                                ? Number(user.departmentId)
                                : -1)
                            )
                              return true;

                            // Nếu người dùng không thuộc Khối nào (vd Ban lãnh đạo), hiện tất cả
                            if (!userBlockId) return true;

                            // Nếu có Khối, kiểm tra xem phòng ban này có thuộc Khối đó không
                            let curr: any = d;
                            let guard = 0;
                            while (curr && guard < 10) {
                              guard++;
                              if (
                                curr.id === userBlockId ||
                                curr.parentId === userBlockId
                              )
                                return true;
                              const parent = departments.find(
                                (x) => x.id === curr.parentId,
                              );
                              if (!parent) break;
                              curr = parent;
                            }
                            return false;
                          });

                          // Fallback: Nếu lọc xong không có gì (lỗi dữ liệu), hiện tất cả các phòng ko phải block/board
                          const finalDepts =
                            filteredDepts.length > 0
                              ? filteredDepts
                              : departments.filter(
                                  (d) =>
                                    d.type !== "block" && d.type !== "board",
                                );

                          if (finalDepts.length === 0) return null;

                          return (
                            <Select.OptGroup
                              label={
                                userBlockId && filteredDepts.length > 0
                                  ? "Phòng ban trong Khối của bạn"
                                  : "Tất cả phòng ban"
                              }
                            >
                              {finalDepts.map((d) => (
                                <Option key={d.id} value={d.id} label={d.name}>
                                  {d.name}
                                </Option>
                              ))}
                            </Select.OptGroup>
                          );
                        })()}
                      </Select>
                    </Form.Item>
                  )}
                </div>
              </div>

              {/* Step 1: Nội dung (PDF hoặc Soạn thảo) */}
              <div
                className="content-card"
                style={{
                  padding: 24,
                  animation: "fadeIn 0.3s ease-in-out",
                  display: currentStep === 1 ? "block" : "none",
                  minWidth: 0,
                  maxWidth: "100%",
                }}
              >
                <Tabs
                  className="doc-create-no-underline-tabs"
                  destroyOnHidden
                  activeKey={contentTab}
                  onChange={(k: any) => setContentTab(k)}
                  items={[
                    {
                      key: "pdf",
                      label: (
                        <span style={{ fontSize: 13, fontWeight: 700 }}>
                          <PaperClipOutlined /> Tải PDF trình ký
                        </span>
                      ),
                      children: (
                        <div ref={uploadRef} className="wizard-upload-wrapper">
                          <SectionHeader
                            color="#3b82f6"
                            icon={<PaperClipOutlined />}
                            title="Tệp đính kèm (Bắt buộc ít nhất 1 file PDF)"
                            badge="Tối đa 10"
                            badgeColor="blue"
                            mb={12}
                            extra={
                              fileList.length > 0 &&
                              fileList.length < 10 && (
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<PlusOutlined />}
                                  style={{
                                    padding: 0,
                                    height: "auto",
                                    fontSize: 12,
                                    fontWeight: 600,
                                  }}
                                  onClick={() => {
                                    const input = document.querySelector(
                                      '.wizard-upload-wrapper input[type="file"]',
                                    ) as HTMLInputElement;
                                    if (input) input.click();
                                  }}
                                >
                                  Thêm tệp
                                </Button>
                              )
                            }
                          />
                          <Form.Item style={{ marginBottom: 0 }}>
                            <Upload.Dragger
                              accept={allowedDocAccept}
                              maxCount={10}
                              multiple
                              fileList={fileList}
                              onChange={({ fileList }) =>
                                setFileList(fileList.slice(0, 10))
                              }
                              itemRender={(originNode, file) => {
                                const savedZones = (
                                  file as UploadFile & {
                                    savedSignatureZones?: SignatureZone[];
                                  }
                                ).savedSignatureZones;
                                const zoneCount =
                                  pendingSignatureZones[file.name ?? ""]
                                    ?.length ??
                                  savedZones?.length ??
                                  0;
                                return renderPdfUploadListItem(
                                  originNode,
                                  file,
                                  {
                                    zoneCount,
                                    onDrawZones: uploadOnlyEdit
                                      ? undefined
                                      : openZoneEditorFromFileList,
                                  },
                                );
                              }}
                              beforeUpload={(file) => {
                                const unsafeErr = getUnsafeUploadFilenameError(file.name);
                                if (unsafeErr) {
                                  message.error(unsafeErr);
                                  return Upload.LIST_IGNORE;
                                }
                                const allowedExts = generalSettings?.allowedExts
                                  ? generalSettings.allowedExts
                                      .split(",")
                                      .map((s: string) =>
                                        s.trim().toLowerCase(),
                                      )
                                  : [".pdf"];
                                const ext =
                                  "." +
                                  String(file.name ?? "")
                                    .split(".")
                                    .pop()
                                    ?.toLowerCase();
                                if (
                                  ext !== ".pdf" ||
                                  !allowedExts.includes(".pdf")
                                ) {
                                  message.error(
                                    !allowedExts.includes(".pdf")
                                      ? "Định dạng .pdf không được cấu hình cho phép tải lên trong cài đặt chung của hệ thống"
                                      : "Chỉ chấp nhận tệp trình ký có định dạng .pdf",
                                  );
                                  return Upload.LIST_IGNORE;
                                }
                                return false;
                              }}
                              style={{
                                borderRadius: 12,
                                background: "#fcfcfc",
                                border: "1px dashed #d9d9d9",
                              }}
                            >
                              <p
                                className="ant-upload-drag-icon"
                                style={{ fontSize: 24, marginBottom: 8 }}
                              >
                                <PaperClipOutlined
                                  style={{ color: "var(--primary)" }}
                                />
                              </p>
                              <p
                                className="ant-upload-text"
                                style={{ fontSize: 13, fontWeight: 600 }}
                              >
                                Tải lên file PDF trình ký
                              </p>
                              <p
                                className="ant-upload-hint"
                                style={{ fontSize: 11, color: "#94a3b8" }}
                              >
                                Ít nhất 1 file .pdf (Tối đa 10 file)
                              </p>
                            </Upload.Dragger>
                          </Form.Item>
                        </div>
                      ),
                    },
                    uploadOnlyEdit
                      ? null
                      : {
                          key: "template",
                          label: (
                            <span style={{ fontSize: 13, fontWeight: 700 }}>
                              <FileWordOutlined /> Soạn thảo văn bản
                            </span>
                          ),
                          children: (
                            <div
                              className="onlyoffice-create-shell"
                              style={{ minWidth: 0, width: "100%" }}
                            >
                              <SectionHeader
                                color="#6366f1"
                                icon={<InfoCircleOutlined />}
                                title="Soạn thảo nội dung văn bản"
                                badge="Soạn thảo"
                                badgeColor="purple"
                                mb={12}
                                extra={
                                  <div
                                    style={{
                                      display: "flex",
                                      gap: 8,
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    <Upload
                                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                      maxCount={1}
                                      showUploadList={false}
                                      beforeUpload={uploadOfficeDraftDocx}
                                    >
                                      <Button
                                        size="small"
                                        icon={<FileWordOutlined />}
                                        loading={officeDraftLoading}
                                      >
                                        Tải DOCX lên
                                      </Button>
                                    </Upload>
                                    <Button
                                      size="small"
                                      icon={<SyncOutlined />}
                                      loading={officeDraftLoading}
                                      onClick={() => void loadOnlyOfficeDraft()}
                                    >
                                      Tải lại ONLYOFFICE
                                    </Button>
                                    <Button
                                      size="small"
                                      type="primary"
                                      icon={<SafetyCertificateOutlined />}
                                      loading={zoneEditorPreparing}
                                      onClick={() =>
                                        void openOfficeDraftSignatureZoneEditor()
                                      }
                                    >
                                      Vẽ vùng ký
                                    </Button>
                                  </div>
                                }
                              />

                              {!officeDraftConfig && !officeDraftLoading ? (
                                <div style={{ marginBottom: 12 }}>
                                  <Upload.Dragger
                                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                    maxCount={1}
                                    showUploadList={false}
                                    beforeUpload={uploadOfficeDraftDocx}
                                    style={{
                                      borderRadius: 12,
                                      background: "#f8fafc",
                                      border: "1px dashed #cbd5e1",
                                      padding: "10px 16px",
                                    }}
                                  >
                                    <p
                                      className="ant-upload-drag-icon"
                                      style={{ fontSize: 24, marginBottom: 8 }}
                                    >
                                      <FileWordOutlined
                                        style={{ color: "#6366f1" }}
                                      />
                                    </p>
                                    <p
                                      className="ant-upload-text"
                                      style={{ fontSize: 13, fontWeight: 700 }}
                                    >
                                      Tải file DOCX lên để soạn bằng ONLYOFFICE
                                    </p>
                                    <p
                                      className="ant-upload-hint"
                                      style={{ fontSize: 12, color: "#64748b" }}
                                    >
                                      File tải lên sẽ thay bản nháp đang chỉnh
                                      sửa và có thể dùng để vẽ vùng ký.
                                    </p>
                                  </Upload.Dragger>
                                </div>
                              ) : null}

                              <Spin
                                spinning={officeDraftLoading}
                                tip="Đang mở ONLYOFFICE..."
                              >
                                <OnlyOfficeEditorFrame
                                  onlyOffice={officeDraftConfig}
                                  emptyText="Văn bản này chưa có file DOCX hoặc biểu mẫu DOCX ONLYOFFICE."
                                />
                              </Spin>
                            </div>
                          ),
                        },
                  ].filter(
                    (item): item is NonNullable<typeof item> => item != null,
                  )}
                />
              </div>

              {!uploadOnlyEdit && (
                <div
                  className="doc-workflow-step-grid"
                  style={{
                    display: currentStep === 2 ? "grid" : "none",
                    gridTemplateColumns: isMobile ? "1fr" : "360px 1fr",
                    gap: 20,
                    alignItems: "stretch",
                    animation: "fadeIn 0.3s ease-in-out",
                  }}
                >
                  <div className="content-card workflow-picker-card">
                    <SectionHeader
                      color="#10b981"
                      icon={<ApartmentOutlined />}
                      title={`Chọn quy trình (${filteredWorkflows.length})`}
                      badge="Bước 3"
                      badgeColor="green"
                      mb={12}
                    />

                    <Input
                      allowClear
                      size="large"
                      prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
                      placeholder="Tìm theo tên hoặc mã quy trình..."
                      value={workflowSearch}
                      onChange={(e) => setWorkflowSearch(e.target.value)}
                      className="workflow-picker-search"
                    />

                    <Form.Item
                      name="workflow"
                      rules={[
                        { required: true, message: "Vui lòng chọn quy trình" },
                      ]}
                      style={{ marginBottom: 0, flex: 1, minHeight: 0 }}
                    >
                      <Radio.Group
                        className="workflow-picker-radio-group"
                        onChange={(e: any) => {
                          setSelectedWf(e.target.value);
                          setWorkflowSelectionSource("manual");
                          setStepInitialSignOverrides({});
                        }}
                      >
                        <Spin spinning={loadingOpts} size="small">
                          <div className="workflow-picker-list">
                            {filteredWorkflows.length === 0 && !loadingOpts && (
                              <div className="workflow-picker-empty">
                                Không có quy trình phù hợp với vai trò của bạn
                              </div>
                            )}
                            {filteredWorkflows.length > 0 &&
                              searchableWorkflows.length === 0 &&
                              !loadingOpts && (
                                <div className="workflow-picker-empty">
                                  Không tìm thấy quy trình khớp “
                                  {workflowSearch.trim()}”
                                </div>
                              )}
                            {searchableWorkflows.map((wf, idx) => {
                              const color =
                                WORKFLOW_COLORS[idx % WORKFLOW_COLORS.length];
                              const selected = selectedWf === wf.id;
                              return (
                                <Radio
                                  key={wf.id}
                                  value={wf.id}
                                  className={`workflow-picker-item${selected ? " is-selected" : ""}`}
                                  style={
                                    {
                                      ["--wf-accent" as string]: color,
                                    } as React.CSSProperties
                                  }
                                >
                                  <div className="workflow-picker-item-body">
                                    <div className="workflow-picker-item-name">
                                      {wf.name}
                                    </div>
                                    <div className="workflow-picker-item-meta">
                                      {wf.code ? (
                                        <span className="workflow-picker-item-code">
                                          {wf.code}
                                        </span>
                                      ) : null}
                                      <span>
                                        {wf.WorkflowSteps?.length ?? 0} bước xử
                                        lý
                                      </span>
                                    </div>
                                  </div>
                                </Radio>
                              );
                            })}
                          </div>
                        </Spin>
                      </Radio.Group>
                    </Form.Item>
                  </div>

                  <div className="content-card workflow-detail-card">
                    <SectionHeader
                      color="var(--primary)"
                      icon={<ApartmentOutlined />}
                      title="Chi tiết luồng trình ký"
                      badge="Trực quan"
                      badgeColor="blue"
                      mb={16}
                    />

                    {wfData ? (
                      <div className="workflow-detail-scroll">
                        {canEditWorkflow ? (
                          <>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                marginBottom: 12,
                                flexWrap: "wrap",
                              }}
                            >
                              {workflowTemplateDirty ? (
                                <Tag color="warning">
                                  Chỉnh sửa riêng VB này — trình ký tạo luồng
                                  mới; 「Lưu luồng」cập nhật mẫu chung
                                </Tag>
                              ) : (
                                <span />
                              )}
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <Button
                                  type="default"
                                  icon={<PlusOutlined />}
                                  onClick={openAddWorkflowStep}
                                >
                                  Thêm bước
                                </Button>
                                <Button
                                  type="primary"
                                  icon={<SaveOutlined />}
                                  loading={savingWorkflowTemplate}
                                  disabled={
                                    !workflowTemplateDirty ||
                                    savingWorkflowTemplate
                                  }
                                  onClick={handleSaveWorkflowTemplate}
                                >
                                  Lưu luồng trình ký
                                </Button>
                              </div>
                            </div>
                            <WorkflowStepsInlineEditor
                              showAddButton={false}
                              steps={flowEditSteps}
                              onChange={handleFlowStepsChange}
                              externalStepEditor
                              onEditStep={openEditWorkflowStep}
                              onAddStep={openAddWorkflowStep}
                              onInitialSignOnlyChange={(stepId, checked) => {
                                setStepInitialSignOverrides((prev) => ({
                                  ...prev,
                                  [stepId]: checked,
                                }));
                                setFlowEditSteps((prev) =>
                                  prev.map((s) => {
                                    if (s.id !== stepId) return s;
                                    const conditions = {
                                      ...((s.conditions as Record<
                                        string,
                                        unknown
                                      >) ?? {}),
                                    };
                                    if (checked) {
                                      conditions.initialSignOnly = true;
                                    } else {
                                      delete conditions.initialSignOnly;
                                    }
                                    return {
                                      ...s,
                                      initialSignOnly: checked,
                                      conditions,
                                    };
                                  }),
                                );
                              }}
                              initialSignOverrides={stepInitialSignOverrides}
                              resolveAssigneeDisplayLabel={(step) =>
                                getAssigneeLabel(
                                  step.assigneeType,
                                  step.assigneeId,
                                  Number(step.id),
                                  step.order,
                                  step.action,
                                )
                              }
                              renderAfterStep={(flowStep) => {
                                if (!wfData) return null;
                                const existing = sortedWfSteps.find(
                                  (s) => String(s.id) === flowStep.id,
                                );
                                const stepView = flowStepToWorkflowStepView(
                                  flowStep,
                                  wfData.id,
                                  existing,
                                );
                                const sortedViews = [...flowEditSteps]
                                  .sort((a, b) => a.order - b.order)
                                  .map((fs) => {
                                    const existingStep = sortedWfSteps.find(
                                      (s) => String(s.id) === fs.id,
                                    );
                                    return flowStepToWorkflowStepView(
                                      fs,
                                      wfData.id,
                                      existingStep,
                                    );
                                  });
                                const displayOrder =
                                  [...flowEditSteps]
                                    .sort((a, b) => a.order - b.order)
                                    .findIndex((s) => s.id === flowStep.id) + 1;
                                return renderWorkflowStepAssigneeExtras(
                                  stepView,
                                  sortedViews,
                                  displayOrder > 0 ? displayOrder : undefined,
                                );
                              }}
                              roles={roles}
                              departments={departments}
                              users={users}
                              positions={positions}
                              maxHeight="none"
                            />
                            <WorkflowStepDesignModal
                              open={stepModal}
                              onClose={() => setStepModal(false)}
                              steps={flowEditSteps}
                              editingStep={editingStep}
                              onStepsChange={handleFlowStepsChange}
                              roles={roles}
                              departments={departments}
                              users={users}
                              positions={positions}
                              crmCustomers={crmCustomers}
                              isMobile={isMobile || isTablet}
                            />
                          </>
                        ) : (
                          <>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "center",
                                marginBottom: 16,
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

                            {wfData.WorkflowSteps.sort(
                              (a, b) => a.stepOrder - b.stepOrder,
                            ).map((step, idx, arr) => {
                              const stepIsInitialSign =
                                stepInitialSignOverrides[String(step.id)] ??
                                isWorkflowStepInitialSignOnly(step);
                              const actionKey = stepIsInitialSign
                                ? "initial_sign"
                                : step.actionType;
                              const cfg =
                                ACTION_CFG[actionKey] || ACTION_CFG.review;
                              const assigneeLabel = getAssigneeLabel(
                                step.assigneeType,
                                step.assigneeId,
                                step.id,
                                step.stepOrder,
                                step.actionType,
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
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 12,
                                      borderRadius: 14,
                                      padding: "12px 16px",
                                      border: `2px solid ${cfg.border}`,
                                      background: cfg.bg,
                                      marginBottom: 4,
                                      transform: "scale(1)",
                                      transition: "transform 0.2s",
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
                                    <div style={{ flex: 1 }}>
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 8,
                                          marginBottom: 2,
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontWeight: 800,
                                            color: "#0f172a",
                                            fontSize: 14,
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
                                          }}
                                        >
                                          {cfg.icon}{" "}
                                          {STEP_ACTION_LABEL[actionKey] ??
                                            step.actionType}
                                        </Tag>
                                        {hasSubs && (
                                          <Tag
                                            icon={<TeamOutlined />}
                                            color="processing"
                                            style={{ fontSize: 10 }}
                                          >
                                            {subs.length} người ký
                                          </Tag>
                                        )}
                                        {hasSendBack && (
                                          <Tag
                                            icon={<SyncOutlined spin={false} />}
                                            color="warning"
                                            style={{ fontSize: 10 }}
                                          >
                                            Gửi lại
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
                                          <span style={{ fontSize: 13 }}>
                                            👤
                                          </span>{" "}
                                          {assigneeLabel}
                                        </span>
                                        <span>
                                          ⏱{" "}
                                          {step.deadlineHours
                                            ? `${step.deadlineHours} giờ`
                                            : "Không giới hạn"}
                                        </span>
                                      </div>

                                      {canConfigureInitialSignForAction(
                                        step.actionType,
                                      ) && (
                                        <div style={{ marginTop: 8 }}>
                                          <Tooltip title="Người nhận chỉ thấy giao diện ký nháy (ảnh), không ký số CA">
                                            <Checkbox
                                              checked={
                                                stepInitialSignOverrides[
                                                  String(step.id)
                                                ] ??
                                                isWorkflowStepInitialSignOnly(
                                                  step,
                                                )
                                              }
                                              onChange={(e) =>
                                                setStepInitialSignOverrides(
                                                  (prev) => ({
                                                    ...prev,
                                                    [String(step.id)]:
                                                      e.target.checked,
                                                  }),
                                                )
                                              }
                                              style={{ fontSize: 12 }}
                                            >
                                              Ký nháy
                                            </Checkbox>
                                          </Tooltip>
                                        </div>
                                      )}

                                      {/* Sequential signers mini display if exists */}
                                      {hasSubs && (
                                        <div
                                          style={{
                                            marginTop: 8,
                                            paddingTop: 8,
                                            borderTop: `1px dashed ${cfg.border}`,
                                            display: "flex",
                                            flexWrap: "wrap",
                                            gap: 4,
                                          }}
                                        >
                                          {subs
                                            .sort(
                                              (a, b) =>
                                                a.signOrder - b.signOrder,
                                            )
                                            .map((sa, si) => (
                                              <Tag
                                                key={si}
                                                style={{
                                                  fontSize: 10,
                                                  margin: 0,
                                                  padding: "0 4px",
                                                  background: "#fff",
                                                }}
                                              >
                                                {sa.signOrder}.{" "}
                                                {getAssigneeLabel(
                                                  sa.assigneeType || "",
                                                  sa.assigneeId,
                                                  step.id,
                                                  step.stepOrder,
                                                  step.actionType,
                                                )}
                                              </Tag>
                                            ))}
                                        </div>
                                      )}

                                      {/* Send back target mini info */}
                                      {hasSendBack && sendBackTarget && (
                                        <div
                                          style={{
                                            marginTop: 4,
                                            fontSize: 10,
                                            color: "#d97706",
                                            fontWeight: 600,
                                          }}
                                        >
                                          ↩ Có thể gửi lại → Bước{" "}
                                          {sendBackTarget.stepOrder}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {renderWorkflowStepAssigneeExtras(step, arr)}

                                  {/* Legacy inline picker is kept disabled; DocumentCreatePage and EditPage now share WorkflowStepAssigneeExtras. */}
                                  {false &&
                                    shouldShowLeaderPickerForStep(step) && (
                                      <div
                                        style={{
                                          marginTop: 10,
                                          padding: "12px 14px",
                                          background: "#f8fafc",
                                          borderRadius: 12,
                                          border: "1px solid #e2e8f0",
                                        }}
                                      >
                                        <div
                                          style={{
                                            fontWeight: 700,
                                            fontSize: 12,
                                            color: "#475569",
                                            marginBottom: 8,
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 8,
                                          }}
                                        >
                                          <TeamOutlined
                                            style={{ color: "var(--primary)" }}
                                          />
                                          Chọn lãnh đạo phê duyệt (bước{" "}
                                          {step.stepOrder})
                                        </div>

                                        {step.assigneeType === "role" &&
                                        directorRoleId != null &&
                                        Number(step.assigneeId) ===
                                          directorRoleId ? (
                                          (() => {
                                            const stepKey = String(step.id);
                                            const selectedUid =
                                              specificAssignees[stepKey];
                                            const tgdUsers =
                                              getLeadershipCandidates("tgd");
                                            const ptgdUsers =
                                              getLeadershipCandidates("ptgd");
                                            const blockHeadUsers =
                                              getLeadershipCandidates(
                                                "block_head",
                                              );
                                            const missingUser =
                                              selectedUid &&
                                              ![
                                                ...tgdUsers,
                                                ...ptgdUsers,
                                                ...blockHeadUsers,
                                              ].find(
                                                (u) =>
                                                  String(u.id) ===
                                                    String(selectedUid) ||
                                                  String(u.username) ===
                                                    String(selectedUid),
                                              )
                                                ? {
                                                    id: selectedUid,
                                                    fullName: "Người dùng cũ",
                                                  }
                                                : null;

                                            return (
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 8,
                                                }}
                                              >
                                                <div
                                                  style={{
                                                    fontWeight: 700,
                                                    fontSize: 12,
                                                    color: "#64748b",
                                                    marginTop: -2,
                                                  }}
                                                >
                                                  Chọn lãnh đạo (TGD / PTGD /
                                                  Trưởng khối)
                                                </div>

                                                <Select
                                                  placeholder="Chọn lãnh đạo phê duyệt"
                                                  style={{ width: "100%" }}
                                                  onChange={(val) =>
                                                    setSpecificAssignees(
                                                      (prev) => ({
                                                        ...prev,
                                                        [stepKey]: val,
                                                      }),
                                                    )
                                                  }
                                                  value={selectedUid}
                                                  showSearch
                                                  optionFilterProp="children"
                                                >
                                                  {missingUser ? (
                                                    <Select.OptGroup label="Hiện tại">
                                                      <Option
                                                        key={`ext-${missingUser!.id}`}
                                                        value={missingUser!.id}
                                                      >
                                                        {missingUser!.fullName}{" "}
                                                        (Đã gán)
                                                      </Option>
                                                    </Select.OptGroup>
                                                  ) : null}
                                                  <Select.OptGroup label="Tổng Giám đốc (TGD)">
                                                    {tgdUsers.map((u) => (
                                                      <Option
                                                        key={`tgd-${u.id}`}
                                                        value={u.id}
                                                      >
                                                        {u.fullName} -{" "}
                                                        {departments.find(
                                                          (d) =>
                                                            d.managerId ===
                                                              u.id &&
                                                            d.code ===
                                                              "DEPT_TGD",
                                                        )?.name ||
                                                          "Tổng Giám đốc"}
                                                      </Option>
                                                    ))}
                                                  </Select.OptGroup>
                                                  <Select.OptGroup label="Phó Tổng Giám đốc (PTGD)">
                                                    {ptgdUsers.map((u) => (
                                                      <Option
                                                        key={`ptgd-${u.id}`}
                                                        value={u.id}
                                                      >
                                                        {u.fullName} -{" "}
                                                        {departments.find(
                                                          (d) =>
                                                            d.managerId ===
                                                              u.id &&
                                                            d.code?.startsWith(
                                                              "DEPT_PTGD",
                                                            ),
                                                        )?.name ||
                                                          "Phó Tổng Giám đốc"}
                                                      </Option>
                                                    ))}
                                                  </Select.OptGroup>
                                                  <Select.OptGroup label="Trưởng khối">
                                                    {blockHeadUsers.map((u) => (
                                                      <Option
                                                        key={`block-${u.id}`}
                                                        value={u.id}
                                                      >
                                                        {u.fullName} -{" "}
                                                        {departments.find(
                                                          (d) =>
                                                            d.type ===
                                                              "block" &&
                                                            d.managerId ===
                                                              u.id,
                                                        )?.name ||
                                                          "Trưởng khối"}
                                                      </Option>
                                                    ))}
                                                  </Select.OptGroup>
                                                </Select>
                                              </div>
                                            );
                                          })()
                                        ) : step.assigneeType === "ptgd" ? (
                                          <Select
                                            placeholder="Chọn Phó Tổng Giám đốc (PTGD)"
                                            style={{ width: "100%" }}
                                            onChange={(val) =>
                                              setSpecificAssignees((prev) => ({
                                                ...prev,
                                                [String(step.id)]: val,
                                              }))
                                            }
                                            value={
                                              specificAssignees[String(step.id)]
                                            }
                                          >
                                            {getLeadershipCandidates(
                                              "ptgd",
                                            ).map((u) => (
                                              <Option
                                                key={`ptgd-${u.id}`}
                                                value={u.id}
                                              >
                                                {u.fullName} -{" "}
                                                {departments.find(
                                                  (d) =>
                                                    String(
                                                      d.managerId ?? "",
                                                    ) === String(u.id) &&
                                                    d.code?.startsWith(
                                                      "DEPT_PTGD",
                                                    ),
                                                )?.name || "Phó Tổng Giám đốc"}
                                              </Option>
                                            ))}
                                          </Select>
                                        ) : step.assigneeType === "tgd" ? (
                                          <Select
                                            placeholder="Chọn Tổng Giám đốc (TGD)"
                                            style={{ width: "100%" }}
                                            onChange={(val) =>
                                              setSpecificAssignees((prev) => ({
                                                ...prev,
                                                [String(step.id)]: val,
                                              }))
                                            }
                                            value={
                                              specificAssignees[String(step.id)]
                                            }
                                          >
                                            {getLeadershipCandidates("tgd").map(
                                              (u) => (
                                                <Option
                                                  key={`tgd-${u.id}`}
                                                  value={u.id}
                                                >
                                                  {u.fullName} -{" "}
                                                  {departments.find(
                                                    (d) =>
                                                      String(
                                                        d.managerId ?? "",
                                                      ) === String(u.id) &&
                                                      d.code === "DEPT_TGD",
                                                  )?.name || "Tổng Giám đốc"}
                                                </Option>
                                              ),
                                            )}
                                          </Select>
                                        ) : step.assigneeType ===
                                          "block_head" ? (
                                          <Select
                                            placeholder="Chọn Trưởng khối"
                                            style={{ width: "100%" }}
                                            onChange={(val) =>
                                              setSpecificAssignees((prev) => ({
                                                ...prev,
                                                [String(step.id)]: val,
                                              }))
                                            }
                                            value={
                                              specificAssignees[String(step.id)]
                                            }
                                          >
                                            {getLeadershipCandidates(
                                              "block_head",
                                            ).map((u) => (
                                              <Option
                                                key={`block-${u.id}`}
                                                value={u.id}
                                              >
                                                {u.fullName} -{" "}
                                                {departments.find(
                                                  (d) =>
                                                    d.type === "block" &&
                                                    String(
                                                      d.managerId ?? "",
                                                    ) === String(u.id),
                                                )?.name || "—"}
                                              </Option>
                                            ))}
                                          </Select>
                                        ) : step.assigneeType === "position" &&
                                          step.assigneeId ? (
                                          (() => {
                                            const positionId = Number(
                                              step.assigneeId,
                                            );
                                            const position =
                                              findPositionByAssigneeId(
                                                positions,
                                                step.assigneeId,
                                              );
                                            const candidates =
                                              findUsersByPositionIdForAction(
                                                users,
                                                step.assigneeId,
                                                step.actionType,
                                                positions,
                                              );
                                            const stepKey = String(step.id);
                                            return (
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 8,
                                                }}
                                              >
                                                <div
                                                  style={{
                                                    fontWeight: 700,
                                                    fontSize: 12,
                                                    color: "#64748b",
                                                  }}
                                                >
                                                  Chức danh:{" "}
                                                  {formatPositionLabel(
                                                    position,
                                                    positionId,
                                                  )}
                                                </div>
                                                <Select
                                                  placeholder="Chọn người theo chức danh"
                                                  style={{ width: "100%" }}
                                                  onChange={(val) =>
                                                    setSpecificAssignees(
                                                      (prev) => ({
                                                        ...prev,
                                                        [stepKey]: val,
                                                      }),
                                                    )
                                                  }
                                                  value={
                                                    specificAssignees[stepKey]
                                                  }
                                                  showSearch
                                                  optionFilterProp="children"
                                                  notFoundContent="Chưa có nhân viên active với chức danh này và đủ quyền xử lý bước"
                                                >
                                                  {candidates.map((u) => (
                                                    <Option
                                                      key={`pos-${u.id}`}
                                                      value={u.id}
                                                    >
                                                      {u.fullName}
                                                      {u.Department?.name
                                                        ? ` — ${u.Department.name}`
                                                        : ""}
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
                                              fontSize: 12,
                                            }}
                                          >
                                            —
                                          </div>
                                        )}
                                      </div>
                                    )}

                                  {idx < arr.length - 1 && (
                                    <div
                                      style={{
                                        display: "flex",
                                        justifyContent: "center",
                                        padding: "6px 0",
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
                                            height: 16,
                                            background: "#cbd5e1",
                                          }}
                                        />
                                        <div
                                          style={{
                                            width: 0,
                                            height: 0,
                                            borderLeft: "6px solid transparent",
                                            borderRight:
                                              "6px solid transparent",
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
                                        marginTop: 12,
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
                          </>
                        )}
                      </div>
                    ) : (
                      <div
                        style={{
                          height: 300,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexDirection: "column",
                          gap: 16,
                          color: "var(--gray-400)",
                        }}
                      >
                        <ApartmentOutlined
                          style={{ fontSize: 48, opacity: 0.3 }}
                        />
                        <p>Vui lòng chọn quy trình để xem chi tiết</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="content-card" style={{ padding: 20 }}>
                <div
                  style={{
                    fontWeight: 700,
                    color: "var(--gray-700)",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  <UserOutlined style={{ marginRight: 6, color: "#94a3b8" }} />
                  {"Người tạo văn bản"}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 9,
                    fontSize: 13,
                  }}
                >
                  {[
                    {
                      label: "Họ và tên:",
                      value: docCreatorUser?.fullName ?? user?.fullName,
                    },
                    {
                      label: "Phòng ban:",
                      value:
                        docCreatorUser?.Department?.name ??
                        user?.departmentName,
                    },
                    {
                      label: "Chức vụ:",
                      value:
                        docCreatorUser?.Position?.name ?? user?.positionName,
                    },
                    {
                      label: "Ngày tạo:",
                      value: new Date().toLocaleDateString("vi-VN"),
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      style={{
                        display: "flex",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          color: "var(--gray-400)",
                          minWidth: 90,
                          flexShrink: 0,
                        }}
                      >
                        {item.label}
                      </span>
                      <span
                        style={{
                          fontWeight: 600,
                          color: "var(--gray-800)",
                          wordBreak: "break-word",
                        }}
                      >
                        {item.value || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="doc-tips-box"
                style={{ borderRadius: 12, padding: "16px 18px" }}
              >
                <div
                  className="doc-tips-title"
                  style={{ fontWeight: 700, marginBottom: 8, fontSize: 13 }}
                >
                  {"📌 Lưu ý khi soạn thảo:"}
                </div>
                <ul
                  className="doc-tips-list"
                  style={{
                    margin: 0,
                    paddingLeft: 0,
                    listStyle: "none",
                    fontSize: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <li>
                    • File trình ký dạng PDF đã được chèn ảnh chữ ký nháy.
                  </li>
                  <li>
                    • Nội dung văn bản rõ ràng, súc tích và tuân thủ thể thức
                    của Bateco.
                  </li>
                  <li>• Kiểm tra kỹ lưỡng các Phụ lục, bảng biểu liên quan.</li>
                  <li>
                    • Trường hợp trình ký Hợp đồng kinh tế vượt thẩm quyền Lãnh
                    đạo chi nhánh, người soạn thảo có trách nhiệm trình Ban TGĐ,
                    HĐQT.
                  </li>
                </ul>
                {effectiveReceiverAlert && (
                  <div
                    style={{
                      marginTop: 12,
                      background: "#fffbeb",
                      border: "1px solid #f59e0b55",
                      padding: "10px 12px",
                      borderRadius: 12,
                      color: "#b45309",
                      fontSize: 11,
                      fontWeight: 700,
                      lineHeight: 1.35,
                    }}
                  >
                    {effectiveReceiverAlert}
                  </div>
                )}
              </div>
            </div>
          </div>
        </Form>

        <div className="wizard-footer-sticky">
          <div>
            <Button
              size="middle"
              icon={<LeftOutlined />}
              disabled={currentStep === 0}
              onClick={() => setCurrentStep(currentStep - 1)}
              block={isMobile}
              style={{ borderRadius: 6, fontSize: 13 }}
            >
              {previousStepTitle
                ? `Quay lại: ${previousStepTitle}`
                : "Quay lại"}
            </Button>
          </div>
          <div
            style={{
              display: "flex",
              gap: 8,
              width: isMobile ? "100%" : "auto",
            }}
          >
            {!(uploadOnlyEdit && currentStep === lastStepIndex) && (
              <Button
                size="middle"
                icon={<SaveOutlined />}
                loading={saving}
                onClick={handleSaveDraft}
                block={isMobile}
                style={{ borderRadius: 6, fontSize: 13 }}
              >
                {uploadOnlyEdit ? "Lưu văn bản" : "Lưu nháp"}
              </Button>
            )}
            {currentStep < lastStepIndex ? (
              <Button
                type="primary"
                size="middle"
                onClick={async () => {
                  if (currentStep === 0) {
                    try {
                      await form.validateFields(["title", "docType"]);
                      setCurrentStep(1);
                      scrollToAnchor(uploadRef.current ?? stepTopRef.current);
                    } catch (e) {
                      message.error("Vui lòng điền đủ thông tin bắt buộc");
                    }
                  } else if (currentStep === 1) {
                    if (contentTab === "pdf") {
                      const hasPdf = fileList.some((f) =>
                        (f.name || f.fileName)?.toLowerCase().endsWith(".pdf"),
                      );
                      if (!hasPdf) {
                        message.warning(
                          uploadOnlyEdit
                            ? "Vui lòng tải lên ít nhất 1 file PDF để lưu văn bản."
                            : "Vui lòng tải lên ít nhất 1 file PDF để có thể sang bước chọn luồng ký.",
                        );
                        return;
                      }
                    } else if (!officeDraftKey) {
                      message.warning(
                        "ONLYOFFICE chưa tạo xong file nháp. Bấm Tải lại ONLYOFFICE rồi thử lại.",
                      );
                      return;
                    }
                    setCurrentStep(Math.min(2, lastStepIndex));
                    scrollToAnchor(stepTopRef.current);
                  } else {
                    setCurrentStep(lastStepIndex);
                    scrollToAnchor(stepTopRef.current);
                  }
                }}
                block={isMobile}
                style={{ borderRadius: 6, padding: "0 24px", fontWeight: 600 }}
              >
                {nextStepTitle ? `Tiếp theo: ${nextStepTitle}` : "Tiếp theo"}{" "}
                <RightOutlined />
              </Button>
            ) : (
              <Button
                type="primary"
                size="middle"
                icon={uploadOnlyEdit ? <SaveOutlined /> : <SendOutlined />}
                loading={uploadOnlyEdit ? saving : submitting}
                onClick={uploadOnlyEdit ? handleSaveDraft : handleSubmit}
                block={isMobile}
                style={{
                  background: "var(--primary-gradient)",
                  border: "none",
                  borderRadius: 6,
                  padding: "0 24px",
                  fontWeight: 700,
                }}
              >
                {uploadOnlyEdit ? "Lưu văn bản" : "Trình ký"}
              </Button>
            )}
          </div>
        </div>

        <Modal
          title="Vẽ vùng ký trên PDF"
          open={zoneEditorOpen}
          onCancel={closeZoneEditorModal}
          width="90vw"
          style={{ top: 20, maxWidth: 1200 }}
          footer={null}
          bodyStyle={{
            padding: 0,
            height: "calc(100vh - 140px)",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {selectedAttachmentUrl && selectedFileName ? (
            <PDFZoneEditor
              key={`${selectedFileName}-${zoneEditorAttachmentId ?? "new"}`}
              pdfUrl={selectedAttachmentUrl}
              initialZones={zoneEditorInitialZones}
              initialSignOnly={zoneEditorInitialSignOnly}
              onSaveZones={async (zones) => {
                try {
                  if (zoneEditorAttachmentId) {
                    await documentService.saveAttachmentSignatureZones(
                      Number(id),
                      zoneEditorAttachmentId,
                      zones,
                    );
                    setFileList((prev) =>
                      prev.map((f) =>
                        f.uid === String(zoneEditorAttachmentId)
                          ? { ...f, savedSignatureZones: zones }
                          : f,
                      ),
                    );
                  } else if (selectedFileName) {
                    setPendingSignatureZones((prev) => ({
                      ...prev,
                      [selectedFileName]: zones,
                    }));
                  }
                  messageApi.success(`✓ Đã lưu ${zones.length} vùng ký`);
                  closeZoneEditorModal();
                } catch {
                  messageApi.error("Lỗi khi lưu vùng ký");
                }
              }}
              onClose={closeZoneEditorModal}
            />
          ) : null}
        </Modal>
      </Spin>
    </div>
  );
};

export default DocumentEditPage;
