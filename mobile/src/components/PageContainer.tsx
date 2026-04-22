import React from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { Colors, Spacing } from '../theme';

export default function PageContainer({
  children,
  scroll = false,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: ViewStyle;
}) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 980);

  if (scroll) {
    return (
      <ScrollView style={s.root} contentContainerStyle={[s.scrollContent, { alignItems: 'center' }]}>
        <View style={[s.content, { width: contentWidth }, contentStyle]}>{children}</View>
      </ScrollView>
    );
  }

  return (
    <View style={s.root}>
      <View style={[s.content, { width: contentWidth }, contentStyle]}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  scrollContent: { paddingBottom: 32, paddingTop: Spacing.md },
  content: { alignSelf: 'center' },
});
