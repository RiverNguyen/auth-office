import React, { useState, useEffect, useMemo, useRef } from "react";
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
  Space,
  Checkbox,
} from "antd";
import { Modal } from "antd";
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
  EditOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import WorkflowStepsInlineEditor from "@/components/workflows/WorkflowStepsInlineEditor";
import WorkflowStepDesignModal from "@/components/workflows/WorkflowStepDesignModal";
import WorkflowStepAssigneeExtras from "@/components/documents/WorkflowStepAssigneeExtras";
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
import documentTypeService, {
  DocumentType,
} from "@/services/documentTypeService";
import workflowService, {
  Workflow,
  WorkflowStep,
} from "@/services/workflowService";
import documentService, {
  type CreateDocumentPayload,
} from "@/services/documentService";
import departmentService, {
  type BravoDeptTreeNode,
  Department,
} from "@/services/departmentService";
import positionService, { Position } from "@/services/positionService";
import roleService, { Role } from "@/services/roleService";
import userService, { BackendUser } from "@/services/userService";
import customerService, { Customer } from "@/services/customerService";
import { resolveDocumentSubmitter } from "@/utils/workflowRoleHierarchy";
import {
  findDepartmentHeadUser,
  formatNearestParentBravoDepartmentName,
  formatNearestParentDepartmentName,
  resolveUserLocalDepartment,
  userBelongsToDepartment,
} from "@/utils/userDepartment";
import { isBravoDepartmentWithinWorkflowScope } from "@/utils/bravoDepartment";
import { isSubmitterDuplicateWorkflowStep } from "@/utils/workflowSubmitterSteps";
import { mergePositionCatalog } from "@/utils/positionCatalog";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import PDFZoneEditor, {
  SignatureZone,
} from "@/components/pdf-signing/PDFZoneEditor";
import { renderPdfUploadListItem } from "@/components/pdf-signing/renderPdfUploadListItem";
import type { UploadFile } from "antd/es/upload/interface";
import { OnlyOfficeEditorFrame } from "@/components/editor/OnlyOfficeEditorModal";
import type { OnlyOfficeTemplateConfig } from "@/services/onlyOfficeTemplateService";
import settingsService from "@/services/settingsService";
import dayjs from "dayjs";
import {
  buildStepInitialSignOverridesPayload,
  canConfigureInitialSignForAction,
  isWorkflowStepInitialSignOnly,
} from "@/utils/workflowStepSigning";
import {
  getApiErrorMessage,
  showErrorNotification,
  showInfoNotification,
  showSuccessNotification,
  workflowSaveErrorHint,
} from "@/utils/notificationUtils";

const { Option } = Select;

const WORKFLOW_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444"];
const URGENCY_MAP: Record<string, string> = {
  normal: "thuong",
  urgent: "khan",
  express: "hoa_toc",
};
const SECURITY_MAP: Record<string, string> = {
  public: "cong_khai",
  secret: "mat",
  top_secret: "toi_mat",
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

const DocumentCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const uploadOnly = location.pathname === "/documents/upload";
  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();
  const canEditWorkflow = hasPermission("WORKFLOW_MANAGE");
  const [form] = Form.useForm();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isNarrowMobile = useMediaQuery("(max-width: 480px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const [messageApi, contextHolder] = message.useMessage();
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
  const watchedUploadAudience = Form.useWatch("uploadAudience", form);
  const watchedReceiverAudience = Form.useWatch("receiverAudience", form);
  const watchedViewerAudience = Form.useWatch("viewerAudience", form);
  const watchedSecurity = Form.useWatch("security", form);
  const requiresDesignatedAudience =
    watchedSecurity === "secret" || watchedSecurity === "top_secret";
  const [currentStep, setCurrentStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [receiverInlineAlert, setReceiverInlineAlert] = useState<string | null>(
    null,
  );
  const [selectedWf, setSelectedWf] = useState<number | null>(null);
  const [workflowSearch, setWorkflowSearch] = useState("");
  const [workflowSelectionSource, setWorkflowSelectionSource] = useState<
    "none" | "auto" | "manual"
  >("none");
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
  const [contentTab, setContentTab] = useState<"pdf" | "template">("template");
  const [officeDraftKey, setOfficeDraftKey] = useState<string | null>(null);
  const [officeDraftConfig, setOfficeDraftConfig] =
    useState<OnlyOfficeTemplateConfig | null>(null);

  useEffect(() => {
    if (uploadOnly) {
      setContentTab("pdf");
      const security = form.getFieldValue("security");
      const restricted =
        security === "secret" || security === "top_secret";
      form.setFieldValue("uploadAudience", restricted ? "custom" : "public");
    } else {
      const security = form.getFieldValue("security");
      const restricted =
        security === "secret" || security === "top_secret";
      form.setFieldValue(
        "receiverAudience",
        form.getFieldValue("receiverAudience") ??
          (restricted ? "custom" : "public"),
      );
    }
  }, [form, uploadOnly]);

  useEffect(() => {
    if (!requiresDesignatedAudience) return;
    form.setFieldsValue({
      ...(uploadOnly
        ? { uploadAudience: "custom" }
        : { receiverAudience: "custom" }),
      viewerAudience: "custom",
    });
  }, [form, uploadOnly, requiresDesignatedAudience]);

  useEffect(() => {
    if (uploadOnly) return;
    if (watchedReceiverAudience === "public") {
      form.setFieldsValue({
        receiverBravoDepartmentId: undefined,
        receiverBravoDepartmentIds: [],
        receiverDepartmentId: undefined,
        uploadRecipientUserIds: [],
      });
    }
  }, [form, uploadOnly, watchedReceiverAudience]);

  useEffect(() => {
    if (uploadOnly && watchedUploadAudience === "public") {
      form.setFieldsValue({
        receiverBravoDepartmentId: undefined,
        receiverBravoDepartmentIds: [],
        receiverDepartmentId: undefined,
        uploadRecipientUserIds: [],
      });
    }
  }, [form, uploadOnly, watchedUploadAudience]);

  useEffect(() => {
    if (watchedViewerAudience === "public") {
      form.setFieldsValue({
        viewerBravoDepartmentIds: [],
        viewerUserIds: [],
      });
    }
  }, [form, watchedViewerAudience]);

  const [officeDraftLoading, setOfficeDraftLoading] = useState(false);
  const [showSuccessAnim, setShowSuccessAnim] = useState(false);
  const [successAnimTitle, setSuccessAnimTitle] = useState("");
  const [successAnimDesc, setSuccessAnimDesc] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [zoneEditorOpen, setZoneEditorOpen] = useState(false);
  const [selectedAttachmentUrl, setSelectedAttachmentUrl] = useState<
    string | null
  >(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [zoneEditorAttachmentId, setZoneEditorAttachmentId] = useState<
    number | null
  >(null);
  const [zoneEditorDocumentId, setZoneEditorDocumentId] = useState<
    number | null
  >(null);
  const [pendingSignatureZones, setPendingSignatureZones] = useState<
    Record<string, SignatureZone[]>
  >({});
  const [templateZoneDraftId, setTemplateZoneDraftId] = useState<number | null>(
    null,
  );
  const templateZoneDraftIdRef = useRef<number | null>(null);
  const ensuringZoneDraftRef = useRef<Promise<number | null> | null>(null);
  const [zoneEditorPreparing, setZoneEditorPreparing] = useState(false);
  const [zoneEditorInitialZones, setZoneEditorInitialZones] = useState<
    SignatureZone[]
  >([]);

  useEffect(() => {
    templateZoneDraftIdRef.current = templateZoneDraftId;
  }, [templateZoneDraftId]);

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

  const closeZoneEditorModal = React.useCallback(() => {
    setZoneEditorOpen(false);
    setSelectedAttachmentUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSelectedFileName(null);
    setZoneEditorAttachmentId(null);
    setZoneEditorDocumentId(null);
    setZoneEditorInitialZones([]);
  }, []);

  const openZoneEditorWithPdfFile = React.useCallback(
    (file: File, fileName: string, initialZones: SignatureZone[] = []) => {
      setSelectedAttachmentUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setSelectedFileName(fileName);
      setZoneEditorAttachmentId(null);
      setZoneEditorDocumentId(null);
      setZoneEditorInitialZones(initialZones);
      setZoneEditorOpen(true);
    },
    [],
  );

  const openZoneEditorFromFileList = React.useCallback(
    (file: UploadFile) => {
      if (!file.originFileObj) {
        message.warning("Không mở được file này để vẽ vùng ký");
        return;
      }
      const fileName = file.name ?? (file.originFileObj as File).name;
      openZoneEditorWithPdfFile(
        file.originFileObj as File,
        fileName,
        pendingSignatureZones[fileName] ?? [],
      );
    },
    [openZoneEditorWithPdfFile, pendingSignatureZones],
  );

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

  /** Bước luồng đang chỉnh (gồm bước mới/thay đổi chưa lưu mẫu) — dùng cho dropdown chọn người cụ thể. */
  const assigneeExtraSteps = useMemo(() => {
    if (!wfData) return [];
    if (canEditWorkflow && flowEditSteps.length > 0) {
      return [...flowEditSteps]
        .sort((a, b) => a.order - b.order)
        .map((fs) => {
          const existing = sortedWfSteps.find((s) => String(s.id) === fs.id);
          return flowStepToWorkflowStepView(fs, wfData.id, existing);
        });
    }
    return sortedWfSteps;
  }, [wfData, canEditWorkflow, flowEditSteps, sortedWfSteps]);

  useEffect(() => {
    if (wfData?.WorkflowSteps?.length && canEditWorkflow) {
      setFlowEditSteps(mapWfStepsToFlowSteps(wfData.WorkflowSteps));
    } else {
      setFlowEditSteps([]);
    }
  }, [wfData?.id, canEditWorkflow]);

  const workflowTemplateDirty = useMemo(() => {
    if (!wfData?.WorkflowSteps?.length || !flowEditSteps.length) {
      return false;
    }
    const saved = buildWorkflowStepsPayload(
      mapWfStepsToFlowSteps(wfData.WorkflowSteps),
    );
    const draft = buildWorkflowStepsPayload(flowEditSteps);
    return JSON.stringify(saved) !== JSON.stringify(draft);
  }, [wfData?.WorkflowSteps, flowEditSteps]);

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

  /** Cập nhật mẫu luồng gốc — chỉ khi bấm 「Lưu luồng trình ký」. */
  const saveSourceWorkflowTemplate =
    React.useCallback(async (): Promise<boolean> => {
      if (!wfData || !canEditWorkflow || !workflowTemplateDirty) {
        return false;
      }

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
      } catch (err: unknown) {
        const msg = getApiErrorMessage(
          err,
          "Không thể lưu thay đổi luồng trình ký",
        );
        showErrorNotification(msg, "Không thể lưu thay đổi luồng trình ký", {
          title: "Không lưu được luồng trình ký",
          hint: workflowSaveErrorHint(msg),
        });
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

  /**
   * Trình ký / lưu nháp: tạo luồng mới riêng văn bản nếu đã chỉnh bước (không sửa mẫu gốc).
   */
  const ensureClonedWorkflowForDocument = React.useCallback(
    async (
      documentLabel?: string,
    ): Promise<{
      failed?: boolean;
      workflowId: number;
      workflowSteps: WorkflowStep[];
      specificAssignees: Record<string, string | number>;
      stepInitialSignOverrides: Record<string, boolean>;
      cloned: boolean;
    }> => {
      const fallbackSteps = wfData?.WorkflowSteps ?? [];
      const base = {
        workflowId: wfData?.id ?? 0,
        workflowSteps: fallbackSteps,
        specificAssignees,
        stepInitialSignOverrides,
        cloned: false,
      };
      if (!wfData?.id) {
        return { ...base, failed: true };
      }
      if (!canEditWorkflow || !workflowTemplateDirty) {
        return base;
      }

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
        setFlowEditSteps(mapWfStepsToFlowSteps(savedSteps));
        setSpecificAssignees(nextAssignees);
        setStepInitialSignOverrides(nextSignOverrides);
        return {
          workflowId: created.id,
          workflowSteps: savedSteps,
          specificAssignees: nextAssignees,
          stepInitialSignOverrides: nextSignOverrides,
          cloned: true,
        };
      } catch (err: unknown) {
        const msg = getApiErrorMessage(
          err,
          "Không thể tạo luồng riêng cho văn bản",
        );
        showErrorNotification(msg, "Không thể tạo luồng riêng cho văn bản", {
          title: "Không trình ký được",
          hint: "Thử bấm 「Lưu luồng trình ký」để cập nhật mẫu, hoặc chọn luồng khác.",
        });
        return { ...base, failed: true };
      }
    },
    [
      wfData,
      canEditWorkflow,
      workflowTemplateDirty,
      flowEditSteps,
      specificAssignees,
      stepInitialSignOverrides,
    ],
  );

  const handleSaveWorkflowTemplate = React.useCallback(async () => {
    if (!workflowTemplateDirty) return;
    const ok = await saveSourceWorkflowTemplate();
    if (ok) {
      showSuccessNotification(
        "Đã cập nhật mẫu luồng trình ký (áp dụng cho các văn bản sau).",
      );
    }
  }, [workflowTemplateDirty, saveSourceWorkflowTemplate]);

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

  const attachPdfToSignList = React.useCallback(
    (raw: File): boolean => {
      const allowedExts = generalSettings?.allowedExts
        ? generalSettings.allowedExts
            .split(",")
            .map((s: string) => s.trim().toLowerCase())
        : [".pdf"];
      const ext =
        "." +
        String(raw.name ?? "")
          .split(".")
          .pop()
          ?.toLowerCase();
      if (ext !== ".pdf" || !allowedExts.includes(".pdf")) {
        messageApi.warning(
          !allowedExts.includes(".pdf")
            ? "Định dạng .pdf không được cấu hình cho phép tải lên trong cài đặt chung của hệ thống"
            : "Hệ thống chỉ chấp nhận tệp trình ký có định dạng .pdf",
        );
        return false;
      }
      let added = false;
      setFileList((prev) => {
        if (prev.length >= 10) return prev;
        added = true;
        return [
          ...prev,
          {
            uid: `pdf-${Date.now()}`,
            name: raw.name,
            status: "done" as const,
            originFileObj: raw,
          },
        ].slice(0, 10);
      });
      if (!added) {
        messageApi.warning(
          "Đã đủ 10 tệp đính kèm. Vào tab «Tải PDF trình ký» để xóa bớt tệp.",
        );
      }
      return added;
    },
    [messageApi, generalSettings],
  );

  const getExistingTemplateDraftId = React.useCallback((): number | null => {
    return (
      templateZoneDraftIdRef.current ??
      templateZoneDraftId ??
      zoneEditorDocumentId ??
      null
    );
  }, [templateZoneDraftId, zoneEditorDocumentId]);

  const ensureTemplateZoneDraft = React.useCallback(
    async (draftPayload: CreateDocumentPayload): Promise<number | null> => {
      let docId = getExistingTemplateDraftId();
      if (docId) {
        await documentService.updateDraft(docId, draftPayload);
        templateZoneDraftIdRef.current = docId;
        setTemplateZoneDraftId(docId);
        return docId;
      }
      if (ensuringZoneDraftRef.current) {
        docId = await ensuringZoneDraftRef.current;
        if (docId) {
          await documentService.updateDraft(docId, draftPayload);
          templateZoneDraftIdRef.current = docId;
          setTemplateZoneDraftId(docId);
          return docId;
        }
        return null;
      }
      ensuringZoneDraftRef.current = documentService
        .createDraft(draftPayload)
        .then((draft) => {
          const id =
            (draft as { id?: number })?.id ??
            (draft as { data?: { id?: number } })?.data?.id ??
            null;
          if (id) {
            templateZoneDraftIdRef.current = id;
            setTemplateZoneDraftId(id);
          }
          return id;
        })
        .finally(() => {
          ensuringZoneDraftRef.current = null;
        });
      return ensuringZoneDraftRef.current;
    },
    [getExistingTemplateDraftId],
  );

  const directorRoleId = roles.find((r) => r.code === "ROLE_DIRECTOR")?.id;
  const managerRoleId = roles.find((r) => r.code === "ROLE_MANAGER")?.id;
  const secretaryRoleId = undefined; /* ROLE_SECRETARY removed */

  const documentSubmitter = useMemo(
    () => resolveDocumentSubmitter(user, roles),
    [user, roles],
  );

  const workflowAssigneeOptionsParams = useMemo(
    () =>
      documentSubmitter.roleId
        ? { submitterRoleId: documentSubmitter.roleId }
        : undefined,
    [documentSubmitter.roleId],
  );

  const resolveFlowStepAssigneeLabel = React.useCallback(
    (flowStep: FlowStep): string | undefined => {
      if (flowStep.order === 1 && flowStep.action === "submit") {
        return documentSubmitter.label;
      }
      return undefined;
    },
    [documentSubmitter.label],
  );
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
    Promise.all([
      workflowService.getWorkflows({ limit: 1000 }),
      documentTypeService.getDocTypes({ limit: 100 }),
      departmentService.getDepartments(),
      departmentService.getBravoTree().catch(() => ({ data: [] })),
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
          dtRes,
          depts,
          bravoTreeRes,
          roleRes,
          userRes,
          positionRes,
          custRes,
        ]) => {
          const wfList = Array.isArray(wfs) ? wfs : ((wfs as any).data ?? []);
          setWorkflows(wfList.filter((w: any) => w.status === "active"));
          const dtList = Array.isArray(dtRes)
            ? dtRes
            : ((dtRes as any).data ?? []);
          setDocTypes(
            dtList.filter((d: DocumentType) => d.status === "active"),
          );
          setDepartments(depts);
          setBravoDepartmentTree(bravoTreeRes.data ?? []);
          setBravoDepartmentOptions(
            flattenBravoDepartmentOptions(bravoTreeRes.data ?? []),
          );
          setRoles(Array.isArray(roleRes) ? roleRes : []);
          const userList = userRes.data || [];
          setUsers(userList);
          setPositions(
            mergePositionCatalog(
              Array.isArray(positionRes) ? positionRes : [],
              userList,
            ),
          );
          const custData = Array.isArray(custRes)
            ? custRes
            : ((custRes as { data?: Customer[] }).data ?? []);
          setCrmCustomers(custData);
        },
      )
      .catch(() =>
        messageApi.error("Không thể tải danh sách loại văn bản / quy trình"),
      )
      .finally(() => setLoadingOpts(false));
  }, [messageApi]);

  /** Filter workflows by selected document type + receiver Bravo department/domain. */
  const filteredWorkflows = useMemo(() => {
    const selectedDocTypeId = watchedDocType ? Number(watchedDocType) : null;
    const selectedBravoDeptId = watchedReceiverBravoDepartmentId
      ? Number(watchedReceiverBravoDepartmentId)
      : null;

    return workflows.filter((wf) => {
      if (!selectedDocTypeId) return true;
      // Show workflows that are generic (no documentTypeId) or mapped to selected doc type.
      const docTypeMatch =
        !wf.documentTypeId || wf.documentTypeId === selectedDocTypeId;
      if (!docTypeMatch) return false;

      // If receiver Bravo department isn't selected yet, don't restrict by domain.
      if (!selectedBravoDeptId) return true;

      const wfBravoDeptIds =
        wf.bravoDepartmentIds && wf.bravoDepartmentIds.length > 0
          ? wf.bravoDepartmentIds
          : (wf.Domain?.bravoDepartmentIds ?? []);

      // Luồng không gán phòng ban = áp dụng cho tất cả.
      if (wfBravoDeptIds.length === 0) return true;

      return isBravoDepartmentWithinWorkflowScope(
        wfBravoDeptIds,
        [selectedBravoDeptId],
        bravoDepartmentTree,
      );
    });
  }, [
    workflows,
    watchedDocType,
    watchedReceiverBravoDepartmentId,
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

  /** Phòng ban người soạn: local id, tên Bravo, hoặc JWT. */
  const currentBackendUser = useMemo(() => {
    const key = user?.id != null ? String(user.id) : "";
    if (!key) return null;
    return (
      users.find((x) => String(x.id) === key || String(x.username) === key) ??
      null
    );
  }, [user?.id, users]);

  const creatorDeptResolved = useMemo(() => {
    if (currentBackendUser) {
      const fromBackend = resolveUserLocalDepartment(
        currentBackendUser,
        departments,
      );
      if (fromBackend) return fromBackend;
    }
    return resolveUserLocalDepartment(user as any, departments);
  }, [currentBackendUser, user, departments]);

  const draftingUnitName = useMemo(() => {
    const bravoParentName = formatNearestParentBravoDepartmentName(
      currentBackendUser ?? (user as any),
      bravoDepartmentTree,
    );
    if (bravoParentName) return bravoParentName;
    return formatNearestParentDepartmentName(
      creatorDeptResolved,
      departments,
      creatorDeptResolved?.name || user?.departmentName || "",
    );
  }, [
    currentBackendUser,
    user,
    bravoDepartmentTree,
    creatorDeptResolved,
    departments,
    user?.departmentName,
  ]);

  useEffect(() => {
    form.setFieldValue("department", draftingUnitName);
  }, [draftingUnitName, form]);

  /** Roadmap: "Trưởng phòng (Chưa chọn)" chỉ khi Nơi nhận = Ban lãnh đạo + có TP trước bước lãnh đạo (GĐ/PTGD/TGD/khối). */
  const tpBoardReceiverMismatch = useMemo(() => {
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
      // Chỉ coi là "Trưởng phòng phê duyệt" đối với các bước duyệt/ký, không tính bước nộp (submit)
      if (!["review", "approve"].includes(s.actionType)) return false;

      if (s.assigneeType === "department_head") return true;
      if (
        s.assigneeType === "role" &&
        managerRoleId != null &&
        Number(s.assigneeId) === managerRoleId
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
  }, [wfData, watchedReceiverDepartmentId, departments, roles]);

  // Hint: Trưởng phòng (role TP / department_head) trước bước lãnh đạo, mà Nơi nhận là Ban lãnh đạo hoặc Khối
  const receiverBoardMismatchHint = useMemo(() => {
    if (!watchedReceiverDepartmentId || !watchedWorkflowId) return null;
    const receiverDept =
      departments.find((d) => d.id === Number(watchedReceiverDepartmentId)) ??
      null;
    if (!receiverDept) return null;
    const receiverType = receiverDept.type ?? "";
    if (!["board", "block"].includes(receiverType)) return null;
    if (receiverDept.code === "DEPT_HDQT") return null;

    const wf =
      workflows.find((w) => w.id === Number(watchedWorkflowId)) ?? null;
    if (!wf) return null;

    const directorRoleId = roles.find((r) => r.code === "ROLE_DIRECTOR")?.id;
    const managerRoleId = roles.find((r) => r.code === "ROLE_MANAGER")?.id;

    const isDeptHeadLike = (s: WorkflowStep) => {
      // Chỉ coi là "Trưởng phòng phê duyệt" đối với các bước duyệt/ký, không tính bước nộp (submit)
      if (!["review", "approve"].includes(s.actionType)) return false;

      if (s.assigneeType === "department_head") return true;
      if (
        s.assigneeType === "role" &&
        managerRoleId != null &&
        Number(s.assigneeId) === managerRoleId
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
    const steps = wf.WorkflowSteps ?? [];
    const leadOrders = steps.filter(isLeadership).map((s) => s.stepOrder);
    if (leadOrders.length === 0) return null;
    const firstLead = Math.min(...leadOrders);
    const deptHeadBeforeLead = steps.some(
      (s) => isDeptHeadLike(s) && s.stepOrder < firstLead,
    );
    if (!deptHeadBeforeLead) return null;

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
      ? `⚠️ Luồng có bước Trưởng phòng phê duyệt trước Lãnh đạo. Bạn đang chọn “${receiverLabel}” ở “Nơi nhận”; vui lòng chọn đúng “phòng ban cần gửi” (ví dụ: ${expectedDept.name}).`
      : `⚠️ Luồng có bước Trưởng phòng phê duyệt trước Lãnh đạo. Bạn đang chọn “${receiverLabel}” ở “Nơi nhận”; vui lòng chọn đúng “phòng ban cần gửi”.`;
  }, [
    watchedReceiverDepartmentId,
    watchedWorkflowId,
    departments,
    workflows,
    roles,
    creatorDeptResolved,
    managerRoleId,
    directorRoleId,
  ]);

  const fixedAssigneeMismatchHint = useMemo(() => {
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

  const leadStepReceiverHint = useMemo(() => {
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
    receiverBoardMismatchHint ??
    fixedAssigneeMismatchHint ??
    leadStepReceiverHint;
  const shouldShowWorkflowDrivenAlert = workflowSelectionSource === "manual";
  const effectiveReceiverAlert =
    receiverInlineAlert ??
    (shouldShowWorkflowDrivenAlert ? workflowDrivenReceiverAlert : null);

  /** Chặn/cảnh báo Nơi nhận Ban lãnh đạo/Khối khi luồng có TP (role/department_head) trước bước lãnh đạo (GĐ/PTGD/TGD/khối). */
  const getReceiverConflictMessage = React.useCallback(
    (receiverId?: number, wfId?: number): string | null => {
      if (!receiverId || !wfId) return null;
      const receiverDept = departments.find((d) => d.id === receiverId);
      if (!receiverDept) return null;
      const receiverType = receiverDept.type ?? "";
      if (
        !["board", "block"].includes(receiverType) ||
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
        if (Number(s.assigneeId) === managerRoleId && s.assigneeType === "role")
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

  const formatPopupLines = (
    text: string,
    maxCharsPerLine = 58,
    maxLines = 3,
  ): string[] => {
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
  };

  const showErrorModal = (rawMsg: string) => {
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
  };

  const loadOnlyOfficeDraft = React.useCallback(async () => {
    if (uploadOnly) return;
    if (contentTab !== "template") return;
    setOfficeDraftLoading(true);
    try {
      const title = form.getFieldValue("title");
      const documentNumber = String(form.getFieldValue("number") ?? "").trim();
      const documentTypeId = watchedDocType
        ? Number(watchedDocType)
        : undefined;
      let res: any;
      if (documentTypeId) {
        try {
          res = await documentService.createOfficeDraft({
            documentTypeId,
            documentNumber: documentNumber || undefined,
            title,
          });
        } catch (err: any) {
          const status = err?.response?.status;
          if (status !== 404) throw err;
          res = await documentService.createBlankOfficeDraft({
            documentTypeId,
            documentNumber: documentNumber || undefined,
            title,
          });
          messageApi.info(
            "Loại văn bản này chưa có biểu mẫu DOCX, hệ thống đã mở văn bản trắng để soạn.",
          );
        }
      } else {
        res = await documentService.createBlankOfficeDraft({
          documentNumber: documentNumber || undefined,
          title,
        });
      }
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
        err?.response?.data?.message ?? "Không thể mở ONLYOFFICE để soạn thảo.",
      );
    } finally {
      setOfficeDraftLoading(false);
    }
  }, [contentTab, form, messageApi, uploadOnly, watchedDocType]);

  const uploadOfficeDraftDocx = React.useCallback(
    async (file: File) => {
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

  const getOfficeDraftDocumentKey = React.useCallback(() => {
    const documentConfig = (officeDraftConfig?.config as any)?.document;
    const key = documentConfig?.key;
    return typeof key === "string" && key.trim() ? key.trim() : undefined;
  }, [officeDraftConfig]);

  const forceSaveCurrentOfficeDraft = React.useCallback(async () => {
    if (contentTab !== "template" || !officeDraftKey) return true;
    try {
      const result = await documentService.forceSaveOfficeDraft(
        officeDraftKey,
        getOfficeDraftDocumentKey(),
      );
      const payload = (result as any)?.data ?? result;
      if (payload?.success === false) {
        console.warn(
          "ONLYOFFICE force-save did not complete immediately",
          payload,
        );
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
      }
    } catch (err) {
      console.warn("ONLYOFFICE force-save request failed", err);
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }
    return true;
  }, [contentTab, getOfficeDraftDocumentKey, messageApi, officeDraftKey]);

  const openOfficeDraftSignatureZoneEditor = React.useCallback(async () => {
    messageApi.open({
      key: "office-draft-signature-zone",
      type: "loading",
      content: "Đang chuẩn bị PDF để vẽ vùng ký...",
      duration: 0,
    });
    console.info("Open ONLYOFFICE signature zone clicked", {
      officeDraftKey,
      contentTab,
      zoneEditorPreparing,
      title: form.getFieldValue("title"),
      docType: form.getFieldValue("docType"),
    });

    const values = form.getFieldsValue();
    if (!values.title?.trim()) {
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "warning",
        content: "Vui lòng nhập tiêu đề văn bản trước khi chèn vùng ký.",
      });
      return;
    }
    if (!values.docType) {
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "warning",
        content: "Vui lòng chọn loại văn bản trước khi chèn vùng ký.",
      });
      return;
    }
    if (!officeDraftKey) {
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "warning",
        content:
          "ONLYOFFICE chưa tạo xong file nháp. Bấm Tải lại ONLYOFFICE rồi thử lại.",
      });
      return;
    }
    if (zoneEditorPreparing) {
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "info",
        content: "Hệ thống đang chuẩn bị vùng ký, vui lòng chờ...",
      });
      return;
    }

    setZoneEditorPreparing(true);
    try {
      const flow = wfData?.id
        ? await ensureClonedWorkflowForDocument(values.title)
        : {
            workflowId: undefined,
            workflowSteps: [],
            specificAssignees,
            stepInitialSignOverrides,
            cloned: false,
            failed: false,
          };
      if (flow.failed) {
        messageApi.open({
          key: "office-draft-signature-zone",
          type: "error",
          content:
            "Không thể chuẩn bị luồng trình ký. Hãy chọn lại luồng hoặc thử Lưu nháp trước.",
          duration: 6,
        });
        return;
      }
      if (flow.cloned) {
        showInfoNotification(
          "Đã tạo luồng trình ký riêng cho văn bản này (không đổi mẫu chung).",
        );
      }
      const saved = await forceSaveCurrentOfficeDraft();
      if (!saved) return;
      const docStepSignPayload = buildStepInitialSignOverridesPayload(
        flow.stepInitialSignOverrides,
        flow.workflowSteps,
      );
      const draftPayload: CreateDocumentPayload = {
        title: values.title,
        documentNumber: values.number?.trim() || undefined,
        documentTypeId: Number(values.docType),
        workflowId: flow.workflowId || undefined,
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
        ...buildReceiverPayload(values),
        ...buildViewerPayload(values),
        contractValue: values.contractValue
          ? Number(values.contractValue)
          : undefined,
        specificAssignees: flow.specificAssignees,
        stepInitialSignOverrides: docStepSignPayload,
      };

      const docId = await ensureTemplateZoneDraft(draftPayload);
      if (!docId) {
        messageApi.open({
          key: "office-draft-signature-zone",
          type: "error",
          content: "Không thể tạo bản nháp để vẽ vùng ký.",
        });
        return;
      }

      const attRes = await documentService.ensureOfficeDraftPdfAttachment(
        docId,
        officeDraftKey,
        getOfficeDraftDocumentKey(),
      );
      const att =
        (attRes as any)?.data ?? (attRes as any)?.attachment ?? attRes;
      const filePath = (att as any)?.filePath ?? "";
      const fileName = (att as any)?.fileName ?? "template.pdf";
      const attachmentId = Number((att as any)?.id ?? 0) || null;

      if (!filePath || !attachmentId) {
        messageApi.open({
          key: "office-draft-signature-zone",
          type: "error",
          content: "Không thể tạo PDF từ DOCX để vẽ vùng ký.",
        });
        return;
      }

      setSelectedAttachmentUrl(encodeURI(`${uploadBase}${filePath}`));
      setSelectedFileName(fileName);
      setZoneEditorAttachmentId(attachmentId);
      setZoneEditorDocumentId(docId);
      setZoneEditorOpen(true);
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "success",
        content: "Đã tạo PDF. Đang mở màn vẽ vùng ký...",
        duration: 2,
      });
    } catch (err: any) {
      const rawMessage =
        err?.response?.data?.message ??
        err?.response?.data?.error ??
        err?.message ??
        "Không thể chuyển DOCX sang PDF.";
      const errorMessage = Array.isArray(rawMessage)
        ? rawMessage.join("; ")
        : String(rawMessage);
      console.error("Cannot open signature zone editor", err);
      messageApi.open({
        key: "office-draft-signature-zone",
        type: "error",
        content: errorMessage,
        duration: 6,
      });
    } finally {
      setZoneEditorPreparing(false);
    }
  }, [
    ensureClonedWorkflowForDocument,
    ensureTemplateZoneDraft,
    forceSaveCurrentOfficeDraft,
    getOfficeDraftDocumentKey,
    contentTab,
    form,
    messageApi,
    officeDraftKey,
    specificAssignees,
    uploadBase,
    wfData,
    zoneEditorPreparing,
  ]);

  useEffect(() => {
    // User changes selection => hide forced inline alert if any.
    setReceiverInlineAlert(null);
  }, [watchedReceiverDepartmentId, watchedWorkflowId]);

  useEffect(() => {
    void loadOnlyOfficeDraft();
  }, [loadOnlyOfficeDraft]);

  const getApiMessage = (error: any) => {
    const msg = error?.response?.data?.message ?? error?.message;
    return Array.isArray(msg)
      ? msg[0]
      : String(msg || "Thông tin văn bản không hợp lệ");
  };

  const buildReceiverPayload = (
    values: any,
  ): Partial<CreateDocumentPayload> => {
    const formAudience = values.receiverAudience ?? "public";
    const deptIds = Array.isArray(values.receiverBravoDepartmentIds)
      ? values.receiverBravoDepartmentIds.map(Number).filter((id: number) => id > 0)
      : [];
    const peopleIds = Array.isArray(values.uploadRecipientUserIds)
      ? values.uploadRecipientUserIds.map(String).filter(Boolean)
      : [];

    let audience: "public" | "department" | "private" | "mixed" = "public";
    if (formAudience !== "public") {
      if (deptIds.length && peopleIds.length) audience = "mixed";
      else if (deptIds.length) audience = "department";
      else if (peopleIds.length) audience = "private";
      else audience = "department";
    }

    const includeDepartments =
      audience === "department" || audience === "mixed";
    const includePeople = audience === "private" || audience === "mixed";

    return {
      uploadAudience: audience,
      receiverBravoDepartmentId: includeDepartments ? deptIds[0] : undefined,
      receiverBravoDepartmentIds: includeDepartments ? deptIds : [],
      receiverDepartmentId:
        includeDepartments && values.receiverDepartmentId
          ? Number(values.receiverDepartmentId)
          : undefined,
      receiverDepartmentIds: [],
      uploadRecipientUserIds: includePeople ? peopleIds : [],
    };
  };

  const buildViewerPayload = (
    values: any,
  ): Partial<CreateDocumentPayload> => {
    const viewerAudience = values.viewerAudience ?? "public";
    const viewerBravoDepartmentIds = Array.isArray(values.viewerBravoDepartmentIds)
      ? values.viewerBravoDepartmentIds
          .map(Number)
          .filter((id: number) => id > 0)
      : [];
    const viewerUserIds = Array.isArray(values.viewerUserIds)
      ? values.viewerUserIds.map(String).filter(Boolean)
      : [];

    return {
      viewerBravoDepartmentIds:
        viewerAudience === "custom" ? viewerBravoDepartmentIds : [],
      viewerUserIds: viewerAudience === "custom" ? viewerUserIds : [],
    };
  };

  const buildEffectiveWindowPayload = (
    values: any,
  ): Partial<CreateDocumentPayload> => ({
    effectiveDate: values.effectiveDate
      ? dayjs(values.effectiveDate).startOf("day").toISOString()
      : undefined,
    expiryDate: values.expiryDate
      ? dayjs(values.expiryDate).endOf("day").toISOString()
      : undefined,
    expiryReminderDays: values.expiryDate ? 7 : undefined,
  });

  const validateFirstStep = async () => {
    const security = form.getFieldValue("security");
    const restricted = security === "secret" || security === "top_secret";
    await form.validateFields(
      uploadOnly
        ? [
            "title",
            "docType",
            "uploadAudience",
            "receiverBravoDepartmentIds",
            "uploadRecipientUserIds",
            ...(restricted
              ? ([
                  "viewerAudience",
                  "viewerBravoDepartmentIds",
                  "viewerUserIds",
                ] as const)
              : []),
          ]
        : [
            "title",
            "docType",
            "receiverAudience",
            "receiverBravoDepartmentIds",
            "uploadRecipientUserIds",
            ...(restricted
              ? ([
                  "viewerAudience",
                  "viewerBravoDepartmentIds",
                  "viewerUserIds",
                ] as const)
              : []),
          ],
    );
    const title = String(form.getFieldValue("title") ?? "").trim();
    const documentTypeId = Number(form.getFieldValue("docType"));
    const documentNumber = String(form.getFieldValue("number") ?? "").trim();

    try {
      await documentService.validateInfo({
        title,
        documentTypeId,
        documentNumber: documentNumber || undefined,
      });
    } catch (error: any) {
      const msg = getApiMessage(error);
      const fieldName = msg.toLowerCase().includes("số/ký hiệu")
        ? "number"
        : "title";
      form.setFields([{ name: fieldName, errors: [msg] }]);
      messageApi.error(msg);
      throw error;
    }
  };

  const handleSaveDraft = async () => {
    const values = form.getFieldsValue();
    const receiverValidationMsg = getReceiverConflictMessage(
      values.receiverDepartmentId
        ? Number(values.receiverDepartmentId)
        : undefined,
      values.workflow ? Number(values.workflow) : undefined,
    );
    if (receiverValidationMsg) {
      // Lưu nháp vẫn cho phép tạo draft, nhưng hiển thị popup cảnh báo.
      showErrorModal(receiverValidationMsg);
      setReceiverInlineAlert(receiverValidationMsg);
    }

    if (!values.title?.trim()) {
      messageApi.warning("Vui lòng nhập tiêu đề văn bản");
      return;
    }

    if (!values.docType) {
      await form.validateFields(["docType"]).catch(() => undefined);
      messageApi.warning("Vui lòng chọn loại văn bản trước khi lưu nháp.");
      return;
    }

    const selectedDocTypeId = Number(values.docType);
    if (!docTypes.some((dt) => dt.id === selectedDocTypeId)) {
      form.setFields([
        {
          name: "docType",
          errors: ["Vui lòng chọn loại văn bản hợp lệ trong danh sách"],
        },
      ]);
      messageApi.warning("Vui lòng chọn loại văn bản hợp lệ trong danh sách.");
      return;
    }

    const proceedSave = async () => {
      try {
        const flow = wfData?.id
          ? await ensureClonedWorkflowForDocument(values.title)
          : {
              workflowId: undefined,
              workflowSteps: [],
              specificAssignees,
              stepInitialSignOverrides,
              cloned: false,
              failed: false,
            };
        if (flow.failed) return;
        if (flow.cloned) {
          showInfoNotification(
            "Đã tạo luồng trình ký riêng cho văn bản này (không đổi mẫu chung).",
          );
        }
        const officeSaved = await forceSaveCurrentOfficeDraft();
        if (!officeSaved) return;
        const docStepSignPayload = buildStepInitialSignOverridesPayload(
          flow.stepInitialSignOverrides,
          flow.workflowSteps,
        );
        setSaving(true);
        const draftPayload = {
          title: values.title,
          documentNumber: values.number?.trim() || undefined,
          documentTypeId: Number(values.docType),
          workflowId: flow.workflowId,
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
          contractValue: values.contractValue
            ? Number(values.contractValue)
            : undefined,
          specificAssignees: flow.specificAssignees,
          stepInitialSignOverrides: docStepSignPayload,
        };

        let docId: number | null = null;
        if (contentTab === "template") {
          docId = await ensureTemplateZoneDraft(draftPayload);
        } else {
          const draft = await documentService.createDraft(draftPayload);
          docId =
            (draft as { id?: number })?.id ??
            (draft as { data?: { id?: number } })?.data?.id ??
            null;
        }
        if (docId && contentTab === "pdf" && fileList.length > 0) {
          const filesToUpload = fileList
            .map((f) => f.originFileObj as File)
            .filter(Boolean);
          if (filesToUpload.length > 0) {
            try {
              await documentService.uploadAttachments(
                docId,
                filesToUpload,
                pendingSignatureZones,
              );
            } catch (e: any) {
              messageApi.error(
                `Lỗi khi lưu file đính kèm: ${e?.response?.data?.message || e.message}`,
              );
            }
          }
        }
        message.success("Đã lưu bản nháp", 2);
        navigate("/documents");
      } catch (err: any) {
        messageApi.error(err?.response?.data?.message ?? "Lưu nháp thất bại");
      } finally {
        setSaving(false);
      }
    };

    if (leadStepReceiverHint) {
      // Hiển thị thông tin nếu Bước 2 là lãnh đạo nhưng lại chọn phòng ban nhận cụ thể.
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

  const handleUploadDocument = async () => {
    try {
      await validateFirstStep();
      const values = form.getFieldsValue();
      const filesToUpload = fileList
        .map((f) => f.originFileObj as File)
        .filter(Boolean);

      if (filesToUpload.length === 0) {
        messageApi.warning("Vui lòng tải lên ít nhất 1 file văn bản.");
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
      if (
        values.security === "secret" ||
        values.security === "top_secret"
      ) {
        if (values.uploadAudience === "public") {
          messageApi.warning(
            "Văn bản Mật/Tối mật không được gửi tới Tất cả. Vui lòng Chỉ định nơi nhận.",
          );
          setCurrentStep(0);
          return;
        }
        if (
          !values.receiverBravoDepartmentIds?.length &&
          !values.uploadRecipientUserIds?.length
        ) {
          messageApi.warning(
            "Vui lòng chọn ít nhất 1 phòng ban hoặc 1 người nhận.",
          );
          setCurrentStep(0);
          return;
        }
        if (
          values.viewerAudience === "public" ||
          (!values.viewerBravoDepartmentIds?.length &&
            !values.viewerUserIds?.length)
        ) {
          messageApi.warning(
            "Văn bản Mật/Tối mật phải Chỉ định Viewer (phòng ban hoặc người được xem).",
          );
          setCurrentStep(0);
          return;
        }
      }

      setSaving(true);
      const receiverPayload = buildReceiverPayload({
        ...values,
        receiverAudience: values.uploadAudience,
      });
      const draft = await documentService.createDraft({
        title: values.title,
        documentNumber: values.number?.trim() || undefined,
        documentTypeId: Number(values.docType),
        content: "",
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
        ...receiverPayload,
        ...buildViewerPayload(values),
        contractValue: values.contractValue
          ? Number(values.contractValue)
          : undefined,
      });
      const docId = (draft as any)?.id ?? (draft as any)?.data?.id ?? null;
      if (!docId) throw new Error("Không lấy được ID văn bản vừa tạo");

      await documentService.uploadAttachments(docId, filesToUpload);
      await documentService.markUploadedDocument(docId);
      const notifyResult = await documentService
        .notifyUploadedDocument(docId)
        .catch((error: any) => {
          console.warn("Không gửi được email/thông báo upload văn bản", error);
          messageApi.warning(
            "Văn bản đã lưu, nhưng gửi email/thông báo chưa thành công.",
          );
          return null;
        });
      if (notifyResult) {
        messageApi.success(
          `Đã upload văn bản, thông báo ${notifyResult.notified ?? 0} người, email thành công ${notifyResult.emailed ?? 0}/${notifyResult.emailEligible ?? notifyResult.emailed ?? 0} người.`,
        );
      } else {
        messageApi.success("Đã upload và lưu văn bản");
      }
      navigate(`/documents/${docId}`);
    } catch (err: any) {
      if (!err?.errorFields) {
        messageApi.error(
          err?.response?.data?.message ??
            err?.message ??
            "Upload văn bản thất bại",
        );
      }
    } finally {
      setSaving(false);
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
      let createdDraftId: number | null = null;
      let reusedDraftBeforeSubmit: number | null = null;
      try {
        const values = await form.validateFields();

        const receiverValidationMsg = getReceiverConflictMessage(
          values.receiverDepartmentId
            ? Number(values.receiverDepartmentId)
            : undefined,
          values.workflow ? Number(values.workflow) : undefined,
        );
        if (receiverValidationMsg) {
          // Trình ký không cho phép gửi sai luồng; hiển thị popup lỗi.
          showErrorModal(receiverValidationMsg);
          setReceiverInlineAlert(receiverValidationMsg);
          return;
        }

        const workflowSync = await ensureClonedWorkflowForDocument(
          values.title,
        );
        if (workflowSync.failed) return;
        if (workflowSync.cloned) {
          showInfoNotification(
            "Đã tạo luồng trình ký riêng cho văn bản này (không đổi mẫu chung).",
          );
        }
        const officeSaved = await forceSaveCurrentOfficeDraft();
        if (!officeSaved) return;
        const docStepSignPayload = buildStepInitialSignOverridesPayload(
          workflowSync.stepInitialSignOverrides,
          workflowSync.workflowSteps,
        );

        // Validate same-person conflict between TP approve and Leader sign steps
        const samePersonMsg = getSamePersonConflict();
        if (samePersonMsg) {
          showErrorModal(samePersonMsg);
          return;
        }

        if (contentTab === "template") {
          if (!officeDraftKey) {
            messageApi.warning(
              "Vui lòng chọn loại văn bản có biểu mẫu ONLYOFFICE.",
            );
            return;
          }
        }

        if (contentTab === "pdf") {
          const hasPdf = fileList.some(
            (f) =>
              f.name?.toLowerCase().endsWith(".pdf") ||
              f.fileName?.toLowerCase().endsWith(".pdf"),
          );
          if (!hasPdf) {
            messageApi.warning(
              "Vui lòng tải lên ít nhất 1 file PDF để trình ký.",
            );
            return;
          }
        }

        setSubmitting(true);
        let draft;
        const draftData = {
          title: values.title,
          documentNumber: values.number?.trim() || undefined,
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
          contractValue: values.contractValue
            ? Number(values.contractValue)
            : undefined,
          specificAssignees: workflowSync.specificAssignees,
          stepInitialSignOverrides: docStepSignPayload,
        };

        reusedDraftBeforeSubmit =
          contentTab === "template" ? getExistingTemplateDraftId() : null;

        if (contentTab === "template") {
          createdDraftId = await ensureTemplateZoneDraft(draftData);
          draft = createdDraftId ? { id: createdDraftId } : null;
        } else {
          draft = await documentService.createDraft(draftData);
          createdDraftId =
            (draft as any)?.id ?? (draft as any)?.data?.id ?? null;
        }
        if (createdDraftId) {
          if (contentTab === "pdf" && fileList.length > 0) {
            const filesToUpload = fileList
              .map((f) => f.originFileObj as File)
              .filter(Boolean);
            if (filesToUpload.length > 0) {
              try {
                await documentService.uploadAttachments(
                  createdDraftId,
                  filesToUpload,
                  pendingSignatureZones,
                );
              } catch (e: any) {
                messageApi.error(
                  `Lỗi khi lưu file đính kèm: ${e?.response?.data?.message || e.message}`,
                );
              }
            }
          }
          await documentService.submitDoc(createdDraftId);
        }

        setSuccessAnimTitle("Trình ký thành công!");
        setSuccessAnimDesc("Hệ thống đang chuyển hướng...");
        setShowSuccessAnim(true);
        setTimeout(() => {
          messageApi.success("Đã trình ký thành công");
          setTimeout(() => navigate("/documents/" + createdDraftId), 1200);
        }, 1500);
      } catch (err: any) {
        const shouldRollbackDraft =
          createdDraftId &&
          (contentTab !== "template" || !reusedDraftBeforeSubmit);
        if (shouldRollbackDraft && createdDraftId != null) {
          try {
            await documentService.deleteDocument(createdDraftId);
          } catch {
            // ignore rollback failures
          }
        }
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
          // Fallback: if backend resolver fails (missing department_head, etc.)
          // show inline message under "Lưu ý quan trọng".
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
      // Cảnh báo informational trước khi trình ký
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

  const handlePublishDirectly = async () => {
    const values = form.getFieldsValue();

    if (!values.title?.trim()) {
      messageApi.warning("Vui lòng nhập tiêu đề văn bản");
      return;
    }

    if (!values.docType) {
      await form.validateFields(["docType"]).catch(() => undefined);
      messageApi.warning("Vui lòng chọn loại văn bản");
      return;
    }

    if (contentTab === "pdf") {
      const hasPdf = fileList.some(
        (f) =>
          f.name?.toLowerCase().endsWith(".pdf") ||
          f.fileName?.toLowerCase().endsWith(".pdf"),
      );
      if (!hasPdf) {
        messageApi.warning("Vui lòng tải lên ít nhất 1 file PDF để ban hành.");
        return;
      }
    }

    if (contentTab === "template" && !officeDraftKey) {
      messageApi.warning("Vui lòng chọn loại văn bản có biểu mẫu ONLYOFFICE.");
      return;
    }

    setPublishing(true);
    let createdDocId: number | null = null;
    try {
      const officeSaved = await forceSaveCurrentOfficeDraft();
      if (!officeSaved) return;

      const draftPayload = {
        title: values.title,
        documentNumber: values.number?.trim() || undefined,
        documentTypeId: Number(values.docType),
        workflowId: undefined,
        content: contentTab === "template" ? "" : (values.content ?? ""),
        officeDraftKey:
          contentTab === "template" ? (officeDraftKey ?? undefined) : undefined,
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
        contractValue: values.contractValue
          ? Number(values.contractValue)
          : undefined,
      };

      if (contentTab === "template") {
        createdDocId = await ensureTemplateZoneDraft(draftPayload);
      } else {
        const draft = await documentService.createDraft(draftPayload);
        createdDocId =
          (draft as { id?: number })?.id ??
          (draft as { data?: { id?: number } })?.data?.id ??
          null;
      }

      if (createdDocId) {
        if (contentTab === "template" && officeDraftKey) {
          await documentService.ensureOfficeDraftPdfAttachment(
            createdDocId,
            officeDraftKey,
          );
        }
        if (contentTab === "pdf" && fileList.length > 0) {
          const filesToUpload = fileList
            .map((f) => f.originFileObj as File)
            .filter(Boolean);
          if (filesToUpload.length > 0) {
            await documentService.uploadAttachments(
              createdDocId,
              filesToUpload,
              pendingSignatureZones,
            );
          }
        }
        await documentService.publishDirectlyDoc(createdDocId);
      }

      setSuccessAnimTitle("Ban hành thành công!");
      setSuccessAnimDesc("Văn bản đã được ban hành và gửi đến người nhận.");
      setShowSuccessAnim(true);
      setTimeout(() => {
        messageApi.success("Đã ban hành văn bản thành công");
        setTimeout(() => navigate("/documents/" + createdDocId), 1200);
      }, 1500);
    } catch (err: any) {
      if (createdDocId) {
        try {
          await documentService.deleteDocument(createdDocId);
        } catch {
          // ignore rollback failures
        }
      }
      const rawMsg = err?.response?.data?.message ?? "Ban hành thất bại";
      showErrorModal(rawMsg);
    } finally {
      setPublishing(false);
    }
  };

  const STEPS = [
    {
      title: "Thông tin",
      description: "Tiêu đề, loại, số hiệu",
      icon: <FileTextOutlined />,
    },
    {
      title: uploadOnly ? "Upload văn bản" : "Nội dung",
      description: uploadOnly ? "Tải file văn bản" : "Soạn nội dung, đính kèm",
      icon: <SettingOutlined />,
    },
    ...(!uploadOnly
      ? [
          {
            title: "Luồng ký",
            description: "Chọn quy trình xử lý",
            icon: <ApartmentOutlined />,
          },
        ]
      : []),
  ];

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
    submit: "Trình ký",
    review: "Xét duyệt",
    approve: user?.role === "MANAGER" ? "Ký duyệt" : "Phê duyệt",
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
      if (order === 1 && actionType === "submit") {
        return user?.fullName ?? documentSubmitter.label;
      }

      if (stepId != null) {
        const pickedId = specificAssignees[String(stepId)];
        if (pickedId) {
          const picked = users.find(
            (u) =>
              String(u.id) === String(pickedId) ||
              String(u.username) === String(pickedId),
          );
          if (picked) {
            // Apply role prefixes for manually selected users to match auto-resolved style
            if (aType === "role") {
              const role = roles.find((r) => r.id === aId);
              const isManager =
                role &&
                (role.code === "ROLE_MANAGER" || role.name === "Trưởng phòng");
              const isSecretary = role && false;

              if (isManager && order !== 1)
                return `Trưởng phòng — ${picked.fullName}`;
              if (isSecretary) return `Văn thư — ${picked.fullName}`;
            }
            return picked.fullName;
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

        // Đối với Bước 1 (Trình văn bản), luôn ưu tiên người tạo/phòng người tạo (Sender side)
        // Kế từ Bước 2 trở đi, nếu có Phòng ban nhận, ưu tiên hiển thị theo bên nhận (Receiver side)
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
          // If a specific PTGD department was chosen in config, use its manager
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
        // If selecting a PTGD user manually (role step), find their managed PTGD department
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
      documentSubmitter,
      positions,
    ],
  );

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

  const directorCandidates = useMemo(() => {
    if (!directorRoleId) return [];
    return users.filter(
      (u) => u.status === "active" && u.Role?.code === "ROLE_DIRECTOR",
    );
  }, [users, directorRoleId]);

  const managerCandidates = useMemo(() => {
    if (!managerRoleId) return [];
    return users.filter(
      (u) => u.status === "active" && u.Role?.code === "ROLE_MANAGER",
    );
  }, [users, managerRoleId]);

  const secretaryCandidates = useMemo(() => {
    if (!secretaryRoleId) return [];
    return users.filter(() => false /* ROLE_SECRETARY removed */);
  }, [users, secretaryRoleId]);

  const publisherCandidates = useMemo(() => {
    const publisherRoles = ["ROLE_MANAGER", "ROLE_DIRECTOR", "ROLE_ADMIN"];
    return users.filter(
      (u) =>
        u.status === "active" &&
        u.Role?.code &&
        publisherRoles.includes(u.Role.code),
    );
  }, [users]);

  // LeaderType được dùng cho UI chọn lãnh đạo trước đây; hiện UI đã gộp vào 1 dropdown nên không cần giữ type nữa.

  /** Mặc định lãnh đạo bước ký — chỉ lấy từ danh sách TGĐ/PTGD/Trưởng khối (cùng pool với dropdown). */
  const defaultDirectorUserId = useMemo(() => {
    const ptgd = getLeadershipCandidates("ptgd");
    if (ptgd[0]?.id) return ptgd[0].id;
    const tgd = getLeadershipCandidates("tgd");
    if (tgd[0]?.id) return tgd[0].id;
    const block = getLeadershipCandidates("block_head");
    if (block[0]?.id) return block[0].id;
    return null;
  }, [getLeadershipCandidates]);

  const leadershipPickerUserIds = useMemo(() => {
    const all = [
      ...getLeadershipCandidates("tgd"),
      ...getLeadershipCandidates("ptgd"),
      ...getLeadershipCandidates("block_head"),
    ];
    return new Set(all.map((u) => String(u.id)));
  }, [getLeadershipCandidates]);

  const defaultPtgdUserId = useMemo(() => {
    const anyPt = departments.find((d) => d.code?.startsWith("DEPT_PTGD"));
    return anyPt?.managerId ?? null;
  }, [departments]);

  const defaultBlockHeadUserId = useMemo(() => {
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
   * Used to detect when the same person is assigned to consecutive TP → Lãnh đạo steps.
   */
  const resolveStepAssigneeUserId = React.useCallback(
    (step: WorkflowStep): string | number | null => {
      // Step 1 check (Creator/Submitter)
      if (step.actionType === "submit") {
        return user?.id != null ? String(user.id) : null;
      }

      // Check specificAssignees override first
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
      specificAssignees,
      departments,
      users,
      creatorDeptResolved,
      form,
      managerRoleId,
      directorRoleId,
      defaultDirectorUserId,
      defaultBlockHeadUserId,
      defaultPtgdUserId,
      user?.id,
    ],
  );

  const submitterUserId = user?.id != null ? String(user.id) : null;

  const submitterStepFilterCtx = useMemo(
    () => ({
      submitterRoleCode: documentSubmitter.roleCode,
      managerRoleId,
      employeeRoleId: roles.find((r) => r.code === "ROLE_EMPLOYEE")?.id,
      creatorDepartmentId:
        creatorDeptResolved?.type === "department"
          ? creatorDeptResolved.id
          : undefined,
    }),
    [documentSubmitter.roleCode, managerRoleId, roles, creatorDeptResolved],
  );

  const isWorkflowStepVisibleForSubmitter = React.useCallback(
    (step: WorkflowStep) =>
      !isSubmitterDuplicateWorkflowStep(
        step,
        submitterUserId,
        resolveStepAssigneeUserId,
        specificAssignees,
        submitterStepFilterCtx,
      ),
    [
      submitterUserId,
      resolveStepAssigneeUserId,
      specificAssignees,
      submitterStepFilterCtx,
    ],
  );

  const visibleSortedWfSteps = useMemo(
    () => sortedWfSteps.filter(isWorkflowStepVisibleForSubmitter),
    [sortedWfSteps, isWorkflowStepVisibleForSubmitter],
  );

  /**
   * Cho phép cùng một người xử lý các bước liền nhau — mỗi bước vẫn thao tác tay.
   */
  const getSamePersonConflict = React.useCallback((): string | null => {
    return null;
  }, []);

  const shouldShowLeaderPickerForStep = React.useCallback(
    (step: WorkflowStep) => {
      // 1. Nếu là vai trò Lãnh đạo/Trưởng khối chung (không ID) => Luôn cho chọn người cụ thể
      if (
        directorRoleId != null &&
        step.assigneeType === "role" &&
        Number(step.assigneeId) === directorRoleId
      )
        return true;
      if (step.assigneeType === "block_head" && step.assigneeId == null)
        return true;
      if (step.assigneeType === "ptgd" && !step.assigneeId) return true;
      if (step.assigneeType === "tgd" && !step.assigneeId) return true;

      // 2. Đặc thù cho bước Ban hành (Publish) gán role chung
      if (step.actionType === "publish" && step.assigneeType === "role") {
        if (!step.assigneeId) return true;
        if (
          [secretaryRoleId, managerRoleId, directorRoleId].includes(
            Number(step.assigneeId),
          )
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
    (step: WorkflowStep, displayStepOrder?: number) => {
      if (!shouldShowLeaderPickerForStep(step)) return null;
      return (
        <WorkflowStepAssigneeExtras
          step={step}
          sortedSteps={visibleSortedWfSteps}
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
      visibleSortedWfSteps,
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
    const steps = assigneeExtraSteps;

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
          const cur = next[key];
          if (cur && !leadershipPickerUserIds.has(String(cur))) {
            if (defaultDirectorUserId != null) {
              next[key] = defaultDirectorUserId;
              changed = true;
            } else {
              delete next[key];
              changed = true;
            }
          } else if (!cur && defaultDirectorUserId != null) {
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

        if (step.assigneeType === "ptgd" && !step.assigneeId) {
          if (defaultPtgdUserId != null) {
            next[key] = defaultPtgdUserId;
            changed = true;
          }
        }

        if (step.assigneeType === "tgd" && !step.assigneeId) {
          const tgdDept = departments.find((d) => d.code === "DEPT_TGD");
          const tgdManagerId = tgdDept?.managerId ?? null;
          if (tgdManagerId != null) {
            next[key] = tgdManagerId;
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

        if (step.actionType === "publish" && step.assigneeType === "role") {
          let defaultPubId = null;
          if (Number(step.assigneeId) === directorRoleId) {
            defaultPubId = defaultDirectorUserId;
          } else if (Number(step.assigneeId) === managerRoleId) {
            defaultPubId = managerCandidates[0]?.id || null;
          } else if (
            Number(step.assigneeId) === secretaryRoleId ||
            !step.assigneeId
          ) {
            defaultPubId =
              secretaryCandidates[0]?.id || publisherCandidates[0]?.id || null;
          }

          if (defaultPubId) {
            next[key] = defaultPubId;
            changed = true;
          }
        }
      }

      return changed ? next : prev;
    });
  }, [
    wfData,
    assigneeExtraSteps,
    defaultDirectorUserId,
    defaultPtgdUserId,
    defaultBlockHeadUserId,
    leadershipPickerUserIds,
    shouldShowLeaderPickerForStep,
    directorRoleId,
    managerRoleId,
    secretaryRoleId,
    departments,
    publisherCandidates,
    managerCandidates,
    secretaryCandidates,
    users,
  ]);

  // ─── Shared section-header component ─────────────────────────────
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
      {contextHolder}

      {/* Success Overlay Animation */}
      {showSuccessAnim && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(255, 255, 255, 0.95)",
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
            {successAnimTitle}
          </h2>
          <p
            style={{
              marginTop: 8,
              color: "#64748b",
              fontSize: 15,
              animation: "slideUpFade 0.5s ease-out 0.4s both",
            }}
          >
            {successAnimDesc}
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

      <div ref={stepTopRef} />
      {/* ─── Header ──────────────────────────────────────────────── */}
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
              {uploadOnly ? "Upload văn bản" : "Tạo mới văn bản"}
            </h1>
            <p className="page-subtitle" style={{ marginBottom: 0 }}>
              {uploadOnly
                ? "Tải file văn bản lên hệ thống, không trình ký"
                : "Soạn thảo nội dung và chọn luồng ký để phát hành văn bản"}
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
                <span style={{ fontSize: 13, fontWeight: 700 }}>{s.title}</span>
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
            onChange={async (nextStepIndex) => {
              if (nextStepIndex > currentStep) {
                try {
                  if (currentStep === 0) {
                    await validateFirstStep();
                  }
                  if (currentStep === 1 && nextStepIndex >= 2) {
                    if (contentTab === "pdf") {
                      const hasPdf = fileList.some(
                        (f) =>
                          f.name?.toLowerCase().endsWith(".pdf") ||
                          f.fileName?.toLowerCase().endsWith(".pdf"),
                      );
                      if (!hasPdf) {
                        messageApi.warning(
                          "Vui lòng tải lên ít nhất 1 file PDF để tiếp tục.",
                        );
                        return;
                      }
                    }
                    await form.validateFields(["workflow"]);
                  }
                  setCurrentStep(nextStepIndex);
                  if (nextStepIndex === 1)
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
                setCurrentStep(nextStepIndex);
                scrollToAnchor(stepTopRef.current);
              }
            }}
          />
        </div>
      </div>

      <Form
        form={form}
        layout="vertical"
        size="large"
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
            alignItems: "flex-start",
            flex: 1,
            paddingBottom: isMobile ? 120 : 40,
            minWidth: 0,
            maxWidth: "100%",
          }}
        >
          {/* ─── Main column ───────────────────────────────── */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              minWidth: 0,
            }}
          >
            {/* Step 0: Thông tin */}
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
                  rules={[{ required: true, message: "Vui lòng nhập tiêu đề" }]}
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
                      const dt = docTypes.find((d) => d.id === val);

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
                      setTemplateZoneDraftId(null);
                      setOfficeDraftKey(null);
                      setOfficeDraftConfig(null);
                    }}
                  >
                    {docTypes.map((dt) => (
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
                    requiresDesignatedAudience
                      ? "Mật/Tối mật bắt buộc Chỉ định nơi nhận và Viewer (không gửi Tất cả)."
                      : undefined
                  }
                >
                  <Select
                    onChange={(value) => {
                      if (value === "secret" || value === "top_secret") {
                        form.setFieldsValue({
                          ...(uploadOnly
                            ? { uploadAudience: "custom" }
                            : { receiverAudience: "custom" }),
                          viewerAudience: "custom",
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
                {uploadOnly && (
                  <Form.Item
                    label="Gửi tới"
                    name="uploadAudience"
                    style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                    rules={[
                      { required: true, message: "Vui lòng chọn phạm vi nhận" },
                    ]}
                  >
                    <Radio.Group
                      optionType="button"
                      buttonStyle="solid"
                      onChange={(event) => {
                        if (event.target.value === "public") {
                          form.setFieldsValue({
                            receiverBravoDepartmentId: undefined,
                            receiverBravoDepartmentIds: [],
                            receiverDepartmentId: undefined,
                            uploadRecipientUserIds: [],
                          });
                        }
                      }}
                    >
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
                {!uploadOnly && (
                  <Form.Item
                    label="Nơi nhận"
                    name="receiverAudience"
                    style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                    rules={[
                      { required: true, message: "Vui lòng chọn phạm vi nhận" },
                    ]}
                  >
                    <Radio.Group
                      optionType="button"
                      buttonStyle="solid"
                      onChange={(event) => {
                        if (event.target.value === "public") {
                          form.setFieldsValue({
                            receiverBravoDepartmentId: undefined,
                            receiverBravoDepartmentIds: [],
                            receiverDepartmentId: undefined,
                            uploadRecipientUserIds: [],
                          });
                        }
                      }}
                    >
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
                {((uploadOnly && watchedUploadAudience === "custom") ||
                  (!uploadOnly && watchedReceiverAudience === "custom")) && (
                  <>
                    <Form.Item
                      label="Phòng ban nhận"
                      name="receiverBravoDepartmentIds"
                      style={{ gridColumn: "span 1", minWidth: 0 }}
                      rules={[
                        {
                          validator: async (_, value) => {
                            const people =
                              form.getFieldValue("uploadRecipientUserIds") ??
                              [];
                            if (
                              (!Array.isArray(value) || value.length === 0) &&
                              (!Array.isArray(people) || people.length === 0)
                            ) {
                              throw new Error(
                                "Chọn ít nhất 1 phòng ban hoặc 1 người nhận",
                              );
                            }
                          },
                        },
                      ]}
                      help={
                        uploadOnly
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
                    <Form.Item
                      label="Người nhận cụ thể"
                      name="uploadRecipientUserIds"
                      style={{ gridColumn: "span 1", minWidth: 0 }}
                      rules={[
                        {
                          validator: async (_, value) => {
                            const depts =
                              form.getFieldValue("receiverBravoDepartmentIds") ??
                              [];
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
                      help="Có thể chọn thêm người ngoài các phòng ban trên."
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
                  name="viewerAudience"
                  style={{ gridColumn: isMobile ? "span 1" : "span 2" }}
                  initialValue="public"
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
                {watchedViewerAudience === "custom" && (
                  <>
                    <Form.Item
                      label="Phòng ban được xem"
                      name="viewerBravoDepartmentIds"
                      style={{ gridColumn: "span 1", minWidth: 0 }}
                      rules={
                        requiresDesignatedAudience
                          ? [
                              {
                                validator: async (_, value) => {
                                  const people =
                                    form.getFieldValue("viewerUserIds") ?? [];
                                  if (
                                    (!Array.isArray(value) ||
                                      value.length === 0) &&
                                    (!Array.isArray(people) ||
                                      people.length === 0)
                                  ) {
                                    throw new Error(
                                      "Chọn ít nhất 1 phòng ban hoặc 1 người được xem",
                                    );
                                  }
                                },
                              },
                            ]
                          : undefined
                      }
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
                          normalizeSelectSearchText(option?.label).includes(
                            normalizeSelectSearchText(input),
                          )
                        }
                        onChange={() => {
                          if (requiresDesignatedAudience) {
                            form.validateFields([
                              "viewerBravoDepartmentIds",
                              "viewerUserIds",
                            ]);
                          }
                        }}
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
                    <Form.Item
                      label="Người được xem"
                      name="viewerUserIds"
                      style={{ gridColumn: "span 1", minWidth: 0 }}
                      rules={
                        requiresDesignatedAudience
                          ? [
                              {
                                validator: async (_, value) => {
                                  const depts =
                                    form.getFieldValue(
                                      "viewerBravoDepartmentIds",
                                    ) ?? [];
                                  if (
                                    (!Array.isArray(value) ||
                                      value.length === 0) &&
                                    (!Array.isArray(depts) || depts.length === 0)
                                  ) {
                                    throw new Error(
                                      "Chọn ít nhất 1 phòng ban hoặc 1 người được xem",
                                    );
                                  }
                                },
                              },
                            ]
                          : undefined
                      }
                      help="Cá nhân được phép xem văn bản này."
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
                        onChange={() => {
                          if (requiresDesignatedAudience) {
                            form.validateFields([
                              "viewerBravoDepartmentIds",
                              "viewerUserIds",
                            ]);
                          }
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
              </div>
            </div>

            {/* Step 1: Nội dung — 2 tab (PDF trình ký / Biểu mẫu & HTML) */}
            <div
              className="content-card"
              style={{
                padding: 24,
                animation: "fadeIn 0.3s ease-in-out",
                display: currentStep === 1 ? "block" : "none",
              }}
            >
              <Tabs
                destroyOnHidden
                className="doc-create-no-underline-tabs"
                activeKey={contentTab}
                tabBarStyle={uploadOnly ? { display: "none" } : undefined}
                onChange={(k) => {
                  if (!uploadOnly) setContentTab(k as "pdf" | "template");
                }}
                items={[
                  {
                    key: "template",
                    label: "Soạn thảo văn bản",
                    children: (
                      <div>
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
                              <Space size="small" wrap>
                                <Upload
                                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                  maxCount={1}
                                  showUploadList={false}
                                  beforeUpload={uploadOfficeDraftDocx}
                                >
                                  <Button
                                    size="small"
                                    icon={<FileTextOutlined />}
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
                                  icon={<EditOutlined />}
                                  loading={zoneEditorPreparing}
                                  onClick={() =>
                                    void openOfficeDraftSignatureZoneEditor()
                                  }
                                >
                                  Vẽ vùng ký
                                </Button>
                              </Space>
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
                                  <FileTextOutlined
                                    style={{ color: "#6366f1" }}
                                  />
                                </p>
                                <p
                                  className="ant-upload-text"
                                  style={{ fontSize: 13, fontWeight: 700 }}
                                >
                                  Chưa có biểu mẫu? Tải file DOCX lên để soạn
                                  bằng ONLYOFFICE
                                </p>
                                <p
                                  className="ant-upload-hint"
                                  style={{ fontSize: 12, color: "#64748b" }}
                                >
                                  File tải lên sẽ được mở thành bản nháp, có thể
                                  chỉnh sửa và vẽ vùng ký như biểu mẫu có sẵn.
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
                              emptyText="Chọn loại văn bản có biểu mẫu DOCX hoặc tải file DOCX lên để soạn bằng ONLYOFFICE."
                            />
                          </Spin>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "pdf",
                    label: uploadOnly ? "Upload văn bản" : "Tải PDF trình ký",
                    children: (
                      <div>
                        <div
                          ref={uploadRef}
                          className="wizard-upload-wrapper"
                          style={{ marginBottom: 24 }}
                        >
                          <SectionHeader
                            color="#3b82f6"
                            icon={<PaperClipOutlined />}
                            title={
                              uploadOnly
                                ? "Upload file văn bản PDF"
                                : "Tệp đính kèm (Bắt buộc ít nhất 1 file PDF)"
                            }
                            badge="Tối đa 10"
                            badgeColor="blue"
                            mb={12}
                            extra={
                              fileList.length > 0 && (
                                <Space size="small">
                                  {fileList.length > 0 &&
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
                                    )}
                                </Space>
                              )
                            }
                          />
                          <Form.Item style={{ marginBottom: 0 }}>
                            <div style={{ position: "relative" }}>
                              <Upload.Dragger
                                accept={allowedDocAccept}
                                maxCount={10}
                                multiple
                                fileList={fileList}
                                onChange={({ fileList }) => {
                                  setFileList(fileList.slice(0, 10));
                                }}
                                itemRender={(originNode, file) =>
                                  renderPdfUploadListItem(originNode, file, {
                                    zoneCount:
                                      pendingSignatureZones[file.name ?? ""]
                                        ?.length ?? 0,
                                    onDrawZones: uploadOnly
                                      ? undefined
                                      : openZoneEditorFromFileList,
                                  })
                                }
                                beforeUpload={(file, fl) => {
                                  const currentCount = fileList.length;
                                  const newCount = fl.length;
                                  if (currentCount + newCount > 10) {
                                    message.error(
                                      "Bạn chỉ có thể đính kèm tối đa 10 tệp. Một số tệp đã bị chặn.",
                                    );
                                  }
                                  const allowedExts =
                                    generalSettings?.allowedExts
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
                                        : uploadOnly
                                          ? "Chỉ chấp nhận file văn bản định dạng .pdf"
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
                                  {uploadOnly
                                    ? "Tải lên file PDF văn bản"
                                    : "Tải lên file PDF trình ký"}
                                </p>
                                <p
                                  className="ant-upload-hint"
                                  style={{ fontSize: 11, color: "#94a3b8" }}
                                >
                                  {uploadOnly
                                    ? "Hệ thống lưu văn bản ở trạng thái nháp, không trình ký. Tối đa 10 file, Max 1GB/file."
                                    : "Hệ thống yêu cầu ít nhất 1 file .pdf để tiếp tục (Tối đa 10 file, Max 1GB/file)"}
                                </p>
                              </Upload.Dragger>
                            </div>
                          </Form.Item>
                        </div>
                      </div>
                    ),
                  },
                ]}
              />
            </div>

            {/* Step 2: Luồng ký */}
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
                    {
                      required: true,
                      message: "Vui lòng chọn luồng trình ký để tiếp tục",
                    },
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
                            Không có quy trình phù hợp với loại văn bản hoặc
                            phòng ban đã chọn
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
                                    {wf.WorkflowSteps?.length ?? 0} bước xử lý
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
                    {canEditWorkflow && (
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
                              Chỉnh sửa riêng VB này — trình ký tạo luồng mới;
                              「Lưu luồng」cập nhật mẫu chung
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
                                !workflowTemplateDirty || savingWorkflowTemplate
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
                            const stepName =
                              flowEditSteps.find((s) => s.id === stepId)
                                ?.name ?? "Bước";
                            showInfoNotification(
                              checked
                                ? `Đã bật Ký nháy — "${stepName}"`
                                : `Đã tắt Ký nháy — "${stepName}"`,
                              "Chỉ áp dụng khi trình ký văn bản này, không lưu vào mẫu luồng chung.",
                            );
                          }}
                          initialSignOverrides={stepInitialSignOverrides}
                          resolveAssigneeDisplayLabel={
                            resolveFlowStepAssigneeLabel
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
                            const displayOrder =
                              flowEditSteps
                                .sort((a, b) => a.order - b.order)
                                .findIndex((s) => s.id === flowStep.id) + 1;
                            return renderWorkflowStepAssigneeExtras(
                              stepView,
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
                          assigneeOptionsParams={workflowAssigneeOptionsParams}
                        />
                      </>
                    )}
                    {!canEditWorkflow && (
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
                    )}

                    {visibleSortedWfSteps.map((step, idx, arr) => {
                      const cfg =
                        ACTION_CFG[step.actionType] || ACTION_CFG.review;
                      const assigneeLabel = getAssigneeLabel(
                        step.assigneeType || "",
                        step.assigneeId,
                        step.id,
                        idx + 1,
                        step.actionType,
                      );
                      const subs = step.Assignees ?? [];
                      const hasSubs = subs.length > 0;
                      const hasSendBack = !!step.sendBackToStep;
                      const sendBackTarget = hasSendBack
                        ? arr.find((s) => s.stepOrder === step.sendBackToStep)
                        : null;

                      return (
                        <div key={step.id}>
                          {!canEditWorkflow && (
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
                                {idx + 1}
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
                                    {STEP_ACTION_LABEL[step.actionType] ??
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
                                    <span style={{ fontSize: 13 }}>👤</span>{" "}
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
                                          isWorkflowStepInitialSignOnly(step)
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
                                      .sort((a, b) => a.signOrder - b.signOrder)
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
                          )}

                          {!canEditWorkflow &&
                            renderWorkflowStepAssigneeExtras(step, idx + 1)}
                          {!canEditWorkflow && idx < arr.length - 1 && (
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
                                    borderRight: "6px solid transparent",
                                    borderTop: "8px solid #cbd5e1",
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          {!canEditWorkflow && idx === arr.length - 1 && (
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
                                  boxShadow: "0 2px 8px rgba(71,85,105,.25)",
                                }}
                              >
                                ■ KẾT THÚC
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {/* Leader picker được render inline ngay dưới bước tương ứng */}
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
                    <ApartmentOutlined style={{ fontSize: 48, opacity: 0.3 }} />
                    <p>Vui lòng chọn quy trình để xem chi tiết</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ─── Sidebar ───────────────────────────────────── */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Creator info */}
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
                  { label: "Họ và tên:", value: user?.fullName },
                  { label: "Phòng ban:", value: user?.departmentName },
                  { label: "Chức vụ:", value: user?.positionName },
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

            {/* Tips */}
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
                <li>• File trình ký dạng PDF đã được chèn ảnh chữ ký nháy.</li>
                <li>
                  • Nội dung văn bản rõ ràng, súc tích và tuân thủ thể thức của
                  Bateco.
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

      {/* ─── Sticky Footer ───────────────────────────────────────── */}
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
            {currentStep > 0 && STEPS[currentStep - 1]?.title
              ? `Quay lại: ${STEPS[currentStep - 1].title}`
              : "Quay lại"}
          </Button>
        </div>
        <div
          style={{ display: "flex", gap: 8, width: isMobile ? "100%" : "auto" }}
        >
          {!uploadOnly && (
            <Button
              size="middle"
              icon={<SaveOutlined />}
              loading={saving}
              onClick={handleSaveDraft}
              block={isMobile}
              style={{ borderRadius: 6, fontSize: 13 }}
            >
              {"Lưu nháp"}
            </Button>
          )}
          {currentStep < STEPS.length - 1 ? (
            <Button
              type="primary"
              size="middle"
              onClick={async () => {
                if (currentStep === 0) {
                  try {
                    await validateFirstStep();
                    setCurrentStep(1);
                    scrollToAnchor(uploadRef.current ?? stepTopRef.current);
                  } catch (e: any) {
                    if (e?.errorFields) {
                      message.error("Vui lòng điền đủ thông tin bắt buộc");
                    }
                  }
                } else if (currentStep === 1) {
                  if (contentTab === "pdf") {
                    const hasPdf = fileList.some(
                      (f) =>
                        f.name?.toLowerCase().endsWith(".pdf") ||
                        f.fileName?.toLowerCase().endsWith(".pdf"),
                    );
                    if (!hasPdf) {
                      message.warning(
                        "Vui lòng tải lên ít nhất 1 file PDF để có thể sang bước chọn luồng ký.",
                      );
                      return;
                    }
                  } else {
                    if (!officeDraftKey) {
                      messageApi.warning(
                        "Vui lòng chọn loại văn bản có biểu mẫu ONLYOFFICE.",
                      );
                      return;
                    }

                    // Kiểm tra nếu luồng có bước ký (hoặc chưa chọn luồng) mà chưa chèn vùng ký thì cảnh báo
                    const currentWorkflowId = form.getFieldValue("workflow");
                    const wf = workflows.find(
                      (w) => w.id === Number(currentWorkflowId),
                    );

                    // Mặc định là CẦN ký trừ khi đã chọn luồng và luồng ĐÓ khẳng định không cần ký.
                    const signRequired =
                      !wf ||
                      (wf.WorkflowSteps &&
                        wf.WorkflowSteps.some((s) =>
                          ["sign", "initial_sign", "approve"].includes(
                            s.actionType,
                          ),
                        ));

                    if (signRequired && !getExistingTemplateDraftId()) {
                      Modal.confirm({
                        title: "Lưu ý: Chưa chèn vùng ký",
                        content:
                          'Văn bản này có các bước yêu cầu ký/duyệt nhưng bạn chưa thực hiện "Chèn chữ ký" để vẽ vùng ký. Nếu tiếp tục, file PDF sẽ được tạo tự động mà không có vị trí ký. Bạn có chắc chắn muốn tiếp tục?',
                        okText: "Tiếp tục",
                        cancelText: "Quay lại chèn vùng ký",
                        centered: true,
                        onOk: () => {
                          setCurrentStep(2);
                          scrollToAnchor(stepTopRef.current);
                        },
                      });
                      return;
                    }
                  }
                  setCurrentStep(2);
                  scrollToAnchor(stepTopRef.current);
                } else {
                  setCurrentStep(2);
                  scrollToAnchor(stepTopRef.current);
                }
              }}
              block={isMobile}
              style={{ borderRadius: 6, padding: "0 24px", fontWeight: 600 }}
            >
              Tiếp theo <RightOutlined />
            </Button>
          ) : uploadOnly ? (
            <Button
              type="primary"
              size="middle"
              icon={<SaveOutlined />}
              loading={saving}
              onClick={handleUploadDocument}
              block={isMobile}
              style={{
                background: "var(--primary-gradient)",
                border: "none",
                borderRadius: 6,
                padding: "0 24px",
                fontWeight: 700,
              }}
            >
              {"Lưu văn bản"}
            </Button>
          ) : (
            <>
              <Button
                type="primary"
                size="middle"
                icon={<CheckCircleOutlined />}
                loading={publishing}
                onClick={handlePublishDirectly}
                block={isMobile}
                style={{
                  background: "#10b981",
                  border: "none",
                  borderRadius: 6,
                  padding: "0 24px",
                  fontWeight: 700,
                }}
              >
                {"Ban hành"}
              </Button>
              <Button
                type="primary"
                size="middle"
                icon={<SendOutlined />}
                loading={submitting}
                onClick={handleSubmit}
                block={isMobile}
                style={{
                  background: "var(--primary-gradient)",
                  border: "none",
                  borderRadius: 6,
                  padding: "0 24px",
                  fontWeight: 700,
                }}
              >
                {"Trình ký"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* ─── PDF Zone Editor Modal ───────────────────────────────────── */}
      <Modal
        title={
          selectedAttachmentUrl && selectedFileName
            ? "Vẽ vùng ký trên PDF"
            : "Tải PDF để vẽ vùng ký"
        }
        open={zoneEditorOpen}
        onCancel={closeZoneEditorModal}
        width="90vw"
        style={{ top: 20, maxWidth: 1200 }}
        footer={null}
        bodyStyle={
          selectedAttachmentUrl && selectedFileName
            ? {
                padding: 0,
                height: "calc(100vh - 140px)",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
              }
            : { padding: 24 }
        }
      >
        {zoneEditorOpen && (!selectedAttachmentUrl || !selectedFileName) ? (
          <div>
            <Upload.Dragger
              accept=".pdf"
              multiple={false}
              maxCount={1}
              showUploadList={false}
              beforeUpload={() => false}
              onChange={({ fileList: fl }) => {
                const raw = fl[fl.length - 1]?.originFileObj as
                  | File
                  | undefined;
                if (!raw) return;
                if (attachPdfToSignList(raw)) {
                  openZoneEditorWithPdfFile(raw, raw.name);
                  messageApi.success("Đã tải PDF — chuyển sang màn vẽ vùng ký");
                }
              }}
              style={{
                borderRadius: 12,
                background: "#fcfcfc",
                border: "1px dashed #cbd5e1",
              }}
            >
              <p
                className="ant-upload-drag-icon"
                style={{ fontSize: 28, marginBottom: 8 }}
              >
                <PaperClipOutlined style={{ color: "var(--primary)" }} />
              </p>
              <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
                Kéo thả file PDF vào đây
              </p>
              <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                Sau khi tải, màn hình vẽ vùng ký sẽ mở ngay trong cửa sổ này
                (cùng công cụ với tab «Tải PDF trình ký»).
              </p>
            </Upload.Dragger>
          </div>
        ) : null}
        {selectedAttachmentUrl && selectedFileName ? (
          <PDFZoneEditor
            key={selectedFileName}
            pdfUrl={selectedAttachmentUrl}
            initialZones={zoneEditorInitialZones}
            initialSignOnly={zoneEditorInitialSignOnly}
            onSaveZones={async (zones) => {
              try {
                if (zoneEditorDocumentId && zoneEditorAttachmentId) {
                  await documentService.saveAttachmentSignatureZones(
                    zoneEditorDocumentId,
                    zoneEditorAttachmentId,
                    zones,
                  );
                  messageApi.success(`✓ Đã lưu ${zones.length} vùng ký`);
                } else {
                  setPendingSignatureZones((prev) => ({
                    ...prev,
                    [selectedFileName]: zones,
                  }));
                  messageApi.success(
                    `✓ Đã lưu ${zones.length} vùng ký (sẽ được upload cùng tệp PDF)`,
                  );
                }
                closeZoneEditorModal();
              } catch {
                messageApi.error("Lỗi khi lưu vùng ký");
              }
            }}
            onClose={closeZoneEditorModal}
          />
        ) : null}
      </Modal>
    </div>
  );
};

export default DocumentCreatePage;
