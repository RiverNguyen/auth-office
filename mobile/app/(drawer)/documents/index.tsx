import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { DrawerActions, useNavigation } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../../src/utils/documentNavigation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../../src/state/AuthContext';
import documentService, { Document, DocStatus } from '../../../src/services/documentService';
import { LightColors, DarkColors, STATUS_CONFIG, URGENCY_CONFIG, Radius, Spacing } from '../../../src/theme';
import { useTheme } from '../../../src/state/ThemeContext';
import OfflineBanner from '../../../src/components/OfflineBanner';
import SkeletonBlock from '../../../src/components/SkeletonBlock';
import MainBottomTabs from '../../../src/components/MainBottomTabs';

const IN_PROGRESS_STATUSES: DocStatus[] = [
  'submitted',
  'reviewing',
  'initial_signing',
  'signing',
  'publishing',
];
const DONE_STATUSES: DocStatus[] = ['approved', 'signed', 'published'];
const SIGNED_STATUSES: DocStatus[] = ['signed'];

type TabKey = 'all' | 'draft' | 'inprogress' | 'done' | 'overdue' | 'rejected';

const TABS: { key: TabKey; label: string; color: string }[] = [
  { key: 'all', label: 'Tất cả', color: '#64748b' },
  { key: 'draft', label: 'Bản nháp', color: '#94a3b8' },
  { key: 'inprogress', label: 'Đang xử lý', color: '#f59e0b' },
  { key: 'done', label: 'Hoàn thành', color: '#10b981' },
  { key: 'overdue', label: 'Quá hạn', color: '#ec4899' },
  { key: 'rejected', label: 'Từ chối', color: '#ef4444' },
];

const formatDate = (d?: string) => {
  if (!d) return '';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

export default function DocumentsIndexScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, hasPermission } = useAuth();
  const { isDark } = useTheme();
  const { width } = useWindowDimensions();
  const colors = isDark ? DarkColors : LightColors;
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);
  const canCreate = hasPermission('DOC_CREATE') && user?.role !== 'EMPLOYEE';

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [docs, setDocs] = useState<Document[]>([]);
  const [search, setSearch] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearch(localSearch);
    }, 300);
    return () => clearTimeout(handler);
  }, [localSearch]);

  const fetchDocs = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      const res = await documentService.getDocuments({
        limit: 100,
        filterType: 'my_documents',
      });
      const list: Document[] = Array.isArray(res)
        ? res
        : Array.isArray((res as any)?.data)
        ? (res as any).data
        : [];
      setDocs(list);
    } catch {
      Alert.alert('Lỗi', 'Không thể tải danh sách văn bản');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchDocs();
  }, [user?.id]);

  const tabCounts = useMemo(
    () => ({
      all: docs.length,
      draft: docs.filter((d) => d.status === 'draft').length,
      inprogress: docs.filter((d) => IN_PROGRESS_STATUSES.includes(d.status)).length,
      done: docs.filter((d) => DONE_STATUSES.includes(d.status)).length,
      overdue: docs.filter((d) => d.status === 'overdue' || d.isOverdue === true).length,
      rejected: docs.filter((d) => d.status === 'rejected').length,
    }),
    [docs],
  );

  const filtered = useMemo(
    () =>
      docs.filter((d) => {
        const matchSearch =
          !search ||
          d.title.toLowerCase().includes(search.toLowerCase()) ||
          d.documentNumber?.toLowerCase().includes(search.toLowerCase());
        const matchTab =
          activeTab === 'all'
            ? true
            : activeTab === 'draft'
              ? d.status === 'draft'
              : activeTab === 'inprogress'
                ? IN_PROGRESS_STATUSES.includes(d.status)
                : activeTab === 'done'
                  ? DONE_STATUSES.includes(d.status)
                  : activeTab === 'overdue'
                    ? (d.status === 'overdue' || d.isOverdue === true)
                    : d.status === 'rejected';
        return matchSearch && matchTab;
      }),
    [docs, search, activeTab],
  );
  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeTab, docs.length]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage]);

  const getPageItems = (page: number, total: number) => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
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

  const onPressCreate = () => {
    if (!canCreate) {
      Alert.alert('Thiếu quyền', 'Bạn không có quyền thực hiện hành động này');
      return;
    }
    router.push('/(drawer)/documents/create' as any);
  };

  const renderDocCard = ({ item: d, index }: { item: Document; index: number }) => {
    const sc = STATUS_CONFIG[d.status] ?? STATUS_CONFIG.draft;
    const uc = URGENCY_CONFIG[d.urgency ?? 'thuong'] ?? URGENCY_CONFIG.thuong;
    const stt = (currentPage - 1) * pageSize + index + 1;

    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => openDocumentDetail(d.id, 'documents')}
        style={[s.card, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={s.cardTopRow}>
          <View style={s.sttPill}>
            <Text style={s.sttText}>#{stt}</Text>
          </View>
          <View style={[s.badge, { backgroundColor: sc.bg }]}>
            <View style={[s.dotIndicator, { backgroundColor: sc.color }]} />
            <Text style={[s.badgeText, { color: sc.color }]}>{sc.label}</Text>
          </View>
        </View>

        <Text numberOfLines={2} style={[s.cardTitle, { color: colors.textPrimary }]}>
          {d.title}
        </Text>

        <View style={s.cardMetaRow}>
          <Text style={[s.docNumber, { color: colors.textSecondary }]}>
            {d.status === 'published' && d.publishNumber ? `Số ban hành: ${d.publishNumber}` : (d.documentNumber || `ID: ${d.id}`)}
          </Text>
          <Text style={[s.dotDivider, { color: colors.textSecondary }]}>•</Text>
          <Text style={[s.docType, { color: colors.textSecondary }]}>
            {d.status === 'published' && d.publishDate 
              ? `Ngày ban hành: ${formatDate(d.publishDate)}` 
              : (d.DocumentType?.name || 'Văn bản')}
          </Text>
        </View>

        <View style={s.cardBottomRow}>
          <View style={s.timeRow}>
            {d.urgency && d.urgency !== 'thuong' && (
              <View style={[s.urgBadge, { backgroundColor: uc.bg, marginRight: 8 }]}>
                <Text style={[s.urgText, { color: uc.color }]}>{uc.label}</Text>
              </View>
            )}
            <Ionicons name="time-outline" size={13} color={colors.textMuted} />
            <Text style={[s.metaText, { color: colors.textMuted }]}>{formatDate(d.updatedAt)}</Text>
          </View>
          <View style={s.viewChip}>
            <Ionicons name="chevron-forward" size={14} color={colors.primary} />
            <Text style={[s.viewText, { color: colors.primary }]}>Xem</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right', 'top']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={[s.header, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <OfflineBanner />
        <View style={[s.tablePanel]}>
          <View style={s.headerTop}>
            <View style={{flex:1}}>
              <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Văn bản của tôi</Text>
              <Text numberOfLines={1} style={[s.headerSub, { color: colors.textSecondary }]}>{user?.fullName} • {docs.length} văn bản · {tabCounts.inprogress} đang xử lý</Text>
            </View>
            {canCreate && (
              <TouchableOpacity 
                onPress={onPressCreate}
                style={[s.headerBtn, {backgroundColor: colors.primary, marginRight: 8}]}
              >
                <Ionicons name="add" size={20} color="#fff" />
                <Text style={s.headerBtnText}>Tạo</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity 
              onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())}
              style={[s.menuBtn, {borderColor: colors.border}]}
            >
              <Ionicons name="menu" size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          
          <View style={[s.searchRow, { backgroundColor: colors.bg, borderColor: colors.border }]}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={localSearch}
              onChangeText={setLocalSearch}
              placeholder="Tìm kiếm nhanh..."
              placeholderTextColor={colors.textMuted}
              style={[s.searchInput, { color: colors.textPrimary }]}
            />
            {localSearch.length > 0 && (
              <TouchableOpacity onPress={() => setLocalSearch('')}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      <View style={[s.tabBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={TABS}
          keyExtractor={(t) => t.key}
          contentContainerStyle={s.tabScroll}
          renderItem={({ item: tab }) => {
            const active = activeTab === tab.key;
            const count = tabCounts[tab.key];
            return (
              <TouchableOpacity
                onPress={() => setActiveTab(tab.key)}
                style={[s.tab, activeTab === tab.key && [s.tabActive, { borderBottomColor: colors.primary }]]}
                activeOpacity={0.7}
              >
                <Text style={[s.tabLabel, activeTab === tab.key && { color: colors.primary, fontWeight: '700' }]}>
                  {tab.label}
                </Text>
                <View style={[s.tabCount, { backgroundColor: activeTab === tab.key ? tab.color : colors.border }]}>
                  <Text style={[s.tabCountText, { color: activeTab === tab.key ? '#fff' : colors.textSecondary }]}>
                    {count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {canCreate && (
      <View style={[s.createWrapper, { alignItems: 'center' }]}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onPressCreate}
          style={[s.createBtn, { width: contentWidth }]}
        >
          <LinearGradient
            colors={[colors.gradientStart, colors.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={s.createGradient}
          >
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={s.createBtnText}>Tạo mới</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
      )}

      {loading && !refreshing ? (
        <View style={[s.loadingWrap, { paddingHorizontal: Spacing.lg, gap: 12 }]}>
          <View style={{ width: contentWidth }}>
            <SkeletonBlock height={92} />
          </View>
          <View style={{ width: contentWidth }}>
            <SkeletonBlock height={92} />
          </View>
          <View style={{ width: contentWidth }}>
            <SkeletonBlock height={92} />
          </View>
        </View>
      ) : (
        <FlatList
          data={paged}
          keyExtractor={(d) => String(d.id)}
          renderItem={renderDocCard}
          contentContainerStyle={[s.list, { alignItems: 'center', paddingBottom: 90 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchDocs(true)}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={s.emptyWrap}>
              <Ionicons name="document-text-outline" size={48} color={colors.textMuted} />
              <Text style={[s.emptyText, { color: colors.textMuted }]}>Không có văn bản nào</Text>
            </View>
          }
        />
      )}
      {filtered.length > pageSize && (
        <View style={[s.paginationWrap, { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border }]}>
          <TouchableOpacity
            style={[s.pageNavBtn, { borderColor: colors.border, backgroundColor: colors.bg }, currentPage <= 1 && s.pageBtnDisabled]}
            disabled={currentPage <= 1}
            onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
          >
            <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
          </TouchableOpacity>

          <View style={s.pageNumbersRow}>
            {getPageItems(currentPage, totalPages).map((p, idx) => {
              if (p === '...') return <Text key={`dots-${idx}`} style={[s.dots, { color: colors.textMuted }]}>…</Text>;
              const active = p === currentPage;
              return (
                <TouchableOpacity
                  key={`p-${p}`}
                  style={[s.pageNumBtn, { borderColor: colors.border, backgroundColor: colors.bg }, active && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => setCurrentPage(p as number)}
                >
                  <Text style={[s.pageNumText, { color: active ? '#fff' : colors.textPrimary }]}>{p}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[s.pageNavBtn, { borderColor: colors.border, backgroundColor: colors.bg }, currentPage >= totalPages && s.pageBtnDisabled]}
            disabled={currentPage >= totalPages}
            onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          >
            <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      )}
      <MainBottomTabs />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { borderBottomWidth: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.md },
  tablePanel: { padding: 4 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.md },
  headerBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  headerTitle: { fontSize: 20, fontWeight: '800', marginBottom: 4 },
  headerSub: { fontSize: 13, marginBottom: 0 },
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, paddingHorizontal: 12, height: 44, gap: 8, borderWidth: 1, marginTop: 10 },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 8 },
  tabBar: { borderBottomWidth: 1 },
  tabScroll: { gap: 4, paddingHorizontal: 8 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: {},
  tabLabel: { fontSize: 12, fontWeight: '600' },
  tabLabelActive: { fontWeight: '700' },
  tabCount: { minWidth: 18, height: 18, borderRadius: 9, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  tabCountText: { fontSize: 10, fontWeight: '700' },
  createWrapper: { paddingHorizontal: Spacing.lg, paddingVertical: 12 },
  createBtn: { borderRadius: Radius.md, overflow: 'hidden' },
  createGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  createBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: 40 },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: { borderRadius: Radius.lg, borderWidth: 1, padding: 12, marginBottom: 10 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sttPill: { backgroundColor: '#eef2ff', borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: '#c7d2fe' },
  sttText: { fontSize: 12, fontWeight: '800', color: '#4f46e5' },
  cardTitle: { fontSize: 15, fontWeight: '800', marginTop: 8, lineHeight: 22 },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap' },
  docNumber: { fontSize: 14, fontWeight: '700' },
  dotDivider: { marginHorizontal: 6, fontWeight: '900' },
  docType: { fontSize: 12 },
  cardBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  metaText: { fontSize: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  dotIndicator: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  viewChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 6 },
  viewText: { fontWeight: '800', fontSize: 12, marginLeft: 2 },
  urgBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  urgText: { fontSize: 11, fontWeight: '600' },
  emptyWrap: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 15 },
  paginationWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: Spacing.lg, marginBottom: 118, marginTop: 14, paddingHorizontal: 10, paddingVertical: 10, borderRadius: Radius.lg },
  pageNavBtn: { width: 36, height: 36, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, backgroundColor: '#f8fafc', alignItems: 'center', justifyContent: 'center' },
  pageBtnDisabled: { opacity: 0.45 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 10 },
  pageNumBtn: { minWidth: 36, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', marginHorizontal: 4 },
  pageNumBtnActive: { backgroundColor: '#eef2ff', borderColor: '#93c5fd' },
  pageNumText: { fontSize: 13, fontWeight: '800' },
  pageNumTextActive: { color: '#fff' },
  dots: { color: '#94a3b8', fontSize: 16, fontWeight: '800', marginHorizontal: 4 },
  menuBtn: { width: 44, height: 44, borderRadius: Radius.md, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
});
