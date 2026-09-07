import React from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { DrawerContentComponentProps } from '@react-navigation/drawer';
import { useRouter } from 'expo-router';
import { useAuth } from '../state/AuthContext';
import { useTheme } from '../state/ThemeContext';
import { Colors, DarkColors, LightColors, Radius, Spacing } from '../theme';
import type { Role } from '../services/authService';
import { getCachedEffectiveApiBaseUrl } from '../services/apiClient';

type MenuItem = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
  roles: Role[];
  divider?: boolean;
};

const MENU_ITEMS: MenuItem[] = [
  // --- Dashboard (all business roles) ---
  {
    key: 'dashboard',
    label: 'Trang chủ',
    icon: 'home',
    route: 'dashboard',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
  {
    key: 'div-1',
    label: '',
    icon: 'remove',
    route: '',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
    divider: true,
  },
  // --- Documents (Employee only) ---
  {
    key: 'documents',
    label: 'Văn bản của tôi',
    icon: 'document-text',
    route: 'documents',
    roles: ['ADMIN', 'DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
  {
    key: 'div-2',
    label: '',
    icon: 'remove',
    route: '',
    roles: ['DIRECTOR', 'MANAGER'],
    divider: true,
  },
  // --- Workflow queues ---
  {
    key: 'signatures',
    label: 'Chờ ký duyệt',
    icon: 'create',
    route: 'signatures',
    roles: ['DIRECTOR', 'MANAGER'],
  },
  {
    key: 'publishing',
    label: 'Chờ ban hành',
    icon: 'send',
    route: 'publishing',
    roles: ['DIRECTOR', 'MANAGER'],
  },
  {
    key: 'div-3',
    label: '',
    icon: 'remove',
    route: '',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
    divider: true,
  },
  // --- Tra cứu + Báo cáo ---
  {
    key: 'archive',
    label: 'Tra cứu văn bản',
    icon: 'search',
    route: 'archive',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
  {
    key: 'reports',
    label: 'Báo cáo',
    icon: 'bar-chart',
    route: 'reports',
    roles: ['DIRECTOR', 'MANAGER'],
  },

  {
    key: 'near-overdue',
    label: 'Giám sát văn bản',
    icon: 'alarm',
    route: 'near-overdue',
    roles: ['DIRECTOR', 'MANAGER'],
  },
  {
    key: 'div-4',
    label: '',
    icon: 'remove',
    route: '',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
    divider: true,
  },
  // --- Utilities ---
  {
    key: 'ai-chat',
    label: 'Trợ lý AI',
    icon: 'sparkles',
    route: 'ai-chat',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
  {
    key: 'notifications',
    label: 'Thông báo',
    icon: 'notifications',
    route: 'notifications',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
  {
    key: 'profile',
    label: 'Hồ sơ cá nhân',
    icon: 'person',
    route: 'profile',
    roles: ['DIRECTOR', 'MANAGER', 'EMPLOYEE'],
  },
];

export default function CustomDrawerContent(props: DrawerContentComponentProps) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, toggleTheme, isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const role = user?.role ?? 'EMPLOYEE';
  const { height } = useWindowDimensions();
  const [logoutModalOpen, setLogoutModalOpen] = React.useState(false);
  const isLandscape = height < 500;

  const username = String(user?.employeeId ?? '').trim().toLowerCase();
  const visibleItems = MENU_ITEMS.filter((item) => {
    if (!item.roles.includes(role as Role)) return false;
    return !(item.key === 'documents' && username === 'tuandh');
  });

  const activeRoute = props.state?.routes?.[props.state.index]?.name ?? '';

  const handleNav = (route: string) => {
    props.navigation.closeDrawer();
    if (route === 'create-doc') {
      router.push('/(drawer)/documents/create' as any);
    } else if (route === 'signatures-detail') {
      router.push(`/${route}` as any);
    } else {
      router.push(`/(drawer)/${route}` as any);
    }
  };

  const handleLogout = () => {
    setLogoutModalOpen(true);
  };

  const doLogout = async () => {
    setLogoutModalOpen(false);
    props.navigation.closeDrawer();
    await logout();
    router.replace('/login');
  };

  return (
    <LinearGradient
      colors={[colors.sidebarStart, colors.sidebarEnd]}
      style={s.container}
    >
      <View style={[s.userSection, isLandscape && { paddingTop: 40, paddingBottom: Spacing.md }]}>
        <View style={s.avatarRow}>
          <LinearGradient
            colors={[colors.primary, colors.primary + 'dd']}
            style={s.avatar}
          >
            {user?.avatarUrl ? (
              <Image 
                source={{ 
                  uri: user.avatarUrl.startsWith('http') 
                    ? user.avatarUrl 
                    : `${getCachedEffectiveApiBaseUrl()}${user.avatarUrl.startsWith('/') ? '' : '/'}${user.avatarUrl}` 
                }} 
                style={s.avatarImage} 
                resizeMode="cover"
              />
            ) : (
              <Text style={s.avatarText}>
                {user?.fullName?.charAt(0)?.toUpperCase() ?? '?'}
              </Text>
            )}
          </LinearGradient>

          <View style={s.userInfo}>
            <Text style={s.userName} numberOfLines={1}>
              {user?.fullName ?? 'Người dùng'}
            </Text>
            <Text style={[s.userRole, { color: 'rgba(255,255,255,0.6)' }]} numberOfLines={1}>
              {user?.positionName ?? user?.roleName ?? ''}
            </Text>
          </View>
        </View>
        <View style={s.brandRow}>
          <Text style={[s.brandText, { color: colors.primaryLight }]}>BATECO</Text>
          <Text style={s.brandSub}>E-Office</Text>
        </View>
      </View>

      <ScrollView style={s.menuScroll} showsVerticalScrollIndicator={false}>
        {visibleItems.map((item) => {
          if (item.divider) {
            return <View key={item.key} style={s.divider} />;
          }
          const isActive =
            activeRoute === item.route ||
            (item.route === 'documents' && activeRoute.startsWith('documents'));
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => handleNav(item.route)}
              activeOpacity={0.7}
              style={[s.menuItem, isActive && { ...s.menuItemActive, shadowColor: colors.primary }]}
            >
              {isActive ? (
                <LinearGradient
                  colors={[colors.primary, colors.primaryDark]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.menuItemGradient}
                >
                  <Ionicons name={item.icon} size={20} color="#fff" />
                  <Text style={s.menuTextActive}>{item.label}</Text>
                </LinearGradient>
              ) : (
                <View style={s.menuItemInner}>
                  <Ionicons name={item.icon} size={20} color="rgba(255,255,255,0.5)" />
                  <Text style={s.menuText}>{item.label}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={s.footer}>
        <View style={s.divider} />
        <TouchableOpacity onPress={toggleTheme} style={s.themeBtn} activeOpacity={0.7}>
          <Ionicons name={isDark ? 'sunny' : 'moon'} size={20} color="rgba(255,255,255,0.6)" />
          <Text style={s.logoutText}>Giao diện: {isDark ? 'Sáng' : 'Tối'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleLogout} style={s.logoutBtn} activeOpacity={0.7}>
          <Ionicons name="log-out-outline" size={20} color="rgba(255,255,255,0.6)" />
          <Text style={s.logoutText}>Đăng xuất</Text>
        </TouchableOpacity>
        <Text style={s.version}>v1.0 — Powered by Enterprise AI</Text>
      </View>
      <Modal
        visible={logoutModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLogoutModalOpen(false)}
      >
        <View style={[s.modalOverlay, { backgroundColor: isDark ? 'rgba(0,0,0,0.7)' : 'rgba(2,6,23,0.5)' }]}>
          <View style={[s.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[s.modalTitle, { color: colors.textPrimary }]}>Đăng xuất</Text>
            <Text style={[s.modalText, { color: colors.textSecondary }]}>Bạn có chắc muốn đăng xuất khỏi E-Office không?</Text>
            <View style={s.modalActions}>
              <TouchableOpacity style={[s.modalBtn, s.cancelBtn, { backgroundColor: isDark ? colors.bg : '#f1f5f9' }]} onPress={() => setLogoutModalOpen(false)}>
                <Text style={[s.cancelText, { color: colors.textPrimary }]}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, s.confirmBtn, { backgroundColor: colors.error }]} onPress={doLogout}>
                <Text style={s.confirmText}>Đăng xuất</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  userSection: {
    paddingTop: 60,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', elevation: 4, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontSize: 20, fontWeight: '800' },

  userInfo: { flex: 1 },
  userName: { color: '#fff', fontSize: 16, fontWeight: '800' },
  userRole: { fontSize: 13, marginTop: 4 },
  brandRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 16 },
  brandText: { fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  brandSub: { color: 'rgba(255,255,255,0.4)', fontSize: 13, fontWeight: '700' },
  menuScroll: { flex: 1, paddingTop: Spacing.md },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginHorizontal: Spacing.md, marginVertical: Spacing.sm },
  menuItem: { marginHorizontal: Spacing.md, marginVertical: 4, borderRadius: Radius.md, overflow: 'hidden' },
  menuItemActive: { shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
  menuItemGradient: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderRadius: Radius.md },
  menuItemInner: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  menuText: { color: 'rgba(255,255,255,0.6)', fontSize: 15, fontWeight: '600' },
  menuTextActive: { color: '#fff', fontSize: 15, fontWeight: '800' },
  footer: { paddingHorizontal: Spacing.lg, paddingBottom: 40 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  themeBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  logoutText: { color: 'rgba(255,255,255,0.6)', fontSize: 14, fontWeight: '600' },
  version: { color: 'rgba(255,255,255,0.3)', fontSize: 11, textAlign: 'center', marginTop: 12, fontWeight: '600' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 20, padding: 20, borderWidth: 1, elevation: 12 },
  modalTitle: { fontSize: 22, fontWeight: '900' },
  modalText: { marginTop: 10, fontSize: 15, lineHeight: 22, fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  cancelBtn: {},
  confirmBtn: {},
  cancelText: { fontWeight: '800', fontSize: 15 },
  confirmText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
