import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, Modal, Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import notificationService, { NotificationItem } from '../../src/services/notificationService';
import documentService from '../../src/services/documentService';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import { hapticTap } from '../../src/utils/feedback';
import MainBottomTabs from '../../src/components/MainBottomTabs';
import { useAuth } from '../../src/state/AuthContext';
import pushNotificationService from '../../src/services/pushNotificationService';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing } from '../../src/theme';

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [docMetaByRefId, setDocMetaByRefId] = useState<
    Record<number, { title: string; creatorName?: string; docTypeName?: string; urgency?: string }>
  >({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'unread'>('all');
  const [unreadCount, setUnreadCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const pageSize = 10;
  const isLeader = ['DIRECTOR', 'MANAGER'].includes(String(user?.role ?? '').toUpperCase());
  const isNeedLeaderSignType = (t: string) => ['signature', 'approval'].includes(String(t ?? '').toLowerCase());

  const fetch = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      const res = await notificationService.getNotifications(1, 200);
      setItems(res.data);
      setUnreadCount(res.metadata.unreadCount ?? res.data.filter((n) => !n.isRead).length);
      await pushNotificationService.notifyUnread(res.data);

      // Leader sign/approval: enrich with document title/type/urgency + creator
      if (isLeader) {
        const leaderNeedSignNotis = res.data.filter(
          (n) =>
            n.referenceType === 'document' &&
            Number.isFinite(n.referenceId) &&
            isNeedLeaderSignType(String(n.type ?? '')),
        );

        const docIds = [...new Set(leaderNeedSignNotis.map((n) => Number(n.referenceId)))]
          .filter((id) => Number.isFinite(id))
          .slice(0, 30);

        const metas = await Promise.all(
          docIds.map(async (docId) => {
            try {
              const docRes = await documentService.getDocumentById(docId);
              const doc = (docRes as any)?.data ?? docRes;
              const title = String(doc?.title ?? '');
              if (!title) return null;
              return [
                docId,
                {
                  title,
                  creatorName: doc?.Creator?.fullName ? String(doc.Creator.fullName) : undefined,
                  docTypeName: doc?.DocumentType?.name ? String(doc.DocumentType.name) : undefined,
                  urgency: doc?.urgency ? String(doc.urgency) : undefined,
                },
              ] as const;
            } catch {
              return null;
            }
          }),
        );

        const map: typeof docMetaByRefId = {};
        metas.forEach((m) => {
          if (!m) return;
          const [docId, meta] = m;
          map[docId] = meta;
        });
        setDocMetaByRefId(map);
      } else {
        setDocMetaByRefId({});
      }
    } catch { /* API might not exist yet */ }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { fetch(); }, []);

  useFocusEffect(
    React.useCallback(() => {
      fetch(true);
    }, [])
  );

  const formatTime = (d: string) => {
    const dt = new Date(d);
    const now = new Date();
    const diff = now.getTime() - dt.getTime();
    if (diff < 60000) return 'Vừa xong';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} phút trước`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} giờ trước`;
    return `${Math.floor(diff / 86400000)} ngày trước`;
  };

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

  const getIcon = (type: string): keyof typeof Ionicons.glyphMap => {
    switch (type) {
      case 'approval': return 'checkmark-circle';
      case 'signature': return 'create';
      case 'publish': return 'send';
      case 'reject': return 'close-circle';
      default: return 'notifications';
    }
  };

  const filtered = activeTab === 'unread' ? items.filter((i) => !i.isRead) : items;
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, items.length]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const markRead = async (id: number) => {
    try {
      await notificationService.markAsRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(c - 1, 0));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const deleteReadAll = async () => {
    setShowDeleteModal(true);
  };

  const openTarget = async (item: NotificationItem) => {
    if (item.referenceType !== 'document' || !item.referenceId) return;
    const docId = item.referenceId;
    try {
      const res = await documentService.getDocumentById(docId);
      const doc = (res as any)?.data ?? res;
      const uId = user?.id ? Number(user.id) : null;
      const doneStatuses = ['published', 'approved', 'overdue'];
      const waitingForCurrentUser = Array.isArray(doc?.DocApprovals) &&
        doc.DocApprovals.some((a: any) => (a.approverId === uId || a.assignedTo === uId) && a.status === 'waiting');
      if (doc?.status === 'publishing') {
        router.replace('/(drawer)/publishing' as any);
        return;
      }
      if (waitingForCurrentUser) {
        router.replace(`/signatures-detail?id=${docId}&from=notifications` as any);
        return;
      }
      if (uId && doc?.createdBy === uId && (doc?.status === 'draft' || doc?.status === 'rejected')) {
        router.replace(`/(drawer)/documents/${docId}?from=notifications` as any);
        return;
      }
      if (doneStatuses.includes(String(doc?.status)) || ['submitted', 'reviewing', 'initial_signing', 'signing', 'signed'].includes(String(doc?.status))) {
        router.replace(`/(drawer)/documents/${docId}?from=notifications` as any);
        return;
      }
      router.replace(`/(drawer)/documents/${docId}?from=notifications` as any);
      return;
    } catch {
      router.replace(`/(drawer)/documents/${docId}?from=notifications` as any);
    }
  };

  const onPressItem = async (item: NotificationItem) => {
    await hapticTap();
    if (!item.isRead) await markRead(item.id);
    await openTarget(item);
  };

  const renderItem = ({ item }: { item: NotificationItem }) => (
    <View style={{ width: contentWidth }}>
    <TouchableOpacity activeOpacity={0.8} onPress={() => onPressItem(item)} style={[s.card, { backgroundColor: colors.card, borderColor: colors.border }, !item.isRead && { borderColor: colors.primary, backgroundColor: isDark ? 'rgba(59,130,246,0.15)' : '#f3f8ff' }]}>
      {!item.isRead && <View style={[s.unreadDot, { backgroundColor: colors.error }]} />}
      {(() => {
        const refId =
          item.referenceType === 'document' && Number.isFinite(item.referenceId) ? Number(item.referenceId) : null;
        const meta = refId != null ? docMetaByRefId[refId] : undefined;
        const leaderNeedSign = isLeader && meta && isNeedLeaderSignType(String(item.type ?? ''));

        const urgencyRaw = String(meta?.urgency ?? '').toLowerCase();
        const urgencyColor =
          urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
            ? '#ef4444'
            : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
              ? '#f59e0b'
              : '#3b82f6';
        const urgencyIcon =
          urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
            ? 'flame'
            : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
              ? 'warning'
              : 'information-circle';

        const docTypeName = String(meta?.docTypeName ?? '').toLowerCase();
        const typeIcon =
          docTypeName.includes('cong van') || docTypeName.includes('công văn')
            ? 'document-text-outline'
            : docTypeName.includes('quyet dinh') || docTypeName.includes('quyết định')
              ? 'clipboard-outline'
              : docTypeName.includes('hop dong') || docTypeName.includes('hợp đồng')
                ? 'briefcase-outline'
                : docTypeName.includes('thong bao') || docTypeName.includes('thông báo')
                  ? 'megaphone-outline'
                  : 'document-text';

        if (leaderNeedSign) {
          return (
            <>
              <View style={[s.iconWrap, { backgroundColor: item.isRead ? colors.borderLight : colors.primaryBg, padding: 8 }]}>
                <Image 
                  source={require('../../assets/icon-bateco.png')} 
                  style={{ width: 24, height: 24 }} 
                  resizeMode="contain" 
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.notiTitle, { color: colors.textPrimary }, !item.isRead && { fontWeight: '700' }]}>
                  {urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
                    ? '⚡ HỎA TỐC: Cần chữ ký của sếp ngay lúc này!'
                    : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
                      ? '⚠️ Sếp ơi, văn bản này cần được ưu tiên ạ'
                      : '📄 Thưa sếp, một chút việc nhỏ ạ'}
                </Text>
                <Text style={[s.notiMsg, { color: colors.textSecondary }]} numberOfLines={2}>
                  {urgencyRaw.includes('hoa_toc') || urgencyRaw.includes('hỏa_tốc') || urgencyRaw.includes('hỏa toc')
                    ? `Thưa sếp, việc này thực sự rất gấp, "${String(meta?.title ?? '')}" đang chờ sếp ký duyệt để kịp giờ G. Mong sếp hỗ trợ team xử lý ngay để không bị gián đoạn tiến độ chung. Mọi người trông chờ vào sếp ạ! 🚀🔥🚨`
                    : urgencyRaw.includes('khan') || urgencyRaw.includes('khẩn')
                      ? `Thưa sếp, văn bản "${String(meta?.title ?? '')}" đang ở bước chờ sếp phê duyệt để team kịp vận hành. Sếp dành chút thời gian quý báu "chốt" giúp em với ạ. Cảm ơn sếp đã luôn đồng hành cùng mọi người! ⏳📝`
                      : `Dạ sếp, khi nào nghỉ tay hoặc có chút thời gian trống, sếp xem qua giúp em văn bản "${String(meta?.title ?? '')}" nhé. Team đang đợi sếp "tiếp sức" để triển khai tiếp ạ. Chúc sếp một ngày làm việc thật cảm hứng! ✨`}
                </Text>
                <Text style={[s.notiTime, { color: colors.textMuted }]}>{formatTime(item.createdAt)}</Text>
              </View>
            </>
          );
        }

        return (
          <>
            <View style={[s.iconWrap, { backgroundColor: item.isRead ? colors.borderLight : colors.primaryBg, padding: 8 }]}>
              <Image 
                source={require('../../assets/icon-bateco.png')} 
                style={{ width: 24, height: 24 }} 
                resizeMode="contain" 
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.notiTitle, { color: colors.textPrimary }, !item.isRead && { fontWeight: '700' }]}>{item.title}</Text>
              <Text style={[s.notiMsg, { color: colors.textSecondary }]} numberOfLines={2}>{item.message}</Text>
              <Text style={[s.notiTime, { color: colors.textMuted }]}>{formatTime(item.createdAt)}</Text>
            </View>
          </>
        );
      })()}
    </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <View style={[s.container, { backgroundColor: colors.bg, padding: Spacing.lg, gap: 12 }]}>
        <SkeletonBlock height={84} />
        <SkeletonBlock height={84} />
        <SkeletonBlock height={84} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <OfflineBanner />
      <View style={[s.tabWrap, { width: contentWidth, alignSelf: 'center', backgroundColor: colors.card, borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => setActiveTab('all')} style={[s.tabBtn, activeTab === 'all' && { backgroundColor: colors.primaryBg }]}>
          <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'all' && { color: colors.primary }]}>Tất cả ({items.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setActiveTab('unread')} style={[s.tabBtn, activeTab === 'unread' && { backgroundColor: colors.primaryBg }]}>
          <Text style={[s.tabText, { color: colors.textSecondary }, activeTab === 'unread' && { color: colors.primary }]}>Chưa đọc ({unreadCount})</Text>
        </TouchableOpacity>
      </View>
      <View style={[s.bulkRow, { width: contentWidth, alignSelf: 'center' }]}>
        {unreadCount > 0 && (
          <TouchableOpacity style={[s.markAllBtn, { flex: 1, backgroundColor: colors.card, borderColor: colors.border }]} onPress={markAllRead}>
            <Text style={[s.markAllText, { color: colors.primary }]}>Đánh dấu đã đọc</Text>
          </TouchableOpacity>
        )}
        {items.some((i) => i.isRead) && (
          <TouchableOpacity style={[s.deleteReadBtn, { flex: 1, backgroundColor: colors.card, borderColor: isDark ? colors.border : '#fecaca' }]} onPress={deleteReadAll}>
            <Text style={[s.deleteReadText, { color: colors.error }]}>Xóa thông báo đã đọc</Text>
          </TouchableOpacity>
        )}
      </View>
      <FlatList
        data={paged}
        keyExtractor={(i) => String(i.id)}
        renderItem={renderItem}
        contentContainerStyle={[s.list, { alignItems: 'center', paddingBottom: 90 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetch(true)} colors={[colors.primary]} />}
        ListEmptyComponent={
          <View style={s.emptyWrap}>
            <Ionicons name="notifications-off-outline" size={48} color={colors.textMuted} />
            <Text style={[s.emptyText, { color: colors.textMuted }]}>Chưa có thông báo nào</Text>
          </View>
        }
        windowSize={9}
        removeClippedSubviews
        initialNumToRender={10}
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
                <TouchableOpacity key={`p-${idx}`} style={[s.pageNumBtn, { backgroundColor: colors.card, borderColor: colors.border }, active && { backgroundColor: colors.primaryBg, borderColor: colors.primaryLight }]} onPress={() => setCurrentPage(p as number)}>
                  <Text style={[s.pageNumText, { color: colors.textPrimary }, active && { color: colors.primary }]}>{p}</Text>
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

      <Modal visible={showDeleteModal} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={[s.modalCard, { backgroundColor: colors.card }]}>
            <View style={[s.modalIcon, { backgroundColor: '#fff1f2' }]}>
              <Ionicons name="trash-outline" size={36} color="#ef4444" />
            </View>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Xóa thông báo đã đọc</Text>
            <Text style={[s.modalMsg, { color: colors.textSecondary }]}>
              Bạn có chắc chắn muốn xóa toàn bộ thông báo đã đọc không? Hành động này không thể hoàn tác.
            </Text>
            <View style={s.modalBtnRow}>
              <TouchableOpacity
                style={[s.modalBtnCancel, { backgroundColor: colors.bg, borderColor: colors.border }]}
                onPress={() => setShowDeleteModal(false)}
              >
                <Text style={[s.modalBtnCancelText, { color: colors.textSecondary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtnConfirm, { backgroundColor: '#ef4444' }]}
                onPress={async () => {
                  try {
                    setShowDeleteModal(false);
                    await notificationService.deleteReadAll();
                    await fetch(true);
                  } catch {
                    // ignore
                  }
                }}
              >
                <Ionicons name="trash-outline" size={16} color="#fff" />
                <Text style={s.modalBtnConfirmText}>Xóa</Text>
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
  tabWrap: { flexDirection: 'row', borderRadius: Radius.md, borderWidth: 1, overflow: 'hidden', marginTop: Spacing.md, marginHorizontal: Spacing.lg },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabText: { fontSize: 13, fontWeight: '700' },
  bulkRow: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 8, paddingHorizontal: Spacing.lg },
  list: { padding: Spacing.lg, paddingBottom: 40 },
  markAllBtn: { borderWidth: 1, borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  markAllText: { fontSize: 13, fontWeight: '700' },
  deleteReadBtn: { borderWidth: 1, borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  deleteReadText: { fontSize: 13, fontWeight: '700' },
  card: { width: '100%', maxWidth: 980, flexDirection: 'row', gap: 14, borderRadius: Radius.lg, padding: 16, borderWidth: 1, marginBottom: 12 },
  unreadDot: { position: 'absolute', top: 12, right: 12, width: 10, height: 10, borderRadius: 5 },
  iconWrap: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  notiTitle: { fontSize: 16, lineHeight: 22 },
  notiMsg: { fontSize: 14, marginTop: 6, lineHeight: 20 },
  notiTime: { fontSize: 12, marginTop: 8, fontWeight: '600' },
  emptyWrap: { alignItems: 'center', paddingVertical: 80, gap: 16 },
  emptyText: { fontSize: 16, fontWeight: '600' },
  paginationWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginHorizontal: Spacing.lg, marginBottom: 110, marginTop: 12, paddingVertical: 12 },
  pageNavBtn: { width: 40, height: 40, borderWidth: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pageBtnDisabled: { opacity: 0.4 },
  pageNumbersRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12 },
  pageNumBtn: { minWidth: 40, height: 40, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  pageNumText: { fontSize: 14, fontWeight: '800' },
  dots: { fontSize: 16, fontWeight: '800', marginHorizontal: 6 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { borderRadius: Radius.lg, padding: 24, alignItems: 'center', width: '100%', maxWidth: 340, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.18, shadowRadius: 16, elevation: 8 },
  modalIcon: { width: 72, height: 72, borderRadius: 36, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  modalMsg: { fontSize: 14, marginBottom: 24, textAlign: 'center', lineHeight: 21 },
  modalBtnRow: { flexDirection: 'row', gap: 10, width: '100%' },
  modalBtnCancel: { flex: 1, paddingVertical: 13, borderRadius: Radius.md, alignItems: 'center', borderWidth: 1 },
  modalBtnCancelText: { fontWeight: '700', fontSize: 15 },
  modalBtnConfirm: { flex: 1, paddingVertical: 13, borderRadius: Radius.md, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 },
  modalBtnConfirmText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  modalBtn: { width: '100%', paddingVertical: 14, borderRadius: Radius.md, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
