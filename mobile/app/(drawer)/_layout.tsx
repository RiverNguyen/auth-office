import React from 'react';
import { useWindowDimensions } from 'react-native';
import { Drawer } from 'expo-router/drawer';
import CustomDrawerContent from '../../src/components/CustomDrawer';
import { DarkColors, LightColors } from '../../src/theme';
import { useTheme } from '../../src/state/ThemeContext';
import { useAuth } from '../../src/state/AuthContext';
import { useMemo } from 'react';

export default function DrawerLayout() {
  const { isDark } = useTheme();
  const { user } = useAuth();
  const colors = isDark ? DarkColors : LightColors;
  const { width } = useWindowDimensions();

  const isLeadership = useMemo(() => {
    const r = (user?.role ?? '').toUpperCase();
    return r === 'DIRECTOR' || r === 'MANAGER' || r === 'ADMIN';
  }, [user?.role]);

  const drawerWidth = Math.min(width * 0.75, 320);

  return (
    <Drawer
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.sidebarStart },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '800', fontSize: 18 },
        drawerType: 'front',
        drawerPosition: 'right',
        drawerStyle: {
          width: drawerWidth,
          backgroundColor: colors.sidebarStart,
        },
        swipeEnabled: true,
        swipeEdgeWidth: 50,
        overlayColor: 'rgba(0,0,0,0.5)',
      }}
    >
      <Drawer.Screen name="dashboard" options={{ title: 'Trang chủ' }} />
      <Drawer.Screen name="documents" options={{ title: 'Văn bản của tôi', headerShown: false }} />
      <Drawer.Screen name="signatures" options={{ title: 'Chờ ký duyệt' }} />
      <Drawer.Screen name="publishing" options={{ title: 'Chờ ban hành' }} />
      <Drawer.Screen name="archive" options={{ title: 'Tra cứu văn bản' }} />
      <Drawer.Screen name="reports" options={{ title: 'Báo cáo' }} />
      <Drawer.Screen name="notifications" options={{ title: 'Thông báo' }} />
      <Drawer.Screen name="ai-chat" options={{ title: 'Trợ lý AI', headerShown: false }} />
      <Drawer.Screen name="profile" options={{ title: 'Hồ sơ cá nhân' }} />
      {isLeadership && <Drawer.Screen name="near-overdue" options={{ title: 'Giám sát văn bản' }} />}
    </Drawer>
  );
}
