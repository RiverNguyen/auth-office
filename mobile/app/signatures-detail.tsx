import React, { useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, RefreshControl } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import documentService, { Document } from '../src/services/documentService';
import signatureService, { type SigningProviderItem } from '../src/services/signatureService';
import { useAuth } from '../src/state/AuthContext';
import { useTheme } from '../src/state/ThemeContext';
import AppAlertModal from '../src/components/AppAlertModal';
import apiClient, { getCachedEffectiveApiBaseUrl } from '../src/services/apiClient';
import { hapticError, hapticSuccess } from '../src/utils/feedback';
import * as SecureStore from 'expo-secure-store';
import { normalizeMisaCertificate } from '../src/utils/misaCertificate';
import { openMisaEsignApp } from '../src/utils/misaAppLink';
import MainBottomTabs from '../src/components/MainBottomTabs';
import { LightColors, DarkColors, Radius, Spacing, STATUS_CONFIG, URGENCY_CONFIG, Colors } from '../src/theme';
import userService, { BackendUser } from '../src/services/userService';
import aiService from '../src/services/aiService';
import AISummaryModal from '../src/components/AISummaryModal';

const toAbsFileUrl = (raw?: string) => {
  const base = getCachedEffectiveApiBaseUrl();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return encodeURI(raw);
  if (raw.startsWith('/')) return encodeURI(`${base}${raw}`);
  return encodeURI(`${base}/${raw}`);
};

export default function SignatureDetailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { id, from } = useLocalSearchParams<{ id?: string | string[]; from?: string | string[] }>();
  const docId = Number(Array.isArray(id) ? id[0] : id);
  const fromScreen = Array.isArray(from) ? from[0] : from;
  const goBack = () => {
    if (fromScreen === 'signatures') {
      router.replace('/(drawer)/signatures' as any);
      return;
    }
    if (fromScreen === 'notifications') {
      router.replace('/(drawer)/notifications' as any);
      return;
    }
    router.back();
  };
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<Document | null>(null);
  const [coords, setCoords] = useState<{
    attachments?: {
      id: number;
      fileName: string;
      isConfirmed: boolean;
      requiresSigning?: boolean;
      isSupporting?: boolean;
    }[];
    signatures?: any[];
    totalPdfCount?: number;
    requiredPdfCount?: number;
    signedByCurrentUser?: number;
    allSigned?: boolean;
  } | null>(null);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [delegateUserId, setDelegateUserId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    title: string;
    message: string;
    variant: 'error' | 'success' | 'info';
  }>({ visible: false, title: '', message: '', variant: 'info' });
  const [finalizeStatus, setFinalizeStatus] = useState<{
    visible: boolean;
    phase: 'loading' | 'success';
    message: string;
  }>({ visible: false, phase: 'loading', message: '' });
  const showAlert = (
    title: string,
    message: string,
    variant: 'error' | 'success' | 'info' = 'info',
  ) => setAlertState({ visible: true, title, message, variant });

  const [summaryVisible, setSummaryVisible] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [summaryChartData, setSummaryChartData] = useState<any[]>([]);

  const [misaLoginVisible, setMisaLoginVisible] = useState(false);
  const [misaOtpVisible, setMisaOtpVisible] = useState(false);
  const [misaOtpCode, setMisaOtpCode] = useState('');
  const [misaOtpUserName, setMisaOtpUserName] = useState('');
  const [misaOtpLoading, setMisaOtpLoading] = useState(false);
  const [misaOtpResendLoading, setMisaOtpResendLoading] = useState(false);
  const [misaCertVisible, setMisaCertVisible] = useState(false);
  const [misaCerts, setMisaCerts] = useState<any[]>([]);
  const [misaCredentials, setMisaCredentials] = useState({ userName: '', password: '' });
  const [misaAccessToken, setMisaAccessToken] = useState<string | null>(null);
  const [misaSigningStatus, setMisaSigningStatus] = useState<{
    visible: boolean;
    /** init = đang gọi API initiate; pending = chờ xác nhận trên app MISA */
    status: 'init' | 'pending' | 'success' | 'failed' | 'rejected' | 'expired';
    message: string;
    transactionId?: string;
    pollAccessToken?: string;
    documentId?: number;
  }>({ visible: false, status: 'init', message: '' });
  const misaPollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const misaPollingActiveRef = useRef(false);

  const [providers, setProviders] = useState<SigningProviderItem[]>([]);
  const [selectedProvider, setSelectedProvider] = useState('');
  const [providerSessionId, setProviderSessionId] = useState<string | null>(null);
  const [providerSessionStatus, setProviderSessionStatus] = useState<'pending' | 'success' | 'failed' | null>(null);
  const [providerRequireFinalizeSession, setProviderRequireFinalizeSession] = useState(false);
  const [startingProviderSigning, setStartingProviderSigning] = useState(false);
  const [userSignatureConfig, setUserSignatureConfig] = useState<{
    provider?: string;
    username?: string;
    hasPassword?: boolean;
  } | null>(null);
  const [selectedMisaCert, setSelectedMisaCert] = useState<any | null>(null);
  const [myMisaImages, setMyMisaImages] = useState<any[]>([]);
  const [selectedMisaSignatureId, setSelectedMisaSignatureId] = useState<string | null>(null);
  const [misaBootstrapDone, setMisaBootstrapDone] = useState(false);

  const handleSummarize = async () => {
    if (!docId) return;
    setSummaryVisible(true);
    setSummaryLoading(true);
    try {
      const res = await aiService.summarize(docId);
      setSummaryText(res.summary);
      setSummaryChartData(res.chartData || []);
    } catch {
      setSummaryText('Không thể tóm tắt nội dung văn bản này.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const load = async () => {
    if (!docId || Number.isNaN(docId)) {
      setDoc(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await documentService.getDocumentById(docId);
      const data = (res as any)?.data ?? res;
      setDoc(data ?? null);
      const c = await signatureService.getCoords(docId);
      setCoords(c ?? null);
    } catch {
      setDoc(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [docId]);

  useFocusEffect(
    React.useCallback(() => {
      load();
    }, [docId]),
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    if (docId && !Number.isNaN(docId)) {
      try {
        const res = await documentService.getDocumentById(docId);
        const data = (res as any)?.data ?? res;
        if (data) setDoc(data);
        const c = await signatureService.getCoords(docId);
        if (c) setCoords(c);
      } catch {}
    }
    setRefreshing(false);
  }, [docId]);

  useEffect(() => {
    if (!docId || Number.isNaN(docId)) return;
    const backgroundLoad = async () => {
      try {
        const res = await documentService.getDocumentById(docId);
        const data = (res as any)?.data ?? res;
        if (data) setDoc(data);
        const c = await signatureService.getCoords(docId);
        if (c) setCoords(c);
      } catch {}
    };
    const timer = setInterval(backgroundLoad, 5000);
    return () => clearInterval(timer);
  }, [docId]);

  useEffect(() => {
    userService.getUsers({ limit: 300 }).then((res) => setUsers(res.data ?? [])).catch(() => setUsers([]));
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      signatureService.getProviders(),
      apiClient.get('/api/v1/users/me/digital-signature-config').catch(() => null),
    ])
      .then(([payload, cfgRes]) => {
        if (!alive) return;
        const list = (payload?.providers ?? []).filter((p) => p.enabled);
        setProviders(list);
        const cfg = (cfgRes as any)?.data?.data ?? (cfgRes as any)?.data ?? null;
        if (cfg?.provider) {
          setUserSignatureConfig(cfg);
          setSelectedProvider(String(cfg.provider));
          if (cfg.username) {
            setMisaCredentials((prev) => ({ ...prev, userName: String(cfg.username) }));
          }
        } else if (payload?.defaultProvider) {
          setSelectedProvider(payload.defaultProvider);
        } else if (list.length > 0) {
          setSelectedProvider(list[0].code);
        }
      })
      .catch(() => {
        if (alive) setProviders([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!docId || Number.isNaN(docId) || userSignatureConfig?.provider !== 'MISA_ESIGN') return;
    let alive = true;
    (async () => {
      try {
        const images = await signatureService.listMyMisaSignatureImages();
        if (!alive) return;
        setMyMisaImages(Array.isArray(images) ? images : []);
        if (images?.length) {
          setSelectedMisaSignatureId((prev) => prev || String(images[0].id ?? ''));
        }
        let restoredCert: any = null;
        try {
          const saved = await SecureStore.getItemAsync(`misa_cert_doc_${docId}`);
          if (saved) restoredCert = JSON.parse(saved);
        } catch {
          // ignore
        }
        if (restoredCert) {
          setSelectedMisaCert(restoredCert);
        } else {
          const certs = await signatureService.getMisaCertificates(
            userSignatureConfig.username || undefined,
          );
          if (!alive) return;
          const normalized = (certs || []).map(normalizeMisaCertificate);
          if (normalized.length === 1) {
            setSelectedMisaCert(normalized[0]);
            await SecureStore.setItemAsync(`misa_cert_doc_${docId}`, JSON.stringify(normalized[0]));
          }
        }
      } catch {
        // ignore — user may need OTP once in profile
      } finally {
        if (alive) setMisaBootstrapDone(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [docId, userSignatureConfig?.provider, userSignatureConfig?.username]);

  useEffect(() => {
    let alive = true;
    signatureService
      .getActiveSigningSession()
      .then((session) => {
        if (!alive || !session?.id) return;
        setProviderSessionId(session.id);
        setProviderSessionStatus('success');
        setProviderRequireFinalizeSession(false);
        if (session.provider) setSelectedProvider(String(session.provider));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [docId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (misaSigningStatus.visible) {
        if (misaSigningStatus.status === 'init') {
          stopMisaPolling();
          setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
          return true;
        }
        showAlert('Đang chờ MISA', 'Hãy hoàn tất hoặc hủy giao dịch ký trên MISA eSign.');
        return true;
      }
      if (busy) {
        showAlert('Đang xử lý', 'Vui lòng chờ hoàn tất thao tác ký số.');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [busy, misaSigningStatus.visible, misaSigningStatus.status]);

  const formatApiError = (e: any, fallback: string) => {
    const server = e?.response?.data?.message;
    if (server) return String(server);
    const msg = String(e?.message ?? '');
    if (/network error/i.test(msg)) {
      return 'Không kết nối được máy chủ. Kiểm tra Wi‑Fi và địa chỉ API trong Cài đặt máy chủ.';
    }
    if (msg) return msg;
    return fallback;
  };

  const closeMisaSigningModal = () => {
    stopMisaPolling();
    misaPollingActiveRef.current = false;
    setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
  };

  useEffect(() => {
    return () => {
      if (misaPollingRef.current) {
        clearInterval(misaPollingRef.current);
        misaPollingRef.current = null;
      }
      misaPollingActiveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && misaPollingActiveRef.current) {
        setMisaSigningStatus((prev) =>
          prev.visible && prev.status === 'pending'
            ? {
                ...prev,
                message: 'Đã quay lại E-Office. Đang kiểm tra kết quả ký trên MISA…',
              }
            : prev,
        );
      }
    });
    return () => sub.remove();
  }, []);

  const pendingApproval = useMemo(() => {
    const list = doc?.DocApprovals ?? [];
    const currentUserId = Number(user?.id ?? 0);
    return list.find((a: any) => a.status === 'waiting' && a.approverId === currentUserId);
  }, [doc, user?.id]);

  const currentStep = useMemo(() => {
    const steps = doc?.Workflow?.WorkflowSteps ?? [];
    if (!pendingApproval) return null;
    return steps.find((s: any) => s.id === pendingApproval.stepId) ?? null;
  }, [doc, pendingApproval]);

  const allowDelegate = Boolean(
    pendingApproval &&
    pendingApproval.action !== 'delegate_confirm' &&
    ['approve', 'sign', 'review', 'initial_sign'].includes(currentStep?.actionType ?? ''),
  );
  const allowReject = Boolean(
    pendingApproval &&
    pendingApproval.action !== 'delegate_confirm' &&
    currentStep?.sendBackToStep,
  );
  const delegateCandidates = users.filter((u) =>
    u.id !== Number(user?.id ?? 0) &&
    (u as any).status === 'active' &&
    ['ROLE_MANAGER', 'ROLE_DIRECTOR'].includes((u.Role?.code ?? '').toUpperCase()),
  );

  const isInitialMode = currentStep?.actionType === 'initial_sign';

  const requiredPdf = coords?.requiredPdfCount ?? 0;
  const signedCount = coords?.signedByCurrentUser ?? 0;
  const allSigned = Boolean(
    coords?.allSigned ?? (requiredPdf === 0 || signedCount >= requiredPdf),
  );
  const providerSessionReadyForFinalize = Boolean(
    providerSessionId &&
      (!providerRequireFinalizeSession || providerSessionStatus === 'success'),
  );
  const canFinalizeDocument = Boolean(
    providerSessionReadyForFinalize || allSigned || requiredPdf === 0,
  );
  const isMisaProvider =
    selectedProvider === 'MISA_ESIGN' || userSignatureConfig?.provider === 'MISA_ESIGN';
  const nonMisaCaProvider =
    selectedProvider && selectedProvider !== 'MISA_ESIGN' ? selectedProvider : null;
  const showManualCaSection =
    Boolean(!isInitialMode && pendingApproval && providers.length > 0 && !userSignatureConfig?.provider);
  const providerLabel =
    providers.find((p) => p.code === selectedProvider)?.label ||
    providers.find((p) => p.code === selectedProvider)?.name ||
    selectedProvider;

  const handleStartProviderSigning = async () => {
    if (!doc || !selectedProvider) {
      showAlert('Chưa chọn NCC', 'Vui lòng chọn nhà cung cấp ký số.', 'info');
      return;
    }
    if (selectedProvider === 'MISA_ESIGN') {
      if (userSignatureConfig?.provider === 'MISA_ESIGN') {
        if (!selectedMisaCert) {
          try {
            const certs = await signatureService.getMisaCertificates(
              userSignatureConfig.username || misaCredentials.userName,
            );
            const normalized = (certs || []).map(normalizeMisaCertificate);
            if (normalized.length === 1) {
              setSelectedMisaCert(normalized[0]);
              await SecureStore.setItemAsync(`misa_cert_doc_${doc.id}`, JSON.stringify(normalized[0]));
            } else if (normalized.length > 1) {
              setMisaCerts(normalized);
              setMisaCertVisible(true);
              return;
            }
          } catch {
            // fall through to login
          }
        }
        if (selectedMisaCert && myMisaImages.length > 0) {
          showAlert(
            'Sẵn sàng ký MISA',
            'Đã dùng cấu hình từ Hồ sơ. Sau khi đặt chữ ký lên PDF, bấm «Xác nhận ký số» để mở app MISA xác nhận.',
            'success',
          );
          return;
        }
      }
      setMisaLoginVisible(true);
      return;
    }
    setStartingProviderSigning(true);
    try {
      const res = await signatureService.initSigning(doc.id, selectedProvider);
      if (res?.reusedSession && res?.sessionId) {
        setProviderSessionId(res.sessionId);
        setProviderSessionStatus('success');
        setProviderRequireFinalizeSession(false);
        showAlert(
          'Phiên ký trong ngày',
          'Đã xác nhận CA hôm nay. Các lần ký sau không cần mở lại phần mềm.',
          'success',
        );
        return;
      }
      if (!res?.signingUrl) {
        showAlert('Lỗi', 'Không nhận được URL ký số.', 'error');
        return;
      }
      setProviderSessionId(res.sessionId ?? null);
      setProviderRequireFinalizeSession(Boolean(res.requireFinalizeSession));
      setProviderSessionStatus(res.sessionStatus === 'success' ? 'success' : 'pending');
      const supported = await Linking.canOpenURL(res.signingUrl);
      if (!supported) {
        showAlert('Thiếu ứng dụng', `Vui lòng cài ${providerLabel || 'ứng dụng CA'}.`, 'error');
        return;
      }
      await Linking.openURL(res.signingUrl);
      showAlert(
        'Đã mở app CA',
        res.requireFinalizeSession
          ? 'Sau khi ký trên app, bấm «Tôi đã ký xong» bên dưới rồi «Xác nhận ký số».'
          : 'Sau khi ký trên app, bấm «Xác nhận ký số». Lần sau trong ngày không cần mở app lại.',
        'success',
      );
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể mở luồng ký CA.', 'error');
    } finally {
      setStartingProviderSigning(false);
    }
  };

  const handleCompleteProviderSession = async () => {
    if (!providerSessionId) return;
    try {
      setBusy(true);
      await signatureService.completeSigningSession(providerSessionId);
      setProviderSessionStatus('success');
      setProviderRequireFinalizeSession(false);
      showAlert('Đã xác nhận phiên', 'Có thể bấm «Xác nhận ký số» để hoàn tất.', 'success');
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message ?? 'Xác nhận phiên ký thất bại.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const finalizeSign = async () => {
    if (!doc) return;
    if (!canFinalizeDocument) {
      await hapticError();
      showAlert('Chưa ký đủ', `Bạn cần ký đủ ${requiredPdf} file PDF cần ký trước khi xác nhận.`, 'error');
      return;
    }
    if (
      nonMisaCaProvider &&
      providerSessionId &&
      providerRequireFinalizeSession &&
      providerSessionStatus !== 'success'
    ) {
      showAlert(
        'Chưa xác nhận CA',
        'Vui lòng hoàn tất ký trên phần mềm CA và bấm «Tôi đã ký xong» trước.',
        'error',
      );
      return;
    }
    if (!pendingApproval) {
      showAlert('Đã xử lý', 'Văn bản này không còn bước ký chờ xử lý cho bạn.', 'info');
      goBack();
      return;
    }
    try {
      if (isMisaProvider && !isInitialMode) {
        await runMisaFinalizeFlow();
        return;
      }
      setBusy(true);
      setFinalizeStatus({ visible: true, phase: 'loading', message: isInitialMode ? 'Đang xác nhận ký nháy...' : 'Đang xác nhận ký số...' });
      if (nonMisaCaProvider && providerSessionId) {
        await signatureService.finalizeWithSession(doc.id, providerSessionId);
      } else {
        await signatureService.finalize(doc.id);
      }
      await hapticSuccess();
      setFinalizeStatus({ visible: true, phase: 'success', message: isInitialMode ? 'Ký nháy thành công' : 'Ký số thành công' });
      setTimeout(() => {
        setFinalizeStatus((prev) => ({ ...prev, visible: false }));
        goBack();
      }, 850);
    } catch (e: any) {
      const msg = String(e?.response?.data?.message ?? '');
      const normalized = msg.toLowerCase();
      if (normalized.includes('đã') || normalized.includes('không còn') || normalized.includes('no pending')) {
        await hapticSuccess();
        setFinalizeStatus({ visible: true, phase: 'success', message: isInitialMode ? 'Văn bản đã được xác nhận ký nháy' : 'Văn bản đã được xác nhận ký số' });
        setTimeout(() => {
          setFinalizeStatus((prev) => ({ ...prev, visible: false }));
          goBack();
        }, 850);
        return;
      }
      setFinalizeStatus((prev) => ({ ...prev, visible: false }));
      await hapticError();
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể hoàn tất thao tác.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const stopMisaPolling = () => {
    misaPollingActiveRef.current = false;
    if (misaPollingRef.current) {
      clearInterval(misaPollingRef.current);
      misaPollingRef.current = null;
    }
  };

  const handleOpenMisaApp = async () => {
    if (!doc?.id) return;
    const txId = misaSigningStatus.transactionId;
    const { opened } = await openMisaEsignApp(doc.id, txId);
    if (!opened) {
      showAlert(
        'Không mở được MISA eSign',
        'Vui lòng cài app MISA eSign trên điện thoại, hoặc mở thủ công app và duyệt giao dịch ký đang chờ.',
        'error',
      );
      return;
    }
    setMisaSigningStatus((prev) => ({
      ...prev,
      message: 'Đã chuyển sang MISA eSign. Xác nhận ký xong rồi quay lại E-Office.',
    }));
  };

  const startMisaPolling = (
    txId: string,
    accessToken: string,
    signatureImageBase64?: string,
  ) => {
    stopMisaPolling();
    misaPollingActiveRef.current = true;
    let attempts = 0;
    const maxAttempts = 60;
    misaPollingRef.current = setInterval(async () => {
      attempts += 1;
      if (attempts >= maxAttempts) {
        stopMisaPolling();
        setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
        showAlert('Hết thời gian', 'Giao dịch ký MISA đã hết thời gian chờ.', 'error');
        return;
      }
      try {
        const data = await signatureService.getMisaStatus(txId, accessToken);
        if (data.status === 'success') {
          stopMisaPolling();
          misaPollingActiveRef.current = false;
          const misaData = {
            certSerial: (data as any).certSerial || (data as any).serialNumber,
            certSubject: (data as any).certSubject || (data as any).subjectName,
            signatureHash: (data as any).signatureHash || (data as any).signature,
            transactionId: txId,
            accessToken,
            signatureImageBase64,
          };
          setMisaSigningStatus({ visible: true, status: 'success', message: 'Ký văn bản thành công!' });
          try {
            await signatureService.finalizeWithMisa(docId, misaData);
            await hapticSuccess();
            setTimeout(() => {
              setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
              goBack();
            }, 900);
          } catch (e: any) {
            setMisaSigningStatus((prev) => ({ ...prev, visible: false }));
            showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể hoàn tất ký số.', 'error');
          }
        } else if (['failed', 'rejected', 'expired'].includes(data.status)) {
          stopMisaPolling();
          setMisaSigningStatus({
            visible: true,
            status: data.status as 'failed' | 'rejected' | 'expired',
            message: `Ký thất bại: ${data.status}`,
          });
          setTimeout(() => setMisaSigningStatus((prev) => ({ ...prev, visible: false })), 1500);
        }
      } catch {
        // ignore and keep polling
      }
    }, 5000);
  };

  const runMisaFinalizeFlow = async () => {
    if (!doc) return;

    setMisaSigningStatus({
      visible: true,
      status: 'init',
      message: 'Đang khởi tạo giao dịch ký MISA…',
      documentId: doc.id,
    });

    let cert = selectedMisaCert;
    if (!cert) {
      try {
        const saved = await SecureStore.getItemAsync(`misa_cert_doc_${doc.id}`);
        if (saved) cert = JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    if (!cert) {
      try {
        const certs = await signatureService.getMisaCertificates(
          userSignatureConfig?.username || misaCredentials.userName,
        );
        const normalized = (certs || []).map(normalizeMisaCertificate);
        if (normalized.length === 1) {
          cert = normalized[0];
          setSelectedMisaCert(cert);
        } else if (normalized.length > 1) {
          closeMisaSigningModal();
          setMisaCerts(normalized);
          setMisaCertVisible(true);
          showAlert('Chọn chứng thư', 'Vui lòng chọn chứng thư số MISA rồi bấm xác nhận lại.', 'info');
          return;
        }
      } catch {
        // ignore
      }
    }
    const certId =
      cert?.keyAlias || cert?.certAlias || cert?.certKey || cert?.id;
    if (!certId) {
      closeMisaSigningModal();
      if (userSignatureConfig?.provider === 'MISA_ESIGN') {
        setMisaLoginVisible(true);
      }
      showAlert('Chưa có chứng thư', 'Chưa lấy được chứng thư MISA. Kiểm tra cấu hình ký số trong Hồ sơ.', 'error');
      return;
    }

    let images = myMisaImages;
    if (!images.length) {
      try {
        images = await signatureService.listMyMisaSignatureImages();
        setMyMisaImages(images);
      } catch {
        images = [];
      }
    }
    const selectedImage =
      images.find((img) => String(img.id) === String(selectedMisaSignatureId)) || images[0];
    if (!selectedImage?.imageBase64) {
      closeMisaSigningModal();
      showAlert(
        'Chưa có ảnh chữ ký',
        'Vào Hồ sơ → Cấu hình ký số → Ảnh chữ ký MISA eSign để tải ảnh từ app MISA.',
        'error',
      );
      return;
    }

    try {
      const res = await signatureService.initiateMisaSigning(
        doc.id,
        String(certId),
        userSignatureConfig?.username || misaCredentials.userName || undefined,
        undefined,
        undefined,
        selectedImage.imageBase64,
      );
      const transactionId = res?.transactionId;
      const accessToken = res?.accessToken || misaAccessToken || '';
      if (!transactionId) {
        throw new Error('Không nhận được transactionId từ MISA.');
      }
      setMisaSigningStatus({
        visible: true,
        status: 'pending',
        message: 'Bấm «Mở MISA eSign» để xác nhận ký. Sau khi ký xong, quay lại E-Office.',
        transactionId: String(transactionId),
        pollAccessToken: accessToken,
        documentId: doc.id,
      });
      startMisaPolling(String(transactionId), accessToken, selectedImage.imageBase64);
    } catch (e: any) {
      closeMisaSigningModal();
      showAlert('Lỗi', formatApiError(e, 'Không thể khởi tạo giao dịch MISA.'), 'error');
    }
  };

  const handleMisaLogin = async () => {
    if (!misaCredentials.userName) {
      showAlert('Thiếu thông tin', 'Vui lòng nhập MISA ID', 'error');
      return;
    }
    try {
      setBusy(true);
      const res = await signatureService.misaLogin(misaCredentials.userName, misaCredentials.password);
      if (res?.requiresOtp) {
        setMisaOtpUserName(res.userName || misaCredentials.userName);
        setMisaOtpCode('');
        setMisaLoginVisible(false);
        setMisaOtpVisible(true);
        return;
      }
      const accessToken = res?.accessToken;
      if (!accessToken) {
        showAlert('Lỗi', 'Không lấy được access token từ MISA.', 'error');
        return;
      }
      setMisaAccessToken(accessToken);
      const certs = await signatureService.getMisaCertificatesWithToken(accessToken);
      setMisaCerts(certs || []);
      setMisaLoginVisible(false);
      setMisaCertVisible(true);
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể đăng nhập MISA.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMisaOtpVerify = async () => {
    if (!misaOtpUserName) {
      showAlert('Thiếu thông tin', 'Thiếu MISA ID để xác thực OTP.', 'error');
      return;
    }
    if (misaOtpCode.length !== 6) {
      showAlert('Thiếu OTP', 'Vui lòng nhập mã OTP 6 chữ số.', 'error');
      return;
    }
    try {
      setMisaOtpLoading(true);
      const res = await signatureService.misaVerifyOtp(misaOtpUserName, misaOtpCode);
      const accessToken = res?.accessToken;
      if (!accessToken) {
        showAlert('Lỗi', 'Xác thực OTP thành công nhưng không có access token.', 'error');
        return;
      }
      setMisaAccessToken(accessToken);
      const certs = await signatureService.getMisaCertificatesWithToken(accessToken);
      setMisaCerts(certs || []);
      setMisaOtpVisible(false);
      setMisaCertVisible(true);
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message ?? 'Xác thực OTP thất bại.', 'error');
    } finally {
      setMisaOtpLoading(false);
    }
  };

  const handleMisaOtpResend = async () => {
    if (!misaOtpUserName) return;
    try {
      setMisaOtpResendLoading(true);
      await signatureService.misaResendOtp(misaOtpUserName);
      showAlert('Thành công', 'Đã gửi lại OTP qua SMS.', 'success');
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không gửi lại được OTP.', 'error');
    } finally {
      setMisaOtpResendLoading(false);
    }
  };

  const handleMisaInitiate = async (certId: string) => {
    if (!docId) return;
    setMisaCertVisible(false);
    setMisaSigningStatus({
      visible: true,
      status: 'init',
      message: 'Đang khởi tạo giao dịch ký MISA…',
      documentId: docId,
    });
    try {
      const picked = misaCerts.find(
        (c) => String(c.keyAlias || c.certAlias || c.certKey || c.id) === String(certId),
      );
      if (picked) {
        const normalized = normalizeMisaCertificate(picked);
        setSelectedMisaCert(normalized);
        await SecureStore.setItemAsync(`misa_cert_doc_${docId}`, JSON.stringify(normalized));
      }
      const images = myMisaImages.length
        ? myMisaImages
        : await signatureService.listMyMisaSignatureImages();
      const selectedImage =
        images.find((img: { id?: string | number }) => String(img.id) === String(selectedMisaSignatureId)) ||
        images[0];
      const res = await signatureService.initiateMisaSigning(
        docId,
        certId,
        misaCredentials.userName || userSignatureConfig?.username,
        undefined,
        misaAccessToken || undefined,
        selectedImage?.imageBase64,
        coords?.attachments?.find((a) => a.requiresSigning === true)?.id ??
          coords?.attachments?.find((a) => a.isSupporting !== true)?.id ??
          coords?.attachments?.[0]?.id,
      );
      const transactionId = res?.transactionId;
      const accessToken = res?.accessToken || misaAccessToken || '';
      if (!transactionId) {
        throw new Error('Không nhận được transactionId từ MISA.');
      }
      setMisaSigningStatus({
        visible: true,
        status: 'pending',
        message: 'Bấm «Mở MISA eSign» để xác nhận ký. Sau khi ký xong, quay lại E-Office.',
        transactionId: String(transactionId),
        pollAccessToken: accessToken,
        documentId: docId,
      });
      startMisaPolling(String(transactionId), accessToken, selectedImage?.imageBase64);
    } catch (e: any) {
      closeMisaSigningModal();
      showAlert('Lỗi', formatApiError(e, 'Không thể khởi tạo giao dịch MISA.'), 'error');
    }
  };

  const handleDelegate = async () => {
    if (!doc || !delegateUserId) return;
    try {
      setBusy(true);
      await documentService.delegateDoc(doc.id, delegateUserId);
      await hapticSuccess();
      setDelegateOpen(false);
      setDelegateUserId(null);
      showAlert('Thành công', 'Đã chuyển ký hộ theo cấu hình luồng ký.', 'success');
      load();
    } catch (e: any) {
      await hapticError();
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể chuyển ký hộ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!doc) return;
    const reason = rejectReason.trim();
    if (!reason) {
      showAlert('Thiếu thông tin', 'Vui lòng nhập lý do từ chối.', 'error');
      return;
    }
    try {
      setBusy(true);
      await documentService.sendBackDoc(doc.id, { comment: reason });
      await hapticSuccess();
      setRejectOpen(false);
      setRejectReason('');
      showAlert('Thành công', 'Đã từ chối và gửi lại theo cấu hình luồng ký.', 'success');
      load();
    } catch (e: any) {
      await hapticError();
      showAlert('Lỗi', e?.response?.data?.message ?? 'Không thể từ chối văn bản.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const s = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: Spacing.lg, paddingTop: 18, paddingBottom: 32 },
    topNavRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 9, borderRadius: Radius.md, borderWidth: 1 },
    backBtnText: { fontSize: 13, fontWeight: '700' },
    aiBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.md },
    aiBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    empty: { fontSize: 14 },
    card: { borderRadius: Radius.lg, borderWidth: 1, padding: Spacing.lg },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    number: { color: colors.primary, fontSize: 16, fontWeight: '800' },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
    badgeText: { fontSize: 11, fontWeight: '700' },
    title: { marginTop: 10, fontSize: 16, color: colors.textPrimary, fontWeight: '700' },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    countText: { fontSize: 13, color: colors.primary, fontWeight: '700' },
    meta: { marginTop: 12, gap: 5 },
    metaText: { fontSize: 13, color: colors.textSecondary },
    urgency: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full, marginTop: 4 },
    urgencyText: { fontSize: 11, fontWeight: '700' },
    actionWrap: { marginTop: 14, gap: 10 },
    fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
    fileName: { fontSize: 13, fontWeight: '600' },
    fileSub: { fontSize: 12, marginTop: 2 },
    delegateBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: Radius.md, paddingVertical: 11 },
    rejectBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: Radius.md, paddingVertical: 11 },
    finalBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#8b5cf6', borderRadius: Radius.md, paddingVertical: 11 },
    btnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
    note: { marginTop: 12, fontSize: 13 },
    inlineViewSignBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 6, marginRight: 6 },
    inlineViewSignText: { fontWeight: '700', fontSize: 13 },
    metaList: { gap: 10, marginTop: 12 },
    metaItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    metaLabel: { fontSize: 13 },
    metaValue: { fontSize: 13, fontWeight: '700' },
    urgencyBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalCard: { borderRadius: Radius.lg, padding: 14 },
    modalTitle: { fontSize: 16, fontWeight: '800' },
    modalActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
    modalBtn: { flex: 1, borderRadius: Radius.md, paddingVertical: 11, alignItems: 'center' },
    modalBtnText: { fontSize: 13, fontWeight: '700' },
    userRow: { borderWidth: 1, borderRadius: Radius.md, padding: 10, marginBottom: 8 },
    userText: { fontSize: 13, fontWeight: '700' },
    userSub: { marginTop: 2, fontSize: 11 },
    rejectInput: { marginTop: 10, borderWidth: 1, borderRadius: Radius.md, minHeight: 90, paddingHorizontal: 10, paddingVertical: 8, textAlignVertical: 'top' },
    providerChip: { borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8 },
    providerChipText: { fontSize: 12, fontWeight: '700' },
    caOpenBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: Radius.md, paddingVertical: 11 },
  });

  if (loading) {
    return (
      <View style={[s.center, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!doc) {
    return (
      <View style={[s.center, { backgroundColor: colors.bg }]}>
        <Text style={[s.empty, { color: colors.textSecondary }]}>Không tìm thấy văn bản chờ ký duyệt</Text>
      </View>
    );
  }

  const status = STATUS_CONFIG[doc.status] ?? STATUS_CONFIG.draft;
  const urgency = URGENCY_CONFIG[doc.urgency ?? 'thuong'] ?? URGENCY_CONFIG.thuong;

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView 
        style={s.container} 
        contentContainerStyle={[s.content, { paddingTop: 8, paddingBottom: 96 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
      <View style={s.topNavRow}>
        <TouchableOpacity style={[s.backBtn, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={goBack}>
          <Ionicons name="chevron-back" size={16} color={colors.primary} />
          <Text style={[s.backBtnText, { color: colors.primary }]}>Quay lại</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[s.aiBtn, { backgroundColor: colors.primary, elevation: 4, shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 }]} 
          onPress={handleSummarize}
        >
          <Ionicons name="sparkles" size={16} color="#fff" />
          <Text style={s.aiBtnText}>Tóm tắt AI</Text>
        </TouchableOpacity>
      </View>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.topRow}>
          <Text style={[s.number, { color: colors.primary }]}>{doc.documentNumber || `VB-${doc.id}`}</Text>
          <View style={[s.badge, { backgroundColor: isDark ? status.color + '25' : status.bg }]}>
            <Text style={[s.badgeText, { color: isDark ? status.color : status.color, fontWeight: '800' }]}>{status.label}</Text>
          </View>
        </View>
        <Text style={[s.title, { color: colors.textPrimary }]}>{doc.title}</Text>
        <View style={s.metaList}>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Loại văn bản:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>{doc.DocumentType?.name ?? '--'}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Độ khẩn:</Text>
            <View style={[s.urgencyBadge, { backgroundColor: urgency.bg }]}>
              <Text style={[s.urgencyText, { color: urgency.color }]}>{urgency.label}</Text>
            </View>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Độ bảo mật:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>
              {doc.confidentiality === 'cong_khai' ? 'Công khai' : (doc.confidentiality === 'mat' ? 'Mật' : (doc.confidentiality === 'toi_mat' ? 'Tối mật' : '--'))}
            </Text>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Người tạo:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>{doc.Creator?.fullName ?? '--'}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Phòng ban gửi:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>{(doc.Creator as any)?.Department?.name ?? '--'}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Phòng ban nhận:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>{doc.ReceiverDepartment?.name ?? '--'}</Text>
          </View>
          <View style={s.metaItem}>
            <Text style={[s.metaLabel, { color: colors.textSecondary }]}>Ngày tạo:</Text>
            <Text style={[s.metaValue, { color: colors.textPrimary }]}>{new Date(doc.createdAt).toLocaleDateString()}</Text>
          </View>
        </View>
      </View>

      <View style={[s.card, { marginTop: 16, backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.topRow}>
          <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Danh sách tệp {isInitialMode ? 'ký nháy' : 'ký số'}</Text>
          <Text style={[s.countText, { color: colors.primary }]}>
            {requiredPdf > 0 ? `${signedCount}/${requiredPdf}` : `${coords?.totalPdfCount ?? 0} tệp`}
          </Text>
        </View>
        {(coords?.attachments ?? []).map((a) => {
          const sigs = (coords?.signatures ?? []).filter((s) => s.attachmentId === a.id);
          const attachment = (doc.DocAttachments ?? []).find((x: any) => x.id === a.id);
          const requiresSigning = a.requiresSigning === true;
          return (
            <TouchableOpacity
              key={a.id}
              style={[s.fileRow, { borderBottomColor: colors.border }]}
              activeOpacity={0.8}
              onPress={() => {
                const url = toAbsFileUrl(
                  (attachment as any)?.fileUrl ??
                    (attachment as any)?.filePath ??
                    (a as any)?.filePath ??
                    (a as any)?.fileUrl,
                );
                const signModeParam = requiresSigning ? '&signMode=1' : '';
                const base = `/pdf-viewer?documentId=${doc.id}&attachmentId=${a.id}${signModeParam}&name=${encodeURIComponent(a.fileName)}${isInitialMode ? '&initialMode=1' : ''}`;
                router.push((url ? `${base}&uri=${encodeURIComponent(url)}` : base) as any);
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={[s.fileName, { color: colors.textPrimary }]}>{a.fileName}</Text>
                <Text style={[s.fileSub, { color: colors.textMuted }]}>
                  {requiresSigning
                    ? `${sigs.length} chữ ký • ${a.isConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}`
                    : 'Chỉ tham khảo'}
                </Text>
              </View>
              {requiresSigning ? (
                <View style={[s.inlineViewSignBtn, { borderColor: colors.primary }]}>
                  <Ionicons name="eye-outline" size={14} color={colors.primary} />
                  <Text style={[s.inlineViewSignText, { color: colors.primary }]}>Xem & {isInitialMode ? 'ký nháy' : 'ký số'}</Text>
                </View>
              ) : null}
              <Ionicons
                name={a.isConfirmed ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={a.isConfirmed ? colors.success : colors.textMuted}
              />
            </TouchableOpacity>
          );
        })}
        {(coords?.attachments?.length ?? 0) === 0 && <Text style={s.note}>Chưa có tệp PDF để ký.</Text>}
      </View>

      {!isInitialMode && isMisaProvider && pendingApproval && userSignatureConfig?.provider === 'MISA_ESIGN' && (
        <View style={[s.card, { marginTop: 12, backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.sectionTitle, { color: colors.textPrimary, marginBottom: 8 }]}>MISA eSign</Text>
          <Text style={[s.note, { color: colors.textMuted, marginBottom: 6 }]}>
            Đã dùng tài khoản cấu hình trong Hồ sơ
            {userSignatureConfig.username ? ` (${userSignatureConfig.username})` : ''}.
            {selectedMisaCert?.subjectName ? ` CTS: ${selectedMisaCert.subjectName}.` : ''}
            {myMisaImages.length > 0 ? ` ${myMisaImages.length} ảnh chữ ký.` : ' Chưa có ảnh chữ ký — tải tại Hồ sơ.'}
          </Text>
          {!misaBootstrapDone ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 8 }} />
          ) : null}
          <Text style={[s.note, { color: colors.textSecondary }]}>
            Đặt chữ ký lên PDF → bấm «Xác nhận ký số» → xác nhận trên app MISA eSign.
          </Text>
        </View>
      )}

      {showManualCaSection && (
        <View style={[s.card, { marginTop: 12, backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.sectionTitle, { color: colors.textPrimary, marginBottom: 8 }]}>Ký số qua phần mềm CA</Text>
          <Text style={[s.note, { color: colors.textMuted, marginBottom: 10 }]}>
            Chọn nhà cung cấp (VNPT, Viettel, MISA…). Xác nhận trên app CA chỉ cần lần đầu mỗi ngày.
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {providers.map((p) => {
              const active = selectedProvider === p.code;
              return (
                <TouchableOpacity
                  key={p.code}
                  style={[
                    s.providerChip,
                    { borderColor: active ? colors.primary : colors.border },
                    active && { backgroundColor: isDark ? 'rgba(59,130,246,0.15)' : '#eff6ff' },
                  ]}
                  onPress={() => setSelectedProvider(p.code)}
                >
                  <Text style={[s.providerChipText, { color: active ? colors.primary : colors.textPrimary }]}>
                    {p.label || p.name || p.code}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            style={[s.caOpenBtn, { backgroundColor: colors.info }, (startingProviderSigning || busy) && { opacity: 0.6 }]}
            disabled={startingProviderSigning || busy || !selectedProvider}
            onPress={handleStartProviderSigning}
          >
            {startingProviderSigning ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="phone-portrait-outline" size={16} color="#fff" />
                <Text style={s.btnText}>
                  {selectedProvider === 'MISA_ESIGN' ? 'Đăng nhập MISA' : 'Mở phần mềm ký số'}
                </Text>
              </>
            )}
          </TouchableOpacity>
          {providerSessionId && nonMisaCaProvider && (
            <View style={{ marginTop: 10 }}>
              <Text style={[s.note, { color: colors.textMuted }]}>
                Phiên: {providerSessionId.slice(0, 8)}… •{' '}
                {providerSessionStatus === 'success'
                  ? 'Đã xác nhận trong ngày'
                  : providerSessionStatus === 'failed'
                    ? 'Lỗi'
                    : 'Đang chờ'}
              </Text>
              {providerRequireFinalizeSession && providerSessionStatus !== 'success' && (
                <TouchableOpacity
                  style={[s.caOpenBtn, { backgroundColor: colors.primary, marginTop: 8 }]}
                  onPress={handleCompleteProviderSession}
                  disabled={busy}
                >
                  <Text style={s.btnText}>Tôi đã ký xong trên app CA</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}

      <View style={s.actionWrap}>
        {allowReject && (
          <TouchableOpacity style={[s.rejectBtn, busy && { opacity: 0.6 }, { backgroundColor: colors.error }]} disabled={busy} onPress={() => setRejectOpen(true)} activeOpacity={0.8}>
            <Ionicons name="arrow-undo-outline" size={16} color="#fff" />
            <Text style={s.btnText}>Trả lại</Text>
          </TouchableOpacity>
        )}
        {allowDelegate && (
          <TouchableOpacity
            style={[s.delegateBtn, { backgroundColor: colors.info }, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={() => {
              if (!delegateCandidates.length) {
                showAlert('Thông báo', 'Không có người phù hợp để ký hộ.', 'info');
                return;
              }
              setDelegateUserId(null);
              setDelegateOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="people-outline" size={16} color="#fff" />
            <Text style={s.btnText}>Ký hộ</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[s.finalBtn, (!canFinalizeDocument || busy || !pendingApproval) && { opacity: 0.6 }, isInitialMode && { backgroundColor: '#8b5cf6' }]}
          onPress={finalizeSign}
          disabled={busy || !canFinalizeDocument || !pendingApproval}
          activeOpacity={0.8}
        >
          <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
          <Text style={s.btnText}>{pendingApproval ? (isInitialMode ? 'Xác nhận ký nháy' : 'Xác nhận ký số') : 'Đã hoàn tất'}</Text>
        </TouchableOpacity>
      </View>

      {!pendingApproval && (
        <Text style={[s.note, { color: colors.textMuted, textAlign: 'center' }]}>Văn bản này hiện không còn bước ký chờ xử lý cho bạn.</Text>
      )}
      </ScrollView>

      <Modal visible={misaLoginVisible} transparent animationType="fade" onRequestClose={() => setMisaLoginVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 450 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Đăng nhập MISA eSign</Text>
            <Text style={[s.note, { color: colors.textMuted }]}>Nhập MISA ID để nhận OTP SMS và lấy chứng thư số.</Text>
            <TextInput
              value={misaCredentials.userName}
              onChangeText={(v) => setMisaCredentials((prev) => ({ ...prev, userName: v }))}
              placeholder="Email / Số điện thoại MISA ID"
              placeholderTextColor={colors.textMuted}
              style={[s.rejectInput, { minHeight: 48, borderColor: colors.border, color: colors.textPrimary, backgroundColor: isDark ? colors.bg : '#fff' }]}
            />
            <TextInput
              value={misaCredentials.password}
              onChangeText={(v) => setMisaCredentials((prev) => ({ ...prev, password: v }))}
              placeholder="Mật khẩu MISA ID"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              style={[s.rejectInput, { minHeight: 48, borderColor: colors.border, color: colors.textPrimary, backgroundColor: isDark ? colors.bg : '#fff' }]}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => setMisaLoginVisible(false)}>
                <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.primary }, busy && { opacity: 0.6 }]} disabled={busy} onPress={handleMisaLogin}>
                <Text style={s.modalBtnText}>Tiếp tục</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={misaOtpVisible} transparent animationType="fade" onRequestClose={() => setMisaOtpVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 450 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Xác thực OTP SMS</Text>
            <Text style={[s.note, { color: colors.textMuted }]}>Nhập mã OTP 6 chữ số gửi về số điện thoại đăng ký.</Text>
            <TextInput
              value={misaOtpCode}
              onChangeText={(v) => setMisaOtpCode(v.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập OTP"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              style={[s.rejectInput, { minHeight: 48, borderColor: colors.border, color: colors.textPrimary, backgroundColor: isDark ? colors.bg : '#fff' }]}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => setMisaOtpVisible(false)}>
                <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.primary }, misaOtpLoading && { opacity: 0.6 }]} disabled={misaOtpLoading} onPress={handleMisaOtpVerify}>
                <Text style={s.modalBtnText}>Xác nhận</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={{ marginTop: 10 }} disabled={misaOtpResendLoading} onPress={handleMisaOtpResend}>
              <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>Gửi lại OTP</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={misaCertVisible} transparent animationType="fade" onRequestClose={() => setMisaCertVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 520 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Chọn chứng thư MISA</Text>
            <FlatList
              data={misaCerts}
              keyExtractor={(item, idx) => String(item?.keyAlias || item?.certAlias || item?.certKey || item?.id || item?.serialNumber || idx)}
              style={{ maxHeight: 320, marginTop: 10 }}
              renderItem={({ item }) => {
                const certId = item?.keyAlias || item?.certAlias || item?.certKey || item?.id;
                const certName = item?.certName || item?.subjectName || 'Không có tên';
                const fromDate = item?.effectiveDate || item?.validFrom;
                const toDate = item?.expirationDate || item?.validTo;
                return (
                  <TouchableOpacity
                    style={[s.userRow, { borderColor: colors.border }]}
                    onPress={() => handleMisaInitiate(certId)}
                  >
                    <Text style={[s.userText, { color: colors.textPrimary }]}>{certName}</Text>
                    <Text style={[s.userSub, { color: colors.textSecondary }]}>
                      Serial: {item?.serialNumber || '--'}
                    </Text>
                    <Text style={[s.userSub, { color: colors.textMuted }]}>
                      Hạn dùng: {fromDate ? new Date(fromDate).toLocaleDateString() : '--'} - {toDate ? new Date(toDate).toLocaleDateString() : '--'}
                    </Text>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={<Text style={[s.note, { color: colors.textMuted }]}>Không có chứng thư hợp lệ.</Text>}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => setMisaCertVisible(false)}>
                <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Đóng</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={delegateOpen} transparent animationType="fade" onRequestClose={() => setDelegateOpen(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 450 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Chọn người ký hộ</Text>
            <FlatList
              data={delegateCandidates}
              keyExtractor={(item) => String(item.id)}
              style={{ maxHeight: 240, marginTop: 10 }}
              renderItem={({ item }) => {
                const active = delegateUserId === item.id;
                return (
                  <TouchableOpacity style={[s.userRow, { borderColor: colors.border }, active && { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' }]} onPress={() => setDelegateUserId(item.id)}>
                    <Text style={[s.userText, { color: colors.textPrimary }, active && { color: colors.primary }]}>{item.fullName}</Text>
                    <Text style={[s.userSub, { color: colors.textSecondary }]}>{item.Role?.name ?? ''}</Text>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={<Text style={[s.note, { color: colors.textMuted }]}>Không có người phù hợp để ký hộ.</Text>}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => setDelegateOpen(false)}>
                <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.info }, (!delegateUserId || busy) && { opacity: 0.6 }]} disabled={!delegateUserId || busy} onPress={handleDelegate}>
                <Text style={s.modalBtnText}>Chuyển ký hộ</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={rejectOpen} transparent animationType="fade" onRequestClose={() => setRejectOpen(false)}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, width: '90%', maxWidth: 450 }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Từ chối văn bản</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Nhập lý do từ chối..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={4}
              style={[s.rejectInput, { borderColor: colors.border, color: colors.textPrimary, backgroundColor: isDark ? colors.bg : '#fff' }]}
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => setRejectOpen(false)}>
                <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.error }, busy && { opacity: 0.6 }]} disabled={busy} onPress={handleReject}>
                <Text style={s.modalBtnText}>Xác nhận từ chối</Text>
              </TouchableOpacity>
            </View>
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
      <Modal visible={finalizeStatus.visible} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, alignItems: 'center', width: '90%', maxWidth: 450 }]}>
            {finalizeStatus.phase === 'loading' ? (
              <ActivityIndicator size="large" color={colors.primary} />
            ) : (
              <Ionicons name="checkmark-circle" size={46} color={colors.success} />
            )}
            <Text style={[s.modalTitle, { color: colors.textPrimary, marginTop: 10, marginBottom: 0 }]}>{finalizeStatus.message}</Text>
          </View>
        </View>
      </Modal>

      <Modal visible={misaSigningStatus.visible} transparent animationType="fade" onRequestClose={closeMisaSigningModal}>
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card, alignItems: 'center', width: '90%', maxWidth: 450 }]}>
            {misaSigningStatus.status === 'init' || misaSigningStatus.status === 'pending' ? (
              <>
                <Ionicons name="phone-portrait-outline" size={52} color={colors.primary} />
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 16 }} />
              </>
            ) : (
              <Ionicons
                name="checkmark-circle"
                size={46}
                color={misaSigningStatus.status === 'success' ? colors.success : colors.error}
              />
            )}
            <Text style={[s.modalTitle, { color: colors.textPrimary, marginTop: 12, marginBottom: 0, textAlign: 'center' }]}>
              {misaSigningStatus.status === 'init'
                ? 'Đang khởi tạo ký số'
                : misaSigningStatus.status === 'pending'
                  ? 'Xác nhận ký trên MISA eSign'
                  : misaSigningStatus.status === 'success'
                    ? 'Ký số thành công'
                    : 'Ký số thất bại'}
            </Text>
            <Text style={[s.note, { color: colors.textMuted, textAlign: 'center', marginTop: 8 }]}>
              {misaSigningStatus.message}
            </Text>
            <View style={{ width: '100%', marginTop: 16, gap: 10 }}>
              {misaSigningStatus.status === 'pending' && misaSigningStatus.transactionId ? (
                <TouchableOpacity
                  style={[s.caOpenBtn, { backgroundColor: colors.primary, width: '100%' }]}
                  onPress={handleOpenMisaApp}
                >
                  <Ionicons name="open-outline" size={18} color="#fff" />
                  <Text style={s.btnText}>Mở MISA eSign</Text>
                </TouchableOpacity>
              ) : null}
              {misaSigningStatus.status === 'init' || misaSigningStatus.status === 'pending' ? (
                <TouchableOpacity
                  style={[s.modalBtn, { backgroundColor: colors.border, width: '100%' }]}
                  onPress={closeMisaSigningModal}
                >
                  <Text style={[s.modalBtnText, { color: colors.textPrimary }]}>Hủy</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
      <MainBottomTabs />

      <AISummaryModal
        visible={summaryVisible}
        onClose={() => setSummaryVisible(false)}
        loading={summaryLoading}
        summaryText={summaryText}
        chartData={summaryChartData}
      />
    </SafeAreaView>
  );
}
