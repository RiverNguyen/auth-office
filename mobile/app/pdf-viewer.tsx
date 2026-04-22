import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
  const pdfUri = useMemo(() => (typeof uri === 'string' ? decodeURIComponent(uri) : ''), [uri]);
  const pdfName = typeof name === 'string' ? decodeURIComponent(name) : 'Tệp PDF';
  const docId = Number(documentId ?? 0);
  const attId = Number(attachmentId ?? 0);
  const isSignMode = signMode === '1';
  const isInitialMode = initialMode === '1';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mySignature, setMySignature] = useState<any>(null);
  const [mySignatureUri, setMySignatureUri] = useState<string>('');
  const [sigStats, setSigStats] = useState<{ total: number; confirmed: boolean }>({ total: 0, confirmed: false });
  const [providers, setProviders] = useState<SigningProviderItem[]>([]);
  const [providerPickerOpen, setProviderPickerOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string>('');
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
  // Controlled zoom: chỉ zoom bằng nút +/− để tránh loop onScaleChanged gây giật/lag
  // và tránh native pan/crop khi pinch khiến tọa độ % bị lệch.
  const [pdfScale, setPdfScale] = useState(1.5);
  const [placedSignatures, setPlacedSignatures] = useState<PlacedSignature[]>([]);
  const [confirmedSignatures, setConfirmedSignatures] = useState<
    Array<{ id: number; page: number; xPercent: number; yPercent: number; wPercent: number; hPercent: number; signatureType: 'INTERNAL' | 'INITIAL'; isCurrentUser: boolean }>
  >([]);
  const pdfRenderFrame = useMemo(() => {
    const frame = { x: 0, y: 0, width: pdfSize.width, height: pdfSize.height };
    if (!pdfSize.width || !pdfSize.height || !pageSize.width || !pageSize.height) return frame;
    // Luôn tính theo "contain" (fit cả 2 chiều) để khớp với backend (x/yPercent theo toàn trang).
    // react-native-pdf đôi khi không giữ đúng fitPolicy=0 trên Android (đặc biệt PDF 1 trang),
    // dẫn tới khung tính toán sai và chữ ký bị lệch khi dán vào file PDF.
    const pageRatio = pageSize.width / Math.max(0.0001, pageSize.height);
    // contain: chọn kích thước render sao cho trang nằm gọn trong container (không crop)
    let baseRenderWidth = pdfSize.width;
    let baseRenderHeight = baseRenderWidth / Math.max(0.0001, pageRatio);
    if (baseRenderHeight > pdfSize.height) {
      baseRenderHeight = pdfSize.height;
      baseRenderWidth = baseRenderHeight * pageRatio;
    }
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
    [activeSignatureOnPage, currentPage, pdfRenderFrame.height, pdfRenderFrame.width, pdfRenderFrame.x, pdfRenderFrame.y, selectedPlacementId],
  );

  const loadSignData = async () => {
    if (!isSignMode || !docId || !attId) return;
    await loadApiBaseFromStorage();
    const apiBase = getCachedEffectiveApiBaseUrl();
    try {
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
    } catch {
      // keep defaults
    }
  };

  useEffect(() => {
    loadSignData();
  }, [docId, attId, isSignMode]);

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

  const addOrSelectSignatureOnPage = (uri: string, key: string) => {
    // Default position: center of the visible page
    const cxP = 0.5;
    const cyP = 0.5;

    setPlacedSignatures((prev) => {
      let existing = -1;
      if (signatureType === 'INTERNAL') {
        existing = prev.findIndex((x) => x.key === key && x.type === 'INTERNAL');
      } else {
        existing = prev.findIndex((x) => x.key === key && x.type === 'INITIAL' && x.page === currentPage);
      }
      if (existing >= 0) {
        const next = [...prev];
        const old = next[existing];
        next[existing] = { ...old, page: currentPage, cxP, cyP, scale: signatureScale };
        setSelectedPlacementId(old.id);
        return next;
      }
      const id = `sig-${Date.now()}`;
      setSelectedPlacementId(id);
      return [
        ...prev,
        { id, key, uri, page: currentPage, cxP, cyP, scale: signatureScale, type: signatureType },
      ];
    });
  };

  useEffect(() => {
    if (!selectedPlacementId) return;
    setPlacedSignatures((prev) =>
      prev.map((sig) => {
        if (sig.id !== selectedPlacementId) return sig;
        const newScale = signatureScale;
        if (!pdfRenderFrame.width || !pdfRenderFrame.height) return { ...sig, scale: newScale };
        const base = sig.type === 'INITIAL' ? { w: 76, h: 32 } : { w: 116, h: 44 };
        const frameW = Math.max(1, pdfRenderFrame.width);
        const frameH = Math.max(1, pdfRenderFrame.height);
        const widthP = (base.w * newScale * pdfScale) / frameW;
        const heightP = (base.h * newScale * pdfScale) / frameH;
        const halfW = widthP / 2;
        const halfH = heightP / 2;
        const cxP = Math.max(halfW, Math.min(1 - halfW, sig.cxP ?? 0.5));
        const cyP = Math.max(halfH, Math.min(1 - halfH, sig.cyP ?? 0.5));
        return { ...sig, cxP, cyP, scale: newScale };
      }),
    );
  }, [selectedPlacementId, signatureScale, pdfScale, pdfRenderFrame.width, pdfRenderFrame.height]);

  const confirmOpenCAApp = async () => {
    if (!docId) return;
    if (!selectedProvider) return;
    setBusy(true);
    try {
      if (!providers.length) {
        showAlert('Chưa cấu hình', 'Admin chưa cấu hình nhà cung cấp ký số cho mobile.');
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
      showAlert('Lỗi ký CA', e?.response?.data?.message ?? 'Không thể mở luồng ký số CA.', 'error');
    } finally {
      setBusy(false);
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
      <View
        style={s.pdfWrap}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setPdfSize({ width, height });
        }}
      >
        <Pdf
          key={`${pdfUri}|${pdfHeaders.Authorization ?? ''}|${pdfHeaders['X-Branch-Id'] ?? ''}`}
          trustAllCerts={false}
          source={{ uri: pdfUri, cache: false, headers: pdfHeaders }}
          style={[s.pdf, { backgroundColor: isDark ? '#1a1a1a' : '#fff' }]}
          page={currentPage}
          fitPolicy={2}
          scale={pdfScale}
          // Khoá pinch-to-zoom để tránh native pan/crop làm lệch tọa độ chữ ký.
          // Zoom sẽ được điều khiển bằng state `pdfScale`.
          minScale={pdfScale}
          maxScale={pdfScale}
          onLoadComplete={(pages, _path, size) => {
            setLoading(false);
            setError(null);
            setTotalPages(Number(pages ?? 0));
            const w = Number((size as any)?.width ?? 0);
            const h = Number((size as any)?.height ?? 0);
            if (w > 0 && h > 0) {
              setPageSize({ width: w, height: h });
            }
          }}
          onPageChanged={(page) => setCurrentPage(page)}
          onError={(e: any) => {
            setLoading(false);
            const status = e?.status ?? e?.response?.status ?? e?.code;
            const msg = e?.message ?? e?.toString?.() ?? String(e);
            const normalized = String(msg).toLowerCase();
            console.error('[PdfViewer] Failed to load PDF', {
              pdfUri,
              hasAuthHeader: Boolean(pdfHeaders.Authorization),
              hasBranchHeader: Boolean(pdfHeaders['X-Branch-Id']),
              status,
              msg,
            });
            // "File not in PDF format" usually means the URL returned HTML/JSON (auth error, 404, wrong host)
            if (normalized.includes('not in pdf format') || normalized.includes('corrupted')) {
              setError(`Không thể mở PDF: File không đúng định dạng hoặc đã bị hỏng. Vui lòng kiểm tra kết nối máy chủ hoặc thử tải lại.`);
            } else {
              setError(`Không thể mở PDF${status ? ` (status: ${String(status)})` : ''}: ${String(msg)}`);
            }
          }}
        />
        {placedSignatures
          .filter((sig) => sig.page === currentPage)
          .map((sig) => {
            const base = sig.type === 'INITIAL' ? { w: 76, h: 32 } : { w: 116, h: 44 };
            // Scale signature box with PDF zoom to keep relative size consistent.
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
                    left: pdfRenderFrame.x + (sig.cxP * pdfRenderFrame.width - width / 2),
                    top: pdfRenderFrame.y + (sig.cyP * pdfRenderFrame.height - height / 2),
                    width,
                    height,
                  },
                ]}
                {...(selected ? panResponder.panHandlers : {})}
              >
                <TouchableOpacity
                  activeOpacity={1}
                  delayPressIn={0}
                  onPressIn={() => setSelectedPlacementId(sig.id)}
                  style={{ width: '100%', height: '100%' }}
                >
                  <Image source={{ uri: sig.uri }} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
                </TouchableOpacity>
              </View>
            );
          })}
        {confirmedSignatures
          .filter((sig) => sig.page === currentPage)
          .map((sig) => {
            const width = Math.max(44, sig.wPercent * pdfRenderFrame.width);
            const height = Math.max(24, sig.hPercent * pdfRenderFrame.height);
            const x = Math.max(
              pdfRenderFrame.x,
              Math.min(
                Math.max(pdfRenderFrame.x, pdfRenderFrame.x + pdfRenderFrame.width - width),
                pdfRenderFrame.x + sig.xPercent * pdfRenderFrame.width,
              ),
            );
            const y = Math.max(
              pdfRenderFrame.y,
              Math.min(
                Math.max(pdfRenderFrame.y, pdfRenderFrame.y + pdfRenderFrame.height - height),
                pdfRenderFrame.y + sig.yPercent * pdfRenderFrame.height,
              ),
            );
            const confirmedUri = sig.isCurrentUser ? (mySignatureUri || selectedSignatureUri) : '';
            if (confirmedUri) {
              return (
                <Image key={`confirmed-${sig.id}`} source={{ uri: confirmedUri }} style={[s.confirmedMark, { left: x, top: y, width, height }]} resizeMode="contain" />
              );
            }
            return (
              <View key={`confirmed-${sig.id}`} style={[s.confirmedMark, s.confirmedPlaceholder, { left: x, top: y, width, height }]}>
                <Text style={s.confirmedPlaceholderText}>Đã ký</Text>
              </View>
            );
          })}
      </View>

      {/* Floating Toolbar for View Mode (Zoom & Pagination) */}
      <View style={[s.floatingToolbar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.zoomRowShort}>
          <TouchableOpacity style={s.toolbarBtn} onPress={() => setPdfScale((v) => Math.max(1, Number((v - 0.25).toFixed(2))))}>
            <Ionicons name="remove" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[s.zoomTextTiny, { color: colors.textPrimary }]}>{Math.round(pdfScale * 100)}%</Text>
          <TouchableOpacity style={s.toolbarBtn} onPress={() => setPdfScale((v) => Math.min(4, Number((v + 0.25).toFixed(2))))}>
            <Ionicons name="add" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <View style={[s.divider, { backgroundColor: colors.border }]} />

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
          <View style={s.scaleRow}>
            <TouchableOpacity style={[s.scaleBtn, { backgroundColor: colors.bg, borderColor: colors.border }]} onPress={() => setSignatureScale((v) => Math.max(0.6, Number((v - 0.1).toFixed(2))))}>
              <Ionicons name="remove" size={16} color={colors.textPrimary} />
            </TouchableOpacity>
            <Text style={[s.scaleText, { color: colors.textSecondary }]}>Kích thước: {Math.round(signatureScale * 100)}%</Text>
            <TouchableOpacity style={[s.scaleBtn, { backgroundColor: colors.bg, borderColor: colors.border }]} onPress={() => setSignatureScale((v) => Math.min(1.8, Number((v + 0.1).toFixed(2))))}>
              <Ionicons name="add" size={16} color={colors.textPrimary} />
            </TouchableOpacity>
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
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Danh sách chữ ký</Text>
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
  pdfWrap: { flex: 1 },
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
  zoomRowShort: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  zoomTextTiny: { fontSize: 12, fontWeight: '700', minWidth: 36, textAlign: 'center' },
  pageRowShort: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pageTextTiny: { fontSize: 12, fontWeight: '700', minWidth: 40, textAlign: 'center' },
  toolbarBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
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
});
