import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Colors, Radius, Spacing } from '../theme';
import { useAuth } from '../state/AuthContext';
import { useNotifications } from '../state/NotificationContext';
import { useTheme } from '../state/ThemeContext';

type TabItem = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
};

const EMPLOYEE_TABS: TabItem[] = [
  { key: 'dashboard', label: 'Trang chủ', icon: 'home', route: '/(drawer)/dashboard' },
  { key: 'documents', label: 'VB tôi', icon: 'document-text', route: '/(drawer)/documents' },
  { key: 'archive', label: 'Tra cứu', icon: 'search', route: '/(drawer)/archive' },
  { key: 'notifications', label: 'Thông báo', icon: 'notifications', route: '/(drawer)/notifications' },
];

const LEADER_TABS: TabItem[] = [
  { key: 'dashboard', label: 'Trang chủ', icon: 'home', route: '/(drawer)/dashboard' },
  { key: 'signatures', label: 'Chờ ký', icon: 'create', route: '/(drawer)/signatures' },
  { key: 'publishing', label: 'Ban hành', icon: 'send', route: '/(drawer)/publishing' },
  { key: 'notifications', label: 'Thông báo', icon: 'notifications', route: '/(drawer)/notifications' },
];

export default function MainBottomTabs() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const { from } = useLocalSearchParams<{ from?: string }>();
  
  const tabs = user?.role === 'EMPLOYEE' ? EMPLOYEE_TABS : LEADER_TABS;
  
  const dockBg = isDark ? 'rgba(30,30,30,0.6)' : 'rgba(255,255,255,0.7)';
  const labelColor = isDark ? '#d1d5db' : '#4b5563';
  const activeColor = isDark ? '#60a5fa' : Colors.primary;

  const isActiveTab = (key: string) => {
    if (from === 'archive') return key === 'archive';
    if (from === 'notifications') return key === 'notifications';
    if (from === 'signatures') return key === 'signatures';
    if (from === 'publishing') return key === 'publishing';
    if (from === 'documents') return key === 'documents';

    if (key === 'documents') return pathname.includes('/documents');
    if (key === 'dashboard') return pathname === '/(drawer)/dashboard' || pathname === '/dashboard';
    if (key === 'archive') return pathname.includes('/archive');
    if (key === 'notifications') return pathname.includes('/notifications');
    if (key === 'signatures') return pathname.includes('/signatures');
    if (key === 'publishing') return pathname.includes('/publishing');
    return false;
  };

  const dockWidth = Math.min(width - 40, 500);

  return (
    <View 
      style={[
        s.container, 
        { 
          bottom: Math.max(20, insets.bottom), 
          width: dockWidth,
          left: (width - dockWidth) / 2
        }
      ]}
    >
      <BlurView
        intensity={isDark ? 30 : 50}
        tint={isDark ? 'dark' : 'light'}
        style={[s.blur, { backgroundColor: dockBg }]}
      >
        <View style={s.content}>
          {tabs.map((tab) => {
            const active = isActiveTab(tab.key);
            const hasBadge = tab.key === 'notifications' && (unreadCount || 0) > 0;

            return (
              <TouchableOpacity
                key={tab.key}
                style={s.item}
                onPress={() => router.replace(tab.route as any)}
                activeOpacity={0.7}
              >
                <View style={s.iconWrap}>
                  <Ionicons
                    name={active ? tab.icon : `${tab.icon}-outline` as keyof typeof Ionicons.glyphMap}
                    size={22}
                    color={active ? activeColor : labelColor}
                  />
                  {hasBadge && <View style={s.badgeDot} />}
                </View>
                <Text style={[s.label, { color: active ? activeColor : labelColor }]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BlurView>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    position: 'absolute',
    borderRadius: Radius.full,
    overflow: Platform.OS === 'ios' ? 'visible' : 'hidden', // Required for BlurView on Android
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  blur: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: Radius.full,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  content: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  item: { 
    alignItems: 'center', 
    justifyContent: 'center', 
    flex: 1,
    gap: 3, 
    paddingVertical: 2 
  },
  iconWrap: { position: 'relative' },
  badgeDot: { 
    position: 'absolute', 
    top: -2, 
    right: -2, 
    width: 8, 
    height: 8, 
    borderRadius: 4, 
    backgroundColor: '#ef4444', 
    borderWidth: 1,
    borderColor: '#fff'
  },
  label: { 
    fontSize: 10, 
    fontWeight: '700' 
  },
});




