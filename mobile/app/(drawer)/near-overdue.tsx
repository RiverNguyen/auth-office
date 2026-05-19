import React, { useEffect, useState, useMemo } from 'react';
import {
  Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View,
  useWindowDimensions, ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { openDocumentDetail } from '../../src/utils/documentNavigation';
import { useNavigation, DrawerActions } from '@react-navigation/native';
import deadlineService, { NearOverdueItem } from '../../src/services/deadlineService';
import { useTheme } from '../../src/state/ThemeContext';
import { useAuth } from '../../src/state/AuthContext';
import { LightColors, DarkColors, Radius, Spacing } from '../../src/theme';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import AppAlertModal from '../../src/components/AppAlertModal';

export default function NearOverdueScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 700);

  const [items, setItems] = useState<NearOverdueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [alert, setAlert] = useState<{ show: boolean; title: string; message: string; variant: 'error' | 'success' | 'info' }>({
    show: false,
    title: '',
    message: '',
    variant: 'info'
  });
  const [remindingIds, setRemindingIds] = useState<number[]>([]);

  const isLeadership = useMemo(() => {
    if (!user) return false;
    const r = (user?.role ?? '').toUpperCase();
    return r === 'DIRECTOR' || r === 'MANAGER' || r === 'ADMIN';
  }, [user?.role]);

  const fetch = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      const data = await deadlineService.getNearOverdue(48, 100); 
      setItems(data);
    } catch (err) {
      console.error(err);
      setAlert({ show: true, title: 'Lỗi', message: 'Không thể tải danh sách giám sát', variant: 'error' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    
    if (!isLeadership) {
      router.replace('/(drawer)/dashboard' as any);
      return;
    }
    fetch();
  }, [user?.id, isLeadership]);

  const handleRemind = async (approvalId: number) => {
    if (remindingIds.includes(approvalId)) return;
    try {
      setRemindingIds(prev => [...prev, approvalId]);
      const res = await deadlineService.remindNearOverdue(approvalId);
      setAlert({ show: true, title: 'Thành công', message: res.message || 'Đã gửi thông báo nhắc nhở tới nhân sự', variant: 'success' });
    } catch (err: any) {
       const msg = err?.response?.data?.message;
       setAlert({ show: true, title: 'Lỗi', message: Array.isArray(msg) ? msg[0] : (msg || 'Gửi nhắc nhở thất bại'), variant: 'error' });
    } finally {
      setRemindingIds(prev => prev.filter(id => id !== approvalId));
    }
  };

  const getUrgencyColor = (h: number) => {
    if (h <= 4) return colors.error;
    if (h <= 12) return '#f59e0b'; // Amber
    return colors.primary;
  };

  const renderItem = ({ item }: { item: NearOverdueItem }) => {
    const isReminding = remindingIds.includes(item.approvalId);
    const isSelfApproval = String(item.approverId) === String(user?.id ?? '');
    const remindDisabled = isSelfApproval || !item.canRemind || isReminding;
    const uColor = getUrgencyColor(item.hoursLeft);

    return (
      <View style={[s.card, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={s.cardHeader}>
          <Text style={[s.docNumber, { color: colors.primary }]}>{item.documentNumber}</Text>
          <View style={[s.timeTag, { backgroundColor: uColor + '15' }]}>
            <Ionicons name="time-outline" size={12} color={uColor} />
            <Text style={[s.timeText, { color: uColor }]}>Còn {item.hoursLeft} giờ</Text>
          </View>
        </View>

        <Text style={[s.title, { color: colors.textPrimary }]} numberOfLines={2}>{item.title}</Text>
        
        <View style={[s.approverBox, { backgroundColor: colors.bg, borderColor: colors.border }]}>
          <View style={s.approverHeader}>
            <Ionicons name="person-circle-outline" size={20} color={colors.textSecondary} />
            <Text style={[s.approverName, { color: colors.textPrimary }]}>{item.approverName}</Text>
          </View>
          <Text style={[s.approverDetail, { color: colors.textMuted }]}>
            {item.approverPositionName} • {item.approverDepartmentName}
          </Text>
          <View style={[s.stepBadge, { backgroundColor: colors.primary + '10' }]}>
            <Text style={[s.stepText, { color: colors.primary }]}>Đang chờ ở bước: {item.stepName}</Text>
          </View>
        </View>

        <View style={s.actions}>
          <TouchableOpacity 
             style={[s.remindBtn, { backgroundColor: colors.primary }, remindDisabled && { opacity: 0.5 }]} 
             onPress={() => handleRemind(item.approvalId)}
             disabled={remindDisabled}
          >
            {isReminding ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="notifications-outline" size={16} color="#fff" />
                <Text style={s.remindBtnText}>{isSelfApproval ? 'Chính bạn đang giữ' : 'Gửi nhắc nhở'}</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity 
             style={[s.detailBtn, { borderColor: colors.border }]}
             onPress={() => openDocumentDetail(item.documentId, 'near-overdue')}
          >
            <Text style={[s.detailBtnText, { color: colors.textSecondary }]}>Chi tiết</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading && !refreshing) {
    return (
      <View style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg, gap: 12 }]}>
        <SkeletonBlock height={180} />
        <SkeletonBlock height={180} />
        <SkeletonBlock height={180} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      
      <View style={[s.topBar, { paddingTop: Spacing.sm }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Giám sát văn bản</Text>
            <Text style={[s.headerSubtitle, { color: colors.textSecondary }]}>Các văn bản sắp đến hạn xử lý của cấp dưới</Text>
          </View>
        </View>
      </View>

      <FlatList
        data={items}
        renderItem={renderItem}
        keyExtractor={item => String(item.approvalId)}
        contentContainerStyle={[s.list, { alignItems: 'center' }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(true)} colors={[colors.primary]} />}
        ListEmptyComponent={
          <View style={s.emptyState}>
            <Ionicons name="checkmark-done-circle" size={80} color={colors.success + '40'} />
            <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>Tất cả đúng tiến độ!</Text>
            <Text style={[s.emptySubtitle, { color: colors.textMuted }]}>Hiện không có văn bản nào sắp quá hạn.</Text>
          </View>
        }
      />
      <MainBottomTabs />
      
      <AppAlertModal
        visible={alert.show}
        title={alert.title}
        message={alert.message}
        variant={alert.variant}
        onClose={() => {
          setAlert(prev => ({ ...prev, show: false }));
          if (alert.title === 'Thông báo' && !isLeadership) {
            router.back();
          }
        }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  topBar: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, marginBottom: 16 },
  headerTitle: { fontSize: 24, fontWeight: '900' },
  headerSubtitle: { fontSize: 13, marginTop: 4 },
  menuBtn: { width: 44, height: 44, borderRadius: Radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  list: { paddingBottom: 100 },
  card: { borderRadius: Radius.xl, borderWidth: 1, padding: 18, marginBottom: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  docNumber: { fontSize: 13, fontWeight: '800' },
  timeTag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.full },
  timeText: { fontSize: 11, fontWeight: '800' },
  title: { fontSize: 17, fontWeight: '800', lineHeight: 24, marginBottom: 14 },
  
  approverBox: { padding: 12, borderRadius: Radius.lg, borderWidth: 1, marginBottom: 16 },
  approverHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  approverName: { fontSize: 15, fontWeight: '700' },
  approverDetail: { fontSize: 12, marginTop: 4, marginLeft: 28 },
  stepBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.md, marginTop: 10, marginLeft: 28 },
  stepText: { fontSize: 11, fontWeight: '700' },
  
  actions: { flexDirection: 'row', gap: 10 },
  remindBtn: { flex: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: Radius.lg },
  remindBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  detailBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: Radius.lg, borderWidth: 1 },
  detailBtnText: { fontWeight: '700', fontSize: 14 },
  
  emptyState: { alignItems: 'center', justifyContent: 'center', marginTop: 100, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
  emptySubtitle: { fontSize: 14, textAlign: 'center', paddingHorizontal: 40 },
});
