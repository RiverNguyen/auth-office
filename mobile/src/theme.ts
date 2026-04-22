export const LightColors = {
  primary: '#4f46e5',
  primaryLight: '#818cf8',
  primaryDark: '#3730a3',
  primaryBg: '#eef2ff',
  gradientStart: '#4f46e5',
  gradientEnd: '#7c3aed',

  sidebarStart: '#0f172a',
  sidebarEnd: '#1e293b',

  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
  info: '#3b82f6',

  bg: '#f1f5f9',
  card: '#ffffff',
  border: '#e2e8f0',
  borderLight: '#f1f5f9',

  textPrimary: '#0f172a',
  textSecondary: '#64748b',
  textMuted: '#94a3b8',
  textWhite: '#ffffff',

  violet: '#8b5cf6',
  cyan: '#06b6d4',
  orange: '#f97316',
  amber: '#f59e0b',
  slate: '#64748b',
};

export const DarkColors: typeof LightColors = {
  primary: '#818cf8',
  primaryLight: '#a5b4fc',
  primaryDark: '#4f46e5',
  primaryBg: '#1e1b4b',
  gradientStart: '#6366f1',
  gradientEnd: '#8b5cf6',

  sidebarStart: '#020617',
  sidebarEnd: '#0f172a',

  success: '#34d399',
  warning: '#fbbf24',
  error: '#f87171',
  info: '#60a5fa',

  bg: '#020617',
  card: '#0f172a',
  border: '#1e293b',
  borderLight: '#1e293b',

  textPrimary: '#f8fafc',
  textSecondary: '#94a3b8',
  textMuted: '#64748b',
  textWhite: '#ffffff',

  violet: '#a78bfa',
  cyan: '#22d3ee',
  orange: '#fb923c',
  amber: '#fbbf24',
  slate: '#94a3b8',
};

export const Colors = LightColors;

export const STATUS_CONFIG: Record<
  string,
  { color: string; bg: string; label: string }
> = {
  draft: { color: '#64748b', bg: '#f1f5f9', label: 'Bản nháp' },
  submitted: { color: '#3b82f6', bg: '#eff6ff', label: 'Đã trình' },
  reviewing: { color: '#f59e0b', bg: '#fffbeb', label: 'Đang xét duyệt' },
  approved: { color: '#2563eb', bg: '#eff6ff', label: 'Đã duyệt' },
  initial_signing: { color: '#f59e0b', bg: '#fffbeb', label: 'Chờ ký' },
  signing: { color: '#8b5cf6', bg: '#f5f3ff', label: 'Đang ký' },
  signed: { color: '#06b6d4', bg: '#ecfeff', label: 'Đã ký' },
  publishing: { color: '#f97316', bg: '#fff7ed', label: 'Chờ ban hành' },
  published: { color: '#10b981', bg: '#ecfdf5', label: 'Đã ban hành' },
  rejected: { color: '#ef4444', bg: '#fef2f2', label: 'Bị từ chối' },
  cancelled: { color: '#9ca3af', bg: '#f9fafb', label: 'Đã hủy' },
  withdrawn: { color: '#9ca3af', bg: '#f9fafb', label: 'Đã thu hồi' },
  overdue: { color: '#d946ef', bg: '#fdf4ff', label: 'Quá hạn' },
  done: { color: '#10b981', bg: '#ecfdf5', label: 'Hoàn thành' },
  waiting: { color: '#f59e0b', bg: '#fffbeb', label: 'Chờ xử lý' },
};

export const URGENCY_CONFIG: Record<
  string,
  { color: string; bg: string; label: string }
> = {
  thuong: { color: '#64748b', bg: '#f1f5f9', label: 'Thường' },
  khan: { color: '#f59e0b', bg: '#fffbeb', label: 'Khẩn' },
  hoa_toc: { color: '#ef4444', bg: '#fef2f2', label: 'Hỏa tốc' },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
};

export const Radius = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  full: 999,
};
