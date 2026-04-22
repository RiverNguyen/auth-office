import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  API_BASE_URL_DEFAULT,
  clearApiBaseUrlOverride,
  getStoredApiBaseOverride,
  loadApiBaseFromStorage,
  saveApiBaseUrlOverride,
} from '../src/services/apiClient';
import { Colors, Radius, Spacing, LightColors, DarkColors } from '../src/theme';
import { useTheme } from '../src/state/ThemeContext';

export default function ServerSettingsScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const [value, setValue] = useState('');
  const [hasOverride, setHasOverride] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    await loadApiBaseFromStorage();
    const override = await getStoredApiBaseOverride();
    setHasOverride(Boolean(override));
    setValue(override ?? '');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await refresh();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const onSave = async () => {
    try {
      setSaving(true);
      const t = value.trim();
      if (!t) {
        await clearApiBaseUrlOverride();
        await refresh();
        Alert.alert('Đã lưu', 'Đang dùng địa chỉ mặc định từ bản cài đặt.');
        router.back();
        return;
      }
      await saveApiBaseUrlOverride(t);
      await refresh();
      Alert.alert('Đã lưu', 'Địa chỉ máy chủ đã cập nhật. Bạn có thể đăng nhập lại.');
      router.back();
    } catch (e: any) {
      Alert.alert('Không lưu được', e?.message ?? 'Thử lại sau.');
    } finally {
      setSaving(false);
    }
  };

  const onReset = () => {
    Alert.alert('Xóa ghi đè?', 'App sẽ dùng lại địa chỉ mặc định lúc build APK.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          await clearApiBaseUrlOverride();
          await refresh();
          setValue('');
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[s.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <View style={[s.header, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Máy chủ API</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={[s.help, { color: colors.textSecondary }]}>
          Khi đổi Wi‑Fi, IP máy tính chạy Docker thường thay đổi. Nhập URL gateway mới (cùng cổng, ví dụ{' '}
          <Text style={s.mono}>:8010</Text>) — không cần build lại APK.
        </Text>

        <Text style={[s.label, { color: colors.textSecondary }]}>Địa chỉ đang dùng</Text>
        <TextInput
          value={value}
          onChangeText={setValue}
          placeholder={API_BASE_URL_DEFAULT}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[s.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.card }]}
        />

        <Text style={[s.hint, { color: colors.textMuted }]}>
          Mặc định từ bản build:{' '}
          <Text style={s.mono}>{API_BASE_URL_DEFAULT}</Text>
          {hasOverride ? '' : ' (đang dùng)'}
        </Text>

        <TouchableOpacity
          style={[s.primaryBtn, { backgroundColor: colors.primary }, saving && s.btnDisabled]}
          onPress={onSave}
          disabled={saving}
          activeOpacity={0.85}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.primaryBtnText}>Lưu</Text>
          )}
        </TouchableOpacity>

        {hasOverride ? (
          <TouchableOpacity style={s.secondaryBtn} onPress={onReset} activeOpacity={0.85}>
            <Text style={[s.secondaryBtnText, { color: colors.error }]}>Xóa ghi đè, dùng mặc định build</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={[s.tips, { color: colors.textMuted }]}>
          • Emulator Android: thử <Text style={s.mono}>http://10.0.2.2:8010</Text>
          {'\n'}• Máy thật: <Text style={s.mono}>http://&lt;IP-LAN-máy-tính&gt;:8010</Text> (cùng Wi‑Fi)
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  backBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  scroll: { padding: Spacing.lg, paddingBottom: 40 },
  help: { fontSize: 14, lineHeight: 22, marginBottom: 24 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 10 },
  input: {
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  hint: { fontSize: 12, marginTop: 12, lineHeight: 18 },
  mono: { fontWeight: '700' },
  primaryBtn: {
    marginTop: 32,
    borderRadius: Radius.md,
    paddingVertical: 16,
    alignItems: 'center',
    elevation: 4, shadowColor: '#000', shadowOffset: { width:0, height:3 }, shadowOpacity:0.2, shadowRadius:6
  },
  btnDisabled: { opacity: 0.7 },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  secondaryBtn: {
    marginTop: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '700' },
  tips: { marginTop: 32, fontSize: 12, lineHeight: 20 },
});
