import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { Colors } from '../../../src/theme';

export default function DocumentsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.sidebarStart },
        headerTintColor: Colors.textWhite,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
        contentStyle: { backgroundColor: Colors.bg },
        gestureEnabled: true,
        gestureDirection: 'horizontal',
        fullScreenGestureEnabled: true,
        customAnimationOnGesture: true,
        animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="create" options={{ title: 'Tạo văn bản' }} />
      <Stack.Screen name="[id]" options={{ title: 'Chi tiết văn bản', headerShown: false }} />
    </Stack>
  );
}
