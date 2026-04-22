import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/state/AuthContext';
import { Colors, DarkColors, LightColors } from '../src/theme';
import { useTheme } from '../src/state/ThemeContext';

export default function AppIndex() {
  const router = useRouter();
  const { loading, user } = useAuth();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    router.replace('/(drawer)/dashboard' as any);
  }, [loading, user]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}
