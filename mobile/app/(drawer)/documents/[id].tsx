import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, RefreshControl, Platform
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../../src/state/AuthContext';
import documentService, { Document } from '../../../src/services/documentService';
import { unwrapResponse } from '../../../src/services/response';
import signatureService from '../../../src/services/signatureService';
import userService, { BackendUser } from '../../../src/services/userService';
import publishingService from '../../../src/services/publishingService';
import aiService from '../../../src/services/aiService';
import { getCachedEffectiveApiBaseUrl } from '../../../src/services/apiClient';
import { LightColors, DarkColors, STATUS_CONFIG, URGENCY_CONFIG, Radius, Spacing } from '../../../src/theme';
import { useTheme } from '../../../src/state/ThemeContext';
import { hapticError, hapticSuccess } from '../../../src/utils/feedback';
import AISummaryModal from '../../../src/components/AISummaryModal';

function toAbsFileUrl(raw?: string) {
  const base = getCachedEffectiveApiBaseUrl();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return encodeURI(raw);
  if (raw.startsWith('/')) return encodeURI(`${base}${raw}`);
  return encodeURI(`${base}/${raw}`);
}

function getActionLabel(t?: string) {
  switch (t) { case 'review': return 'Xét duyệt'; case 'approve': return 'Phê duyệt'; case 'sign': case 'initial_sign': return 'Ký số'; case 'publish': return 'Ban hành'; default: return 'Duyệt'; }
}
function getHistoryLabel(a?: string) {
  const m: Record<string, string> = {
    submit: 'Nộp tờ trình',
    sign: 'Ký số',
    confirm_coords: 'Xác nhận tọa độ ký',
    approve: 'Phê duyệt',
    review: 'Xét duyệt',
    publish: 'Ban hành',
    reject: 'Từ chối',
    reject_sign: 'Từ chối ký số',
    delegate: 'Ký hộ/Ủy quyền',
    reject_delegate: 'Từ chối ký hộ',
    overdue: 'Quá hạn',
    overdue_reminder: 'Nhắc nhở quá hạn',
    claim_overdue: 'Yêu cầu xử lý quá hạn',
    resolve_overdue: 'Giải quyết quá hạn',
    update_publish_info: 'Cập nhật thông tin ban hành',
  };
  const lower = String(a ?? '').toLowerCase();
  return m[lower] ?? (a ? a.replace(/_/g, ' ') : 'Cập nhật');
}
function getHistoryActColor(action?: string): string {
  const lower = String(action ?? '').toLowerCase();
  const colorMap: Record<string, string> = {
    submit: '#3b82f6',
    sign: '#8b5cf6',
    confirm_coords: '#ec4899',
    approve: '#10b981',
    review: '#f59e0b',
    publish: '#06b6d4',
    reject: '#ef4444',
    reject_sign: '#f87171',
    delegate: '#8b5cf6',
    reject_delegate: '#f87171',
    overdue: '#ec4899',
    overdue_reminder: '#f97316',
    claim_overdue: '#dc2626',
    resolve_overdue: '#14b8a6',
  };
  return colorMap[lower] ?? '#64748b';
}

const fmtDate = (d?: string) => {
  if (!d) return '—';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
};
const formatDate = (d?: string) => {
  if (!d) return '';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
};

export default function DocumentDetailScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;

  const goBack = () => {
    if (fromKey === 'archive') return router.replace('/(drawer)/archive' as any);
    if (fromKey === 'publishing') return router.replace('/(drawer)/publishing' as any);
    if (fromKey === 'signatures') return router.replace('/(drawer)/signatures' as any);
    if (fromKey === 'notifications') return router.replace('/(drawer)/notifications' as any);
    if (fromKey === 'documents') return router.replace('/(drawer)/documents' as any);
    if (navigation.canGoBack()) return router.back();
    return router.replace('/(drawer)/documents' as any);
  };
  const { id, from } = useLocalSearchParams<{ id: string | string[]; from?: string }>();
  const { user } = useAuth();
  const [doc, setDoc] = useState<Document | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showDelegate, setShowDelegate] = useState(false);
  const [delegateUsers, setDelegateUsers] = useState<BackendUser[]>([]);
  const [showPublish, setShowPublish] = useState(false);
  const [pubNum, setPubNum] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showSignPdf, setShowSignPdf] = useState(false);
  const [signInfo, setSignInfo] = useState<{ attachments?: any[]; signatures?: any[] } | null>(null);
  const [showEditPublish, setShowEditPublish] = useState(false);
  const [editPubNum, setEditPubNum] = useState('');
  const [editPubDateInput, setEditPubDateInput] = useState('');
  const [editPubDate, setEditPubDate] = useState<Date>(new Date());
  const [editDatePickerOpen, setEditDatePickerOpen] = useState(false);
  const [showAISummary, setShowAISummary] = useState(false);
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);
  const [aiSummaryText, setAiSummaryText] = useState('');
  const [aiChartData, setAiChartData] = useState<{ label: string; value: number }[]>([]);
  const [aiChartTitle, setAiChartTitle] = useState('');

  const docId = Number(Array.isArray(id) ? id[0] : id);
  const fromKey = Array.isArray(from) ? from[0] : from;

  const load = useCallback(async () => {
    if (!docId || Number.isNaN(docId)) {
      setLoadError('ID văn bản không hợp lệ');
      setDoc(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setLoadError(null);
      const r = await documentService.getDocumentById(docId);
      const normalized = unwrapResponse<Document>(r);
      if (!normalized || !normalized.id) {
        setDoc(null);
        setLoadError('Không tìm thấy dữ liệu văn bản');
        return;
      }
      setDoc(normalized);
    } catch {
      setLoadError('Không thể tải dữ liệu từ API');
      setDoc(null);
    } finally { setLoading(false); }
  }, [docId]);
  useEffect(() => { load(); }, [load]);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await documentService.getDocumentById(docId);
      const normalized = unwrapResponse<Document>(r);
      if (normalized?.id) setDoc(normalized);
    } catch {}
    setRefreshing(false);
  }, [docId]);

  useEffect(() => {
    if (!docId || Number.isNaN(docId)) return;
    const backgroundLoad = async () => {
      try {
        const r = await documentService.getDocumentById(docId);
        const normalized = unwrapResponse<Document>(r);
        if (normalized?.id) setDoc(normalized);
      } catch {}
    };
    const timer = setInterval(backgroundLoad, 5000);
    return () => clearInterval(timer);
  }, [docId]);

  useEffect(() => {
    if (!showAISummary || !docId || Number.isNaN(docId)) return;
    const loadSummary = async () => {
      try {
        setAiSummaryLoading(true);
        const result = await aiService.summarize(docId);
        setAiSummaryText(result?.summary ?? '');
        setAiChartData(result?.chartData ?? []);
        setAiChartTitle(result?.chartTitle ?? '');
      } catch (err) {
        console.error('Failed to fetch AI summary:', err);
        setAiSummaryText('');
        setAiChartData([]);
        setAiChartTitle('');
      } finally {
        setAiSummaryLoading(false);
      }
    };
    loadSummary();
  }, [showAISummary, docId]);

  if (loading) return (
    <View style={[s.center, { backgroundColor: colors.bg }]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
  if (!doc) {
    return (
      <View style={[s.center, { backgroundColor: colors.bg }]}>
        <Text style={{ color: colors.textMuted, marginBottom: 8 }}>{loadError ?? 'Không tìm thấy'}</Text>
        <TouchableOpacity onPress={load} style={[s.retryBtn, { backgroundColor: colors.primary }]}>
          <Text style={s.mBt}>Tải lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const sc = STATUS_CONFIG[doc.status] ?? STATUS_CONFIG.draft;
  const uc = URGENCY_CONFIG[doc.urgency ?? 'thuong'] ?? URGENCY_CONFIG.thuong;
  const isCreator = String(doc.createdBy) === user?.id;
  const pending = (doc.DocApprovals??[]).find((a:any)=>a.status==='waiting'&&String(a.assignedTo)===user?.id);
  const actionType = pending?.actionType;
  const canDelegate = pending && (user?.role==='MANAGER'||user?.role==='DIRECTOR') && ['approve','sign','review','initial_sign'].includes(actionType??'');
  const steps = (doc.Workflow?.WorkflowSteps??[]).sort((a:any,b:any)=>(a.stepOrder??0)-(b.stepOrder??0));
  const getStepActor = (stepId: number, index: number) => {
    const related = (doc.DocApprovals ?? []).filter((a: any) => a.stepId === stepId);
    const acted = related.find((a: any) => a.status === 'done') ?? related[0];
    const actor = acted?.Approver?.fullName || acted?.performedByName || acted?.approverName || acted?.assignedToName;
    if (!actor && index === 0) return doc.Creator?.fullName || '—';
    return actor || '—';
  };

  const doSubmit = async () => { try { setBusy(true); await documentService.submitDoc(doc.id); await hapticSuccess(); Alert.alert('OK','Đã trình ký'); load(); } catch { await hapticError(); Alert.alert('Lỗi','Thất bại'); } finally { setBusy(false); } };
  const doSmartCASign = async () => {
    try {
      setBusy(true);
      const res = await signatureService.initSmartCASigning(doc.id);
      const signingUrl = res?.signingUrl;
      if (!signingUrl) { await hapticError(); Alert.alert('Không thể ký', 'Backend chưa trả về đường dẫn SmartCA.'); return; }
      const supported = await Linking.canOpenURL(signingUrl);
      if (!supported) { await hapticError(); Alert.alert('Thiếu ứng dụng', 'Vui lòng cài VNPT SmartCA để ký số.'); return; }
      await Linking.openURL(signingUrl);
    } catch { await hapticError(); Alert.alert('Lỗi', 'Không thể mở SmartCA'); }
    finally { setBusy(false); }
  };
  const openSignPdfPanel = async () => {
    try {
      const info = await signatureService.getCoords(doc.id);
      setSignInfo(info ?? null);
      setShowSignPdf(true);
    } catch { Alert.alert('Lỗi', 'Không tải được danh sách chữ ký/PDF'); }
  };
  const openProviderForSign = async () => {
    try {
      const cfg = await signatureService.getProviders();
      const providers = (cfg?.providers ?? []).filter((p) => p.enabled);
      const labels: Record<string, string> = { VNPT_SMARTCA: 'VNPT SmartCA', VIETTEL_CA: 'Viettel-CA', FPT_CA: 'FPT-CA', BKAV_CA: 'BKAV-CA', MISA_ESIGN: 'MISA eSign' };
      Alert.alert('Thêm chữ ký CA', 'Chọn ứng dụng CA để ký', [
        ...providers.slice(0, 3).map((p) => ({
          text: labels[p.code] ?? p.code,
          onPress: async () => {
            const res = await signatureService.initSigning(doc.id, p.code);
            if (res?.reusedSession) {
              Alert.alert('Phiên ký trong ngày', 'Đã xác nhận CA hôm nay — không cần mở lại app.');
              return;
            }
            const u = res?.signingUrl;
            if (!u) { Alert.alert('Lỗi', 'Backend chưa trả signing URL'); return; }
            const ok = await Linking.canOpenURL(u);
            if (!ok) { Alert.alert('Thiếu ứng dụng', `Vui lòng cài ${labels[p.code] ?? p.code}`); return; }
            await Linking.openURL(u);
          },
        })),
        { text: 'Hủy', style: 'cancel' },
      ]);
    } catch { Alert.alert('Lỗi', 'Không thể mở danh sách nhà cung cấp CA'); }
  };
  const doApprove = () => {
    if (actionType==='publish') { setShowPublish(true); return; }
    Alert.alert(getActionLabel(actionType),`Xác nhận ${getActionLabel(actionType).toLowerCase()}?`,[{text:'Hủy',style:'cancel'},{text:'OK',onPress:async()=>{try{setBusy(true);await documentService.approveDoc(doc.id);await hapticSuccess();Alert.alert('OK','Thành công');load();}catch{await hapticError();Alert.alert('Lỗi','Thất bại');}finally{setBusy(false);}}}]);
  };
  const doPublish = async () => { try { setBusy(true); await documentService.approveDoc(doc.id,undefined,pubNum||undefined); await hapticSuccess(); setShowPublish(false); Alert.alert('OK','Đã ban hành'); load(); } catch { await hapticError(); Alert.alert('Lỗi','Thất bại'); } finally { setBusy(false); } };
  const doReject = async () => { if(!rejectReason.trim()){await hapticError();Alert.alert('Thiếu','Nhập lý do');return;} try{setBusy(true);await documentService.rejectDoc(doc.id,rejectReason);await hapticSuccess();setShowReject(false);setRejectReason('');Alert.alert('OK','Đã từ chối');load();}catch{await hapticError();Alert.alert('Lỗi','Thất bại');}finally{setBusy(false);} };
  const doDelegate = async (uid:number) => { try{setBusy(true);await documentService.delegateDoc(doc.id,uid);await hapticSuccess();setShowDelegate(false);Alert.alert('OK','Đã ủy quyền');load();}catch{await hapticError();Alert.alert('Lỗi','Thất bại');}finally{setBusy(false);} };
  const openDelegate = async () => { try{const r=await userService.getUsers({limit:100});setDelegateUsers((r?.data??[]).filter((u:BackendUser)=>String(u.id)!==user?.id));setShowDelegate(true);}catch{Alert.alert('Lỗi','Không tải được DS');} };
  const parseDateStrict = (text: string) => {
    const raw = text.trim();
    const match = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return null;
    const d = Number(match[1]); const m = Number(match[2]); const y = Number(match[3]);
    const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
    if (Number.isNaN(dt.getTime()) || dt.getDate() !== d || dt.getMonth() !== m - 1 || dt.getFullYear() !== y) return null;
    return dt.toISOString();
  };
  const openEditPublish = () => {
    const curNum = String(doc?.DocPublish?.publishNumber ?? '').trim();
    const curDateRaw = doc?.DocPublish?.publishDate ?? doc?.completedAt ?? '';
    const curDate = curDateRaw ? new Date(curDateRaw) : new Date();
    setEditPubNum(curNum); setEditPubDate(curDate); setEditPubDateInput(formatDate(curDate.toISOString())); setShowEditPublish(true);
  };
  const doEditPublish = async () => {
    if (!editPubNum.trim()) { Alert.alert('Thiếu số ban hành', 'Vui lòng nhập số ban hành.'); return; }
    const iso = parseDateStrict(editPubDateInput);
    if (!iso) { Alert.alert('Ngày ban hành không hợp lệ', 'Vui lòng nhập đúng định dạng dd/mm/yyyy.'); return; }
    try {
      setBusy(true);
      await publishingService.updatePublishInfo(doc.id, { publishNumber: editPubNum.trim(), publishDate: iso });
      await hapticSuccess(); setShowEditPublish(false);
      Alert.alert('OK', 'Đã cập nhật thông tin ban hành'); await load();
    } catch { await hapticError(); Alert.alert('Lỗi', 'Không thể cập nhật thông tin ban hành'); }
    finally { setBusy(false); }
  };

  const atts = doc.DocAttachments ?? [];
  const hist = (doc.DocHistories??[]).sort((a:any,b:any)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        style={s.container}
        contentContainerStyle={[s.content, { paddingTop: 8 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
      <View style={s.topNavRow}>
        <TouchableOpacity style={[s.backBtn, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={goBack}>
          <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
          <Text style={[s.backBtnText, { color: colors.textPrimary }]}>Quay lại</Text>
        </TouchableOpacity>
      </View>
      <View style={[s.hdr, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={{flex:1}}>
          <Text style={[s.num, { color: colors.primary }]}>{doc.documentNumber}</Text>
          <Text style={[s.title, { color: colors.textPrimary }]}>{doc.title}</Text>
        </View>
        <View style={[s.badge,{backgroundColor:sc.bg}]}>
          <View style={[s.dot,{backgroundColor:sc.color}]} />
          <Text style={[s.badgeTxt,{color:sc.color}]}>{sc.label}</Text>
        </View>
      </View>

      {doc.status==='rejected'&&doc.rejectionReason&&<View style={s.rejBanner}><Ionicons name="warning" size={18} color={colors.error} /><View style={{flex:1}}><Text style={[s.rejTitle, { color: colors.error }]}>Lý do từ chối</Text><Text style={[s.rejText, { color: colors.textSecondary }]}>{doc.rejectionReason}</Text></View></View>}

      <View style={s.acts}>
        {doc.status==='draft'&&isCreator&&<Btn bg={colors.primary} icon="send" label="Trình ký" onPress={doSubmit} disabled={busy} />}
        {!!pending&&actionType!=='sign'&&actionType!=='initial_sign'&&<Btn bg={colors.success} icon="checkmark-circle" label={getActionLabel(actionType)} onPress={doApprove} disabled={busy} />}
        {!!pending&&(actionType==='sign'||actionType==='initial_sign')&&<Btn bg={colors.info} icon="phone-portrait-outline" label="Ký SmartCA" onPress={doSmartCASign} disabled={busy} />}
        {!!pending&&<Btn bg={colors.error} icon="close-circle" label="Từ chối" onPress={()=>setShowReject(true)} disabled={busy} />}
        {canDelegate&&<Btn bg={colors.violet} icon="people" label="Ký hộ" onPress={openDelegate} disabled={busy} />}
        {isCreator&&user?.role!=='EMPLOYEE'&&['submitted','reviewing'].includes(doc.status)&&<Btn bg={colors.warning} icon="arrow-undo" label="Thu hồi" onPress={()=>Alert.alert('Thu hồi','Xác nhận?',[{text:'Hủy'},{text:'OK',onPress:()=>{Alert.alert('OK','Đã thu hồi');router.back();}}])} disabled={busy} />}
        {doc.status==='draft'&&isCreator&&<Btn bg={colors.info} icon="create" label="Sửa" onPress={()=>router.push(`/(drawer)/documents/create?editId=${doc.id}` as any)} disabled={busy} />}
        {doc.status==='rejected'&&isCreator&&<Btn bg={colors.info} icon="refresh" label="Sửa lại" onPress={()=>router.push(`/(drawer)/documents/create?editId=${doc.id}` as any)} disabled={busy} />}
        {doc.status==='draft'&&isCreator&&<Btn bg="#94a3b8" icon="trash" label="Xóa" onPress={()=>Alert.alert('Xóa?','Xác nhận xóa nháp?',[{text:'Hủy'},{text:'Xóa',style:'destructive',onPress:async()=>{try{await documentService.deleteDocument(doc.id);router.back();}catch{Alert.alert('Lỗi','');}}}])} disabled={busy} />}
      </View>
      {busy&&<ActivityIndicator size="small" color={colors.primary} style={{marginVertical:8}} />}

      {steps.length>0&&<View style={[s.sec, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={s.secHdr}><View style={[s.accent,{backgroundColor:colors.primary}]} /><Ionicons name="git-branch" size={18} color={colors.primary} /><Text style={[s.secTitle, { color: colors.textPrimary }]}>Tiến trình luồng ký</Text></View>{steps.map((st:any,i:number)=>{const done=(doc.currentStep??0)>st.stepOrder||((doc.status==='published'||doc.status==='approved')&&(doc.currentStep??0)>=st.stepOrder);const cur=!done&&(doc.currentStep??0)===st.stepOrder;const rej=doc.status==='rejected'&&cur;const dc=rej?colors.error:done?colors.success:cur?colors.warning:'#e2e8f0';return(<View key={st.id} style={s.stepRow}><View style={s.stepTL}><View style={[s.stepDot,{backgroundColor:dc}]}>{done&&<Ionicons name="checkmark" size={10} color="#fff" />}{rej&&<Ionicons name="close" size={10} color="#fff" />}</View>{i<steps.length-1&&<View style={[s.stepLine,{backgroundColor:rej?colors.error:done?colors.success:'#e2e8f0'}]} />}</View><View style={s.stepC}><Text style={[s.stepN,{color:colors.textPrimary},cur&&{color:colors.primary,fontWeight:'700'}]}>{st.stepName}</Text><Text style={[s.stepT, { color: colors.textMuted }]}>{getActionLabel(st.actionType)}</Text><Text style={[s.stepActor, { color: colors.textMuted }]}>Người thực hiện: {getStepActor(st.id, i)}</Text></View></View>);})}</View>}

      <View style={[s.sec, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={s.secHdr}><View style={[s.accent,{backgroundColor:colors.info}]} /><Ionicons name="information-circle" size={18} color={colors.info} /><Text style={[s.secTitle, { color: colors.textPrimary }]}>Thông tin chung</Text></View>
        <IRD l="Loại văn bản" v={doc.DocumentType?.name??'—'} colors={colors} />
        <IRD l="Mức độ khẩn" v={uc.label} colors={colors} />
        <IRD l="Phòng ban gửi" v={doc.Creator?.Department?.name??'—'} colors={colors} />
        <IRD l="Phòng ban nhận" v={doc.ReceiverDepartment?.name??'—'} colors={colors} />
        <IRD l="Người tạo" v={doc.Creator?.fullName??'—'} colors={colors} />
        <IRD l="Ngày tạo" v={fmtDate(doc.createdAt)} colors={colors} />
        <IRD l="Ngày trình" v={fmtDate(doc.submittedAt)} colors={colors} />
        {doc.status === 'published' && doc.DocPublish && (
          <>
            <IRD l="Số ban hành" v={doc.DocPublish.publishNumber ?? '—'} colors={colors} />
            <IRD l="Ngày ban hành" v={formatDate(doc.DocPublish.publishDate) ?? '—'} colors={colors} />
          </>
        )}
        {doc.contractValue!=null&&<IRD l="Giá trị HĐ" v={`${doc.contractValue.toLocaleString()} VNĐ`} colors={colors} />}
      </View>

      {atts.length>0&&<View style={[s.sec, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={s.secHdr}><View style={[s.accent,{backgroundColor:colors.warning}]} /><Ionicons name="attach" size={18} color={colors.warning} /><Text style={[s.secTitle, { color: colors.textPrimary }]}>Tệp đính kèm ({atts.length})</Text></View>{atts.map((a:any)=><TouchableOpacity key={a.id} style={[s.attRow, { borderBottomColor: colors.borderLight }]} onPress={()=>{const u=toAbsFileUrl(a.fileUrl??a.filePath);if(u)router.push(`/pdf-viewer?uri=${encodeURIComponent(u)}&name=${encodeURIComponent(a.originalName??a.fileName??'Tệp PDF')}` as any);}}><Ionicons name="document-outline" size={20} color={colors.primary} /><Text style={[s.attName, { color: colors.textPrimary }]} numberOfLines={1}>{a.originalName??a.fileName??'Tệp PDF'}</Text><Ionicons name="download-outline" size={18} color={colors.textMuted} /></TouchableOpacity>)}
      </View>}

      {hist.length>0&&<View style={[s.sec, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={s.secHdr}><View style={[s.accent,{backgroundColor:colors.violet}]} /><Ionicons name="time" size={18} color={colors.violet} /><Text style={[s.secTitle, { color: colors.textPrimary }]}>Lịch sử thao tác</Text></View>{hist.map((h:any,i:number)=>{const hColor=getHistoryActColor(h.action);return(<View key={h.id??i} style={s.hRow}><View style={[s.hDot, { backgroundColor: hColor }]} /><View style={{flex:1}}><Text style={[s.hAct, { color: colors.textPrimary }]}>{getHistoryLabel(h.action)}</Text><Text style={[s.hMeta, { color: colors.textMuted }]}>{h.User?.fullName??h.performedByName??'—'} • {fmtDate(h.createdAt)}</Text>{h.comment&&<Text style={[s.hCmt, { color: colors.textSecondary }]}>{h.comment}</Text>}</View></View>)})}</View>}

      {doc.status==='published'&&user?.role!=='EMPLOYEE'&&(
        <View style={s.acts}>
          <Btn bg={colors.info} icon="create-outline" label="Sửa thông tin ban hành" onPress={openEditPublish} disabled={busy} />
        </View>
      )}

      <Modal visible={showReject} transparent animationType="fade"><View style={s.mo}><View style={[s.mc, { backgroundColor: colors.card }]}><Text style={[s.mt, { color: colors.textPrimary }]}>Từ chối</Text><TextInput value={rejectReason} onChangeText={setRejectReason} placeholder="Lý do..." placeholderTextColor={colors.textMuted} multiline style={[s.mi, { color: colors.textPrimary, backgroundColor: colors.bg, borderColor: colors.border }]} /><View style={s.mb}><TouchableOpacity style={[s.mBtn,{backgroundColor:colors.border}]} onPress={()=>{setShowReject(false);setRejectReason('');}}><Text style={[s.mBt,{color:colors.textSecondary}]}>Hủy</Text></TouchableOpacity><TouchableOpacity style={[s.mBtn,{backgroundColor:colors.error}]} onPress={doReject}><Text style={s.mBt}>Từ chối</Text></TouchableOpacity></View></View></View></Modal>

      <Modal visible={showDelegate} transparent animationType="fade"><View style={s.mo}><View style={[s.mc,{maxHeight:'70%', backgroundColor: colors.card}]}><Text style={[s.mt, { color: colors.textPrimary }]}>Ký hộ / Ủy quyền</Text><ScrollView style={{maxHeight:300}}>{delegateUsers.map(u=><TouchableOpacity key={u.id} style={[s.dRow, { borderBottomColor: colors.borderLight }]} onPress={()=>doDelegate(u.id)}><View style={[s.dAv, { backgroundColor: colors.primaryBg }]}><Text style={[s.dAvT, { color: colors.primary }]}>{u.fullName?.charAt(0)?.toUpperCase()??'?'}</Text></View><View><Text style={[s.dN, { color: colors.textPrimary }]}>{u.fullName}</Text><Text style={[s.dR, { color: colors.textMuted }]}>{u.Role?.name??''}{u.Department?.name?` • ${u.Department.name}`:''}</Text></View></TouchableOpacity>)}</ScrollView><TouchableOpacity style={[s.mBtn,{backgroundColor:colors.border,marginTop:12}]} onPress={()=>setShowDelegate(false)}><Text style={[s.mBt,{color:colors.textSecondary}]}>Đóng</Text></TouchableOpacity></View></View></Modal>

      <Modal visible={showPublish} transparent animationType="fade"><View style={s.mo}><View style={[s.mc, { backgroundColor: colors.card }]}><Text style={[s.mt, { color: colors.textPrimary }]}>Ban hành</Text><TextInput value={pubNum} onChangeText={setPubNum} placeholder="Số ban hành..." placeholderTextColor={colors.textMuted} style={[s.mi,{minHeight:44, color: colors.textPrimary, backgroundColor: colors.bg, borderColor: colors.border}]} /><View style={s.mb}><TouchableOpacity style={[s.mBtn,{backgroundColor:colors.border}]} onPress={()=>{setShowPublish(false);setPubNum('');}}><Text style={[s.mBt,{color:colors.textSecondary}]}>Hủy</Text></TouchableOpacity><TouchableOpacity style={[s.mBtn,{backgroundColor:colors.success}]} onPress={doPublish}><Text style={s.mBt}>Ban hành</Text></TouchableOpacity></View></View></View></Modal>

      <Modal visible={showEditPublish} transparent animationType="fade">
        <View style={s.mo}>
          <View style={[s.mc, { backgroundColor: colors.card }]}>
            <Text style={[s.mt, { color: colors.textPrimary }]}>Sửa thông tin ban hành</Text>
            <TextInput value={editPubNum} onChangeText={setEditPubNum} placeholder="Số ban hành..." placeholderTextColor={colors.textMuted} style={[s.mi,{minHeight:44, color: colors.textPrimary, backgroundColor: colors.bg, borderColor: colors.border}]} />
            <TouchableOpacity style={[s.dateInputBtn, { backgroundColor: colors.bg, borderColor: colors.border }]} onPress={() => setEditDatePickerOpen(true)}>
              <Text style={[s.dateInputText, { color: colors.textPrimary }]}>{editPubDateInput || 'Chọn ngày ban hành (dd/mm/yyyy)'}</Text>
              <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
            {editDatePickerOpen && (
              <DateTimePicker
                value={editPubDate}
                mode="date"
                display="default"
                onChange={(_event, selected) => {
                  setEditDatePickerOpen(false);
                  if (!selected) return;
                  setEditPubDate(selected);
                  setEditPubDateInput(formatDate(selected.toISOString()));
                }}
              />
            )}
            <View style={s.mb}>
              <TouchableOpacity style={[s.mBtn,{backgroundColor:colors.border}]} onPress={()=>{setShowEditPublish(false);setEditDatePickerOpen(false);}}>
                <Text style={[s.mBt,{color:colors.textSecondary}]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.mBtn,{backgroundColor:colors.success}]} onPress={doEditPublish}>
                <Text style={s.mBt}>Lưu</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showSignPdf} transparent animationType="slide">
        <View style={s.mo}>
          <View style={[s.mc, { maxHeight: '78%', backgroundColor: colors.card }]}>
            <Text style={[s.mt, { color: colors.textPrimary }]}>Ký số PDF</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 8 }}>
              Danh sách tệp và chữ ký hiện có (giống luồng web)
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {(signInfo?.attachments ?? []).map((a: any) => {
                const signatures = (signInfo?.signatures ?? []).filter((s: any) => s.attachmentId === a.id);
                return (
                  <View key={a.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.borderLight }}>
                    <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{a.fileName}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
                      {signatures.length} chữ ký • {a.isConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
            <View style={s.mb}>
              <TouchableOpacity style={[s.mBtn, { backgroundColor: colors.info }]} onPress={openProviderForSign}>
                <Text style={s.mBt}>Thêm chữ ký (CA)</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.mBtn, { backgroundColor: colors.border }]} onPress={() => setShowSignPdf(false)}>
                <Text style={[s.mBt, { color: colors.textSecondary }]}>Đóng</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      </ScrollView>

      {/* AI Summary Button in Header */}
      <TouchableOpacity 
        style={[s.aiBtn, { backgroundColor: colors.primary }]} 
        onPress={() => setShowAISummary(true)}
      >
        <Ionicons name="sparkles" size={20} color="#fff" />
        <Text style={s.aiBtnText}>Tóm tắt AI</Text>
      </TouchableOpacity>

      {/* AI Summary Modal */}
      <AISummaryModal 
        visible={showAISummary} 
        onClose={() => setShowAISummary(false)} 
        loading={aiSummaryLoading}
        summaryText={aiSummaryText}
        chartData={aiChartData}
        chartTitle={aiChartTitle}
      />
    </SafeAreaView>
  );
}

function Btn({bg,icon,label,onPress,disabled}:{bg:string;icon:keyof typeof Ionicons.glyphMap;label:string;onPress:()=>void;disabled?:boolean}){return<TouchableOpacity style={[s.aBtn,{backgroundColor:bg}]} onPress={onPress} disabled={disabled}><Ionicons name={icon} size={16} color="#fff" /><Text style={s.aBt}>{label}</Text></TouchableOpacity>;}
function IRD({l,v,colors}:{l:string;v:string;colors:typeof LightColors}){return<View style={s.ir}><Text style={[s.irl,{color:colors.textSecondary}]}>{l}</Text><Text style={[s.irv,{color:colors.textPrimary}]}>{v}</Text></View>;}

const s = StyleSheet.create({
  container:{flex:1},content:{padding:Spacing.lg,paddingBottom:80},center:{flex:1,justifyContent:'center',alignItems:'center'},
  topNavRow:{flexDirection:'row',gap:8,marginBottom:Spacing.md},
  backBtn:{flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:12,paddingVertical:9,borderRadius:Radius.md,borderWidth:1},
  backBtnText:{fontSize:13,fontWeight:'700'},
  hdr:{borderRadius:Radius.lg,padding:Spacing.lg,flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',borderWidth:1,marginBottom:Spacing.md},
  num:{fontSize:14,fontWeight:'700',marginBottom:4},title:{fontSize:16,fontWeight:'600',maxWidth:'75%'},
  badge:{flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:10,paddingVertical:5,borderRadius:Radius.full},dot:{width:7,height:7,borderRadius:4},badgeTxt:{fontSize:12,fontWeight:'700'},
  rejBanner:{flexDirection:'row',gap:10,backgroundColor:'#fef2f2',borderWidth:1,borderColor:'#fecaca',borderRadius:Radius.md,padding:Spacing.md,marginBottom:Spacing.md},
  rejTitle:{fontSize:13,fontWeight:'700'},rejText:{fontSize:13,marginTop:2},
  acts:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:Spacing.md},aBtn:{flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:14,paddingVertical:10,borderRadius:Radius.md},aBt:{color:'#fff',fontWeight:'700',fontSize:13},
  sec:{borderRadius:Radius.lg,padding:Spacing.lg,borderWidth:1,marginBottom:Spacing.md},
  secHdr:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:Spacing.md},accent:{width:3,height:20,borderRadius:2},secTitle:{fontSize:15,fontWeight:'700'},
  stepRow:{flexDirection:'row',minHeight:50},stepTL:{alignItems:'center',width:28,marginRight:10},stepDot:{width:20,height:20,borderRadius:10,justifyContent:'center',alignItems:'center'},stepLine:{width:2,flex:1,marginVertical:2},stepC:{flex:1,paddingBottom:14},stepN:{fontSize:14},stepT:{fontSize:12,marginTop:2},
  stepActor:{fontSize:12,marginTop:2},
  ir:{flexDirection:'row',justifyContent:'space-between',paddingVertical:8,borderBottomWidth:1,borderBottomColor:'rgba(0,0,0,0.06)'},irl:{fontSize:13},irv:{fontSize:13,fontWeight:'600',maxWidth:'60%',textAlign:'right'},
  attRow:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10,borderBottomWidth:1},attName:{flex:1,fontSize:13},
  bodyText:{fontSize:14,lineHeight:22},
  hRow:{flexDirection:'row',gap:10,paddingVertical:8},hDot:{width:8,height:8,borderRadius:4,marginTop:5},hAct:{fontSize:13,fontWeight:'600'},hMeta:{fontSize:12,marginTop:2},hCmt:{fontSize:12,marginTop:4,fontStyle:'italic'},
  mo:{flex:1,backgroundColor:'rgba(0,0,0,0.5)',justifyContent:'center',alignItems:'center',padding:24},
  mc:{borderRadius:Radius.xl,padding:24,width:'100%',maxWidth:400},
  mt:{fontSize:18,fontWeight:'800',marginBottom:16},
  mi:{borderWidth:1,borderRadius:Radius.md,padding:12,fontSize:14,minHeight:80,textAlignVertical:'top',marginBottom:16},
  dateInputBtn:{borderWidth:1,borderRadius:Radius.md,paddingHorizontal:12,paddingVertical:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:16},
  dateInputText:{fontSize:14,fontWeight:'600'},
  mb:{flexDirection:'row',gap:10},mBtn:{flex:1,paddingVertical:12,borderRadius:Radius.md,alignItems:'center'},mBt:{color:'#fff',fontWeight:'700',fontSize:14},
  retryBtn:{paddingHorizontal:24,paddingVertical:12,borderRadius:Radius.md,alignItems:'center',justifyContent:'center',minWidth:140},
  dRow:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10,borderBottomWidth:1},dAv:{width:36,height:36,borderRadius:18,justifyContent:'center',alignItems:'center'},dAvT:{fontWeight:'700',fontSize:16},dN:{fontSize:14,fontWeight:'600'},dR:{fontSize:12},
  aiBtn:{position:'absolute',bottom:20,right:20,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:16,paddingVertical:12,borderRadius:Radius.lg},aiBtnText:{color:'#fff',fontWeight:'700',fontSize:14},
});
