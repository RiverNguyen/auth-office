import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, RefreshControl } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import documentService, { Document } from '../src/services/documentService';
import signatureService from '../src/services/signatureService';
import { useAuth } from '../src/state/AuthContext';
import { useTheme } from '../src/state/ThemeContext';
import AppAlertModal from '../src/components/AppAlertModal';
import { getCachedEffectiveApiBaseUrl } from '../src/services/apiClient';
import { hapticError, hapticSuccess } from '../src/utils/feedback';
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
    attachments?: { id: number; fileName: string; isConfirmed: boolean }[];
    signatures?: any[];
    totalPdfCount?: number;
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
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) {
        showAlert('Đang xử lý', 'Vui lòng chờ hoàn tất thao tác ký số.');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [busy]);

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

  const signedCount = (coords?.attachments ?? []).filter((a) => a.isConfirmed).length;
  const totalPdf = coords?.totalPdfCount ?? (coords?.attachments?.length ?? 0);
  const allSigned = Boolean(totalPdf > 0 && signedCount >= totalPdf);

  const finalizeSign = async () => {
    if (!doc) return;
    if (!allSigned) {
      await hapticError();
      showAlert('Chưa ký đủ', `Bạn cần ký đủ ${totalPdf} file PDF trước khi xác nhận.`, 'error');
      return;
    }
    if (!pendingApproval) {
      showAlert('Đã xử lý', 'Văn bản này không còn bước ký chờ xử lý cho bạn.', 'info');
      goBack();
      return;
    }
    try {
      setBusy(true);
      setFinalizeStatus({ visible: true, phase: 'loading', message: isInitialMode ? 'Đang xác nhận ký nháy...' : 'Đang xác nhận ký số...' });
      await signatureService.finalize(doc.id);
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
    delegateBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: Radius.md, paddingVertical: 13 },
    rejectBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderRadius: Radius.md, paddingVertical: 13 },
    finalBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: '#8b5cf6', borderRadius: Radius.md, paddingVertical: 13 },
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
          <Text style={[s.countText, { color: colors.primary }]}>{signedCount}/{totalPdf}</Text>
        </View>
        {(coords?.attachments ?? []).map((a) => {
          const sigs = (coords?.signatures ?? []).filter((s) => s.attachmentId === a.id);
          const attachment = (doc.DocAttachments ?? []).find((x: any) => x.id === a.id);
          return (
            <TouchableOpacity
              key={a.id}
              style={[s.fileRow, { borderBottomColor: colors.border }]}
              activeOpacity={0.8}
              onPress={() => {
                const url = toAbsFileUrl((attachment as any)?.fileUrl ?? (attachment as any)?.filePath);
                if (url) {
                  router.push(`/pdf-viewer?uri=${encodeURIComponent(url)}&name=${encodeURIComponent(a.fileName)}&documentId=${doc.id}&attachmentId=${a.id}&signMode=1${isInitialMode ? '&initialMode=1' : ''}` as any);
                }
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={[s.fileName, { color: colors.textPrimary }]}>{a.fileName}</Text>
                <Text style={[s.fileSub, { color: colors.textMuted }]}>
                  {sigs.length} chữ ký • {a.isConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
                </Text>
              </View>
              <View style={[s.inlineViewSignBtn, { borderColor: colors.primary }]}>
                <Ionicons name="eye-outline" size={14} color={colors.primary} />
                <Text style={[s.inlineViewSignText, { color: colors.primary }]}>Xem & {isInitialMode ? 'ký nháy' : 'ký số'}</Text>
              </View>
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

      <View style={s.actionWrap}>
        {allowDelegate && (
          <TouchableOpacity style={[s.delegateBtn, busy && { opacity: 0.6 }, { backgroundColor: colors.info }]} disabled={busy} onPress={() => setDelegateOpen(true)} activeOpacity={0.8}>
            <Ionicons name="people-outline" size={16} color="#fff" />
            <Text style={s.btnText}>Ký hộ</Text>
          </TouchableOpacity>
        )}
        {allowReject && (
          <TouchableOpacity style={[s.rejectBtn, busy && { opacity: 0.6 }, { backgroundColor: colors.error }]} disabled={busy} onPress={() => setRejectOpen(true)} activeOpacity={0.8}>
            <Ionicons name="arrow-undo-outline" size={16} color="#fff" />
            <Text style={s.btnText}>Trả lại</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[s.finalBtn, (!allSigned || busy || !pendingApproval) && { opacity: 0.6 }, isInitialMode && { backgroundColor: '#8b5cf6' }]}
          onPress={finalizeSign}
          disabled={busy || !allSigned || !pendingApproval}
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
