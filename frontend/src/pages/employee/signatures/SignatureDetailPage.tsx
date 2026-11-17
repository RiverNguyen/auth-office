import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  Alert,
  Button,
  Card,
  Divider,
  Space,
  Spin,
  Tag,
  Typography,
  message,
  Tooltip,
  Layout,
  Timeline,
  Modal,
  Dropdown,
  Input,
  Select,
  Drawer,
  Tabs,
  Upload,
} from "antd";
import {
  FileProtectOutlined,
  LeftOutlined,
  CheckCircleFilled,
  SafetyCertificateOutlined,
  LoadingOutlined,
  DownloadOutlined,
  FileZipOutlined,
  RobotOutlined,
  UploadOutlined,
  DeleteOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import dayjs from "dayjs";
import PDFSigningModal from "@/components/pdf-signing/PDFSigningModal";
import signatureService, {
  type SignatureCoordsResponse,
  type SigningProviderItem,
} from "@/services/signatureService";
import authService from "@/services/authService";
import apiClient from "@/services/apiClient";
import documentService from "@/services/documentService";
import aiService from "@/services/aiService";
import userService, { type BackendUser } from "@/services/userService";
import { processSignatureBackground } from "@/utils/imageUtils";
import type {
  PdfAttachmentLite,
  SignedStampLite,
  SignatureZoneType,
} from "@/components/pdf-signing/types";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { showErrorNotification } from "../../../utils/notificationUtils";
import { EOFFICE_DOCUMENTS_REFRESH } from "@/constants/events";
import { parseDocAttachmentSignatureZones } from "@/utils/parseDocAttachmentSignatureZones";
import {
  pickMisaSigningToken,
  unwrapApiEnvelope,
  unwrapMisaCertList,
} from "@/utils/misaSigningToken";
import { resolveDocumentStepInitialSign } from "@/utils/workflowStepSigning";
import {
  attachmentRequiresInitialSign,
  attachmentRequiresInternalSign,
  attachmentRequiresApprovalSign,
  resolveSignerSequence,
} from "@/utils/signatureZoneRequirements";
import { ApprovalSignatureCreatorModal } from "@/pages/shared/profile/ApprovalSignatureCreatorModal";
import { historyActorFullName } from "@/utils/historyActor";

const URGENCY: Record<string, { color: string; label: string }> = {
  thuong: { color: "default", label: "Thường" },
  khan: { color: "orange", label: "Khẩn" },
  hoa_toc: { color: "red", label: "Hỏa tốc" },
};

const TRANSLATED_STATUS_MAP: Record<string, string> = {
  draft: "Dự thảo",
  submitted: "Trình ký",
  reviewing: "Chờ xét duyệt",
  approving: "Chờ phê duyệt",
  initial_signing: "Chờ ký nháy",
  signing: "Chờ ký số",
  signed: "Đã ký",
  approved: "Đã phê duyệt",
  publishing: "Chờ ban hành",
  rejected: "Bị từ chối",
  published: "Đã ban hành",
  overdue: "Quá hạn",
};

function resolveMisaImageSrc(imageBase64OrUrl?: string | null): string {
  const raw = String(imageBase64OrUrl || "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("data:") ||
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("blob:") ||
    raw.startsWith("/")
  ) {
    return raw;
  }
  return `data:image/png;base64,${raw}`;
}

function misaImagePreviewSrc(img?: {
  imageBase64?: string | null;
  imageUrl?: string | null;
}): string {
  return resolveMisaImageSrc(img?.imageUrl || img?.imageBase64 || "");
}

function profileString(
  profile: Record<string, unknown> | null | undefined,
  keys: string[],
): string {
  if (!profile) return "";
  for (const key of keys) {
    const value = profile[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Ảnh ký nháy / ký duyệt từ Supplier /me (không lấy user_org local). */
function pickSupplierSignatureUrls(profile: Record<string, unknown>) {
  const nested =
    profile.profile && typeof profile.profile === "object"
      ? (profile.profile as Record<string, unknown>)
      : {};
  const initial =
    profileString(profile, ["signatureImage", "signature_image"]) ||
    profileString(nested, ["signatureImage", "signature_image"]);
  const approval =
    profileString(profile, [
      "approvalSignatureImage",
      "approval_signature_image",
    ]) ||
    profileString(nested, [
      "approvalSignatureImage",
      "approval_signature_image",
    ]);
  return { initial: initial || null, approval: approval || null };
}

function filterMisaImagesByCert(
  images: Array<{ certAlias?: string | null }>,
  certId: string,
) {
  const key = String(certId).trim();
  if (!key) return images;
  return images.filter((img) => !img.certAlias || img.certAlias === key);
}

type CompletedSigningMode = "initial" | "approval" | "digital" | null;

export default function SignatureDetailPage() {
  const { id } = useParams();
  const docId = Number(id);
  const nav = useNavigate();
  const { user } = useAuthStore();
  const { darkMode } = useUIStore();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;

  const [loading, setLoading] = useState(true);
  const [doc, setDoc] = useState<any>(null);
  const [coordsData, setCoordsData] = useState<SignatureCoordsResponse | null>(
    null,
  );
  const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
  const [activeFileToSign, setActiveFileToSign] =
    useState<PdfAttachmentLite | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizedDone, setFinalizedDone] = useState(false);
  const [completedSigningMode, setCompletedSigningMode] =
    useState<CompletedSigningMode>(null);
  const [signatureError, setSignatureError] = useState(false);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [providers, setProviders] = useState<SigningProviderItem[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string>("");
  const [providerSessionId, setProviderSessionId] = useState<string | null>(
    null,
  );
  const [providerSessionStatus, setProviderSessionStatus] = useState<
    "pending" | "success" | "failed" | null
  >(null);
  const [providerRequireFinalizeSession, setProviderRequireFinalizeSession] =
    useState(false);
  const [startingProviderSigning, setStartingProviderSigning] = useState(false);
  const [confirmingProviderSession, setConfirmingProviderSession] =
    useState(false);

  // MISA / Software Signing states
  const [signMethod, setSignMethod] = useState<"software" | "usb">("software");
  const [internalOtpCode, setInternalOtpCode] = useState("");
  const [internalOtpLoading, setInternalOtpLoading] = useState(false);
  const [internalOtpSent, setInternalOtpSent] = useState(false);
  const [internalOtpCooldown, setInternalOtpCooldown] = useState(0);
  const [misaCerts, setMisaCerts] = useState<any[]>([]);
  const [misaCertPickerVisible, setMisaCertPickerVisible] = useState(false);
  const [selectedMisaCert, setSelectedMisaCert] = useState<any | null>(null);
  const [misaSignatureImages, setMisaSignatureImages] = useState<
    Array<{
      id: string;
      name: string;
      imageBase64: string;
      source: string;
    }>
  >([]);
  const [selectedMisaSignatureId, setSelectedMisaSignatureId] = useState<
    string | null
  >(null);
  const [misaImagesLoading, setMisaImagesLoading] = useState(false);
  const [misaSigningStatus, setMisaSigningStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "failed" | "rejected" | "expired";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [misaCredentials, setMisaCredentials] = useState({
    userName: "",
    password: "",
  });
  const [misaAccessToken, setMisaAccessToken] = useState<string | null>(null);
  const [misaOtpVisible, setMisaOtpVisible] = useState(false);
  const [misaOtpCode, setMisaOtpCode] = useState("");
  const [misaOtpUserName, setMisaOtpUserName] = useState("");
  const [misaOtpLoading, setMisaOtpLoading] = useState(false);
  const [misaOtpResendLoading, setMisaOtpResendLoading] = useState(false);
  const misaPollingRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (internalOtpCooldown > 0) {
      const timer = setTimeout(
        () => setInternalOtpCooldown((c) => c - 1),
        1000,
      );
      return () => clearTimeout(timer);
    }
  }, [internalOtpCooldown]);

  // AI summary drawer
  const [summaryVisible, setSummaryVisible] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [docSummary, setDocSummary] = useState("");

  // UI states for new Modals
  const [rejectOpen, setRejectOpen] = useState(false);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [delegateUserId, setDelegateUserId] = useState<number | undefined>(
    undefined,
  );
  const [submittingReject, setSubmittingReject] = useState(false);
  const [submittingDelegate, setSubmittingDelegate] = useState(false);
  const [activeRejectAttachmentId, setActiveRejectAttachmentId] = useState<
    number | undefined
  >(undefined);
  const [misaLoginVisible, setMisaLoginVisible] = useState(false);
  const [misaData, setMisaData] = useState<any>(null);
  const [userSignatureConfig, setUserSignatureConfig] = useState<any>(null);
  const finalizingRef = useRef(false);

  const [personalSignatureUrl, setPersonalSignatureUrl] = useState<
    string | null
  >(null);
  const [initialSignatureUrl, setInitialSignatureUrl] = useState<string | null>(
    null,
  );
  const [myMisaImages, setMyMisaImages] = useState<any[]>([]);
  const [loadingMyMisaImages, setLoadingMyMisaImages] = useState(false);
  const [activeSigTab, setActiveSigTab] = useState("ca");
  const [uploadingSignatureImage, setUploadingSignatureImage] = useState(false);
  const [approvalCreatorOpen, setApprovalCreatorOpen] = useState(false);
  const [signerComment, setSignerComment] = useState("");
  const [uploadingSupportingFiles, setUploadingSupportingFiles] =
    useState(false);
  const [deletingSupportingId, setDeletingSupportingId] = useState<
    number | null
  >(null);

  const normalizeSessionStatus = (
    status?: string | null,
  ): "pending" | "success" | "failed" => {
    if (status === "success") return "success";
    if (status === "failed") return "failed";
    return "pending";
  };

  const refreshCoords = useCallback(async () => {
    if (!docId) return;
    const res = await signatureService.getCoords(docId);
    setCoordsData(res.data);
  }, [docId]);

  const uploadSignaturePathToServer = async (
    processedBlob: Blob,
    originalName: string,
  ): Promise<string> => {
    const processedFile = new File(
      [processedBlob],
      originalName.replace(/\.[^/.]+$/, "") + ".png",
      { type: "image/png" },
    );
    const formData = new FormData();
    formData.append("file", processedFile);
    const uploadRes = await apiClient.post("/api/v1/upload/image", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    const relativeUrl = String(
      uploadRes.data?.data?.url ?? uploadRes.data?.url ?? "",
    ).trim();
    if (!relativeUrl) throw new Error("Không nhận được URL ảnh chữ ký");
    const signaturePath = relativeUrl.startsWith("http")
      ? new URL(relativeUrl).pathname
      : relativeUrl.startsWith("/")
        ? relativeUrl
        : `/${relativeUrl}`;
    if (signaturePath.length > 500) {
      throw new Error(
        "Đường dẫn ảnh chữ ký vượt quá 500 ký tự — vui lòng liên hệ quản trị",
      );
    }
    return signaturePath;
  };

  const handleUploadSignatureImage = async (file: File) => {
    setUploadingSignatureImage(true);
    try {
      const { blob: processedBlob } = await processSignatureBackground(file);
      const signaturePath = await uploadSignaturePathToServer(
        processedBlob,
        file.name,
      );
      // Lưu lên Supplier /me — cùng nguồn với Hồ sơ cá nhân
      const updated = await authService.updateProfile(
        isApprovalSign
          ? { approvalSignatureImage: signaturePath }
          : { signatureImage: signaturePath },
      );
      const urls = pickSupplierSignatureUrls(
        updated as unknown as Record<string, unknown>,
      );
      setPersonalSignatureUrl(urls.approval);
      setInitialSignatureUrl(urls.initial);
      setSignatureError(false);
      setMySignatureUrl(isApprovalSign ? urls.approval : urls.initial);
      message.success(`Đã tải ảnh ${imageSignLabel.toLowerCase()} thành công`);
    } catch (err: any) {
      showErrorNotification(
        err?.response?.data?.message ??
          err?.message ??
          `Không thể tải ảnh ${imageSignLabel.toLowerCase()}`,
      );
    } finally {
      setUploadingSignatureImage(false);
    }
    return false;
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [docRes, sigRes] = await Promise.all([
          documentService.getDocumentById(docId),
          signatureService.getCoords(docId),
        ]);
        if (!alive) return;
        setDoc(docRes.data);
        setCoordsData(sigRes.data);
      } catch {
        showErrorNotification("Không thể tải thông tin văn bản hoặc chữ ký");
      } finally {
        if (alive) setLoading(false);
      }
    })();

    // Ảnh ký nháy / ký duyệt từ Supplier /me (không dùng user_org local)
    authService
      .getProfile()
      .then((p) => {
        const urls = pickSupplierSignatureUrls(
          p as unknown as Record<string, unknown>,
        );
        setSignatureError(false);
        setPersonalSignatureUrl(urls.approval);
        // Không fallback ảnh ký duyệt sang ô ký nháy — hai loại tách biệt
        setInitialSignatureUrl(urls.initial);
      })
      .catch(() => {
        setSignatureError(true);
      });

    authService
      .getDigitalSignatureConfig()
      .then((res) => setUserSignatureConfig(res))
      .catch(() => setUserSignatureConfig(null));

    return () => {
      alive = false;
    };
  }, [docId]);

  useEffect(() => {
    try {
      const storageKey = `misa_sig_url_doc_${docId}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        setMySignatureUrl(saved);
      }
    } catch (err) {
      console.error(
        "Failed to load MISA signature url from localStorage:",
        err,
      );
    }
  }, [docId]);

  useEffect(() => {
    if (userSignatureConfig?.provider === "MISA_ESIGN") {
      setLoadingMyMisaImages(true);
      authService
        .listMisaSignatureImages()
        .then((list) => {
          setMyMisaImages(Array.isArray(list) ? list : []);
        })
        .catch(() => setMyMisaImages([]))
        .finally(() => setLoadingMyMisaImages(false));
    } else {
      setMyMisaImages([]);
    }
  }, [userSignatureConfig]);

  useEffect(() => {
    if (activeSigTab === "image") {
      setMySignatureUrl(personalSignatureUrl);
      return;
    }
    if (!userSignatureConfig?.provider) {
      // No provider configured -> use personal signature
      setMySignatureUrl(personalSignatureUrl);
    } else if (userSignatureConfig.provider === "MISA_ESIGN") {
      // MISA provider configured
      if (myMisaImages.length === 1) {
        // Exactly 1 image -> auto-select and use it
        const singleImg = myMisaImages[0];
        const url = misaImagePreviewSrc(singleImg);
        if (url) {
          setMySignatureUrl(url);
        }
      } else if (myMisaImages.length > 1) {
        // More than 1 image -> check if we have a chosen cert/sig saved
        try {
          const savedSig = localStorage.getItem(`misa_sig_url_doc_${docId}`);
          if (savedSig) {
            setMySignatureUrl(savedSig);
          } else if (!selectedMisaCert) {
            setMySignatureUrl(null);
          }
        } catch {
          setMySignatureUrl(null);
        }
      } else {
        setMySignatureUrl(null);
      }
    }
  }, [
    userSignatureConfig,
    personalSignatureUrl,
    myMisaImages,
    selectedMisaCert,
    docId,
    activeSigTab,
  ]);
  useEffect(() => {
    userService
      .getUsers({ limit: 1000 })
      .then((res) => setUsers(res.data || []))
      .catch(() => setUsers([]));
  }, []);

  useEffect(() => {
    let alive = true;
    signatureService
      .getProviders()
      .then((res) => {
        if (!alive) return;
        const payload = res?.data ?? {};
        const list = Array.isArray(payload.providers)
          ? payload.providers.filter((p) => p.enabled)
          : [];
        setProviders(list);
        if (payload.defaultProvider) {
          setSelectedProvider(payload.defaultProvider);
        } else if (list.length > 0) {
          setSelectedProvider(list[0].code);
        }
      })
      .catch(() => {
        if (!alive) return;
        setProviders([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    signatureService
      .getActiveSigningSession()
      .then((res) => {
        if (!alive) return;
        const session = res?.data;
        if (!session?.id) return;
        setProviderSessionId(session.id);
        setProviderSessionStatus("success");
        setProviderRequireFinalizeSession(false);
        if (session.provider) {
          setSelectedProvider(String(session.provider));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [docId]);

  // ─── Load MISA Certificate Selection from localStorage on mount ───
  useEffect(() => {
    // Load savedMisaCert từ localStorage luôn (không cần check selectedProvider)
    // Cái này chạy lúc component mount để restore từ localStorage
    try {
      const storageKey = `misa_cert_doc_${docId}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const cert = JSON.parse(saved);
        setSelectedMisaCert(cert);
      }
    } catch (err) {
      // Ignore parse errors
      console.error("Failed to load MISA cert from localStorage:", err);
    }
  }, [docId]); // Chỉ chạy khi docId thay đổi

  // ─── Re-load MISA cert khi selectedProvider = MISA_ESIGN (đảm bảo provider đã set) ───
  useEffect(() => {
    if (selectedProvider === "MISA_ESIGN" && !selectedMisaCert) {
      // Chỉ load nếu chưa có selectedMisaCert
      try {
        const storageKey = `misa_cert_doc_${docId}`;
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const cert = JSON.parse(saved);
          setSelectedMisaCert(cert);
        }
      } catch (err) {
        // Ignore parse errors
      }
    }
  }, [selectedProvider, docId]);

  // ─── Sync MISA Certificate when selectedProvider changes ───
  useEffect(() => {
    // Nếu selectedProvider không phải MISA_ESIGN thì clear cert và storage
    if (selectedProvider !== "MISA_ESIGN") {
      setSelectedMisaCert(null);
      try {
        const storageKey = `misa_cert_doc_${docId}`;
        localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
    }
  }, [selectedProvider, docId]);

  // ─── Save selectedMisaCert to localStorage when it changes ───
  useEffect(() => {
    if (selectedProvider === "MISA_ESIGN" && selectedMisaCert) {
      try {
        const storageKey = `misa_cert_doc_${docId}`;
        localStorage.setItem(storageKey, JSON.stringify(selectedMisaCert));
      } catch {
        // Ignore storage errors
      }
    }
  }, [selectedMisaCert, selectedProvider, docId]);

  // ─── Initialize selectedProvider from userSignatureConfig profile ───
  useEffect(() => {
    if (userSignatureConfig?.provider) {
      // Nếu user profile có cấu hình bất kỳ phần mềm ký số nào → tự động set provider
      setSelectedProvider(userSignatureConfig.provider);
    }
    if (userSignatureConfig?.username) {
      setMisaCredentials((prev) =>
        prev.userName
          ? prev
          : { ...prev, userName: String(userSignatureConfig.username) },
      );
    }
  }, [userSignatureConfig]);

  // ─── Build PdfAttachmentLite list for modal ───
  // Uses the signed file path if already signed by backend (filePath updated after previous signer)
  const attachments: PdfAttachmentLite[] = useMemo(() => {
    const docAtts = (doc?.DocAttachments ?? []) as any[];
    const coordsById = new Map(
      ((coordsData?.attachments ?? []) as any[]).map((a) => [a.id, a]),
    );
    return docAtts
      .filter((a: any) => a.fileType === "pdf")
      .map((a: any) => {
        const fromCoords = coordsById.get(a.id);
        return {
          id: a.id,
          fileName: a.fileName,
          url: a.filePath,
          signatureZones: parseDocAttachmentSignatureZones(
            a.signatureZones ?? a.signature_zones,
          ),
          isSupporting: Boolean(
            fromCoords?.isSupporting ?? a.isSupporting ?? a.is_supporting,
          ),
        };
      });
  }, [doc, coordsData?.attachments]);

  const activityItems = useMemo(() => {
    const histories: any[] = doc?.DocHistories ?? [];
    const creatorName = doc?.Creator?.fullName ?? "";

    // Timeline hiển thị theo thứ tự thời gian tăng dần
    const sorted = [...histories].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );

    const actionMap: Record<string, string> = {
      submit: "Trình ký",
      approve: "Ký duyệt",
      review: "Xét duyệt",
      reject: "Từ chối",
      reject_review: "Từ chối xét duyệt",
      reject_approve: "Từ chối ký duyệt",
      reject_initial: "Từ chối ký nháy",
      reject_sign: "Từ chối ký số",
      initial_sign: "Ký nháy",
      sign: "Ký số",
      publish: "Ban hành",
      create: "Tạo văn bản",
      recall: "Thu hồi",
      update: "Cập nhật",
      delegate: "Chuyển ký hộ",
      send_back: "Trả lại/Từ chối",
      confirm_coords: "Xác nhận tọa độ",
      delegate_confirm: "Xác nhận ký hộ",
      extend_deadline: "Gia hạn deadline",
      overdue: "Quá hạn",
      resubmit_overdue: "Trình lại văn bản quá hạn",
      upload_attachment: "Tải tệp bổ sung",
      delete_attachment: "Xóa tệp bổ sung",
      comment: "Nhận xét",
    };

    const colorMap: Record<string, string> = {
      submit: "blue",
      approve: "green",
      review: "blue",
      reject: "red",
      reject_review: "red",
      reject_approve: "red",
      reject_initial: "red",
      reject_sign: "red",
      initial_sign: "gold",
      sign: "purple",
      publish: "green",
      create: "gray",
      recall: "orange",
      update: "blue",
      delegate: "orange",
      send_back: "orange",
      confirm_coords: "blue",
      delegate_confirm: "green",
      extend_deadline: "orange",
      overdue: "red",
      resubmit_overdue: "blue",
      upload_attachment: "#06b6d4",
      delete_attachment: "#f59e0b",
      comment: "#3b82f6",
    };
    const resolveDisplayAction = (history: any) => {
      const signatures = Array.isArray(history?.newData?.signatures)
        ? history.newData.signatures
        : [];
      if (
        history?.action === "sign" &&
        signatures.some((s: any) => s?.signatureType === "APPROVAL")
      ) {
        return "approve";
      }
      if (
        history?.action === "sign" &&
        signatures.some((s: any) => s?.signatureType === "INITIAL")
      ) {
        return "initial_sign";
      }
      const desc = String(history?.description ?? "");
      if (
        history?.action === "reject_sign" &&
        /bước\s+"[^"]*(xét duyệt|ký duyệt|phê duyệt)/i.test(desc)
      ) {
        return "reject_approve";
      }
      if (
        history?.action === "reject_sign" &&
        /bước\s+"[^"]*ký nháy/i.test(desc)
      ) {
        return "reject_initial";
      }
      return history?.action;
    };
    const resolveDisplayDescription = (history: any, displayAction: string) => {
      const desc = history?.description ?? "";
      if (displayAction === "approve") {
        return desc
          .replaceAll("Ký số", "Ký duyệt")
          .replaceAll("ký số", "ký duyệt");
      }
      if (displayAction === "initial_sign") {
        return desc
          .replaceAll("Ký số", "Ký nháy")
          .replaceAll("ký số", "ký nháy");
      }
      if (displayAction === "reject_approve") {
        return desc
          .replaceAll("Từ chối ký số", "Từ chối ký duyệt")
          .replaceAll("từ chối ký số", "từ chối ký duyệt");
      }
      if (displayAction === "reject_initial") {
        return desc
          .replaceAll("Từ chối ký số", "Từ chối ký nháy")
          .replaceAll("từ chối ký số", "từ chối ký nháy");
      }
      return desc;
    };

    if (sorted.length === 0) {
      return [
        {
          time: doc?.createdAt,
          color: "gray",
          title: "Tạo văn bản",
          desc: `${creatorName} — Tạo bản nháp`,
        },
      ];
    }

    return sorted.map((h) => {
      const displayAction = resolveDisplayAction(h);
      return {
        time: h.createdAt,
        color: colorMap[displayAction] ?? "gray",
        title: actionMap[displayAction] ?? displayAction,
        desc: `${historyActorFullName(h)} — ${resolveDisplayDescription(
          h,
          displayAction,
        )}`,
      };
    });
  }, [doc]);

  // ─── Build initialStamps: only other users' stamps (read-only overlay) ───
  const initialStamps: SignedStampLite[] = useMemo(() => {
    if (!coordsData) return [];
    return (
      coordsData.signatures
        // Exclude current user's own stamps (handled separately via draftSignature)
        .filter((s) => !s.isCurrentUser)
        .map((s) => ({
          id: String(s.id),
          attachmentId: s.attachmentId,
          page: s.page,
          x: s.xPercent,
          y: s.yPercent,
          w: s.wPercent || 0,
          h: s.hPercent || 0,
          signedAt: s.signedAt ?? new Date().toISOString(),
          signerName: s.signerName,
          type: (s.signatureType?.toUpperCase() === "INITIAL"
            ? "INITIAL"
            : "INTERNAL") as "INTERNAL" | "INITIAL",
          isCurrentUser: false,
          isDraft: s.isDraft,
        }))
    );
  }, [coordsData]);

  // ─── Derive the ACTIVE drafts for the file currently being edited ───
  const activeDraftSignatures: SignedStampLite[] = useMemo(() => {
    if (!activeFileToSign || !coordsData) return [];

    const dbDrafts = coordsData.signatures.filter(
      (s) =>
        s.attachmentId === activeFileToSign.id && s.isCurrentUser && s.isDraft,
    );

    return dbDrafts.map((dbDraft) => {
      // Protect against 0/null values for width/height appearing as drafts
      // Default percentages for 800x1100 page size
      const defaultW =
        dbDraft.signatureType === "INITIAL" ? 0.14 : 0.55;
      const defaultH =
        dbDraft.signatureType === "INITIAL"
          ? 0.14 * (48 / 100)
          : 0.55 * (112 / 280);

      return {
        id: String(dbDraft.id),
        attachmentId: dbDraft.attachmentId,
        page: dbDraft.page,
        x: dbDraft.xPercent,
        y: dbDraft.yPercent,
        w: dbDraft.wPercent || defaultW,
        h: dbDraft.hPercent || defaultH,
        signedAt: dbDraft.signedAt ?? new Date().toISOString(),
        signerName: dbDraft.signerName,
        type: (dbDraft.signatureType?.toUpperCase() === "INITIAL"
          ? "INITIAL"
          : "INTERNAL") as "INTERNAL" | "INITIAL",
        isCurrentUser: true,
        isDraft: true,
        isConfirmed: dbDraft.isConfirmed,
      };
    });
  }, [activeFileToSign, coordsData]);

  // ─── Aggregate active and historical signatures for history card ───
  const allSignatures = useMemo(() => {
    const resolveSignerLabel = (
      username?: string | null,
      fallbackName?: string | null,
    ) => {
      const key = String(username ?? "").trim();
      if (key) {
        const matched = users.find(
          (u) =>
            String(u.id) === key ||
            String(u.username).toLowerCase() === key.toLowerCase(),
        );
        const fromUsers = matched?.fullName?.trim();
        if (fromUsers && fromUsers.toLowerCase() !== key.toLowerCase()) {
          return fromUsers;
        }
      }
      const fallback = String(fallbackName ?? "").trim();
      if (fallback && (!key || fallback.toLowerCase() !== key.toLowerCase())) {
        return fallback;
      }
      return fallback || key || "Hệ thống";
    };

    const placementKey = (s: {
      attachmentId?: number | null;
      page?: number | null;
      xPercent?: number | null;
      yPercent?: number | null;
      signerUsername?: string | null;
      signerId?: string | number | null;
    }) => {
      const signerKey = String(s.signerUsername ?? s.signerId ?? "")
        .trim()
        .toLowerCase();
      return [
        s.attachmentId ?? "",
        s.page ?? "",
        Number(s.xPercent || 0).toFixed(4),
        Number(s.yPercent || 0).toFixed(4),
        signerKey,
      ].join("|");
    };

    const histSigs: any[] = [];
    (doc?.DocHistories ?? []).forEach((h: any) => {
      if (
        ["sign", "approve", "initial_sign", "confirm_coords"].includes(
          h.action,
        ) &&
        h.newData
      ) {
        const historyName = historyActorFullName(h, "");
        if (h.newData.signatures) {
          h.newData.signatures.forEach((s: any) => {
            histSigs.push({
              ...s,
              signerUsername: s.signerUsername ?? h.username,
              signerName: resolveSignerLabel(
                s.signerUsername ?? h.username,
                historyName || s.signerName,
              ),
              signedAt: s.signTime || h.createdAt,
              isHistorical: true,
              isConfirmed: true,
            });
          });
          if (h.newData.delegatorSignatures) {
            h.newData.delegatorSignatures.forEach((ds: any) => {
              histSigs.push({
                ...ds,
                signerUsername: ds.signerUsername ?? h.username,
                signerName: resolveSignerLabel(
                  ds.signerUsername ?? h.username,
                  historyName || ds.signerName,
                ),
                signedAt: ds.signTime || h.createdAt,
                isHistorical: true,
                isConfirmed: true,
              });
            });
          }
        } else if (h.newData.id) {
          histSigs.push({
            ...h.newData,
            signerUsername: h.newData.signerUsername ?? h.username,
            signerName: resolveSignerLabel(
              h.newData.signerUsername ?? h.username,
              historyName || h.newData.signerName,
            ),
            signedAt: h.newData.signTime || h.createdAt,
            isHistorical: true,
          });
        }
      }
    });

    const activeSigs = (coordsData?.signatures ?? [])
      .filter((s) => s.isConfirmed || s.isDraft || s.signedAt)
      .map((s) => ({
        ...s,
        signerUsername: s.signerUsername,
        signerName: resolveSignerLabel(s.signerUsername, s.signerName),
        isHistorical: false,
        isConfirmed: s.isConfirmed || Boolean(s.signedAt),
        signedAt: s.signedAt || (s as any).signTime,
      }));

    // Dedup theo vị trí + người ký (không theo display name — tránh trùng tên/username).
    // Bản active ghi đè snapshot lịch sử cùng chỗ.
    const byPlacement = new Map<string, any>();
    [...histSigs, ...activeSigs].forEach((s) => {
      const key = placementKey(s);
      const prev = byPlacement.get(key);
      if (!prev) {
        byPlacement.set(key, s);
        return;
      }
      if (!s.isHistorical || prev.isHistorical) {
        byPlacement.set(key, {
          ...s,
          signerName:
            resolveSignerLabel(s.signerUsername, s.signerName) ||
            resolveSignerLabel(prev.signerUsername, prev.signerName),
        });
        return;
      }
      byPlacement.set(key, {
        ...prev,
        signerName:
          resolveSignerLabel(prev.signerUsername, prev.signerName) ||
          resolveSignerLabel(s.signerUsername, s.signerName),
      });
    });

    return Array.from(byPlacement.values()).sort((a, b) =>
      dayjs(b.signedAt).diff(dayjs(a.signedAt)),
    );
  }, [doc?.DocHistories, coordsData?.signatures, users]);

  const signerName = user?.fullName || "Người ký";

  // ─── Direct save to DB (from modal "Hoàn thành") ───
  const handleSaveDraft = useCallback(
    async (
      attachmentId: number,
      coords: {
        page: number;
        x: number;
        y: number;
        w: number;
        h: number;
        type: SignatureZoneType;
      }[],
    ) => {
      try {
        await signatureService.saveDraft(docId, {
          attachmentId,
          signatures: coords.map((c) => ({
            attachmentId,
            page: c.page,
            xPercent: c.x,
            yPercent: c.y,
            wPercent: c.w || 0,
            hPercent: c.h || 0,
            signatureType: c.type,
          })),
        });
        message.success("Đã lưu tọa độ chữ ký vào hệ thống");
        await refreshCoords();
      } catch {
        showErrorNotification(
          "Lỗi hệ thống. Không thể lưu tọa độ. Vui lòng thử lại.",
        );
      }
    },
    [docId, refreshCoords],
  );

  // ─── finalize ───
  const resolveSignatureSrc = (url?: string | null): string => {
    const value = String(url ?? "").trim();
    if (!value) return "";
    if (
      value.startsWith("http") ||
      value.startsWith("blob:") ||
      value.startsWith("data:")
    ) {
      return value;
    }
    const apiBase =
      (import.meta as any).env?.VITE_API_URL ||
      (import.meta as any).env?.VITE_BACKEND_URL ||
      "";
    const uploadBase = apiBase ? String(apiBase).replace(/\/$/, "") : "";
    return `${uploadBase}${value.startsWith("/") ? value : `/${value}`}`;
  };

  const signatureUrlToBase64 = async (
    url?: string | null,
  ): Promise<string | null> => {
    const src = resolveSignatureSrc(url);
    if (!src) return null;
    try {
      if (src.startsWith("data:")) return src;
      const res = await fetch(src, { credentials: "include" });
      if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || "") || null);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };

  const handleFinalize = async () => {
    if (isInitialSign || isApprovalSign || activeSigTab === "image") {
      await handleFinalizeInternal();
      return;
    }
    if (selectedProvider === "MISA_ESIGN" && !misaData) {
      if (!selectedMisaCert) {
        // If they haven't chosen a certificate yet, open MISA flow
        await handleStartProviderSigning();
        return;
      }
      // Trigger MISA Remote Signing, which will poll and then call handleFinalizeInternal on success
      await handleMisaInitiate();
      return;
    }
    await handleFinalizeInternal(misaData);
  };

  const handleFinalizeInternal = async (mData?: any) => {
    if (!docId || finalizingRef.current) return;
    finalizingRef.current = true;
    setFinalizing(true);
    const commentPayload = signerComment.trim() || undefined;
    try {
      let res: any;
      if (mData) {
        res = await signatureService.finalizeWithSession(
          docId,
          undefined,
          mData,
          commentPayload,
        );
      } else if (providerSessionId) {
        res = await signatureService.finalizeWithSession(
          docId,
          providerSessionId,
          undefined,
          commentPayload,
        );
      } else {
        // Ký nháy / ký duyệt bằng ảnh: gửi base64 hoặc path local cho backend đóng dấu.
        const imageUrl = isApprovalSign
          ? personalSignatureUrl || mySignatureUrl
          : initialSignatureUrl;
        let signatureImageBase64 =
          (await signatureUrlToBase64(imageUrl)) || undefined;
        if (!signatureImageBase64 && imageUrl) {
          // CORS/CDN fail → gửi path để backend đọc file local dưới /uploads
          const pathOnly = String(imageUrl)
            .replace(/^https?:\/\/[^/]+/i, "")
            .trim();
          if (
            pathOnly.includes("/uploads/") ||
            pathOnly.startsWith("/uploads")
          ) {
            signatureImageBase64 = pathOnly;
          }
        }
        if (!signatureImageBase64) {
          showErrorNotification(
            isApprovalSign
              ? "Bạn chưa có ảnh ký duyệt. Vui lòng tải ảnh ký duyệt trong Hồ sơ cá nhân."
              : "Bạn chưa có ảnh ký nháy. Vui lòng tải ảnh ký nháy trong Hồ sơ cá nhân.",
          );
          return;
        }
        res = await signatureService.finalize(docId, {
          signatureImageBase64,
          comment: commentPayload,
        });
      }
      const signingMode = (res as { signingMode?: string })?.signingMode;
      const wasInitial = isInitialSign || signingMode === "initial";
      const wasApproval = isApprovalSign || signingMode === "approval";
      message.success(
        res?.message ??
          (wasInitial
            ? "Ký nháy thành công."
            : wasApproval
              ? "Ký duyệt thành công."
              : "Đã thực hiện xác nhận ký."),
      );
      setActiveFileToSign(null);
      // Refresh document status
      const updatedDocRes = await documentService.getDocumentById(docId);
      setDoc(updatedDocRes.data);
      setCompletedSigningMode(
        wasInitial ? "initial" : wasApproval ? "approval" : "digital",
      );
      setFinalizedDone(true);
      setMisaData(null);
      resetMisaCertPicker();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
      nav(`/documents/${docId}`, { replace: true });
    } catch (err: any) {
      const text =
        err?.response?.data?.message ??
        `${signingModeLabel} thất bại, vui lòng thử lại.`;
      showErrorNotification(text);
    } finally {
      setFinalizing(false);
      finalizingRef.current = false;
    }
  };

  const stopMisaPolling = () => {
    if (misaPollingRef.current) {
      clearInterval(misaPollingRef.current);
      misaPollingRef.current = null;
    }
  };

  const startMisaPolling = (txId: string, accessToken: string) => {
    stopMisaPolling();
    let attempts = 0;
    const maxAttempts = 60; // 5 minutes

    misaPollingRef.current = setInterval(async () => {
      attempts++;
      if (attempts >= maxAttempts) {
        stopMisaPolling();
        setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
        message.error("Giao dịch ký MISA hết thời gian chờ.");
        return;
      }

      try {
        const res = await signatureService.getMisaStatus(txId, accessToken);
        // TransformInterceptor bọc trong { statusCode, message, data: { status, certSerial, ... } }
        const data = res?.data ?? res;
        if (data.status === "success") {
          stopMisaPolling();
          const selectedImage = misaSignatureImages.find(
            (img) => img.id === selectedMisaSignatureId,
          );
          const info = {
            certSerial: data.certSerial,
            certSubject: data.certSubject,
            signatureHash: data.signatureHash || data.signature,
            transactionId: txId,
            accessToken: accessToken || misaAccessToken || undefined,
            signatureImageBase64: selectedImage?.imageBase64 || undefined,
          };
          setMisaData(info);
          setMisaSigningStatus({
            visible: true,
            status: "success",
            message: "Ký văn bản thành công!",
          });
          setTimeout(async () => {
            setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
            await refreshCoords();
            await handleFinalizeInternal(info);
          }, 1500);
        } else if (["failed", "rejected", "expired"].includes(data.status)) {
          stopMisaPolling();
          setMisaSigningStatus({
            visible: true,
            status: data.status as any,
            message: `Ký thất bại: ${data.status}`,
          });
          setTimeout(
            () => setMisaSigningStatus((prev) => ({ ...prev, visible: false })),
            2500,
          );
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("MISA polling error:", err);
      }
    }, 5000);
  };

  const resetMisaCertPicker = () => {
    setSelectedMisaCert(null);
    setMisaSignatureImages([]);
    setSelectedMisaSignatureId(null);
    try {
      localStorage.removeItem(`misa_sig_url_doc_${docId}`);
    } catch {}
  };

  // Clear chỉ signature images, giữ selectedMisaCert để persist
  const clearMisaCertPickerData = () => {
    setMisaSignatureImages([]);
    setSelectedMisaSignatureId(null);
  };

  const normalizeMisaImageList = (payload: unknown): any[] => {
    const data = unwrapApiEnvelope(payload);
    if (Array.isArray(data)) return data;
    if (
      data &&
      typeof data === "object" &&
      Array.isArray((data as { data?: unknown[] }).data)
    ) {
      return (data as { data: unknown[] }).data;
    }
    return [];
  };

  const applyMisaCertImages = (images: any[]) => {
    // Always update state even when empty, so the UI can render a proper empty state
    setMisaSignatureImages(images);
    setSelectedMisaSignatureId(images[0]?.id ?? null);

    if (images.length === 0) {
      // Don't show a transient toast — the empty-state panel already explains next steps
      return;
    }

    if (images.length === 1) {
      const selectedImage = images[0];
      const url = misaImagePreviewSrc(selectedImage);
      if (url) {
        setMySignatureUrl(url);
        try {
          localStorage.setItem(`misa_sig_url_doc_${docId}`, url);
        } catch {}
        setMisaCertPickerVisible(false);
        message.success(
          `Đã chọn chứng thư số và ảnh ${signaturePlacementLabel}. Vui lòng nhấn "Chỉnh sửa" để đặt chữ ký lên tài liệu.`,
        );
      }
    }
  };

  const handleMisaCertSelect = async (cert: any) => {
    const certId = cert.keyAlias || cert.certAlias || cert.certKey || cert.id;
    if (!certId) {
      message.warning("Chứng thư không có mã định danh hợp lệ.");
      return;
    }
    setSelectedMisaCert(cert);
    try {
      localStorage.setItem(`misa_cert_doc_${docId}`, JSON.stringify(cert));
    } catch {}
    setMisaImagesLoading(true);
    setMisaSignatureImages([]);
    setSelectedMisaSignatureId(null);
    try {
      const all = await authService.listMisaSignatureImages();
      let images = filterMisaImagesByCert(all, String(certId));

      if (images.length === 0) {
        const res = await signatureService.getMisaCertSignatureImages(
          String(certId),
          misaAccessToken || undefined,
        );
        images = normalizeMisaImageList(res);
      }

      applyMisaCertImages(images);
    } catch (err: any) {
      const text =
        err?.response?.data?.message ??
        "Không tải được ảnh chữ ký của chứng thư.";
      showErrorNotification(text);
      setSelectedMisaCert(null);
    } finally {
      setMisaImagesLoading(false);
    }
  };

  const handleMisaSelectConfirm = () => {
    if (!selectedMisaCert) {
      message.warning("Vui lòng chọn chứng thư số trước.");
      return;
    }
    const selectedImage = misaSignatureImages.find(
      (img) => img.id === selectedMisaSignatureId,
    );
    const url = misaImagePreviewSrc(selectedImage);
    if (!url) {
      message.warning("Vui lòng chọn ảnh chữ ký mẫu.");
      return;
    }

    // Set the personal signature URL to use this MISA signature so it can be placed in the PDF editor!
    setMySignatureUrl(url);
    try {
      localStorage.setItem(`misa_sig_url_doc_${docId}`, url);
    } catch {}
    setMisaCertPickerVisible(false);
    message.success(
      `Đã chọn chứng thư số và ảnh ${signaturePlacementLabel}. Vui lòng nhấn "Chỉnh sửa" để đặt chữ ký lên tài liệu.`,
    );
  };

  const handleMisaInitiate = async () => {
    if (!selectedMisaCert) {
      message.warning("Vui lòng chọn chứng thư số trước.");
      return;
    }
    const certId =
      selectedMisaCert.keyAlias ||
      selectedMisaCert.certAlias ||
      selectedMisaCert.certKey ||
      selectedMisaCert.id;
    const selectedImage = misaSignatureImages.find(
      (img) => img.id === selectedMisaSignatureId,
    );
    if (!selectedImage?.imageBase64) {
      message.warning("Vui lòng chọn ảnh chữ ký mẫu.");
      return;
    }

    setMisaCertPickerVisible(false);
    setStartingProviderSigning(true);
    try {
      // Không chỉ định file: BE ký mọi PDF có vị trí chữ ký trong 1 giao dịch MISA (xác nhận 1 lần)
      const targetAttachmentId = undefined;
      const res = await signatureService.initiateMisaSigning(
        docId,
        String(certId),
        userSignatureConfig?.username || misaCredentials.userName || undefined,
        undefined,
        misaAccessToken || undefined,
        selectedImage.imageBase64,
        targetAttachmentId,
      );
      const resData = res?.data ?? res;
      const { transactionId, accessToken } = resData;
      if (!transactionId) {
        message.error(
          "Không nhận được transactionId từ MISA. Vui lòng thử lại.",
        );
        return;
      }
      const pollToken =
        accessToken || pickMisaSigningToken(resData) || misaAccessToken || "";
      if (pollToken) setMisaAccessToken(pollToken);
      setMisaSigningStatus({
        visible: true,
        status: "pending",
        message: "Mở app MISA eSign trên điện thoại để xác nhận ký văn bản…",
      });
      startMisaPolling(transactionId, pollToken);
    } catch (err: any) {
      const text =
        err?.response?.data?.message ?? "Không thể khởi tạo giao dịch MISA.";
      showErrorNotification(text);
    } finally {
      setStartingProviderSigning(false);
    }
  };

  const handleMisaLoginSubmit = async () => {
    if (!misaCredentials.userName) {
      message.warning("Vui lòng nhập MISA ID");
      return;
    }
    if (!misaCredentials.password) {
      message.warning("Vui lòng nhập mật khẩu MISA ID");
      return;
    }
    setMisaLoginVisible(false);
    await handleOpenMisaFlow({
      userName: misaCredentials.userName,
      password: misaCredentials.password,
      rememberCredentials: true,
    });
  };

  const openMisaCertPicker = (certs: unknown[]) => {
    if (certs.length === 0) {
      message.warning(
        "Không tìm thấy chứng thư số MISA. Vui lòng kiểm tra lại tài khoản.",
      );
      return;
    }
    setMisaCerts(certs);
    clearMisaCertPickerData();
    setMisaCertPickerVisible(true);
  };

  const handleOpenMisaFlow = async (creds?: {
    userName?: string;
    password?: string;
    rememberCredentials?: boolean;
  }) => {
    setStartingProviderSigning(true);
    const profileUser =
      userSignatureConfig?.username ||
      creds?.userName ||
      misaCredentials.userName;
    try {
      // Ưu tiên token server từ cấu hình Hồ sơ (đúng remote_signing JWT)
      if (userSignatureConfig?.provider === "MISA_ESIGN" && profileUser) {
        try {
          const certRes = await signatureService.getMisaCertificates(
            profileUser,
            creds?.password,
          );
          openMisaCertPicker(unwrapMisaCertList(certRes));
          if (creds?.rememberCredentials && creds.userName && creds.password) {
            void authService
              .updateDigitalSignatureConfig(
                "MISA_ESIGN",
                creds.userName,
                creds.password,
              )
              .then(() =>
                setUserSignatureConfig((prev: any) =>
                  prev
                    ? {
                        ...prev,
                        provider: "MISA_ESIGN",
                        username: creds.userName,
                        hasPassword: true,
                      }
                    : prev,
                ),
              )
              .catch(() => undefined);
          }
          return;
        } catch (profileErr: any) {
          const profileMsg = profileErr?.response?.data?.message ?? "";
          if (!profileMsg.includes("OTP")) {
            // thử luồng login bên dưới
          } else {
            throw profileErr;
          }
        }
      }

      const loginRes = await signatureService.misaLogin(
        creds?.userName || profileUser,
        creds?.password,
      );
      const loginData = loginRes?.data ?? loginRes;
      if (loginData?.requiresOtp) {
        setMisaOtpUserName(loginData.userName || profileUser || "");
        setMisaOtpCode("");
        setMisaOtpVisible(true);
        return;
      }

      const accessToken = pickMisaSigningToken(loginData);
      if (!accessToken) {
        message.error(
          `Không lấy được access token ${signingModeLabelLower} từ MISA.`,
        );
        return;
      }

      setMisaAccessToken(accessToken);
      try {
        const certRes =
          await signatureService.getMisaCertificatesWithToken(accessToken);
        openMisaCertPicker(unwrapMisaCertList(certRes));
      } catch {
        const certRes = await signatureService.getMisaCertificates(
          profileUser,
          creds?.password,
        );
        openMisaCertPicker(unwrapMisaCertList(certRes));
      }
      if (creds?.rememberCredentials && creds.userName && creds.password) {
        void authService
          .updateDigitalSignatureConfig(
            "MISA_ESIGN",
            creds.userName,
            creds.password,
          )
          .then(() =>
            setUserSignatureConfig((prev: any) =>
              prev
                ? {
                    ...prev,
                    provider: "MISA_ESIGN",
                    username: creds.userName,
                    hasPassword: true,
                  }
                : prev,
            ),
          )
          .catch(() => undefined);
      }
    } catch (err: any) {
      const text =
        err?.response?.data?.message ?? "Lỗi khi lấy danh sách chứng thư MISA.";
      const needsLogin =
        err?.response?.status === 400 &&
        (/yêu cầu userName và password/i.test(String(text)) ||
          /cấu hình.*ký số/i.test(String(text)) ||
          /phiên misa đã hết hạn/i.test(String(text)));
      if (needsLogin) {
        setMisaCredentials((prev) => ({
          ...prev,
          userName:
            prev.userName ||
            userSignatureConfig?.username ||
            profileUser ||
            "",
        }));
        setMisaLoginVisible(true);
      } else {
        showErrorNotification(text);
      }
    } finally {
      setStartingProviderSigning(false);
    }
  };

  const handleMisaOtpVerify = async () => {
    if (!misaOtpUserName) {
      message.warning("Thiếu thông tin tài khoản MISA ID");
      return;
    }
    if (!misaOtpCode || misaOtpCode.length !== 6) {
      message.warning("Vui lòng nhập mã OTP 6 chữ số");
      return;
    }
    setMisaOtpLoading(true);
    try {
      const verifyRes = await signatureService.misaVerifyOtp(
        misaOtpUserName,
        misaOtpCode,
      );
      const verifyData = verifyRes?.data ?? verifyRes;
      const accessToken = pickMisaSigningToken(verifyData);
      if (!accessToken) {
        message.error(
          "Xác thực OTP thành công nhưng không có access token. Vui lòng thử lại.",
        );
        return;
      }
      setMisaAccessToken(accessToken);
      setMisaOtpVisible(false);
      setMisaOtpCode("");
      message.success(
        "Xác thực OTP thành công! Đang lấy danh sách chứng thư số...",
      );
      try {
        const certRes =
          await signatureService.getMisaCertificatesWithToken(accessToken);
        openMisaCertPicker(unwrapMisaCertList(certRes));
      } catch {
        const certRes =
          await signatureService.getMisaCertificates(misaOtpUserName);
        openMisaCertPicker(unwrapMisaCertList(certRes));
      }
    } catch (err: any) {
      const text = err?.response?.data?.message ?? "Xác thực OTP thất bại.";
      showErrorNotification(text);
    } finally {
      setMisaOtpLoading(false);
    }
  };

  const handleMisaOtpResend = async () => {
    if (!misaOtpUserName) return;
    setMisaOtpResendLoading(true);
    try {
      await signatureService.misaResendOtp(misaOtpUserName);
      message.success("Đã gửi lại OTP qua SMS");
    } catch (err: any) {
      const text = err?.response?.data?.message ?? "Không gửi lại được OTP.";
      showErrorNotification(text);
    } finally {
      setMisaOtpResendLoading(false);
    }
  };

  const handleSendInternalOtp = async () => {
    setInternalOtpLoading(true);
    try {
      const res = await signatureService.sendOtp(Number(docId));
      setInternalOtpSent(true);
      setInternalOtpCooldown(60);
      message.success(
        res.message ||
          "Mã OTP xác thực ký số đã được gửi tới Email đăng ký của bạn.",
      );
    } catch (err: any) {
      const text = err?.response?.data?.message ?? "Gửi mã OTP thất bại.";
      showErrorNotification(text);
    } finally {
      setInternalOtpLoading(false);
    }
  };

  const handleVerifyInternalOtp = async () => {
    if (!internalOtpCode || internalOtpCode.length !== 6) {
      message.warning("Vui lòng nhập mã OTP 6 chữ số");
      return;
    }
    setInternalOtpLoading(true);
    try {
      const res = await signatureService.finalizeWithOtp(
        Number(docId),
        internalOtpCode,
      );
      message.success(
        res.message || `${signingModeLabel} và đóng dấu văn bản thành công!`,
      );
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
      window.dispatchEvent(new Event("notification-updated"));
      nav(`/documents/${docId}`, { replace: true });
    } catch (err: any) {
      const text =
        err?.response?.data?.message ??
        `Xác thực OTP ${signingModeLabelLower} thất bại.`;
      showErrorNotification(text);
    } finally {
      setInternalOtpLoading(false);
    }
  };

  const handleStartProviderSigning = async () => {
    if (!selectedProvider) {
      message.warning(`Vui lòng chọn nhà cung cấp ${signingModeLabelLower}`);
      return;
    }

    if (selectedProvider === "MISA_ESIGN") {
      clearMisaCertPickerData();
      await handleOpenMisaFlow();
      return;
    }

    setStartingProviderSigning(true);
    try {
      const res = await signatureService.initSigning(docId, selectedProvider);
      const data = res?.data;
      if (data?.reusedSession && data?.sessionId) {
        setProviderSessionId(data.sessionId);
        setProviderRequireFinalizeSession(false);
        setProviderSessionStatus("success");
        message.success(
          "Đã có phiên ký số trong ngày. Các lần ký sau không cần mở lại phần mềm CA.",
        );
        return;
      }
      if (data?.signingUrl) {
        setProviderSessionId(data.sessionId ?? null);
        setProviderRequireFinalizeSession(Boolean(data.requireFinalizeSession));
        setProviderSessionStatus(
          data.sessionStatus === "success" ? "success" : "pending",
        );
        window.open(data.signingUrl, "_blank");
        message.info(
          `Đã mở trang ${signingModeLabelLower}. Sau khi hoàn tất, vui lòng nhấn "Tôi đã ký xong" để hoàn tất.`,
        );
      } else {
        message.error(
          `Không nhận được URL ${signingModeLabelLower} từ nhà cung cấp.`,
        );
      }
    } catch (err: any) {
      const text =
        err?.response?.data?.message ??
        `Khởi tạo phiên ${signingModeLabelLower} thất bại.`;
      showErrorNotification(text);
    } finally {
      setStartingProviderSigning(false);
    }
  };

  const handleRefreshProviderSession = async () => {
    if (!providerSessionId) return;
    try {
      const res = await signatureService.getSigningSession(providerSessionId);
      const data = res?.data;
      setProviderSessionStatus(
        normalizeSessionStatus(data?.status as string | undefined),
      );
      setProviderRequireFinalizeSession(Boolean(data?.requireFinalizeSession));
    } catch {
      message.error("Không thể kiểm tra trạng thái phiên ký.");
    }
  };

  const handleCompleteProviderSession = async () => {
    if (!providerSessionId) return;
    setConfirmingProviderSession(true);
    try {
      await signatureService.completeSigningSession(providerSessionId);
      setProviderSessionStatus("success");
      await handleFinalize();
    } catch (err: any) {
      const text =
        err?.response?.data?.message ??
        `Xác nhận phiên ${signingModeLabelLower} thất bại.`;
      showErrorNotification(text);
    } finally {
      setConfirmingProviderSession(false);
    }
  };

  const handleDownloadAll = async () => {
    try {
      message.loading({
        content: "Đang chuẩn bị tệp nén...",
        key: "download-zip",
      });
      const res = await signatureService.downloadZip(docId);
      const blob = new Blob([res.data], { type: "application/zip" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Signed_Documents_${docId}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      message.success({
        content: "Tải tệp nén thành công!",
        key: "download-zip",
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[SignatureDetail] Download ZIP error:", err);
      message.error({
        content: "Không thể tải tệp nén. Vui lòng thử lại.",
        key: "download-zip",
      });
    }
  };

  // Bỏ qua cảnh báo biến chưa sử dụng để giữ nguyên code cho luồng OTP dự phòng
  if (false as boolean) {
    console.log(
      setInternalOtpCode,
      internalOtpLoading,
      internalOtpSent,
      userSignatureConfig,
      handleSendInternalOtp,
      handleVerifyInternalOtp,
      signMethod,
      setSignMethod,
      handleRefreshProviderSession,
      handleCompleteProviderSession,
      confirmingProviderSession,
    );
  }

  const isSigningAction = [
    "signing",
    "reviewing",
    "initial_signing",
    "submitted",
    "rejected",
  ].includes(doc?.status ?? "");
  const totalPdfCount = coordsData?.totalPdfCount ?? 0;

  const isFinalized =
    !isSigningAction && !["draft"].includes(doc?.status ?? "");
  const userId = user?.id != null ? String(user.id) : null;
  const pendingApproval =
    userId && Array.isArray(doc?.DocApprovals)
      ? doc.DocApprovals.find(
          (a: any) =>
            String(a.approverUsername ?? a.approverId ?? "") === userId &&
            a.status === "waiting",
        )
      : null;
  const isDelegateConfirm = Boolean(
    pendingApproval && pendingApproval.action === "delegate_confirm",
  );
  const currentStepData =
    pendingApproval && Array.isArray(doc?.Workflow?.WorkflowSteps)
      ? doc.Workflow.WorkflowSteps.find(
          (s: any) => s.id === pendingApproval.stepId,
        )
      : null;
  const currentActionType = currentStepData?.actionType;
  const docStepSignOverrides = (doc as any)?.stepInitialSignOverrides as
    | Record<string, boolean>
    | undefined;
  const userDoneApproval = useMemo(() => {
    if (!userId || !Array.isArray(doc?.DocApprovals)) return null;
    const done = doc.DocApprovals.filter(
      (a: any) =>
        String(a.approverUsername ?? a.approverId ?? "") === userId &&
        a.status === "done",
    );
    return (
      done.sort((a: any, b: any) => {
        const aTime = new Date(
          a.actedAt ?? a.updatedAt ?? a.createdAt ?? 0,
        ).getTime();
        const bTime = new Date(
          b.actedAt ?? b.updatedAt ?? b.createdAt ?? 0,
        ).getTime();
        return bTime - aTime;
      })[0] ?? null
    );
  }, [doc?.DocApprovals, userId]);
  const completedStepData = useMemo(() => {
    if (
      !userDoneApproval?.stepId ||
      !Array.isArray(doc?.Workflow?.WorkflowSteps)
    ) {
      return null;
    }
    return (
      doc.Workflow.WorkflowSteps.find(
        (s: any) => s.id === userDoneApproval.stepId,
      ) ?? null
    );
  }, [doc?.Workflow?.WorkflowSteps, userDoneApproval?.stepId]);
  const userCompletedSigningMode = useMemo<CompletedSigningMode>(() => {
    if (!completedStepData) return null;
    if (
      resolveDocumentStepInitialSign(completedStepData, docStepSignOverrides)
    ) {
      return "initial";
    }
    const actionType = completedStepData.actionType;
    if (["approve", "review"].includes(actionType)) return "approval";
    if (actionType === "sign") return "digital";
    return null;
  }, [completedStepData, docStepSignOverrides]);

  /** Chỉ ký nháy khi bước đang chờ cấu hình ký nháy — không suy từ status văn bản. */
  const isInitialSign = useMemo(() => {
    if (!pendingApproval || !currentStepData) return false;
    if (currentActionType === "initial_sign") return true;
    return resolveDocumentStepInitialSign(
      currentStepData,
      docStepSignOverrides,
    );
  }, [
    currentActionType,
    currentStepData,
    docStepSignOverrides,
    pendingApproval,
  ]);

  const isApprovalSign = useMemo(() => {
    if (!pendingApproval) return false;
    if (isInitialSign) return false;
    if (!currentStepData) return false;
    return ["approve", "review"].includes(currentStepData.actionType ?? "");
  }, [currentStepData, isInitialSign, pendingApproval]);

  const signingContextMode: CompletedSigningMode = isInitialSign
    ? "initial"
    : isApprovalSign
      ? "approval"
      : (userCompletedSigningMode ?? "digital");
  const signingContextStep = currentStepData ?? completedStepData;

  const signerSequence = useMemo(() => {
    if (!signingContextStep || !doc?.Workflow?.WorkflowSteps) return undefined;
    const steps = doc.Workflow.WorkflowSteps as any[];
    let relevant = steps;
    if (signingContextMode === "initial") {
      relevant = steps.filter(
        (step) =>
          step.actionType === "initial_sign" ||
          resolveDocumentStepInitialSign(step, docStepSignOverrides),
      );
    } else if (signingContextMode === "approval") {
      relevant = steps.filter(
        (step) =>
          ["approve", "review"].includes(step.actionType) &&
          !resolveDocumentStepInitialSign(step, docStepSignOverrides),
      );
    } else {
      relevant = steps.filter((step) => step.actionType === "sign");
    }
    return resolveSignerSequence(relevant, signingContextStep.id);
  }, [
    doc?.Workflow?.WorkflowSteps,
    docStepSignOverrides,
    signingContextMode,
    signingContextStep,
  ]);

  const localRequiredAttachmentIds = useMemo(() => {
    let zoneMatched: number[] = [];
    if (signingContextMode === "initial") {
      zoneMatched = attachments
        .filter((a) =>
          attachmentRequiresInitialSign(a.signatureZones, signerSequence),
        )
        .map((a) => a.id);
    } else if (signingContextMode === "approval") {
      zoneMatched = attachments
        .filter((a) =>
          attachmentRequiresApprovalSign(a.signatureZones, signerSequence),
        )
        .map((a) => a.id);
    } else {
      zoneMatched = attachments
        .filter((a) =>
          attachmentRequiresInternalSign(a.signatureZones, signerSequence),
        )
        .map((a) => a.id);
    }
    if (zoneMatched.length > 0) return zoneMatched;

    // Fallback: mọi PDF trình ký (trừ tệp bổ sung) — khớp backend
    const coordsById = new Map(
      ((coordsData?.attachments ?? []) as { id: number; isSupporting?: boolean }[]).map(
        (x) => [x.id, x],
      ),
    );
    return attachments
      .filter((a) => {
        const fromCoords = coordsById.get(a.id);
        const supporting = Boolean(
          fromCoords?.isSupporting ??
            (a as { isSupporting?: boolean }).isSupporting,
        );
        return !supporting;
      })
      .map((a) => a.id);
  }, [attachments, signingContextMode, signerSequence, coordsData?.attachments]);

  const imageSignLabel = isApprovalSign ? "Ký duyệt" : "Ký nháy";
  // Ký duyệt = approval_signature_image; ký nháy = signature_image (không dùng chéo)
  const imageSignatureUrl = isApprovalSign
    ? personalSignatureUrl
    : initialSignatureUrl;
  const imageSignatureMissingText = isApprovalSign
    ? "Bạn chưa tải ảnh ký duyệt. Vui lòng cập nhật tại Hồ sơ cá nhân."
    : "Bạn chưa tải ảnh ký nháy. Vui lòng cập nhật tại Hồ sơ cá nhân.";
  const imageSignatureDescription = isApprovalSign
    ? "Sử dụng ảnh ký duyệt cho vùng Ký duyệt trên PDF."
    : "Sử dụng ảnh ký nháy cho vùng Ký nháy trên PDF.";
  const signingModeLabel = isInitialSign
    ? "Ký nháy"
    : isApprovalSign
      ? "Ký duyệt"
      : "Ký số";
  const signingModeLabelLower = signingModeLabel.toLowerCase();
  const signaturePlacementLabel =
    signingContextMode === "initial"
      ? "chữ ký nháy"
      : signingContextMode === "approval"
        ? "chữ ký duyệt"
        : "chữ ký số";
  const caTabLabel = isApprovalSign
    ? "Ký duyệt bằng chứng thư số"
    : "Chữ ký số & Chứng thư số";
  const signingProviderLabel = isApprovalSign
    ? "Phương thức ký duyệt thực tế"
    : "Phương thức ký số thực tế";
  const signingProviderPlaceholder = isApprovalSign
    ? "Chọn nhà cung cấp ký duyệt"
    : "Chọn nhà cung cấp ký số";
  const fetchSignatureButtonLabel =
    selectedProvider === "MISA_ESIGN"
      ? isApprovalSign
        ? "Lấy chữ ký duyệt"
        : "Lấy chữ ký số"
      : isApprovalSign
        ? "Mở phần mềm ký duyệt"
        : "Mở phần mềm ký số";

  const requiredAttachmentIds = useMemo(() => {
    // Ưu tiên requiresSigning từ API (đã có fallback backend)
    if (Array.isArray(coordsData?.attachments) && coordsData.attachments.length > 0) {
      const fromApi = coordsData.attachments
        .filter((a: { requiresSigning?: boolean }) => a.requiresSigning === true)
        .map((a: { id: number }) => a.id);
      if (fromApi.length > 0) return fromApi;
    }
    return localRequiredAttachmentIds;
  }, [localRequiredAttachmentIds, coordsData?.attachments]);

  const requiredPdfCount = requiredAttachmentIds.length;
  const requiredSignatureType =
    signingContextMode === "initial"
      ? "INITIAL"
      : signingContextMode === "approval"
        ? "APPROVAL"
        : "INTERNAL";

  const requiredSignedCount = useMemo(() => {
    if (!requiredAttachmentIds.length) {
      return coordsData?.signedByCurrentUser ?? 0;
    }
    const sigs = (coordsData?.signatures ?? []) as any[];
    return requiredAttachmentIds.filter((attachmentId) =>
      sigs.some(
        (s) =>
          Number(s?.attachmentId) === attachmentId &&
          Boolean(s?.isCurrentUser) &&
          s?.signatureType === requiredSignatureType &&
          (Boolean(s?.isDraft) ||
            Boolean(s?.isConfirmed) ||
            Boolean(s?.signedAt)),
      ),
    ).length;
  }, [coordsData, requiredAttachmentIds, requiredSignatureType]);

  const allSigned =
    requiredPdfCount === 0 || requiredSignedCount >= requiredPdfCount;

  const showSigningWorkspace = Boolean(pendingApproval) && !finalizedDone;
  const effectiveCompletedSigningMode =
    completedSigningMode ?? userCompletedSigningMode;
  const completedModeLabel =
    effectiveCompletedSigningMode === "initial"
      ? "ký nháy"
      : effectiveCompletedSigningMode === "approval"
        ? "ký duyệt"
        : "ký số";
  const showCompletedSignDonePanel =
    !showSigningWorkspace && Boolean(effectiveCompletedSigningMode);
  const completionTagLabel =
    effectiveCompletedSigningMode === "initial"
      ? "Đã ký nháy"
      : effectiveCompletedSigningMode === "approval"
        ? "Đã ký duyệt"
        : "Đã ký số";

  useEffect(() => {
    if (doc) {
      setActiveSigTab(isInitialSign || isApprovalSign ? "image" : "ca");
    }
  }, [doc, isInitialSign, isApprovalSign]);

  useEffect(() => {
    setCompletedSigningMode(null);
    setFinalizedDone(false);
  }, [docId]);

  // UI: cho phép ký hộ cho các bước phê duyệt/ký số/xét duyệt/ký nháy
  const allowDelegate = Boolean(
    pendingApproval &&
    pendingApproval.action !== "delegate_confirm" &&
    ["approve", "sign", "review", "initial_sign"].includes(
      currentActionType ?? "",
    ),
  );

  const allowWholeDocumentReject = Boolean(
    pendingApproval &&
      pendingApproval.action !== "delegate_confirm" &&
      ["approve", "sign", "review", "initial_sign"].includes(
        currentActionType ?? "",
      ),
  );

  // UI: chỉ cho phép từ chối nếu step có sendBackToStep (theo luồng send-back)
  const allowReject = Boolean(
    pendingApproval &&
    pendingApproval.action !== "delegate_confirm" &&
    Boolean(currentStepData?.sendBackToStep),
  );
  const providerSessionReadyForFinalize = Boolean(
    providerSessionId &&
    (!providerRequireFinalizeSession || providerSessionStatus === "success"),
  );
  const finalizeDisabled =
    finalizing ||
    (!isDelegateConfirm &&
      ((requiredPdfCount > 0 && !allSigned) ||
        (!isInitialSign &&
          Boolean(providerSessionId) &&
          providerRequireFinalizeSession &&
          providerSessionStatus !== "success")));
  const finalizeTooltip = isInitialSign
    ? !isDelegateConfirm && !allSigned && requiredPdfCount > 0
      ? `Cần đặt chữ ký nháy đủ ${requiredPdfCount} file PDF cần ký nháy (đã đặt: ${requiredSignedCount})`
      : ""
    : providerSessionId
      ? providerRequireFinalizeSession && providerSessionStatus !== "success"
        ? "Vui lòng hoàn tất ký trên phần mềm CA rồi xác nhận phiên ký trước khi finalize."
        : ""
      : !isDelegateConfirm && !allSigned && requiredPdfCount > 0
        ? `Cần ký đủ ${requiredPdfCount} file PDF (đã ký: ${requiredSignedCount})`
        : "";
  const finalizeButtonLabel = finalizing
    ? "Đang thực hiện..."
    : isDelegateConfirm
      ? "Xác nhận ký hộ"
      : isInitialSign
        ? requiredPdfCount > 0
          ? `Xác nhận ký nháy (${requiredSignedCount}/${requiredPdfCount})`
          : "Xác nhận ký nháy"
        : providerSessionId
          ? "Xác nhận ký"
          : requiredPdfCount > 0
            ? "Xác nhận ký"
            : "Xác nhận phê duyệt";
  const delegateCandidates = (users || []).filter(
    (u: BackendUser) =>
      String(u.id) !== String(user?.id ?? "") &&
      u.status === "active" &&
      ["ROLE_MANAGER", "ROLE_DIRECTOR"].includes(u.Role?.code ?? ""),
  );
  const refreshAll = useCallback(async () => {
    const [docRes, sigRes] = await Promise.all([
      documentService.getDocumentById(docId),
      signatureService.getCoords(docId),
    ]);
    setDoc(docRes.data);
    setCoordsData(sigRes.data);
  }, [docId]);

  const handleSendBack = useCallback(
    async (reason: string, attachmentId?: number) => {
      await documentService.sendBackDoc(docId, {
        comment: reason,
        attachmentId,
      });
      message.success("Đã từ chối và gửi lại văn bản");
      await refreshAll();
      setActiveFileToSign(null);
      // Do not navigate away immediately for partial rejects, let user see the update.
      if (!attachmentId) {
        nav(-1);
      }
    },
    [docId, nav, refreshAll],
  );

  const supportingUploadBatchRef = useRef(false);

  const handleUploadSupportingFiles = useCallback(
    async (fileList: File[]) => {
      if (!docId || fileList.length === 0) return false;
      if (supportingUploadBatchRef.current) return false;
      supportingUploadBatchRef.current = true;
      setUploadingSupportingFiles(true);
      try {
        const uniqueFiles = Array.from(
          new Map(
            fileList.map((f) => [`${f.name}-${f.size}-${f.lastModified}`, f]),
          ).values(),
        );
        const res = await signatureService.uploadSupportingAttachments(
          docId,
          uniqueFiles,
        );
        message.success(res?.message ?? `Đã tải lên ${uniqueFiles.length} tệp`);
        await refreshAll();
      } catch (err: any) {
        message.error(
          err?.response?.data?.message ?? "Không thể tải tệp bổ sung",
        );
      } finally {
        setUploadingSupportingFiles(false);
        supportingUploadBatchRef.current = false;
      }
      return false;
    },
    [docId, refreshAll],
  );

  const handleDeleteSupportingFile = useCallback(
    async (attachmentId: number) => {
      if (!docId) return;
      setDeletingSupportingId(attachmentId);
      try {
        await signatureService.deleteSupportingAttachment(docId, attachmentId);
        message.success("Đã xóa tệp bổ sung");
        await refreshAll();
      } catch (err: any) {
        message.error(
          err?.response?.data?.message ?? "Không thể xóa tệp bổ sung",
        );
      } finally {
        setDeletingSupportingId(null);
      }
    },
    [docId, refreshAll],
  );

  const currentUsername = user?.id != null ? String(user.id) : "";

  const handleRejectSubmit = async () => {
    const reason = rejectReason.trim();
    if (!reason) {
      message.warning("Vui lòng nhập lý do từ chối");
      return;
    }
    setSubmittingReject(true);
    try {
      if (activeRejectAttachmentId) {
        await handleSendBack(reason, activeRejectAttachmentId);
      } else {
        const res = await signatureService.rejectSign(docId, reason);
        message.success(res?.message ?? "Từ chối ký thành công");
        await refreshAll();
        nav(-1);
      }
      setRejectOpen(false);
      setRejectReason("");
      setActiveRejectAttachmentId(undefined);
    } catch (err: any) {
      const text = err?.response?.data?.message ?? "Từ chối thất bại";
      showErrorNotification(text);
    } finally {
      setSubmittingReject(false);
    }
  };

  const handleDelegateInModal = useCallback(
    async (toUserId: number) => {
      try {
        await documentService.delegateDoc(docId, toUserId);
        message.success("Đã chuyển ký hộ thành công");
        await refreshAll();
        setActiveFileToSign(null);
        nav(-1);
      } catch (err: any) {
        const text =
          err?.response?.data?.message ?? err?.message ?? "Ký hộ thất bại";
        showErrorNotification(text);
        throw err;
      }
    },
    [docId, nav, refreshAll, showErrorNotification],
  );

  const handleDelegateSubmit = async () => {
    if (!delegateUserId) {
      message.warning("Vui lòng chọn người ký hộ");
      return;
    }
    setSubmittingDelegate(true);
    try {
      await handleDelegateInModal(delegateUserId);
      setDelegateOpen(false);
      setDelegateUserId(undefined);
    } catch (err: any) {
      const text = err?.response?.data?.message ?? "Ký hộ thất bại";
      showErrorNotification(text);
    } finally {
      setSubmittingDelegate(false);
    }
  };

  const handleSummarize = async () => {
    setIsSummarizing(true);
    setSummaryVisible(true);
    try {
      const res = await aiService.summarize(docId);
      setDocSummary(res.summary ?? "");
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

  return (
    <Layout
      className={`min-h-screen ${darkMode ? "bg-[#0f172a]" : "bg-[#f8fafc]"}`}
    >
      <div
        className="page-header compact"
        style={
          isCompact
            ? { flexDirection: "column", alignItems: "stretch", gap: 12 }
            : undefined
        }
      >
        <div>
          <h1
            className="page-title"
            style={isMobile ? { display: "flex", alignItems: "center", gap: 10 } : undefined}
          >
            {/* mobile: "Quay lại" thu thành mũi tên cạnh tiêu đề, bớt 1 hàng nút */}
            {isMobile && (
              <Button icon={<LeftOutlined />} onClick={() => nav(-1)} aria-label="Quay lại" />
            )}
            {showCompletedSignDonePanel
              ? `Chi tiết ${completedModeLabel}`
              : isInitialSign
                ? "Chi tiết ký nháy"
                : `Chi tiết ${signingModeLabelLower}`}
          </h1>
          <p className="page-subtitle">
            {showCompletedSignDonePanel
              ? `Bạn đã hoàn thành ${completedModeLabel} cho bước này`
              : isInitialSign
                ? "Xem & đặt chữ ký nháy trên PDF"
                : isApprovalSign
                  ? "Xem & đặt chữ ký duyệt trên PDF"
                  : "Xem & đặt chữ ký số — dữ liệu thật từ hệ thống"}
          </p>
        </div>
        <div className={isMobile ? "doc-detail-actions is-compact" : "doc-detail-actions"}>
          {!isMobile && (
            <Button
              block={isCompact}
              icon={<LeftOutlined />}
              onClick={() => nav(-1)}
            >
              Quay lại
            </Button>
          )}
          <Button
            block={isCompact}
            icon={<RobotOutlined />}
            onClick={handleSummarize}
            style={{ color: "#4f46e5", borderColor: "#4f46e5" }}
          >
            Tóm tắt AI
          </Button>
          {showSigningWorkspace && allowWholeDocumentReject && (
            <Button
              block={isCompact}
              danger
              icon={<StopOutlined />}
              onClick={() => {
                setActiveRejectAttachmentId(undefined);
                setRejectOpen(true);
              }}
            >
              {isInitialSign
                ? "Từ chối ký nháy"
                : isApprovalSign
                  ? "Từ chối ký duyệt"
                  : "Từ chối ký"}
            </Button>
          )}
          {showSigningWorkspace && (
            <Tooltip title={finalizeTooltip}>
              <Button
                block={isCompact}
                className="doc-action-primary"
                type="primary"
                icon={
                  finalizing ? (
                    <LoadingOutlined />
                  ) : (
                    <SafetyCertificateOutlined />
                  )
                }
                disabled={finalizeDisabled}
                onClick={handleFinalize}
                style={{
                  background:
                    isDelegateConfirm ||
                    allSigned ||
                    requiredPdfCount === 0 ||
                    providerSessionReadyForFinalize
                      ? "#14b8a6"
                      : undefined,
                  borderColor:
                    isDelegateConfirm ||
                    allSigned ||
                    requiredPdfCount === 0 ||
                    providerSessionReadyForFinalize
                      ? "#14b8a6"
                      : undefined,
                }}
              >
                {finalizeButtonLabel}
              </Button>
            </Tooltip>
          )}
          {(isFinalized || finalizedDone || showCompletedSignDonePanel) && (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: [
                  {
                    key: "zip",
                    label: "Tải về toàn bộ (ZIP)",
                    icon: <FileZipOutlined />,
                    onClick: handleDownloadAll,
                  },
                  { type: "divider" },
                  ...(coordsData?.attachments ?? []).map((a: any) => ({
                    key: a.id,
                    label: `Tải file: ${a.fileName}`,
                    icon: <DownloadOutlined />,
                    onClick: () => {
                      const path = attachments.find(
                        (at: any) => at.id === a.id,
                      )?.url;
                      if (path) {
                        const url = path.startsWith("/") ? path : `/${path}`;
                        window.open(url, "_blank");
                      } else {
                        message.warning("Không tìm thấy đường dẫn tệp tin");
                      }
                    },
                  })),
                ],
              }}
            >
              <Button
                block={isCompact}
                className="doc-action-primary"
                type="primary"
                icon={<DownloadOutlined />}
                style={{
                  background: "#2563eb",
                  borderColor: "#2563eb",
                  color: "#fff",
                  fontWeight: 600,
                  borderRadius: 10,
                }}
              >
                Tải về
              </Button>
            </Dropdown>
          )}
          {(isFinalized || finalizedDone) && (
            <Button
              block={isCompact}
              type="primary"
              icon={<CheckCircleFilled />}
              disabled
              style={{
                background: "#14b8a6",
                borderColor: "#14b8a6",
                color: "#fff",
                fontWeight: 600,
                opacity: 1,
                cursor: "default",
              }}
            >
              {completionTagLabel}
            </Button>
          )}
        </div>
      </div>

      <Spin spinning={loading}>
        <div className="content-card">
          <div className="content-card-header">
            <div>
              <div
                className="content-card-title"
                style={{ display: "flex", alignItems: "center", gap: 10 }}
              >
                <span
                  style={{
                    fontWeight: 800,
                    color: darkMode ? "#f8fafc" : "#0f172a",
                  }}
                >
                  {doc?.documentNumber ?? "—"}
                </span>
                {doc?.urgency && (
                  <Tag
                    color={URGENCY[doc.urgency]?.color ?? "default"}
                    style={{ margin: 0 }}
                  >
                    {URGENCY[doc.urgency]?.label ?? doc.urgency}
                  </Tag>
                )}
              </div>
              <div
                className={`text-xs ${darkMode ? "text-slate-400" : "text-gray-500"} mt-0.5`}
              >
                Người trình: <strong>{doc?.Creator?.fullName ?? "—"}</strong> •{" "}
                {doc?.createdAt
                  ? dayjs(doc.createdAt).format("DD/MM/YYYY HH:mm")
                  : "—"}
              </div>
            </div>
            <div
              className={`text-xs ${darkMode ? "text-slate-400" : "text-gray-500"}`}
            >
              Trạng thái:{" "}
              <Tag
                color={
                  isInitialSign
                    ? "gold"
                    : isApprovalSign
                      ? "blue"
                      : isSigningAction
                        ? "purple"
                        : "blue"
                }
                style={{ margin: 0 }}
              >
                {pendingApproval && isInitialSign
                  ? "Chờ ký nháy"
                  : pendingApproval && isApprovalSign
                    ? "Chờ ký duyệt"
                    : pendingApproval && isSigningAction
                      ? "Chờ ký số"
                      : (TRANSLATED_STATUS_MAP[doc?.status ?? ""] ??
                        doc?.status ??
                        "—")}
              </Tag>
            </div>
          </div>

          <div style={{ padding: "16px 20px" }}>
            <Typography.Title
              level={4}
              style={{ marginTop: 0, marginBottom: 4 }}
            >
              {doc?.title ?? "—"}
            </Typography.Title>

            <Divider style={{ margin: "12px 0" }} />

            <div
              className="grid"
              style={{
                gridTemplateColumns: isMobile
                  ? "minmax(0, 1fr)"
                  : isTablet
                    ? "minmax(0, 1fr)"
                    : "minmax(0, 1fr) minmax(0, 1fr)",
                gap: 16,
                alignItems: "start",
              }}
            >
              {/* LEFT: chữ ký + lịch sử */}
              <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
                {showCompletedSignDonePanel ? (
                  <Card
                    variant="outlined"
                    style={{ borderRadius: 14 }}
                    styles={{ body: { padding: 16 } }}
                  >
                    <Alert
                      type="success"
                      showIcon
                      message={`Đã hoàn thành ${completedModeLabel}`}
                      description="Văn bản đã chuyển sang bước tiếp theo trong luồng. Bạn có thể quay lại danh sách chờ ký."
                    />
                  </Card>
                ) : showSigningWorkspace ? (
                  <Card
                    variant="outlined"
                    style={{ borderRadius: 14 }}
                    styles={{ body: { padding: 16 } }}
                  >
                    <Tabs
                      activeKey={
                        isInitialSign || isApprovalSign ? "image" : activeSigTab
                      }
                      onChange={(key) => {
                        if (isInitialSign || isApprovalSign) return;
                        setActiveSigTab(key);
                      }}
                      tabBarStyle={
                        isInitialSign || isApprovalSign
                          ? { display: "none", margin: 0 }
                          : undefined
                      }
                      items={[
                        ...(isInitialSign || isApprovalSign
                          ? []
                          : [
                              {
                                key: "ca",
                                label: userSignatureConfig?.provider
                                  ? caTabLabel
                                  : "Chữ ký cá nhân",
                                children: (
                                  <div
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns: isMobile
                                        ? "1fr"
                                        : isTablet
                                          ? "1fr"
                                          : "1fr 1fr",
                                      gap: 24,
                                      alignItems: "start",
                                      marginTop: 8,
                                    }}
                                  >
                                    {/* ─── Left Column: Software Selection ─── */}
                                    <div
                                      style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 12,
                                      }}
                                    >
                                      <Typography.Text
                                        strong
                                        style={{ display: "block" }}
                                      >
                                        {signingProviderLabel}
                                      </Typography.Text>
                                      <Typography.Text
                                        type="secondary"
                                        style={{ fontSize: 12 }}
                                      >
                                        Chọn nhà cung cấp và thực hiện{" "}
                                        {signingModeLabelLower} trên ứng dụng di
                                        động hoặc trình duyệt.
                                      </Typography.Text>

                                      <Select
                                        value={selectedProvider || undefined}
                                        onChange={setSelectedProvider}
                                        placeholder={signingProviderPlaceholder}
                                        style={{ width: "100%" }}
                                        options={providers.map((p) => ({
                                          value: p.code,
                                          label: `${p.name || p.label || p.code} (${p.code})`,
                                        }))}
                                      />

                                      <Space wrap style={{ width: "100%" }}>
                                        <Button
                                          type="primary"
                                          loading={startingProviderSigning}
                                          onClick={handleStartProviderSigning}
                                          style={{
                                            background: "#0ea5e9",
                                            borderColor: "#0ea5e9",
                                          }}
                                        >
                                          {fetchSignatureButtonLabel}
                                        </Button>
                                      </Space>

                                      {providerSessionId &&
                                        selectedProvider !== "MISA_ESIGN" && (
                                          <Space
                                            direction="vertical"
                                            size={4}
                                            style={{ width: "100%" }}
                                          >
                                            <Typography.Text
                                              style={{ fontSize: 12 }}
                                            >
                                              Mã phiên: {providerSessionId}
                                            </Typography.Text>
                                            <Space wrap>
                                              <Tag
                                                color={
                                                  providerSessionStatus ===
                                                  "success"
                                                    ? "green"
                                                    : providerSessionStatus ===
                                                        "failed"
                                                      ? "red"
                                                      : "orange"
                                                }
                                              >
                                                Trạng thái phiên:{" "}
                                                {providerSessionStatus ===
                                                "success"
                                                  ? "Thành công"
                                                  : providerSessionStatus ===
                                                      "failed"
                                                    ? "Lỗi"
                                                    : "Đang chờ"}
                                              </Tag>
                                            </Space>
                                          </Space>
                                        )}
                                    </div>

                                    {/* ─── Right Column: Signature Image Display ─── */}
                                    <div
                                      style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 12,
                                      }}
                                    >
                                      {!userSignatureConfig?.provider ? (
                                        // Case A: User has NO digital signature provider configured -> Show E-Office hand-drawn personal signature
                                        <div
                                          style={{
                                            padding: 16,
                                            borderRadius: 12,
                                            border: darkMode
                                              ? "1px solid #334155"
                                              : "1px solid #e2e8f0",
                                            background: darkMode
                                              ? "#1e293b"
                                              : "#f8fafc",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 12,
                                          }}
                                        >
                                          <Typography.Text
                                            strong
                                            style={{ fontSize: 13 }}
                                          >
                                            Chữ ký cá nhân của bạn
                                          </Typography.Text>
                                          {mySignatureUrl ? (
                                            <div
                                              style={{
                                                height: 120,
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                background: "#fff",
                                                borderRadius: 8,
                                                padding: 12,
                                                border: "1px solid #e2e8f0",
                                                overflow: "hidden",
                                              }}
                                            >
                                              <img
                                                src={mySignatureUrl}
                                                alt="Signature preview"
                                                style={{
                                                  maxWidth: "100%",
                                                  maxHeight: "100%",
                                                  objectFit: "contain",
                                                }}
                                              />
                                            </div>
                                          ) : (
                                            <div
                                              style={{
                                                textAlign: "center",
                                                padding: "20px 0",
                                                color: "#94a3b8",
                                              }}
                                            >
                                              <Typography.Text type="secondary">
                                                Chưa tải ảnh chữ ký cá nhân. Vui
                                                lòng tải ảnh tại Hồ sơ → Chữ ký cá
                                                nhân.
                                              </Typography.Text>
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        // Case B: User HAS digital signature provider configured (e.g. MISA)
                                        <>
                                          {loadingMyMisaImages ? (
                                            <div
                                              style={{
                                                display: "flex",
                                                justifyContent: "center",
                                                alignItems: "center",
                                                height: 120,
                                              }}
                                            >
                                              <Spin
                                                size="small"
                                                tip={`Đang tải ảnh ${signingModeLabelLower}...`}
                                              />
                                            </div>
                                          ) : myMisaImages.length === 1 ? (
                                            // Sub-case B1: Exactly 1 image -> Show it directly
                                            <div
                                              style={{
                                                padding: 16,
                                                borderRadius: 12,
                                                border: darkMode
                                                  ? "1px solid #334155"
                                                  : "1px solid #e2e8f0",
                                                background: darkMode
                                                  ? "#1e293b"
                                                  : "#f8fafc",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 12,
                                              }}
                                            >
                                              <div
                                                style={{
                                                  display: "flex",
                                                  alignItems: "center",
                                                  gap: 6,
                                                }}
                                              >
                                                <SafetyCertificateOutlined
                                                  style={{
                                                    color: "#10b981",
                                                    fontSize: 14,
                                                  }}
                                                />
                                                <Typography.Text
                                                  strong
                                                  style={{ fontSize: 13 }}
                                                >
                                                  {isApprovalSign
                                                    ? "Chữ ký duyệt & Chứng thư số duy nhất"
                                                    : "Chữ ký số & Chứng thư số duy nhất"}
                                                </Typography.Text>
                                              </div>
                                              <div
                                                style={{
                                                  height: 120,
                                                  display: "flex",
                                                  alignItems: "center",
                                                  justifyContent: "center",
                                                  background: "#fff",
                                                  borderRadius: 8,
                                                  padding: 12,
                                                  border: "1px solid #e2e8f0",
                                                  overflow: "hidden",
                                                }}
                                              >
                                                <img
                                                  src={misaImagePreviewSrc(
                                                    myMisaImages[0],
                                                  )}
                                                  alt="Misa signature preview"
                                                  style={{
                                                    maxWidth: "100%",
                                                    maxHeight: "100%",
                                                    objectFit: "contain",
                                                  }}
                                                />
                                              </div>
                                              <div
                                                style={{
                                                  fontSize: 11,
                                                  color: "#64748b",
                                                  textAlign: "center",
                                                }}
                                              >
                                                Tên: {myMisaImages[0].name}
                                              </div>
                                            </div>
                                          ) : myMisaImages.length > 1 ? (
                                            // Sub-case B2: More than 1 image -> Check if selected
                                            selectedMisaCert && mySignatureUrl ? (
                                              // Already chosen a cert and image
                                              <div
                                                style={{
                                                  padding: 16,
                                                  borderRadius: 12,
                                                  border: darkMode
                                                    ? "1px solid #334155"
                                                    : "1px solid #e2e8f0",
                                                  background: darkMode
                                                    ? "#1e293b"
                                                    : "#f8fafc",
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 12,
                                                }}
                                              >
                                                <div
                                                  style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 6,
                                                    justifyContent:
                                                      "space-between",
                                                  }}
                                                >
                                                  <div
                                                    style={{
                                                      display: "flex",
                                                      alignItems: "center",
                                                      gap: 6,
                                                    }}
                                                  >
                                                    <SafetyCertificateOutlined
                                                      style={{
                                                        color: "#10b981",
                                                        fontSize: 14,
                                                      }}
                                                    />
                                                    <Typography.Text
                                                      strong
                                                      style={{ fontSize: 13 }}
                                                    >
                                                      {isApprovalSign
                                                        ? "Chứng thư số & Chữ ký duyệt đã chọn"
                                                        : "Chứng thư số & Chữ ký đã chọn"}
                                                    </Typography.Text>
                                                  </div>
                                                  <Button
                                                    type="text"
                                                    size="small"
                                                    onClick={() => {
                                                      clearMisaCertPickerData();
                                                      handleStartProviderSigning();
                                                    }}
                                                  >
                                                    Chọn lại
                                                  </Button>
                                                </div>

                                                <div
                                                  style={{
                                                    height: 120,
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    background: "#fff",
                                                    borderRadius: 8,
                                                    padding: 12,
                                                    border: "1px solid #e2e8f0",
                                                    overflow: "hidden",
                                                  }}
                                                >
                                                  <img
                                                    src={mySignatureUrl}
                                                    alt="Signature preview"
                                                    style={{
                                                      maxWidth: "100%",
                                                      maxHeight: "100%",
                                                      objectFit: "contain",
                                                    }}
                                                  />
                                                </div>

                                                <div
                                                  style={{
                                                    fontSize: 11,
                                                    lineHeight: "1.5",
                                                    display: "flex",
                                                    flexDirection: "column",
                                                    gap: 6,
                                                  }}
                                                >
                                                  <div>
                                                    <div
                                                      style={{
                                                        fontWeight: 600,
                                                        color: darkMode
                                                          ? "#f8fafc"
                                                          : "#0f172a",
                                                        fontSize: 12,
                                                      }}
                                                    >
                                                      {selectedMisaCert.certName ||
                                                        selectedMisaCert.subjectName ||
                                                        selectedMisaCert.appName ||
                                                        "MISA TEST"}
                                                    </div>
                                                  </div>
                                                  <div
                                                    style={{ color: "#64748b" }}
                                                  >
                                                    Serial:{" "}
                                                    <code
                                                      style={{
                                                        fontSize: 10,
                                                        background: darkMode
                                                          ? "#0f172a"
                                                          : "#f1f5f9",
                                                        padding: "2px 4px",
                                                        borderRadius: 4,
                                                      }}
                                                    >
                                                      {
                                                        selectedMisaCert.serialNumber
                                                      }
                                                    </code>
                                                  </div>
                                                  <div
                                                    style={{ color: "#94a3b8" }}
                                                  >
                                                    Hạn:{" "}
                                                    {selectedMisaCert.effectiveDate ||
                                                    selectedMisaCert.validFrom
                                                      ? dayjs(
                                                          selectedMisaCert.effectiveDate ||
                                                            selectedMisaCert.validFrom,
                                                        ).format("DD/MM/YYYY")
                                                      : "N/A"}{" "}
                                                    -{" "}
                                                    {selectedMisaCert.expirationDate ||
                                                    selectedMisaCert.validTo
                                                      ? dayjs(
                                                          selectedMisaCert.expirationDate ||
                                                            selectedMisaCert.validTo,
                                                        ).format("DD/MM/YYYY")
                                                      : "N/A"}
                                                  </div>
                                                </div>
                                              </div>
                                            ) : (
                                              // Not chosen yet -> Display blank gray image box + prompt/notification
                                              <div
                                                style={{
                                                  padding: 16,
                                                  borderRadius: 12,
                                                  border: darkMode
                                                    ? "1px solid #334155"
                                                    : "1px solid #e2e8f0",
                                                  background: darkMode
                                                    ? "#1e293b"
                                                    : "#f8fafc",
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 12,
                                                }}
                                              >
                                                <div
                                                  style={{
                                                    height: 120,
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    background: darkMode
                                                      ? "#334155"
                                                      : "#e2e8f0",
                                                    borderRadius: 8,
                                                    padding: 12,
                                                    border: darkMode
                                                      ? "1px solid #475569"
                                                      : "1px solid #cbd5e1",
                                                    color: darkMode
                                                      ? "#94a3b8"
                                                      : "#64748b",
                                                  }}
                                                >
                                                  <Typography.Text
                                                    type="secondary"
                                                    style={{
                                                      fontSize: 12,
                                                      textAlign: "center",
                                                    }}
                                                  >
                                                    Chưa chọn chứng thư số & ảnh{" "}
                                                    {isApprovalSign
                                                      ? "chữ ký duyệt"
                                                      : "chữ ký"}
                                                  </Typography.Text>
                                                </div>
                                                <div
                                                  style={{
                                                    padding: "8px 12px",
                                                    borderRadius: 8,
                                                    background:
                                                      "rgba(234, 179, 8, 0.1)",
                                                    border:
                                                      "1px solid rgba(234, 179, 8, 0.2)",
                                                    color: "#d97706",
                                                    fontSize: 12,
                                                    lineHeight: "1.4",
                                                  }}
                                                >
                                                  ⚠️ Tài khoản của bạn có nhiều
                                                  chứng thư số. Vui lòng bấm vào{" "}
                                                  <strong>
                                                    "
                                                    {isApprovalSign
                                                      ? "Lấy chữ ký duyệt"
                                                      : "Lấy chữ ký số"}
                                                    "
                                                  </strong>{" "}
                                                  để chọn chứng thư & ảnh chữ ký
                                                  muốn sử dụng.
                                                </div>
                                              </div>
                                            )
                                          ) : (
                                            // Sub-case B3: 0 MISA signature images
                                            <div
                                              style={{
                                                padding: 16,
                                                borderRadius: 12,
                                                border: darkMode
                                                  ? "1px solid #334155"
                                                  : "1px solid #e2e8f0",
                                                background: darkMode
                                                  ? "#1e293b"
                                                  : "#f8fafc",
                                                textAlign: "center",
                                                color: "#94a3b8",
                                                minHeight: 180,
                                                display: "flex",
                                                flexDirection: "column",
                                                alignItems: "center",
                                                justifyContent: "center",
                                                gap: 12,
                                              }}
                                            >
                                              <Typography.Text
                                                type="secondary"
                                                style={{ fontSize: 12 }}
                                              >
                                                Tài khoản chưa có ảnh{" "}
                                                {isApprovalSign
                                                  ? "chữ ký duyệt MISA eSign"
                                                  : "chữ ký MISA eSign"}
                                                .
                                              </Typography.Text>
                                              <Typography.Text
                                                type="secondary"
                                                style={{ fontSize: 11 }}
                                              >
                                                Vui lòng vào{" "}
                                                <strong>
                                                  Hồ sơ → Cấu hình Ký số → Ảnh chữ
                                                  ký MISA eSign
                                                </strong>{" "}
                                                để tải lên ảnh chữ ký từ app MISA.
                                              </Typography.Text>
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>
                                ),
                              },
                            ]),
                        {
                          key: "image",
                          label: imageSignLabel,
                          children: (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 12,
                                marginTop:
                                  isInitialSign || isApprovalSign ? 0 : 8,
                              }}
                            >
                              <Typography.Text
                                strong
                                style={{ display: "block" }}
                              >
                                {imageSignLabel}
                              </Typography.Text>
                              <Typography.Text
                                type="secondary"
                                style={{ fontSize: 12 }}
                              >
                                {imageSignatureDescription}
                              </Typography.Text>
                              {imageSignatureUrl ? (
                                <div
                                  style={{
                                    height: 120,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    background: "#fff",
                                    borderRadius: 8,
                                    padding: 12,
                                    border: "1px solid #e2e8f0",
                                    overflow: "hidden",
                                    width: "max-content",
                                  }}
                                >
                                  <img
                                    src={imageSignatureUrl}
                                    alt={`${imageSignLabel} preview`}
                                    style={{
                                      maxWidth: "100%",
                                      maxHeight: "100%",
                                      objectFit: "contain",
                                    }}
                                  />
                                </div>
                              ) : (
                                <div
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 8,
                                  }}
                                >
                                  <Typography.Text
                                    type="danger"
                                    style={{ fontSize: 12 }}
                                  >
                                    {imageSignatureMissingText}
                                  </Typography.Text>
                                </div>
                              )}
                              {isApprovalSign ? (
                                <Button
                                  icon={<UploadOutlined />}
                                  loading={uploadingSignatureImage}
                                  type={imageSignatureUrl ? "default" : "primary"}
                                  onClick={() => setApprovalCreatorOpen(true)}
                                  style={{ width: "fit-content" }}
                                >
                                  {imageSignatureUrl
                                    ? "Tạo/đổi ảnh ký duyệt"
                                    : "Tạo ảnh ký duyệt"}
                                </Button>
                              ) : (
                                <Upload
                                  accept=".jpg,.jpeg,.png,.webp"
                                  showUploadList={false}
                                  beforeUpload={(file) =>
                                    handleUploadSignatureImage(file as File)
                                  }
                                >
                                  <Button
                                    icon={<UploadOutlined />}
                                    loading={uploadingSignatureImage}
                                    type={
                                      imageSignatureUrl ? "default" : "primary"
                                    }
                                    style={{ width: "fit-content" }}
                                  >
                                    {imageSignatureUrl
                                      ? `Đổi ảnh ${imageSignLabel.toLowerCase()}`
                                      : `Tải ảnh ${imageSignLabel.toLowerCase()}`}
                                  </Button>
                                </Upload>
                              )}
                            </div>
                          ),
                        },
                        // Bước Ký số bắt buộc chữ ký số (MISA/CA) — không cho ký bằng ảnh
                      ].filter(
                        (tab) =>
                          tab.key !== "image" || isInitialSign || isApprovalSign,
                      )}
                    />
                  </Card>
                ) : null}

                <Card
                  title="Lịch sử ký"
                  variant="outlined"
                  style={{ borderRadius: 14 }}
                  styles={{ body: { padding: 16 } }}
                >
                  {!allSignatures.length ? (
                    <div className="text-xs text-gray-500">
                      Chưa có chữ ký nào.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {allSignatures.map((s, idx) => (
                        <div
                          key={`${s.id}-${idx}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "10px 12px",
                            borderRadius: 12,
                            background: s.isHistorical
                              ? "rgba(244,63,94,0.05)"
                              : "rgba(20,184,166,0.08)",
                            border: s.isHistorical
                              ? "1px solid rgba(244,63,94,0.1)"
                              : "1px solid rgba(20,184,166,0.20)",
                          }}
                        >
                          <div>
                            <div className="text-sm font-semibold">
                              {s.signerName} — file #{s.attachmentId} — trang{" "}
                              {s.page}
                            </div>
                            <div className="text-xs text-gray-500">
                              x={s.xPercent?.toFixed(3)}, y=
                              {s.yPercent?.toFixed(3)} •{" "}
                              {s.signedAt
                                ? dayjs(s.signedAt).format("HH:mm DD/MM/YYYY")
                                : "—"}
                            </div>
                          </div>
                          <Tag
                            color={
                              s.isHistorical
                                ? "default"
                                : s.isConfirmed
                                  ? "teal"
                                  : "orange"
                            }
                            style={{ margin: 0 }}
                          >
                            {s.isHistorical
                              ? "Lịch sử"
                              : s.isDraft && !s.isConfirmed
                                ? "Cần chỉnh sửa"
                                : s.signatureType === "INITIAL"
                                  ? "Ký nháy"
                                  : s.signatureType === "APPROVAL"
                                    ? "Ký duyệt"
                                    : "Ký số"}
                          </Tag>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              {/* RIGHT: PDF + nhận xét + hoạt động */}
              <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
                {/* ─── PDF attachment list with sign status ─── */}
                <Card
                  title={
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      {/* tiêu đề dài: cho xuống dòng thay vì antd cắt "…" trên mobile */}
                      <span style={{ whiteSpace: "normal" }}>
                        {requiredPdfCount > 0
                          ? `File PDF đính kèm (${requiredSignedCount}/${requiredPdfCount} đã đặt ${signaturePlacementLabel})`
                          : `File PDF đính kèm (${totalPdfCount} file — không có file cần ${signaturePlacementLabel})`}
                      </span>
                    </div>
                  }
                  variant="outlined"
                  style={{ borderRadius: 14 }}
                  styles={{ body: { padding: 16 } }}
                >
                  <div className="space-y-2">
                  {showSigningWorkspace && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                        marginBottom: 12,
                        paddingBottom: 12,
                        borderBottom: "1px solid #e2e8f0",
                      }}
                    >
                      <div>
                        <Typography.Text
                          strong
                          style={{ display: "block", marginBottom: 6 }}
                        >
                          Ý kiến người ký (tuỳ chọn)
                        </Typography.Text>
                        <Input.TextArea
                          value={signerComment}
                          onChange={(e) => setSignerComment(e.target.value)}
                          placeholder="Nhập ý kiến / nhận xét của bạn trước khi xác nhận ký..."
                          rows={3}
                          maxLength={1000}
                          showCount
                        />
                      </div>
                      <div>
                        <Typography.Text
                          strong
                          style={{ display: "block", marginBottom: 6 }}
                        >
                          Tải tệp bổ sung (tuỳ chọn)
                        </Typography.Text>
                        <Typography.Text
                          type="secondary"
                          style={{
                            display: "block",
                            fontSize: 12,
                            marginBottom: 8,
                          }}
                        >
                          File bổ sung chỉ để tham khảo, không dùng để ký. Chỉ nhận
                          PDF, Word, Excel, ZIP/RAR, TXT — không nhận ảnh.
                        </Typography.Text>
                        <Upload.Dragger
                          multiple
                          showUploadList={false}
                          disabled={uploadingSupportingFiles}
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.txt"
                          beforeUpload={(file, fileList) => {
                            const name = String(file.name || "").toLowerCase();
                            const allowed =
                              /\.(pdf|docx?|xlsx?|zip|rar|txt)$/i.test(name);
                            if (!allowed) {
                              message.error(
                                "Chỉ chấp nhận PDF, Word, Excel, ZIP/RAR hoặc TXT. Không hỗ trợ ảnh.",
                              );
                              return Upload.LIST_IGNORE;
                            }
                            if (file === fileList[0]) {
                              void handleUploadSupportingFiles(
                                (fileList as File[]).filter((f) =>
                                  /\.(pdf|docx?|xlsx?|zip|rar|txt)$/i.test(
                                    String(f.name || ""),
                                  ),
                                ),
                              );
                            }
                            return Upload.LIST_IGNORE;
                          }}
                          style={{ padding: "12px 8px" }}
                        >
                          <p
                            className="ant-upload-drag-icon"
                            style={{ marginBottom: 8 }}
                          >
                            <UploadOutlined style={{ color: "#4f46e5" }} />
                          </p>
                          <p className="ant-upload-text" style={{ fontSize: 13 }}>
                            {uploadingSupportingFiles
                              ? "Đang tải lên..."
                              : "Kéo thả file vào đây, hoặc bấm để chọn"}
                          </p>
                          <p className="ant-upload-hint" style={{ fontSize: 12 }}>
                            PDF, Word, Excel, ZIP — tối đa 10 tệp mỗi lần (không
                            nhận ảnh)
                          </p>
                        </Upload.Dragger>
                      </div>
                    </div>
                  )}
                    {(coordsData?.attachments ?? []).map((a) => {
                      const requiresSigning = requiredAttachmentIds.includes(
                        a.id,
                      );
                      const mySig = coordsData?.signatures?.find(
                        (s) =>
                          s.attachmentId === a.id &&
                          s.isCurrentUser &&
                          s.signatureType === requiredSignatureType,
                      );
                      const hasDraft = !!mySig;
                      const isSigned = Boolean(
                        mySig &&
                        (mySig.isDraft || mySig.isConfirmed || mySig.signedAt),
                      );
                      const canDeleteSupporting =
                        showSigningWorkspace &&
                        !!currentUsername &&
                        String((a as any).uploadedByUsername ?? "") ===
                          currentUsername &&
                        // Tệp bổ sung (cờ mới) hoặc file không thuộc danh sách cần ký do mình upload
                        (Boolean((a as any).isSupporting) || !requiresSigning);

                      const openAttachmentView = () => {
                        const fromDoc = attachments.find((x) => x.id === a.id);
                        const path =
                          fromDoc?.url ||
                          (a as any).fileUrl ||
                          (a as any).filePath ||
                          "";
                        if (!path) {
                          message.warning("Không tìm thấy đường dẫn tệp tin");
                          return;
                        }
                        const url = path.startsWith("http")
                          ? path
                          : path.startsWith("/")
                            ? path
                            : `/${path}`;
                        window.open(url, "_blank", "noopener,noreferrer");
                      };

                      return (
                        <div
                          key={a.id}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              padding: "10px 12px",
                              borderRadius: 12,
                              border: `1px solid ${
                                isSigned
                                  ? "rgba(16,185,129,0.35)"
                                  : darkMode
                                    ? "rgba(51,65,85,1)"
                                    : "rgba(226,232,240,0.9)"
                              }`,
                              background: isSigned
                                ? "rgba(16,185,129,0.08)"
                                : darkMode
                                  ? "rgba(30,41,59,0.5)"
                                  : "rgba(248,250,252,0.8)",
                            }}
                          >
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 12,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                background: isSigned
                                  ? "#fff"
                                  : "rgba(79,70,229,0.10)",
                                border: `1px solid ${
                                  isSigned
                                    ? "rgba(16,185,129,0.28)"
                                    : "rgba(79,70,229,0.18)"
                                }`,
                              }}
                            >
                              <FileProtectOutlined
                                style={{
                                  color: isSigned ? "#10b981" : "#4f46e5",
                                }}
                              />
                            </div>
                            <div className="flex-1" style={{ minWidth: 0 }}>
                              <div
                                className="text-sm font-semibold truncate"
                                onClick={openAttachmentView}
                                title="Bấm để xem file"
                                style={{
                                  color: isSigned
                                    ? "#0f172a"
                                    : darkMode
                                      ? "#f8fafc"
                                      : "#4f46e5",
                                  cursor: "pointer",
                                  textUnderlineOffset: 2,
                                }}
                              >
                                {a.fileName}
                              </div>
                              <div
                                className="text-xs"
                                style={{
                                  color: isSigned
                                    ? "#059669"
                                    : darkMode
                                      ? "#94a3b8"
                                      : "#64748b",
                                }}
                              >
                                {requiresSigning
                                  ? "PDF — cần ký"
                                  : "PDF — chỉ tham khảo"}
                              </div>
                            </div>
                            {isSigned && (
                              <span
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: "50%",
                                  background: "#10b981",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  boxShadow: "0 4px 10px rgba(16,185,129,0.25)",
                                  flex: "0 0 auto",
                                }}
                              >
                                <CheckCircleFilled
                                  style={{ color: "#fff", fontSize: 14 }}
                                />
                              </span>
                            )}
                            <Space size={8} wrap>
                              {showSigningWorkspace && requiresSigning && (
                                <Button
                                  size="small"
                                  disabled={false}
                                  style={{
                                    color: "#4f46e5",
                                    borderColor: "#4f46e5",
                                    fontWeight: 500,
                                  }}
                                  onClick={() => {
                                    if (isDelegateConfirm) {
                                      message.warning(
                                        "Bạn đang ở bước xác nhận ký hộ (không cần thao tác ký trên PDF).",
                                      );
                                      return;
                                    }
                                    if (signatureError) {
                                      Modal.error({
                                        title: "Lỗi tải chữ ký",
                                        content:
                                          'Không thể tải thông tin chữ ký của bạn từ hệ thống. Vui lòng thử tải lại trang hoặc kiểm tra lại chữ ký tại mục "Hồ sơ cá nhân".',
                                        okText: "Đã hiểu",
                                      });
                                      return;
                                    }
                                    const signatureUrlForCurrentMode =
                                      isInitialSign ||
                                      isApprovalSign ||
                                      activeSigTab === "image"
                                        ? imageSignatureUrl
                                        : mySignatureUrl;
                                    if (!signatureUrlForCurrentMode) {
                                      Modal.warning({
                                        title: `Cần cập nhật ${signaturePlacementLabel}`,
                                        content: `Bạn chưa tải ${signaturePlacementLabel} lên hệ thống. Vui lòng vào mục "Hồ sơ cá nhân" để tải ảnh chữ ký (PNG/JPG) trước khi thực hiện ${signingModeLabelLower}.`,
                                        okText: "Đã hiểu",
                                      });
                                      return;
                                    }
                                    const att = attachments.find(
                                      (x) => x.id === a.id,
                                    );
                                    if (att) {
                                      setActiveFileToSign({
                                        ...att,
                                        url: att?.url ?? "",
                                      });
                                    }
                                  }}
                                >
                                  {hasDraft ? "Chỉnh sửa" : "Xem & Ký"}
                                </Button>
                              )}
                              {canDeleteSupporting && (
                                <Button
                                  size="small"
                                  danger
                                  icon={<DeleteOutlined />}
                                  loading={deletingSupportingId === a.id}
                                  onClick={() =>
                                    void handleDeleteSupportingFile(a.id)
                                  }
                                >
                                  Xóa
                                </Button>
                              )}
                            </Space>
                          </div>
                          {!isSigned &&
                            doc?.status === "rejected" &&
                            doc?.rejectionReason && (
                              <div
                                style={{
                                  marginLeft: 50,
                                  padding: 8,
                                  background: "#fee2e2",
                                  borderRadius: 8,
                                  color: "#991b1b",
                                  fontSize: 13,
                                  border: "1px solid #fecaca",
                                }}
                              >
                                <strong>Lý do từ chối:</strong>{" "}
                                {doc.rejectionReason}
                              </div>
                            )}
                        </div>
                      );
                    })}
                    {!coordsData?.attachments?.length && (
                      <div className="text-xs text-gray-500">
                        Chưa có file PDF.
                      </div>
                    )}
                  </div>
                </Card>
                <Card
                  title="Hoạt động"
                  variant="outlined"
                  style={{ borderRadius: 14 }}
                  styles={{ body: { padding: 16 } }}
                >
                  <Timeline
                    items={activityItems.map((item: any, idx: number) => ({
                      key: item.id || `activity-${idx}-${item.time || idx}`,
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
                            {item.time
                              ? dayjs(item.time).format("HH:mm DD/MM/YYYY")
                              : ""}
                          </div>
                        </div>
                      ),
                    }))}
                  />
                </Card>
              </div>
            </div>
          </div>
        </div>
      </Spin>

      <Drawer
        title={
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <RobotOutlined style={{ color: "#4f46e5", fontSize: 20 }} />
            Tóm tắt AI
          </span>
        }
        placement="right"
        onClose={() => setSummaryVisible(false)}
        open={summaryVisible}
        width={isMobile ? "90%" : 420}
        styles={{ body: { padding: 20 } }}
      >
        {isSummarizing ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Spin />
            <span>Đang tóm tắt...</span>
          </div>
        ) : (
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
            {docSummary || "Chưa có dữ liệu tóm tắt."}
          </div>
        )}
      </Drawer>

      <ApprovalSignatureCreatorModal
        visible={approvalCreatorOpen}
        onCancel={() => setApprovalCreatorOpen(false)}
        userFullName={signerName}
        initialDisplayName={
          signerName.trim().split(/\s+/).filter(Boolean).slice(-1)[0]
        }
        onSave={async (file) => {
          await handleUploadSignatureImage(file);
        }}
      />

      <PDFSigningModal
        open={!!activeFileToSign}
        onClose={() => {
          setActiveFileToSign(null);
        }}
        attachment={activeFileToSign}
        signerName={signerName}
        signerSequence={signerSequence}
        mySignatureUrl={
          activeSigTab === "image" ? imageSignatureUrl : mySignatureUrl
        }
        initialStamps={initialStamps}
        draftSignatures={activeDraftSignatures}
        onSaveDraft={handleSaveDraft}
        onReject={handleSendBack}
        onDelegate={handleDelegateInModal}
        delegateCandidates={delegateCandidates.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          roleName: u.Role?.name,
        }))}
        allowReject={allowReject}
        allowDelegate={allowDelegate}
        initialSignOnly={
          isInitialSign || (!isApprovalSign && activeSigTab === "image")
        }
        approvalSignOnly={isApprovalSign}
      />

      <Modal
        open={rejectOpen}
        title={
          activeRejectAttachmentId
            ? "Từ chối tệp đính kèm này"
            : "Từ chối và gửi lại văn bản"
        }
        onCancel={() => {
          if (submittingReject) return;
          setRejectOpen(false);
        }}
        onOk={handleRejectSubmit}
        okText="Xác nhận từ chối"
        okButtonProps={{
          danger: true,
          loading: submittingReject,
          block: isMobile,
        }}
        cancelText="Hủy"
        cancelButtonProps={{ block: isMobile }}
        destroyOnHidden
        width={isMobile ? "calc(100vw - 24px)" : isTablet ? 720 : 520}
      >
        <Typography.Text type="secondary">
          {activeRejectAttachmentId
            ? "Tệp đính kèm này sẽ được trả lại bước trước đó để sửa đổi. Các tệp khác đã ký vẫn được giữ nguyên."
            : "Văn bản sẽ được gửi lại về bước đã được cấu hình trước đó trong quy trình."}
        </Typography.Text>
        <Input.TextArea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          rows={4}
          maxLength={500}
          placeholder="Nhập lý do từ chối..."
          style={{ marginTop: 12 }}
        />
      </Modal>

      {/* MISA OTP Modal */}
      <Modal
        title="Xác thực OTP SMS"
        open={misaOtpVisible}
        onOk={handleMisaOtpVerify}
        onCancel={() => {
          if (misaOtpLoading) return;
          setMisaOtpVisible(false);
          setMisaOtpCode("");
        }}
        okText="Xác nhận"
        cancelText="Hủy"
        confirmLoading={misaOtpLoading}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Typography.Text type="secondary">
            Mã OTP đã được gửi về số điện thoại đăng ký của bạn. Vui lòng nhập
            mã để tiếp tục {signingModeLabelLower}.
          </Typography.Text>
          <Input
            placeholder="Nhập mã OTP 6 chữ số"
            value={misaOtpCode}
            onChange={(e) =>
              setMisaOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            onPressEnter={handleMisaOtpVerify}
          />
          <Button
            type="link"
            onClick={handleMisaOtpResend}
            loading={misaOtpResendLoading}
            style={{ padding: 0, height: "auto" }}
          >
            Gửi lại mã OTP
          </Button>
        </div>
      </Modal>

      <Modal
        open={delegateOpen}
        title="Chọn người ký hộ"
        onCancel={() => {
          if (submittingDelegate) return;
          setDelegateOpen(false);
        }}
        onOk={handleDelegateSubmit}
        okText="Chuyển ký hộ"
        okButtonProps={{ loading: submittingDelegate, block: isMobile }}
        cancelText="Hủy"
        cancelButtonProps={{ block: isMobile }}
        destroyOnHidden
        width={isMobile ? "calc(100vw - 24px)" : isTablet ? 720 : 520}
      >
        <Typography.Text type="secondary">
          Chỉ được chuyển cho người cùng vai trò trong cùng đơn vị. Hành động
          này sẽ chuyển toàn bộ quyền ký văn bản ở bước hiện tại cho người được
          chọn.
        </Typography.Text>
        <Select
          style={{ width: "100%", marginTop: 12 }}
          placeholder="Chọn người nhận ký hộ"
          value={delegateUserId}
          onChange={(val) => setDelegateUserId(val)}
          options={(delegateCandidates ?? []).map((u) => ({
            value: u.id,
            label: `${u.fullName}${u.Role?.name ? ` (${u.Role?.name})` : ""}`,
          }))}
          showSearch
          optionFilterProp="label"
        />
      </Modal>

      {/* MISA Login Modal */}
      <Modal
        title="Đăng nhập MISA eSign"
        open={misaLoginVisible}
        onOk={handleMisaLoginSubmit}
        onCancel={() => setMisaLoginVisible(false)}
        okText="Tiếp tục"
        cancelText="Hủy"
        confirmLoading={startingProviderSigning}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Typography.Text type="secondary">
            Ảnh chữ ký đã lưu trong Hồ sơ chỉ dùng để đóng dấu. Để lấy chứng thư
            và ký số thật, cần phiên đăng nhập MISA ID
            {userSignatureConfig?.username
              ? " (đã có tài khoản trong Cấu hình Ký số — nhập lại mật khẩu một lần)."
              : ". Sau lần này hệ thống sẽ ghi nhớ để không hỏi lại."}
          </Typography.Text>
          <Input
            placeholder="Email / Số điện thoại MISA ID"
            value={misaCredentials.userName}
            onChange={(e) =>
              setMisaCredentials((prev) => ({
                ...prev,
                userName: e.target.value,
              }))
            }
            onPressEnter={handleMisaLoginSubmit}
          />
          <Input.Password
            placeholder="Mật khẩu MISA ID"
            value={misaCredentials.password}
            onChange={(e) =>
              setMisaCredentials((prev) => ({
                ...prev,
                password: e.target.value,
              }))
            }
            onPressEnter={handleMisaLoginSubmit}
          />
        </div>
      </Modal>

      {/* MISA Certificate Picker */}
      <Modal
        title="Chọn chứng thư số MISA eSign"
        open={misaCertPickerVisible}
        onCancel={() => {
          setMisaCertPickerVisible(false);
          resetMisaCertPicker();
        }}
        footer={
          selectedMisaCert ? (
            <Space>
              <Button onClick={() => resetMisaCertPicker()}>
                Chọn lại CTS
              </Button>
              <Button
                type="primary"
                loading={startingProviderSigning}
                disabled={!selectedMisaSignatureId}
                onClick={handleMisaSelectConfirm}
              >
                Xác nhận {signingModeLabelLower}
              </Button>
            </Space>
          ) : null
        }
        width={760}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile
              ? "minmax(0, 1fr)"
              : isTablet
                ? "minmax(0, 1fr)"
                : "240px minmax(0, 1fr)",
            gap: 16,
            alignItems: "start",
          }}
        >
          <div
            style={{
              border: "1px dashed #cbd5f5",
              borderRadius: 12,
              padding: 12,
              background: darkMode ? "#0f172a" : "#f8fafc",
            }}
          >
            <Typography.Text strong>Ảnh chữ ký MISA</Typography.Text>
            {!selectedMisaCert ? (
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12, display: "block", marginTop: 10 }}
              >
                Chọn chứng thư bên phải để xem ảnh chữ ký liên kết.
              </Typography.Text>
            ) : misaImagesLoading ? (
              <div style={{ marginTop: 16, textAlign: "center" }}>
                <Spin />
              </div>
            ) : misaSignatureImages.length === 0 ? (
              <div
                style={{
                  marginTop: 16,
                  padding: "20px 12px",
                  borderRadius: 10,
                  background: darkMode ? "rgba(234,179,8,0.08)" : "#fffbeb",
                  border: "1px dashed #f59e0b",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 28, marginBottom: 8 }}>🖊️</div>
                <Typography.Text
                  strong
                  style={{ display: "block", fontSize: 13, color: "#92400e" }}
                >
                  Chứng thư này chưa có chữ ký mẫu
                </Typography.Text>
                <Typography.Text
                  type="secondary"
                  style={{
                    fontSize: 11,
                    display: "block",
                    marginTop: 6,
                    lineHeight: 1.5,
                  }}
                >
                  Hãy tạo ảnh chữ ký mẫu và gắn với chứng thư này tại:
                </Typography.Text>
                <a
                  href="/profile"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: 12,
                    marginTop: 8,
                    display: "inline-block",
                    color: "#4f46e5",
                    fontWeight: 600,
                  }}
                >
                  🔗 Hồ sơ → Cấu hình Ký số → Ảnh chữ ký MISA
                </a>
                <div style={{ marginTop: 8 }}>
                  <Button
                    size="small"
                    icon={<span>🔄</span>}
                    onClick={() => handleMisaCertSelect(selectedMisaCert)}
                  >
                    Tải lại
                  </Button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  marginTop: 10,
                }}
              >
                {misaSignatureImages.map((img, idx) => (
                  <div
                    key={img.id || `misa-img-${idx}`}
                    onClick={() => setSelectedMisaSignatureId(img.id)}
                    style={{
                      padding: 8,
                      borderRadius: 10,
                      border:
                        selectedMisaSignatureId === img.id
                          ? "2px solid #4f46e5"
                          : "1px solid #e2e8f0",
                      background: "#fff",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        height: 72,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <img
                        src={misaImagePreviewSrc(img)}
                        alt={img.name}
                        style={{
                          maxWidth: "100%",
                          maxHeight: "100%",
                          objectFit: "contain",
                        }}
                      />
                    </div>
                    <Typography.Text
                      style={{ fontSize: 11, display: "block", marginTop: 4 }}
                    >
                      {img.name}
                    </Typography.Text>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {misaCerts.map((cert, index) => {
              const certId =
                cert.keyAlias || cert.certAlias || cert.certKey || cert.id;
              const certName =
                cert.certName ||
                cert.subjectName ||
                cert.appName ||
                "Không có tên";
              const fromDate = cert.effectiveDate || cert.validFrom;
              const toDate = cert.expirationDate || cert.validTo;
              const certKey = `${certId || "cert"}-${cert.serialNumber || index}`;
              const isSelected =
                selectedMisaCert &&
                String(
                  selectedMisaCert.keyAlias ||
                    selectedMisaCert.certAlias ||
                    selectedMisaCert.id,
                ) === String(certId);
              // Show warning badge if this cert is selected but has no images
              const hasNoImage =
                isSelected &&
                !misaImagesLoading &&
                misaSignatureImages.length === 0;

              return (
                <div
                  key={certKey}
                  onClick={() => handleMisaCertSelect(cert)}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: isSelected
                      ? hasNoImage
                        ? "2px solid #f59e0b"
                        : "2px solid #4f46e5"
                      : "1px solid #e2e8f0",
                    cursor: "pointer",
                    transition: "all 0.2s",
                    background: isSelected
                      ? hasNoImage
                        ? darkMode
                          ? "rgba(245,158,11,0.12)"
                          : "rgba(245,158,11,0.06)"
                        : darkMode
                          ? "rgba(79,70,229,0.15)"
                          : "rgba(79,70,229,0.06)"
                      : darkMode
                        ? "#1e293b"
                        : "#fff",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 15 }}>
                      {certName}
                    </div>
                    {hasNoImage && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "2px 7px",
                          borderRadius: 20,
                          background: "#fef3c7",
                          color: "#b45309",
                          border: "1px solid #f59e0b",
                        }}
                      >
                        ⚠ Chưa có chữ ký
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
                    Serial: {cert.serialNumber}
                  </div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                    Hạn dùng:{" "}
                    {fromDate ? dayjs(fromDate).format("DD/MM/YYYY") : "N/A"} –{" "}
                    {toDate ? dayjs(toDate).format("DD/MM/YYYY") : "N/A"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* MISA Signing Overlay */}
      <Modal
        open={misaSigningStatus.visible}
        footer={null}
        closable={misaSigningStatus.status !== "pending"}
        onCancel={() =>
          setMisaSigningStatus((prev) => ({ ...prev, visible: false }))
        }
        centered
        width={400}
      >
        <div style={{ textAlign: "center", padding: "20px 0" }}>
          {misaSigningStatus.status === "pending" && (
            <Spin size="large" style={{ marginBottom: 20 }} />
          )}
          {misaSigningStatus.status === "success" && (
            <CheckCircleFilled
              style={{ fontSize: 60, color: "#10b981", marginBottom: 20 }}
            />
          )}
          {["failed", "rejected", "expired"].includes(
            misaSigningStatus.status,
          ) && (
            <SafetyCertificateOutlined
              style={{ fontSize: 60, color: "#ef4444", marginBottom: 20 }}
            />
          )}

          <Typography.Title level={4}>
            {misaSigningStatus.status === "pending"
              ? "Đang chờ xác nhận"
              : misaSigningStatus.status === "success"
                ? "Thành công"
                : "Thất bại"}
          </Typography.Title>
          <Typography.Text type="secondary">
            {misaSigningStatus.message}
          </Typography.Text>
        </div>
      </Modal>
    </Layout>
  );
}
