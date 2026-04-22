import React, { useEffect, useState } from 'react';
import {
  Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../src/state/AuthContext';
import signatureService, { PendingSign } from '../../src/services/signatureService';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, URGENCY_CONFIG, Radius, Spacing, Colors } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import { hapticError } from '../../src/utils/feedback';
import MainBottomTabs from '../../src/components/MainBottomTabs';

const formatDate = (d?: string) => {
  if (!d) return '';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

export default function SignaturesPendingScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);
  const [items, setItems] = useState<PendingSign[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;
  const [filterKey, setFilterKey] = useState<'all' | 'urgent'>('all');

  const fetch = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      const list = await signatureService.getPendingSigns();
      setItems(list);
    } catch { Alert.alert('Lỗi', 'Không thể tải danh sách'); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetch(); }, []);
  useFocusEffect(
    React.useCallback(() => {
      fetch(true);
    }, []),
  );
  const filtered = items.filter((x) => (filterKey === 'urgent' ? (x.Document?.urgency ?? 'thuong') !== 'thuong' : true));
  useEffect(() => {
    setCurrentPage(1);
  }, [filtered.length]);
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

  const renderItem = ({ item, index }: { item: PendingSign; index: number }) => {
    const doc = item.Document;
    const uc = URGENCY_CONFIG[doc?.urgency ?? 'thuong'] ?? URGENCY_CONFIG.thuong;
    const stt = (currentPage - 1) * pageSize + index + 1;
    return (
      <TouchableOpacity
        activeOpacity={0.9}
        style={[s.card, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push(`/signatures-detail?id=${item.documentId}&from=signatures` as any)}
      >
        <View style={s.cardHeader}>
          <View style={[s.sttCircle, { borderColor: colors.border }]}>
            <Text style={[s.sttText, { color: colors.textSecondary }]}>{stt}</Text>
          </View>
          {doc?.urgency && doc.urgency !== 'thuong' ? (
            <View style={[s.urgBadge, { backgroundColor: uc.bg }]}>
              <Text style={[s.urgText, { color: uc.color }]}>{uc.label}</Text>
            </View>
          ) : (
            <View style={[s.statusBadge, { backgroundColor: isDark ? 'rgba(59,130,246,0.1)' : '#eff6ff' }]}>
              <View style={[s.dotSmall, { backgroundColor: colors.primary }]} />
              <Text style={[s.statusBadgeText, { color: colors.primary }]}>Chờ ký duyệt</Text>
            </View>
          )}
        </View>

        <Text style={[s.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>{doc?.title}</Text>

        <View style={s.cardMetaRow}>
          <Ionicons name="document-text-outline" size={14} color={colors.primary} />
          <Text style={[s.docNumber, { color: colors.primary }]}>{doc?.documentNumber ?? `VB-${item.documentId}`}</Text>
          {doc?.DocumentType?.name ? <Text style={[s.dotDivider, { color: colors.border }]}>•</Text> : null}
          {doc?.DocumentType?.name ? <Text style={[s.docType, { color: colors.textSecondary }]}>{doc.DocumentType.name}</Text> : null}
        </View>

        <View style={s.cardMainRow}>
          <View style={s.cardInfoCol}>
            <View style={s.userInfoRow}>
              <Ionicons name="person-circle-outline" size={16} color={colors.textMuted} />
              <Text style={[s.creatorText, { color: colors.textSecondary }]} numberOfLines={1}>{doc?.Creator?.fullName ?? '—'}</Text>
            </View>
            <View style={s.dateRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
              <Text style={[s.dateText, { color: colors.textMuted }]}>{formatDate(doc?.createdAt)}</Text>
            </View>
          </View>

          <View style={s.cardActionsCol}>
            <TouchableOpacity 
              style={[s.actionBtnMain, { backgroundColor: colors.primary }]} 
              onPress={() => router.push(`/signatures-detail?id=${item.documentId}&from=signatures` as any)}
            >
              <Text style={s.actionBtnText}>Xem</Text>
              <Ionicons name="chevron-forward" size={14} color="#fff" />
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
        <View style={[s.tablePanel, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Chờ ký duyệt</Text>
        <Text style={[s.headerSub, { color: colors.textSecondary }]}>{user?.fullName} — {user?.roleName} | {filtered.length} văn bản</Text>
        <View style={s.filterRow}>
          <TouchableOpacity style={[s.filterBtn, { backgroundColor: colors.card, borderColor: colors.border }, filterKey === 'all' && { backgroundColor: colors.primaryBg, borderColor: colors.primaryLight }]} onPress={() => setFilterKey('all')}><Text style={[s.filterText, { color: colors.textSecondary }, filterKey === 'all' && { color: colors.primary }]}>Tất cả</Text></TouchableOpacity>
          <TouchableOpacity style={[s.filterBtn, { backgroundColor: colors.card, borderColor: colors.border }, filterKey === 'urgent' && { backgroundColor: colors.primaryBg, borderColor: colors.primaryLight }]} onPress={() => setFilterKey('urgent')}><Text style={[s.filterText, { color: colors.textSecondary }, filterKey === 'urgent' && { color: colors.primary }]}>Mức khẩn</Text></TouchableOpacity>
        </View>
        </View>
      </View>
      <FlatList
        data={paged}
        keyExtractor={(i) => String(i.id)}
        renderItem={renderItem}
        contentContainerStyle={[s.list, { alignItems: 'center', paddingBottom: 120 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(true)} colors={[colors.primary]} />}
        ListEmptyComponent={<View style={s.emptyWrap}><Ionicons name="document-text-outline" size={48} color={colors.textMuted} /><Text style={[s.emptyText, { color: colors.textMuted }]}>Không có văn bản chờ ký</Text></View>}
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
              if (p === '...') {
                return <Text key={`dots-${idx}`} style={s.dots}>…</Text>;
              }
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
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.sm },
  tablePanel: { borderWidth: 1, borderRadius: Radius.lg, padding: 12 },
  headerTitle: { fontSize: 20, fontWeight: '800' },
  headerSub: { fontSize: 13, marginTop: 4 },
  filterRow: { flexDirection: 'row', marginTop: 12, gap: 8 },
  filterBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1 },
  filterText: { fontSize: 13, fontWeight: '700' },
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
  actionBtnMain: { borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 6, elevation: 2 },
  actionBtnText: { color: '#fff', fontSize: 13, fontWeight: '800', marginLeft: 4 },
  emptyWrap: { alignItems: 'center', paddingVertical: 80, gap: 12 },
  emptyText: { fontSize: 16, fontWeight: '600' },
  paginationWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: Spacing.lg, marginBottom: 118, marginTop: 12, paddingVertical: 12 },
  pageNavBtn: { width: 40, height: 40, borderWidth: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pageBtnDisabled: { opacity: 0.4 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12 },
  pageNumBtn: { minWidth: 40, height: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  pageNumBtnActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  pageNumText: { fontSize: 14, fontWeight: '800' },
  pageNumTextActive: { color: '#ffffff' },
  dots: { fontSize: 16, fontWeight: '800', marginHorizontal: 6 },
});
