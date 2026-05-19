import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../src/utils/documentNavigation';
import { useAuth } from '../../src/state/AuthContext';
import publishingService, { PendingPublish } from '../../src/services/publishingService';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, URGENCY_CONFIG, Radius, Spacing, Colors } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import { hapticError, hapticSuccess } from '../../src/utils/feedback';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import AppAlertModal from '../../src/components/AppAlertModal';

const formatDate = (d?: string) => {
  if (!d) return '';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

export default function PublishingPendingScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);
  const [items, setItems] = useState<PendingPublish[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [publishNumber, setPublishNumber] = useState('');
  const [publishDateInput, setPublishDateInput] = useState('');
  const [publishDate, setPublishDate] = useState<Date>(new Date());
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;
  const [filterKey, setFilterKey] = useState<'all' | 'urgent'>('all');
  const [alert, setAlert] = useState<{ visible: boolean; title: string; message: string; variant: 'info' | 'success' | 'error' }>({
    visible: false,
    title: '',
    message: '',
    variant: 'info'
  });

  const fetch = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      const list = await publishingService.getPendingPublishes();
      setItems(list);
    } catch { 
      setAlert({ visible: true, title: 'Lỗi', message: 'Không thể tải danh sách', variant: 'error' }); 
    }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetch(); }, []);
  useEffect(() => {
    setCurrentPage(1);
  }, [items.length, filterKey]);
  const filtered = items.filter((x) => (filterKey === 'urgent' ? (x.urgency ?? 'thuong') !== 'thuong' : true));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getPageItems = (page: number, total: number) => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const items: Array<number | '...'> = [];
    const push = (v: number | '...') => {
      if (items.length === 0 || items[items.length - 1] !== v) items.push(v);
    };
    push(1);
    if (page > 3) push('...');
    const start = Math.max(2, page - 1);
    const end = Math.min(total - 1, page + 1);
    for (let p = start; p <= end; p += 1) push(p);
    if (page < total - 2) push('...');
    push(total);
    return items;
  };

  const handlePublish = async () => {
    if (!selectedId) return;
    const parseDate = (text: string) => {
      const raw = text.trim();
      if (!raw) return null;
      const match = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (match) {
        const d = Number(match[1]);
        const m = Number(match[2]);
        const y = Number(match[3]);
        const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
        if (
          Number.isNaN(dt.getTime())
          || dt.getDate() !== d
          || dt.getMonth() !== m - 1
          || dt.getFullYear() !== y
        ) return null;
        return dt.toISOString();
      }
      const iso = new Date(raw);
      if (Number.isNaN(iso.getTime())) return null;
      return iso.toISOString();
    };
    if (!publishNumber.trim()) {
      setAlert({ visible: true, title: 'Thiếu số ban hành', message: 'Vui lòng nhập số ban hành.', variant: 'error' });
      return;
    }
    const publishDate = parseDate(publishDateInput);
    if (!publishDate) {
      setAlert({ visible: true, title: 'Ngày ban hành không hợp lệ', message: 'Vui lòng chọn hoặc nhập theo định dạng dd/mm/yyyy.', variant: 'error' });
      return;
    }
    try {
      await publishingService.publishDoc(selectedId, {
        publishNumber: publishNumber.trim(),
        publishDate,
      });
      await hapticSuccess();
      setShowModal(false);
      setPublishNumber('');
      setPublishDateInput('');
      setAlert({ visible: true, title: 'Thành công', message: 'Văn bản đã được ban hành', variant: 'success' });
      fetch();
    } catch { 
      await hapticError(); 
      setAlert({ visible: true, title: 'Lỗi', message: 'Không thể ban hành văn bản', variant: 'error' }); 
    }
  };

  const renderItem = ({ item, index }: { item: PendingPublish; index: number }) => {
    const uc = URGENCY_CONFIG[item.urgency ?? 'thuong'] ?? URGENCY_CONFIG.thuong;
    const stt = (currentPage - 1) * pageSize + index + 1;
    return (
      <TouchableOpacity 
        activeOpacity={0.9} 
        style={[s.card, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => openDocumentDetail(item.documentId ?? item.id, 'publishing')}
      >
        <View style={s.cardHeader}>
          <View style={[s.sttCircle, { borderColor: colors.border }]}>
            <Text style={[s.sttText, { color: colors.textSecondary }]}>{stt}</Text>
          </View>
          {item.urgency && item.urgency !== 'thuong' ? (
            <View style={[s.urgBadge, { backgroundColor: uc.bg }]}>
              <Text style={[s.urgText, { color: uc.color }]}>{uc.label}</Text>
            </View>
          ) : (
            <View style={[s.statusBadge, { backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#ecfdf5' }]}>
              <View style={[s.dotSmall, { backgroundColor: '#10b981' }]} />
              <Text style={[s.statusBadgeText, { color: '#059669' }]}>Chờ ban hành</Text>
            </View>
          )}
        </View>

        <Text style={[s.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>{item.title}</Text>

        <View style={s.cardMetaRow}>
          <Ionicons name="document-outline" size={14} color={colors.primary} />
          <Text style={[s.docNumber, { color: colors.primary }]}>{item.documentNumber || `ID: ${item.id}`}</Text>
          <Text style={[s.dotDivider, { color: colors.border }]}>•</Text>
          <Text style={[s.docType, { color: colors.textSecondary }]}>{item.DocumentType?.name || 'Văn bản'}</Text>
        </View>

        <View style={s.cardMainRow}>
          <View style={s.cardInfoCol}>
            <View style={s.userInfoRow}>
              <Ionicons name="person-circle-outline" size={16} color={colors.textMuted} />
              <Text style={[s.creatorText, { color: colors.textSecondary }]} numberOfLines={1}>{item.Creator?.fullName ?? '—'}</Text>
            </View>
            <View style={s.dateRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
              <Text style={[s.dateText, { color: colors.textMuted }]}>{formatDate(item.createdAt)}</Text>
            </View>
          </View>

          <View style={s.cardActionsCol}>
            <TouchableOpacity 
              style={[s.actionBtnMain, { backgroundColor: colors.success }]} 
              onPress={(e) => {
                e?.stopPropagation?.();
                setSelectedId(item.documentId ?? item.id);
                const now = new Date();
                setPublishDate(now);
                setPublishDateInput(formatDate(now.toISOString()));
                setShowModal(true);
              }}
            >
              <Ionicons name="send" size={14} color="#fff" />
              <Text style={s.actionBtnText}>Ban hành</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[s.actionBtnSub, { borderColor: colors.primary }]} 
              onPress={(e) => {
                e?.stopPropagation?.();
                openDocumentDetail(item.documentId ?? item.id, 'publishing');
              }}
            >
              <Ionicons name="eye-outline" size={14} color={colors.primary} />
              <Text style={[s.actionBtnSubText, { color: colors.primary }]}>Chi tiết</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  if (loading) return (
    <View style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg }]}>
      <View style={{ height: 12 }} />
      <SkeletonBlock height={90} />
      <View style={{ height: 12 }} />
      <SkeletonBlock height={90} />
      <View style={{ height: 12 }} />
      <SkeletonBlock height={90} />
    </View>
  );

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      <View style={[s.header, { alignItems: 'center' }]}>
        <View style={[s.tablePanel, { width: contentWidth, backgroundColor: isDark ? colors.card : '#f0fdf4', borderColor: isDark ? colors.border : '#dcfce7' }]}>
          <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Chờ ban hành</Text>
          <Text style={[s.headerSub, { color: colors.textSecondary }]}>{user?.fullName} | {items.length} văn bản</Text>
          <View style={s.summaryRow}>
            <View style={[s.summaryCard, { backgroundColor: colors.card, borderColor: isDark ? colors.border : '#dcfce7' }]}>
              <Text style={[s.summaryValue, { color: colors.success }]}>{items.length}</Text>
              <Text style={[s.summaryLabel, { color: colors.textSecondary }]}>Chờ ban hành</Text>
            </View>
            <View style={[s.summaryCard, { backgroundColor: colors.card, borderColor: isDark ? colors.border : '#dcfce7' }]}>
              <Text style={[s.summaryValue, { color: colors.error }]}>{items.filter((i) => (i.urgency ?? 'thuong') !== 'thuong').length}</Text>
              <Text style={[s.summaryLabel, { color: colors.textSecondary }]}>Mức khẩn</Text>
            </View>
          </View>
          <View style={s.filterRow}>
            <TouchableOpacity style={[s.filterBtn, { backgroundColor: colors.card, borderColor: colors.border }, filterKey === 'all' && { backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#f0fdf4', borderColor: colors.success }]} onPress={() => setFilterKey('all')}><Text style={[s.filterText, { color: colors.textSecondary }, filterKey === 'all' && { color: colors.success }]}>Tất cả</Text></TouchableOpacity>
            <TouchableOpacity style={[s.filterBtn, { backgroundColor: colors.card, borderColor: colors.border }, filterKey === 'urgent' && { backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : '#f0fdf4', borderColor: colors.success }]} onPress={() => setFilterKey('urgent')}><Text style={[s.filterText, { color: colors.textSecondary }, filterKey === 'urgent' && { color: colors.success }]}>Mức khẩn</Text></TouchableOpacity>
          </View>
        </View>
      </View>
      <FlatList
        data={paged}
        keyExtractor={(i) => String(i.id)}
        renderItem={renderItem}
        contentContainerStyle={[s.list, { alignItems: 'center', paddingBottom: 120 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(true)} colors={[colors.primary]} />}
        ListEmptyComponent={<View style={s.emptyWrap}><Ionicons name="send-outline" size={48} color={colors.textMuted} /><Text style={[s.emptyText, { color: colors.textMuted }]}>Không có văn bản chờ ban hành</Text></View>}
        windowSize={7}
        removeClippedSubviews
        initialNumToRender={8}
      />
      {filtered.length > pageSize && (
        <View style={s.paginationWrap}>
          <TouchableOpacity
            style={[s.pageNavBtn, currentPage <= 1 && s.pageBtnDisabled]}
            disabled={currentPage <= 1}
            onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
          >
            <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={s.pageNumbersRow}>
            {getPageItems(currentPage, totalPages).map((p, idx) => {
              if (p === '...') return <Text key={`dots-${idx}`} style={s.dots}>…</Text>;
              const active = p === currentPage;
              return (
                <TouchableOpacity
                  key={`p-${p}`}
                  style={[s.pageNumBtn, active && s.pageNumBtnActive]}
                  onPress={() => setCurrentPage(p)}
                >
                  <Text style={[s.pageNumText, active && s.pageNumTextActive]}>{p}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[s.pageNavBtn, currentPage >= totalPages && s.pageBtnDisabled]}
            disabled={currentPage >= totalPages}
            onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          >
            <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      )}
      <MainBottomTabs />
      <AppAlertModal
        visible={alert.visible}
        title={alert.title}
        message={alert.message}
        variant={alert.variant}
        onClose={() => setAlert({ ...alert, visible: false })}
      />
      <Modal visible={showModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Ban hành văn bản</Text>
            <Text style={[s.modalSub, { color: colors.textSecondary }]}>Nhập số ban hành (tùy chọn)</Text>
            <TextInput value={publishNumber} onChangeText={setPublishNumber} placeholder="Số ban hành..." placeholderTextColor={colors.textMuted} style={[s.modalInput, { backgroundColor: isDark ? colors.bg : '#f8fafc', color: colors.textPrimary, borderColor: colors.border }]} />
            <Text style={[s.modalSub, { color: colors.textSecondary, marginTop: 10, marginBottom: 6 }]}>Ngày ban hành (dd/mm/yyyy)</Text>
            <TouchableOpacity style={[s.dateInputBtn, { backgroundColor: isDark ? colors.bg : '#f8fafc', borderColor: colors.border }]} onPress={() => setDatePickerOpen(true)}>
              <Text style={[s.dateInputText, { color: colors.textPrimary }]}>{publishDateInput || 'Chọn ngày ban hành'}</Text>
              <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
            {datePickerOpen && (
              <DateTimePicker
                value={publishDate}
                mode="date"
                display="default"
                onChange={(_event, selected) => {
                  setDatePickerOpen(false);
                  if (!selected) return;
                  setPublishDate(selected);
                  setPublishDateInput(formatDate(selected.toISOString()));
                }}
              />
            )}
            <View style={s.modalBtns}>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.border }]} onPress={() => { setShowModal(false); setPublishNumber(''); setPublishDateInput(''); setDatePickerOpen(false); }}>
                <Text style={[s.modalBtnText, { color: colors.textSecondary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, { backgroundColor: colors.success }]} onPress={handlePublish}>
                <Text style={s.modalBtnText}>Ban hành</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.sm },
  tablePanel: { borderWidth: 1, borderRadius: Radius.lg, padding: 12, elevation: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  headerSub: { fontSize: 13, marginBottom: 12 },
  summaryRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  summaryCard: { flex: 1, borderWidth: 1, borderRadius: Radius.md, padding: 10, alignItems: 'center' },
  summaryValue: { fontSize: 20, fontWeight: '800' },
  summaryLabel: { fontSize: 11, marginTop: 2 },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1 },
  filterText: { fontSize: 12, fontWeight: '700' },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: 40 },
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: 16, marginBottom: 12, elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sttCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  sttText: { fontSize: 11, fontWeight: '800' },
  urgBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  urgText: { fontSize: 10, fontWeight: '800' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  dotSmall: { width: 6, height: 6, borderRadius: 3 },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  cardTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8, lineHeight: 22 },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  docNumber: { fontSize: 13, fontWeight: '700' },
  dotDivider: { fontSize: 12 },
  docType: { fontSize: 12, fontWeight: '600' },
  cardMainRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  cardInfoCol: { flex: 1, gap: 4 },
  userInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  creatorText: { fontSize: 13, fontWeight: '600' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateText: { fontSize: 12, fontWeight: '500' },
  cardActionsCol: { alignItems: 'flex-end', gap: 8 },
  actionBtnMain: { borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6, elevation: 2 },
  actionBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  actionBtnSub: { borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1 },
  actionBtnSubText: { fontSize: 12, fontWeight: '800' },
  emptyWrap: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: Radius.xl, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  modalSub: { fontSize: 13, marginBottom: 12 },
  modalInput: { borderWidth: 1, borderRadius: Radius.md, padding: 12, fontSize: 14, marginBottom: 12 },
  dateInputBtn: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateInputText: { fontSize: 14, fontWeight: '600' },
  modalBtns: { flexDirection: 'row', marginTop: 20, gap: 10 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  paginationWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: Spacing.lg, marginBottom: 118, marginTop: 6, paddingHorizontal: 10, paddingVertical: 10 },
  pageNavBtn: { width: 36, height: 36, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  pageBtnDisabled: { opacity: 0.45 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 10 },
  pageNumBtn: { minWidth: 36, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  pageNumBtnActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  pageNumText: { fontSize: 13, fontWeight: '800' },
  pageNumTextActive: { color: '#ffffff' },
  dots: { color: '#94a3b8', fontSize: 16, fontWeight: '800', marginHorizontal: 4 },
});
