import React, { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform, useWindowDimensions, TextInput } from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as DocumentPicker from 'expo-document-picker';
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
import AppAlertModal from '../src/components/AppAlertModal';
import { getCachedEffectiveApiBaseUrl, loadApiBaseFromStorage, API_BASE_URL_DEFAULT } from '../src/services/apiClient';
import ReactNativeBlobUtil from 'react-native-blob-util';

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
  const { uri, name, documentId, attachmentId, signMode, initialMode } = useLocalSearchParams<{ uri?: string; name?: string; documentId?: string; attachmentId?: string; signMode?: string; initialMode?: string }>();
  const pdfUriFromParams = useMemo(() => (typeof uri === 'string' ? decodeURIComponent(uri) : ''), [uri]);
  const pdfName = typeof name === 'string' ? decodeURIComponent(name) : 'Tệp PDF';
  const docId = Number(documentId ?? 0);
  const attId = Number(attachmentId ?? 0);
  const isSignMode = signMode === '1';
  const isInitialMode = initialMode === '1';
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
  const misaPollingRef = useRef<NodeJS.Timeout | null>(null);

  const [signatureType, setSignatureType] = useState<'INTERNAL' | 'INITIAL'>(isInitialMode ? 'INITIAL' : 'INTERNAL');
  const [signatureLibraryOpen, setSignatureLibraryOpen] = useState(false);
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
    const options: Array<{ key: string; uri: string }> = [];
    if (mySignatureUri) options.push({ key: 'server:me', uri: mySignatureUri });
    if (selectedSignatureUri && selectedSignatureKey && !options.some((x) => x.uri === selectedSignatureUri)) {
      options.push({ key: selectedSignatureKey, uri: selectedSignatureUri });
    }
    return options;
  }, [mySignatureUri, selectedSignatureUri, selectedSignatureKey]);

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
      const [coords, mine] = await Promise.all([
        signatureService.getCoords(docId),
        signatureService.getMySignature().catch(() => null),
      ]);
      const attachmentSigns = (coords?.signatures ?? []).filter((s: any) => s.attachmentId === attId);
      const attachmentInfo = (coords?.attachments ?? []).find((a: any) => a.id === attId);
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

      const pending = attachmentSigns
        .filter((s: any) => !s.isConfirmed)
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
      setPendingZones(pending);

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
  }, [docId, attId, isSignMode, selectedSignatureUri]);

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

  const providerLabel = useMemo(() => {
    const p = providers.find((x) => x.code === selectedProvider);
    if (!p) return 'Chọn nhà cung cấp ký số';
    return p.label || p.code.replaceAll('_', ' ');
  }, [providers, selectedProvider]);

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

  const handleTapZone = (zone: any) => {
    if (selectedSignatureUri && selectedSignatureKey) {
      addOrSelectSignatureOnPage(selectedSignatureUri, selectedSignatureKey, {
        cxP: zone.xPercent + zone.wPercent / 2,
        cyP: zone.yPercent + zone.hPercent / 2,
        type: zone.signatureType,
      });
      setPendingZones((prev) => prev.filter((z) => z.id !== zone.id));
    } else {
      setSignatureType(zone.signatureType);
      setSignatureLibraryOpen(true);
      showAlert('Chọn chữ ký', 'Vui lòng chọn chữ ký từ danh sách để điền vào vùng ký này.', 'info');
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
        // MISA flow: Fetch certificates first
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
          setMisaCerts(certs);
          setShowMisaLoginInputs(false);
          setMisaCertPickerVisible(true);
        } catch (err: any) {
          setSigningStatus({ visible: false, phase: 'loading', message: '' });
          setMisaCerts([]);
          setShowMisaLoginInputs(true);
          setMisaCertPickerVisible(true);
        }
        return;
      }

      const res = await signatureService.initSigning(docId, selectedProvider);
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
      showAlert('Đã mở ứng dụng ký', 'Sau khi ký trên ứng dụng CA, quay lại E-Office và bấm Hoàn thành để xác nhận.', 'success');
    } catch (e: any) {
      setSigningStatus({ visible: false, phase: 'loading', message: '' });
      showAlert('Lỗi ký CA', e?.response?.data?.message ?? 'Không thể mở luồng ký số CA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMisaCertSelect = async (cert: any) => {
    setMisaCertPickerVisible(false);
    if (!docId) return;
    setBusy(true);
    try {
      setSigningStatus({ visible: true, phase: 'loading', message: 'Đang khởi tạo giao dịch ký...' });
      const data = await signatureService.initiateMisaSigning(
        docId,
        cert.certificateId,
        misaCredentials.userName || undefined,
        misaCredentials.password || undefined
      );
      
      const { transactionId, accessToken } = data;
      setMisaSigningStatus({
        visible: true,
        txId: transactionId,
        accessToken,
        status: 'pending',
        message: 'Vui lòng mở ứng dụng MISA eSign trên điện thoại để ký văn bản.'
      });

      // Start polling
      startMisaPolling(transactionId, accessToken);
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

  const uploadSampleSignature = async () => {
    setBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const f = picked.assets[0];
      const lowerName = (f.name ?? '').toLowerCase();
      const mime = (f.mimeType ?? '').toLowerCase();
      const validByMime = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mime);
      const validByExt = ['.png', '.jpg', '.jpeg', '.webp'].some((ext) => lowerName.endsWith(ext));
      if (!validByMime && !validByExt) {
        showAlert('Định dạng chưa hỗ trợ', 'Vui lòng chọn ảnh chữ ký .jpg, .jpeg, .png hoặc .webp', 'error');
        return;
      }
      await signatureService.uploadSignature({
        uri: f.uri,
        name: f.name ?? 'sample-signature.png',
        type: mime || (lowerName.endsWith('.webp') ? 'image/webp' : 'image/png'),
      });
      const abs = f.uri;
      setSelectedSignatureUri(abs);
      setSelectedSignatureKey(`local:${f.name ?? 'signature'}`);
      addOrSelectSignatureOnPage(abs, `local:${f.name ?? 'signature'}`);
      showAlert('Thành công', `Đã thêm chữ ký mẫu để test (${signatureType === 'INITIAL' ? 'Ký nháy' : 'Ký nội bộ'}).`, 'success');
      await loadSignData();
    } catch {
      showAlert('Lỗi', 'Không thể tải chữ ký mẫu từ thư viện.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const completeSigning = async () => {
    if (!docId || !attId) return;
    const hasConfirmedOnFile = sigStats.confirmed || confirmedSignatures.length > 0;
    if (!selectedSignatureUri && placedSignatures.length === 0 && !hasConfirmedOnFile) {
      showAlert('Chưa có chữ ký', 'Bạn chưa có chữ ký để đặt. Vui lòng thêm chữ ký mẫu hoặc ký bằng CA trước.', 'error');
      return;
    }
    const selectedForAttachment = placedSignatures;
    if (selectedForAttachment.length === 0 || pdfRenderFrame.width <= 0 || pdfRenderFrame.height <= 0) {
      if (hasConfirmedOnFile) {
        showAlert('Đã xác nhận', 'Tệp này đã có chữ ký xác nhận. Không cần ký lại.', 'success');
        setTimeout(() => router.back(), 250);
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
      <ScrollView
        style={s.pdfWrap}
        contentContainerStyle={{ alignItems: 'center', paddingVertical: 20 }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setPdfSize({ width, height });
        }}
      >
        <ScrollView horizontal contentContainerStyle={{ alignItems: 'center' }}>
          <View style={{ gap: 20 }}>
            {Array.from({ length: 1 }).map((_, i) => {
              const pageNum = currentPage;
              return (
                <View 
                  key={`page-${pageNum}`} 
                  style={{ 
                    width: pdfRenderFrame.width, 
                    height: pdfRenderFrame.height, 
                    position: 'relative',
                    backgroundColor: '#fff',
                    elevation: 4,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.1,
                    shadowRadius: 8
                  }}
                >
                  <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
                    <Pdf
                      key={`${pdfUri}-${pageNum}`}
                      trustAllCerts={false}
                      source={{ uri: pdfUri, cache: false, headers: pdfHeaders }}
                      style={{ width: '100%', height: '100%' }}
                      page={pageNum}
                      singlePage={true}
                      fitPolicy={0}
                      scale={1.0}
                      onLoadComplete={(pages) => {
                        setLoading(false);
                        setError(null);
                        if (pages) setTotalPages(Number(pages));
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
                              setCurrentPage(pageNum);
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
                            setCurrentPage(pageNum);
                            handleTapZone(z);
                          }}
                        >
                          <Ionicons name="pencil" size={12} color="#3b82f6" />
                          <Text style={s.pendingZoneText}>Ấn để ký</Text>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </ScrollView>







      {isSignMode && (
        <View style={[s.signPanel, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <Text style={[s.signTitle, { color: colors.textPrimary }]}>Trạng thái ký tệp</Text>
          <Text style={[s.signSub, { color: colors.textSecondary }]}>
            {sigStats.total} chữ ký • {sigStats.confirmed ? 'Đã xác nhận' : 'Chờ xét duyệt'}
          </Text>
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
                onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[s.pageTextTiny, { color: colors.textPrimary }]}>{currentPage}/{totalPages || 1}</Text>
              <TouchableOpacity 
                disabled={currentPage >= totalPages}
                style={[s.toolbarBtn, currentPage >= totalPages && { opacity: 0.3 }]} 
                onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.btnRow}>
            <TouchableOpacity style={[s.btn, { backgroundColor: colors.primary }, busy && s.btnDisabled]} onPress={uploadSampleSignature} disabled={busy}>
              <Ionicons name="images-outline" size={16} color="#fff" />
              <Text style={s.btnText}>{mySignature ? 'Đổi chữ ký mẫu' : 'Thêm chữ ký mẫu'}</Text>
            </TouchableOpacity>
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
          <Text style={[s.placeHint, { color: colors.textSecondary }]}>Chạm vào chữ ký để chọn, sau đó kéo thả trực tiếp trên PDF.</Text>
          <TouchableOpacity style={[s.completeBtn, busy && s.btnDisabled]} onPress={completeSigning} disabled={busy}>
            <Text style={s.completeBtnText}>Hoàn thành</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.signatureListBtn, { backgroundColor: colors.bg, borderColor: colors.border }]} onPress={() => setSignatureLibraryOpen(true)}>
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
                  setProviderPickerOpen(false);
                  await confirmOpenCAApp();
                }}
              >
                <Text style={[s.confirmBtnText, { color: '#fff', fontWeight: '700' }]}>Xác nhận ký</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={signatureLibraryOpen} transparent animationType="fade" onRequestClose={() => setSignatureLibraryOpen(false)}>
         <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 500 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 }}>
              <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Chữ ký cá nhân</Text>
              <TouchableOpacity onPress={() => setSignatureLibraryOpen(false)}>
                <Ionicons name="close-outline" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.signatureGrid}>
              <TouchableOpacity 
                style={[s.addSignatureCard, { backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff', borderColor: isDark ? colors.primary : '#dbeafe' }]} 
                onPress={() => { 
                  setSignatureLibraryOpen(false); 
                  if (providers.length === 0) loadProviders();
                  setProviderPickerOpen(true); 
                }}
              >
                <Ionicons name="add-circle-outline" size={32} color={colors.primary} />
                <Text style={[s.addSignatureText, { color: colors.primary }]}>Thêm chữ ký</Text>
              </TouchableOpacity>
              {signatureOptions.map((opt) => (
                <TouchableOpacity
                  key={opt.key}
                  style={[s.signatureCard, { backgroundColor: colors.bg, borderColor: colors.border }, selectedSignatureKey === opt.key ? { borderColor: colors.primary, borderWidth: 2, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' } : null]}
                  onPress={() => {
                    setSelectedSignatureUri(opt.uri);
                    setSelectedSignatureKey(opt.key);
                    addOrSelectSignatureOnPage(opt.uri, opt.key);
                    setSignatureLibraryOpen(false);
                  }}
                >
                  <Image source={{ uri: opt.uri }} style={s.signatureThumb} resizeMode="contain" />
                </TouchableOpacity>
              ))}
            </ScrollView>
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
              <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Chọn chứng thư MISA</Text>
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
                         setMisaCerts(res || []);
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
              {misaCerts.map((cert) => (
                <TouchableOpacity 
                  key={cert.certificateId} 
                  style={[s.certItem, { borderColor: colors.border }]}
                  onPress={() => handleMisaCertSelect(cert)}
                >
                  <View style={s.certIcon}>
                    <Ionicons name="ribbon-outline" size={24} color={colors.primary} />
                  </View>
                  <View style={s.certInfo}>
                    <Text style={[s.certSubject, { color: colors.textPrimary }]}>{cert.subjectName || 'Chưa rõ tên'}</Text>
                    <Text style={[s.certIssuer, { color: colors.textSecondary }]}>{cert.issuerName}</Text>
                    <Text style={[s.certExpiry, { color: colors.textSecondary }]}>Hết hạn: {cert.validTo ? new Date(cert.validTo).toLocaleDateString('vi-VN') : 'N/A'}</Text>
                  </View>
                </TouchableOpacity>
              ))}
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
              <TouchableOpacity 
                style={[s.cancelButton, { marginTop: 20, width: '100%' }]} 
                onPress={() => {
                  stopMisaPolling();
                  setMisaSigningStatus(prev => ({ ...prev, visible: false }));
                }}
              >
                <Text style={[s.cancelText, { color: colors.error }]}>Hủy giao dịch</Text>
              </TouchableOpacity>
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
  signatureCard: { width: 110, height: 80, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  signatureThumb: { width: 96, height: 44 },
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
