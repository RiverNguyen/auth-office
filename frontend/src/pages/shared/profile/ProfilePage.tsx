import React, { useEffect, useMemo, useState } from "react";
import {
  Form,
  Input,
  Button,
  Switch,
  Select,
  Upload,
  message,
  Row,
  Col,
  Avatar,
  Spin,
  Typography,
  QRCode,
  Alert,
  Space,
  Modal,
  Tag,
  Popconfirm,
} from "antd";
import {
  UserOutlined,
  SaveOutlined,
  LockOutlined,
  BellOutlined,
  SettingOutlined,
  CameraOutlined,
  MailOutlined,
  PhoneOutlined,
  TeamOutlined,
  IdcardOutlined,
  CheckCircleFilled,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  CopyOutlined,
  DesktopOutlined,
  LogoutOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import { saveTheme } from "@/services/themeService";
import authService from "@/services/authService";
import type {
  MisaSignatureImage,
  SupplierSession,
} from "@/services/authService";
import signatureService from "@/services/signatureService";
import settingsService from "@/services/settingsService";
import notificationService, {
  NotificationPreferences,
} from "@/services/notificationService";
import apiClient from "@/services/apiClient";
import { processSignatureBackground } from "@/utils/imageUtils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  getSystemNotificationPermission,
  isSystemNotificationSupported,
  requestSystemNotificationPermission,
} from "@/utils/systemNotifications";
import { playNotificationSound } from "@/utils/notificationSound";
import {
  formatExtList,
  getAllowedAvatarExtensions,
  getAllowedSignatureExtensions,
  validateUploadFile,
} from "@/utils/allowedFileExtensions";
import { MisaSignatureCreatorModal } from "./MisaSignatureCreatorModal";
import { ApprovalSignatureCreatorModal } from "./ApprovalSignatureCreatorModal";
import { redirectToGatewayLogout, redirectToSupplierLogin } from "@/utils/supplierAuth";

import { parseStringArray } from "@/utils/parseJsonArray";

type ProfileLike = Record<string, any> | null | undefined;

function getNestedValue(source: ProfileLike, path: string): unknown {
  if (!source) return undefined;
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, source);
}

function getProfileValue(source: ProfileLike, keys: string[]): unknown {
  if (!source) return undefined;
  const supplierProfile =
    source.profile && typeof source.profile === "object"
      ? source.profile
      : null;

  for (const key of keys) {
    const direct = getNestedValue(source, key);
    if (direct !== undefined && direct !== null && direct !== "") return direct;

    const nested = getNestedValue(supplierProfile as ProfileLike, key);
    if (nested !== undefined && nested !== null && nested !== "") return nested;
  }

  return undefined;
}

function getProfileString(source: ProfileLike, keys: string[]): string {
  const value = getProfileValue(source, keys);
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return "";
}

function formatProfileDepartment(profile: ProfileLike): string {
  const deptNames = parseStringArray(
    getProfileValue(profile as ProfileLike, [
      "bravoDepartmentNames",
      "departmentNames",
      "departments",
    ]),
  );
  if (deptNames.length) {
    return deptNames.join(", ");
  }
  return getProfileString(profile as ProfileLike, [
    "Department.name",
    "department.name",
    "dept_name",
    "departmentName",
    "department_name",
    "deptName",
    "DeptName0",
  ]);
}

function formatProfilePosition(profile: ProfileLike): string {
  return getProfileString(profile as ProfileLike, [
    "Position.name",
    "position.name",
    "job_position_name",
    "positionName",
    "position_name",
    "bravoJobTitleName",
    "jobTitleName",
    "JobTitleName0",
    "title",
  ]);
}

const NOTIF_TYPES: Array<{
  key:
    | "systemNotificationsEnabled"
    | "documentStatusNotificationsEnabled"
    | "signingApprovalNotificationsEnabled";
  title: string;
  description: string;
}> = [
  {
    key: "systemNotificationsEnabled",
    title: "Thông báo hệ thống",
    description: "Bảo trì, nâng cấp, thay đổi chính sách hệ thống",
  },
  {
    key: "documentStatusNotificationsEnabled",
    title: "Văn bản mới & cập nhật trạng thái",
    description: "Nhận thông báo khi có văn bản mới hoặc trạng thái thay đổi",
  },
  {
    key: "signingApprovalNotificationsEnabled",
    title: "Yêu cầu ký & duyệt",
    description: "Nhận thông báo khi có yêu cầu ký hoặc phê duyệt",
  },
];

type SectionProps = {
  color: string;
  icon: React.ReactNode;
  title: string;
  sub: string;
};
const SectionHead: React.FC<SectionProps> = ({ color, icon, title, sub }) => (
  <div className="profile-section-head">
    <div className={`profile-icon-box ${color}`}>{icon}</div>
    <div>
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  </div>
);

function resolveMisaImageSrc(imageBase64OrUrl: string): string {
  const raw = String(imageBase64OrUrl || "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("data:") ||
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("blob:") ||
    raw.startsWith("/")
  ) {
    return raw;
  }
  return `data:image/png;base64,${raw}`;
}

const MisaSignatureImagesSection: React.FC<{ provider?: string }> = ({
  provider,
}) => {
  const [images, setImages] = useState<MisaSignatureImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [editingImage, setEditingImage] = useState<{
    id: string;
    name?: string;
  } | null>(null);
  const { user } = useAuthStore();

  const loadImages = async () => {
    setLoading(true);
    try {
      const list = await authService.listMisaSignatureImages();
      setImages(Array.isArray(list) ? list : []);
    } catch {
      setImages([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (provider === "MISA_ESIGN") void loadImages();
  }, [provider]);

  if (provider !== "MISA_ESIGN") return null;

  return (
    <div
      style={{ marginTop: 28, paddingTop: 24, borderTop: "1px solid var(--border-color)" }}
    >
      <Typography.Title level={5} style={{ marginBottom: 4 }}>
        Ảnh chữ ký MISA eSign
      </Typography.Title>
      <Typography.Paragraph
        type="secondary"
        style={{ fontSize: 13, marginBottom: 16 }}
      >
        Tạo hoặc tải ảnh chữ ký mẫu bạn đã thêm trong app MISA eSign (được chèn
        vào văn bản khi thực hiện ký số).
      </Typography.Paragraph>
      <Spin spinning={loading}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 16,
          }}
        >
          {images.map((img) => (
            <div
              key={img.id}
              style={{
                width: 140,
                padding: 8,
                borderRadius: 10,
                border: "1px solid var(--border-color)",
                background: "var(--bg-card)",
                position: "relative",
              }}
            >
              <div
                style={{
                  height: 64,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src={resolveMisaImageSrc(
                    img.imageUrl || img.imageBase64 || "",
                  )}
                  alt={img.name}
                  style={{
                    maxWidth: "100%",
                    maxHeight: "100%",
                    objectFit: "contain",
                  }}
                />
              </div>
              <Typography.Text
                style={{ fontSize: 11, display: "block", marginTop: 4 }}
                ellipsis
              >
                {img.name}
              </Typography.Text>
              <div
                style={{
                  position: "absolute",
                  top: 4,
                  right: 4,
                  display: "flex",
                  gap: 2,
                }}
              >
                <Button
                  type="text"
                  size="small"
                  icon={<EditOutlined />}
                  title="Sửa ảnh chữ ký"
                  onClick={() => {
                    setEditingImage({ id: img.id, name: img.name });
                    setIsCreatorOpen(true);
                  }}
                />
                <Button
                  type="text"
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  title="Xóa ảnh chữ ký"
                  onClick={async () => {
                    try {
                      const next = await authService.deleteMisaSignatureImage(
                        img.id,
                        images,
                      );
                      setImages(Array.isArray(next) ? next : []);
                      message.success("Đã xóa ảnh");
                    } catch (e: any) {
                      message.error(
                        e?.response?.data?.error?.message ??
                          e?.response?.data?.message ??
                          e?.message ??
                          "Xóa thất bại",
                      );
                    }
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingImage(null);
            setIsCreatorOpen(true);
          }}
        >
          Tạo ảnh chữ ký MISA
        </Button>

        <MisaSignatureCreatorModal
          key={editingImage?.id ?? "new"}
          visible={isCreatorOpen}
          mode={editingImage ? "edit" : "create"}
          initialName={editingImage?.name}
          onCancel={() => {
            setIsCreatorOpen(false);
            setEditingImage(null);
          }}
          onSave={async (file, name, certId) => {
            await authService.upsertMisaSignatureImage(
              file,
              name,
              certId,
              editingImage?.id,
            );
            message.success(
              editingImage ? "Đã thay thế ảnh chữ ký" : "Đã thêm ảnh chữ ký",
            );
            setIsCreatorOpen(false);
            setEditingImage(null);
            void loadImages();
          }}
          userFullName={user?.fullName || ""}
        />
      </Spin>
    </div>
  );
};

const DigitalSignatureConfigForm: React.FC = () => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [providers, setProviders] = useState<any[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<
    string | undefined
  >();

  useEffect(() => {
    const fetchConfig = async () => {
      setLoading(true);
      try {
        // Fetch available providers
        const provRes = await signatureService.getProviders();
        setProviders(provRes.data?.providers || []);

        // Fetch user config từ Supplier /me
        const config = await authService.getDigitalSignatureConfig();
        if (config) {
          form.setFieldsValue({
            provider: config.provider,
            username: config.username,
            password: undefined,
          });
          setSelectedProvider(config.provider || undefined);
        }
      } catch (err) {
        // Ignore
      } finally {
        setLoading(false);
      }
    };
    void fetchConfig();
  }, [form]);

  const onFinish = async (values: any) => {
    try {
      setSaving(true);
      await authService.updateDigitalSignatureConfig(
        values.provider,
        values.username,
        values.password,
      );
      message.success("Cập nhật cấu hình Ký số thành công!");
      form.setFieldsValue({ password: "" }); // Clear password after saving
    } catch (err: any) {
      message.error(
        err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          "Cập nhật cấu hình thất bại",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Spin spinning={loading}>
      <Form form={form} layout="vertical" onFinish={onFinish}>
        <Form.Item
          name="provider"
          label={
            <span className="profile-form-label">
              Phần mềm Ký số (Nhà cung cấp)
            </span>
          }
          rules={[{ required: true, message: "Vui lòng chọn phần mềm ký số" }]}
        >
          <Select
            size="large"
            placeholder="Chọn nhà cung cấp"
            onChange={(v) => setSelectedProvider(v)}
          >
            {providers.map((p) => (
              <Select.Option key={p.code} value={p.code}>
                {p.name || p.label || p.code}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item
          name="username"
          label={
            <span className="profile-form-label">
              Tài khoản (Tên đăng nhập / Email / Số điện thoại)
            </span>
          }
          rules={[{ required: true, message: "Vui lòng nhập tài khoản" }]}
        >
          <Input size="large" placeholder="Tài khoản đăng nhập ký số" />
        </Form.Item>
        <Form.Item
          name="password"
          label={
            <span className="profile-form-label">
              Mật khẩu / Mã PIN (Nhập nếu muốn đổi)
            </span>
          }
          help="Nếu đã lưu mật khẩu trước đó, bạn có thể để trống trường này."
        >
          <Input.Password size="large" placeholder="Mật khẩu ký số" />
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          size="large"
          loading={saving}
          block
        >
          Lưu Cấu hình
        </Button>
        <MisaSignatureImagesSection provider={selectedProvider} />
      </Form>
    </Spin>
  );
};

function supplierErrorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  if (data && typeof data === "object") {
    const details = data.error?.details;
    const detailMessages = details?.message;
    if (Array.isArray(detailMessages)) {
      const joined = detailMessages
        .filter((m: unknown): m is string => typeof m === "string" && m.trim() !== "")
        .join(" ");
      if (joined) return joined;
    }
    if (typeof detailMessages === "string" && detailMessages.trim()) {
      return detailMessages.trim();
    }

    // Laravel-style: { errors: { phone: ["..."] } } hoặc details.errors
    const bag = data.errors ?? details?.errors ?? details;
    if (bag && typeof bag === "object" && !Array.isArray(bag)) {
      const parts: string[] = [];
      for (const value of Object.values(bag as Record<string, unknown>)) {
        if (typeof value === "string" && value.trim()) parts.push(value.trim());
        else if (Array.isArray(value)) {
          for (const item of value) {
            if (typeof item === "string" && item.trim()) parts.push(item.trim());
          }
        }
      }
      if (parts.length) return parts.join(" ");
    }

    if (typeof data.error?.message === "string" && data.error.message.trim()) {
      return data.error.message.trim();
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
  }

  if (typeof err?.message === "string" && err.message.trim()) {
    // Bỏ qua message Axios generic kiểu "Request failed with status code 422"
    if (!/^Request failed with status code \d+$/i.test(err.message.trim())) {
      return err.message.trim();
    }
  }

  return fallback;
}

function supplierErrorField(err: any): string | null {
  const details = err?.response?.data?.error?.details;
  if (typeof details?.field === "string" && details.field.trim()) {
    return details.field.trim();
  }
  const bag = err?.response?.data?.errors ?? details?.errors;
  if (bag && typeof bag === "object") {
    const first = Object.keys(bag)[0];
    if (first) return first;
  }
  return null;
}

/** VN: 10–11 số bắt đầu 0; quốc tế: + và mã quốc gia. */
const PHONE_PATTERN =
  /^(?:0\d{9,10}|\+[1-9]\d{7,14})$/;

const PHONE_RULE_MESSAGE =
  "Số điện thoại không hợp lệ (VN: 10-11 chữ số bắt đầu bằng 0; quốc tế: dấu + và mã quốc gia)";


const TwoFactorSection: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [setupLoading, setSetupLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [disableLoading, setDisableLoading] = useState(false);
  const [setup, setSetup] = useState<{
    secret?: string;
    otpauthUrl?: string;
  } | null>(null);
  const [confirmForm] = Form.useForm();
  const [disableForm] = Form.useForm();

  const refreshStatus = async () => {
    setLoading(true);
    try {
      const on = await authService.getTwoFactorStatus();
      setEnabled(on);
      if (on) setSetup(null);
    } catch (err: any) {
      message.error(supplierErrorMessage(err, "Không tải được trạng thái 2FA"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  const handleStartSetup = async () => {
    try {
      setSetupLoading(true);
      const res = await authService.setupTwoFactor();
      if (!res.secret && !res.otpauthUrl) {
        throw new Error("Không nhận được secret 2FA từ máy chủ");
      }
      setSetup({
        secret: res.secret,
        otpauthUrl: res.otpauthUrl,
      });
      confirmForm.resetFields();
    } catch (err: any) {
      message.error(supplierErrorMessage(err, "Không thể khởi tạo 2FA"));
    } finally {
      setSetupLoading(false);
    }
  };

  const handleConfirm = async () => {
    try {
      const vals = await confirmForm.validateFields();
      setConfirmLoading(true);
      await authService.confirmTwoFactor(vals.code);
      message.success("Đã bật xác thực hai bước");
      setSetup(null);
      confirmForm.resetFields();
      await refreshStatus();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(supplierErrorMessage(err, "Mã xác thực không hợp lệ"));
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleDisable = async () => {
    try {
      const vals = await disableForm.validateFields();
      setDisableLoading(true);
      await authService.disableTwoFactor(vals.password, vals.totpCode);
      message.success("Đã tắt xác thực hai bước");
      disableForm.resetFields();
      await refreshStatus();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(supplierErrorMessage(err, "Tắt 2FA thất bại"));
    } finally {
      setDisableLoading(false);
    }
  };

  const copySecret = async () => {
    if (!setup?.secret) return;
    try {
      await navigator.clipboard.writeText(setup.secret);
      message.success("Đã sao chép secret");
    } catch {
      message.error("Không sao chép được secret");
    }
  };

  return (
    <Spin spinning={loading}>
      <div className="profile-max-form">
        {enabled ? (
          <>
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 20 }}
              message="Xác thực hai bước đang bật"
              description="Mỗi lần đăng nhập qua Supplier sẽ yêu cầu mã 6 số từ ứng dụng Authenticator."
            />
            <Form form={disableForm} layout="vertical">
              <Form.Item
                name="password"
                label={
                  <span className="profile-form-label">Mật khẩu hiện tại</span>
                }
                rules={[{ required: true, message: "Nhập mật khẩu hiện tại" }]}
              >
                <Input.Password
                  placeholder="Nhập mật khẩu hiện tại"
                  size="large"
                />
              </Form.Item>
              <Form.Item
                name="totpCode"
                label={
                  <span className="profile-form-label">
                    Mã xác thực (Authenticator)
                  </span>
                }
                rules={[
                  { required: true, message: "Nhập mã 6 số" },
                  {
                    pattern: /^\d{6}$/,
                    message: "Mã phải gồm đúng 6 chữ số",
                  },
                ]}
              >
                <Input
                  placeholder="123456"
                  size="large"
                  maxLength={6}
                  inputMode="numeric"
                />
              </Form.Item>
              <Button
                danger
                block
                size="large"
                loading={disableLoading}
                onClick={() => void handleDisable()}
              >
                Tắt xác thực hai bước
              </Button>
            </Form>
          </>
        ) : setup ? (
          <>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 20 }}
              message="Quét mã QR bằng Google Authenticator / Microsoft Authenticator"
              description="Sau khi thêm tài khoản, nhập mã 6 số để xác nhận bật 2FA."
            />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
                marginBottom: 20,
              }}
            >
              {setup.otpauthUrl ? (
                <QRCode value={setup.otpauthUrl} size={180} />
              ) : null}
              {setup.secret ? (
                <Space>
                  <Typography.Text code copyable={false}>
                    {setup.secret}
                  </Typography.Text>
                  <Button
                    type="text"
                    icon={<CopyOutlined />}
                    onClick={() => void copySecret()}
                  >
                    Sao chép secret
                  </Button>
                </Space>
              ) : null}
            </div>
            <Form form={confirmForm} layout="vertical">
              <Form.Item
                name="code"
                label={
                  <span className="profile-form-label">
                    Mã xác thực từ ứng dụng
                  </span>
                }
                rules={[
                  { required: true, message: "Nhập mã 6 số" },
                  {
                    pattern: /^\d{6}$/,
                    message: "Mã phải gồm đúng 6 chữ số",
                  },
                ]}
              >
                <Input
                  placeholder="123456"
                  size="large"
                  maxLength={6}
                  inputMode="numeric"
                />
              </Form.Item>
              <Space style={{ width: "100%" }} direction="vertical" size={12}>
                <Button
                  type="primary"
                  block
                  size="large"
                  loading={confirmLoading}
                  onClick={() => void handleConfirm()}
                >
                  Xác nhận & bật 2FA
                </Button>
                <Button
                  block
                  size="large"
                  onClick={() => {
                    setSetup(null);
                    confirmForm.resetFields();
                  }}
                >
                  Hủy
                </Button>
              </Space>
            </Form>
          </>
        ) : (
          <>
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 20 }}
              message="Chưa bật xác thực hai bước"
              description="Bật 2FA để bảo vệ tài khoản bằng mã TOTP từ ứng dụng Authenticator khi đăng nhập."
            />
            <Button
              type="primary"
              block
              size="large"
              loading={setupLoading}
              icon={<SafetyCertificateOutlined />}
              onClick={() => void handleStartSetup()}
            >
              Bật xác thực hai bước
            </Button>
          </>
        )}
      </div>
    </Spin>
  );
};

function formatSessionTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const SessionsSection: React.FC = () => {
  const logoutStore = useAuthStore((s) => s.logout);
  const [loading, setLoading] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [revokingId, setRevokingId] = useState<string | number | null>(null);
  const [sessions, setSessions] = useState<SupplierSession[]>([]);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const list = await authService.getSessions();
      setSessions(Array.isArray(list) ? list : []);
    } catch (err: any) {
      message.error(supplierErrorMessage(err, "Không tải được danh sách phiên"));
      setSessions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const handleRevoke = async (session: SupplierSession) => {
    const isCurrent = Boolean(session.is_current ?? session.current);
    try {
      setRevokingId(session.id);
      await authService.deleteSession(session.id);
      if (isCurrent) {
        message.success("Đã kết thúc phiên hiện tại");
        logoutStore();
        redirectToSupplierLogin();
        return;
      }
      message.success("Đã kết thúc phiên");
      await loadSessions();
    } catch (err: any) {
      message.error(supplierErrorMessage(err, "Không thể kết thúc phiên"));
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAll = () => {
    Modal.confirm({
      title: "Đăng xuất mọi thiết bị?",
      content:
        "Tất cả phiên đăng nhập (kể cả thiết bị này) sẽ bị thu hồi. Bạn cần đăng nhập lại.",
      okText: "Đăng xuất tất cả",
      okType: "danger",
      cancelText: "Hủy",
      onOk: async () => {
        try {
          setLoggingOutAll(true);
          await authService.logoutAll();
          message.success("Đã đăng xuất trên mọi thiết bị");
          logoutStore();
          redirectToGatewayLogout();
        } catch (err: any) {
          message.error(
            supplierErrorMessage(err, "Không thể đăng xuất mọi thiết bị"),
          );
          logoutStore();
          redirectToGatewayLogout();
        } finally {
          setLoggingOutAll(false);
        }
      },
    });
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 16,
          justifyContent: "space-between",
        }}
      >
        <Typography.Paragraph type="secondary" style={{ margin: 0, flex: 1 }}>
          Quản lý các thiết bị đang đăng nhập. Kết thúc phiên từ xa hoặc đăng
          xuất tất cả thiết bị.
        </Typography.Paragraph>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => void loadSessions()}
            loading={loading}
          >
            Làm mới
          </Button>
          <Button
            danger
            icon={<LogoutOutlined />}
            loading={loggingOutAll}
            onClick={handleLogoutAll}
            disabled={sessions.length === 0}
          >
            Đăng xuất tất cả
          </Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        {sessions.length === 0 ? (
          <Alert
            type="info"
            showIcon
            message="Không có phiên đang hoạt động"
            description="Danh sách trống hoặc phiên đã hết hạn."
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {sessions.map((session) => {
              const isCurrent = Boolean(
                session.is_current ?? session.current,
              );
              return (
                <div
                  key={String(session.id)}
                  style={{
                    border: "1px solid var(--border-color)",
                    borderRadius: 10,
                    padding: "14px 16px",
                    background: isCurrent ? "var(--gray-50)" : "var(--bg-card)",
                    display: "flex",
                    gap: 12,
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", gap: 12, minWidth: 0 }}>
                    <DesktopOutlined
                      style={{ fontSize: 22, color: "#64748b", marginTop: 2 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          alignItems: "center",
                          flexWrap: "wrap",
                          marginBottom: 4,
                        }}
                      >
                        <Typography.Text strong>
                          {session.device_label?.trim() || "Thiết bị không rõ"}
                        </Typography.Text>
                        {isCurrent ? (
                          <Tag color="blue">Phiên hiện tại</Tag>
                        ) : null}
                      </div>
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 13, display: "block" }}
                      >
                        IP: {session.ip_address || "—"}
                      </Typography.Text>
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 12, display: "block" }}
                      >
                        Đăng nhập: {formatSessionTime(session.created_at)} ·
                        Dùng lần cuối:{" "}
                        {formatSessionTime(session.last_used_at)}
                        {session.expires_at
                          ? ` · Hết hạn: ${formatSessionTime(session.expires_at)}`
                          : ""}
                      </Typography.Text>
                    </div>
                  </div>
                  <Popconfirm
                    title={
                      isCurrent
                        ? "Kết thúc phiên hiện tại và đăng xuất?"
                        : "Kết thúc phiên này?"
                    }
                    okText="Kết thúc"
                    cancelText="Hủy"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => void handleRevoke(session)}
                  >
                    <Button
                      danger
                      size="small"
                      icon={<DeleteOutlined />}
                      loading={revokingId === session.id}
                    >
                      {isCurrent ? "Đăng xuất" : "Kết thúc"}
                    </Button>
                  </Popconfirm>
                </div>
              );
            })}
          </div>
        )}
      </Spin>
    </div>
  );
};

const ProfilePage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const { user, setUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState("info");
  const [loading, setLoading] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [formInfo] = Form.useForm();
  const [formPwd] = Form.useForm();
  const [profile, setProfile] = useState<any>(null);
  /** Phòng ban / chức danh từ Bravo (qua B-Office GET /auth/profile) */
  const [bravoOrg, setBravoOrg] = useState<{
    departmentName?: string | null;
    positionName?: string | null;
  } | null>(null);

  const [mySignatureUrl, setMySignatureUrl] = useState<string | null>(null);
  const [initialSignatureUrl, setInitialSignatureUrl] = useState<string | null>(
    null,
  );
  const [approvalCreatorOpen, setApprovalCreatorOpen] = useState(false);
  const [generalSettings, setGeneralSettings] = useState<any>(null);
  const allowedAvatarExts = useMemo(
    () => getAllowedAvatarExtensions(generalSettings?.allowedExts),
    [generalSettings],
  );
  const allowedSignatureExts = useMemo(
    () => getAllowedSignatureExtensions(generalSettings?.allowedExts),
    [generalSettings],
  );

  const allowedSignatureLabel = useMemo(
    () => formatExtList(allowedSignatureExts),
    [allowedSignatureExts],
  );
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [uploadingInitialSignature, setUploadingInitialSignature] =
    useState(false);
  const { theme, setTheme, density, setDensity } = useUIStore();
  const [localTheme, setLocalTheme] = useState<"light" | "dark" | "auto">(
    theme || "light",
  );
  const [localDensity, setLocalDensity] = useState<
    "compact" | "default" | "comfortable"
  >(density || "default");
  const [desktopNotifPerm, setDesktopNotifPerm] = useState<
    NotificationPermission | "unsupported"
  >(() =>
    isSystemNotificationSupported()
      ? getSystemNotificationPermission()
      : "unsupported",
  );
  const [notificationPrefs, setNotificationPrefs] =
    useState<NotificationPreferences>({
      emailEnabled: true,
      smsEnabled: false,
      inAppEnabled: true,
      systemNotificationsEnabled: true,
      documentStatusNotificationsEnabled: true,
      signingApprovalNotificationsEnabled: true,
    });
  const [loadingNotificationPrefs, setLoadingNotificationPrefs] =
    useState(false);
  const [savingNotificationPrefs, setSavingNotificationPrefs] = useState(false);

  const normalizeNotificationPrefs = (
    prefs: Partial<NotificationPreferences> | null | undefined,
  ): NotificationPreferences => ({
    emailEnabled:
      prefs?.emailEnabled === undefined ? true : !!prefs.emailEnabled,
    smsEnabled: prefs?.smsEnabled === undefined ? false : !!prefs.smsEnabled,
    inAppEnabled:
      prefs?.inAppEnabled === undefined ? true : !!prefs.inAppEnabled,
    systemNotificationsEnabled:
      prefs?.systemNotificationsEnabled === undefined
        ? true
        : !!prefs.systemNotificationsEnabled,
    documentStatusNotificationsEnabled:
      prefs?.documentStatusNotificationsEnabled === undefined
        ? true
        : !!prefs.documentStatusNotificationsEnabled,
    signingApprovalNotificationsEnabled:
      prefs?.signingApprovalNotificationsEnabled === undefined
        ? true
        : !!prefs.signingApprovalNotificationsEnabled,
  });

  const loadProfile = async () => {
    try {
      setLoading(true);
      // Hồ sơ từ Supplier /me (gồm dept_name / job_position_name)
      const p = await authService.getProfile();
      setProfile(p);

      const departmentName =
        getProfileString(p as any, [
          "departmentName",
          "dept_name",
          "Department.name",
        ]) ||
        user?.departmentName ||
        "";
      const positionName =
        getProfileString(p as any, [
          "positionName",
          "job_position_name",
          "Position.name",
        ]) ||
        user?.positionName ||
        "";
      setBravoOrg({
        departmentName: departmentName || null,
        positionName: positionName || null,
      });

      const fullNameValue =
        getProfileString(p, [
          "fullName",
          "full_name",
          "name",
          "displayName",
          "display_name",
        ]) || "";
      const displayNameValue =
        getProfileString(p, ["displayName", "display_name", "name"]) ||
        fullNameValue;
      const emailValue = getProfileString(p, ["email", "mail"]) || "";
      const phoneValue =
        getProfileString(p, ["phone", "phoneNumber", "mobile", "tel"]) || "";
      const avatarValue =
        getProfileString(p, ["avatarUrl", "avatar_url", "avatar", "image"]) ||
        "";

      // Không ghi đè role/permissions B-Office bằng role Supplier /me
      // (Supplier role khác hệ menu local → sidebar bị tụt còn vài mục).
      const supplierProfile =
        (p as any)?.profile && typeof (p as any).profile === "object"
          ? (p as any).profile
          : undefined;
      const statusValue = getProfileString(p, ["status"]) || "";
      const signatureImage =
        getProfileString(p, ["signatureImage", "signature_image"]) ||
        (p as any)?.signatureImage ||
        "";
      const approvalSignatureImage =
        getProfileString(p, [
          "approvalSignatureImage",
          "approval_signature_image",
        ]) ||
        (p as any)?.approvalSignatureImage ||
        "";

      if (signatureImage) {
        setMySignatureUrl(signatureImage);
      } else {
        setMySignatureUrl(null);
      }

      if (approvalSignatureImage) {
        setInitialSignatureUrl(approvalSignatureImage);
      } else {
        setInitialSignatureUrl(null);
      }

      if (user) {
        setUser({
          ...user,
          fullName: fullNameValue || user.fullName,
          displayName: displayNameValue || user.displayName,
          email: emailValue || user.email,
          phone: phoneValue || undefined,
          avatar: avatarValue || undefined,
          departmentName: departmentName || user.departmentName,
          positionName: positionName || user.positionName,
          profile: supplierProfile,
          mustChangePassword: Boolean(
            (p as any)?.mustChangePassword ??
              (p as any)?.must_change_password ??
              user.mustChangePassword,
          ),
          isActive: statusValue
            ? statusValue.toLowerCase() === "active"
            : user.isActive,
        });
      }

      formInfo.setFieldsValue({
        fullName: fullNameValue || displayNameValue,
        email: emailValue,
        phone: phoneValue,
        departmentName,
        positionName,
      });
    } catch (e: any) {
      message.error(
        e?.response?.data?.message ||
          e?.message ||
          "Không tải được hồ sơ từ Supplier",
      );
    } finally {
      setLoading(false);
    }
  };

  const loadSignature = async () => {
    // Ảnh ký duyệt lấy từ Supplier /me (approval_signature_image)
    try {
      const p = await authService.getProfile();
      const approval =
        getProfileString(p as any, [
          "approvalSignatureImage",
          "approval_signature_image",
        ]) ||
        (p as any)?.approvalSignatureImage ||
        "";
      setInitialSignatureUrl(approval || null);
    } catch {
      // No approval signature setup yet
    }
  };

  const uploadSignaturePath = async (
    processedBlob: Blob,
    originalName: string,
  ): Promise<string> => {
    const processedFile = new File(
      [processedBlob],
      originalName.replace(/\.[^/.]+$/, "") + ".png",
      { type: "image/png" },
    );
    const formData = new FormData();
    formData.append("file", processedFile);
    const uploadRes = await apiClient.post("/api/v1/upload/image", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    const relativeUrl = String(
      uploadRes.data?.data?.url ?? uploadRes.data?.url ?? "",
    ).trim();
    if (!relativeUrl) throw new Error("Không nhận được URL ảnh chữ ký");

    const signaturePath = relativeUrl.startsWith("http")
      ? new URL(relativeUrl).pathname
      : relativeUrl.startsWith("/")
        ? relativeUrl
        : `/${relativeUrl}`;

    if (signaturePath.length > 500) {
      throw new Error(
        "Đường dẫn ảnh chữ ký vượt quá 500 ký tự — vui lòng liên hệ quản trị",
      );
    }
    return signaturePath;
  };

  const handleUploadSignature = async (
    file: File,
    type: "main" | "initial" = "main",
    options?: { skipBackgroundRemoval?: boolean },
  ) => {
    const unsafeErr = await validateUploadFile(file);
    if (unsafeErr) {
      message.error(unsafeErr);
      return false;
    }
    const ext =
      "." +
      String(file.name ?? "")
        .split(".")
        .pop()
        ?.toLowerCase();
    if (!allowedSignatureExts.includes(ext)) {
      message.error(
        `Định dạng file ${ext} không nằm trong danh sách định dạng chữ ký được phép (${allowedSignatureExts.join(", ")})`,
      );
      return false;
    }
    if (type === "initial") setUploadingInitialSignature(true);
    else setUploadingSignature(true);
    const hideLoading = options?.skipBackgroundRemoval
      ? null
      : message.loading("Đang xử lý ảnh chữ ký…", 0);
    try {
      let processedBlob: Blob = file;
      let removedBackground = false;
      if (!options?.skipBackgroundRemoval) {
        const result = await processSignatureBackground(file);
        processedBlob = result.blob;
        removedBackground = result.removedBackground;
      }
      hideLoading?.();
      const signaturePath = await uploadSignaturePath(processedBlob, file.name);

      const successMsg =
        type === "initial"
          ? removedBackground
            ? "Đã xóa nền & cập nhật ảnh ký nháy"
            : "Đã cập nhật ảnh ký nháy"
          : removedBackground
            ? "Đã xóa nền & cập nhật ảnh ký duyệt"
            : "Đã cập nhật ảnh ký duyệt";

      if (type === "initial") {
        const updated = await authService.updateProfile({
          signatureImage: signaturePath,
        });
        const nextUrl =
          updated?.signatureImage ||
          getProfileString(updated, ["signatureImage", "signature_image"]) ||
          signaturePath;
        setMySignatureUrl(nextUrl);
        setProfile(updated);
        message.success(successMsg);
      } else {
        const updated = await authService.updateProfile({
          approvalSignatureImage: signaturePath,
        });
        const nextUrl =
          (updated as any)?.approvalSignatureImage ||
          getProfileString(updated as any, [
            "approvalSignatureImage",
            "approval_signature_image",
          ]) ||
          signaturePath;
        setInitialSignatureUrl(nextUrl);
        setProfile(updated);
        message.success(successMsg);
      }
    } catch (err: any) {
      hideLoading?.();
      console.error("[Profile] Upload error:", err);
      const detail =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message;
      message.error(
        typeof detail === "string" && detail.trim()
          ? detail
          : "Lỗi xóa nền / tải ảnh chữ ký",
      );
    } finally {
      if (type === "initial") setUploadingInitialSignature(false);
      else setUploadingSignature(false);
    }
    return false;
  };

  const loadNotificationPreferences = async () => {
    try {
      setLoadingNotificationPrefs(true);
      const prefs = await notificationService.getPreferences();
      setNotificationPrefs(normalizeNotificationPrefs(prefs));
    } catch {
      // Keep default values when API is unavailable.
    } finally {
      setLoadingNotificationPrefs(false);
    }
  };

  useEffect(() => {
    void loadProfile();
    void loadSignature();
    void loadNotificationPreferences();
    settingsService
      .getByGroup("general")
      .then(setGeneralSettings)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    if (theme) setLocalTheme(theme);
  }, [theme]);

  const handleThemeSelect = (next: "light" | "dark" | "auto") => {
    if (next === "auto") {
      setLocalTheme("auto");
      setTheme("auto");
      message.success("🔄 Đã đồng bộ giao diện theo hệ thống");
      return;
    }
    setLocalTheme(next);
    void saveTheme(next)
      .then((result) => {
        if (result !== "applied") return;
        message.success(
          next === "light"
            ? "☀️ Đã kích hoạt giao diện Sáng"
            : "🌙 Đã kích hoạt giao diện Tối",
        );
      })
      .catch(() => {
        message.error(
          "Không lưu được chế độ giao diện. Đã khôi phục lựa chọn trước đó.",
        );
      });
  };

  useEffect(() => {
    if (density) setLocalDensity(density);
  }, [density]);

  // Card: tên/email/SĐT/avatar/status từ /me; phòng ban & chức danh từ Bravo
  const me = profile;
  const fullName =
    getProfileString(me, [
      "fullName",
      "full_name",
      "name",
      "displayName",
      "display_name",
    ]) || "—";
  const displayName =
    getProfileString(me, ["displayName", "display_name", "name"]) || fullName;
  const email = getProfileString(me, ["email", "mail"]) || "—";
  const phone =
    getProfileString(me, ["phone", "phoneNumber", "mobile", "tel"]) || "—";
  const dept =
    bravoOrg?.departmentName?.trim() ||
    user?.departmentName?.trim() ||
    "—";
  const pos =
    bravoOrg?.positionName?.trim() ||
    user?.positionName?.trim() ||
    "—";
  const statusRaw = (
    getProfileString(me, ["status"]) || ""
  ).toLowerCase();
  const isActiveAccount =
    !statusRaw ||
    statusRaw === "active" ||
    statusRaw === "1" ||
    statusRaw === "true";
  const statusLabel = isActiveAccount
    ? "Tài khoản hoạt động"
    : "Tài khoản ngưng hoạt động";

  const initials = useMemo(() => {
    // Avatar/initials nên bám theo "Tên hiển thị" (displayName) để đồng nhất với UI.
    // Tránh lỗi lấy thiếu chữ cái đầu (ví dụ "Quản trị viên" bị thành "TV").
    const base = String(displayName || fullName || "").trim();
    if (!base || base === "—") return "U";
    const parts = base.split(/\s+/).filter(Boolean);
    // Giới hạn tối đa 3 chữ cái để hiển thị gọn trong Avatar.
    return parts
      .slice(0, 3)
      .map((w: string) => w[0])
      .join("")
      .toUpperCase();
  }, [fullName, displayName]);

  const apiBase =
    (import.meta as ImportMeta & { env: Record<string, string> }).env
      .VITE_API_URL || "";
  const uploadBase = apiBase
    .replace(/\/api\/v1\/?$/i, "")
    .replace(/\/api\/?$/i, "")
    .replace(/\/$/, "");
  const avatarUrl =
    getProfileString(me, [
      "avatarUrl",
      "avatar_url",
      "avatar",
      "image",
    ]) || null;
  const avatarSrc = avatarUrl
    ? avatarUrl.startsWith("http")
      ? avatarUrl
      : `${uploadBase}${avatarUrl}`
    : undefined;

  const mySignatureSrc = mySignatureUrl
    ? mySignatureUrl.startsWith("http") ||
      mySignatureUrl.startsWith("blob:") ||
      mySignatureUrl.startsWith("data:")
      ? mySignatureUrl
      : `${uploadBase}${mySignatureUrl}`
    : undefined;
  const initialSignatureSrc = initialSignatureUrl
    ? initialSignatureUrl.startsWith("http") ||
      initialSignatureUrl.startsWith("blob:") ||
      initialSignatureUrl.startsWith("data:")
      ? initialSignatureUrl
      : `${uploadBase}${initialSignatureUrl}`
    : undefined;

  const tabs = [
    { key: "info", label: "Thông tin cá nhân", icon: <UserOutlined /> },
    { key: "password", label: "Đổi mật khẩu", icon: <LockOutlined /> },
    {
      key: "twoFactor",
      label: "Xác thực 2 bước",
      icon: <SafetyCertificateOutlined />,
    },
    {
      key: "sessions",
      label: "Phiên đăng nhập",
      icon: <DesktopOutlined />,
    },
    {
      key: "digitalSignature",
      label: "Cấu hình Ký số",
      icon: <IdcardOutlined />,
    },
    { key: "notification", label: "Thông báo", icon: <BellOutlined /> },
    { key: "settings", label: "Giao diện", icon: <SettingOutlined /> },
  ];

  return (
    <div>
      <Row gutter={isCompact ? [12, 12] : [24, 24]} align="top">
        {/* ── Sidebar ── */}
        <Col xs={24} md={24} lg={6}>
          {/* Profile Card */}
          <div className="content-card profile-card-avatar profile-sidebar-space">
            <div className="profile-banner" />
            <div className="profile-body">
              <div className="profile-avatar-wrap">
                <Avatar size={88} className="profile-avatar" src={avatarSrc}>
                  {initials}
                </Avatar>
                <Upload
                  showUploadList={false}
                  accept={allowedAvatarExts.join(",")}
                  disabled={uploadingAvatar}
                  customRequest={async ({ file, onSuccess, onError }) => {
                    try {
                      setUploadingAvatar(true);
                      const avatarFile = file as File;
                      const unsafeErr = await validateUploadFile(avatarFile);
                      if (unsafeErr) {
                        const err = new Error(unsafeErr);
                        message.error(unsafeErr);
                        onError?.(err as any);
                        return;
                      }
                      const ext =
                        "." +
                        String(avatarFile.name ?? "")
                          .split(".")
                          .pop()
                          ?.toLowerCase();
                      if (!allowedAvatarExts.includes(ext)) {
                        const err = new Error(
                          `Định dạng file ${ext} không nằm trong danh sách định dạng ảnh được phép (${allowedAvatarExts.join(", ")})`,
                        );
                        message.error(err.message);
                        onError?.(err as any);
                        return;
                      }
                      const maxAvatarSize = 5 * 1024 * 1024;
                      if (avatarFile.size > maxAvatarSize) {
                        const err = new Error(
                          "Ảnh đại diện vượt quá dung lượng cho phép (tối đa 5MB).",
                        );
                        message.error(err.message);
                        onError?.(err as any);
                        return;
                      }

                      const updated = await authService.updateProfile({
                        imageFile: avatarFile,
                      });
                      setProfile(updated);
                      if (user) {
                        setUser({
                          ...user,
                          displayName: updated?.displayName ?? user.displayName,
                          phone: updated?.phone ?? user.phone,
                          departmentName:
                            formatProfileDepartment(updated) ||
                            user.departmentName,
                          positionName:
                            formatProfilePosition(updated) || user.positionName,
                          avatar: updated?.avatarUrl ?? user.avatar,
                        });
                      }
                      message.success("✓ Đã cập nhật ảnh đại diện");
                      onSuccess?.(updated);
                    } catch (err: any) {
                      const status = Number(err?.response?.status || 0);
                      const raw =
                        err?.response?.data?.error?.message ||
                        err?.response?.data?.message;
                      const detail = Array.isArray(raw)
                        ? raw.join("; ")
                        : String(raw ?? err?.message ?? "");
                      const low = detail.toLowerCase();

                      const friendly =
                        status === 413 ||
                        low.includes("file too large") ||
                        low.includes("limit_file_size") ||
                        low.includes("payload too large")
                          ? "Ảnh đại diện vượt quá dung lượng cho phép (tối đa 5MB)."
                          : detail || "Cập nhật ảnh đại diện thất bại";

                      message.error(friendly);
                      onError?.(err);
                    } finally {
                      setUploadingAvatar(false);
                    }
                  }}
                >
                  <button
                    title="Thay ảnh đại diện"
                    className="profile-camera-btn"
                  >
                    <CameraOutlined />
                  </button>
                </Upload>
              </div>
              <p className="profile-name">{fullName !== "—" ? fullName : displayName}</p>
              <p className="profile-pos">{pos}</p>
              <div className="profile-meta">
                <div className="profile-meta-row">
                  <MailOutlined />
                  <span className="profile-meta-email">{email}</span>
                </div>
                <div className="profile-meta-row">
                  <PhoneOutlined />
                  <span>{phone}</span>
                </div>
                <div className="profile-meta-row">
                  <TeamOutlined />
                  <span>{dept}</span>
                </div>
                <div className="profile-meta-row">
                  <CheckCircleFilled
                    style={{ color: isActiveAccount ? undefined : "#94a3b8" }}
                  />
                  <span
                    className="profile-status-text"
                    style={
                      isActiveAccount ? undefined : { color: "#94a3b8" }
                    }
                  >
                    {statusLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="content-card">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`profile-tab-btn${activeTab === tab.key ? " active" : ""}`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </Col>

        {/* ── Main Content ── */}
        <Col xs={24} md={24} lg={18}>
          <div className="content-card">
            {/* TAB: Thông tin cá nhân */}
            {activeTab === "info" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="blue"
                  icon={<UserOutlined />}
                  title="Thông tin cá nhân"
                  sub="Cập nhật thông tin hiển thị trên hệ thống"
                />
                <Spin spinning={loading}>
                  <Form
                    form={formInfo}
                    layout="vertical"
                    className="profile-info-form"
                    requiredMark={false}
                  >
                    <Row gutter={[20, 4]}>
                      <Col xs={24}>
                        <Form.Item
                          name="fullName"
                          label={
                            <span className="profile-form-label">Họ và tên</span>
                          }
                          rules={[
                            { required: true, message: "Nhập họ và tên" },
                          ]}
                        >
                          <Input
                            prefix={<UserOutlined />}
                            placeholder="VD: Nguyễn Văn A"
                            size="large"
                            allowClear
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="email"
                          label={
                            <span className="profile-form-label">
                              Email{" "}
                              <span className="profile-form-label-sub">
                                (không thể đổi)
                              </span>
                            </span>
                          }
                        >
                          <Input
                            prefix={<MailOutlined />}
                            disabled
                            size="large"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="phone"
                          label={
                            <span className="profile-form-label">
                              Số điện thoại
                            </span>
                          }
                          rules={[
                            { required: false },
                            {
                              validator: async (_, value) => {
                                const v = String(value ?? "").trim();
                                if (!v) return;
                                const normalized = v.replace(/[\s()-]/g, "");
                                if (!PHONE_PATTERN.test(normalized)) {
                                  throw new Error(PHONE_RULE_MESSAGE);
                                }
                              },
                            },
                          ]}
                        >
                          <Input
                            prefix={<PhoneOutlined />}
                            placeholder="VD: 0901234567"
                            size="large"
                            allowClear
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="departmentName"
                          label={
                            <span className="profile-form-label">
                              Phòng ban
                            </span>
                          }
                        >
                          <Input
                            prefix={<TeamOutlined />}
                            disabled
                            size="large"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="positionName"
                          label={
                            <span className="profile-form-label">
                              Chức danh
                            </span>
                          }
                        >
                          <Input
                            prefix={<IdcardOutlined />}
                            disabled
                            size="large"
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                    <div className="profile-form-actions">
                      <Button
                        type="primary"
                        icon={<SaveOutlined />}
                        size="large"
                        loading={savingInfo}
                        onClick={async () => {
                          try {
                            const vals = await formInfo.validateFields([
                              "fullName",
                              "phone",
                            ]);
                            setSavingInfo(true);
                            const name = vals.fullName?.trim();
                            const updated = await authService.updateProfile({
                              fullName: name,
                              displayName: name,
                              name,
                              phone: vals.phone?.trim() || undefined,
                            });
                            setProfile(updated);
                            if (user) {
                              setUser({
                                ...user,
                                fullName:
                                  updated?.fullName ?? name ?? user.fullName,
                                displayName:
                                  updated?.displayName ??
                                  updated?.fullName ??
                                  name ??
                                  user.displayName,
                                phone: updated?.phone ?? user.phone,
                                departmentName:
                                  formatProfileDepartment(updated) ||
                                  user.departmentName,
                                positionName:
                                  formatProfilePosition(updated) ||
                                  user.positionName,
                                avatar: updated?.avatarUrl ?? user.avatar,
                                profile: updated?.profile ?? user.profile,
                              });
                            }
                            formInfo.setFieldsValue({
                              fullName:
                                updated?.fullName ??
                                updated?.displayName ??
                                name,
                            });
                            message.success("✓ Đã cập nhật hồ sơ");
                          } catch (e: any) {
                            if (e?.errorFields) return;
                            const msg = supplierErrorMessage(
                              e,
                              "Cập nhật thất bại",
                            );
                            const field = supplierErrorField(e);
                            const formField =
                              field === "tel" || field === "phone"
                                ? "phone"
                                : field === "name" ||
                                    field === "full_name" ||
                                    field === "fullName"
                                  ? "fullName"
                                  : null;
                            if (formField) {
                              formInfo.setFields([
                                { name: formField, errors: [msg] },
                              ]);
                            }
                            message.error(msg);
                          } finally {
                            setSavingInfo(false);
                          }
                        }}
                      >
                        Lưu thay đổi
                      </Button>
                    </div>
                  </Form>
                </Spin>

                <div
                  style={{
                    marginTop: 40,
                    paddingTop: 24,
                    borderTop: "1px solid var(--border-color)",
                  }}
                >
                  <SectionHead
                    color="purple"
                    icon={<CameraOutlined />}
                    title="Ảnh chữ ký xử lý văn bản"
                    sub={`Tách riêng ảnh ký nháy và ảnh ký duyệt (${allowedSignatureLabel || "—"}, tối đa 1GB). Hệ thống tự tách nền khi đóng dấu PDF.`}
                  />

                  <div
                    style={{
                      marginTop: 18,
                      display: "grid",
                      gap: 18,
                      maxWidth: 720,
                    }}
                  >
                    <div
                      style={{
                        padding: 18,
                        borderRadius: 16,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-card)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 16,
                          marginBottom: 14,
                        }}
                      >
                        <div>
                          <Typography.Title level={5} style={{ margin: 0 }}>
                            Ảnh ký nháy
                          </Typography.Title>
                          <Typography.Text type="secondary">
                            Dùng riêng cho vùng ký nháy trên PDF.
                          </Typography.Text>
                        </div>
                        <Upload
                          accept={allowedSignatureExts.join(",")}
                          showUploadList={false}
                          beforeUpload={(file) =>
                            handleUploadSignature(file, "initial")
                          }
                        >
                          <Button
                            icon={<CameraOutlined />}
                            loading={uploadingInitialSignature}
                          >
                            {mySignatureUrl
                              ? "Đổi ảnh ký nháy"
                              : "Thêm ảnh ký nháy"}
                          </Button>
                        </Upload>
                      </div>

                      {mySignatureUrl ? (
                        <div
                          style={{
                            background: "#fff",
                            backgroundImage:
                              "radial-gradient(#e5e7eb 0.5px, transparent 0.5px), radial-gradient(#e5e7eb 0.5px, #fff 0.5px)",
                            backgroundSize: "20px 20px",
                            backgroundPosition: "0 0, 10px 10px",
                            padding: 18,
                            borderRadius: 12,
                            border: "1px solid #e2e8f0",
                            width: "100%",
                            maxWidth: 360,
                            minHeight: 120,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                          }}
                        >
                          <img
                            src={mySignatureSrc}
                            alt="Ảnh ký nháy"
                            style={{
                              maxHeight: 86,
                              maxWidth: "100%",
                              width: "auto",
                              height: "auto",
                              objectFit: "contain",
                              mixBlendMode: "multiply",
                              display: "block",
                              margin: "0 auto",
                            }}
                          />
                        </div>
                      ) : (
                        <Typography.Paragraph
                          type="secondary"
                          style={{ marginBottom: 0 }}
                        >
                          Chưa thiết lập ảnh ký nháy. Khi ký nháy, hệ thống sẽ
                          dùng tạm ảnh ký duyệt nếu có.
                        </Typography.Paragraph>
                      )}
                    </div>

                    <div
                      style={{
                        padding: 18,
                        borderRadius: 16,
                        border: "1px solid var(--border-color)",
                        background: "var(--bg-card)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 16,
                          marginBottom: 14,
                        }}
                      >
                        <div>
                          <Typography.Title level={5} style={{ margin: 0 }}>
                            Ảnh ký duyệt
                          </Typography.Title>
                          <Typography.Text type="secondary">
                            Dùng cho vùng ký duyệt trên PDF.
                          </Typography.Text>
                        </div>
                        <Button
                          icon={<CameraOutlined />}
                          loading={uploadingSignature}
                          onClick={() => setApprovalCreatorOpen(true)}
                        >
                          {initialSignatureUrl
                            ? "Tạo/đổi ảnh ký duyệt"
                            : "Tạo ảnh ký duyệt"}
                        </Button>
                      </div>

                      {initialSignatureUrl ? (
                        <div
                          style={{
                            background: "#fff",
                            backgroundImage:
                              "radial-gradient(#e5e7eb 0.5px, transparent 0.5px), radial-gradient(#e5e7eb 0.5px, #fff 0.5px)",
                            backgroundSize: "20px 20px",
                            backgroundPosition: "0 0, 10px 10px",
                            padding: 18,
                            borderRadius: 12,
                            border: "1px solid #e2e8f0",
                            width: "100%",
                            maxWidth: 360,
                            minHeight: 140,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              position: "relative",
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <div
                              style={{
                                position: "absolute",
                                inset: 0,
                                opacity: 0.08,
                                fontSize: 10,
                                lineHeight: "12px",
                                overflow: "hidden",
                                pointerEvents: "none",
                                color: "#000",
                                textAlign: "center",
                              }}
                            >
                              {Array(10)
                                .fill(
                                  "Văn bản mẫu để kiểm tra độ trong suốt của chữ ký. ".repeat(
                                    5,
                                  ),
                                )
                                .join("\n")}
                            </div>
                            <img
                              src={initialSignatureSrc}
                              alt="Ảnh ký duyệt"
                              style={{
                                maxHeight: 120,
                                maxWidth: "100%",
                                width: "auto",
                                height: "auto",
                                objectFit: "contain",
                                position: "relative",
                                zIndex: 1,
                                mixBlendMode: "multiply",
                                display: "block",
                                margin: "0 auto",
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <Typography.Paragraph
                          type="secondary"
                          style={{ marginBottom: 0 }}
                        >
                          Chưa thiết lập ảnh ký duyệt.
                        </Typography.Paragraph>
                      )}
                    </div>
                  </div>
                </div>
                <ApprovalSignatureCreatorModal
                  visible={approvalCreatorOpen}
                  onCancel={() => setApprovalCreatorOpen(false)}
                  userFullName={fullName === "—" ? "" : fullName}
                  initialDisplayName={
                    fullName === "—"
                      ? undefined
                      : fullName
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(-1)[0]
                  }
                  onSave={async (file) => {
                    // Canvas typed/draw đã trong suốt; upload đã xóa nền trong modal.
                    await handleUploadSignature(file, "main", {
                      skipBackgroundRemoval: true,
                    });
                  }}
                />
              </div>
            )}

            {/* TAB: Cấu hình Ký số (CA) */}
            {activeTab === "digitalSignature" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="indigo"
                  icon={<IdcardOutlined />}
                  title="Cấu hình Chữ ký số CA"
                  sub="Cấu hình tài khoản chữ ký số (MISA eSign, VNPT CA,...) và lưu mật khẩu để ký văn bản không cần đăng nhập lại mỗi lần."
                />

                <Spin spinning={loading}>
                  <div className="profile-max-form" style={{ marginTop: 24 }}>
                    <DigitalSignatureConfigForm />
                  </div>
                </Spin>
              </div>
            )}

            {/* TAB: Đổi mật khẩu */}
            {activeTab === "password" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="orange"
                  icon={<LockOutlined />}
                  title="Đổi mật khẩu"
                  sub="Mật khẩu tối thiểu 8 ký tự, bao gồm chữ và số"
                />
                <div className="profile-max-form">
                  <Form form={formPwd} layout="vertical">
                    <Form.Item
                      name="currentPassword"
                      label={
                        <span className="profile-form-label">
                          Mật khẩu hiện tại
                        </span>
                      }
                      rules={[
                        { required: true, message: "Nhập mật khẩu hiện tại" },
                      ]}
                    >
                      <Input.Password
                        placeholder="Nhập mật khẩu hiện tại"
                        size="large"
                      />
                    </Form.Item>
                    <Form.Item
                      name="newPassword"
                      label={
                        <span className="profile-form-label">Mật khẩu mới</span>
                      }
                      rules={[
                        {
                          required: true,
                          min: 8,
                          message: "Mật khẩu tối thiểu 8 ký tự",
                        },
                      ]}
                    >
                      <Input.Password
                        placeholder="Tối thiểu 8 ký tự"
                        size="large"
                      />
                    </Form.Item>
                    <Form.Item
                      name="confirmPassword"
                      label={
                        <span className="profile-form-label">
                          Xác nhận mật khẩu mới
                        </span>
                      }
                      dependencies={["newPassword"]}
                      rules={[
                        { required: true, message: "Nhập lại mật khẩu mới" },
                        ({ getFieldValue }) => ({
                          validator(_, value) {
                            if (
                              !value ||
                              getFieldValue("newPassword") === value
                            )
                              return Promise.resolve();
                            return Promise.reject(
                              new Error("Mật khẩu không khớp"),
                            );
                          },
                        }),
                      ]}
                    >
                      <Input.Password
                        placeholder="Nhập lại mật khẩu mới"
                        size="large"
                      />
                    </Form.Item>
                    <Button
                      type="primary"
                      block
                      size="large"
                      loading={savingPwd}
                      onClick={async () => {
                        try {
                          const vals = await formPwd.validateFields();
                          setSavingPwd(true);
                          await authService.changePassword(
                            vals.currentPassword,
                            vals.newPassword,
                          );
                          message.success("✓ Đổi mật khẩu thành công");
                          formPwd.resetFields();
                          if (user?.mustChangePassword) {
                            setUser({ ...user, mustChangePassword: false });
                          }
                        } catch (e: any) {
                          if (e?.errorFields) return;
                          message.error(
                            e?.response?.data?.error?.message ??
                              e?.response?.data?.message ??
                              e?.message ??
                              "Đổi mật khẩu thất bại",
                          );
                        } finally {
                          setSavingPwd(false);
                        }
                      }}
                    >
                      Đổi mật khẩu
                    </Button>
                  </Form>
                </div>
              </div>
            )}

            {/* TAB: Xác thực 2 bước */}
            {activeTab === "twoFactor" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="purple"
                  icon={<SafetyCertificateOutlined />}
                  title="Xác thực hai bước (2FA)"
                  sub="Bảo vệ tài khoản bằng mã TOTP từ ứng dụng Authenticator"
                />
                <TwoFactorSection />
              </div>
            )}

            {/* TAB: Phiên đăng nhập */}
            {activeTab === "sessions" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="orange"
                  icon={<DesktopOutlined />}
                  title="Phiên đăng nhập"
                  sub="Xem và thu hồi các thiết bị đang đăng nhập (Supplier sessions)"
                />
                <SessionsSection />
              </div>
            )}

            {/* TAB: Thông báo */}
            {activeTab === "notification" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="green"
                  icon={<BellOutlined />}
                  title="Cài đặt thông báo"
                  sub="Chọn kênh và loại thông báo bạn muốn nhận"
                />
                <Spin spinning={loadingNotificationPrefs}>
                  <div className="profile-notif-sections">
                    <div>
                      <p className="profile-notif-section-title">
                        Kênh nhận thông báo
                      </p>
                      <div className="profile-notif-list">
                        <div
                          key="sound-notif"
                          className="profile-notif-row"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span className="profile-notif-row-label">
                            Âm thanh khi có thông báo
                          </span>
                          <Button
                            size="small"
                            type="link"
                            style={{ padding: 0 }}
                            onClick={() => playNotificationSound()}
                          >
                            🔉 Nghe thử
                          </Button>
                        </div>
                        <div className="profile-notif-row">
                          <span className="profile-notif-row-label">
                            Gửi Email
                          </span>
                          <Switch
                            checked={notificationPrefs.emailEnabled}
                            onChange={(checked) =>
                              setNotificationPrefs((prev) => ({
                                ...prev,
                                emailEnabled: checked,
                              }))
                            }
                          />
                        </div>
                        <div className="profile-notif-row">
                          <span className="profile-notif-row-label">
                            Gửi SMS
                          </span>
                          <Switch
                            checked={notificationPrefs.smsEnabled}
                            onChange={(checked) =>
                              setNotificationPrefs((prev) => ({
                                ...prev,
                                smsEnabled: checked,
                              }))
                            }
                          />
                        </div>
                        {isSystemNotificationSupported() ? (
                          <div
                            key="desktop-notif"
                            className="profile-notif-row"
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span className="profile-notif-row-label">
                              Thông báo máy tính
                            </span>
                            <div
                              style={{
                                display: "flex",
                                gap: 8,
                                alignItems: "center",
                              }}
                            >
                              <Switch
                                checked={desktopNotifPerm === "granted"}
                                disabled={desktopNotifPerm === "denied"}
                              />
                              {desktopNotifPerm !== "granted" && (
                                <Button
                                  size="small"
                                  type="primary"
                                  onClick={async () => {
                                    const p =
                                      await requestSystemNotificationPermission();
                                    setDesktopNotifPerm(p);
                                    if (p === "granted")
                                      message.success(
                                        "✓ Đã bật thông báo máy tính",
                                      );
                                    else if (p === "denied")
                                      message.warning(
                                        "Trình duyệt đã chặn quyền thông báo",
                                      );
                                  }}
                                >
                                  Kiểm tra
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div
                            key="desktop-notif"
                            className="profile-notif-row"
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 4,
                            }}
                          >
                            <span className="profile-notif-row-label">
                              Thông báo máy tính
                            </span>
                            <p
                              className="profile-notif-row-sub"
                              style={{ margin: 0 }}
                            >
                              Thông báo native chỉ hoạt động trên HTTPS hoặc
                              localhost. Hiện tại trang đang chạy trên HTTP nên
                              tính năng này không thể bật.
                            </p>
                          </div>
                        )}
                        <div className="profile-notif-row">
                          <span className="profile-notif-row-label">
                            Thông báo trong ứng dụng
                          </span>
                          <Switch
                            checked={notificationPrefs.inAppEnabled}
                            onChange={(checked) =>
                              setNotificationPrefs((prev) => ({
                                ...prev,
                                inAppEnabled: checked,
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="profile-notif-section-title">
                        Loại thông báo
                      </p>
                      <div className="profile-notif-list">
                        {NOTIF_TYPES.map((item) => (
                          <div key={item.key} className="profile-notif-row">
                            <div>
                              <p className="profile-notif-row-label">
                                {item.title}
                              </p>
                              <p className="profile-notif-row-sub">
                                {item.description}
                              </p>
                            </div>
                            <Switch
                              checked={notificationPrefs[item.key]}
                              onChange={(checked) =>
                                setNotificationPrefs((prev) => ({
                                  ...prev,
                                  [item.key]: checked,
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                    <Button
                      type="primary"
                      size="large"
                      loading={savingNotificationPrefs}
                      onClick={async () => {
                        try {
                          setSavingNotificationPrefs(true);
                          const saved =
                            await notificationService.updatePreferences(
                              notificationPrefs,
                            );
                          setNotificationPrefs(
                            normalizeNotificationPrefs(saved),
                          );
                          message.success("✓ Đã lưu cài đặt thông báo");
                        } catch {
                          message.error("Không thể lưu cài đặt thông báo");
                        } finally {
                          setSavingNotificationPrefs(false);
                        }
                      }}
                    >
                      Lưu cài đặt
                    </Button>
                  </div>
                </Spin>
              </div>
            )}

            {/* TAB: Giao diện */}
            {activeTab === "settings" && (
              <div className="profile-tab-content">
                <SectionHead
                  color="purple"
                  icon={<SettingOutlined />}
                  title="Cài đặt giao diện"
                  sub="Tuỳ chỉnh hiển thị theo sở thích cá nhân"
                />
                <div style={{ maxWidth: 800 }}>
                  <style
                    dangerouslySetInnerHTML={{
                      __html: `
                                        .theme-card-grid {
                                            display: grid;
                                            grid-template-columns: repeat(3, 1fr);
                                            gap: 16px;
                                            margin-top: 12px;
                                            margin-bottom: 24px;
                                        }
                                        @media (max-width: 600px) {
                                            .theme-card-grid {
                                                grid-template-columns: 1fr;
                                            }
                                        }
                                        .theme-card, .density-card {
                                            border-radius: 12px;
                                            border: 2px solid #e2e8f0;
                                            padding: 16px;
                                            cursor: pointer;
                                            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                                            display: flex;
                                            flex-direction: column;
                                            align-items: center;
                                            background: #ffffff;
                                            position: relative;
                                            overflow: hidden;
                                            color: #1e293b;
                                        }
                                        .theme-card:hover, .density-card:hover {
                                            border-color: #cbd5e1;
                                            transform: translateY(-2px);
                                            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
                                        }
                                        .theme-card.active, .density-card.active {
                                            border-color: #3b82f6;
                                            background: #f0fdf4;
                                        }
                                        .theme-card .card-title, .density-card .card-title {
                                            font-weight: 600;
                                            font-size: 13px;
                                            color: #1e293b;
                                        }
                                        .theme-card .card-subtext, .density-card .card-subtext {
                                            font-size: 11px;
                                            color: #64748b;
                                            margin-top: 4px;
                                        }
                                        
                                        .theme-preview-mini {
                                            width: 100%;
                                            height: 70px;
                                            border-radius: 6px;
                                            margin-bottom: 12px;
                                            border: 1px solid #e2e8f0;
                                            position: relative;
                                            overflow: hidden;
                                        }
                                        .theme-preview-mini.light {
                                            background: #f8fafc;
                                        }
                                        .theme-preview-mini.dark {
                                            background: #0f172a;
                                        }
                                        .theme-preview-mini.auto {
                                            background: linear-gradient(135deg, #f8fafc 50%, #0f172a 50%);
                                        }
                                        .theme-preview-mini .mini-header {
                                            height: 12px;
                                            background: #3b82f6;
                                            width: 100%;
                                        }
                                        .theme-preview-mini.dark .mini-header {
                                            background: #1e293b;
                                        }
                                        .theme-preview-mini .mini-sidebar {
                                            position: absolute;
                                            left: 0;
                                            top: 12px;
                                            bottom: 0;
                                            width: 16px;
                                            background: #e2e8f0;
                                        }
                                        .theme-preview-mini.dark .mini-sidebar {
                                            background: #1e293b;
                                        }
                                        .theme-preview-mini .mini-content {
                                            position: absolute;
                                            left: 22px;
                                            top: 18px;
                                            right: 6px;
                                            height: 8px;
                                            background: #cbd5e1;
                                            border-radius: 2px;
                                        }
                                        .theme-preview-mini .mini-content-2 {
                                            position: absolute;
                                            left: 22px;
                                            top: 30px;
                                            right: 12px;
                                            height: 6px;
                                            background: #cbd5e1;
                                            border-radius: 2px;
                                        }
                                        .theme-preview-mini.dark .mini-content,
                                        .theme-preview-mini.dark .mini-content-2 {
                                            background: #475569;
                                        }
                                        
                                        .density-card-grid {
                                            display: grid;
                                            grid-template-columns: repeat(3, 1fr);
                                            gap: 16px;
                                            margin-top: 12px;
                                        }
                                        @media (max-width: 600px) {
                                            .density-card-grid {
                                                grid-template-columns: 1fr;
                                            }
                                        }
                                        .density-icon-preview {
                                            height: 50px;
                                            display: flex;
                                            align-items: center;
                                            justify-content: center;
                                            margin-bottom: 8px;
                                            width: 100%;
                                        }
                                        .density-line-container {
                                            display: flex;
                                            flex-direction: column;
                                            width: 60%;
                                        }
                                        .density-line {
                                            height: 4px;
                                            background: #94a3b8;
                                            border-radius: 2px;
                                            width: 100%;
                                        }

                                        /* DARK MODE STYLES */
                                        [data-theme="dark"] .theme-card,
                                        [data-theme="dark"] .density-card {
                                            background: #1e293b;
                                            border-color: #334155;
                                            color: #f8fafc;
                                        }
                                        [data-theme="dark"] .theme-card:hover,
                                        [data-theme="dark"] .density-card:hover {
                                            border-color: #475569;
                                            background: #273549;
                                            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
                                        }
                                        [data-theme="dark"] .theme-card.active,
                                        [data-theme="dark"] .density-card.active {
                                            border-color: #3b82f6;
                                            background: rgba(59, 130, 246, 0.15);
                                        }
                                        [data-theme="dark"] .theme-card .card-title,
                                        [data-theme="dark"] .density-card .card-title {
                                            color: #f8fafc;
                                        }
                                        [data-theme="dark"] .theme-card .card-subtext,
                                        [data-theme="dark"] .density-card .card-subtext {
                                            color: #94a3b8;
                                        }
                                        [data-theme="dark"] .theme-preview-mini {
                                            border-color: #334155;
                                        }
                                        [data-theme="dark"] .theme-preview-mini.light {
                                            background: #334155;
                                        }
                                    `,
                    }}
                  />

                  <div style={{ marginBottom: 12 }}>
                    <span
                      className="profile-form-label"
                      style={{ fontWeight: 600, fontSize: 14 }}
                    >
                      🎨 Chủ đề giao diện
                    </span>
                    <p
                      style={{
                        margin: "4px 0 12px 0",
                        fontSize: 12,
                        color: "var(--text-secondary, #64748b)",
                      }}
                    >
                      Lựa chọn màu sắc chủ đạo phù hợp với môi trường làm việc
                      của bạn
                    </p>
                  </div>

                  <div className="theme-card-grid">
                    <div
                      className={`theme-card ${localTheme === "light" ? "active" : ""}`}
                      onClick={() => handleThemeSelect("light")}
                    >
                      <div className="theme-preview-mini light">
                        <div className="mini-header" />
                        <div className="mini-sidebar" />
                        <div className="mini-content" />
                        <div className="mini-content-2" />
                      </div>
                      <span className="card-title">☀️ Giao diện Sáng</span>
                    </div>

                    <div
                      className={`theme-card ${localTheme === "dark" ? "active" : ""}`}
                      onClick={() => handleThemeSelect("dark")}
                    >
                      <div className="theme-preview-mini dark">
                        <div className="mini-header" />
                        <div className="mini-sidebar" />
                        <div className="mini-content" />
                        <div className="mini-content-2" />
                      </div>
                      <span className="card-title">🌙 Giao diện Tối</span>
                    </div>

                    <div
                      className={`theme-card ${localTheme === "auto" ? "active" : ""}`}
                      onClick={() => handleThemeSelect("auto")}
                    >
                      <div className="theme-preview-mini auto">
                        <div
                          className="mini-header"
                          style={{ background: "transparent" }}
                        />
                        <div
                          className="mini-sidebar"
                          style={{ background: "transparent" }}
                        />
                        <div
                          className="mini-content"
                          style={{ background: "rgba(148, 163, 184, 0.4)" }}
                        />
                      </div>
                      <span className="card-title">🔄 Tự động (Hệ thống)</span>
                    </div>
                  </div>

                  <div style={{ marginBottom: 12, marginTop: 32 }}>
                    <span
                      className="profile-form-label"
                      style={{ fontWeight: 600, fontSize: 14 }}
                    >
                      📏 Mật độ hiển thị
                    </span>
                    <p
                      style={{
                        margin: "4px 0 12px 0",
                        fontSize: 12,
                        color: "var(--text-secondary, #64748b)",
                      }}
                    >
                      Thay đổi kích thước font chữ và khoảng cách đệm (padding)
                      để tối ưu không gian hiển thị
                    </p>
                  </div>

                  <div className="density-card-grid">
                    <div
                      className={`density-card ${localDensity === "compact" ? "active" : ""}`}
                      onClick={() => {
                        setLocalDensity("compact");
                        setDensity("compact");
                        message.success("📏 Đã chuyển sang mật độ Thu gọn");
                      }}
                    >
                      <div className="density-icon-preview">
                        <div
                          className="density-line-container"
                          style={{ gap: "4px" }}
                        >
                          <div className="density-line" />
                          <div className="density-line" />
                          <div className="density-line" />
                        </div>
                      </div>
                      <span className="card-title">Thu gọn</span>
                      <span className="card-subtext">Tiết kiệm không gian</span>
                    </div>

                    <div
                      className={`density-card ${localDensity === "default" ? "active" : ""}`}
                      onClick={() => {
                        setLocalDensity("default");
                        setDensity("default");
                        message.success("📏 Đã chuyển sang mật độ Mặc định");
                      }}
                    >
                      <div className="density-icon-preview">
                        <div
                          className="density-line-container"
                          style={{ gap: "8px" }}
                        >
                          <div className="density-line" />
                          <div className="density-line" />
                          <div className="density-line" />
                        </div>
                      </div>
                      <span className="card-title">Mặc định</span>
                      <span className="card-subtext">Cân bằng & tự nhiên</span>
                    </div>

                    <div
                      className={`density-card ${localDensity === "comfortable" ? "active" : ""}`}
                      onClick={() => {
                        setLocalDensity("comfortable");
                        setDensity("comfortable");
                        message.success("📏 Đã chuyển sang mật độ Rộng rãi");
                      }}
                    >
                      <div className="density-icon-preview">
                        <div
                          className="density-line-container"
                          style={{ gap: "12px" }}
                        >
                          <div className="density-line" />
                          <div className="density-line" />
                          <div className="density-line" />
                        </div>
                      </div>
                      <span className="card-title">Rộng rãi</span>
                      <span className="card-subtext">Dễ nhìn, thoáng đãng</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Col>
      </Row>
    </div>
  );
};

export default ProfilePage;
