import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Button,
  Tag,
  Descriptions,
  Timeline,
  Steps,
  Space,
  Modal,
  Input,
  message,
  Tooltip,
  Spin,
  Select,
  DatePicker,
  Drawer,
  InputNumber,
  Radio,
} from "antd";
import dayjs from "dayjs";
import {
  ArrowLeftOutlined,
  EditOutlined,
  SendOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  FieldTimeOutlined,
  UserOutlined,
  LockOutlined,
  ExclamationCircleOutlined,
  CheckOutlined,
  StopOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
  FilePdfOutlined,
  RobotOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import documentService from "@/services/documentService";
import { historyActorFullName } from "@/utils/historyActor";
import roleService, { Role } from "@/services/roleService";
import departmentService, { Department } from "@/services/departmentService";
import userService, { BackendUser } from "@/services/userService";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import publishingService from "@/services/publishingService";
import aiService from "@/services/aiService";
import { EOFFICE_DOCUMENTS_REFRESH } from "@/constants/events";
import { prepareDocumentContentForReadOnlyView } from "@/utils/documentTemplateHtml";
import { formatUserDepartmentName } from "@/utils/userDepartment";
import {
  buildBravoDepartmentNameMap,
  resolveBravoDepartmentName,
} from "@/utils/bravoDepartment";
import { isSubmitterRoleDuplicateStep } from "@/utils/workflowSubmitterSteps";
import { resolveDocumentStepInitialSign } from "@/utils/workflowStepSigning";

type DocStatus =
  | "draft"
  | "submitted"
  | "reviewing"
  | "approved"
  | "initial_signing"
  | "signing"
  | "signed"
  | "publishing"
  | "published"
  | "uploaded"
  | "rejected"
  | "cancelled"
  | "withdrawn"
  | "recalled"
  | "overdue";

const STATUS_MAP: Record<string, { color: string; label: string }> = {
  draft: { color: "default", label: "Nháp" },
  submitted: { color: "blue", label: "Đã trình" },
  reviewing: { color: "orange", label: "Đang duyệt" },
  approved: { color: "geekblue", label: "Đã duyệt" },
  initial_signing: { color: "gold", label: "Đang ký nháy" },
  signing: { color: "purple", label: "Đang ký" },
  signed: { color: "cyan", label: "Đã ký" },
  publishing: { color: "volcano", label: "Đang ban hành" },
  published: { color: "green", label: "Đã ban hành" },
  uploaded: { color: "green", label: "Đã upload" },
  rejected: { color: "red", label: "Từ chối" },
  cancelled: { color: "default", label: "Đã hủy" },
  withdrawn: { color: "default", label: "Đã thu hồi" },
  recalled: { color: "default", label: "Đã thu hồi" },
  overdue: { color: "magenta", label: "Quá hạn" },
};

const getActionLabel = (action: string) => {
  const labels: Record<string, string> = {
    submit: "Trình ký",
    review: "Xét duyệt",
    approve: "Ký duyệt",
    initial_sign: "Ký nháy",
    sign: "Ký số",
    publish: "Ban hành",
    reject: "Từ chối",
    reject_review: "Từ chối xét duyệt",
    reject_approve: "Từ chối ký duyệt",
    reject_initial: "Từ chối ký nháy",
    reject_sign: "Từ chối ký số",
    recall: "Thu hồi",
    update: "Cập nhật",
    upload_notify: "Gửi thông báo upload",
  };
  return labels[action] || action;
};

const getStepDisplayName = (step: any) => {
  const rawName = String(step?.stepName ?? "").trim();
  if (step?.actionType === "publish" && /ban\s*hành\s*ban/i.test(rawName)) {
    return "Ban hành";
  }
  return rawName || getActionLabel(step?.actionType) || step?.actionType;
};

const URGENCY_LABEL: Record<string, { text: string; color: string }> = {
  thuong: { text: "Thường", color: "default" },
  khan: { text: "Khẩn", color: "orange" },
  hoa_toc: { text: "Hỏa tốc", color: "red" },
};

const CONFIDENTIALITY_LABEL: Record<string, string> = {
  cong_khai: "Công khai",
  mat: "Mật",
  toi_mat: "Tối mật",
};

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const DocumentDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;

  const getBackRoute = () => {
    const path = location.pathname;
    if (path.startsWith("/archive/all")) return "/archive?tab=all";
    if (path.startsWith("/archive/incoming")) return "/archive?tab=incoming";
    if (path.startsWith("/archive/outgoing")) return "/archive?tab=outgoing";
    if (path.startsWith("/approvals/reviewing")) return "/approvals/reviewing";
    if (path.startsWith("/signatures/pending")) return "/signatures/pending";
    if (path.startsWith("/publishing/pending")) return "/publishing/pending";
    return "/documents";
  };

  const [recallModal, setRecallModal] = useState(false);
  const [recallReason, setRecallReason] = useState("");
  const [recallMode, setRecallMode] = useState<"draft" | "reopen">("reopen");
  const [recallToStepOrder, setRecallToStepOrder] = useState<number | null>(
    null,
  );
  const [recalling, setRecalling] = useState(false);
  const [extendModal, setExtendModal] = useState(false);
  const [extendApprovalId, setExtendApprovalId] = useState<number | null>(
    null,
  );
  const [extendMode, setExtendMode] = useState<"hours" | "date">("hours");
  const [extendHours, setExtendHours] = useState<number | null>(24);
  const [extendNewDeadline, setExtendNewDeadline] = useState<any>(null);
  const [extending, setExtending] = useState(false);
  const [doc, setDoc] = useState<any>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitCompleted, setSubmitCompleted] = useState(false);
  const [approveModal, setApproveModal] = useState(false);
  const [rejectModal, setRejectModal] = useState(false);
  const [approveComment, setApproveComment] = useState("");
  const [publishNumber, setPublishNumber] = useState("");
  const [publishDate, setPublishDate] = useState<any>(dayjs());
  const [rejectReason, setRejectReason] = useState("");
  const [acting, setActing] = useState(false);
  const [actionCompleted, setActionCompleted] = useState(false);
  const [delegateModal, setDelegateModal] = useState(false);
  const [delegateUserId, setDelegateUserId] = useState<number | null>(null);
  const [ensuringPublishPending, setEnsuringPublishPending] = useState(false);
  const ensurePublishAttemptedRef = useRef<Set<string>>(new Set());

  const [editPublishModal, setEditPublishModal] = useState(false);
  const [editPubNumber, setEditPubNumber] = useState("");
  const [editPubDate, setEditPubDate] = useState<any>(null);
  const [updatingPublish, setUpdatingPublish] = useState(false);
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [docSummary, setDocSummary] = useState("");
  const [docFileSummaries, setDocFileSummaries] = useState<
    Array<{ fileName: string; summary: string }>
  >([]);
  const [selectedPreviewAttachmentId, setSelectedPreviewAttachmentId] =
    useState<number | null>(null);
  const [bravoDeptNameById, setBravoDeptNameById] = useState<
    Map<number, string>
  >(new Map());
  const [addRecipientsVisible, setAddRecipientsVisible] = useState(false);
  const [additionalRecipientUsernames, setAdditionalRecipientUsernames] =
    useState<string[]>([]);
  const [addingRecipients, setAddingRecipients] = useState(false);

  const currentUser = useAuthStore((s) => s.user);

  const receiverDepartmentLabel = useMemo(() => {
    if (!doc) return "—";
    if ((doc.specificAssignees as any)?.__uploadAudience === "public") {
      return "Tất cả mọi người";
    }
    const bravoIds = Array.isArray((doc as any).receiverBravoDepartmentIds)
      ? (doc as any).receiverBravoDepartmentIds
      : [];
    const bravoNames = bravoIds
      .map((id: unknown) =>
        resolveBravoDepartmentName(Number(id), bravoDeptNameById),
      )
      .filter(Boolean);
    if (bravoNames.length) return bravoNames.join(", ");

    const localIds = Array.isArray((doc as any).receiverDepartmentIds)
      ? (doc as any).receiverDepartmentIds
      : [];
    const localNames = localIds
      .map((id: unknown) =>
        departments.find((dept) => dept.id === Number(id))?.name?.trim(),
      )
      .filter(Boolean);
    if (localNames.length) return localNames.join(", ");

    const fromApi =
      (doc as any).receiverDepartmentName?.trim() ||
      doc.ReceiverDepartment?.name?.trim();
    if (fromApi) return fromApi;
    const fromBravo = resolveBravoDepartmentName(
      doc.receiverBravoDepartmentId,
      bravoDeptNameById,
    );
    if (fromBravo) return fromBravo;
    const creatorFallback =
      (doc as any).creatorDepartmentName?.trim() ||
      formatUserDepartmentName(doc.Creator);
    return creatorFallback || "—";
  }, [doc, bravoDeptNameById, departments]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      documentService.getDocumentById(Number(id)),
      roleService.getRoles().catch(() => []),
      departmentService.getDepartments().catch(() => []),
      departmentService.getBravoTree().catch(() => ({ data: [] })),
      userService.getUsers({ limit: 1000 }).catch(() => ({ data: [] })),
    ])
      .then(([docRes, roleRes, deptRes, bravoRes, userRes]: any) => {
        const data = docRes.data ?? docRes;
        setDoc(data);
        setRoles(Array.isArray(roleRes) ? roleRes : []);
        setDepartments(Array.isArray(deptRes) ? deptRes : []);
        setBravoDeptNameById(buildBravoDepartmentNameMap(bravoRes?.data ?? []));
        setUsers(userRes.data || []);
        // Set breadcrumb label to document number
        if (data.documentNumber && id) {
          useUIStore.getState().setBreadcrumbLabel(id, data.documentNumber);
        }
      })
      .catch(() => message.error("Không thể tải thông tin văn bản"))
      .finally(() => setLoading(false));
  }, [id]);

  // Nếu văn bản đang ở bước "publishing" nhưng DB thiếu docApproval waiting cho bước publish,
  // frontend sẽ không bật nút Ban hành/Từ chối. Endpoint đảm bảo sẽ tạo lại record cần thiết.
  useEffect(() => {
    if (!doc || !doc.id) return;
    if (doc.status !== "publishing") return;
    const uId = currentUser?.id != null ? String(currentUser.id) : null;
    if (!uId) return;

    const attemptKey = `${doc.id}:${uId}:${doc.status}`;
    if (ensurePublishAttemptedRef.current.has(attemptKey)) return;

    const hasWaiting =
      Array.isArray(doc.DocApprovals) &&
      doc.DocApprovals.some(
        (a: any) =>
          String(a.approverUsername ?? a.approverId ?? "") === uId &&
          a.status === "waiting",
      );
    if (hasWaiting) return;
    if (ensuringPublishPending) return;

    // Chỉ self-heal cho người xử lý publish hiện tại (nếu có specific assignee).
    const publishStep = (doc.Workflow?.WorkflowSteps ?? []).find(
      (s: any) => s.actionType === "publish",
    );
    const specificAssigneeRaw = publishStep
      ? (doc as any)?.specificAssignees?.[String(publishStep.id)]
      : null;
    const specificAssignee =
      specificAssigneeRaw != null && specificAssigneeRaw !== ""
        ? String(specificAssigneeRaw)
        : "";
    if (specificAssignee && specificAssignee !== uId) return;

    ensurePublishAttemptedRef.current.add(attemptKey);
    setEnsuringPublishPending(true);
    documentService
      .ensurePublishPending(Number(doc.id))
      .then(async (resp: any) => {
        const ensured = Boolean(resp?.data?.ensured ?? resp?.ensured);
        // Chỉ reload khi backend thực sự có thay đổi, tránh loop GET/POST vô hạn.
        if (!ensured) return;
        try {
          const res: any = await documentService.getDocumentById(
            Number(doc.id),
          );
          setDoc(res.data ?? res);
        } catch {
          // ignore; sẽ reload lại ở các thao tác tiếp theo
        }
      })
      .catch(() => undefined)
      .finally(() => {
        setEnsuringPublishPending(false);
      });
  }, [doc?.id, doc?.status, currentUser?.id, ensuringPublishPending]);

  const status: DocStatus = doc?.status;

  const getAssigneeLabel = React.useCallback(
    (
      aType: string,
      aId?: number,
      stepId?: number,
      order?: number,
      actionType?: string,
    ): string => {
      // Bước Trình ký — hiển thị tên người tạo văn bản
      if (order === 1 && actionType === "submit") {
        const creatorName = doc?.Creator?.fullName?.trim();
        if (creatorName) return creatorName;
        const creatorKey = String(
          doc?.createdByUsername ??
            doc?.createdBy ??
            doc?.Creator?.username ??
            "",
        ).trim();
        if (creatorKey) {
          const matched = users.find(
            (u) =>
              String(u.id) === creatorKey ||
              String(u.username) === creatorKey,
          );
          if (matched?.fullName?.trim()) return matched.fullName.trim();
        }
        return "Người tạo";
      }
      const pickedId =
        stepId != null
          ? (doc as any)?.specificAssignees?.[String(stepId)]
          : null;
      if (pickedId) {
        const picked = users.find(
          (u) =>
            String(u.id) === String(pickedId) ||
            String(u.username) === String(pickedId),
        );
        if (picked?.fullName) return picked.fullName;
      }
      if (aType === "tgd") return "Tổng Giám đốc";
      if (aType === "ptgd") return "Phó Tổng Giám đốc";
      if (aType === "block_head") return "Trưởng khối";
      if (!aId) return "Chưa chọn";
      if (aType === "department_head") {
        const dept = departments.find((d) => d.id === Number(aId));
        return dept ? `TP. ${dept.name}` : `Phòng #${aId}`;
      }
      if (aType === "role") {
        const role = roles.find((r) => r.id === Number(aId));
        return role?.name ?? `Vai trò #${aId}`;
      }
      if (aType === "user") {
        const user = users.find((u) => String(u.id) === String(aId) || String(u.username) === String(aId));
        return user?.fullName ?? `Người dùng #${aId}`;
      }
      return `#${aId}`;
    },
    [doc, roles, departments, users],
  );

  const reloadDoc = async () => {
    const res: any = await documentService.getDocumentById(Number(id));
    setDoc(res.data ?? res);
  };

  useEffect(() => {
    if (!id) return;
    const handler = () => {
      void reloadDoc();
    };
    window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
  }, [id]);

  useEffect(() => {
    if (!id) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void reloadDoc();
      }
    };

    const intervalId = window.setInterval(refreshIfVisible, 15000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [id]);

  const documentContentPreviewHtml = useMemo(() => {
    const raw = (doc?.content ?? "").toString().trim();
    if (!raw) return "";
    return prepareDocumentContentForReadOnlyView(doc.content);
  }, [doc?.content]);

  const viewerDepartmentLabel = useMemo(() => {
    if (!doc) return "";
    const bravoIds = Array.isArray(
      (doc.specificAssignees as any)?.__viewerBravoDepartmentIds,
    )
      ? (doc.specificAssignees as any).__viewerBravoDepartmentIds
      : [];
    return bravoIds
      .map((id: unknown) =>
        resolveBravoDepartmentName(Number(id), bravoDeptNameById),
      )
      .filter(Boolean)
      .join(", ");
  }, [doc, bravoDeptNameById]);

  const renderEmailRecipientBadges = (
    recipients: unknown,
    allRecipients: boolean,
  ) => {
    if (allRecipients) {
      return <Tag color="blue">Tất cả mọi người</Tag>;
    }
    const emails = Array.isArray(recipients)
      ? recipients
          .map((value) => String(value ?? "").trim())
          .filter(Boolean)
      : [];
    if (!emails.length) return "—";
    const visibleEmails = emails.slice(0, isCompact ? 3 : 6);
    const hiddenEmails = emails.slice(visibleEmails.length);
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {visibleEmails.map((email) => (
          <Tag
            key={email}
            color="blue"
            style={{
              margin: 0,
              maxWidth: 260,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={email}
          >
            {email}
          </Tag>
        ))}
        {hiddenEmails.length > 0 && (
          <Tooltip
            title={
              <div style={{ maxWidth: 360 }}>
                {hiddenEmails.map((email) => (
                  <div key={email}>{email}</div>
                ))}
              </div>
            }
          >
            <Tag color="default" style={{ margin: 0, cursor: "help" }}>
              +{hiddenEmails.length}
            </Tag>
          </Tooltip>
        )}
      </div>
    );
  };

  const renderRecipientBadges = (value: unknown) => {
    const items = String(value ?? "")
      .split(/\s*[·,]\s*/)
      .map((item) => item.trim())
      .filter((item) => item && item !== "—");
    if (!items.length) return "—";

    const visibleItems = items.slice(0, isCompact ? 3 : 6);
    const hiddenItems = items.slice(visibleItems.length);
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {visibleItems.map((item) => (
          <Tag
            key={item}
            color="blue"
            style={{ margin: 0, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={item}
          >
            {item}
          </Tag>
        ))}
        {hiddenItems.length > 0 && (
          <Tooltip
            title={
              <div style={{ maxWidth: 360 }}>
                {hiddenItems.map((item) => <div key={item}>{item}</div>)}
              </div>
            }
          >
            <Tag color="default" style={{ margin: 0, cursor: "help" }}>
              +{hiddenItems.length}
            </Tag>
          </Tooltip>
        )}
      </div>
    );
  };

  const viewerUserLabel = useMemo(() => {
    if (!doc) return "";
    const raw = Array.isArray((doc.specificAssignees as any)?.__viewerUserIds)
      ? (doc.specificAssignees as any).__viewerUserIds
      : Array.isArray((doc.specificAssignees as any)?.__viewerUsernames)
        ? (doc.specificAssignees as any).__viewerUsernames
        : [];
    return raw
      .map((value: unknown) => {
        const key = String(value ?? "").trim();
        if (!key) return "";
        const matchedUser = users.find(
          (u) => String(u.id) === key || String(u.username) === key,
        );
        return matchedUser?.fullName?.trim() || key;
      })
      .filter(Boolean)
      .join(", ");
  }, [doc, users]);

  const getAttachmentUrl = (path?: string | null) => {
    if (!path) return "";
    const url =
      path.startsWith("/") || path.startsWith("http") ? path : `/${path}`;
    return encodeURI(url);
  };

  useEffect(() => {
    setSelectedPreviewAttachmentId(null);
  }, [doc?.id]);

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: 400,
        }}
      >
        <Spin size="large" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div style={{ textAlign: "center", padding: 80 }}>
        <ExclamationCircleOutlined style={{ fontSize: 48, color: "#ff4d4f" }} />
        <p style={{ marginTop: 16, fontSize: 16 }}>Không tìm thấy văn bản</p>
        <Button onClick={() => navigate(getBackRoute())}>Quay lại</Button>
      </div>
    );
  }

  const creatorUsername = String(
    doc.createdByUsername ??
      doc.createdBy ??
      doc.Creator?.username ??
      doc.Creator?.id ??
      "",
  );
  const creatorDisplayName = (() => {
    const fromDoc = String(doc.Creator?.fullName ?? "").trim();
    if (
      fromDoc &&
      (!creatorUsername ||
        fromDoc.toLowerCase() !== creatorUsername.toLowerCase())
    ) {
      return fromDoc;
    }
    const matched = users.find(
      (u) =>
        String(u.id) === creatorUsername ||
        String(u.username) === creatorUsername,
    );
    const fromUsers = String(matched?.fullName ?? "").trim();
    if (
      fromUsers &&
      (!creatorUsername ||
        fromUsers.toLowerCase() !== creatorUsername.toLowerCase())
    ) {
      return fromUsers;
    }
    return fromDoc || fromUsers || creatorUsername;
  })();
  const currentUsername = String(currentUser?.id ?? "");
  const canRecall =
    [
      "submitted",
      "reviewing",
      "approved",
      "initial_signing",
      "signing",
      "signed",
      "publishing",
      "overdue",
    ].includes(status) &&
    !!creatorUsername &&
    creatorUsername === currentUsername;
  const isDocumentOwner =
    !!creatorUsername && creatorUsername === currentUsername;
  const workflowSteps: any[] = doc.Workflow?.WorkflowSteps ?? [];
  const submitterFilterCtx = {
    submitterRoleCode: doc.Creator?.Role?.code,
    managerRoleId:
      doc.Creator?.Role?.code === "ROLE_MANAGER" ? doc.Creator.Role.id : null,
    employeeRoleId:
      doc.Creator?.Role?.code === "ROLE_EMPLOYEE" ? doc.Creator.Role.id : null,
    creatorDepartmentId: doc.Creator?.departmentId ?? null,
  };
  const visibleWorkflowSteps = workflowSteps.filter(
    (s) => !isSubmitterRoleDuplicateStep(s, submitterFilterCtx),
  );
  const isAdminOrOwner =
    isDocumentOwner ||
    ["ADMIN", "ROLE_ADMIN"].includes(currentUser?.role as any);
  const canAddPublishRecipients =
    doc?.status === "published" && isAdminOrOwner;
  const docApprovals: any[] = doc.DocApprovals ?? [];
  const waitingApprovals = docApprovals.filter(
    (a: any) => a.status === "waiting",
  );
  const canExtendDeadline = isAdminOrOwner && waitingApprovals.length > 0;
  const docSignatures: any[] = doc.DocSignatures ?? [];
  const docHistories: any[] = doc.DocHistories ?? [];
  const attachments: any[] = doc.DocAttachments ?? [];
  const latestUploadNotify = [...docHistories]
    .filter((item) => item.action === "upload_notify")
    .sort(
      (a, b) =>
        new Date(b.createdAt ?? 0).getTime() -
        new Date(a.createdAt ?? 0).getTime(),
    )[0];
  const uploadNotifyData = latestUploadNotify?.newData ?? null;
  const storedUploadAudience = (doc.specificAssignees as any)?.__uploadAudience;
  const uploadAudienceType = (uploadNotifyData?.audienceType ??
    storedUploadAudience) as
    | "public"
    | "department"
    | "private"
    | "mixed"
    | undefined;
  const uploadNotifyRecipients: Array<{
    id: number;
    fullName?: string | null;
    email?: string | null;
    emailSent?: boolean;
    emailEligible?: boolean;
  }> = Array.isArray(uploadNotifyData?.recipients)
    ? uploadNotifyData.recipients
    : [];
  const uploadRecipientUserIds = Array.isArray(
    (doc.specificAssignees as any)?.__uploadRecipientUsernames,
  )
    ? ((doc.specificAssignees as any).__uploadRecipientUsernames as unknown[])
        .map((value) => String(value ?? "").trim())
        .filter((value) => !!value)
    : Array.isArray((doc.specificAssignees as any)?.__uploadRecipientUserIds)
      ? ((doc.specificAssignees as any).__uploadRecipientUserIds as unknown[])
          .map((value) => String(value ?? "").trim())
          .filter((value) => !!value)
      : [];
  const uploadRecipientLabel = uploadRecipientUserIds.length
    ? uploadRecipientUserIds
        .map((userId) => {
          const key = String(userId);
          const matchedUser = users.find(
            (u) => String(u.id) === key || String(u.username) === key,
          );
          const notifiedRecipient = uploadNotifyRecipients.find(
            (recipient) =>
              String((recipient as any).username ?? recipient.id) === key,
          );
          return (
            matchedUser?.fullName?.trim() ||
            notifiedRecipient?.fullName?.trim() ||
            notifiedRecipient?.email?.trim() ||
            key
          );
        })
        .join(", ")
    : uploadNotifyRecipients.length
      ? uploadNotifyRecipients
          .map(
            (recipient) =>
              recipient.fullName?.trim() ||
              recipient.email?.trim() ||
              `User #${recipient.id}`,
          )
          .join(", ")
      : "";
  const workflowParticipantLabel = Array.from(
    new Set(
      [
        doc.Creator?.fullName?.trim() || doc.createdByUsername,
        ...docApprovals.map((approval: any) =>
          approval.Approver?.fullName?.trim() || approval.approverUsername,
        ),
        ...docSignatures.map((signature: any) =>
          signature.Signer?.fullName?.trim() || signature.signerUsername,
        ),
      ].filter(Boolean),
    ),
  ).join(", ");
  const publishedRecipientNameLabel = Array.isArray(
    doc.DocPublish?.emailRecipients,
  )
    ? doc.DocPublish.emailRecipients
        .map((email: unknown) => {
          const normalizedEmail = String(email ?? "").trim().toLowerCase();
          return users.find(
            (user) => user.email?.trim().toLowerCase() === normalizedEmail,
          )?.fullName?.trim();
        })
        .filter(Boolean)
        .join(", ")
    : "";
  const recipientAndWorkflowLabel = Array.from(
    new Set(
      `${uploadRecipientLabel}, ${publishedRecipientNameLabel}, ${workflowParticipantLabel}`
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ).join(", ");
  const uploadEmailEligibleTotal =
    uploadNotifyData?.emailEligible ??
    (uploadNotifyRecipients.filter((recipient) => recipient.emailEligible === true)
      .length ||
      uploadNotifyData?.emailed ||
      0);
  const hasUploadReceiver = Boolean(
    doc.receiverDepartmentId ||
    doc.receiverBravoDepartmentId ||
    (Array.isArray((doc as any).receiverDepartmentIds) &&
      (doc as any).receiverDepartmentIds.length > 0) ||
    (Array.isArray((doc as any).receiverBravoDepartmentIds) &&
      (doc as any).receiverBravoDepartmentIds.length > 0),
  );
  const uploadAudienceLabel =
    uploadAudienceType === "public"
      ? "Tất cả mọi người"
      : uploadAudienceType === "mixed"
        ? "Phòng ban + người cụ thể"
        : uploadAudienceType === "private"
          ? "Người nhận cụ thể"
          : uploadAudienceType === "department"
            ? "Phòng ban"
            : doc.status === "uploaded"
              ? hasUploadReceiver
                ? "Phòng ban"
                : "Tất cả mọi người"
              : "—";
  const uploadStorageLabel =
    uploadAudienceType === "public"
      ? "Tất cả mọi người"
      : uploadAudienceType === "private"
      ? recipientAndWorkflowLabel || "Người nhận cụ thể"
      : uploadAudienceType === "mixed"
        ? [receiverDepartmentLabel, recipientAndWorkflowLabel]
            .filter(Boolean)
            .join(" · ") || "Phòng ban + người cụ thể"
        : (receiverDepartmentLabel === "Người nhận cụ thể" ||
            !hasUploadReceiver) &&
            recipientAndWorkflowLabel
          ? recipientAndWorkflowLabel
        : doc?.status === "uploaded" &&
            !hasUploadReceiver
          ? "Tất cả mọi người"
          : receiverDepartmentLabel;

  const handleAddPublishRecipients = async () => {
    if (!doc?.id || !additionalRecipientUsernames.length) return;
    setAddingRecipients(true);
    try {
      await publishingService.addPublishRecipients(
        Number(doc.id),
        additionalRecipientUsernames,
      );
      message.success("Đã thêm người nhận vào văn bản");
      setAddRecipientsVisible(false);
      setAdditionalRecipientUsernames([]);
      const refreshed = await documentService.getDocumentById(Number(doc.id));
      setDoc(refreshed.data ?? refreshed);
    } catch (error: any) {
      message.error(error?.response?.data?.message || "Không thể thêm người nhận");
    } finally {
      setAddingRecipients(false);
    }
  };
  const isPublicAudience = storedUploadAudience === "public";
  const visibleUploadNotifyRecipients = uploadNotifyRecipients.slice(0, 12);
  const hiddenUploadNotifyCount = Math.max(
    uploadNotifyRecipients.length - visibleUploadNotifyRecipients.length,
    0,
  );
  const isUploadedDocument =
    doc.status === "uploaded" || (!doc.workflowId && !doc.officeDraftKey);
  const canRecallDocument = canRecall;
  const recallStepOptions = visibleWorkflowSteps.filter(
    (s: any) =>
      s.actionType !== "submit" &&
      Number(s.stepOrder) <= Number(doc.currentStep ?? 0),
  );
  const overdueRecallStepOrder =
    doc.status === "overdue" && doc.currentStep != null
      ? Number(doc.currentStep)
      : null;
  const signingPdfAttachments = attachments
    .filter((f: any) => {
      const name = String(f.fileName ?? f.name ?? "").toLowerCase();
      const type = String(f.fileType ?? "").toLowerCase();
      return type === "pdf" || name.endsWith(".pdf");
    })
    .sort((a: any, b: any) => {
      const aHasZones = Array.isArray(a.signatureZones) && a.signatureZones.length > 0;
      const bHasZones = Array.isArray(b.signatureZones) && b.signatureZones.length > 0;
      if (aHasZones !== bHasZones) return aHasZones ? -1 : 1;
      return Number(b.id ?? 0) - Number(a.id ?? 0);
    });
  const selectedSigningPdf =
    signingPdfAttachments.find(
      (f: any) => Number(f.id) === selectedPreviewAttachmentId,
    ) ?? signingPdfAttachments[0];
  const selectedSigningPdfUrl = getAttachmentUrl(selectedSigningPdf?.filePath);
  const hasDocxAttachment = attachments.some((f: any) => {
    const name = String(f.fileName ?? f.name ?? "").toLowerCase();
    const type = String(f.fileType ?? "").toLowerCase();
    return type === "docx" || name.endsWith(".docx");
  });

  const getApprovalsForStep = (stepId: number) =>
    docApprovals.filter((a: any) => a.stepId === stepId);

  const publishStep = visibleWorkflowSteps.find(
    (s: any) => s.actionType === "publish",
  );
  const hasPublishStep = !!publishStep;
  const publishStepApprovals = publishStep
    ? getApprovalsForStep(publishStep.id)
    : [];
  const hasPublishCompletionRecord = publishStepApprovals.some(
    (a: any) =>
      a.status === "done" &&
      ["approved", "published"].includes(String(a.action)),
  );

  const displayStatus: DocStatus = (() => {
    if (status === "approved" && hasPublishStep) {
      return doc.DocPublish || hasPublishCompletionRecord
        ? "published"
        : "publishing";
    }
    return status;
  })();

  const statusInfo = displayStatus
    ? (STATUS_MAP[displayStatus] ?? { color: "default", label: displayStatus })
    : { color: "default", label: "" };

  const COMPLETED_STATUSES: DocStatus[] = hasPublishStep
    ? ["signed", "published"]
    : ["approved", "signed", "published"];

  const getStepStatus = (
    step: any,
    _idx: number,
  ): "done" | "current" | "pending" | "rejected" => {
    if (COMPLETED_STATUSES.includes(displayStatus)) return "done";

    // Nếu văn bản bị từ chối, reset toàn bộ roadmap về trạng thái chờ (pending)
    // để tạo cảm giác quy trình được làm mới từ đầu.
    if (displayStatus === "rejected") return "pending";

    const docCurrentStep = doc.currentStep ?? 1;
    const stepApprovals = getApprovalsForStep(step.id);

    // Steps beyond the current step are 'pending'
    if (step.stepOrder > docCurrentStep) return "pending";

    // Check approval records for this step
    if (stepApprovals.length > 0) {
      const hasDone = stepApprovals.some(
        (a: any) => a.status === "done" && a.action !== "reset",
      );
      if (hasDone) return "done";
      const hasWaiting = stepApprovals.some((a: any) => a.status === "waiting");
      if (hasWaiting) return "current";
    }

    // Fallback to currentStep
    if (step.stepOrder < docCurrentStep) return "done";
    if (step.stepOrder === docCurrentStep) return "current";
    return "pending";
  };

  const currentStepIdx = COMPLETED_STATUSES.includes(displayStatus)
    ? visibleWorkflowSteps.length
    : displayStatus === "rejected"
      ? 0
      : visibleWorkflowSteps.findIndex((s, i) => {
          const st = getStepStatus(s, i);
          return st === "current" || st === "rejected";
        });

  const getSignatureForStep = (stepId: number) => {
    const signerKeys = getApprovalsForStep(stepId)
      .map((approval: any) =>
        String(approval.approverUsername ?? approval.approverId ?? ""),
      )
      .filter((signerId: string) => !!signerId);
    if (!signerKeys.length) return null;
    return (
      docSignatures.find((signature: any) =>
        signerKeys.includes(
          String(signature.signerUsername ?? signature.signerId ?? ""),
        ),
      ) ?? null
    );
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await documentService.submitDoc(Number(id));
      message.success("Đã trình ký văn bản");
      setSubmitCompleted(true);
      await new Promise((resolve) => setTimeout(resolve, 700));
      // Reload document
      const res: any = await documentService.getDocumentById(Number(id));
      setDoc(res.data ?? res);
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Trình ký thất bại");
    } finally {
      setSubmitting(false);
      setSubmitCompleted(false);
    }
  };

  const handleRecall = async () => {
    if (!recallReason.trim()) {
      message.error("Vui lòng nhập lý do thu hồi");
      return;
    }
    if (recallMode === "reopen" && recallToStepOrder == null) {
      message.error("Vui lòng chọn bước muốn mở lại");
      return;
    }
    setRecalling(true);
    try {
      await documentService.recallDoc(Number(id), {
        reason: recallReason.trim(),
        mode: recallMode,
        ...(recallMode === "reopen" && recallToStepOrder != null
          ? { toStepOrder: recallToStepOrder }
          : {}),
      });
      message.success(
        recallMode === "draft"
          ? "Đã thu hồi về Nháp"
          : "Đã mở lại bước để trình tiếp",
      );
      setRecallModal(false);
      setRecallReason("");
      setRecallToStepOrder(null);
      const res: any = await documentService.getDocumentById(Number(id));
      setDoc(res.data ?? res);
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Thu hồi văn bản thất bại");
    } finally {
      setRecalling(false);
    }
  };

  const handleExtendDeadline = async () => {
    if (extendApprovalId == null) {
      message.error("Vui lòng chọn bước ký cần gia hạn");
      return;
    }
    const payload: { newDeadline?: string; extendHours?: number } = {};
    if (extendMode === "hours") {
      if (!extendHours || extendHours < 1) {
        message.error("Vui lòng nhập số giờ gia hạn hợp lệ");
        return;
      }
      payload.extendHours = extendHours;
    } else {
      if (!extendNewDeadline) {
        message.error("Vui lòng chọn thời hạn mới");
        return;
      }
      payload.newDeadline = extendNewDeadline.toISOString();
    }
    setExtending(true);
    try {
      await documentService.extendApprovalDeadline(
        Number(id),
        extendApprovalId,
        payload,
      );
      message.success("Gia hạn deadline thành công");
      setExtendModal(false);
      setExtendApprovalId(null);
      setExtendNewDeadline(null);
      const res: any = await documentService.getDocumentById(Number(id));
      setDoc(res.data ?? res);
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(
        err?.response?.data?.message ?? "Gia hạn deadline thất bại",
      );
    } finally {
      setExtending(false);
    }
  };

  // Check if current user is the pending approver (chỉ cho phép khi văn bản đang ở bước xử lý hợp lệ)
  const userId = currentUser?.id != null ? String(currentUser.id) : null;
  const pendingApproval =
    userId &&
    docApprovals.find(
      (a: any) =>
        String(a.approverUsername ?? a.approverId ?? "") === userId &&
        a.status === "waiting",
    );
  const currentStepData =
    pendingApproval && workflowSteps
      ? workflowSteps.find((s: any) => s.id === pendingApproval.stepId)
      : null;
  const currentActionType = currentStepData?.actionType || "approve";
  const docStepSignOverrides =
    doc?.stepInitialSignOverrides &&
    typeof doc.stepInitialSignOverrides === "object"
      ? (doc.stepInitialSignOverrides as Record<string, boolean>)
      : undefined;
  const stepWantsInitialSign = resolveDocumentStepInitialSign(
    currentStepData,
    docStepSignOverrides,
  );

  const ALLOW_ACTION_STATUSES: DocStatus[] = [
    "reviewing",
    "initial_signing",
    "signing",
    "publishing",
  ];
  const isPendingApprover = Boolean(
    pendingApproval && ALLOW_ACTION_STATUSES.includes(status),
  );

  const allowDelegateAction = [
    "approve",
    "sign",
    "review",
    "initial_sign",
  ].includes(currentActionType);
  const allowDelegateRole =
    currentUser?.role === "MANAGER" || currentUser?.role === "DIRECTOR";
  const canDelegate =
    isPendingApprover && allowDelegateAction && allowDelegateRole;
  const delegateCandidates: BackendUser[] = (users || []).filter(
    (u: BackendUser) =>
      String(u.id) !== String(currentUser?.id ?? "") &&
      u.Role?.code === "ROLE_" + currentUser?.role,
  );

  const handleApprove = async () => {
    if (currentActionType === "publish" && !publishNumber.trim()) {
      message.warning("Vui lòng nhập số ban hành");
      return;
    }
    setActing(true);
    try {
      const res: any = await documentService.approveDoc(
        Number(id),
        approveComment || undefined,
      );

      let successMsg = "";
      const docName = doc?.documentNumber || "văn bản";

      if (currentActionType === "publish") {
        successMsg = `Đã ban hành ${docName} thành công`;
        if (
          res?.email?.sent &&
          Array.isArray(res.email.recipients) &&
          res.email.recipients.length
        ) {
          successMsg += ` — Đã gửi email tới: ${res.email.recipients.join(", ")}`;
        }
      } else if (currentActionType === "sign") {
        successMsg = `Ký duyệt ${docName} thành công`;
      } else if (currentActionType === "review") {
        successMsg = `Xét duyệt ${docName} thành công`;
      } else {
        successMsg = `Phê duyệt ${docName} thành công`;
      }

      message.success(successMsg);
      if (currentActionType === "publish" && res?.email?.hint) {
        message.warning(res.email.hint);
      }
      setApproveModal(false);
      setApproveComment("");
      setActionCompleted(true);
      await new Promise((resolve) => setTimeout(resolve, 700));
      await reloadDoc();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Thao tác thất bại");
    } finally {
      setActing(false);
      setActionCompleted(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      message.error("Vui lòng nhập lý do từ chối");
      return;
    }
    setActing(true);
    try {
      await documentService.rejectDoc(Number(id), rejectReason);
      const docName = doc?.documentNumber || "văn bản";
      const actionText =
        currentActionType === "publish"
          ? "từ chối ban hành"
          : currentActionType === "sign"
            ? "từ chối ký duyệt"
            : currentActionType === "review"
              ? "từ chối xét duyệt"
              : "từ chối";

      message.success(`Đã ${actionText} ${docName}`);
      setRejectModal(false);
      setRejectReason("");
      await reloadDoc();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Thao tác thất bại");
    } finally {
      setActing(false);
    }
  };

  const handleDelegate = async () => {
    if (!delegateUserId) {
      message.error("Vui lòng chọn người nhận ký hộ");
      return;
    }
    setActing(true);
    try {
      await documentService.delegateDoc(Number(id), delegateUserId);
      message.success("Đã chuyển văn bản cho người khác ký hộ");
      setDelegateModal(false);
      setDelegateUserId(null);
      await reloadDoc();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Chuyển ký hộ thất bại");
    } finally {
      setActing(false);
    }
  };

  const handleDownload = (path: string) => {
    if (!path) return;
    window.open(getAttachmentUrl(path), "_blank");
  };

  const openEditPublishModal = () => {
    if (!doc?.DocPublish) return;
    setEditPubNumber(doc.DocPublish.publishNumber || "");
    setEditPubDate(
      doc.DocPublish.publishDate ? dayjs(doc.DocPublish.publishDate) : null,
    );
    setEditPublishModal(true);
  };

  const handleUpdatePublishInfo = async () => {
    if (!editPubNumber.trim() || editPubNumber.trim().length < 2) {
      message.error("Vui lòng nhập số ban hành hợp lệ (ít nhất 2 ký tự)");
      return;
    }
    if (!editPubDate || !editPubDate.isValid()) {
      message.error(
        "Vui lòng chọn ngày ban hành đúng định dạng (VD: 31/03/2026)",
      );
      return;
    }

    setUpdatingPublish(true);
    try {
      await publishingService.updatePublishInfo(Number(id), {
        publishNumber: editPubNumber,
        publishDate: editPubDate.format("YYYY-MM-DD"),
      });
      message.success("Cập nhật thông tin ban hành thành công");
      setEditPublishModal(false);
      await reloadDoc();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Cập nhật thất bại");
    } finally {
      setUpdatingPublish(false);
    }
  };

  // Build timeline items from DocHistories + DocApprovals + DocSignatures
  const handleSummarize = async () => {
    setIsSummarizing(true);
    setSummaryVisible(true);
    setDocFileSummaries([]);
    try {
      const pdfAttachments = attachments.filter((file: any) => {
        const name = String(file.fileName ?? "").toLowerCase();
        return String(file.fileType ?? "").toLowerCase() === "pdf" || name.endsWith(".pdf");
      });
      if (pdfAttachments.length > 1) {
        const results = await Promise.all(
          pdfAttachments.map((file: any) => aiService.summarize(Number(id), Number(file.id))),
        );
        setDocFileSummaries(
          results.map((res, index) => ({
            fileName: res.fileName || pdfAttachments[index].fileName || `Tệp ${index + 1}`,
            summary: res.summary || "Không có nội dung tóm tắt.",
          })),
        );
        setDocSummary("");
      } else {
        const res = await aiService.summarize(
          Number(id),
          pdfAttachments.length === 1 ? Number(pdfAttachments[0].id) : undefined,
        );
        setDocSummary(res.summary);
      }
    } catch (err: any) {
      const errorMessage =
        err?.response?.data?.message ||
        err?.message ||
        "Lỗi khi tải bản tóm tắt AI. Vui lòng thử lại sau.";
      setDocSummary(errorMessage);
      message.error("Không thể tóm tắt văn bản");
    } finally {
      setIsSummarizing(false);
    }
  };

  const buildTimeline = () => {
    const items: {
      time: string;
      color: string;
      title: string;
      desc: string;
    }[] = [];

    docHistories.forEach((h: any) => {
      const actionMap: Record<string, string> = {
        submit: "Trình ký",
        approve: "Ký duyệt",
        review: "Xét duyệt",
        initial_sign: "Ký nháy",
        initial_signing: "Ký nháy",
        reject: "Từ chối",
        reject_review: "Từ chối xét duyệt",
        reject_approve: "Từ chối ký duyệt",
        reject_initial: "Từ chối ký nháy",
        reject_sign: "Từ chối ký số",
        sign: "Ký số",
        publish: "Ban hành",
        create: "Tạo văn bản",
        upload: "Upload văn bản",
        recall: "Thu hồi",
        update: "Cập nhật",
        delegate: "Chuyển ký hộ",
        send_back: "Trả lại/Từ chối",
        overdue: "Quá hạn",
        resubmit_overdue: "Trình lại văn bản quá hạn",
        confirm_coords: "Xác nhận tọa độ",
        delegate_confirm: "Xác nhận ký hộ",
        update_publish_info: "Cập nhật thông tin ban hành",
        extend_deadline: "Gia hạn deadline",
        upload_notify: "Gửi thông báo upload",
        upload_attachment: "Tải tệp bổ sung",
        delete_attachment: "Xóa tệp bổ sung",
        comment: "Nhận xét",
      };
      const colorMap: Record<string, string> = {
        submit: "blue",
        approve: "green",
        review: "blue",
        initial_sign: "gold",
        initial_signing: "gold",
        reject: "red",
        reject_review: "red",
        reject_approve: "red",
        reject_initial: "red",
        reject_sign: "red",
        sign: "purple",
        publish: "green",
        create: "gray",
        upload: "blue",
        recall: "orange",
        update: "blue",
        delegate: "orange",
        send_back: "orange",
        overdue: "red",
        resubmit_overdue: "blue",
        confirm_coords: "blue",
        delegate_confirm: "green",
        upload_attachment: "#06b6d4",
        delete_attachment: "#f59e0b",
        comment: "#3b82f6",
        upload_notify: "blue",
        update_publish_info: "blue",
        extend_deadline: "orange",
      };
      const actionKey = String(h.action ?? "")
        .trim()
        .toLowerCase();
      const descText = String(h.description ?? "");
      const displayActionKey =
        actionKey === "reject_sign" &&
        /bước\s+"[^"]*(xét duyệt|ký duyệt|phê duyệt)/i.test(descText)
          ? "reject_approve"
          : actionKey === "reject_sign" &&
              /bước\s+"[^"]*ký nháy/i.test(descText)
            ? "reject_initial"
            : actionKey;
      const displayDescription =
        displayActionKey === "reject_approve"
          ? descText
              .replace(/Từ chối ký số/g, "Từ chối ký duyệt")
              .replace(/từ chối ký số/g, "từ chối ký duyệt")
          : displayActionKey === "reject_initial"
            ? descText
                .replace(/Từ chối ký số/g, "Từ chối ký nháy")
                .replace(/từ chối ký số/g, "từ chối ký nháy")
            : descText;
      items.push({
        time: h.createdAt,
        color: colorMap[displayActionKey] ?? "gray",
        title: actionMap[displayActionKey] ?? (displayActionKey || "Thao tác"),
        desc: `${historyActorFullName(h)} — ${displayDescription}`,
      });
    });

    if (
      doc.status === "uploaded" &&
      !docHistories.some(
        (h: any) =>
          String(h.action ?? "")
            .trim()
            .toLowerCase() === "upload",
      )
    ) {
      items.push({
        time: latestUploadNotify?.createdAt ?? doc.updatedAt ?? doc.createdAt,
        color: "blue",
        title: "Upload văn bản",
        desc: `${doc.Creator?.fullName || creatorDisplayName} — Upload văn bản lên hệ thống`,
      });
    }

    // If no histories, show at least the creation event
    if (items.length === 0) {
      items.push({
        time: doc.createdAt,
        color: "gray",
        title: "Tạo văn bản",
        desc: `${doc.Creator?.fullName || creatorDisplayName} — Tạo bản nháp`,
      });
    }

    return items;
  };

  const timelineItems = buildTimeline();
  const stepNameById = new Map(
    visibleWorkflowSteps.map((s: any) => [s.id, getStepDisplayName(s)]),
  );
  const signerComments = docApprovals
    .filter(
      (a: any) =>
        a.status === "done" && String(a.comment ?? "").trim().length > 0,
    )
    .map((a: any) => ({
      id: a.id,
      comment: String(a.comment).trim(),
      actor:
        a.Approver?.fullName ||
        historyActorFullName({ username: a.approverUsername }) ||
        a.approverUsername ||
        "Người xử lý",
      stepName: stepNameById.get(a.stepId) || "Bước xử lý",
      actedAt: a.actedAt,
    }))
    .sort(
      (a: any, b: any) =>
        new Date(a.actedAt ?? 0).getTime() - new Date(b.actedAt ?? 0).getTime(),
    );
  const isSearchView = location.pathname.startsWith("/archive");
  const renderAiSummary = (
    summary: string,
    options: { showMetadata?: boolean; showContent?: boolean } = {},
  ) => {
    const showMetadata = options.showMetadata !== false;
    const showContent = options.showContent !== false;
    const [metaRaw = "", contentRaw = ""] = String(summary ?? "").split(
      /\n\s*Nội dung chính:\s*\n/i,
    );
    const metaText = metaRaw.replace(/^\s*Thông tin văn bản:\s*/i, "").trim();
    const metaLines = metaText
      .split("\n")
      .map((line) => line.replace(/^[-•]\s*/, "").trim())
      .filter(Boolean);
    const contentLines = (contentRaw || (showMetadata ? metaRaw : ""))
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.replace(/^\d+[.)]\s*/, ""))
      .filter((line) => !/^#?\s*tóm tắt văn bản\s*:?[.!]?$/i.test(line));

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {showMetadata && metaLines.length > 0 && (
          <div
            style={{
              border: "1px solid #dbeafe",
              background: "linear-gradient(180deg, #ffffff 0%, #f8fbff 100%)",
              borderRadius: 14,
              padding: 14,
            }}
          >
            <div
              style={{ fontWeight: 700, color: "#1e293b", marginBottom: 10 }}
            >
              Thông tin văn bản
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {metaLines.map((line, index) => {
                const [label, ...rest] = line.split(":");
                return (
                  <div
                    key={index}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "150px 1fr",
                      gap: 10,
                    }}
                  >
                    <span style={{ color: "#64748b" }}>{label}</span>
                    <strong style={{ color: "#0f172a", fontWeight: 600 }}>
                      {rest.join(":").trim() || "—"}
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showContent && contentLines.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontWeight: 700, color: "#1e293b" }}>
              Nội dung chính
            </div>
            {contentLines.slice(0, 10).map((line, index) => (
              <div
                key={index}
                style={{
                  display: "flex",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                }}
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: "#eef2ff",
                    color: "#4f46e5",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {index + 1}
                </span>
                <span style={{ color: "#334155", lineHeight: 1.6 }}>
                  {line}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <div
        className="page-header"
        style={
          isCompact
            ? { flexDirection: "column", alignItems: "stretch", gap: 12 }
            : undefined
        }
      >
        <div className="flex items-center gap-4">
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate(getBackRoute())}
          />
          <div>
            <div className="flex items-center gap-3">
              <h1 className="page-title mb-0">{doc.documentNumber}</h1>
              <Tag color={statusInfo.color} style={{ fontSize: 12 }}>
                {statusInfo.label}
              </Tag>
            </div>
            <p className="page-subtitle">{doc.title}</p>
          </div>
        </div>
        <Space
          direction={isCompact ? "vertical" : "horizontal"}
          style={isCompact ? { width: "100%" } : undefined}
        >
          <Tooltip title={"Tải tệp đính kèm"}>
            <Button
              block={isCompact}
              icon={<DownloadOutlined />}
              onClick={() => {
                // Tải file PDF chính (thường là file đầu tiên)
                const mainPdf = attachments.find(
                  (a: any) =>
                    a.fileName?.toLowerCase().endsWith(".pdf") ||
                    a.filePath?.toLowerCase().endsWith(".pdf"),
                );
                if (mainPdf) handleDownload(mainPdf.filePath);
                else if (attachments.length > 0)
                  handleDownload(attachments[0].filePath);
                else message.warning("Không có tệp đính kèm để tải về");
              }}
            >
              {"Tải xuống"}
            </Button>
          </Tooltip>
          <Button
            block={isCompact}
            icon={<RobotOutlined />}
            onClick={handleSummarize}
            style={{ color: "#4f46e5", borderColor: "#4f46e5" }}
          >
            Tóm tắt AI
          </Button>
          {status === "draft" && isDocumentOwner && (
            <Button
              block={isCompact}
              type="primary"
              icon={
                submitCompleted ? <CheckCircleOutlined /> : <SendOutlined />
              }
              loading={submitting}
              disabled={submitCompleted}
              onClick={handleSubmit}
            >
              {submitCompleted ? "Hoàn thành" : "Trình ký"}
            </Button>
          )}
          {isPendingApprover && !isSearchView && (
            <>
              <Button
                block={isCompact}
                type="primary"
                icon={
                  actionCompleted ? (
                    <CheckCircleOutlined />
                  ) : currentActionType === "sign" ? (
                    <SafetyCertificateOutlined />
                  ) : currentActionType === "publish" ? (
                    <SendOutlined />
                  ) : (
                    <CheckOutlined />
                  )
                }
                style={{
                  backgroundColor:
                    currentActionType === "sign" ? "#4f46e5" : "#10b981",
                }}
                disabled={actionCompleted}
                onClick={() => {
                  // Các bước ký/ký nháy được thực hiện trong màn "Ký số" (chèn chữ ký vào PDF),
                  // không dùng modal phê duyệt.
                  if (
                    currentActionType === "sign" ||
                    currentActionType === "initial_sign" ||
                    (currentActionType === "approve" && stepWantsInitialSign) ||
                    ((currentActionType === "approve" ||
                      currentActionType === "review") &&
                      !stepWantsInitialSign) ||
                    status === "signing" ||
                    status === "initial_signing"
                  ) {
                    navigate(`/signatures/${id}`, {
                      state: { backPath: location.pathname },
                    });
                    return;
                  }
                  setApproveModal(true);
                }}
              >
                {actionCompleted
                  ? "Hoàn thành"
                  : getActionLabel(currentActionType)}
              </Button>
              <Button
                block={isCompact}
                danger
                icon={<StopOutlined />}
                onClick={() => setRejectModal(true)}
              >
                {currentActionType === "publish"
                  ? "Từ chối ban hành"
                  : "Từ chối"}
              </Button>
              {canDelegate && (
                <Button
                  block={isCompact}
                  icon={<SwapOutlined />}
                  onClick={() => setDelegateModal(true)}
                >
                  Ký hộ
                </Button>
              )}
            </>
          )}
          {canRecallDocument && (
            <Button
              danger
              block={isCompact}
              icon={<CloseCircleOutlined />}
              onClick={() => {
                const overdueOption = recallStepOptions.find(
                  (s: any) => Number(s.stepOrder) === overdueRecallStepOrder,
                );
                const defaultStep =
                  overdueOption?.stepOrder ??
                  recallStepOptions[recallStepOptions.length - 1]?.stepOrder ??
                  null;
                setRecallMode(recallStepOptions.length ? "reopen" : "draft");
                setRecallToStepOrder(
                  defaultStep != null ? Number(defaultStep) : null,
                );
                setRecallReason("");
                setRecallModal(true);
              }}
            >
              {"Thu hồi"}
            </Button>
          )}
          {canExtendDeadline && (
            <Button
              block={isCompact}
              icon={<FieldTimeOutlined />}
              onClick={() => {
                const defaultApproval =
                  waitingApprovals.length === 1 ? waitingApprovals[0] : null;
                setExtendApprovalId(
                  defaultApproval ? Number(defaultApproval.id) : null,
                );
                setExtendMode("hours");
                setExtendHours(24);
                setExtendNewDeadline(null);
                setExtendModal(true);
              }}
            >
              {"Gia hạn deadline"}
            </Button>
          )}
          {(((status === "draft" || status === "uploaded") &&
            isDocumentOwner) ||
            (status === "rejected" && isDocumentOwner)) && (
            <Button
              block={isCompact}
              icon={<EditOutlined />}
              onClick={() => navigate(`/documents/${doc.id}/edit?step=content`)}
            >
              {"Chỉnh sửa"}
            </Button>
          )}
        </Space>
      </div>

      {/* Workflow Roadmap */}
      {visibleWorkflowSteps.length > 0 && (
        <div
          className="content-card"
          style={{ padding: "24px 32px", margin: "0 0 24px 0" }}
        >
          <style>{`
                        .roadmap-steps .ant-steps-item-tail::after {
                            height: 3px !important;
                            background: #d1d5db !important;
                            border-radius: 2px;
                        }
                        .roadmap-steps .ant-steps-item-finish .ant-steps-item-tail::after {
                            background: #10b981 !important;
                        }
                        .roadmap-steps .ant-steps-item-error .ant-steps-item-tail::after {
                            background: #ff4d4f !important;
                        }
                    `}</style>
          <div className="flex items-center gap-2 mb-6">
            <div
              style={{
                width: 4,
                height: 18,
                background: "#10b981",
                borderRadius: 4,
              }}
            />
            <span
              className="font-bold text-gray-800"
              style={{ color: "var(--gray-800)" }}
            >
              {"Tiến trình luồng ký"}
            </span>
          </div>

          {status === "rejected" && (
            <div
              style={{
                marginBottom: 20,
                padding: "12px 16px",
                backgroundColor: "#fff1f0",
                border: "1px solid #ffccc7",
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <CloseCircleOutlined style={{ color: "#ff4d4f", fontSize: 20 }} />
              <div>
                <div
                  style={{ color: "#ff4d4f", fontWeight: 600, fontSize: 14 }}
                >
                  Văn bản bị từ chối bởi:{" "}
                  {(() => {
                    const lastRej = docApprovals.find(
                      (a: any) =>
                        a.action === "sent_back" &&
                        a.status === "done" &&
                        a.comment === doc.rejectionReason,
                    );
                    return lastRej?.Approver?.fullName || "Người duyệt";
                  })()}
                </div>
                <div style={{ color: "#4b5563", fontSize: 13, marginTop: 2 }}>
                  Lý do: <em>{doc.rejectionReason || "Không rõ lý do"}</em>
                </div>
              </div>
            </div>
          )}

          <Steps
            className="roadmap-steps"
            direction={isCompact ? "vertical" : "horizontal"}
            current={
              currentStepIdx >= 0
                ? currentStepIdx
                : COMPLETED_STATUSES.includes(displayStatus)
                  ? visibleWorkflowSteps.length
                  : 0
            }
            size="small"
            items={visibleWorkflowSteps.map((step: any, idx: number) => {
              const stepStatus = getStepStatus(step, idx);
              const stepApprovals = getApprovalsForStep(step.id);
              const doneApproval = stepApprovals.find(
                (a: any) => a.status === "done",
              );
              const waitingApproval = stepApprovals.find(
                (a: any) => a.status === "waiting",
              );
              const signature =
                step.actionType === "sign"
                  ? getSignatureForStep(step.id)
                  : null;
              const subAssignees: any[] = step.Assignees ?? [];
              const hasSubAssignees = subAssignees.length > 0;

              // Ưu tiên hiển thị người đang "waiting" (đặc biệt sau case reject & send back),
              // tránh việc roadmap còn hiển thị tên cũ từ bản ghi "done" trước đó.
              const actorName =
                waitingApproval?.Approver?.fullName ??
                doneApproval?.Approver?.fullName ??
                signature?.Signer?.fullName ??
                getAssigneeLabel(
                  step.assigneeType,
                  step.assigneeId,
                  step.id,
                  step.stepOrder,
                  step.actionType,
                );
              const completedTime =
                doneApproval?.actedAt ?? signature?.signTime ?? "";
              const approvalComment =
                waitingApproval?.comment ?? doneApproval?.comment;

              const doneApprovals = stepApprovals.filter(
                (a: any) => a.status === "done",
              );

              return {
                status:
                  stepStatus === "rejected"
                    ? "error"
                    : stepStatus === "done"
                      ? "finish"
                      : stepStatus === "current"
                        ? "process"
                        : "wait",
                title: (
                  <span
                    className="font-semibold text-sm"
                    style={{ color: "var(--gray-800)" }}
                  >
                    {getStepDisplayName(step)}
                  </span>
                ),
                description: (
                  <div
                    className="text-xs mt-2"
                    style={{
                      color: "var(--gray-500)",
                      maxWidth: 220,
                      fontFamily: "var(--font)",
                    }}
                  >
                    <div style={{ color: "var(--gray-600)", fontSize: 11 }}>
                      {getActionLabel(step.actionType) || step.actionType}
                    </div>

                    {hasSubAssignees && stepStatus !== "pending" ? (
                      <div
                        style={{
                          marginTop: 4,
                          display: "flex",
                          flexDirection: "column",
                          gap: 3,
                        }}
                      >
                        {subAssignees
                          .sort((a: any, b: any) => a.signOrder - b.signOrder)
                          .map((sa: any, si: number) => {
                            const isLast = si === subAssignees.length - 1;
                            const doneRecord = doneApprovals[si];
                            const isWaiting =
                              !doneRecord &&
                              waitingApproval &&
                              si === doneApprovals.length;
                            const isDone = !!doneRecord;
                            const subLabel = getAssigneeLabel(
                              sa.assigneeType,
                              sa.assigneeId,
                              step.id,
                              step.stepOrder,
                              step.actionType,
                            );
                            return (
                              <div
                                key={si}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "2px 0",
                                  opacity: !isDone && !isWaiting ? 0.5 : 1,
                                }}
                              >
                                {isDone ? (
                                  <CheckCircleOutlined
                                    style={{ color: "#10b981", fontSize: 11 }}
                                  />
                                ) : isWaiting ? (
                                  <ClockCircleOutlined
                                    style={{ color: "#f59e0b", fontSize: 11 }}
                                  />
                                ) : (
                                  <UserOutlined
                                    style={{ color: "#9ca3af", fontSize: 11 }}
                                  />
                                )}
                                <span
                                  style={{
                                    fontWeight: isLast ? 600 : 400,
                                    color: isDone
                                      ? "#10b981"
                                      : isWaiting
                                        ? "#f59e0b"
                                        : "var(--gray-500)",
                                    fontSize: 11,
                                  }}
                                >
                                  {doneRecord?.Approver?.fullName || subLabel}
                                  {isLast ? (
                                    <span
                                      style={{
                                        color: "#4f46e5",
                                        marginLeft: 4,
                                      }}
                                    >
                                      (
                                      {(
                                        getActionLabel(step.actionType) ||
                                        step.actionType
                                      ).toLowerCase()}
                                      )
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        color: "var(--gray-500)",
                                        marginLeft: 4,
                                        fontWeight: "normal",
                                      }}
                                    >
                                      (ký duyệt)
                                    </span>
                                  )}
                                </span>
                                {isDone && doneRecord?.actedAt && (
                                  <span
                                    style={{
                                      color: "#10b981",
                                      fontSize: 10,
                                      marginLeft: "auto",
                                    }}
                                  >
                                    {formatDate(doneRecord.actedAt)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        {stepStatus === "current" && (
                          <div
                            style={{
                              fontSize: 10,
                              color: "#6b7280",
                              marginTop: 2,
                            }}
                          >
                            Tiến độ: {doneApprovals.length}/
                            {subAssignees.length}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div
                          className="font-medium"
                          style={{ color: "var(--gray-700)" }}
                        >
                          {actorName ||
                            getAssigneeLabel(
                              step.assigneeType,
                              step.assigneeId,
                              step.id,
                              step.stepOrder,
                              step.actionType,
                            )}
                        </div>
                        {stepStatus === "done" && completedTime && (
                          <div style={{ color: "#10b981" }}>
                            {formatDate(completedTime)}
                          </div>
                        )}
                        {stepStatus === "done" && approvalComment && (
                          <div
                            style={{
                              marginTop: 6,
                              padding: "6px 8px",
                              borderRadius: 8,
                              background: "rgba(16,185,129,0.10)",
                              border: "1px solid rgba(16,185,129,0.25)",
                              color: "#047857",
                              fontWeight: 600,
                              fontFamily: "var(--font)",
                              lineHeight: 1.4,
                            }}
                          >
                            Nhận xét: &ldquo;{approvalComment}&rdquo;
                          </div>
                        )}
                        {/* Luồng ký hộ */}
                        {(() => {
                          const delegatedRecord = stepApprovals.find(
                            (a: any) => a.action === "delegated",
                          );
                          const signedOnBehalfRecord = stepApprovals.find(
                            (a: any) =>
                              a.delegatedFromApprovalId && a.status === "done",
                          );
                          const waitingConfirmRecord = stepApprovals.find(
                            (a: any) => a.status === "waiting",
                          );
                          const hasDelegation =
                            delegatedRecord ||
                            signedOnBehalfRecord ||
                            (waitingConfirmRecord &&
                              (delegatedRecord ||
                                stepApprovals.some(
                                  (a: any) => a.delegatedFromApprovalId,
                                )));
                          if (!hasDelegation) return null;
                          return (
                            <div
                              style={{
                                marginTop: 6,
                                display: "flex",
                                flexDirection: "column",
                                gap: 2,
                                fontSize: 11,
                                color: "var(--gray-600)",
                              }}
                            >
                              {delegatedRecord?.DelegatedToUser && (
                                <div>
                                  <SwapOutlined style={{ marginRight: 4 }} />
                                  Đã chuyển cho{" "}
                                  <strong>
                                    {delegatedRecord.DelegatedToUser.fullName}
                                  </strong>{" "}
                                  ký hộ
                                </div>
                              )}
                              {signedOnBehalfRecord && (
                                <div>
                                  <CheckCircleOutlined
                                    style={{ marginRight: 4, color: "#10b981" }}
                                  />
                                  <strong>
                                    {signedOnBehalfRecord.Approver?.fullName}
                                  </strong>{" "}
                                  đã ký hộ
                                  {signedOnBehalfRecord.actedAt
                                    ? ` — ${formatDate(signedOnBehalfRecord.actedAt)}`
                                    : ""}
                                </div>
                              )}
                              {waitingConfirmRecord &&
                                (delegatedRecord ||
                                  stepApprovals.some(
                                    (a: any) => a.delegatedFromApprovalId,
                                  )) && (
                                  <div>
                                    <ClockCircleOutlined
                                      style={{
                                        marginRight: 4,
                                        color: "#f59e0b",
                                      }}
                                    />
                                    Chờ{" "}
                                    <strong>
                                      {waitingConfirmRecord.Approver?.fullName}
                                    </strong>{" "}
                                    xác nhận
                                  </div>
                                )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                ),
                icon:
                  stepStatus === "done" ? (
                    <CheckCircleOutlined style={{ color: "#10b981" }} />
                  ) : stepStatus === "rejected" ? (
                    <ExclamationCircleOutlined style={{ color: "#ff4d4f" }} />
                  ) : stepStatus === "current" ? (
                    <ClockCircleOutlined style={{ color: "#f59e0b" }} />
                  ) : undefined,
              };
            })}
          />
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: isCompact ? "1fr" : "1fr 340px",
          gap: 20,
        }}
      >
        {/* Main */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Metadata */}
          <div className="content-card" style={{ padding: "24px" }}>
            <div className="flex items-center gap-2 mb-4">
              <div
                style={{
                  width: 4,
                  height: 18,
                  background: "#4f46e5",
                  borderRadius: 4,
                }}
              />
              <span className="font-bold text-gray-800">
                {"Thông tin chung"}
              </span>
            </div>
            <Descriptions column={isCompact ? 1 : 3} size="small" bordered>
              <Descriptions.Item label={"Số/Ký hiệu"} span={1}>
                <strong>{doc.documentNumber}</strong>
              </Descriptions.Item>
              <Descriptions.Item label={"Loại văn bản"}>
                {doc.DocumentType?.name ?? ""}
              </Descriptions.Item>
              <Descriptions.Item label={"Ngày tạo"}>
                {formatDate(doc.createdAt)}
              </Descriptions.Item>
              <Descriptions.Item label={"Tiêu đề"} span={isCompact ? 1 : 3}>
                <strong>{doc.title}</strong>
              </Descriptions.Item>
              <Descriptions.Item label={"Người tạo"}>
                <span className="flex items-center gap-1">
                  <UserOutlined />
                  {creatorDisplayName || "—"}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={"Phòng ban gửi"}>
                {(doc as any).creatorDepartmentName ||
                  formatUserDepartmentName(doc.Creator) ||
                  "—"}
              </Descriptions.Item>
              <Descriptions.Item label={"Độ khẩn"}>
                <Tag color={URGENCY_LABEL[doc.urgency]?.color ?? "default"}>
                  {URGENCY_LABEL[doc.urgency]?.text ?? doc.urgency}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label={"Độ mật"}>
                <span className="flex items-center gap-1">
                  <LockOutlined />
                  {CONFIDENTIALITY_LABEL[doc.confidentiality] ??
                    doc.confidentiality}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={"Ngày hiệu lực"}>
                {doc.effectiveDate
                  ? dayjs(doc.effectiveDate).format("DD/MM/YYYY")
                  : "—"}
              </Descriptions.Item>
              <Descriptions.Item label={"Ngày hết hạn"}>
                {doc.expiryDate
                  ? dayjs(doc.expiryDate).format("DD/MM/YYYY")
                  : "—"}
              </Descriptions.Item>
              {!isUploadedDocument && (
                <Descriptions.Item label={"Luồng duyệt"}>
                  {doc.Workflow?.name ?? ""}
                </Descriptions.Item>
              )}
              <Descriptions.Item
                label={"Nơi nhận / Lưu trữ"}
                span={isCompact ? 1 : 2}
              >
                <Space size={8} wrap>
                  {renderRecipientBadges(uploadStorageLabel)}
                  {canAddPublishRecipients && (
                    <Tooltip title="Thêm người nhận">
                      <Button
                        type="link"
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() => setAddRecipientsVisible(true)}
                      />
                    </Tooltip>
                  )}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label={"Viewer"} span={isCompact ? 1 : 2}>
                {[viewerDepartmentLabel, viewerUserLabel].filter(Boolean).join(" · ") ||
                  "—"}
              </Descriptions.Item>
              {doc.status === "uploaded" && (
                <>
                  <Descriptions.Item label={"Gửi tới"} span={1}>
                    <Tag
                      color={
                        uploadAudienceType === "private" ? "purple" : "blue"
                      }
                    >
                      {uploadAudienceLabel}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={"Đã thông báo"}
                    span={isCompact ? 1 : 2}
                  >
                    {latestUploadNotify ? (
                      <span>
                        {uploadNotifyData?.notified ??
                          uploadNotifyRecipients.length}{" "}
                        người
                        {latestUploadNotify.createdAt
                          ? ` - ${formatDate(latestUploadNotify.createdAt)}`
                          : ""}
                      </span>
                    ) : (
                      <Tag color="warning">Chưa ghi nhận kết quả thông báo</Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={"Email đã gửi"}
                    span={isCompact ? 1 : 3}
                  >
                    {latestUploadNotify ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <span>
                          Thành công {uploadNotifyData?.emailed ?? 0}/
                          {uploadEmailEligibleTotal} người
                        </span>
                        {uploadNotifyRecipients.length > 0 && (
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            {visibleUploadNotifyRecipients.map((recipient) => (
                              <Tag
                                key={recipient.id}
                                color={
                                  recipient.emailSent ? "green" : "default"
                                }
                              >
                                {recipient.fullName ||
                                  recipient.email ||
                                  `User #${recipient.id}`}
                                {recipient.emailEligible === false
                                  ? " - không gửi email"
                                  : recipient.emailSent
                                    ? " - đã gửi mail"
                                    : recipient.emailEligible === true
                                      ? " - gửi mail thất bại"
                                      : " - chỉ thông báo"}
                              </Tag>
                            ))}
                            {hiddenUploadNotifyCount > 0 && (
                              <Tag color="blue">
                                +{hiddenUploadNotifyCount} người khác
                              </Tag>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      "—"
                    )}
                  </Descriptions.Item>
                </>
              )}
              <Descriptions.Item
                label={"Cập nhật lần cuối"}
                span={isCompact ? 1 : 3}
              >
                {formatDate(doc.updatedAt)}
              </Descriptions.Item>
              {doc.status === "published" && doc.DocPublish && (
                <>
                  <Descriptions.Item label={"Số ban hành"} span={1}>
                    <div
                      className="flex items-center justify-between"
                      style={{ width: "100%" }}
                    >
                      <strong>{doc.DocPublish.publishNumber}</strong>
                      {(["ADMIN", "ROLE_ADMIN"].includes(
                        currentUser?.role as any,
                      ) ||
                        Number(doc.DocPublish.publishedBy) ===
                          Number(currentUser?.id)) && (
                        <Tooltip title="Chỉnh sửa thông tin ban hành">
                          <Button
                            type="default"
                            size="small"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              marginLeft: 8,
                              borderColor: "#0d9488",
                              color: "#0d9488",
                              backgroundColor: "#f0fdfa",
                            }}
                            icon={<EditOutlined style={{ fontSize: 13 }} />}
                            onClick={openEditPublishModal}
                          />
                        </Tooltip>
                      )}
                    </div>
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={"Ngày ban hành"}
                    span={isCompact ? 1 : 2}
                  >
                    <div className="flex items-center justify-between">
                      <span>
                        {dayjs(doc.DocPublish.publishDate).format("DD/MM/YYYY")}
                      </span>
                      {/* (Cùng nút Edit ở trên) */}
                    </div>
                  </Descriptions.Item>
                  <Descriptions.Item label={"Trạng thái gửi Email"} span={1}>
                    {doc.DocPublish.emailSent ? (
                      <Tag color="success">{"Đã gửi"}</Tag>
                    ) : (
                      <Tag color="warning">{"Chưa gửi"}</Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={"Người nhận Email"}
                    span={isCompact ? 1 : 2}
                  >
                    {renderEmailRecipientBadges(
                      doc.DocPublish.emailRecipients,
                      isPublicAudience ||
                        doc.DocPublish.distributionScope === "branch",
                    )}
                  </Descriptions.Item>
                  {doc.DocPublish.emailSentAt && (
                    <Descriptions.Item
                      label={"Thời gian gửi"}
                      span={isCompact ? 1 : 3}
                    >
                      {formatDate(doc.DocPublish.emailSentAt)}
                    </Descriptions.Item>
                  )}
                </>
              )}
            </Descriptions>
          </div>

          {/* Attachments (Bây giờ là phần chính yếu) */}
          {signingPdfAttachments.length > 0 && (
            <div className="content-card" style={{ padding: "24px" }}>
              <div className="flex items-center gap-2 mb-4">
                <div
                  style={{
                    width: 4,
                    height: 18,
                    background: "#8b5cf6",
                    borderRadius: 4,
                  }}
                />
                <span className="font-bold text-gray-800">
                  {`Tệp trình ký (${signingPdfAttachments.length})`}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {signingPdfAttachments.map((f: any, i: number) => {
                  const isSelected = selectedSigningPdf
                    ? Number(selectedSigningPdf.id) === Number(f.id)
                    : i === 0;
                  return (
                    <div
                      key={i}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setSelectedPreviewAttachmentId(Number(f.id))
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          setSelectedPreviewAttachmentId(Number(f.id));
                        }
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "12px 16px",
                        background: isSelected
                          ? "rgba(79, 70, 229, 0.08)"
                          : "rgba(59, 130, 246, 0.05)",
                        borderRadius: 10,
                        border: isSelected
                          ? "1px solid rgba(79, 70, 229, 0.55)"
                          : "1px solid rgba(59, 130, 246, 0.2)",
                        cursor: "pointer",
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <FilePdfOutlined
                          style={{ color: "#ef4444", fontSize: 18 }}
                        />
                        <div
                          style={{ display: "flex", flexDirection: "column" }}
                        >
                          <span className="font-bold text-sm text-gray-800">
                            {f.fileName ?? f.name}
                          </span>
                          <span className="text-xs text-gray-400">
                            {f.fileSize
                              ? `${Math.round(f.fileSize / 1024)} KB`
                              : ""}
                            <Tag
                              color="blue"
                              style={{ marginLeft: 8, fontSize: 9 }}
                            >
                              FILE TRÌNH KÝ
                            </Tag>
                          </span>
                        </div>
                      </div>
                      <Button
                        size="middle"
                        icon={<DownloadOutlined />}
                        type="primary"
                        ghost
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDownload(f.filePath);
                        }}
                      >
                        {"Tải xuống"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Content (Mô tả văn bản) */}
          <div className="content-card" style={{ padding: "24px" }}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div
                  style={{
                    width: 4,
                    height: 18,
                    background: "#3b82f6",
                    borderRadius: 4,
                  }}
                />
                <span className="font-bold text-gray-800">
                  {"Nội dung chi tiết"}
                </span>
              </div>
            </div>
            {selectedSigningPdfUrl ? (
              <div className="document-detail-content-preview document-detail-content-preview--pdf">
                <iframe
                  src={selectedSigningPdfUrl}
                  title={selectedSigningPdf?.fileName ?? "PDF trình ký"}
                  className="document-detail-content-preview__pdf-frame"
                />
              </div>
            ) : documentContentPreviewHtml ? (
              <div className="document-detail-content-preview">
                <div className="document-detail-content-preview__shell template-html-preview">
                  <div className="document-detail-content-preview__page a4-preview-page">
                    <div
                      dangerouslySetInnerHTML={{
                        __html: documentContentPreviewHtml,
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="document-detail-content-preview document-detail-content-preview--empty">
                {doc.contentText ? (
                  <div style={{ whiteSpace: "pre-wrap", color: "#334155" }}>
                    {doc.contentText}
                  </div>
                ) : hasDocxAttachment ? (
                  <i style={{ color: "#94a3b8" }}>
                    Nội dung văn bản nằm trong file Word. Chưa có PDF trình ký
                    để hiển thị.
                  </i>
                ) : (
                  <i style={{ color: "#94a3b8" }}>Không có mô tả chi tiết</i>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {signerComments.length > 0 && (
            <div className="content-card" style={{ padding: "20px" }}>
              <div
                className="font-bold text-gray-800 mb-4 text-sm"
                style={{ color: "var(--gray-800)" }}
              >
                💬 Nhận xét khi ký
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {signerComments.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      background: "rgba(16,185,129,0.08)",
                      border: "1px solid rgba(16,185,129,0.22)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#047857",
                        marginBottom: 4,
                      }}
                    >
                      {item.actor}
                      <span
                        style={{
                          fontWeight: 500,
                          color: "#64748b",
                          marginLeft: 6,
                        }}
                      >
                        · {item.stepName}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        color: "#0f172a",
                        lineHeight: 1.45,
                        fontFamily: "var(--font)",
                      }}
                    >
                      &ldquo;{item.comment}&rdquo;
                    </div>
                    {item.actedAt && (
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 10,
                          color: "#94a3b8",
                        }}
                      >
                        {formatDate(item.actedAt)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Activity timeline */}
          <div className="content-card" style={{ padding: "20px" }}>
            <div
              className="font-bold text-gray-800 mb-4 text-sm"
              style={{ color: "var(--gray-800)" }}
            >
              📋 {"Lịch sử thao tác"}
            </div>
            <Timeline
              items={timelineItems.map((item) => ({
                color: item.color,
                children: (
                  <div
                    className="text-xs"
                    style={{ fontFamily: "var(--font)" }}
                  >
                    <div className="font-medium">{item.title}</div>
                    <div
                      className="text-gray-400"
                      style={{ fontFamily: "var(--font)" }}
                    >
                      {item.desc}
                    </div>
                    <div
                      style={{
                        color: "var(--gray-400)",
                        fontSize: 10,
                        marginTop: 2,
                      }}
                    >
                      {formatDate(item.time)}
                    </div>
                  </div>
                ),
              }))}
            />
          </div>
        </div>
      </div>

      {/* Recall Modal */}
      <Modal
        title={
          <span className="font-bold text-red-600">{"Xác nhận thu hồi"}</span>
        }
        open={recallModal}
        onOk={handleRecall}
        onCancel={() => {
          if (recalling) return;
          setRecallModal(false);
          setRecallToStepOrder(null);
        }}
        okText={"Đồng ý"}
        cancelText={"Hủy"}
        width={560}
        okButtonProps={{ danger: true, loading: recalling }}
        confirmLoading={recalling}
      >
        <div className="mt-4 space-y-3">
          <div>
            <p className="text-sm text-gray-700 mb-2">
              {"Bạn muốn thu hồi theo cách nào?"}
            </p>
            <Radio.Group
              value={recallMode}
              onChange={(e) => setRecallMode(e.target.value)}
              style={{ display: "block", width: "100%" }}
            >
              <Radio
                value="draft"
                style={{
                  display: "flex",
                  width: "100%",
                  marginBottom: 8,
                  whiteSpace: "normal",
                }}
              >
                {"Về Nháp để chỉnh sửa (hủy toàn bộ ký/duyệt)"}
              </Radio>
              <Radio
                value="reopen"
                disabled={recallStepOptions.length === 0}
                style={{
                  display: "flex",
                  width: "100%",
                  whiteSpace: "normal",
                }}
              >
                {"Trình lại từ bước quá hạn / quay về bước trước"}
              </Radio>
            </Radio.Group>
          </div>
          {recallMode === "reopen" && (
            <div>
              <p className="text-sm text-gray-600 mb-2">
                {"Chọn bước muốn mở lại (mặc định là bước quá hạn):"}
              </p>
              <Select
                style={{ width: "100%" }}
                placeholder="Chọn bước"
                value={recallToStepOrder ?? undefined}
                onChange={(value) => setRecallToStepOrder(Number(value))}
                options={recallStepOptions.map((s: any) => {
                  const order = Number(s.stepOrder);
                  const overdue = order === overdueRecallStepOrder;
                  return {
                    value: order,
                    label: `${order}. ${s.stepName}${
                      overdue ? " (quá hạn — trình lại)" : ""
                    }`,
                  };
                })}
              />
            </div>
          )}
          <div>
            <p className="text-sm text-gray-600 mb-2">
              {"Vui lòng nhập lý do thu hồi văn bản:"}
            </p>
            <Input.TextArea
              rows={3}
              placeholder={"Lý do thu hồi (Bắt buộc)"}
              value={recallReason}
              onChange={(e: any) => setRecallReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      {/* Extend Deadline Modal */}
      <Modal
        title={<span className="font-bold">{"Gia hạn deadline bước ký"}</span>}
        open={extendModal}
        onOk={handleExtendDeadline}
        onCancel={() => {
          if (extending) return;
          setExtendModal(false);
          setExtendApprovalId(null);
        }}
        okText={"Đồng ý"}
        cancelText={"Hủy"}
        okButtonProps={{ loading: extending }}
        confirmLoading={extending}
      >
        <div className="mt-4 space-y-3">
          <div>
            <p className="text-sm text-gray-600 mb-2">{"Bước ký:"}</p>
            <Select
              style={{ width: "100%" }}
              placeholder="Chọn bước ký đang chờ"
              value={extendApprovalId ?? undefined}
              onChange={(value) => setExtendApprovalId(Number(value))}
              options={waitingApprovals.map((a: any) => {
                const step = workflowSteps.find(
                  (s: any) => Number(s.id) === Number(a.stepId),
                );
                return {
                  value: Number(a.id),
                  label: `Bước ${step?.stepOrder ?? "?"}: ${
                    step?.stepName ?? a.WorkflowStep?.stepName ?? "Bước"
                  }`,
                };
              })}
            />
          </div>
          <div>
            <p className="text-sm text-gray-600 mb-2">
              {"Cách gia hạn:"}
            </p>
            <Radio.Group
              value={extendMode}
              onChange={(e) => setExtendMode(e.target.value)}
            >
              <Radio value="hours">{"Cộng thêm số giờ"}</Radio>
              <Radio value="date">{"Chọn thời hạn mới"}</Radio>
            </Radio.Group>
          </div>
          {extendMode === "hours" ? (
            <InputNumber
              style={{ width: "100%" }}
              min={1}
              value={extendHours ?? undefined}
              onChange={(value) => setExtendHours(value as number | null)}
              addonAfter="giờ"
            />
          ) : (
            <DatePicker
              style={{ width: "100%" }}
              showTime
              value={extendNewDeadline}
              onChange={(value) => setExtendNewDeadline(value)}
              disabledDate={(current) =>
                current && current < dayjs().startOf("day")
              }
            />
          )}
        </div>
      </Modal>

      <Modal
        title={
          <span
            className="font-bold"
            style={{
              color: currentActionType === "sign" ? "#4f46e5" : "#10b981",
            }}
          >
            {currentActionType === "publish"
              ? "Xác nhận ban hành văn bản"
              : currentActionType === "sign" || currentActionType === "approve"
                ? "Ký duyệt văn bản"
                : currentActionType === "review"
                  ? "Xét duyệt văn bản"
                  : "Xử lý văn bản"}
          </span>
        }
        open={approveModal}
        onOk={handleApprove}
        onCancel={() => setApproveModal(false)}
        okText={
          currentActionType === "publish"
            ? "Ban hành"
            : getActionLabel(currentActionType)
        }
        cancelText="Hủy"
        confirmLoading={acting}
      >
        <div className="mt-4">
          <p className="text-sm text-gray-600 mb-3">
            {currentActionType === "publish"
              ? "Bạn có chắc chắn muốn ban hành văn bản này?"
              : currentActionType === "sign"
                ? "Bạn có chắc muốn ký duyệt văn bản này?"
                : "Bạn có chắc chắn với quyết định phê duyệt này?"}
          </p>
          {currentActionType === "publish" && (
            <div
              style={{
                marginBottom: 16,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div>
                <label
                  style={{
                    fontWeight: 600,
                    fontSize: 13,
                    marginBottom: 4,
                    display: "block",
                  }}
                >
                  Số ban hành <span style={{ color: "#ff4d4f" }}>*</span>
                </label>
                <Input
                  placeholder="VD: 01/2026/QĐ-BGĐ"
                  value={publishNumber}
                  onChange={(e: any) => setPublishNumber(e.target.value)}
                />
              </div>
              <div>
                <label
                  style={{
                    fontWeight: 600,
                    fontSize: 13,
                    marginBottom: 4,
                    display: "block",
                  }}
                >
                  Ngày ban hành <span style={{ color: "#ff4d4f" }}>*</span>
                </label>
                <DatePicker
                  style={{ width: "100%" }}
                  format="DD/MM/YYYY"
                  value={publishDate}
                  onChange={(date: any) => setPublishDate(date)}
                />
              </div>
            </div>
          )}
          <Input.TextArea
            rows={3}
            placeholder="Nhận xét (không bắt buộc)"
            value={approveComment}
            onChange={(e: any) => setApproveComment(e.target.value)}
          />
        </div>
      </Modal>

      {/* Reject Modal */}
      <Modal
        title={
          <span className="font-bold" style={{ color: "#ff4d4f" }}>
            {currentActionType === "publish"
              ? "Từ chối ban hành văn bản"
              : currentActionType === "sign"
                ? "Từ chối ký duyệt văn bản"
                : currentActionType === "review"
                  ? "Từ chối xét duyệt văn bản"
                  : "Từ chối văn bản"}
          </span>
        }
        open={rejectModal}
        onOk={handleReject}
        onCancel={() => setRejectModal(false)}
        okText="Từ chối"
        cancelText="Hủy"
        okButtonProps={{ danger: true }}
        confirmLoading={acting}
      >
        <div className="mt-4">
          <p className="text-sm text-gray-600 mb-3">
            Vui lòng nhập lý do từ chối:
          </p>
          <Input.TextArea
            rows={3}
            placeholder="Nhập lý do từ chối..."
            value={rejectReason}
            onChange={(e: any) => setRejectReason(e.target.value)}
          />
        </div>
      </Modal>

      {/* Delegate (Ký hộ) Modal */}
      <Modal
        title={<span className="font-bold">Chuyển ký hộ</span>}
        open={delegateModal}
        onOk={handleDelegate}
        onCancel={() => {
          setDelegateModal(false);
          setDelegateUserId(null);
        }}
        okText="Chuyển"
        cancelText="Hủy"
        confirmLoading={acting}
      >
        <p className="text-sm text-gray-600 mb-3">
          Chọn Trưởng phòng / Giám đốc khác để ký hộ. Sau khi người đó ký xong,
          văn bản sẽ quay lại để bạn xác nhận.
        </p>
        <Select
          className="w-full"
          placeholder="Chọn người nhận ký hộ"
          value={delegateUserId ?? undefined}
          onChange={(v) => setDelegateUserId(v ?? null)}
          showSearch
          optionFilterProp="label"
          options={delegateCandidates.map((u: BackendUser) => ({
            value: u.id,
            label: `${u.fullName}${u.Department?.name ? ` (${u.Department.name})` : ""}`,
          }))}
        />
      </Modal>

      {/* Edit Publish Info Modal */}
      <Modal
        title={
          <span className="font-bold text-teal-700">
            Chỉnh sửa thông tin ban hành
          </span>
        }
        open={editPublishModal}
        onOk={handleUpdatePublishInfo}
        onCancel={() => setEditPublishModal(false)}
        okText="Cập nhật"
        cancelText="Hủy"
        confirmLoading={updatingPublish}
        okButtonProps={{
          style: { background: "#0d9488", borderColor: "#0d9488" },
        }}
      >
        <div
          className="mt-4"
          style={{ display: "flex", flexDirection: "column", gap: 16 }}
        >
          <div>
            <label
              style={{
                fontWeight: 600,
                fontSize: 13,
                marginBottom: 4,
                display: "block",
              }}
            >
              Số ban hành <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input
              placeholder="VD: 01/2026/QĐ-BGĐ"
              value={editPubNumber}
              onChange={(e: any) => setEditPubNumber(e.target.value)}
              status={
                !editPubNumber.trim() && updatingPublish ? "error" : undefined
              }
            />
          </div>
          <div>
            <label
              style={{
                fontWeight: 600,
                fontSize: 13,
                marginBottom: 4,
                display: "block",
              }}
            >
              Ngày ban hành <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <DatePicker
              style={{ width: "100%" }}
              format="DD/MM/YYYY"
              placeholder="Chọn ngày ban hành (VD: 31/03/2026)"
              value={editPubDate}
              onChange={(date: any) => setEditPubDate(date)}
              status={!editPubDate && updatingPublish ? "error" : undefined}
            />
          </div>
        </div>
      </Modal>

      <Modal
        title="Thêm người nhận"
        open={addRecipientsVisible}
        onOk={handleAddPublishRecipients}
        onCancel={() => {
          setAddRecipientsVisible(false);
          setAdditionalRecipientUsernames([]);
        }}
        okText="Thêm người nhận"
        cancelText="Hủy"
        confirmLoading={addingRecipients}
        okButtonProps={{ disabled: additionalRecipientUsernames.length === 0 }}
      >
        <Select
          mode="multiple"
          style={{ width: "100%" }}
          placeholder="Chọn một hoặc nhiều người nhận"
          value={additionalRecipientUsernames}
          onChange={setAdditionalRecipientUsernames}
          showSearch
          optionFilterProp="label"
          options={users
            .filter((user) => user.status === "active")
            .map((user) => ({
              value: user.username,
              label: `${user.fullName} (${user.username})`,
            }))}
        />
      </Modal>

      <Drawer
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <RobotOutlined style={{ color: "#4f46e5", fontSize: 20 }} />
            <span>Tóm tắt văn bản bằng AI</span>
          </div>
        }
        placement="right"
        onClose={() => setSummaryVisible(false)}
        open={summaryVisible}
        width={isCompact ? "92%" : 560}
        styles={{
          header: {
            background:
              "linear-gradient(130deg, #eef2ff 0%, #dbeafe 48%, #e0f2fe 100%)",
            borderBottom: "1px solid #dbeafe",
          },
          body: {
            padding: 20,
            background: "linear-gradient(180deg, #f8fbff 0%, #ffffff 80%)",
          },
        }}
      >
        {isSummarizing ? (
          <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>
            <Spin size="large" style={{ marginBottom: 16 }} />
            <div>AI đang đọc và tổng hợp nội dung...</div>
          </div>
        ) : (
            docFileSummaries.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                {renderAiSummary(docFileSummaries[0].summary, { showContent: false })}
                {docFileSummaries.map((file, index) => (
                  <section
                    key={`${file.fileName}-${index}`}
                    style={{
                      border: "1px solid #dbe4f0",
                      borderRadius: 14,
                      padding: 14,
                      background: "#ffffff",
                      boxShadow: "0 4px 14px rgba(30, 64, 175, 0.06)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        color: "#1e293b",
                        fontWeight: 700,
                        marginBottom: 12,
                        wordBreak: "break-word",
                      }}
                    >
                      <FilePdfOutlined style={{ color: "#ef4444", fontSize: 18 }} />
                      <span>{file.fileName}</span>
                      <Tag color="blue" style={{ marginLeft: "auto", marginRight: 0 }}>
                        File {index + 1}/{docFileSummaries.length}
                      </Tag>
                    </div>
                    {renderAiSummary(file.summary, { showMetadata: false })}
                  </section>
                ))}
              </div>
            ) : renderAiSummary(docSummary)
        )}
      </Drawer>
    </div>
  );
};

export default DocumentDetailPage;
