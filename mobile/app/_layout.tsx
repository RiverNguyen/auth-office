import React, { useEffect, useState, useCallback } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '../src/state/AuthContext';
import { ThemeProvider } from '../src/state/ThemeContext';
import { NotificationProvider } from '../src/state/NotificationContext';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Platform, Text, TextInput, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
} from '@expo-google-fonts/be-vietnam-pro';
import NotificationBootstrap from '../src/components/NotificationBootstrap';
import { loadApiBaseFromStorage } from '../src/services/apiClient';
import { registerBackgroundNotificationTask } from '../src/tasks/backgroundNotificationTask';

// Giữ splash screen hiển thị cho đến khi chúng ta sẵn sàng
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [apiBaseReady, setApiBaseReady] = useState(false);
  const [fontsLoaded] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  });

  useEffect(() => {
    void (async () => {
      try {
        await loadApiBaseFromStorage();
      } finally {
        setApiBaseReady(true);
      }
    })();
    // Register background fetch task for notifications (works when app is backgrounded)
    void registerBackgroundNotificationTask();
  }, []);

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded && apiBaseReady) {
      // Ẩn splash screen sau khi mọi thứ đã sẵn sàng
      await SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, apiBaseReady]);

  if (!fontsLoaded || !apiBaseReady) {
    return null; // Không trả về View trắng, giữ Splash screen của Expo
  }

  (Text as any).defaultProps = (Text as any).defaultProps || {};
  (Text as any).defaultProps.style = [{ fontFamily: 'BeVietnamPro_400Regular' }, (Text as any).defaultProps.style];
  (TextInput as any).defaultProps = (TextInput as any).defaultProps || {};
  (TextInput as any).defaultProps.style = [{ fontFamily: 'BeVietnamPro_400Regular' }, (TextInput as any).defaultProps.style];

  return (
    <ThemeProvider>
      <NotificationProvider>
        <AuthProvider>
          <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayoutRootView}>
            <NotificationBootstrap />
            <StatusBar style="light" />
            <Stack screenOptions={{ 
              headerShown: false, 
              gestureEnabled: true, 
              gestureDirection: 'horizontal',
               animation: 'fade',
              fullScreenGestureEnabled: true,
              animationMatchesGesture: true,
            }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="login" />
              <Stack.Screen name="server-settings" />
              <Stack.Screen name="(drawer)" />
              <Stack.Screen name="document-detail" />
              <Stack.Screen name="signatures-detail" />
              <Stack.Screen name="pdf-viewer" />
              <Stack.Screen name="+not-found" />
            </Stack>
          </GestureHandlerRootView>
        </AuthProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
}
