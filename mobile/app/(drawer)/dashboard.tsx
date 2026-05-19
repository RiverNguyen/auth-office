import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  Alert,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../src/utils/documentNavigation';
import { useAuth } from '../../src/state/AuthContext';
import dashboardService from '../../src/services/dashboardService';
import archiveService, { ArchiveReportData } from '../../src/services/archiveService';
import deadlineService, { NearOverdueItem } from '../../src/services/deadlineService';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, STATUS_CONFIG, Radius, Spacing } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import StatusDonutChart from '../../src/components/StatusDonutChart';
import DepartmentEmployeeChart from '../../src/components/DepartmentEmployeeChart';

export default function DashboardScreen() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);
  const cardWidth = Math.min(Math.max((contentWidth - 10) / 2, 150), 240);

  const sliderRef = useRef<ScrollView>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const filterYear = new Date().getFullYear();

  // Data State
  const [userStats, setUserStats] = useState<any>(null);
  const [reportData, setReportData] = useState<ArchiveReportData | null>(null);
  const [nearOverdue, setNearOverdue] = useState<NearOverdueItem[]>([]);
  const [remindingIds, setRemindingIds] = useState<number[]>([]);
  const [kpis, setKpis] = useState<Array<{ label: string; value: number; icon: keyof typeof Ionicons.glyphMap; color: string }>>([]);
  const [activeKpiIndex, setActiveKpiIndex] = useState(0);

  const isLeadership = user?.role === 'DIRECTOR' || user?.role === 'MANAGER';

  const fetch = async (isRefresh = false) => {
    try {
      const isYearChange = !isRefresh && !loading;
      if (isYearChange) setIsUpdating(true);
      else if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const fetchPromise = (async () => {
        if (isLeadership) {
          const [report, nearDue] = await Promise.all([
            archiveService.getReports(filterYear),
            deadlineService.getNearOverdue(24)
          ]);
          setReportData(report);
          setNearOverdue(nearDue);

          const s = report.summary;
          setKpis([
            { label: 'Tổng văn bản', value: s.total, icon: 'layers', color: colors.primary },
            { label: 'Đã ban hành', value: s.published, icon: 'checkmark-circle', color: colors.success },
            { label: 'Đang xử lý', value: s.pending, icon: 'sync', color: colors.warning },
            { label: 'Quá hạn', value: s.overdue ?? 0, icon: 'alert-circle', color: colors.violet },
          ]);
        } else {
          const data = await dashboardService.getStatistics(filterYear);
          setUserStats(data);
          const stats = (data as any)?.stats || data;
          setKpis([
            { label: 'VB đã tạo', value: stats.created ?? 0, icon: 'document-text', color: colors.primary },
            { label: 'Chờ xử lý', value: stats.pending ?? 0, icon: 'time', color: colors.warning },
            { label: 'Đã ban hành', value: stats.published ?? 0, icon: 'checkmark-circle', color: colors.success },
            { label: 'Quá hạn', value: stats.overdue ?? 0, icon: 'alert-circle', color: colors.violet },
          ]);
        }
      })();

      await fetchPromise;

    } catch (err) {
      console.error('Fetch dashboard error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setIsUpdating(false);
    }
  };

  useEffect(() => { fetch(); }, [user?.id, filterYear]);

  const handleRemind = async (approvalId: number) => {
    if (remindingIds.includes(approvalId)) return;
    try {
      setRemindingIds(prev => [...prev, approvalId]);
      const res = await deadlineService.remindNearOverdue(approvalId);
      Alert.alert('Thành công', res.message || 'Đã gửi nhắc nhở tới cấp dưới');
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      Alert.alert('Lỗi', Array.isArray(msg) ? msg[0] : (msg || 'Gửi nhắc nhở thất bại'));
    } finally {
      setRemindingIds(prev => prev.filter(id => id !== approvalId));
    }
  };

  const perPage = useMemo(() => (width > 600 ? 4 : 2), [width]);
  const kpiPages = useMemo(() => {
    const pages: any[][] = [];
    for (let i = 0; i < kpis.length; i += perPage) {
      pages.push(kpis.slice(i, i + perPage));
    }
    return pages;
  }, [kpis, perPage]);

  if (loading && !refreshing) {
    return (
      <View style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg, gap: 12 }]}>
        <SkeletonBlock height={84} />
        <SkeletonBlock height={110} />
        <SkeletonBlock height={220} />
        <SkeletonBlock height={260} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        style={s.container}
        contentContainerStyle={[s.content, { alignItems: 'center', paddingBottom: 140 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(true)} colors={[colors.primary]} />}
      >
        <OfflineBanner />

        {/* Header Section */}
        <View style={[s.hero, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.greeting, { color: colors.textPrimary }]}>Xin chào, {user?.fullName}!</Text>
              <Text style={[s.subtitle, { color: colors.textSecondary }]}>{user?.departmentName} — {user?.positionName}</Text>
            </View>
          </View>
        </View>

        {/* KPI Section */}
        <View style={{ width: contentWidth }}>
          {isUpdating ? (
            <View style={{ flexDirection: 'row', gap: 10, paddingBottom: 15 }}>
              <SkeletonBlock height={110} width={cardWidth} />
              <SkeletonBlock height={110} width={cardWidth} />
            </View>
          ) : (
            <>
              <ScrollView
                ref={sliderRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                pagingEnabled
                onScroll={(e) => {
                  const x = e.nativeEvent.contentOffset.x;
                  setActiveKpiIndex(Math.round(x / contentWidth));
                }}
                scrollEventThrottle={16}
              >
                {kpiPages.map((page, pIdx) => (
                  <View key={`p-${pIdx}`} style={{ width: contentWidth, flexDirection: 'row', gap: 10 }}>
                    {page.map((k, i) => (
                      <View key={`${k.label}-${i}`} style={[s.statCard, { width: cardWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={[s.statIcon, { backgroundColor: k.color + '15' }]}>
                          <Ionicons name={k.icon} size={22} color={k.color} />
                        </View>
                        <Text style={[s.statValue, { color: colors.textPrimary }]}>{k.value}</Text>
                        <Text style={[s.statLabel, { color: colors.textSecondary }]}>{k.label}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </ScrollView>
              <View style={s.dotRow}>
                {kpiPages.map((_, i) => (
                  <View key={i} style={[s.dot, { backgroundColor: colors.border }, i === activeKpiIndex && { backgroundColor: colors.primary, width: 16 }]} />
                ))}
              </View>
            </>
          )}
        </View>

        {isLeadership ? (
          <>
            <View style={{ width: contentWidth }}>
              {isUpdating ? (
                <SkeletonBlock height={220} />
              ) : (
                <StatusDonutChart
                  data={{
                    total: reportData?.summary.total || 0,
                    published: reportData?.summary.published || 0,
                    pending: reportData?.summary.pending || 0,
                    rejected: reportData?.summary.rejected || 0,
                    overdue: reportData?.summary.overdue || 0,
                    signed: 0
                  }}
                />
              )}
            </View>

            <View style={{ width: contentWidth }}>
              {isUpdating ? (
                <SkeletonBlock height={260} style={{ marginTop: 18 }} />
              ) : (
                <DepartmentEmployeeChart data={reportData?.deptStats || []} mode="personnel" />
              )}
            </View>

            <View style={[s.section, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.violet + '60' }]}>
              {isUpdating ? (
                <View style={{ gap: 12 }}>
                  <SkeletonBlock height={24} width={200} />
                  <SkeletonBlock height={60} />
                  <SkeletonBlock height={60} />
                </View>
              ) : (
                <>
                  <View style={s.sectionHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Ionicons name="alert-circle" size={24} color={colors.error} />
                      <Text style={[s.sectionTitle, { color: colors.error, fontSize: 16 }]}>Giám sát sắp quá hạn (48h)</Text>
                    </View>
                    <TouchableOpacity onPress={() => router.push('/(drawer)/near-overdue' as any)}>
                      <Text style={{ color: colors.primary, fontWeight: '700' }}>Xem tất cả</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={{ maxHeight: 400 }}>
                    <ScrollView nestedScrollEnabled>
                      {nearOverdue.length > 0 ? (
                        nearOverdue.map(item => (
                          <View key={item.approvalId} style={[s.overdueRow, { borderBottomColor: colors.borderLight }]}>
                            <View style={{ flex: 1 }}>
                              <Text style={[s.docNumber, { color: colors.primary }]}>{item.documentNumber}</Text>
                              <Text style={[s.docTitle, { color: colors.textPrimary }]} numberOfLines={1}>{item.title}</Text>
                              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>
                                {item.approverName} ({item.approverRoleName}) • Còn {item.hoursLeft}h
                              </Text>
                            </View>
                            {item.canRemind && (
                              <TouchableOpacity
                                style={[
                                  s.remindBtn,
                                  { backgroundColor: remindsStyle(item.hoursLeft) },
                                  String(item.approverId) === String(user?.id ?? '') && { opacity: 0.5 },
                                ]}
                                onPress={() => handleRemind(item.approvalId)}
                                disabled={remindingIds.includes(item.approvalId) || String(item.approverId) === String(user?.id ?? '')}
                              >
                                <Text style={s.remindBtnText}>
                                  {remindingIds.includes(item.approvalId) ? '...' : (String(item.approverId) === String(user?.id ?? '') ? 'Bạn giữ' : 'Nhắc')}
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        ))
                      ) : (
                        <Text style={{ textAlign: 'center', paddingVertical: 20, color: colors.textMuted }}>Không có văn bản nào sắp quá hạn</Text>
                      )}
                    </ScrollView>
                  </View>
                </>
              )}
            </View>
            <TouchableOpacity style={{ marginTop: 15, alignItems: 'center' }} onPress={() => router.push('/(drawer)/reports' as any)}>
              <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>Xem báo cáo chuyên sâu</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View style={{ width: contentWidth }}>
              {isUpdating ? (
                <SkeletonBlock height={220} />
              ) : (
                <StatusDonutChart
                  data={{
                    total: userStats?.stats?.created || userStats?.created || 0,
                    published: userStats?.stats?.published || userStats?.published || 0,
                    pending: userStats?.stats?.pending || userStats?.pending || 0,
                    overdue: userStats?.stats?.overdue || userStats?.overdue || 0,
                    rejected: userStats?.stats?.rejected || userStats?.rejected || 0,
                    signed: userStats?.stats?.signed || userStats?.signed || 0,
                  }}
                />
              )}
            </View>

            <View style={[s.section, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
              {isUpdating ? (
                <View style={{ gap: 12 }}>
                  <SkeletonBlock height={24} width={150} />
                  <SkeletonBlock height={80} />
                  <SkeletonBlock height={80} />
                </View>
              ) : (
                <>
                  <View style={s.sectionHeader}>
                    <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Văn bản gần đây</Text>
                    <TouchableOpacity onPress={() => router.push('/(drawer)/documents' as any)}>
                      <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '700' }}>Xem thêm</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ gap: 12, marginTop: 4 }}>
                    {userStats?.recentDocuments?.slice(0, 5).map((doc: any) => {
                      const sc = STATUS_CONFIG[doc.status as any] || STATUS_CONFIG.draft;
                      return (
                        <TouchableOpacity
                          key={doc.id}
                          style={[s.miniDoc, { backgroundColor: colors.bg, borderColor: colors.border }]}
                          onPress={() => openDocumentDetail(doc.id, 'dashboard')}
                        >
                          <View style={s.miniDocContent}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <Text style={[s.docNumber, { color: colors.primary }]}>{doc.documentNumber}</Text>
                              <View style={[s.badge, { backgroundColor: sc.bg }]}>
                                <Text style={[s.badgeText, { color: sc.color }]}>{sc.label}</Text>
                              </View>
                            </View>
                            <Text style={[s.docTitle, { color: colors.textPrimary }]} numberOfLines={2}>{doc.title}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {(!userStats?.recentDocuments || userStats?.recentDocuments?.length === 0) && (
                    <Text style={{ textAlign: 'center', color: colors.textMuted, paddingVertical: 10 }}>Không có văn bản gần đây</Text>
                  )}
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
      <MainBottomTabs />
    </SafeAreaView>
  );
}

const remindsStyle = (h: number) => {
  if (h <= 2) return '#ef4444';
  if (h <= 6) return '#f59e0b';
  return '#3b82f6';
};

const s = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.lg },
  hero: { borderRadius: Radius.xl, borderWidth: 1, padding: Spacing.lg, marginBottom: 15 },
  greeting: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 4, opacity: 0.8 },
  yearTrigger: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md, borderWidth: 1 },
  yearTriggerText: { fontSize: 13, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.05)' },
  yearDropdown: { position: 'absolute', width: 120, borderRadius: Radius.lg, borderWidth: 1, zIndex: 100, elevation: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 15, padding: 4 },
  yearOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderRadius: Radius.md },
  yearOptionText: { fontSize: 13, fontWeight: '700' },
  statCard: { borderRadius: Radius.lg, padding: 16, borderWidth: 1 },
  statIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  statValue: { fontSize: 24, fontWeight: '900' },
  statLabel: { fontSize: 11, marginTop: 2, opacity: 0.8 },
  dotRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  section: { borderRadius: Radius.xl, padding: Spacing.lg, borderWidth: 1, marginTop: 18 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  overdueRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1 },
  remindBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: Radius.full },
  remindBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  chartLegend: { flexDirection: 'row', justifyContent: 'center', gap: 15, marginTop: 15 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, color: '#666' },
  deptCard: { padding: 16, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 12 },
  deptCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  deptName: { fontSize: 15, fontWeight: '800' },
  deptMeta: { fontSize: 12 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: '#eee', marginBottom: 14, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  deptPillsRow: { flexDirection: 'row', gap: 8 },
  deptPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.full },
  deptPillText: { fontSize: 11, fontWeight: '800' },
  miniDoc: {
    borderRadius: Radius.lg,
    padding: 14,
    borderWidth: 1,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4
  },
  miniDocContent: { flex: 1 },
  docNumber: { fontSize: 13, fontWeight: '800' },
  docTitle: { fontSize: 14, fontWeight: '700', marginTop: 4, lineHeight: 20 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.sm },
  badgeText: { fontSize: 10, fontWeight: '800' },
});
