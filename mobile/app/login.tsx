import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../src/state/AuthContext';
import { getCachedEffectiveApiBaseUrl, loadApiBaseFromStorage } from '../src/services/apiClient';
import { Colors, Radius, Spacing, LightColors, DarkColors } from '../src/theme';
import { useTheme } from '../src/state/ThemeContext';
import { StatusBar } from 'expo-status-bar';
import { hapticError, hapticSuccess } from '../src/utils/feedback';
import AppAlertModal from '../src/components/AppAlertModal';

function formatLoginError(e: any): string {
  const detail =
    e?.response?.data?.message ?? e?.message ?? 'Vui lòng kiểm tra lại tài khoản hoặc mật khẩu.';
  const msg = String(detail);
  const noResponse = !e?.response;
  
  // Kiểm tra nếu lỗi do kết nối mạng hoặc timeout
  const looksNetwork =
    noResponse &&
    (msg.toLowerCase().includes('network') ||
      msg.toLowerCase().includes('timeout') ||
      msg.toLowerCase().includes('econnrefused') ||
      msg.toLowerCase().includes('failed to fetch'));

  if (looksNetwork) {
    const api = String(e?.config?.baseURL || getCachedEffectiveApiBaseUrl());
    return `Lỗi kết nối: Không thể truy cập máy chủ.\n\n` +
           `• Vui lòng kiểm tra Wi-Fi/4G của bạn.\n` +
           `• Kiểm tra địa chỉ máy chủ trong phần "Cấu hình máy chủ" bên dưới.\n\n` +
           `Chi tiết kỹ thuật:\n- Đang gọi: ${api}\n- Lỗi: ${msg}`;
  }
  
  return msg;
}



export default function LoginScreen() {
  const router = useRouter();
  const { isDark } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const { login, loading: authLoading } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [alert, setAlert] = useState<{ visible: boolean; title: string; message: string; variant: 'info' | 'success' | 'error' }>({
    visible: false,
    title: '',
    message: '',
    variant: 'info'
  });

  useEffect(() => {
    void loadApiBaseFromStorage();
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Refresh API base whenever returning from server settings screen.
      void loadApiBaseFromStorage();
    }, []),
  );

  const navigateHome = () => {
    // Navigate thẳng đến dashboard, không qua index.tsx
    // (tránh race condition: user state chưa commit kịp khi index.tsx mount)
    router.replace('/(drawer)/dashboard' as any);
  };

  const onSubmit = async () => {
    if (!username.trim() || !password.trim()) {
      setAlert({ visible: true, title: 'Thiếu thông tin', message: 'Vui lòng nhập tên đăng nhập và mật khẩu', variant: 'error' });
      return;
    }
    try {
      setSubmitting(true);
      await login(username.trim(), password);
      await hapticSuccess();
      navigateHome();
    } catch (e: any) {
      await hapticError();
      setAlert({ visible: true, title: 'Đăng nhập thất bại', message: formatLoginError(e), variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };



  if (authLoading) {
    return (
      <View style={[s.loadingContainer, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={isDark ? ['#020617', '#0f172a'] : ['#0f172a', '#1e1b4b', '#312e81', '#4338ca']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.gradient}
    >
      <SafeAreaView style={s.safe}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={s.scroll}
            keyboardShouldPersistTaps="handled"
          >
            {/* Branding */}
            <View style={s.brandSection}>
              <View style={s.badge}>
                <Text style={s.badgeText}>ENTERPRISE</Text>
              </View>
              <Text style={s.brandTitle}>BATECO</Text>
              <Text style={s.brandSubtitle}>
                Hệ thống quản lý văn bản{'\n'}& ký số điện tử
              </Text>

              <View style={s.featureRow}>
                <Ionicons name="document-text" size={20} color="#60a5fa" />
                <Text style={s.featureText}>Quản lý văn bản tập trung</Text>
              </View>
              <View style={s.featureRow}>
                <Ionicons name="shield-checkmark" size={20} color="#60a5fa" />
                <Text style={s.featureText}>Ký số & phê duyệt an toàn</Text>
              </View>
              <View style={s.featureRow}>
                <Ionicons name="cloud" size={20} color="#60a5fa" />
                <Text style={s.featureText}>Lưu trữ đám mây bảo mật</Text>
              </View>
            </View>

            {/* Form Card */}
            <View style={[s.card, { backgroundColor: colors.card, shadowColor: '#000' }]}>
              <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Đăng nhập</Text>
              <Text style={[s.cardSubtitle, { color: colors.textSecondary }]}>
                Chào mừng bạn quay trở lại!
              </Text>

              <View style={s.inputGroup}>
                <Text style={[s.label, { color: colors.textSecondary }]}>Tên đăng nhập</Text>
                <View style={[s.inputWrapper, { borderColor: colors.border, backgroundColor: isDark ? colors.bg : '#f8fafc' }]}>
                  <Ionicons
                    name="person-outline"
                    size={20}
                    color={colors.textMuted}
                    style={s.inputIcon}
                  />
                  <TextInput
                    value={username}
                    onChangeText={setUsername}
                    placeholder="Nhập tên đăng nhập"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[s.input, { color: colors.textPrimary }]}
                  />
                </View>
              </View>

              <View style={s.inputGroup}>
                <Text style={[s.label, { color: colors.textSecondary }]}>Mật khẩu</Text>
                <View style={[s.inputWrapper, { borderColor: colors.border, backgroundColor: isDark ? colors.bg : '#f8fafc' }]}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={20}
                    color={colors.textMuted}
                    style={s.inputIcon}
                  />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPassword}
                    style={[s.input, { flex: 1, color: colors.textPrimary }]}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    style={s.eyeBtn}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                onPress={onSubmit}
                disabled={submitting}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={[colors.primary, colors.primary + 'dd']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.loginBtn}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="log-in-outline" size={22} color="#fff" />
                      <Text style={s.loginBtnText}>ĐĂNG NHẬP</Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push('/server-settings' as any)}
                style={s.serverLink}
                activeOpacity={0.7}
              >
                <Ionicons name="settings-outline" size={18} color={colors.primary} />
                <Text style={[s.serverLinkText, { color: colors.primary }]}>Cấu hình máy chủ (đổi Wi‑Fi / IP)</Text>
              </TouchableOpacity>
            </View>



            <Text style={s.footer}>
              © 2026 BATECO v1.0 — Powered by Enterprise AI
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <AppAlertModal
        visible={alert.visible}
        title={alert.title}
        message={alert.message}
        variant={alert.variant}
        onClose={() => setAlert({ ...alert, visible: false })}
      />
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  gradient: { flex: 1 },
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: Spacing.xl,
    paddingBottom: 40,
    paddingTop: 40,
    justifyContent: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  brandSection: { alignItems: 'center', marginBottom: 32 },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: Radius.full,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 12,
  },
  badgeText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 3,
  },
  brandTitle: {
    fontSize: 48,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: 4,
  },
  brandSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 22,
    fontWeight: '600'
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: Radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignSelf: 'stretch',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)'
  },
  featureText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '700' },

  card: {
    borderRadius: Radius.xl,
    padding: 28,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 32,
    elevation: 12,
  },
  cardTitle: { fontSize: 26, fontWeight: '900' },
  cardSubtitle: {
    fontSize: 14,
    marginTop: 6,
    marginBottom: 24,
    fontWeight: '600'
  },

  inputGroup: { marginBottom: 18 },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
  },
  inputIcon: { marginRight: 12 },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: '600'
  },
  eyeBtn: { padding: 8 },

  loginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 56,
    borderRadius: Radius.md,
    marginTop: 8,
    elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10
  },
  loginBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  serverLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 24,
    paddingVertical: 12,
  },
  serverLinkText: {
    fontSize: 14,
    fontWeight: '800',
  },

  demoSection: { marginTop: 32, alignItems: 'center' },
  demoTitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.65)',
    marginBottom: 16,
    fontWeight: '800',
  },
  demoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  demoBtn: {
    borderWidth: 1.5,
    borderRadius: Radius.full,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minWidth: 100,
    alignItems: 'center',
  },
  demoBtnText: { fontSize: 13, fontWeight: '900' },

  footer: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 40,
    fontWeight: '600'
  },
});
