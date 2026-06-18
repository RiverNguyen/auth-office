import React, { useState, useEffect } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  TextInput,
  ActivityIndicator,
  Switch,
  Image,
  ImageSourcePropType,
  RefreshControl,
  Modal,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useFocusEffect } from "expo-router";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { useAuth } from "../../src/state/AuthContext";
import { useTheme } from "../../src/state/ThemeContext";
import {
  LightColors,
  DarkColors,
  Radius,
  Spacing,
  Colors,
} from "../../src/theme";
import apiClient, {
  getCachedEffectiveApiBaseUrl,
} from "../../src/services/apiClient";
import authService from "../../src/services/authService";
import signatureService from "../../src/services/signatureService";
import OfflineBanner from "../../src/components/OfflineBanner";
import SkeletonBlock from "../../src/components/SkeletonBlock";
import MainBottomTabs from "../../src/components/MainBottomTabs";
import MisaSignatureCreatorModal from "../../src/components/MisaSignatureCreatorModal";

type ProfileTab = "info" | "password" | "notification" | "theme" | "signature";

export default function ProfileScreen() {
  const { user, setUser, reloadProfile } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const colors = isDark ? DarkColors : LightColors;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contentWidth = Math.min(width - Spacing.lg * 2, 700);

  const [activeTab, setActiveTab] = useState<ProfileTab>("info");
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Auto-reload on focus
  useFocusEffect(
    React.useCallback(() => {
      reloadProfile();
    }, [reloadProfile]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await reloadProfile();
    setRefreshing(false);
  };

  // Form states
  const [fullName, setFullName] = useState(user?.fullName || "");
  const [displayName, setDisplayName] = useState(
    user?.displayName || user?.fullName || "",
  );
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");

  // Password states
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");

  // Notification states (global toggle)
  const [notifEnabled, setNotifEnabled] = useState(true);

  // Digital signature states
  const [sigProvider, setSigProvider] = useState("MISA_ESIGN");
  const [sigUsername, setSigUsername] = useState("");
  const [sigPassword, setSigPassword] = useState("");
  const [sigConfigured, setSigConfigured] = useState(false);
  const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
  const [signatureListOpen, setSignatureListOpen] = useState(false);
  const [misaSignatureImages, setMisaSignatureImages] = useState<
    Array<{ id: string; name: string; imageBase64: string }>
  >([]);
  const [uploadingSignature, setUploadingSignature] = useState(false);

  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [initialEditStep, setInitialEditStep] = useState<1 | 2>(1);
  const [actionSig, setActionSig] = useState<any>(null);
  const [misaCerts, setMisaCerts] = useState<any[]>([]);

  const fetchMisaCerts = async () => {
    try {
      const certs = await signatureService.getMisaCertificates();
      setMisaCerts(certs || []);
    } catch {
      setMisaCerts([]);
    }
  };

  const loadPersonalSignature = async () => {
    try {
      const res = await signatureService.getMySignature();
      const raw =
        (res as any)?.signatureUrl ?? (res as any)?.signatureImage ?? "";
      if (!raw) {
        setMySignatureUrl(null);
        return;
      }
      setMySignatureUrl(raw.startsWith("http") ? raw : toAbsFileUrl(raw));
    } catch {
      setMySignatureUrl(null);
    }
  };

  const loadMisaSignatureImages = async () => {
    try {
      const list = await signatureService.listMyMisaSignatureImages();
      setMisaSignatureImages(Array.isArray(list) ? list : []);
    } catch {
      setMisaSignatureImages([]);
    }
  };

  const toAbsFileUrl = (raw: string) => {
    if (raw.startsWith("http")) return raw;
    const base = getCachedEffectiveApiBaseUrl();
    return `${base}${raw.startsWith("/") ? "" : "/"}${raw}`;
  };

  const fetchSignatureConfig = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get(
        "/api/v1/users/me/digital-signature-config",
      );
      const data = res.data?.data;
      if (data) {
        setSigProvider(data.provider || "MISA_ESIGN");
        setSigUsername(data.username || "");
        setSigConfigured(data.hasPassword);
      }
    } catch (err) {
      console.error("Failed to fetch signature config:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "signature") {
      fetchSignatureConfig();
      void loadPersonalSignature();
      void loadMisaSignatureImages();
      void fetchMisaCerts();
    }
  }, [activeTab]);

  const handleUploadPersonalSignature = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Quyền truy cập", "Cần quyền thư viện ảnh để tải chữ ký.");
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (picked.canceled || !picked.assets?.length) return;
      setUploadingSignature(true);
      const asset = picked.assets[0];
      const name = asset.fileName ?? "signature.png";
      const type = asset.mimeType ?? "image/png";
      await signatureService.uploadSignature({ uri: asset.uri, name, type });
      await loadPersonalSignature();
      Alert.alert("Thành công", "Đã tải ảnh chữ ký cá nhân.");
    } catch (e: any) {
      Alert.alert(
        "Lỗi",
        e?.response?.data?.message ?? "Không thể tải ảnh chữ ký.",
      );
    } finally {
      setUploadingSignature(false);
    }
  };

  const openSignatureList = async () => {
    await Promise.all([loadPersonalSignature(), loadMisaSignatureImages()]);
    setSignatureListOpen(true);
  };

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || "");
      setDisplayName(user.displayName || user.fullName || "");
      setEmail(user.email || "");
      setPhone(user.phone || "");
    }
  }, [user]);

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Lỗi", "Cần quyền truy cập thư viện ảnh để đổi avatar");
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
      const filename = uri.split("/").pop() || "avatar.jpg";
      const match = /\.(\w+)$/.exec(filename);
      const type = match ? `image/${match[1]}` : `image`;

      formData.append("file", { uri, name: filename, type } as any);

      const res = await apiClient.post("/api/v1/upload/image", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const url = res.data?.data?.url || res.data?.url;
      await authService.updateProfile({ avatarUrl: url });
      if (user) {
        setUser({ ...user, avatar: url, avatarUrl: url });
      }
      Alert.alert("Thành công", "Đã cập nhật ảnh đại diện");
    } catch (err) {
      console.error(err);
      Alert.alert("Lỗi", "Không thể tải ảnh lên");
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
        phone: updated.phone ?? "",
      });
      Alert.alert("Thành công", "Đã cập nhật thông tin cá nhân");
    } catch (err: any) {
      Alert.alert(
        "Lỗi",
        err?.response?.data?.message || "Không thể cập nhật thông tin",
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPwd !== confirmPwd) {
      Alert.alert("Lỗi", "Mật khẩu xác nhận không khớp");
      return;
    }
    if (newPwd.length < 8) {
      Alert.alert("Lỗi", "Mật khẩu mới phải có ít nhất 8 ký tự");
      return;
    }

    try {
      setUpdating(true);
      await authService.changePassword(oldPwd, newPwd);
      Alert.alert("Thành công", "Đã đổi mật khẩu thành công");
      setOldPwd("");
      setNewPwd("");
      setConfirmPwd("");
    } catch (err: any) {
      Alert.alert(
        "Lỗi",
        err?.response?.data?.message || "Đổi mật khẩu thất bại",
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateSignatureConfig = async () => {
    if (!sigUsername.trim()) {
      Alert.alert("Lỗi", "Vui lòng nhập tên tài khoản chữ ký số");
      return;
    }
    try {
      setUpdating(true);
      await apiClient.post("/api/v1/users/me/digital-signature-config", {
        provider: sigProvider,
        username: sigUsername.trim(),
        password: sigPassword ? sigPassword : undefined,
      });
      setSigPassword("");
      setSigConfigured(true);
      Alert.alert("Thành công", "Đã cập nhật cấu hình chữ ký số");
      await fetchSignatureConfig();
    } catch (err: any) {
      Alert.alert(
        "Lỗi",
        err?.response?.data?.message || "Không thể cập nhật cấu hình chữ ký số",
      );
    } finally {
      setUpdating(false);
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case "info":
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
            <Text style={[s.tabTitle, { color: colors.textPrimary }]}>
              Thông tin cá nhân
            </Text>
            <Text style={[s.tabSub, { color: colors.textSecondary }]}>
              Cập nhật thông tin hiển thị trên hệ thống
            </Text>

            <View style={s.form}>
              <InputGroup
                label="Họ và tên"
                value={fullName}
                onChange={setFullName}
                colors={colors}
              />
              <InputGroup
                label="Tên hiển thị"
                value={displayName}
                onChange={setDisplayName}
                colors={colors}
              />
              <InputGroup
                label="Email"
                value={email}
                onChange={setEmail}
                colors={colors}
              />
              <InputGroup
                label="Số điện thoại"
                value={phone}
                onChange={setPhone}
                colors={colors}
              />
              <View style={s.readOnlyGroup}>
                <Text style={[s.label, { color: colors.textMuted }]}>
                  Phòng ban (Không thể sửa)
                </Text>
                <Text style={[s.readOnlyText, { color: colors.textSecondary }]}>
                  {user?.departmentName}
                </Text>
              </View>
              <View style={s.readOnlyGroup}>
                <Text style={[s.label, { color: colors.textMuted }]}>
                  Chức danh (Không thể sửa)
                </Text>
                <Text style={[s.readOnlyText, { color: colors.textSecondary }]}>
                  {user?.positionName}
                </Text>
              </View>

              <TouchableOpacity
                style={[s.saveBtn, { backgroundColor: colors.primary }]}
                onPress={handleUpdateInfo}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={s.saveBtnText}>Lưu thay đổi</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        );
      case "password":
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
            <Text style={[s.tabTitle, { color: colors.textPrimary }]}>
              Đổi mật khẩu
            </Text>
            <Text style={[s.tabSub, { color: colors.textSecondary }]}>
              Mật khẩu tối thiểu 8 ký tự, bao gồm chữ và số
            </Text>

            <View style={s.form}>
              <InputGroup
                label="Mật khẩu hiện tại"
                value={oldPwd}
                onChange={setOldPwd}
                colors={colors}
                secure
              />
              <InputGroup
                label="Mật khẩu mới"
                value={newPwd}
                onChange={setNewPwd}
                colors={colors}
                secure
              />
              <InputGroup
                label="Xác nhận mật khẩu mới"
                value={confirmPwd}
                onChange={setConfirmPwd}
                colors={colors}
                secure
              />

              <TouchableOpacity
                style={[s.saveBtn, { backgroundColor: Colors.warning }]}
                onPress={handleChangePassword}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={s.saveBtnText}>Cập nhật mật khẩu</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        );
      case "notification":
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
            <Text style={[s.tabTitle, { color: colors.textPrimary }]}>
              Thông báo
            </Text>
            <Text style={[s.tabSub, { color: colors.textSecondary }]}>
              Cài đặt nhận thông báo từ hệ thống
            </Text>

            <View
              style={[
                s.settingRow,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[s.settingLabel, { color: colors.textPrimary }]}>
                  Nhận thông báo đẩy
                </Text>
                <Text style={[s.settingDesc, { color: colors.textMuted }]}>
                  Cho phép ứng dụng gửi thông báo về máy
                </Text>
              </View>
              <Switch
                value={notifEnabled}
                onValueChange={setNotifEnabled}
                trackColor={{ true: colors.primary }}
              />
            </View>
          </View>
        );
      case "theme":
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
            <Text style={[s.tabTitle, { color: colors.textPrimary }]}>
              Giao diện
            </Text>
            <Text style={[s.tabSub, { color: colors.textSecondary }]}>
              Tùy chỉnh màu sắc hiển thị
            </Text>

            <TouchableOpacity
              style={[
                s.settingRow,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              onPress={toggleTheme}
            >
              <View style={{ flex: 1 }}>
                <Text style={[s.settingLabel, { color: colors.textPrimary }]}>
                  Chế độ tối (Dark Mode)
                </Text>
                <Text style={[s.settingDesc, { color: colors.textMuted }]}>
                  Giảm mỏi mắt khi sử dụng ban đêm
                </Text>
              </View>
              <Ionicons
                name={isDark ? "moon" : "sunny"}
                size={24}
                color={isDark ? colors.primary : "#f59e0b"}
              />
            </TouchableOpacity>
          </View>
        );
      case "signature":
        return (
          <View style={[s.tabArea, { width: contentWidth }]}>
            <Text style={[s.tabTitle, { color: colors.textPrimary }]}>
              Cấu hình chữ ký số CA
            </Text>
            <Text style={[s.tabSub, { color: colors.textSecondary }]}>
              Cấu hình tài khoản chữ ký số từ xa (MISA eSign)
            </Text>

            <View style={s.form}>
              <View style={s.inputGroup}>
                <Text style={[s.label, { color: colors.textMuted }]}>
                  Nhà cung cấp
                </Text>
                <View
                  style={[
                    s.input,
                    {
                      backgroundColor: colors.bg,
                      borderColor: colors.border,
                      justifyContent: "center",
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontSize: 14,
                      fontWeight: "600",
                    }}
                  >
                    MISA eSign
                  </Text>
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

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginTop: 8,
                  gap: 6,
                }}
              >
                <Ionicons
                  name={sigConfigured ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={sigConfigured ? colors.success : colors.textMuted}
                />
                <Text
                  style={{
                    fontSize: 13,
                    color: sigConfigured ? colors.success : colors.textMuted,
                    fontWeight: "700",
                  }}
                >
                  {sigConfigured
                    ? "Đã cấu hình mật khẩu trên hệ thống"
                    : "Chưa cấu hình mật khẩu"}
                </Text>
              </View>

              <TouchableOpacity
                style={[s.saveBtn, { backgroundColor: colors.primary }]}
                onPress={handleUpdateSignatureConfig}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={s.saveBtnText}>Lưu cấu hình</Text>
                )}
              </TouchableOpacity>

              <View
                style={{
                  marginTop: 20,
                  paddingTop: 14,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                }}
              >
                <Text
                  style={[
                    s.label,
                    {
                      color: colors.textPrimary,
                      fontSize: 14,
                      fontWeight: "700",
                      marginBottom: 4,
                    },
                  ]}
                >
                  Quản lý chữ ký số
                </Text>
                <Text
                  style={[
                    s.settingDesc,
                    { color: colors.textMuted, marginBottom: 16 },
                  ]}
                >
                  Tạo và quản lý các mẫu chữ ký số MISA eSign.
                </Text>

                {misaSignatureImages.length === 0 ? (
                  <TouchableOpacity
                    style={[s.saveBtn, { backgroundColor: colors.primary }]}
                    onPress={() => void openSignatureList()}
                  >
                    <Ionicons
                      name="add"
                      size={18}
                      color="#fff"
                      style={{ marginRight: 4 }}
                    />
                    <Text style={s.saveBtnText}>Thiết lập chữ ký</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[
                      s.saveBtn,
                      {
                        backgroundColor: isDark
                          ? "rgba(59,130,246,0.15)"
                          : "#eff6ff",
                        borderWidth: 1,
                        borderColor: colors.primary,
                      },
                    ]}
                    onPress={() => void openSignatureList()}
                  >
                    <Text style={[s.saveBtnText, { color: colors.primary }]}>
                      Danh sách chữ ký
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <MisaSignatureCreatorModal
              visible={isCreatorOpen}
              onCancel={() => {
                setIsCreatorOpen(false);
                setActionSig(null);
                setSignatureListOpen(true);
              }}
              userFullName={user?.fullName || ""}
              misaCerts={misaCerts}
              initialStep={initialEditStep}
              initialImageBase64={actionSig?.imageBase64}
              onSave={async (file, name, certId) => {
                try {
                  if (actionSig) {
                    await signatureService.deleteMisaSignatureImage(
                      actionSig.id,
                    );
                  }
                  await signatureService.uploadMisaSignatureImage(
                    file,
                    name,
                    certId,
                  );
                  Alert.alert("Thành công", "Đã lưu chữ ký");
                  setIsCreatorOpen(false);
                  setActionSig(null);
                  setSignatureListOpen(true);
                  void loadMisaSignatureImages();
                } catch (e: any) {
                  Alert.alert(
                    "Lỗi",
                    e?.response?.data?.message || "Không thể lưu chữ ký",
                  );
                }
              }}
            />
          </View>
        );
    }
  };

  const getAvatarSource = (): ImageSourcePropType | undefined => {
    const avatar = user?.avatarUrl || user?.avatar;
    if (avatar) {
      const url = avatar.startsWith("http")
        ? avatar
        : `${getCachedEffectiveApiBaseUrl()}${avatar.startsWith("/") ? "" : "/"}${avatar}`;
      return { uri: url };
    }
    return undefined;
  };

  return (
    <SafeAreaView
      style={[s.container, { backgroundColor: colors.bg }]}
      edges={["left", "right"]}
    >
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
        <LinearGradient
          colors={[colors.primary, colors.primaryDark]}
          style={s.header}
        >
          <View style={{ alignItems: "center" }}>
            <TouchableOpacity style={s.avatarWrap} onPress={handlePickImage}>
              {user?.avatarUrl || user?.avatar ? (
                <Image source={getAvatarSource()} style={s.avatarImg} />
              ) : (
                <View
                  style={[
                    s.avatarPlaceholder,
                    { backgroundColor: colors.card + "33" },
                  ]}
                >
                  <Text style={s.avatarInitial}>
                    {user?.fullName?.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={[s.camBtn, { backgroundColor: colors.card }]}>
                <Ionicons name="camera" size={16} color={colors.primary} />
              </View>
              {updating && (
                <View style={s.updatingOverlay}>
                  <ActivityIndicator color="#fff" />
                </View>
              )}
            </TouchableOpacity>
            <Text style={s.headerName}>{user?.fullName}</Text>
            <View style={s.headerRole}>
              <Text style={s.headerRoleText}>
                {user?.roleName?.toUpperCase()}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Categories (Tabs) - Image 3 style */}
        <View style={s.tabsWrap}>
          <View
            style={[
              s.tabsCard,
              {
                width: contentWidth,
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <TabItem
              id="info"
              label="Thông tin cá nhân"
              icon="person-outline"
              active={activeTab === "info"}
              colors={colors}
              onSelect={setActiveTab}
            />
            <TabItem
              id="password"
              label="Đổi mật khẩu"
              icon="lock-closed-outline"
              active={activeTab === "password"}
              colors={colors}
              onSelect={setActiveTab}
            />
            <TabItem
              id="notification"
              label="Thông báo"
              icon="notifications-outline"
              active={activeTab === "notification"}
              colors={colors}
              onSelect={setActiveTab}
            />
            <TabItem
              id="theme"
              label="Giao diện"
              icon="color-palette-outline"
              active={activeTab === "theme"}
              colors={colors}
              onSelect={setActiveTab}
            />
            <TabItem
              id="signature"
              label="Cấu hình chữ ký số"
              icon="ribbon-outline"
              active={activeTab === "signature"}
              colors={colors}
              onSelect={setActiveTab}
              last
            />
          </View>
        </View>

        {/* Tab content */}
        <View style={{ alignItems: "center" }}>{renderTabContent()}</View>
      </ScrollView>

      <Modal
        visible={signatureListOpen}
        animationType="slide"
        onRequestClose={() => setSignatureListOpen(false)}
      >
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: colors.bg,
            paddingTop: Platform.OS === "android" ? insets.top : 0,
          }}
        >
          {/* Header */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: colors.borderLight,
            }}
          >
            <TouchableOpacity
              onPress={() => setSignatureListOpen(false)}
              style={{ padding: 4 }}
            >
              <Ionicons
                name="chevron-back"
                size={24}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
            <Text
              style={{
                flex: 1,
                textAlign: "center",
                fontSize: 18,
                fontWeight: "600",
                color: colors.textPrimary,
                marginRight: 24,
              }}
            >
              Chữ ký của bạn
            </Text>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16 }}
          >
            {/* Cert info */}
            {misaCerts.length > 0 && (
              <View
                style={{
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.borderLight,
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 24,
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    backgroundColor: "#f3e8ff",
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 16,
                  }}
                >
                  <Ionicons name="card" size={24} color="#9333ea" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: "600",
                      color: colors.textPrimary,
                      marginBottom: 4,
                    }}
                  >
                    {misaCerts[0].certName ??
                      misaCerts[0].subjectName ??
                      misaCerts[0].subjectDN ??
                      user?.fullName}
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                    Loại: Tổ chức
                  </Text>
                  {misaCerts[0].taxCode && (
                    <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                      MST: {misaCerts[0].taxCode}
                    </Text>
                  )}
                </View>
              </View>
            )}

            <Text
              style={{
                fontSize: 14,
                color: colors.textPrimary,
                marginBottom: 12,
                fontWeight: "600",
              }}
            >
              Chữ ký MISA eSign
            </Text>

            {/* List of signatures */}
            {misaSignatureImages.map((img) => (
              <View key={img.id} style={{ marginBottom: 16 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      height: 110,
                    }}
                  >
                    <Image
                      source={{
                        uri: `data:image/png;base64,${img.imageBase64}`,
                      }}
                      style={{ width: "100%", height: "100%" }}
                      resizeMode="contain"
                    />
                  </View>
                  <TouchableOpacity
                    style={{ padding: 8 }}
                    onPress={() => setActionSig(img)}
                  >
                    <Ionicons
                      name="ellipsis-vertical"
                      size={20}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {/* Add button */}
            {misaSignatureImages.length < 5 && (
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 16,
                  borderWidth: 1,
                  borderColor: "#9333ea",
                  borderStyle: "dashed",
                  borderRadius: 12,
                  marginTop: 8,
                  marginBottom: 40,
                }}
                onPress={() => {
                  setActionSig(null);
                  setSignatureListOpen(false);
                  setInitialEditStep(1);
                  setIsCreatorOpen(true);
                }}
              >
                <Ionicons
                  name="add"
                  size={20}
                  color="#9333ea"
                  style={{ marginRight: 8 }}
                />
                <Text
                  style={{ color: "#9333ea", fontSize: 15, fontWeight: "600" }}
                >
                  Thêm chữ ký
                </Text>
              </TouchableOpacity>
            )}
          </ScrollView>

          {/* Action Menu Modal */}
          {actionSig && (
            <Modal
              visible
              transparent
              animationType="fade"
              onRequestClose={() => setActionSig(null)}
            >
              <TouchableOpacity
                style={{
                  flex: 1,
                  backgroundColor: "rgba(0,0,0,0.3)",
                  justifyContent: "flex-end",
                }}
                activeOpacity={1}
                onPress={() => setActionSig(null)}
              >
                <View
                  style={{
                    backgroundColor: colors.card,
                    borderTopLeftRadius: 16,
                    borderTopRightRadius: 16,
                    padding: 16,
                    paddingBottom: 32,
                  }}
                >
                  <TouchableOpacity
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: 14,
                    }}
                    onPress={async () => {
                      try {
                        await signatureService.deleteMisaSignatureImage(
                          actionSig.id,
                        );
                        loadMisaSignatureImages();
                      } catch (e) {
                        Alert.alert("Lỗi", "Không thể xoá chữ ký");
                      } finally {
                        setActionSig(null);
                      }
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 16,
                        color: colors.error,
                        fontWeight: "500",
                      }}
                    >
                      Xoá chữ ký
                    </Text>
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.error}
                    />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            </Modal>
          )}
        </SafeAreaView>
      </Modal>

      <MainBottomTabs />
    </SafeAreaView>
  );
}

function TabItem({ id, label, icon, active, colors, onSelect, last }: any) {
  return (
    <TouchableOpacity
      style={[
        s.tabItem,
        active && s.tabItemActive,
        !last && {
          borderBottomWidth: 1,
          borderBottomColor: colors.borderLight,
        },
      ]}
      onPress={() => onSelect(id)}
    >
      {active && (
        <View style={[s.activeBar, { backgroundColor: colors.primary }]} />
      )}
      <Ionicons
        name={icon}
        size={18}
        color={active ? colors.primary : colors.textMuted}
      />
      <Text
        style={[
          s.tabItemText,
          { color: active ? colors.primary : colors.textSecondary },
          active && { fontWeight: "800" },
        ]}
      >
        {label}
      </Text>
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
        style={[
          s.input,
          {
            color: colors.textPrimary,
            backgroundColor: colors.bg,
            borderColor: colors.border,
          },
        ]}
        placeholderTextColor={colors.textMuted}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 48,
    paddingBottom: 28,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  avatarWrap: { width: 84, height: 84, borderRadius: 42, position: "relative" },
  avatarImg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: "#fff",
  },
  avatarPlaceholder: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  avatarInitial: { color: "#fff", fontSize: 32, fontWeight: "800" },
  camBtn: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  updatingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  headerName: { color: "#fff", fontSize: 20, fontWeight: "800", marginTop: 12 },
  headerRole: {
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    marginTop: 6,
  },
  headerRoleText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },

  tabsWrap: { alignItems: "center", marginVertical: 16 },
  tabsCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: "hidden",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  tabItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    position: "relative",
  },
  tabItemActive: { backgroundColor: "rgba(0,0,0,0.02)" },
  activeBar: {
    position: "absolute",
    left: 0,
    height: "60%",
    width: 3,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  tabItemText: { fontSize: 14, fontWeight: "600" },

  tabArea: { paddingHorizontal: 4 },
  tabTitle: { fontSize: 18, fontWeight: "800" },
  tabSub: { fontSize: 12, marginTop: 3, marginBottom: 14 },

  form: { gap: 12 },
  inputGroup: { gap: 6 },
  label: { fontSize: 11, fontWeight: "700" },
  input: {
    height: 42,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  readOnlyGroup: { gap: 4, opacity: 0.8 },
  readOnlyText: { fontSize: 14, fontWeight: "600" },

  saveBtn: {
    height: 44,
    borderRadius: Radius.lg,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
    elevation: 1,
  },
  saveBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },

  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: 10,
  },
  settingLabel: { fontSize: 14, fontWeight: "700" },
  settingDesc: { fontSize: 12, marginTop: 2 },
  sigPreviewBox: {
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: 12,
    alignItems: "center",
  },
  sigPreviewImg: { width: "100%", height: 88 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: { borderRadius: Radius.lg, padding: 16 },
  misaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: 8,
  },
});
