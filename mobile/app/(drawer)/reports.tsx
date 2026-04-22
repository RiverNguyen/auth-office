import React, { useEffect, useState } from 'react';
import {
  RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions, TouchableOpacity, Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../src/state/AuthContext';
import archiveService, { ArchiveReportData } from '../../src/services/archiveService';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing, Colors } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import DepartmentEmployeeChart from '../../src/components/DepartmentEmployeeChart';

const TYPE_COLORS = [Colors.info, Colors.violet, Colors.cyan, Colors.amber, Colors.error, Colors.success];

export default function ReportsScreen() {
  const { hasPermission } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);

  const [report, setReport] = useState<ArchiveReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  const [showYearMenu, setShowYearMenu] = useState(false);
  const canViewReports = hasPermission('DOC_VIEW');

  const fetchReports = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      const data = await archiveService.getReports(filterYear);
      setReport(data ?? null);
    } catch (e: any) {
      const msg = e?.response?.data?.message ?? e?.message ?? '';
      setError(typeof msg === 'string' ? msg : 'Không thể tải dữ liệu báo cáo');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchReports();
  }, [filterYear]);

  if (!canViewReports) {
    return (
      <SafeAreaView style={[s.container, s.center, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Text style={[s.errorText, { color: colors.error }]}>Bạn không có quyền truy cập báo cáo.</Text>
        <Text style={[s.empty, { color: colors.textMuted }]}>Vui lòng liên hệ quản trị viên.</Text>
        <MainBottomTabs />
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg }]} edges={['left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={{ height: 90 }}><SkeletonBlock height={90} /></View>
        <View style={{ height: 110, marginTop: 12 }}><SkeletonBlock height={110} /></View>
        <View style={{ height: 110, marginTop: 12 }}><SkeletonBlock height={110} /></View>
        <View style={{ height: 220, marginTop: 12 }}><SkeletonBlock height={220} /></View>
      </SafeAreaView>
    );
  }

  const summary = report?.summary ?? { total: 0, published: 0, pending: 0, rejected: 0 };
  const monthlyStats = Array.isArray(report?.monthlyStats) ? report.monthlyStats : [];
  const typeStats = Array.isArray(report?.typeStats) ? report.typeStats : [];
  const deptStats = Array.isArray(report?.deptStats) ? report.deptStats : [];

  const maxMonthly = (() => {
    if (!monthlyStats.length) return 1;
    const mx = Math.max(...monthlyStats.map((m) => (Number(m?.published) || 0) + (Number(m?.pending) || 0)), 0);
    return mx || 1;
  })();

  const typeTotal = typeStats.reduce((acc, t) => acc + (Number(t?.count) || 0), 0);

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        style={s.container}
        contentContainerStyle={[s.content, { alignItems: 'center', paddingBottom: 90 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchReports(true)} colors={[colors.primary]} />}
      >
        <OfflineBanner />
        <View style={{ width: contentWidth }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <View>
              <Text style={[s.title, { color: colors.textPrimary }]}>Báo cáo thống kê</Text>
              <Text style={[s.subtitle, { color: colors.textSecondary, marginBottom: 0 }]}>Tổng quan văn bản trong {filterYear}</Text>
            </View>
            <TouchableOpacity 
              style={[s.yearTrigger, { backgroundColor: colors.card, borderColor: colors.border }]} 
              onPress={() => setShowYearMenu(true)}
            >
              <Text style={[s.yearTriggerText, { color: colors.textPrimary }]}>{filterYear}</Text>
              <Ionicons name="calendar-outline" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <Modal transparent visible={showYearMenu} animationType="fade" onRequestClose={() => setShowYearMenu(false)}>
            <TouchableOpacity style={s.modalOverlay} activeOpacity={1} onPress={() => setShowYearMenu(false)}>
              <View style={[s.yearDropdown, { backgroundColor: colors.card, borderColor: colors.border, top: 120, right: Spacing.lg }]}>
                <ScrollView style={{ maxHeight: 200 }} bounces={false}>
                  {Array.from({ length: 1 + (new Date().getFullYear() - 2024) }, (_, i) => 2024 + i).map(y => (
                    <TouchableOpacity key={y} style={[s.yearOption, filterYear === y && { backgroundColor: colors.primary + '15' }]} onPress={() => { setFilterYear(y); setShowYearMenu(false); }}>
                      <Text style={[s.yearOptionText, { color: filterYear === y ? colors.primary : colors.textPrimary }]}>{y}</Text>
                      {filterYear === y && <Ionicons name="checkmark" size={14} color={colors.primary} />}
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </TouchableOpacity>
          </Modal>

          {error ? (
            <Text style={[s.errorText, { color: colors.error }]} numberOfLines={2}>
              Lỗi tải báo cáo: {error}
            </Text>
          ) : null}


          <View style={[s.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Văn bản theo tháng</Text>
            {monthlyStats.length > 0 ? (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.monthChartRow}
                >
                  {monthlyStats.map((m, idx) => {
                    const published = Number(m?.published) || 0;
                    const pending = Number(m?.pending) || 0;
                    const total = published + pending;
                    const h = Math.round((total / maxMonthly) * 140);
                    const pubH = total > 0 ? Math.round((published / total) * h) : 0;
                    const pendingH = Math.max(0, h - pubH);
                    return (
                      <View key={`${String(m?.month ?? '')}-${idx}`} style={s.monthCol}>
                        <View style={[s.monthBarOuter, { backgroundColor: colors.borderLight }]}>
                          {pendingH > 0 && <View style={[s.monthPending, { height: pendingH, backgroundColor: colors.warning }]} />}
                          {pubH > 0 && <View style={[s.monthPublished, { height: pubH, backgroundColor: colors.success }]} />}
                          {!h && <View style={s.monthEmpty} />}
                        </View>
                        <Text style={[s.monthLabel, { color: colors.textMuted }]}>{String(m?.month ?? '').replace('Tháng ', 'T')}</Text>
                      </View>
                    );
                  })}
                </ScrollView>
                <View style={s.legendRow}>
                  <Text style={[s.legendItem, { color: colors.success }]}>■ Đã ban hành</Text>
                  <Text style={[s.legendItem, { color: colors.warning }]}>■ Đang xử lý</Text>
                </View>
              </>
            ) : (
              <Text style={[s.empty, { color: colors.textMuted }]}>Chưa có dữ liệu theo tháng</Text>
            )}
          </View>

          <View style={[s.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Tình trạng phân bố văn bản</Text>
              <View style={{ gap: 14 }}>
                {Object.entries({
                  published: summary.published,
                  pending: summary.pending,
                  rejected: summary.rejected
                }).map(([status, val]) => {
                  const configs:any = {
                    published: { label: 'Đã ban hành', color: colors.success },
                    pending: { label: 'Đang xử lý', color: colors.warning },
                    rejected: { label: 'Bị từ chối', color: colors.error }
                  };
                  const cfg = configs[status] || { label: status, color: colors.primary };
                  const total = summary.total || 1;
                  const pct = Math.round((Number(val) / total) * 100);
                  return (
                    <View key={status} style={s.barRow}>
                      <Text style={[s.barLabel, { color: colors.textSecondary }]} numberOfLines={1}>{cfg.label}</Text>
                      <View style={[s.barTrack, { backgroundColor: colors.borderLight }]}>
                        <View style={[s.barFill, { width: `${pct}%`, backgroundColor: cfg.color }]} />
                      </View>
                      <Text style={[s.barVal, { color: colors.textPrimary }]}>{val}</Text>
                    </View>
                  );
                })}
              </View>
          </View>

          <View style={[s.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={s.sectionHeader}>
              <View>
                <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Phân loại VB đã ban hành</Text>
                <Text style={[s.sectionDesc, { color: colors.textSecondary }]}>Dựa trên tổng số {typeTotal} văn bản của năm {filterYear}</Text>
              </View>
              <Ionicons name="filter-outline" size={20} color={colors.primary} />
            </View>
            
            {typeStats.length > 0 ? (
              <View style={{ marginTop: 16 }}>
                {typeStats.map((t, idx) => {
                  const count = Number(t?.count) || 0;
                  const pct = typeTotal > 0 ? Math.round((count / typeTotal) * 100) : 0;
                  const c = TYPE_COLORS[idx % TYPE_COLORS.length];
                  
                  // Map icons based on name
                  let icon: any = 'document-text-outline';
                  const name = (t?.typeName || '').toLowerCase();
                  if (name.includes('công văn')) icon = 'mail-outline';
                  else if (name.includes('tờ trình')) icon = 'create-outline';
                  else if (name.includes('quyết định')) icon = 'shield-checkmark-outline';
                  else if (name.includes('đơn')) icon = 'share-social-outline';

                  return (
                    <View key={String(t?.typeId ?? idx)} style={s.typeBlock}>
                      <View style={s.typeHeader}>
                        <View style={s.typeNameRow}>
                          <View style={[s.typeIconBox, { backgroundColor: c + '15' }]}>
                             <Ionicons name={icon} size={14} color={c} />
                          </View>
                          <Text style={[s.typeName, { color: colors.textPrimary }]} numberOfLines={1}>
                            {t?.typeName ?? 'Khác'}
                          </Text>
                        </View>
                        <Text style={[s.typeMeta, { color: colors.textSecondary }]}>
                          <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{count}</Text> VB · {pct}%
                        </Text>
                      </View>
                      <View style={[s.typeProgressTrack, { backgroundColor: colors.borderLight }]}>
                        <View style={[s.typeProgressFill, { width: `${pct}%`, backgroundColor: c }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={[s.empty, { color: colors.textMuted }]}>Chưa có dữ liệu phân loại</Text>
            )}
          </View>

          <View style={[s.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Chi tiết theo phòng ban</Text>
            {deptStats.length > 0 ? (
              deptStats.slice(0, 10).map((d, idx) => {
                const total = Number(d?.total) || 0;
                const published = Number(d?.published) || 0;
                const signed = Number((d as any)?.signed) || 0;
                const pending = Number(d?.pending) || 0;
                const rejected = Number(d?.rejected) || 0;
                const overdue = Number((d as any)?.overdue) || 0;
                const pctPublished = total > 0 ? Math.round((published / total) * 100) : 0;
                return (
                  <View key={String(d?.deptId ?? idx)} style={[s.deptCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={s.deptCardTop}>
                      <Text style={[s.deptName, { color: colors.textPrimary }]} numberOfLines={1}>
                        {d?.deptName ?? 'Không rõ'}
                      </Text>
                      <Text style={[s.deptMeta, { color: colors.textSecondary }]}>
                        {total} VB · {rejected} từ chối
                      </Text>
                    </View>
                    <View style={[s.progressTrack, { backgroundColor: colors.borderLight }]}>
                      <View style={[s.progressFill, { width: `${pctPublished}%`, backgroundColor: colors.success }]} />
                    </View>
                    <View style={s.pillsRow}>
                      <View style={[s.pill, { backgroundColor: colors.success + '15' }]}>
                        <Text style={[s.pillText, { color: colors.success }]}>{published} đã ban hành</Text>
                      </View>
                      <View style={[s.pill, { backgroundColor: colors.info + '15' }]}>
                        <Text style={[s.pillText, { color: colors.info }]}>{signed} đã ký</Text>
                      </View>
                      <View style={[s.pill, { backgroundColor: colors.warning + '15' }]}>
                        <Text style={[s.pillText, { color: colors.warning }]}>{pending} đang xử lý</Text>
                      </View>
                      <View style={[s.pill, { backgroundColor: colors.error + '10' }]}>
                        <Text style={[s.pillText, { color: colors.error }]}>{rejected} bị từ chối</Text>
                      </View>
                      {overdue > 0 && (
                        <View style={[s.pill, { backgroundColor: colors.error + '25' }]}>
                          <Text style={[s.pillText, { color: colors.error }]}>{overdue} quá hạn</Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            ) : (
              <Text style={[s.empty, { color: colors.textMuted }]}>Chưa có dữ liệu theo phòng ban</Text>
            )}
          </View>
        </View>
      </ScrollView>

      <MainBottomTabs />
    </SafeAreaView>
  );
}

function StatBox({
  label, value, icon, color,
}: {
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}) {
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  return (
    <View style={[s.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[s.statIcon, { backgroundColor: color + '15' }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <Text style={[s.statValue, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[s.statLabel, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 4 },
  yearTrigger: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.md, borderWidth: 1 },
  yearTriggerText: { fontSize: 14, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.1)' },
  yearDropdown: { position: 'absolute', width: 120, borderRadius: Radius.lg, borderWidth: 1, zIndex: 100, elevation: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 15, padding: 4 },
  yearOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radius.md },
  yearOptionText: { fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16, gap: 10 },
  statCard: {
    width: '48.5%' as any,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
  },
  statIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  statValue: { fontSize: 28, fontWeight: '900' },
  statLabel: { fontSize: 12, marginTop: 4 },
  section: {
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  sectionDesc: { fontSize: 11, fontWeight: '500', marginTop: 2 },
  errorText: { fontSize: 14, marginBottom: 12, textAlign: 'center', fontWeight: '600' },
  empty: { textAlign: 'center', paddingVertical: 24 },

  monthChartRow: { alignItems: 'flex-end', paddingVertical: 12, paddingHorizontal: 4 },
  monthCol: { width: 36, alignItems: 'center', marginRight: 12 },
  monthBarOuter: {
    width: '100%',
    height: 140,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  monthPublished: { width: '100%' },
  monthPending: { width: '100%' },
  monthEmpty: { height: 1 },
  monthLabel: { fontSize: 11, marginTop: 8, fontWeight: '600' },
  legendRow: { flexDirection: 'row', marginTop: 14, gap: 16 },
  legendItem: { fontSize: 12, fontWeight: '700' },

  typeBlock: { marginBottom: 16 },
  typeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  typeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  typeIconBox: { width: 24, height: 24, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  typeName: { flex: 1, fontSize: 13, fontWeight: '800' },
  typeMeta: { fontSize: 12, fontWeight: '700' },
  typeProgressTrack: { height: 10, borderRadius: 5, overflow: 'hidden' },
  typeProgressFill: { height: '100%', borderRadius: 5 },

  deptCard: { borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: 16, borderWidth: 1 },
  deptCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  deptName: { fontSize: 14, fontWeight: '900' },
  deptMeta: { fontSize: 12, fontWeight: '700' },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 14 },
  progressFill: { height: '100%', borderRadius: 4 },
  pillsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full },
  pillText: { fontSize: 10, fontWeight: '800' },

  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { width: 80, fontSize: 12, fontWeight: '700' },
  barTrack: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  barVal: { width: 30, textAlign: 'right', fontSize: 13, fontWeight: '900' },
});
