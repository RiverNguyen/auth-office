import React, { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform, useWindowDimensions, TextInput } from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import Pdf from 'react-native-pdf';
import { useTheme } from '../src/state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing, Colors } from '../src/theme';
import signatureService, { SaveDraftItem } from '../src/services/signatureService';
import type { SigningProviderItem } from '../src/services/signatureService';
import documentService from '../src/services/documentService';
import AppAlertModal from '../src/components/AppAlertModal';
import { getCachedEffectiveApiBaseUrl, loadApiBaseFromStorage, API_BASE_URL_DEFAULT } from '../src/services/apiClient';
import {
  filterZonesForSignerSequence,
  parseAttachmentSignatureZones,
} from '../src/utils/parseSignatureZones';
import { formatMisaCertValidity, normalizeMisaCertificate } from '../src/utils/misaCertificate';
import { openMisaEsignApp } from '../src/utils/misaAppLink';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { useAuth } from '../src/state/AuthContext';
import apiClient from '../src/services/apiClient';

const toAbsFileUrl = (raw?: string) => {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  const base = getCachedEffectiveApiBaseUrl() || API_BASE_URL_DEFAULT;
  return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
};

type ApiSignatureOption = {
  key: string;
  uri: string;
  label?: string;
  certAlias?: string;
  certSubject?: string;
  certExpiry?: string;
  certIssuer?: string;
};

function buildCertLookup(certs: any[]) {
  const map = new Map<string, ReturnType<typeof normalizeMisaCertificate>>();
  for (const raw of certs || []) {
    const c = normalizeMisaCertificate(raw);
    if (c.certAlias) map.set(c.certAlias, c);
  }
  return map;
}

function resolveCertForImage(
  img: { certAlias?: string },
  certByAlias: Map<string, ReturnType<typeof normalizeMisaCertificate>>,
) {
  if (img.certAlias && certByAlias.has(img.certAlias)) {
    return certByAlias.get(img.certAlias);
  }
  if (certByAlias.size === 1) {
    return [...certByAlias.values()][0];
  }
  return undefined;
}

function mapStoredMisaToOptions(
  stored: any[],
  certByAlias: Map<string, ReturnType<typeof normalizeMisaCertificate>>,
): ApiSignatureOption[] {
  return (stored || [])
    .filter((img) => img?.imageBase64)
    .map((img: any) => {
      const cert = resolveCertForImage(img, certByAlias);
      const validity = cert ? formatMisaCertValidity(cert) : null;
      return {
        key: `misa-stored:${img.id}`,
        uri: `data:image/png;base64,${img.imageBase64}`,
        label: img.name || cert?.subjectName || 'MISA eSign',
        certAlias: img.certAlias || cert?.certAlias,
        certSubject: cert?.subjectName,
        certExpiry: validity ?? undefined,
        certIssuer: cert?.issuerName || undefined,
      };
    });
}

function mapApiMisaToOptions(
  apiImages: any[],
  certAlias: string,
  cert: ReturnType<typeof normalizeMisaCertificate>,
): ApiSignatureOption[] {
  return (apiImages || [])
    .map((img: any, idx: number) => ({
      key: `misa-api:${certAlias}:${idx}`,
      uri: img.imageBase64
        ? `data:image/png;base64,${img.imageBase64}`
        : String(img.url ?? img.imageUrl ?? ''),
      label: img.name ?? img.signatureName ?? cert.subjectName,
      certAlias,
      certSubject: cert.subjectName,
      certExpiry: formatMisaCertValidity(cert) ?? undefined,
      certIssuer: cert.issuerName || undefined,
    }))
    .filter((x) => x.uri);
}

function mergeSignatureOptions(prev: ApiSignatureOption[], newcomer: ApiSignatureOption[]) {
  const keys = new Set(newcomer.map((x) => x.key));
  return [...prev.filter((x) => !keys.has(x.key)), ...newcomer];
}

export default function PdfViewerScreen() {
  const [showOptions, setShowOptions] = useState(false);
  type PlacedSignature = {
    id: string;
    key: string;
    uri: string;
    page: number;
    cxP: number; // center X percent (0..1) within pdfRenderFrame
    cyP: number; // center Y percent (0..1) within pdfRenderFrame
    scale: number;
    type: 'INTERNAL' | 'INITIAL';
  };
  const router = useRouter();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { uri, name, documentId, attachmentId, signMode, initialMode } = useLocalSearchParams<{
    uri?: string | string[];
    name?: string | string[];
    documentId?: string | string[];
    attachmentId?: string | string[];
    signMode?: string | string[];
    initialMode?: string | string[];
  }>();
  const pickParam = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const pdfUriFromParams = useMemo(() => {
    const raw = pickParam(uri);
    return raw ? decodeURIComponent(raw) : '';
  }, [uri]);
  const pdfName = pickParam(name) ? decodeURIComponent(pickParam(name)!) : 'Tệp PDF';
  const docId = Number(pickParam(documentId) ?? 0);
  const attId = Number(pickParam(attachmentId) ?? 0);
  const isSignMode = pickParam(signMode) === '1';
  const isInitialMode = pickParam(initialMode) === '1';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { width: windowWidth } = useWindowDimensions();

  useEffect(() => {
    return () => {
      stopMisaPolling();
    };
  }, []);

  const [pdfUri, setPdfUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mySignature, setMySignature] = useState<any>(null);
  const [mySignatureUri, setMySignatureUri] = useState<string>('');
  const [sigStats, setSigStats] = useState<{ total: number; confirmed: boolean }>({ total: 0, confirmed: false });
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [providerPickerOpen, setProviderPickerOpen] = useState(false);

  // MISA eSign specific states
  const [misaCerts, setMisaCerts] = useState<any[]>([]);
  const [misaCertPickerVisible, setMisaCertPickerVisible] = useState(false);
  const [misaSigningStatus, setMisaSigningStatus] = useState<{ visible: boolean; txId: string; accessToken: string; status: 'pending' | 'success' | 'failed' | 'rejected' | 'expired'; message: string }>({ visible: false, txId: '', accessToken: '', status: 'pending', message: '' });
  const [misaCredentials, setMisaCredentials] = useState({ userName: '', password: '' });
  const [showMisaLoginInputs, setShowMisaLoginInputs] = useState(false);
  const [misaAccessToken, setMisaAccessToken] = useState<string | null>(null);
  const [misaPickerMode, setMisaPickerMode] = useState<'library' | 'sign'>('library');
  const [providerPickForLibrary, setProviderPickForLibrary] = useState(false);
  const [apiSignatureOptions, setApiSignatureOptions] = useState<ApiSignatureOption[]>([]);
  const [activeLibraryProvider, setActiveLibraryProvider] = useState<string | null>(null);
  const pdfPageCountProbeRef = useRef(0);
  const pdfScrollRef = useRef<ScrollView>(null);
  const PDF_PAGE_GAP = 20;
  const [signPanelExpanded, setSignPanelExpanded] = useState(true);
  const misaPollingRef = useRef<NodeJS.Timeout | null>(null);

  const [signatureType, setSignatureType] = useState<'INTERNAL' | 'INITIAL'>(isInitialMode ? 'INITIAL' : 'INTERNAL');
  const [signatureLibraryOpen, setSignatureLibraryOpen] = useState(false);
  const [signatureLibraryTab, setSignatureLibraryTab] = useState<'digital' | 'initial'>('digital');
  const [selectedSignatureUri, setSelectedSignatureUri] = useState<string>('');
  const [selectedSignatureKey, setSelectedSignatureKey] = useState<string>('');
  const [pdfSize, setPdfSize] = useState({ width: 0, height: 0 });
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [signatureScale, setSignatureScale] = useState(1);
  const [pdfHeaders, setPdfHeaders] = useState<Record<string, string>>({});
  const [pdfHeadersReady, setPdfHeadersReady] = useState(false);
  const [pdfScale, setPdfScale] = useState(1.25);

  const [placedSignatures, setPlacedSignatures] = useState<PlacedSignature[]>([]);
  const [confirmedSignatures, setConfirmedSignatures] = useState<
    Array<{ id: number; page: number; xPercent: number; yPercent: number; wPercent: number; hPercent: number; signatureType: 'INTERNAL' | 'INITIAL'; isCurrentUser: boolean }>
  >([]);
  const [pendingZones, setPendingZones] = useState<
    Array<{ id: number; page: number; xPercent: number; yPercent: number; wPercent: number; hPercent: number; signatureType: 'INTERNAL' | 'INITIAL' }>
  >([]);

  const pdfRenderFrame = useMemo(() => {
    const frame = { x: 0, y: 0, width: pdfSize.width, height: pdfSize.height };
    if (!pdfSize.width || !pdfSize.height || !pageSize.width || !pageSize.height) return frame;
    // Luôn tính theo "contain" (fit cả 2 chiều) để khớp với backend (x/yPercent theo toàn trang).
    // react-native-pdf đôi khi không giữ đúng fitPolicy=0 trên Android (đặc biệt PDF 1 trang),
    // dẫn tới khung tính toán sai và chữ ký bị lệch khi dán vào file PDF.
    const pageRatio = pageSize.width / Math.max(0.0001, pageSize.height);
    const baseRenderWidth = pdfSize.width;
    const baseRenderHeight = baseRenderWidth / Math.max(0.0001, pageRatio);
    const renderWidth = baseRenderWidth * pdfScale;
    const renderHeight = baseRenderHeight * pdfScale;

    // react-native-pdf scale quanh tâm -> phần page bị tràn sẽ bị crop đều 2 phía.
    // Tuy nhiên thực tế ở một số case (single-page/canvas sizing) page có thể bị neo/top-left khi bị tràn.
    // Vì vậy: nếu render tràn khỏi container thì neo ở 0 để overlay khớp với phần nhìn thấy.
    const offsetX = renderWidth > pdfSize.width ? 0 : (pdfSize.width - renderWidth) / 2;
    const offsetY = renderHeight > pdfSize.height ? 0 : (pdfSize.height - renderHeight) / 2;
    return { x: offsetX, y: offsetY, width: renderWidth, height: renderHeight };
  }, [pdfSize.height, pdfSize.width, pageSize.height, pageSize.width, pdfScale]);
  const pdfRenderFrameRef = React.useRef(pdfRenderFrame);
  useEffect(() => {
    pdfRenderFrameRef.current = pdfRenderFrame;
  }, [pdfRenderFrame]);

  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    title: string;
    message: string;
    variant: 'error' | 'success' | 'info';
  }>({ visible: false, title: '', message: '', variant: 'info' });
  const [signingStatus, setSigningStatus] = useState<{
    visible: boolean;
    phase: 'loading' | 'success';
    message: string;
  }>({ visible: false, phase: 'loading', message: '' });
  const showAlert = (
    title: string,
    message: string,
    variant: 'error' | 'success' | 'info' = 'info',
  ) => setAlertState({ visible: true, title, message, variant });
  const signatureOptions = useMemo(() => {
    const map = new Map<string, ApiSignatureOption>();
    apiSignatureOptions.forEach((o) => map.set(o.key, o));
    if (selectedSignatureUri && selectedSignatureKey && !map.has(selectedSignatureKey)) {
      map.set(selectedSignatureKey, { key: selectedSignatureKey, uri: selectedSignatureUri });
    }
    return Array.from(map.values());
  }, [apiSignatureOptions, selectedSignatureUri, selectedSignatureKey]);

  const refreshApiSignatures = React.useCallback(async () => {
    try {
      const [stored, certs] = await Promise.all([
        signatureService.listMyMisaSignatureImages(),
        signatureService.getMisaCertificates().catch(() => []),
      ]);
      const list = Array.isArray(stored) ? stored : [];
      const certByAlias = buildCertLookup(certs);
      const opts = mapStoredMisaToOptions(list, certByAlias);
      setApiSignatureOptions(opts);
      if (opts.length > 0) setActiveLibraryProvider('MISA_ESIGN');
    } catch {
      setApiSignatureOptions([]);
    }
  }, []);

  const dragStart = React.useRef<{ cxP: number; cyP: number; id: string; widthP: number; heightP: number } | null>(null);
  const placedSignaturesRef = React.useRef<PlacedSignature[]>([]);
  useEffect(() => {
    placedSignaturesRef.current = placedSignatures;
  }, [placedSignatures]);

  // react-native-pdf tự fetch URL và không dùng axios interceptors,
  // nên nếu PDF cần Authorization thì phải truyền headers vào source.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadApiBaseFromStorage();
      const token = await SecureStore.getItemAsync('dms_token');
      const branchId = await SecureStore.getItemAsync('dms_branch_id');
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (branchId) headers['X-Branch-Id'] = String(branchId);
      if (!cancelled) {
        setPdfHeaders(headers);
        setPdfHeadersReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Gán đường dẫn PDF từ params hoặc tải từ API (documentId + attachmentId).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadApiBaseFromStorage();
      let resolved = pdfUriFromParams;
      if (!resolved && docId && attId) {
        try {
          const coords = await signatureService.getCoords(docId);
          const att = (coords?.attachments ?? []).find((a) => a.id === attId);
          resolved = att?.filePath ?? att?.fileUrl ?? '';
        } catch (e) {
          console.error('[PdfViewer] resolve pdf path failed', e);
        }
      }
      if (!cancelled) {
        setTotalPages(0);
        pdfPageCountProbeRef.current = 0;
        setPdfUri(resolved ? toAbsFileUrl(resolved) : null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfUriFromParams, docId, attId, pdfHeadersReady]);

  // Mỗi lần đổi file (pdfUri) thì reset loading/error để react-native-pdf load lại đúng nội dung.
  useEffect(() => {
    setLoading(true);
    setError(null);
    setBusy(false);
    setCurrentPage(1);
    setTotalPages(0);
    // Reset chữ ký đặt tạm thời chỉ khi đang ở chế độ sign để tránh UI nhảy không cần thiết.
    // (Không xóa confirmed signatures để không mất dữ liệu server.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUri]);

  // Khi headers đã sẵn sàng, đảm bảo lần load kế tiếp có trạng thái đúng.
  useEffect(() => {
    if (!pdfUri) return;
    if (!pdfHeadersReady) return;
    setLoading(true);
    setError(null);
    setBusy(false);
    setCurrentPage(1);
    setTotalPages(0);
  }, [pdfUri, pdfHeadersReady]);

  // Nếu PDF tải quá lâu mà không vào được callback, hiển thị lỗi để người dùng biết.
  useEffect(() => {
    if (!loading) return;
    if (!pdfHeadersReady) return;
    const t = setTimeout(() => {
      setLoading(false);
      setError('Tải tệp PDF quá lâu. Vui lòng thử lại.');
    }, 25000);
    return () => clearTimeout(t);
  }, [loading, pdfHeadersReady, pdfUri]);

  useEffect(() => {
    if (totalPages <= 0 || pdfRenderFrame.height <= 0) return;
    const y = Math.max(0, (currentPage - 1) * (pdfRenderFrame.height + PDF_PAGE_GAP));
    pdfScrollRef.current?.scrollTo({ y, animated: true });
  }, [currentPage, totalPages, pdfRenderFrame.height]);

  const goToPage = (page: number) => {
    const max = Math.max(totalPages, 1);
    setCurrentPage(Math.max(1, Math.min(max, page)));
  };

  const activeSignature = useMemo(
    () => placedSignatures.find((x) => x.id === selectedPlacementId) ?? null,
    [placedSignatures, selectedPlacementId],
  );
  const activeSignatureOnPage = Boolean(activeSignature && activeSignature.page === currentPage);
  const panResponder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => activeSignatureOnPage,
        onMoveShouldSetPanResponder: () => activeSignatureOnPage,
        onStartShouldSetPanResponderCapture: () => activeSignatureOnPage,
        onMoveShouldSetPanResponderCapture: () => activeSignatureOnPage,
        onPanResponderGrant: () => {
          const sig = placedSignaturesRef.current.find((x) => x.id === selectedPlacementId);
          if (sig && sig.page === currentPage) {
            const box = sig.type === 'INITIAL' ? { w: 76, h: 32 } : { w: 116, h: 44 };
            const frameW = Math.max(1, pdfRenderFrame.width);
            const frameH = Math.max(1, pdfRenderFrame.height);
            const widthP = (box.w * sig.scale * pdfScale) / frameW;
            const heightP = (box.h * sig.scale * pdfScale) / frameH;
            dragStart.current = {
              cxP: sig.cxP,
              cyP: sig.cyP,
              id: sig.id,
              widthP,
              heightP,
            };
          }
        },
        onPanResponderMove: (_evt, gesture) => {
          if (!dragStart.current) return;
          const dragId = dragStart.current.id;
          const deltaXP = gesture.dx / Math.max(1, pdfRenderFrame.width);
          const deltaYP = gesture.dy / Math.max(1, pdfRenderFrame.height);
          const halfW = dragStart.current.widthP / 2;
          const halfH = dragStart.current.heightP / 2;
          const minCX = Math.max(halfW, 0);
          const minCY = Math.max(halfH, 0);
          const maxCX = Math.min(1 - halfW, 1);
          const maxCY = Math.min(1 - halfH, 1);
          const nextCX = Math.min(maxCX, Math.max(minCX, dragStart.current.cxP + deltaXP));
          const nextCY = Math.min(maxCY, Math.max(minCY, dragStart.current.cyP + deltaYP));
          setPlacedSignatures((prev) =>
            prev.map((sig) =>
              sig.id === dragId
                ? { ...sig, cxP: nextCX, cyP: nextCY }
                : sig,
            ),
          );
        },
        onPanResponderRelease: () => {
          dragStart.current = null;
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [activeSignatureOnPage, selectedPlacementId, pdfScale, pdfRenderFrame]
  );

  const loadSignData = React.useCallback(async () => {
    if (!isSignMode || !docId || !attId) return;
    try {
      await loadApiBaseFromStorage();
      const apiBase = getCachedEffectiveApiBaseUrl();
      const [coords, mine, docRes] = await Promise.all([
        signatureService.getCoords(docId),
        signatureService.getMySignature().catch(() => null),
        documentService.getDocumentById(docId).catch(() => null),
      ]);
      const docData = (docRes as any)?.data ?? docRes;
      const currentUserId = Number(user?.id ?? 0);
      const pendingApproval = (docData?.DocApprovals ?? []).find(
        (a: any) => a.status === 'waiting' && Number(a.approverId) === currentUserId,
      );
      const currentStepData = (docData?.Workflow?.WorkflowSteps ?? []).find(
        (s: any) => s.id === pendingApproval?.stepId,
      );
      const activeSteps = (docData?.Workflow?.WorkflowSteps ?? []).filter((s: any) =>
        ['sign', 'review', 'initial_sign', 'approve'].includes(s.actionType),
      );
      const signerSequence =
        currentStepData && activeSteps.length
          ? activeSteps.findIndex((s: any) => s.id === currentStepData.id) + 1
          : undefined;

      const attachmentSigns = (coords?.signatures ?? []).filter((s: any) => s.attachmentId === attId);
      const attachmentInfo = (coords?.attachments ?? []).find((a: any) => a.id === attId);
      const docAttachment = (docData?.DocAttachments ?? []).find((a: any) => Number(a.id) === attId);
      const zonesRaw =
        attachmentInfo?.signatureZones ??
        docAttachment?.signatureZones ??
        docAttachment?.signature_zones;
      setSigStats({ total: attachmentSigns.length, confirmed: Boolean(attachmentInfo?.isConfirmed) });
      const confirmed = attachmentSigns
        .filter((s: any) => s.isConfirmed)
        .map((s: any) => ({
          id: Number(s.id),
          page: Number(s.page ?? 1),
          xPercent: Number(s.xPercent ?? 0),
          yPercent: Number(s.yPercent ?? 0),
          wPercent: Number(s.wPercent ?? (s.signatureType === 'INITIAL' ? 0.14 : 0.22)),
          hPercent: Number(s.hPercent ?? (s.signatureType === 'INITIAL' ? 0.05 : 0.08)),
          signatureType: (s.signatureType === 'INITIAL' ? 'INITIAL' : 'INTERNAL') as 'INTERNAL' | 'INITIAL',
          isCurrentUser: Boolean(s.isCurrentUser),
        }));
      setConfirmedSignatures(confirmed);

      const draftPending = attachmentSigns
        .filter((s: any) => !s.isConfirmed && s.isCurrentUser)
        .map((s: any) => ({
          id: Number(s.id),
          page: Number(s.page ?? 1),
          xPercent: Number(s.xPercent ?? 0),
          yPercent: Number(s.yPercent ?? 0),
          wPercent: Number(s.wPercent ?? (s.signatureType === 'INITIAL' ? 0.14 : 0.22)),
          hPercent: Number(s.hPercent ?? (s.signatureType === 'INITIAL' ? 0.05 : 0.08)),
          signatureType: (s.signatureType === 'INITIAL' ? 'INITIAL' : 'INTERNAL') as 'INTERNAL' | 'INITIAL',
        }));

      const parsedZones = parseAttachmentSignatureZones(zonesRaw);
      const predefined = filterZonesForSignerSequence(
        parsedZones,
        signerSequence && signerSequence > 0 ? signerSequence : undefined,
      ).map((z, idx) => ({
        id: -(idx + 1),
        page: z.page,
        xPercent: z.xPercent,
        yPercent: z.yPercent,
        wPercent: z.wPercent,
        hPercent: z.hPercent,
        signatureType: z.signatureType,
      }));

      const placedKeys = new Set(
        draftPending.map((z) => `${z.page}:${z.xPercent.toFixed(3)}:${z.yPercent.toFixed(3)}`),
      );
      const zonesFromAttachment = predefined.filter(
        (z) => !placedKeys.has(`${z.page}:${z.xPercent.toFixed(3)}:${z.yPercent.toFixed(3)}`),
      );

      setPendingZones([...zonesFromAttachment, ...draftPending]);

      setMySignature(mine);

      const rawSig = (mine as any)?.signatureImage ?? (mine as any)?.signatureUrl ?? '';
      if (rawSig) {
        const abs = rawSig.startsWith('http') ? rawSig : `${apiBase}${rawSig.startsWith('/') ? '' : '/'}${rawSig}`;
        setMySignatureUri(abs);
        if (!selectedSignatureUri) {
          setSelectedSignatureUri(abs);
          setSelectedSignatureKey('server:me');
        }
      } else {
        setMySignatureUri('');
      }
    } catch (err) {
      console.error('[PdfViewer] loadSignData error:', err);
    }
  }, [docId, attId, isSignMode, selectedSignatureUri, user?.id]);

  useEffect(() => {
    let isMounted = true;
    if (isMounted) loadSignData();
    return () => { isMounted = false; };
  }, [loadSignData]);


  useEffect(() => {
    // Hydrate previously confirmed coordinates as draggable signatures of current user.
    const uriToUse = selectedSignatureUri || mySignatureUri;
    if (!uriToUse) return;
    const mine = confirmedSignatures.filter((s) => s.isCurrentUser);
    if (!mine.length) return;
    const hydrated: PlacedSignature[] = mine.map((s) => ({
      id: `confirmed-${s.id}`,
      key: 'server:me',
      uri: uriToUse,
      page: s.page,
      // Convert server top-left percents -> center percents for consistent zoom/size behavior
      cxP: Math.max(0, Math.min(1, (s.xPercent ?? 0) + (s.wPercent ?? 0) / 2)),
      cyP: Math.max(0, Math.min(1, (s.yPercent ?? 0) + (s.hPercent ?? 0) / 2)),
      scale: 1,
      type: s.signatureType,
    }));
    // Đã chuyển đổi sang tọa độ % nên việc hydrate rất đơn giản và không cần chạy lại khi pdfRenderFrame thay đổi.
    setPlacedSignatures((prev) => {
      const other = prev.filter((p) => !String(p.id).startsWith('confirmed-'));
      return [...other, ...hydrated];
    });
    setSelectedPlacementId((prev) => {
      if (prev && hydrated.some((h) => h.id === prev)) return prev;
      return hydrated[0]?.id ?? null;
    });
  }, [confirmedSignatures, mySignatureUri, selectedSignatureUri]);

  const loadProviders = async () => {
    if (!isSignMode || !docId) return;
    try {
      const cfg = await signatureService.getProviders();
      const list = (cfg?.providers ?? []).filter((p) => p.enabled);
      setProviders(list);
      if (!selectedProvider && list.length > 0) {
        setSelectedProvider(cfg?.defaultProvider ?? list[0]?.code ?? '');
      }
    } catch (e) {
      console.error('[PdfViewer] Failed to load signature providers', e);
      setProviders([]);
    }
  };

  useEffect(() => {
    loadProviders();
  }, [docId, isSignMode]);

  useEffect(() => {
    if (!isSignMode) return;
    void refreshApiSignatures();
    apiClient
      .get('/api/v1/users/me/digital-signature-config')
      .then((res) => {
        const cfg = (res as any)?.data?.data ?? (res as any)?.data;
        if (cfg?.provider) setSelectedProvider(String(cfg.provider));
      })
      .catch(() => undefined);
  }, [isSignMode, refreshApiSignatures]);

  const providerLabel = useMemo(() => {
    const p = providers.find((x) => x.code === selectedProvider);
    if (!p) return 'Chọn nhà cung cấp ký số';
    return p.label || p.code.replaceAll('_', ' ');
  }, [providers, selectedProvider]);

  const activeLibraryProviderLabel = useMemo(() => {
    if (!activeLibraryProvider) return '';
    const p = providers.find((x) => x.code === activeLibraryProvider);
    return p?.label ?? activeLibraryProvider.replaceAll('_', ' ');
  }, [activeLibraryProvider, providers]);

  const addOrSelectSignatureOnPage = (uri: string, key: string, customCoords?: { cxP: number; cyP: number; type: 'INTERNAL' | 'INITIAL' }) => {
    // Default position: center of the visible page
    const cxP = customCoords?.cxP ?? 0.5;
    const cyP = customCoords?.cyP ?? 0.5;
    const targetType = customCoords?.type ?? signatureType;

    setPlacedSignatures((prev) => {
      let existing = -1;
      if (targetType === 'INTERNAL') {
        existing = prev.findIndex((x) => x.key === key && x.type === 'INTERNAL');
      } else {
        existing = prev.findIndex((x) => x.key === key && x.type === 'INITIAL' && x.page === currentPage);
      }
      if (existing >= 0 && !customCoords) {

        const next = [...prev];
        const old = next[existing];
        next[existing] = { ...old, page: currentPage, cxP, cyP, scale: signatureScale };
        setSelectedPlacementId(old.id);
        return next;
      }
      const id = customCoords ? `zone-${Date.now()}` : `sig-${Date.now()}`;
      setSelectedPlacementId(id);
      return [
        ...prev,
        { id, key, uri, page: currentPage, cxP, cyP, scale: signatureScale, type: targetType },
      ];
    });
  };

  const placeSignatureAtBestZone = (uri: string, key: string, preferredType?: 'INTERNAL' | 'INITIAL') => {
    const targetType = preferredType ?? signatureType;
    const zone =
      pendingZones.find((z) => z.page === currentPage && z.signatureType === targetType) ??
      pendingZones.find((z) => z.signatureType === targetType) ??
      pendingZones[0];
    if (zone) {
      if (zone.page !== currentPage) goToPage(zone.page);
      addOrSelectSignatureOnPage(uri, key, {
        cxP: zone.xPercent + zone.wPercent / 2,
        cyP: zone.yPercent + zone.hPercent / 2,
        type: zone.signatureType,
      });
      setPendingZones((prev) => prev.filter((z) => z.id !== zone.id));
      return true;
    }
    addOrSelectSignatureOnPage(uri, key);
    return false;
  };

  useEffect(() => {
    if (!isSignMode || !selectedSignatureUri || !selectedSignatureKey || pendingZones.length === 0) return;
    const hasPlacement = placedSignatures.some((p) => p.key === selectedSignatureKey);
    if (hasPlacement) return;
    placeSignatureAtBestZone(selectedSignatureUri, selectedSignatureKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSignatureUri, selectedSignatureKey, pendingZones.length, isSignMode]);

  const handleTapZone = (zone: any) => {
    if (selectedSignatureUri && selectedSignatureKey) {
      placeSignatureAtBestZone(selectedSignatureUri, selectedSignatureKey, zone.signatureType);
    } else {
      setSignatureType(zone.signatureType);
      setSignatureLibraryOpen(true);
      showAlert('Chọn chữ ký', 'Vui lòng chọn chữ ký từ danh sách để điền vào vùng ký này.', 'info');
    }
  };



  const loadSignaturesFromProvider = async (providerCode: string) => {
    if (providerCode !== 'MISA_ESIGN') {
      showAlert('Thông báo', 'Hiện chỉ hỗ trợ lấy chữ ký qua MISA eSign trong danh sách.', 'info');
      return;
    }
    if (providerCode === activeLibraryProvider && apiSignatureOptions.length > 0) {
      showAlert(
        'Chữ ký đã sẵn sàng',
        `Ảnh chữ ký đã được tải từ ${activeLibraryProviderLabel || 'nhà cung cấp này'}. Chọn một mục trong danh sách — không cần tải lại.`,
        'info',
      );
      setSignatureLibraryOpen(true);
      return;
    }
    setSigningStatus({ visible: true, phase: 'loading', message: 'Đang tải chứng thư & chữ ký MISA...' });
    try {
      const [stored, certs] = await Promise.all([
        signatureService.listMyMisaSignatureImages(),
        signatureService.getMisaCertificates(),
      ]);
      const list = Array.isArray(stored) ? stored : [];
      const normalizedCerts = (certs || []).map(normalizeMisaCertificate);
      const certByAlias = buildCertLookup(normalizedCerts);

      if (list.length > 0) {
        setApiSignatureOptions(mapStoredMisaToOptions(list, certByAlias));
        setActiveLibraryProvider('MISA_ESIGN');
        setSignatureLibraryOpen(true);
        return;
      }

      if (!normalizedCerts.length) {
        setMisaCerts([]);
        setShowMisaLoginInputs(true);
        setMisaPickerMode('library');
        setMisaCertPickerVisible(true);
        return;
      }
      setMisaCerts(normalizedCerts);
      setShowMisaLoginInputs(false);
      setMisaPickerMode('library');
      setMisaCertPickerVisible(true);
    } catch {
      setMisaCerts([]);
      setShowMisaLoginInputs(true);
      setMisaPickerMode('library');
      setMisaCertPickerVisible(true);
    } finally {
      setSigningStatus({ visible: false, phase: 'loading', message: '' });
    }
  };

  const confirmOpenCAApp = async () => {
    if (!docId) return;
    if (!selectedProvider) return;
    setBusy(true);
    try {
      if (!providers.length) {
        showAlert('Chưa cấu hình', 'Admin chưa cấu hình nhà cung cấp ký số cho mobile.');
        return;
      }

      if (selectedProvider === 'MISA_ESIGN') {
        setMisaPickerMode('sign');
        setSigningStatus({ visible: true, phase: 'loading', message: 'Đang tải danh sách chứng thư MISA...' });
        try {
          const certs = await signatureService.getMisaCertificates();
          setSigningStatus({ visible: false, phase: 'loading', message: '' });
          
          if (!certs || certs.length === 0) {
            setMisaCerts([]);
            setShowMisaLoginInputs(true);
            setMisaCertPickerVisible(true);
            return;
          }
          setMisaCerts(certs.map(normalizeMisaCertificate));
          setShowMisaLoginInputs(false);
          setMisaCertPickerVisible(true);
        } catch {
          setSigningStatus({ visible: false, phase: 'loading', message: '' });
          setMisaCerts([]);
          setShowMisaLoginInputs(true);
          setMisaCertPickerVisible(true);
        }
        return;
      }

      const res = await signatureService.initSigning(docId, selectedProvider);
      if (res?.reusedSession) {
        showAlert(
          'Phiên ký trong ngày',
          'Bạn đã xác nhận trên phần mềm CA hôm nay. Các lần ký sau không cần mở lại app — quay về màn chi tiết và bấm «Xác nhận ký số».',
          'success',
        );
        return;
      }
      const signingUrl = res?.signingUrl;
      if (!signingUrl) {
        showAlert('Lỗi', 'Không nhận được URL ký số.', 'error');
        return;
      }
      const supported = await Linking.canOpenURL(signingUrl);
      if (!supported) {
        showAlert('Thiếu ứng dụng', `Vui lòng cài ${providerLabel}.`, 'error');
        return;
      }
      await Linking.openURL(signingUrl);
      const needConfirm = Boolean(res?.requireFinalizeSession && res?.sessionStatus !== 'success');
      showAlert(
        'Đã mở ứng dụng ký',
        needConfirm
          ? 'Sau khi ký trên app CA, quay lại màn chi tiết văn bản, bấm «Tôi đã ký xong» rồi «Xác nhận ký số».'
          : 'Sau khi ký trên app CA, quay lại màn chi tiết và bấm «Xác nhận ký số». Lần ký tiếp theo trong ngày không cần mở app lại.',
        'success',
      );
    } catch (e: any) {
      setSigningStatus({ visible: false, phase: 'loading', message: '' });
      showAlert('Lỗi ký CA', e?.response?.data?.message ?? 'Không thể mở luồng ký số CA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMisaCertSelect = async (cert: any) => {
    const normalized = normalizeMisaCertificate(cert);
    const certAlias = normalized.certAlias;

    if (misaPickerMode === 'library') {
      setMisaCertPickerVisible(false);
      if (!certAlias) {
        showAlert('Lỗi', 'Chứng thư không có mã định danh.', 'error');
        return;
      }
      const alreadyLoaded = apiSignatureOptions.filter((o) => o.certAlias === certAlias);
      if (alreadyLoaded.length > 0) {
        setSignatureLibraryOpen(true);
        showAlert(
          'Đã có chữ ký cho chứng thư này',
          `«${normalized.subjectName}» đã có ${alreadyLoaded.length} ảnh chữ ký. Chọn trong danh sách bên dưới.`,
          'info',
        );
        return;
      }
      setBusy(true);
      try {
        const [stored, configRes] = await Promise.all([
          signatureService.listMyMisaSignatureImages(certAlias).catch(() => []),
          apiClient.get('/api/v1/users/me/digital-signature-config').catch(() => null),
        ]);
        const cfg = configRes?.data?.data ?? configRes?.data;
        const username = cfg?.username ?? misaCredentials.userName;
        let token = misaAccessToken;
        if (!token && username) {
          const login = await signatureService.misaLogin(username, misaCredentials.password || undefined);
          if (login?.requiresOtp) {
            showAlert('Cần OTP', 'Tài khoản MISA cần OTP. Đăng nhập tại Hồ sơ hoặc «Đổi tài khoản».', 'info');
            return;
          }
          token = login?.accessToken ?? login?.token ?? null;
          if (token) setMisaAccessToken(token);
        }
        let apiImages: any[] = [];
        if (token) {
          apiImages = await signatureService.getMisaCertSignatureImages(certAlias, token).catch(() => []);
        }
        const fromApi = mapApiMisaToOptions(apiImages, certAlias, normalized);
        const fromStored = mapStoredMisaToOptions(
          Array.isArray(stored) ? stored : [],
          new Map([[certAlias, normalized]]),
        );
        const newcomer = [...fromStored, ...fromApi];
        if (newcomer.length === 0) {
          showAlert('Không có ảnh', `Chưa tìm thấy chữ ký cho chứng thư «${normalized.subjectName}» trên MISA.`, 'info');
          return;
        }
        setApiSignatureOptions((prev) => mergeSignatureOptions(prev, newcomer));
        setActiveLibraryProvider('MISA_ESIGN');
        setSignatureLibraryOpen(true);
      } catch (e: any) {
        showAlert('Lỗi', e?.response?.data?.message ?? 'Không tải được chữ ký từ MISA.', 'error');
      } finally {
        setBusy(false);
      }
      return;
    }

    setMisaCertPickerVisible(false);
    if (!docId) return;
    setBusy(true);
    try {
      setSigningStatus({ visible: true, phase: 'loading', message: 'Đang khởi tạo giao dịch ký...' });
      const data = await signatureService.initiateMisaSigning(
        docId,
        certAlias,
        misaCredentials.userName || undefined,
        misaCredentials.password || undefined
      );
      
      const txId = data.transactionId || '';
      const token = data.accessToken || '';
      setMisaSigningStatus({
        visible: true,
        txId: txId,
        accessToken: token,
        status: 'pending',
        message: 'Bấm nút bên dưới để mở MISA eSign và xác nhận ký văn bản.'
      });

      // Start polling
      startMisaPolling(txId, token);
    } catch (e: any) {
      setSigningStatus({ visible: false, phase: 'loading', message: '' });
      showAlert('Lỗi', e.message || 'Không thể khởi tạo giao dịch MISA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const startMisaPolling = (txId: string, accessToken: string) => {
    if (misaPollingRef.current) clearInterval(misaPollingRef.current);
    
    let attempts = 0;
    const maxAttempts = 60; // 5 minutes (5s * 60)
    
    misaPollingRef.current = setInterval(async () => {
      attempts++;
      if (attempts >= maxAttempts) {
        stopMisaPolling();
        setMisaSigningStatus(prev => ({ ...prev, visible: false }));
        showAlert('Hết thời gian', 'Giao dịch ký đã hết thời gian chờ. Vui lòng thử lại.', 'error');
        return;
      }

      try {
        const data = await signatureService.getMisaStatus(txId, accessToken);
        
        if (data.status === 'success') {
          stopMisaPolling();
          setMisaSigningStatus(prev => ({ ...prev, status: 'success', message: 'Ký văn bản thành công!' }));
          setTimeout(() => {
            setMisaSigningStatus(prev => ({ ...prev, visible: false }));
            loadSignData();
            // Automatically complete if needed or just show success
            completeSigning();
          }, 1500);
        } else if (data.status === 'failed' || data.status === 'rejected' || data.status === 'expired') {
          stopMisaPolling();
          setMisaSigningStatus(prev => ({ ...prev, status: data.status as any, message: `Ký thất bại: ${data.status}` }));
          setTimeout(() => setMisaSigningStatus(prev => ({ ...prev, visible: false })), 2000);
        }
      } catch (e) {
        console.error('MISA Polling error:', e);
      }
    }, 5000);
  };

  const stopMisaPolling = () => {
    if (misaPollingRef.current) {
      clearInterval(misaPollingRef.current);
      misaPollingRef.current = null;
    }
  };

  const completeSigning = async () => {
    if (!docId || !attId) return;
    const hasConfirmedOnFile = sigStats.confirmed || confirmedSignatures.length > 0;
    if (!selectedSignatureUri && placedSignatures.length === 0 && !hasConfirmedOnFile) {
      showAlert('Chưa có chữ ký', 'Mở «Danh sách chữ ký», bấm + để chọn nhà cung cấp và lấy chữ ký.', 'error');
      setSignatureLibraryOpen(true);
      return;
    }
    const selectedForAttachment = placedSignatures;
    if (selectedForAttachment.length === 0 || pdfRenderFrame.width <= 0 || pdfRenderFrame.height <= 0) {
      if (hasConfirmedOnFile) {
        showAlert(
          'Đã xác nhận tệp',
          'Tệp PDF đã xác nhận tọa độ chữ ký. Quay lại và bấm «Xác nhận ký số» để hoàn tất luồng (giống web).',
          'success',
        );
        setTimeout(() => router.back(), 400);
        return;
      }
      showAlert('Chưa đặt chữ ký', 'Vui lòng chọn chữ ký và kéo/thả lên PDF trước khi Hoàn thành.', 'error');
      return;
    }
    try {
      setBusy(true);
      setSigningStatus({ visible: true, phase: 'loading', message: 'Đang xác nhận chữ ký...' });
      const payloads: SaveDraftItem[] = selectedForAttachment.map((sig) => {
        const base = sig.type === 'INITIAL' ? { w: 76, h: 32 } : { w: 116, h: 44 };
        // Convert the on-screen box size back to page-relative percentage.
        // Use pdfRenderFrame (already accounts for pdfScale) so percent stays stable across zoom.
        const drawW = base.w * (sig.scale || 1) * pdfScale;
        const drawH = base.h * (sig.scale || 1) * pdfScale;
        const wPercent = Math.min(0.6, Math.max(0.03, drawW / Math.max(1, pdfRenderFrame.width)));
        const hPercent = Math.min(0.35, Math.max(0.02, drawH / Math.max(1, pdfRenderFrame.height)));
        const xPercent = Math.max(0, Math.min(1 - wPercent, (sig.cxP ?? 0.5) - wPercent / 2));
        const yPercent = Math.max(0, Math.min(1 - hPercent, (sig.cyP ?? 0.5) - hPercent / 2));
        return {
          attachmentId: attId,
          page: sig.page,
          xPercent,
          yPercent,
          wPercent,
          hPercent,
          signatureType: sig.type,
        };
      });
      await signatureService.saveDraft(docId, {
        clientSource: 'mobile',
        attachmentId: attId,
        signatures: payloads,
      });
      try {
        await signatureService.confirmSignature(docId, attId);
      } catch (confirmErr: any) {
        const msg = String(confirmErr?.response?.data?.message ?? '');
        const normalized = msg.toLowerCase();
        const alreadyConfirmed = normalized.includes('đã') || normalized.includes('confirmed');
        const missingImage = normalized.includes('ảnh chữ ký') || normalized.includes('signature image');
        if (!alreadyConfirmed && !(missingImage && hasConfirmedOnFile)) {
          throw confirmErr;
        }
      }
      await loadSignData();
      setSigningStatus({ visible: true, phase: 'success', message: 'Hoàn tất xác nhận chữ ký' });
      setSelectedPlacementId(selectedForAttachment[0]?.id ?? null);
      setTimeout(() => {
        setSigningStatus((prev) => ({ ...prev, visible: false }));
        router.back();
      }, 850);
    } catch (e: any) {
      setSigningStatus((prev) => ({ ...prev, visible: false }));
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể lưu vị trí chữ ký.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadToDevice = async () => {
    setShowOptions(false);
    if (!pdfUri) return;
    setBusy(true);
    try {
      let downloadUrl = pdfUri;
      if (pdfUri.startsWith('/')) {
        const apiBase = getCachedEffectiveApiBaseUrl() || API_BASE_URL_DEFAULT;
        downloadUrl = `${apiBase}${pdfUri}`;
      }
      
      let safeName = pdfName.replace(/[/\\?%*:|"<>]/g, '-').trim();
      if (!safeName.toLowerCase().endsWith('.pdf')) {
        safeName += '.pdf';
      }

      const headers = { ...pdfHeaders };

      if (Platform.OS === 'android') {
        const { dirs } = ReactNativeBlobUtil.fs;
        const destPath = `${dirs.DownloadDir}/${safeName}`;

        // Sử dụng DownloadManager để tệp xuất hiện trong danh sách "Bản tải xuống" của hệ thống
        const downloadRes = await ReactNativeBlobUtil.config({
          addAndroidDownloads: {
            useDownloadManager: true,
            notification: true,
            path: destPath,
            description: 'Đang tải văn bản PDF...',
            mime: 'application/pdf',
            mediaScannable: true,
          },
        }).fetch('GET', downloadUrl, headers);

        // Hiển thị thông báo nội bộ bổ sung để click mở ngay trong app (phòng khi máy thiếu trình đọc PDF ngoại vi)
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Tải xuống hoàn tất',
            body: `Đã lưu: ${safeName}`,
            data: { 
              localFilePath: destPath, 
              contentType: 'application/pdf',
              actionType: 'OPEN_FILE' 
            },
            color: '#0077EE',
            sound: true,
          },
          trigger: null,
        });

        showAlert('Thành công', `Văn bản đã được lưu vào máy. Bạn có thể nhấn vào thông báo để xem ngay.`, 'success');
      } else {
        const fileUri = `${FileSystem.documentDirectory}${safeName}`;
        const downloadRes = await FileSystem.downloadAsync(downloadUrl, fileUri, { headers });
        if (downloadRes.status === 200) {
          await Sharing.shareAsync(downloadRes.uri);
        }
      }
    } catch (error: any) {
      console.error('[PdfViewer] Download error:', error);
      showAlert('Lỗi', `Không thể tải văn bản. Chi tiết: ${error.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleShareFile = async () => {
    setShowOptions(false);
    if (!pdfUri) return;
    setBusy(true);
    try {
      let downloadUrl = pdfUri;
      if (pdfUri.startsWith('/')) {
        const apiBase = getCachedEffectiveApiBaseUrl() || API_BASE_URL_DEFAULT;
        downloadUrl = `${apiBase}${pdfUri}`;
      }
      let safeName = pdfName.replace(/[/\\?%*:|"<>]/g, '-').trim();
      if (!safeName.toLowerCase().endsWith('.pdf')) safeName += '.pdf';

      const fileUri = `${FileSystem.documentDirectory}${safeName}`;
      const downloadRes = await FileSystem.downloadAsync(downloadUrl, fileUri, { headers: pdfHeaders });

      if (downloadRes.status === 200) {
        await Sharing.shareAsync(downloadRes.uri);
      } else {
        throw new Error(`Status ${downloadRes.status}`);
      }
    } catch (error: any) {
      console.error('[PdfViewer] Share error:', error);
      showAlert('Lỗi', 'Không thể chia sẻ văn bản.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadIconPress = () => {
    if (Platform.OS === 'android') {
      setShowOptions(true);
    } else {
      handleShareFile();
    }
  };

  if (!pdfUri) {
    return (
      <SafeAreaView style={s.container}>
        <Text style={s.errorText}>Không tìm thấy đường dẫn PDF</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style="light" />
      <View style={[s.header, { backgroundColor: isDark ? colors.card : '#1e3a8a', paddingTop: Math.max(insets.top, 20) }]}>
        <View style={s.headerRow}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={16} color="#fff" />
            <Text style={s.backBtnText}>Quay lại</Text>
          </TouchableOpacity>
          <Text style={s.title} numberOfLines={1}>{pdfName}</Text>
          <TouchableOpacity 
            style={[s.downloadBtn, busy && { opacity: 0.5 }]} 
            onPress={handleDownloadIconPress}
            disabled={busy}
          >
            <Ionicons name="download-outline" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
      {loading && (
        <View style={[s.loader, { backgroundColor: colors.bg }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
      {error && (
        <View style={[s.loader, { backgroundColor: colors.bg }]}>
          <Text style={[s.errorText, { color: colors.textSecondary }]}>{error}</Text>
        </View>
      )}
      {pdfUri && pdfHeadersReady ? (
        <View style={s.pdfPageProbe} pointerEvents="none">
          <Pdf
            key={`probe-${pdfUri}`}
            trustAllCerts={false}
            source={{ uri: pdfUri, cache: true, headers: pdfHeaders }}
            page={1}
            singlePage={false}
            enablePaging={false}
            style={s.pdfPageProbeInner}
            onLoadComplete={(pages, _path, size) => {
              const n = Math.max(1, Number(pages) || 1);
              pdfPageCountProbeRef.current = n;
              setTotalPages(n);
              if (size?.width && size?.height) {
                setPageSize({ width: size.width, height: size.height });
              }
              setLoading(false);
              setError(null);
            }}
            onError={(err) => {
              console.error('[PdfViewer] page probe error', err);
              setError('Không tải được PDF');
              setLoading(false);
            }}
          />
        </View>
      ) : null}
      <ScrollView
        ref={pdfScrollRef}
        style={s.pdfWrap}
        contentContainerStyle={{ alignItems: 'center', paddingVertical: 20 }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setPdfSize({ width, height });
        }}
      >
        <ScrollView horizontal contentContainerStyle={{ alignItems: 'center' }}>
          <View style={{ gap: 20 }}>
            {totalPages > 0
              ? Array.from({ length: totalPages }).map((_, i) => {
              const pageNum = i + 1;
              return (
                <View 
                  key={`page-${pageNum}`} 
                  onTouchStart={() => goToPage(pageNum)}
                  style={{ 
                    width: pdfRenderFrame.width, 
                    height: pdfRenderFrame.height, 
                    position: 'relative',
                    backgroundColor: '#fff',
                    elevation: 2,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.06,
                    shadowRadius: 4,
                  }}
                >
                  <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
                    <Pdf
                      key={`${pdfUri}-p${pageNum}`}
                      trustAllCerts={false}
                      source={{ uri: pdfUri, cache: true, headers: pdfHeaders }}
                      style={{ width: '100%', height: '100%' }}
                      page={pageNum}
                      singlePage={true}
                      fitPolicy={0}
                      scale={1.0}
                      onLoadComplete={(_pages, _path, size) => {
                        if (pageNum === 1 && size?.width && size?.height) {
                          setPageSize({ width: size.width, height: size.height });
                        }
                      }}
                    />
                  </View>

                  {/* Overlays for this page */}
                  {placedSignatures
                    .filter((sig) => sig.page === pageNum)
                    .map((sig) => {
                      const base = sig.type === 'INITIAL' ? { w: 76, h: 32 } : { w: 116, h: 44 };
                      const width = base.w * sig.scale * pdfScale;
                      const height = base.h * sig.scale * pdfScale;
                      const selected = sig.id === selectedPlacementId;
                      return (
                        <View
                          key={sig.id}
                          style={[
                            s.floatingSignature,
                            selected ? s.floatingSignatureActive : null,
                            {
                              left: sig.cxP * pdfRenderFrame.width - width / 2,
                              top: sig.cyP * pdfRenderFrame.height - height / 2,
                              width,
                              height,
                            },
                          ]}
                          {...(selected ? panResponder.panHandlers : {})}
                        >
                          <TouchableOpacity
                            activeOpacity={1}
                            delayPressIn={0}
                            onPressIn={() => {
                              setSelectedPlacementId(sig.id);
                              goToPage(pageNum);
                            }}
                            style={{ width: '100%', height: '100%' }}
                          >
                            <Image source={{ uri: sig.uri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
                          </TouchableOpacity>
                        </View>
                      );
                    })}

                  {confirmedSignatures
                    .filter((sig) => sig.page === pageNum)
                    .map((sig) => {
                      const width = Math.max(44, sig.wPercent * pdfRenderFrame.width);
                      const height = Math.max(24, sig.hPercent * pdfRenderFrame.height);
                      const x = sig.xPercent * (pdfRenderFrame.width || 1);
                      const y = sig.yPercent * (pdfRenderFrame.height || 1);
                      const confirmedUri = sig.isCurrentUser ? (mySignatureUri || selectedSignatureUri) : '';
                      return confirmedUri ? (
                        <Image key={`confirmed-${sig.id}`} source={{ uri: confirmedUri }} style={[s.confirmedMark, { left: x, top: y, width, height }]} resizeMode="contain" />
                      ) : (
                        <View key={`confirmed-${sig.id}`} style={[s.confirmedMark, s.confirmedPlaceholder, { left: x, top: y, width, height }]}>
                          <Text style={s.confirmedPlaceholderText}>Đã ký</Text>
                        </View>
                      );
                    })}

                  {pendingZones
                    .filter((z) => z.page === pageNum)
                    .map((z) => {
                      const wP = z.wPercent || (z.signatureType === 'INITIAL' ? 0.14 : 0.22);
                      const hP = z.hPercent || (z.signatureType === 'INITIAL' ? 0.05 : 0.08);
                      const width = Math.max(80, wP * (pdfRenderFrame.width || 1));
                      const height = Math.max(36, hP * (pdfRenderFrame.height || 1));
                      const x = (z.xPercent || 0) * (pdfRenderFrame.width || 1);
                      const y = (z.yPercent || 0) * (pdfRenderFrame.height || 1);
                      return (
                        <TouchableOpacity
                          key={`pending-${z.id}`}
                          style={[s.pendingZone, { left: x, top: y, width, height }]}
                          onPress={() => {
                            goToPage(pageNum);
                            handleTapZone(z);
                          }}
                        >
                          <Ionicons name="pencil" size={12} color="#3b82f6" />
                          <Text style={s.pendingZoneText}>Vùng ký — chạm để đặt</Text>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              );
            })
              : null}
          </View>
        </ScrollView>
      </ScrollView>







      {isSignMode && (
        <View style={[s.signPanel, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <TouchableOpacity
            style={s.signPanelHeader}
            onPress={() => setSignPanelExpanded((v) => !v)}
            activeOpacity={0.7}
          >
            <View style={{ flex: 1 }}>
              <Text style={[s.signTitle, { color: colors.textPrimary }]}>Trạng thái ký tệp</Text>
              <Text style={[s.signSub, { color: colors.textSecondary, marginBottom: 0 }]}>
                {sigStats.total} chữ ký • {sigStats.confirmed ? 'Đã xác nhận' : 'Chờ xét duyệt'}
              </Text>
            </View>
            <Ionicons
              name={signPanelExpanded ? 'chevron-down' : 'chevron-up'}
              size={22}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
          {signPanelExpanded ? (
          <>
          <View style={s.typeRow}>
            <TouchableOpacity
              style={[s.typeBtn, { backgroundColor: colors.bg, borderColor: colors.border }, signatureType === 'INTERNAL' && { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' }]}
              onPress={() => setSignatureType('INTERNAL')}
            >
              <Text style={[s.typeText, { color: colors.textSecondary }, signatureType === 'INTERNAL' && { color: colors.primary }]}>Ký nội bộ</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.typeBtn, { backgroundColor: colors.bg, borderColor: colors.border }, signatureType === 'INITIAL' && { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' }]}
              onPress={() => setSignatureType('INITIAL')}
            >
              <Text style={[s.typeText, { color: colors.textSecondary }, signatureType === 'INITIAL' && { color: colors.primary }]}>Ký nháy</Text>
            </TouchableOpacity>
          </View>
          <View style={s.controlsRow}>
            <View style={s.zoomRowShort}>
              <TouchableOpacity style={s.toolbarBtn} onPress={() => setPdfScale((v) => Math.max(0.5, Number((v - 0.25).toFixed(2))))}>
                <Ionicons name="remove" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[s.zoomTextTiny, { color: colors.textPrimary }]}>{Math.round(pdfScale * 100)}%</Text>
              <TouchableOpacity style={s.toolbarBtn} onPress={() => setPdfScale((v) => Math.min(4, Number((v + 0.25).toFixed(2))))}>
                <Ionicons name="add" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={s.vDivider} />
            <View style={s.pageRowShort}>
              <TouchableOpacity 
                disabled={currentPage <= 1}
                style={[s.toolbarBtn, currentPage <= 1 && { opacity: 0.3 }]} 
                onPress={() => goToPage(currentPage - 1)}
              >
                <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[s.pageTextTiny, { color: colors.textPrimary }]}>{currentPage}/{Math.max(totalPages, 1)}</Text>
              <TouchableOpacity 
                disabled={currentPage >= Math.max(totalPages, 1)}
                style={[s.toolbarBtn, currentPage >= Math.max(totalPages, 1) && { opacity: 0.3 }]} 
                onPress={() => goToPage(currentPage + 1)}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.placeActionRow}>
            <TouchableOpacity
              style={[s.placeBtn, { backgroundColor: isDark ? 'rgba(59,130,246,0.15)' : '#eff6ff', borderColor: colors.primary }, (!selectedSignatureUri || busy) && s.btnDisabled]}
              disabled={!selectedSignatureUri || busy}
              onPress={() => {
                if (!selectedSignatureUri || !selectedSignatureKey) return;
                addOrSelectSignatureOnPage(selectedSignatureUri, selectedSignatureKey);
              }}
            >
              <Text style={[s.placeBtnText, { color: colors.primary }]}>
                {signatureType === 'INITIAL' ? 'Thêm ký nháy trang này' : 'Đặt/Kéo chữ ký'}
              </Text>
            </TouchableOpacity>
            {selectedPlacementId ? (
              <TouchableOpacity
                style={[s.repositionBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
                onPress={() =>
                  setPlacedSignatures((prev) => prev.filter((x) => x.id !== selectedPlacementId))
                }
              >
                <Text style={[s.repositionText, { color: colors.textPrimary }]}>Xóa vị trí</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={[s.placeHint, { color: colors.textSecondary }]}>
            {pendingZones.length > 0
              ? 'Chạm vùng ký trên PDF (nếu có), chọn chữ ký trong danh sách, rồi kéo thả để căn chỉnh.'
              : 'Chạm «Danh sách chữ ký», bấm + chọn nhà cung cấp (MISA), rồi đặt/kéo trên PDF.'}
          </Text>
          <TouchableOpacity style={[s.completeBtn, busy && s.btnDisabled]} onPress={completeSigning} disabled={busy}>
            <Text style={s.completeBtnText}>Hoàn thành</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.signatureListBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
            onPress={() => {
              setSignatureLibraryOpen(true);
              void refreshApiSignatures();
            }}
          >
            <Text style={[s.signatureListText, { color: colors.textPrimary }]}>Danh sách chữ ký</Text>
            <Ionicons name="chevron-forward-outline" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
          {selectedSignatureUri ? (
            <View style={[s.signaturePreviewWrap, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc', borderColor: colors.border }]}>
              <Image source={{ uri: selectedSignatureUri }} style={s.signaturePreview} resizeMode="contain" />
              <Text style={[s.signaturePreviewLabel, { color: colors.textSecondary }]}>Chữ ký đang chọn ({signatureType === 'INITIAL' ? 'Ký nháy' : 'Ký nội bộ'})</Text>
              <TouchableOpacity
                onPress={() => {
                  setSelectedSignatureUri('');
                  setSelectedSignatureKey('');
                  setSelectedPlacementId(null);
                }}
              >
                <Text style={s.unselectText}>Bỏ chọn chữ ký</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          </>
          ) : null}
        </View>
      )}
      <Modal visible={providerPickerOpen} transparent animationType="fade" onRequestClose={() => setProviderPickerOpen(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 400 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary, marginBottom: 16 }]}>Chọn nhà cung cấp ký số</Text>
            
            <View style={[s.dropdownBtn, { backgroundColor: isDark ? colors.bg : '#f9fafb', borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 14, borderWidth: 1, marginBottom: 16 }]}>
              <Text style={[s.dropdownText, { color: colors.textPrimary, fontSize: 14 }]}>{providerLabel}</Text>
            </View>

            <View style={{ maxHeight: 200, marginBottom: 16 }}>
              {providers.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {providers.map((p) => {
                    const active = selectedProvider === p.code;
                    return (
                      <TouchableOpacity
                        key={p.code}
                        style={[
                          s.providerItem, 
                          { borderColor: colors.border, padding: 12, borderRadius: Radius.md, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, 
                          active && { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' }
                        ]}
                        onPress={() => setSelectedProvider(p.code)}
                      >
                        <Text style={[s.providerText, { color: colors.textPrimary, fontSize: 13 }, active && { color: colors.primary, fontWeight: '700' }]}>
                          {p.label || p.code.replaceAll('_', ' ')}
                        </Text>
                        {active && <Ionicons name="checkmark-circle" size={18} color={colors.primary} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <View style={{ alignItems: 'center', padding: 20 }}>
                  <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center' }}>
                    Chưa có nhà cung cấp nào được cấu hình trên Web.
                  </Text>
                </View>
              )}
            </View>

            <View style={s.modalActions}>
              <TouchableOpacity 
                style={[s.closeBtn, { flex: 1, height: 48, borderRadius: Radius.md, backgroundColor: isDark ? colors.bg : '#f3f4f6', justifyContent: 'center', alignItems: 'center' }]} 
                onPress={() => setProviderPickerOpen(false)}
              >
                <Text style={[s.closeBtnText, { color: colors.textPrimary, fontWeight: '600' }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  s.confirmBtn, 
                  { flex: 1, height: 48, borderRadius: Radius.md, backgroundColor: colors.primary, justifyContent: 'center', alignItems: 'center' }, 
                  (!selectedProvider || busy || providers.length === 0) && { opacity: 0.6 }
                ]}
                disabled={!selectedProvider || busy || providers.length === 0}
                onPress={async () => {
                  const forLibrary = providerPickForLibrary;
                  setProviderPickerOpen(false);
                  setProviderPickForLibrary(false);
                  if (forLibrary) {
                    await loadSignaturesFromProvider(selectedProvider);
                  } else {
                    setMisaPickerMode('sign');
                    await confirmOpenCAApp();
                  }
                }}
              >
                <Text style={[s.confirmBtnText, { color: '#fff', fontWeight: '700' }]}>
                  {providerPickForLibrary ? 'Tiếp tục' : 'Xác nhận ký'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={signatureLibraryOpen} transparent animationType="slide" onRequestClose={() => setSignatureLibraryOpen(false)}>
        <View style={s.optionsOverlay}>
          <View style={[s.optionsContainer, { backgroundColor: colors.card, width: '100%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
              <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Danh sách chữ ký</Text>
              <TouchableOpacity onPress={() => setSignatureLibraryOpen(false)}>
                <Ionicons name="close-outline" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', backgroundColor: colors.bg, borderRadius: 8, padding: 4, marginBottom: 15 }}>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6, backgroundColor: signatureLibraryTab === 'digital' ? colors.card : 'transparent', shadowColor: signatureLibraryTab === 'digital' ? '#000' : 'transparent', shadowOpacity: 0.1, shadowRadius: 4, elevation: signatureLibraryTab === 'digital' ? 2 : 0 }}
                onPress={() => setSignatureLibraryTab('digital')}
              >
                <Text style={{ fontSize: 13, fontWeight: signatureLibraryTab === 'digital' ? '700' : '500', color: signatureLibraryTab === 'digital' ? colors.primary : colors.textSecondary }}>Chữ ký số</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6, backgroundColor: signatureLibraryTab === 'initial' ? colors.card : 'transparent', shadowColor: signatureLibraryTab === 'initial' ? '#000' : 'transparent', shadowOpacity: 0.1, shadowRadius: 4, elevation: signatureLibraryTab === 'initial' ? 2 : 0 }}
                onPress={() => setSignatureLibraryTab('initial')}
              >
                <Text style={{ fontSize: 13, fontWeight: signatureLibraryTab === 'initial' ? '700' : '500', color: signatureLibraryTab === 'initial' ? colors.primary : colors.textSecondary }}>Ký nháy</Text>
              </TouchableOpacity>
            </View>

            {signatureLibraryTab === 'digital' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.signatureGrid}>
                <TouchableOpacity
                  style={[s.addSignatureCard, { backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff', borderColor: isDark ? colors.primary : '#dbeafe' }]}
                  onPress={() => {
                    if (providers.length === 0) void loadProviders();
                    setProviderPickForLibrary(true);
                    setProviderPickerOpen(true);
                  }}
                >
                  <Ionicons name="add" size={36} color={colors.primary} />
                  <Text style={[s.addSignatureText, { color: colors.primary }]}>Chọn NCC</Text>
                </TouchableOpacity>
                {activeLibraryProvider ? (
                  <View style={[s.providerActiveHint, { borderColor: colors.border, backgroundColor: colors.bg }]}>
                    <Text style={[s.providerActiveHintText, { color: colors.textSecondary }]} numberOfLines={2}>
                      Đang chọn: {activeLibraryProviderLabel || activeLibraryProvider}
                    </Text>
                  </View>
                ) : null}
                {signatureOptions.filter(opt => opt.key !== 'server:me').length === 0 ? (
                  <View style={[s.addSignatureCard, { borderStyle: 'dashed', justifyContent: 'center', backgroundColor: colors.bg, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, textAlign: 'center', paddingHorizontal: 8 }}>
                      Chưa có chữ ký. Bấm + để lấy từ MISA.
                    </Text>
                  </View>
                ) : null}
                {signatureOptions.filter(opt => opt.key !== 'server:me').map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[s.signatureCard, { backgroundColor: colors.bg, borderColor: colors.border }, selectedSignatureKey === opt.key ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' } : null]}
                    onPress={() => {
                      setSelectedSignatureUri(opt.uri);
                      setSelectedSignatureKey(opt.key);
                      placeSignatureAtBestZone(opt.uri, opt.key);
                      setSignatureLibraryOpen(false);
                    }}
                  >
                    <Image source={{ uri: opt.uri }} style={s.signatureThumb} resizeMode="contain" />
                    {opt.certSubject ? (
                      <Text style={[s.certMetaTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                        {opt.certSubject}
                      </Text>
                    ) : null}
                    {opt.certExpiry ? (
                      <Text style={[s.certMetaSub, { color: colors.textSecondary }]} numberOfLines={2}>
                        Hạn CTS: {opt.certExpiry}
                      </Text>
                    ) : null}
                    {opt.certIssuer ? (
                      <Text style={[s.certMetaSub, { color: colors.textMuted }]} numberOfLines={1}>
                        {opt.certIssuer}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.signatureGrid}>
                {mySignatureUri ? (
                  <TouchableOpacity
                    style={[s.signatureCard, { backgroundColor: colors.bg, borderColor: colors.border }, selectedSignatureKey === 'server:me' ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' } : null]}
                    onPress={() => {
                      setSelectedSignatureUri(mySignatureUri);
                      setSelectedSignatureKey('server:me');
                      placeSignatureAtBestZone(mySignatureUri, 'server:me', 'INITIAL');
                      setSignatureLibraryOpen(false);
                    }}
                  >
                    <Image source={{ uri: mySignatureUri }} style={s.signatureThumb} resizeMode="contain" />
                    <Text style={[s.certMetaTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                      Ảnh chữ ký cá nhân
                    </Text>
                    <Text style={[s.certMetaSub, { color: colors.textSecondary }]} numberOfLines={2}>
                      Ký nháy (từ hồ sơ)
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[s.addSignatureCard, { borderStyle: 'dashed', justifyContent: 'center', backgroundColor: colors.bg, borderColor: colors.border }]}>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, textAlign: 'center', paddingHorizontal: 8 }}>
                      Chưa có chữ ký cá nhân. Vui lòng cập nhật trong Hồ sơ.
                    </Text>
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
      <AppAlertModal
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        variant={alertState.variant}
        onClose={() => setAlertState((s0) => ({ ...s0, visible: false }))}
      />
      <Modal visible={signingStatus.visible} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, alignItems: 'center', width: '90%', maxWidth: 450 }]}>
            {signingStatus.phase === 'loading' ? (
              <ActivityIndicator size="large" color={colors.primary} />
            ) : (
              <Ionicons name="checkmark-circle" size={46} color={colors.success} />
            )}
            <Text style={[s.modalTitle, { color: colors.textPrimary, marginTop: 10, marginBottom: 0 }]}>{signingStatus.message}</Text>
          </View>
        </View>
      </Modal>

      {/* MISA Certificate Picker Modal */}
      <Modal visible={misaCertPickerVisible} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxHeight: '80%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
              <Text style={[s.modalTitle, { color: colors.textPrimary }]}>
                {misaPickerMode === 'library' ? 'Chọn chứng thư lấy chữ ký' : 'Chọn chứng thư MISA'}
              </Text>
              <TouchableOpacity onPress={() => setMisaCertPickerVisible(false)}>
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {showMisaLoginInputs ? (
              <View style={{ marginBottom: 15, padding: 10, borderRadius: 10, backgroundColor: isDark ? '#1e293b' : '#f1f5f9' }}>
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 8 }}>Tài khoản MISA ID riêng:</Text>
                <TextInput 
                  placeholder="Email/SĐT MISA ID" 
                  placeholderTextColor={colors.textSecondary}
                  value={misaCredentials.userName}
                  onChangeText={(val: string) => setMisaCredentials(p => ({ ...p, userName: val }))}
                  style={{ height: 36, borderBottomWidth: 1, borderBottomColor: colors.border, color: colors.textPrimary, marginBottom: 8 }}
                />
                <TextInput 
                  placeholder="Mật khẩu" 
                  placeholderTextColor={colors.textSecondary}
                  secureTextEntry
                  value={misaCredentials.password}
                  onChangeText={(val: string) => setMisaCredentials(p => ({ ...p, password: val }))}
                  style={{ height: 36, borderBottomWidth: 1, borderBottomColor: colors.border, color: colors.textPrimary }}
                />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity 
                    onPress={async () => {
                       setBusy(true);
                       try {
                         const res = await signatureService.getMisaCertificates(misaCredentials.userName, misaCredentials.password);
                         setMisaCerts((res || []).map(normalizeMisaCertificate));
                         if (res && res.length > 0) {
                           setShowMisaLoginInputs(false);
                         } else {
                           showAlert('Không tìm thấy', 'Tài khoản này không có chứng thư số.', 'info');
                         }
                       } catch (e: any) {
                         showAlert('Lỗi', e?.response?.data?.message ?? 'Đăng nhập MISA thất bại.', 'error');
                       } finally {
                         setBusy(false);
                       }
                    }}
                    style={{ flex: 1, backgroundColor: colors.primary, padding: 10, borderRadius: 8, alignItems: 'center' }}
                  >
                    <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Đăng nhập & Tải chứng thư</Text>
                  </TouchableOpacity>
                  {misaCerts.length > 0 && (
                    <TouchableOpacity 
                      onPress={() => setShowMisaLoginInputs(false)}
                      style={{ backgroundColor: colors.border, padding: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>Hủy</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ) : (
              <View style={{ marginBottom: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
                <Text style={{ fontSize: 13, color: colors.textSecondary }}>Đang dùng tài khoản hệ thống đã lưu</Text>
                <TouchableOpacity onPress={() => setShowMisaLoginInputs(true)}>
                  <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>Đổi tài khoản</Text>
                </TouchableOpacity>
              </View>
            )}

            <ScrollView>
              {misaCerts.map((cert) => {
                const c = normalizeMisaCertificate(cert);
                return (
                <TouchableOpacity 
                  key={c.certAlias || c.certificateId} 
                  style={[s.certItem, { borderColor: colors.border }]}
                  onPress={() => handleMisaCertSelect(c)}
                >
                  <View style={s.certIcon}>
                    <Ionicons name="ribbon-outline" size={24} color={colors.primary} />
                  </View>
                  <View style={s.certInfo}>
                    <Text style={[s.certSubject, { color: colors.textPrimary }]}>{c.subjectName}</Text>
                    {c.issuerName ? (
                      <Text style={[s.certIssuer, { color: colors.textSecondary }]}>{c.issuerName}</Text>
                    ) : null}
                    <Text style={[s.certExpiry, { color: colors.textSecondary }]}>
                      Hạn CTS: {formatMisaCertValidity(c) ?? '—'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );})}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MISA Signing Overlay */}
      <Modal visible={misaSigningStatus.visible} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, alignItems: 'center', width: '90%', maxWidth: 450 }]}>
            {misaSigningStatus.status === 'pending' ? (
              <View style={{ alignItems: 'center' }}>
                <ActivityIndicator size="large" color={colors.primary} />
                <View style={{ marginTop: 20, marginBottom: 10 }}>
                  <Ionicons name="phone-portrait-outline" size={64} color={colors.primary} />
                </View>
                <Text style={[s.modalTitle, { color: colors.textPrimary, textAlign: 'center' }]}>Chờ xác nhận trên điện thoại</Text>
              </View>
            ) : misaSigningStatus.status === 'success' ? (
              <View style={{ alignItems: 'center' }}>
                <Ionicons name="checkmark-circle" size={64} color={colors.success} />
                <Text style={[s.modalTitle, { color: colors.textPrimary, marginTop: 10 }]}>Ký thành công!</Text>
              </View>
            ) : (
              <View style={{ alignItems: 'center' }}>
                <Ionicons name="alert-circle" size={64} color={colors.error} />
                <Text style={[s.modalTitle, { color: colors.textPrimary, marginTop: 10 }]}>Ký thất bại</Text>
              </View>
            )}
            <Text style={[s.modalMessage, { color: colors.textSecondary, textAlign: 'center', marginTop: 10 }]}>{misaSigningStatus.message}</Text>
            
            {misaSigningStatus.status === 'pending' && (
              <View style={{ width: '100%', marginTop: 20, gap: 10 }}>
                <TouchableOpacity
                  style={[s.completeBtn, { width: '100%', marginTop: 0, backgroundColor: colors.primary }]}
                  onPress={async () => {
                    if (!docId) return;
                    const { opened } = await openMisaEsignApp(docId, misaSigningStatus.txId);
                    if (!opened) {
                      showAlert('Giao dịch đã được gửi', 'Không thể tự động mở app. Vui lòng mở thủ công ứng dụng MISA eSign trên điện thoại của bạn để duyệt giao dịch ký đang chờ.', 'info');
                      setMisaSigningStatus((prev) => ({
                        ...prev,
                        message: 'Đã gửi yêu cầu ký. Vui lòng mở thủ công app MISA eSign.',
                      }));
                      return;
                    }
                    setMisaSigningStatus((prev) => ({
                      ...prev,
                      message: 'Đã chuyển sang MISA eSign. Xác nhận ký xong rồi quay lại E-Office.',
                    }));
                  }}
                >
                  <Text style={s.completeBtnText}>Mở MISA eSign</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.cancelButton, { width: '100%' }]}
                  onPress={() => {
                    stopMisaPolling();
                    setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
                  }}
                >
                  <Text style={[s.cancelText, { color: colors.error }]}>Hủy giao dịch</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Download Options Modal */}
      <Modal
        visible={showOptions}
        transparent
        animationType="fade"
        onRequestClose={() => setShowOptions(false)}
      >
        <TouchableOpacity 
          style={s.optionsOverlay} 
          activeOpacity={1} 
          onPress={() => setShowOptions(false)}
        >
          <View style={[s.optionsContainer, { backgroundColor: colors.card }]}>
            <Text style={[s.optionsTitle, { color: colors.textPrimary }]}>Tùy chọn tải về</Text>
            
            <TouchableOpacity style={s.optionItem} onPress={handleDownloadToDevice}>
              <View style={[s.optionIcon, { backgroundColor: isDark ? 'rgba(59,130,246,0.2)' : '#E3F2FD' }]}>
                <Ionicons name="save-outline" size={24} color="#3b82f6" />
              </View>
              <View style={s.optionTextInfo}>
                <Text style={[s.optionLabel, { color: colors.textPrimary }]}>Tải về máy</Text>
                <Text style={[s.optionSubLabel, { color: colors.textSecondary }]}>Lưu trực tiếp vào thư mục Downloads</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={s.optionItem} onPress={handleShareFile}>
              <View style={[s.optionIcon, { backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : '#E8F5E9' }]}>
                <Ionicons name="share-social-outline" size={24} color="#22c55e" />
              </View>
              <View style={s.optionTextInfo}>
                <Text style={[s.optionLabel, { color: colors.textPrimary }]}>Chia sẻ</Text>
                <Text style={[s.optionSubLabel, { color: colors.textSecondary }]}>Gửi qua Zalo, Messenger, Mail...</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[s.cancelButton, { backgroundColor: isDark ? colors.border : '#F5F5F5' }]} 
              onPress={() => setShowOptions(false)}
            >
              <Text style={[s.cancelText, { color: colors.textPrimary }]}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: { backgroundColor: Colors.sidebarStart, paddingVertical: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4, paddingHorizontal: 2 },
  backBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  title: { color: '#fff', fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'right' },
  pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  pageText: { fontSize: 12, fontWeight: '700' },
  pageActions: { flexDirection: 'row', gap: 8 },
  pageBtn: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pdfWrap: { flex: 1, backgroundColor: '#f1f5f9' },
  controlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginVertical: 10, paddingHorizontal: 16 },
  vDivider: { width: 1, height: 24, backgroundColor: 'rgba(0,0,0,0.1)' },
  zoomRowShort: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoomTextTiny: { fontSize: 13, fontWeight: '700', minWidth: 44, textAlign: 'center' },
  pageRowShort: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pageTextTiny: { fontSize: 13, fontWeight: '700', minWidth: 44, textAlign: 'center' },
  toolbarBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.05)', alignItems: 'center', justifyContent: 'center' },
  pdf: { flex: 1, width: '100%' },
  pdfPageProbe: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
  pdfPageProbeInner: { width: 1, height: 1 },

  floatingSignature: { position: 'absolute', opacity: 0.92 },
  floatingSignatureActive: { borderWidth: 1, borderColor: '#3b82f6', borderRadius: 6, backgroundColor: 'rgba(59,130,246,0.08)' },
  confirmedMark: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: '#16a34a',
    borderRadius: 6,
    backgroundColor: 'rgba(34,197,94,0.08)',
  },
  confirmedPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmedPlaceholderText: {
    fontSize: 10,
    color: '#16a34a',
    fontWeight: '700',
  },
  pendingZone: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#3b82f6',
    borderStyle: 'dashed',
    borderRadius: 8,
    backgroundColor: 'rgba(59,130,246,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  pendingZoneText: {
    fontSize: 11,
    color: '#3b82f6',
    fontWeight: '800',
  },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  errorText: { textAlign: 'center', marginTop: 24 },
  signPanel: { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
  signPanelHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  signTitle: { fontSize: 14, fontWeight: '700' },
  signSub: { fontSize: 12, marginTop: 2, marginBottom: 8 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  typeBtn: { flex: 1, borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 8 },
  typeText: { fontSize: 12, fontWeight: '700' },
  scaleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  scaleBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scaleText: { fontSize: 12, fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: 8 },
  dropdownBtn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8 },
  dropdownText: { fontSize: 13, fontWeight: '600' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, flex: 1 },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  zoomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 },
  zoomBtn: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  zoomText: { fontSize: 12, fontWeight: '600' },
  placeActionRow: { marginTop: 8, flexDirection: 'row', gap: 8 },
  placeBtn: { flex: 1, borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 8 },
  placeBtnText: { fontSize: 12, fontWeight: '700' },
  placeHint: { marginTop: 8, fontSize: 12, textAlign: 'center' },
  repositionBtn: { flex: 1, borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 8 },
  repositionText: { fontSize: 12, fontWeight: '700' },
  completeBtn: { marginTop: 8, backgroundColor: '#f59e0b', borderRadius: 10, alignItems: 'center', paddingVertical: 11 },
  completeBtnText: { color: '#fff', fontWeight: '800' },
  signatureListBtn: { marginTop: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  signatureListText: { fontWeight: '600' },
  signaturePreviewWrap: { marginTop: 8, borderWidth: 1, borderRadius: 10, padding: 8, alignItems: 'center' },
  signaturePreview: { width: 120, height: 48 },
  signaturePreviewLabel: { marginTop: 4, fontSize: 11 },
  unselectText: { marginTop: 4, color: '#dc2626', fontSize: 12, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { borderRadius: 12, padding: 14 },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8 },
  providerItem: { borderWidth: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8 },
  providerText: { fontSize: 13, fontWeight: '600' },
  closeBtn: { marginTop: 6, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  closeBtnText: { fontWeight: '700' },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  confirmBtn: { flex: 1, marginTop: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 10 },
  confirmBtnText: { color: '#fff', fontWeight: '700' },
  signatureGrid: { flexDirection: 'row', gap: 10, marginTop: 12, paddingBottom: 8 },
  addSignatureCard: { width: 110, height: 80, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  addSignatureText: { marginTop: 2, fontSize: 12, fontWeight: '700' },
  signatureCard: { width: 118, minHeight: 96, borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 6, paddingHorizontal: 4 },
  signatureThumb: { width: 100, height: 40 },
  certMetaTitle: { fontSize: 9, fontWeight: '700', textAlign: 'center', marginTop: 4, lineHeight: 12 },
  certMetaSub: { fontSize: 8, textAlign: 'center', marginTop: 2, lineHeight: 11 },
  providerActiveHint: {
    width: 118,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    borderStyle: 'dashed',
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  providerActiveHintText: { fontSize: 10, fontWeight: '600', textAlign: 'center', lineHeight: 14 },
  downloadBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)' },
  floatingToolbar: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 30,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    gap: 8,
    zIndex: 100,
  },
  divider: { width: 1, height: 20, marginHorizontal: 4 },
  // Download Options Styles
  optionsOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  optionsContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 34, // Thêm khoảng cách cho insets
  },
  optionsTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 20,
    textAlign: 'center',
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.2)',
  },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  optionTextInfo: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  optionSubLabel: {
    fontSize: 13,
    marginTop: 2,
  },
  cancelButton: {
    marginTop: 20,
    paddingVertical: 14,
    alignItems: 'center',
    borderRadius: 12,
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '700',
  },
  certItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderRadius: 10,
    marginBottom: 8,
  },
  certIcon: {
    marginRight: 12,
  },
  certInfo: {
    flex: 1,
  },
  certSubject: {
    fontSize: 14,
    fontWeight: '700',
  },
  certIssuer: {
    fontSize: 12,
    marginTop: 2,
  },
  certExpiry: {
    fontSize: 11,
    marginTop: 2,
  },
  modalMessage: {
    fontSize: 14,
    marginTop: 10,
  },
});
