import React, { useState, useEffect } from 'react';
import {
  Alert, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View,
  TextInput, ActivityIndicator, Switch, Image, ImageSourcePropType, RefreshControl
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../src/state/AuthContext';
import { useTheme } from '../../src/state/ThemeContext';
import { LightColors, DarkColors, Radius, Spacing, Colors } from '../../src/theme';
import apiClient, { getCachedEffectiveApiBaseUrl } from '../../src/services/apiClient';
import authService from '../../src/services/authService';
import OfflineBanner from '../../src/components/OfflineBanner';
import SkeletonBlock from '../../src/components/SkeletonBlock';
import MainBottomTabs from '../../src/components/MainBottomTabs';

type ProfileTab = 'info' | 'password' | 'notification' | 'theme' | 'signature';

export default function ProfileScreen() {
  const { user, setUser, reloadProfile } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width - Spacing.lg * 2, 700);

  const [activeTab, setActiveTab] = useState<ProfileTab>('info');
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Auto-reload on focus
  useFocusEffect(
    React.useCallback(() => {
      reloadProfile();
    }, [reloadProfile])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await reloadProfile();
    setRefreshing(false);
  };

  // Form states
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [displayName, setDisplayName] = useState(user?.displayName || user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  
  // Password states
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  // Notification states (global toggle)
  const [notifEnabled, setNotifEnabled] = useState(true);

  // Digital signature states
  const [sigProvider, setSigProvider] = useState('MISA_ESIGN');
  const [sigUsername, setSigUsername] = useState('');
  const [sigPassword, setSigPassword] = useState('');
  const [sigConfigured, setSigConfigured] = useState(false);

  const fetchSignatureConfig = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/api/v1/users/me/digital-signature-config');
      const data = res.data?.data;
      if (data) {
        setSigProvider(data.provider || 'MISA_ESIGN');
        setSigUsername(data.username || '');
        setSigConfigured(data.hasPassword);
      }
    } catch (err) {
      console.error('Failed to fetch signature config:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'signature') {
      fetchSignatureConfig();
    }
  }, [activeTab]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setDisplayName(user.displayName || user.fullName || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Lỗi', 'Cần quyền truy cập thư viện ảnh để đổi avatar');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled) {
      uploadAvatar(result.assets[0].uri);
    }
  };

  const uploadAvatar = async (uri: string) => {
    try {
      setUpdating(true);
      const formData = new FormData();
      const filename = uri.split('/').pop() || 'avatar.jpg';
      const match = /\.(\w+)$/.exec(filename);
      const type = match ? `image/${match[1]}` : `image`;

      formData.append('file', { uri, name: filename, type } as any);

      const res = await apiClient.post('/api/v1/upload/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      
      const url = res.data?.data?.url || res.data?.url;
      await authService.updateProfile({ avatarUrl: url });
      if (user) {
        setUser({ ...user, avatar: url, avatarUrl: url });
      }
      Alert.alert('Thành công', 'Đã cập nhật ảnh đại diện');
    } catch (err) {
      console.error(err);
      Alert.alert('Lỗi', 'Không thể tải ảnh lên');
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateInfo = async () => {
    try {
      setUpdating(true);
      const updated = await authService.updateProfile({
        displayName: displayName.trim(),
        phone: phone.trim(),
      });
      setUser({
        ...user!,
        displayName: updated.displayName ?? fullName,
        phone: updated.phone ?? '',
      });
      Alert.alert('Thành công', 'Đã cập nhật thông tin cá nhân');
    } catch (err: any) {
      Alert.alert('Lỗi', err?.response?.data?.message || 'Không thể cập nhật thông tin');
    } finally {
      setUpdating(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPwd !== confirmPwd) {
      Alert.alert('Lỗi', 'Mật khẩu xác nhận không khớp');
      return;
    }
    if (newPwd.length < 8) {
      Alert.alert('Lỗi', 'Mật khẩu mới phải có ít nhất 8 ký tự');
      return;
    }

    try {
      setUpdating(true);
      await authService.changePassword(oldPwd, newPwd);
      Alert.alert('Thành công', 'Đã đổi mật khẩu thành công');
      setOldPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } catch (err: any) {
      Alert.alert('Lỗi', err?.response?.data?.message || 'Đổi mật khẩu thất bại');
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateSignatureConfig = async () => {
    if (!sigUsername.trim()) {
      Alert.alert('Lỗi', 'Vui lòng nhập tên tài khoản chữ ký số');
      return;
    }
    try {
      setUpdating(true);
      await apiClient.post('/api/v1/users/me/digital-signature-config', {
        provider: sigProvider,
        username: sigUsername.trim(),
        password: sigPassword ? sigPassword : undefined,
      });
      setSigPassword('');
      setSigConfigured(true);
      Alert.alert('Thành công', 'Đã cập nhật cấu hình chữ ký số');
      await fetchSignatureConfig();
    } catch (err: any) {
      Alert.alert('Lỗi', err?.response?.data?.message || 'Không thể cập nhật cấu hình chữ ký số');
    } finally {
      setUpdating(false);
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'info':
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
             <Text style={[s.tabTitle, { color: colors.textPrimary }]}>Thông tin cá nhân</Text>
             <Text style={[s.tabSub, { color: colors.textSecondary }]}>Cập nhật thông tin hiển thị trên hệ thống</Text>
             
             <View style={s.form}>
                <InputGroup label="Họ và tên" value={fullName} onChange={setFullName} colors={colors} />
                <InputGroup label="Tên hiển thị" value={displayName} onChange={setDisplayName} colors={colors} />
                <InputGroup label="Email" value={email} onChange={setEmail} colors={colors} />
                <InputGroup label="Số điện thoại" value={phone} onChange={setPhone} colors={colors} />
                <View style={s.readOnlyGroup}>
                   <Text style={[s.label, { color: colors.textMuted }]}>Phòng ban (Không thể sửa)</Text>
                   <Text style={[s.readOnlyText, { color: colors.textSecondary }]}>{user?.departmentName}</Text>
                </View>
                <View style={s.readOnlyGroup}>
                   <Text style={[s.label, { color: colors.textMuted }]}>Chức danh (Không thể sửa)</Text>
                   <Text style={[s.readOnlyText, { color: colors.textSecondary }]}>{user?.positionName}</Text>
                </View>

                <TouchableOpacity style={[s.saveBtn, { backgroundColor: colors.primary }]} onPress={handleUpdateInfo} disabled={updating}>
                  {updating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.saveBtnText}>Lưu thay đổi</Text>}
                </TouchableOpacity>
             </View>
          </View>
        );
      case 'password':
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
             <Text style={[s.tabTitle, { color: colors.textPrimary }]}>Đổi mật khẩu</Text>
             <Text style={[s.tabSub, { color: colors.textSecondary }]}>Mật khẩu tối thiểu 8 ký tự, bao gồm chữ và số</Text>
             
             <View style={s.form}>
                <InputGroup label="Mật khẩu hiện tại" value={oldPwd} onChange={setOldPwd} colors={colors} secure />
                <InputGroup label="Mật khẩu mới" value={newPwd} onChange={setNewPwd} colors={colors} secure />
                <InputGroup label="Xác nhận mật khẩu mới" value={confirmPwd} onChange={setConfirmPwd} colors={colors} secure />

                <TouchableOpacity style={[s.saveBtn, { backgroundColor: Colors.warning }]} onPress={handleChangePassword} disabled={updating}>
                  {updating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.saveBtnText}>Cập nhật mật khẩu</Text>}
                </TouchableOpacity>
             </View>
          </View>
        );
      case 'notification':
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
             <Text style={[s.tabTitle, { color: colors.textPrimary }]}>Thông báo</Text>
             <Text style={[s.tabSub, { color: colors.textSecondary }]}>Cài đặt nhận thông báo từ hệ thống</Text>
             
             <View style={[s.settingRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                   <Text style={[s.settingLabel, { color: colors.textPrimary }]}>Nhận thông báo đẩy</Text>
                   <Text style={[s.settingDesc, { color: colors.textMuted }]}>Cho phép ứng dụng gửi thông báo về máy</Text>
                </View>
                <Switch value={notifEnabled} onValueChange={setNotifEnabled} trackColor={{ true: colors.primary }} />
             </View>
          </View>
        );
      case 'theme':
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
             <Text style={[s.tabTitle, { color: colors.textPrimary }]}>Giao diện</Text>
             <Text style={[s.tabSub, { color: colors.textSecondary }]}>Tùy chỉnh màu sắc hiển thị</Text>
             
             <TouchableOpacity style={[s.settingRow, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={toggleTheme}>
                <View style={{ flex: 1 }}>
                   <Text style={[s.settingLabel, { color: colors.textPrimary }]}>Chế độ tối (Dark Mode)</Text>
                   <Text style={[s.settingDesc, { color: colors.textMuted }]}>Giảm mỏi mắt khi sử dụng ban đêm</Text>
                </View>
                <Ionicons name={isDark ? "moon" : "sunny"} size={24} color={isDark ? colors.primary : '#f59e0b'} />
             </TouchableOpacity>
          </View>
        );
      case 'signature':
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
             <Text style={[s.tabTitle, { color: colors.textPrimary }]}>Cấu hình chữ ký số CA</Text>
             <Text style={[s.tabSub, { color: colors.textSecondary }]}>Cấu hình tài khoản chữ ký số từ xa (MISA eSign)</Text>
             
             <View style={s.form}>
                <View style={s.inputGroup}>
                   <Text style={[s.label, { color: colors.textMuted }]}>Nhà cung cấp</Text>
                   <View style={[s.input, { backgroundColor: colors.bg, borderColor: colors.border, justifyContent: 'center' }]}>
                      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '600' }}>MISA eSign</Text>
                   </View>
                </View>
                
                <InputGroup 
                  label="Tên đăng nhập (Email hoặc Số điện thoại)" 
                  value={sigUsername} 
                  onChange={setSigUsername} 
                  colors={colors} 
                />
                
                <InputGroup 
                  label="Mật khẩu" 
                  value={sigPassword} 
                  onChange={setSigPassword} 
                  colors={colors} 
                  secure 
                />
                
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 }}>
                  <Ionicons 
                    name={sigConfigured ? "checkmark-circle" : "ellipse-outline"} 
                    size={20} 
                    color={sigConfigured ? colors.success : colors.textMuted} 
                  />
                  <Text style={{ fontSize: 13, color: sigConfigured ? colors.success : colors.textMuted, fontWeight: '700' }}>
                    {sigConfigured ? "Đã cấu hình mật khẩu trên hệ thống" : "Chưa cấu hình mật khẩu"}
                  </Text>
                </View>

                <TouchableOpacity 
                  style={[s.saveBtn, { backgroundColor: colors.primary }]} 
                  onPress={handleUpdateSignatureConfig} 
                  disabled={updating}
                >
                  {updating ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.saveBtnText}>Lưu cấu hình</Text>}
                </TouchableOpacity>
             </View>
          </View>
        );
    }
  };

  const getAvatarSource = (): ImageSourcePropType | undefined => {
    const avatar = user?.avatarUrl || user?.avatar;
    if (avatar) {
      const url = avatar.startsWith('http') 
        ? avatar 
        : `${getCachedEffectiveApiBaseUrl()}${avatar.startsWith('/') ? '' : '/'}${avatar}`;
      return { uri: url };
    }
    return undefined;
  };


  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bg }]} edges={['left', 'right']}>
      <StatusBar style="light" />
      <OfflineBanner />
      
      <ScrollView 
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* Profile Header */}
        <LinearGradient colors={[colors.primary, colors.primaryDark]} style={s.header}>
           <View style={{ alignItems: 'center' }}>
             <TouchableOpacity style={s.avatarWrap} onPress={handlePickImage}>
                {(user?.avatarUrl || user?.avatar) ? (
                   <Image source={getAvatarSource()} style={s.avatarImg} />
                ) : (
                  <View style={[s.avatarPlaceholder, { backgroundColor: colors.card + '33' }]}>
                    <Text style={s.avatarInitial}>{user?.fullName?.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <View style={[s.camBtn, { backgroundColor: colors.card }]}>
                   <Ionicons name="camera" size={16} color={colors.primary} />
                </View>
                {updating && <View style={s.updatingOverlay}><ActivityIndicator color="#fff" /></View>}
             </TouchableOpacity>
             <Text style={s.headerName}>{user?.fullName}</Text>
             <View style={s.headerRole}>
                <Text style={s.headerRoleText}>{user?.roleName?.toUpperCase()}</Text>
             </View>
           </View>
        </LinearGradient>

        {/* Categories (Tabs) - Image 3 style */}
        <View style={s.tabsWrap}>
           <View style={[s.tabsCard, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
              <TabItem id="info" label="Thông tin cá nhân" icon="person-outline" active={activeTab === 'info'} colors={colors} onSelect={setActiveTab} />
              <TabItem id="password" label="Đổi mật khẩu" icon="lock-closed-outline" active={activeTab === 'password'} colors={colors} onSelect={setActiveTab} />
              <TabItem id="notification" label="Thông báo" icon="notifications-outline" active={activeTab === 'notification'} colors={colors} onSelect={setActiveTab} />
              <TabItem id="theme" label="Giao diện" icon="color-palette-outline" active={activeTab === 'theme'} colors={colors} onSelect={setActiveTab} />
              <TabItem id="signature" label="Cấu hình chữ ký số" icon="ribbon-outline" active={activeTab === 'signature'} colors={colors} onSelect={setActiveTab} last />
           </View>
        </View>

        {/* Tab content */}
        <View style={{ alignItems: 'center' }}>
          {renderTabContent()}
        </View>

      </ScrollView>
      <MainBottomTabs />
    </SafeAreaView>
  );
}

function TabItem({ id, label, icon, active, colors, onSelect, last }: any) {
  return (
    <TouchableOpacity 
      style={[s.tabItem, active && s.tabItemActive, !last && { borderBottomWidth: 1, borderBottomColor: colors.borderLight }]} 
      onPress={() => onSelect(id)}
    >
       {active && <View style={[s.activeBar, { backgroundColor: colors.primary }]} />}
       <Ionicons name={icon} size={20} color={active ? colors.primary : colors.textMuted} />
       <Text style={[s.tabItemText, { color: active ? colors.primary : colors.textSecondary }, active && { fontWeight: '800' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function InputGroup({ label, value, onChange, colors, secure }: any) {
  return (
    <View style={s.inputGroup}>
       <Text style={[s.label, { color: colors.textMuted }]}>{label}</Text>
       <TextInput
          value={value}
          onChangeText={onChange}
          secureTextEntry={secure}
          style={[s.input, { color: colors.textPrimary, backgroundColor: colors.bg, borderColor: colors.border }]}
          placeholderTextColor={colors.textMuted}
       />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 60, paddingBottom: 40, borderBottomLeftRadius: 40, borderBottomRightRadius: 40 },
  avatarWrap: { width: 100, height: 100, borderRadius: 50, position: 'relative' },
  avatarImg: { width: 100, height: 100, borderRadius: 50, borderWidth: 3, borderColor: '#fff' },
  avatarPlaceholder: { width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' },
  avatarInitial: { color: '#fff', fontSize: 40, fontWeight: '900' },
  camBtn: { position: 'absolute', bottom: 0, right: 0, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  updatingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  headerName: { color: '#fff', fontSize: 24, fontWeight: '900', marginTop: 16 },
  headerRole: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginTop: 8 },
  headerRoleText: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  
  tabsWrap: { alignItems: 'center', marginVertical: 24 },
  tabsCard: { borderRadius: Radius.xl, borderWidth: 1, overflow: 'hidden', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8 },
  tabItem: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 16, position: 'relative' },
  tabItemActive: { backgroundColor: 'rgba(0,0,0,0.02)' },
  activeBar: { position: 'absolute', left: 0, height: '60%', width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  tabItemText: { fontSize: 15, fontWeight: '600' },
  
  tabArea: { paddingHorizontal: 4 },
  tabTitle: { fontSize: 22, fontWeight: '900' },
  tabSub: { fontSize: 13, marginTop: 4, marginBottom: 20 },
  
  form: { gap: 16 },
  inputGroup: { gap: 8 },
  label: { fontSize: 12, fontWeight: '800' },
  input: { height: 50, borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: 16, fontSize: 15 },
  readOnlyGroup: { gap: 6, opacity: 0.8 },
  readOnlyText: { fontSize: 15, fontWeight: '700' },
  
  saveBtn: { height: 54, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', marginTop: 24, elevation: 2 },
  saveBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  
  settingRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: Radius.xl, borderWidth: 1, marginBottom: 12 },
  settingLabel: { fontSize: 16, fontWeight: '800' },
  settingDesc: { fontSize: 13, marginTop: 2 },
});
