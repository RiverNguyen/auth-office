import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../src/utils/documentNavigation';
import documentService, { Document } from '../../src/services/documentService';
import { useTheme } from '../../src/state/ThemeContext';
import { useAuth } from '../../src/state/AuthContext';
import { LightColors, DarkColors, STATUS_CONFIG, Radius, Spacing } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import AppAlertModal from '../../src/components/AppAlertModal';
import { isCompanyWideDocumentAdminUsername } from '../../src/utils/personalDocumentScope';

const formatDate = (d?: string) => {
  if (!d) return '';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

type ArchiveTab = 'incoming' | 'outgoing' | 'all';

export default function ArchiveScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 700);

  const canViewAll = useMemo(() => {
    const role = (user?.role ?? '').toUpperCase();
    if (role === 'ADMIN') {
      return isCompanyWideDocumentAdminUsername(user?.username ?? user?.id);
    }
    return role === 'DIRECTOR' || role === 'MANAGER';
  }, [user?.role, user?.username, user?.id]);

  const [activeTab, setActiveTab] = useState<ArchiveTab>('incoming');
  const [docs, setDocs] = useState<Document[]>([]);
  const [incomingCount, setIncomingCount] = useState(0);
  const [outgoingCount, setOutgoingCount] = useState(0);
  const [allCount, setAllCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearch(localSearch);
    }, 300);
    return () => clearTimeout(handler);
  }, [localSearch]);
  const [alert, setAlert] = useState<{ visible: boolean; title: string; message: string; variant: 'info' | 'success' | 'error' }>({
    visible: false,
    title: '',
    message: '',
    variant: 'info'
  });

  const fetch = async (tab: ArchiveTab, isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      
      const filterType = tab === 'all' ? 'managed_all' : tab;
      
      const [incomingRes, outgoingRes, allRes] = await Promise.all([
        documentService.getDocuments({ limit: 100, filterType: 'incoming' }),
        documentService.getDocuments({ limit: 100, filterType: 'outgoing' }),
        canViewAll ? documentService.getDocuments({ limit: 100, filterType: 'managed_all' }) : Promise.resolve({ data: [] }),
      ]);
      
      const incomingList = Array.isArray(incomingRes?.data) ? incomingRes.data : Array.isArray(incomingRes) ? incomingRes : [];
      const outgoingList = Array.isArray(outgoingRes?.data) ? outgoingRes.data : Array.isArray(outgoingRes) ? outgoingRes : [];
      const allList = Array.isArray(allRes?.data) ? allRes.data : Array.isArray(allRes) ? allRes : [];

      setIncomingCount(incomingList.length);
      setOutgoingCount(outgoingList.length);
      setAllCount(allList.length);
      
      if (tab === 'incoming') setDocs(incomingList);
      else if (tab === 'outgoing') setDocs(outgoingList);
      else setDocs(allList);

    } catch (err) { 
      console.error(err);
      setAlert({ visible: true, title: 'Lỗi', message: 'Không thể tải dữ liệu', variant: 'error' }); 
    }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetch(activeTab); }, [activeTab]);

  const filtered = useMemo(() =>
    docs.filter((d) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (d.title || '').toLowerCase().includes(q) || (d.documentNumber || '').toLowerCase().includes(q);
    }),
  [docs, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeTab, docs.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getPageItems = (page: number, total: number) => {
    if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
    const items: Array<number | '...'> = [];
    const pushVal = (v: number | '...') => { if (items.length === 0 || items[items.length - 1] !== v) items.push(v); };
    pushVal(1);
    if (page > 3) pushVal('...');
    const start = Math.max(2, page - 1);
    const end = Math.min(total - 1, page + 1);
    for (let p = start; p <= end; p += 1) pushVal(p);
    if (page < total - 2) pushVal('...');
    pushVal(total);
    return items;
  };

  const renderItem = ({ item: d, index }: { item: Document; index: number }) => {
    const sc = STATUS_CONFIG[d.status] ?? STATUS_CONFIG.draft;
    const stt = (currentPage - 1) * pageSize + index + 1;
    return (
      <TouchableOpacity
        activeOpacity={0.8}
        style={[s.card, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => openDocumentDetail(d.id, 'archive')}
      >
        <View style={s.cardTopRow}>
          <View style={[s.sttPill, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Text style={[s.sttText, { color: colors.textSecondary }]}>#{stt}</Text>
          </View>
          <View style={[s.badge, { backgroundColor: sc.bg }]}>
            <View style={[s.dotIndicator, { backgroundColor: sc.color }]} />
            <Text style={[s.badgeText, { color: sc.color }]}>{sc.label}</Text>
          </View>
        </View>

        <Text style={[s.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>{d.title}</Text>

        <View style={s.cardMetaRow}>
          <Text style={[s.docNumber, { color: colors.primary }]}>
            {d.status === 'published' && d.publishNumber ? `Số ban hành: ${d.publishNumber}` : (d.documentNumber || `ID: ${d.id}`)}
          </Text>
          <Text style={[s.dotDivider, { color: colors.textMuted }]}>•</Text>
          <Text style={[s.docType, { color: colors.textSecondary }]}>
            {d.status === 'published' && d.publishDate 
              ? `Ngày ban hành: ${formatDate(d.publishDate)}` 
              : (d.DocumentType?.name || 'Văn bản')}
          </Text>
        </View>

        <View style={s.cardBottomRow}>
          <View style={s.timeRow}>
             <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
             <Text style={[s.metaText, { color: colors.textSecondary }]}>{formatDate(d.updatedAt || d.createdAt)}</Text>
          </View>
          <View style={[s.viewChip, { borderColor: colors.primary, backgroundColor: colors.primary + '10' }]}>
            <Text style={[s.viewText, { color: colors.primary }]}>Xem chi tiết</Text>
            <Ionicons name="chevron-forward" size={12} color={colors.primary} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  if (loading && !refreshing) return (
    <View style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg, gap: 12 }]}>
      <SkeletonBlock height={140} />
      <SkeletonBlock height={100} />
      <SkeletonBlock height={100} />
      <SkeletonBlock height={100} />
    </View>
  );

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      <View style={[s.header, { alignItems: 'center' }]}>
        <View style={[s.tablePanel, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Lưu trữ văn bản</Text>
          <View style={[s.tabContainer, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            {canViewAll && (
              <TouchableOpacity onPress={() => setActiveTab('all')} style={[s.tabBtn, activeTab === 'all' && s.tabBtnActive, { borderColor: activeTab === 'all' ? colors.primary : 'transparent' }]}>
                <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'all' && { color: colors.primary }]}>Tất cả ({allCount})</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => setActiveTab('incoming')} style={[s.tabBtn, activeTab === 'incoming' && s.tabBtnActive, { borderColor: activeTab === 'incoming' ? colors.primary : 'transparent' }]}>
              <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'incoming' && { color: colors.primary }]}>Đến ({incomingCount})</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setActiveTab('outgoing')} style={[s.tabBtn, activeTab === 'outgoing' && s.tabBtnActive, { borderColor: activeTab === 'outgoing' ? colors.primary : 'transparent' }]}>
              <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'outgoing' && { color: colors.primary }]}>Đi ({outgoingCount})</Text>
            </TouchableOpacity>
          </View>
          <View style={[s.searchRow, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput value={localSearch} onChangeText={setLocalSearch} placeholder="Tìm kiếm nhanh..." placeholderTextColor={colors.textMuted} style={[s.searchInput, { color: colors.textPrimary }]} />
            {localSearch.length > 0 && <TouchableOpacity onPress={() => setLocalSearch('')}><Ionicons name="close-circle" size={18} color={colors.textMuted} /></TouchableOpacity>}
          </View>
        </View>
      </View>

      <FlatList
        data={paged}
        keyExtractor={(d) => String(d.id)}
        renderItem={renderItem}
        contentContainerStyle={[s.list, { alignItems: 'center', paddingBottom: 100 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(activeTab, true)} colors={[colors.primary]} />}
        ListEmptyComponent={<View style={s.emptyWrap}><Ionicons name="search-outline" size={48} color={colors.textMuted} /><Text style={[s.emptyText, { color: colors.textMuted }]}>Không tìm thấy văn bản</Text></View>}
        windowSize={5}
        removeClippedSubviews
      />

      {filtered.length > pageSize && (
        <View style={s.paginationWrap}>
          <TouchableOpacity
            style={[s.pageNavBtn, { borderColor: colors.border }, currentPage <= 1 && s.pageBtnDisabled]}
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
                <TouchableOpacity key={`p-${idx}`} style={[s.pageNumBtn, { backgroundColor: colors.card, borderColor: colors.border }, active && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setCurrentPage(p as number)}>
                  <Text style={[s.pageNumText, { color: colors.textPrimary }, active && { color: '#fff' }]}>{p}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[s.pageNavBtn, { borderColor: colors.border }, currentPage >= totalPages && s.pageBtnDisabled]}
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
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.sm },
  tablePanel: { borderWidth: 1, borderRadius: Radius.xl, padding: 16, elevation: 2, shadowColor: '#000', shadowOffset:{width:0, height:2}, shadowOpacity: 0.05, shadowRadius: 8 },
  headerTitle: { fontSize: 22, fontWeight: '900', marginBottom: 16 },
  
  tabContainer: { flexDirection: 'row', borderRadius: Radius.lg, borderWidth: 1, padding: 4, marginBottom: 16, gap: 4 },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: Radius.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { backgroundColor: 'transparent' },
  tabText: { fontSize: 13, fontWeight: '800' },
  
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.lg, paddingHorizontal: 12, height: 48, gap: 10, borderWidth: 1 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  
  list: { paddingHorizontal: Spacing.lg },
  card: { borderRadius: Radius.xl, borderWidth: 1, padding: 18, marginBottom: 12, elevation: 1 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sttPill: { borderRadius: Radius.md, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1 },
  sttText: { fontSize: 11, fontWeight: '800' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  dotIndicator: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  
  cardTitle: { fontSize: 17, fontWeight: '800', marginTop: 12, lineHeight: 24 },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 6 },
  docNumber: { fontSize: 13, fontWeight: '800' },
  dotDivider: { fontSize: 16, fontWeight: '900', opacity: 0.3 },
  docType: { fontSize: 13, fontWeight: '600' },
  
  cardBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#00000008' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12, fontWeight: '700' },
  
  viewChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  viewText: { fontWeight: '800', fontSize: 12 },
  
  emptyWrap: { alignItems: 'center', paddingVertical: 100, gap: 16 },
  emptyText: { fontSize: 16, fontWeight: '700' },
  
  paginationWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 118, marginTop: 16 },
  pageNavBtn: { width: 36, height: 36, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pageBtnDisabled: { opacity: 0.3 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 8 },
  pageNumBtn: { minWidth: 36, height: 36, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 3 },
  pageNumText: { fontSize: 13, fontWeight: '800' },
  dots: { fontSize: 16, fontWeight: '800', marginHorizontal: 4 },
});
