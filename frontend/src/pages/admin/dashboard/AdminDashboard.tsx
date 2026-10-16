import React, { useEffect, useMemo, useState } from "react";
import { Row, Col, Tag, Spin, Alert, Progress, Button } from "antd";
import {
  TeamOutlined,
  FileTextOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  ApartmentOutlined,
  PartitionOutlined,
  LockOutlined,
  ArrowRightOutlined,
} from "@ant-design/icons";
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { useNavigate } from "react-router-dom";
import apiClient from "../../../services/apiClient";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { EOFFICE_DOCUMENTS_REFRESH } from "@/constants/events";

interface AdminStats {
  users: { total: number; active: number; locked: number };
  departments: { total: number };
  documents: {
    total: number;
    pending: number;
    signed: number;
    published: number;
  };
  roles: { total: number };
  workflows: { total: number };
}

interface ChartData {
  monthlyDocs: { month: string; count: number }[];
  statusDist: { status: string; count: number }[];
  deptDist: { name: string; count: number }[];
  urgencyDist?: { urgency: string; count: number }[];
  typeDist?: { name: string; count: number }[];
}

interface ActivityLog {
  id: number;
  action: string;
  module: string;
  description?: string;
  createdAt: string;
  username?: string;
  User?: { id?: number | string; fullName?: string; username?: string } | null;
  UserOrg?: { username?: string; fullName?: string } | null;
}

const STATUS_LABELS: Record<string, string> = {
  draft: "Bản nháp",
  submitted: "Đã trình",
  reviewing: "Đang duyệt",
  approved: "Đã duyệt",
  initial_signing: "Ký nháy",
  signing: "Đang ký",
  signed: "Đã ký",
  publishing: "Đang ban hành",
  published: "Đã ban hành",
  rejected: "Từ chối",
  cancelled: "Đã hủy",
  withdrawn: "Thu hồi",
  recalled: "Thu hồi",
  overdue: "Quá hạn",
  uploaded: "Đã tải lên",
};

const STATUS_COLORS: Record<string, string> = {
  draft: "#94a3b8",
  submitted: "#3b82f6",
  reviewing: "#f59e0b",
  approved: "#8b5cf6",
  initial_signing: "#a855f7",
  signing: "#7c3aed",
  signed: "#06b6d4",
  publishing: "#6366f1",
  published: "#10b981",
  rejected: "#ef4444",
  cancelled: "#64748b",
  withdrawn: "#94a3b8",
  recalled: "#94a3b8",
  overdue: "#0f172a",
  uploaded: "#0ea5e9",
};

const DEPT_COLORS = [
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#f97316",
  "#10b981",
  "#06b6d4",
  "#3b82f6",
  "#eab308",
];

const URGENCY_LABELS: Record<string, string> = {
  thuong: "Thường",
  khan: "Khẩn",
  hoa_toc: "Hỏa tốc",
  normal: "Thường",
  urgent: "Khẩn",
  express: "Hỏa tốc",
};

const URGENCY_COLORS: Record<string, string> = {
  thuong: "#94a3b8",
  khan: "#f97316",
  hoa_toc: "#ef4444",
  normal: "#94a3b8",
  urgent: "#f97316",
  express: "#ef4444",
};

const PANEL: React.CSSProperties = {
  background: "var(--bg-card)",
  borderRadius: 16,
  border: "1px solid var(--border-color)",
  boxShadow: "var(--shadow-sm)",
  height: "100%",
  color: "var(--gray-800)",
};

const actionTagColor = (action: string) => {
  const key = action.toUpperCase();
  if (key.includes("DELETE") || key.includes("LOCK") || key.includes("REJECT"))
    return "red";
  if (key.includes("LOGIN") || key.includes("AUTH")) return "blue";
  if (key.includes("CREATE") || key.includes("PUBLISH")) return "green";
  if (key.includes("UPDATE") || key.includes("EDIT")) return "geekblue";
  return "default";
};

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [charts, setCharts] = useState<ChartData | null>(null);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = React.useCallback((options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!silent) setLoading(true);
    Promise.all([
      apiClient.get("/api/v1/admin/dashboard"),
      apiClient.get("/api/v1/admin/dashboard/charts"),
      apiClient.get("/api/v1/admin/dashboard/activities"),
    ])
      .then(([statsRes, chartsRes, actRes]) => {
        setStats(statsRes.data?.data ?? statsRes.data);
        const cd = chartsRes.data?.data ?? chartsRes.data;
        if (cd) setCharts(cd);
        const al = actRes.data?.data ?? actRes.data;
        if (Array.isArray(al)) setActivities(al);
        setError(null);
      })
      .catch((err) => {
        const msg =
          err?.response?.data?.message ?? "Không thể tải dữ liệu Dashboard";
        setError(msg);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const handler = () => {
      fetchData({ silent: true });
    };
    window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    return () =>
      window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
  }, [fetchData]);

  const completionRate = useMemo(() => {
    const total = stats?.documents.total ?? 0;
    const done = stats?.documents.published ?? 0;
    return {
      total,
      done,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [stats]);

  const statusPieData = useMemo(
    () =>
      (charts?.statusDist ?? []).map((d) => ({
        ...d,
        name: STATUS_LABELS[d.status] || d.status,
        fill: STATUS_COLORS[d.status] || "#cbd5e1",
      })),
    [charts?.statusDist],
  );

  const processingOverview = useMemo(() => {
    const dist = charts?.statusDist ?? [];
    const count = (keys: string[]) =>
      dist
        .filter((d) => keys.includes(d.status))
        .reduce((sum, d) => sum + d.count, 0);
    return [
      {
        name: "Đang xử lý",
        value: count([
          "submitted",
          "reviewing",
          "approved",
          "initial_signing",
          "signing",
          "publishing",
        ]),
        color: "#f59e0b",
      },
      {
        name: "Hoàn tất / Đã ký",
        value: count(["signed", "published", "uploaded"]),
        color: "#10b981",
      },
      {
        name: "Từ chối / Hủy",
        value: count(["rejected", "cancelled", "withdrawn"]),
        color: "#ef4444",
      },
    ];
  }, [charts?.statusDist]);

  const urgencyPieData = useMemo(
    () =>
      (charts?.urgencyDist ?? []).map((d) => ({
        name: URGENCY_LABELS[d.urgency] || d.urgency,
        value: d.count,
        fill: URGENCY_COLORS[d.urgency] || "#94a3b8",
      })),
    [charts?.urgencyDist],
  );

  const topDepts = useMemo(
    () => (charts?.deptDist ?? []).slice(0, 6),
    [charts?.deptDist],
  );

  const topTypes = useMemo(
    () => (charts?.typeDist ?? []).slice(0, 6),
    [charts?.typeDist],
  );

  if (loading) {
    return (
      <div style={{ textAlign: "center", paddingTop: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">Dashboard quản trị</h1>
        </div>
        <Alert type="error" message={error} style={{ marginTop: 24 }} />
      </div>
    );
  }

  const kpiCards = [
    {
      key: "users",
      label: "NGƯỜI DÙNG",
      value: stats?.users.total ?? 0,
      sub: `${stats?.users.active ?? 0} đang hoạt động`,
      icon: <TeamOutlined />,
      accent: "#3b82f6",
    },
    {
      key: "docs",
      label: "TỔNG VĂN BẢN",
      value: stats?.documents.total ?? 0,
      sub: `${stats?.documents.published ?? 0} đã ban hành`,
      icon: <FileTextOutlined />,
      accent: "#10b981",
    },
    {
      key: "pending",
      label: "CHỜ XỬ LÝ",
      value: stats?.documents.pending ?? 0,
      sub: "Đang trong quy trình",
      icon: <ClockCircleOutlined />,
      accent: "#f59e0b",
    },
    {
      key: "signed",
      label: "ĐÃ KÝ",
      value: stats?.documents.signed ?? 0,
      sub: "Chờ ban hành hoặc lưu trữ",
      icon: <CheckCircleOutlined />,
      accent: "#06b6d4",
    },
  ];

  const renderBarTooltip = (props: any) => {
    if (!props.active || !props.payload?.length) return null;
    const { payload, label } = props;
    return (
      <div
        style={{
          background: "var(--bg-elevated)",
          borderRadius: 12,
          boxShadow: "var(--shadow-md)",
          padding: "8px 12px",
          border: "1px solid var(--border-color)",
          fontSize: 12,
          color: "var(--gray-800)",
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
        <div style={{ color: "var(--gray-500)" }}>
          {(payload[0].value as number).toLocaleString("vi-VN")} văn bản
        </div>
      </div>
    );
  };

  const renderPieTooltip = (props: any) => {
    if (!props.active || !props.payload?.length) return null;
    const item = props.payload[0];
    return (
      <div
        style={{
          background: "var(--bg-elevated)",
          borderRadius: 12,
          boxShadow: "var(--shadow-md)",
          padding: "8px 12px",
          border: "1px solid var(--border-color)",
          fontSize: 12,
          color: "var(--gray-800)",
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{item.name}</div>
        <div style={{ color: "var(--gray-500)" }}>
          {Number(item.value).toLocaleString("vi-VN")}
        </div>
      </div>
    );
  };

  const maxDept = Math.max(...topDepts.map((d) => d.count), 1);
  const maxType = Math.max(...topTypes.map((d) => d.count), 1);
  const maxProcess = Math.max(...processingOverview.map((d) => d.value), 1);

  return (
    <div style={{ paddingBottom: 28 }}>
      {/* Hero */}
      <div
        style={{
          background:
            "linear-gradient(135deg, #312e81 0%, #4c1d95 48%, #6d28d9 100%)",
          borderRadius: 20,
          padding: isMobile ? "20px 18px" : "26px 28px",
          color: "#fff",
          marginBottom: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
          boxShadow: "0 18px 40px rgba(76, 29, 149, 0.28)",
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: isMobile ? 22 : 28,
              fontWeight: 800,
              letterSpacing: -0.3,
              lineHeight: 1.2,
            }}
          >
            Dashboard quản trị
          </div>
          <div
            style={{
              marginTop: 8,
              opacity: 0.88,
              fontSize: 14,
              maxWidth: 560,
              lineHeight: 1.5,
            }}
          >
            Theo dõi người dùng, văn bản, luồng trình ký và hoạt động hệ thống
            theo thời gian thực.
          </div>
        </div>
        <div
          style={{
            background: "rgba(255,255,255,0.12)",
            border: "1px solid rgba(255,255,255,0.18)",
            borderRadius: 16,
            padding: "12px 16px 12px 12px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            backdropFilter: "blur(8px)",
            minWidth: isMobile ? "100%" : 220,
          }}
        >
          <Progress
            type="circle"
            percent={completionRate.percent}
            size={68}
            strokeWidth={9}
            strokeColor="#a78bfa"
            trailColor="rgba(255,255,255,0.18)"
            format={(p) => (
              <span style={{ color: "#fff", fontWeight: 800, fontSize: 16 }}>
                {p}%
              </span>
            )}
          />
          <div>
            <div style={{ fontSize: 12, opacity: 0.85 }}>
              Tỷ lệ hoàn tất văn bản
            </div>
            <div style={{ fontWeight: 700, fontSize: 18, marginTop: 2 }}>
              {completionRate.done}/{completionRate.total}
            </div>
          </div>
        </div>
      </div>

      {/* KPI row */}
      <Row gutter={[14, 14]}>
        {kpiCards.map((card) => (
          <Col xs={24} sm={12} xl={6} key={card.key}>
            <div
              style={{
                ...PANEL,
                padding: "18px 18px 14px",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.6,
                      color: "var(--gray-500)",
                    }}
                  >
                    {card.label}
                  </div>
                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 800,
                      color: "var(--gray-900)",
                      lineHeight: 1.15,
                      marginTop: 6,
                    }}
                  >
                    {card.value.toLocaleString("vi-VN")}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--gray-500)",
                      marginTop: 6,
                    }}
                  >
                    {card.sub}
                  </div>
                </div>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: `color-mix(in srgb, ${card.accent} 18%, var(--bg-card))`,
                    color: card.accent,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  {card.icon}
                </div>
              </div>
              <div
                style={{
                  height: 4,
                  borderRadius: 999,
                  background: card.accent,
                  marginTop: 14,
                  opacity: 0.9,
                }}
              />
            </div>
          </Col>
        ))}
      </Row>

      {/* Secondary metrics */}
      <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
        <Col xs={24} md={8}>
          <div
            style={{
              ...PANEL,
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: "color-mix(in srgb, #7c3aed 18%, var(--bg-card))",
                  color: "#7c3aed",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <ApartmentOutlined />
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--gray-500)" }}>Phòng ban</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "var(--gray-900)" }}>
                  {stats?.departments.total ?? 0}
                </div>
              </div>
            </div>
            <Button
              type="link"
              size="small"
              onClick={() => navigate("/admin/departments")}
              style={{ paddingInline: 0, fontWeight: 600 }}
            >
              Xem tất cả <ArrowRightOutlined />
            </Button>
          </div>
        </Col>
        <Col xs={24} md={8}>
          <div
            style={{
              ...PANEL,
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: "color-mix(in srgb, #2563eb 18%, var(--bg-card))",
                  color: "#2563eb",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <PartitionOutlined />
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--gray-500)" }}>
                  Luồng trình ký
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "var(--gray-900)" }}>
                  {stats?.workflows.total ?? 0}
                </div>
              </div>
            </div>
            <Tag color="blue" style={{ margin: 0, borderRadius: 999 }}>
              Đang cấu hình
            </Tag>
          </div>
        </Col>
        <Col xs={24} md={8}>
          <div
            style={{
              ...PANEL,
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: "color-mix(in srgb, #e11d48 18%, var(--bg-card))",
                  color: "#e11d48",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <LockOutlined />
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--gray-500)" }}>
                  Tài khoản khóa
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "var(--gray-900)" }}>
                  {stats?.users.locked ?? 0}
                </div>
              </div>
            </div>
            <Button
              type="link"
              size="small"
              onClick={() => navigate("/admin/users")}
              style={{ paddingInline: 0, fontWeight: 600 }}
            >
              Cần kiểm tra
            </Button>
          </div>
        </Col>
      </Row>

      {/* Main charts */}
      <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
        <Col xs={24} lg={14}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>
              Văn bản theo tháng
            </div>
            {charts?.monthlyDocs?.length ? (
              <ResponsiveContainer width="100%" height={isMobile ? 220 : 260}>
                <BarChart data={charts.monthlyDocs}>
                  <defs>
                    <linearGradient id="adminMonthlyBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--border-color)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: "var(--gray-500)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border-color)" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "var(--gray-500)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border-color)" }}
                  />
                  <Tooltip
                    content={renderBarTooltip}
                    cursor={{ fill: "rgba(148,163,184,0.12)" }}
                  />
                  <Bar
                    dataKey="count"
                    name="Văn bản"
                    fill="url(#adminMonthlyBar)"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", padding: 48, color: "#94a3b8" }}>
                Chưa có dữ liệu
              </div>
            )}
          </div>
        </Col>
        <Col xs={24} lg={10}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>
              Phân loại trạng thái
            </div>
            {statusPieData.length ? (
              <ResponsiveContainer width="100%" height={isMobile ? 240 : 260}>
                <PieChart>
                  <Pie
                    data={statusPieData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="46%"
                    innerRadius={isMobile ? 48 : 58}
                    outerRadius={isMobile ? 78 : 90}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {statusPieData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip content={renderPieTooltip} />
                  <Legend
                    iconType="circle"
                    wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", padding: 48, color: "#94a3b8" }}>
                Không có dữ liệu
              </div>
            )}
          </div>
        </Col>
      </Row>

      {/* Dept + activity */}
      <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
        <Col xs={24} lg={12}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 14 }}>
              Top phòng ban phát sinh văn bản
            </div>
            {topDepts.length ? (
              <div style={{ display: "grid", gap: 12 }}>
                {topDepts.map((dept, index) => (
                  <div key={`${dept.name}-${index}`}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        marginBottom: 6,
                        fontSize: 13,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          color: "#1e293b",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {dept.name}
                      </span>
                      <span style={{ color: "var(--gray-500)", flexShrink: 0 }}>
                        {dept.count}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 10,
                        borderRadius: 999,
                        background: "#f1f5f9",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(8, (dept.count / maxDept) * 100)}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: DEPT_COLORS[index % DEPT_COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
                Không có dữ liệu
              </div>
            )}
          </div>
        </Col>
        <Col xs={24} lg={12}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
              Hoạt động gần đây
            </div>
            {activities.length ? (
              <div
                style={{
                  maxHeight: isMobile ? 320 : 360,
                  overflowY: "auto",
                  display: "grid",
                  gap: 2,
                }}
              >
                {activities.map((a) => {
                  const actor =
                    a.UserOrg?.fullName ||
                    a.User?.fullName ||
                    a.User?.username ||
                    a.username ||
                    "Hệ thống";
                  return (
                    <div
                      key={a.id}
                      style={{
                        padding: "10px 4px",
                        borderBottom: "1px solid #f1f5f9",
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        alignItems: "flex-start",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            color: "var(--gray-900)",
                          }}
                        >
                          {actor}
                        </div>
                        <div
                          style={{
                            color: "var(--gray-500)",
                            fontSize: 12,
                            marginTop: 2,
                            lineHeight: 1.45,
                          }}
                        >
                          {a.description ?? a.module}
                        </div>
                        <div
                          style={{
                            color: "#94a3b8",
                            fontSize: 11,
                            marginTop: 4,
                          }}
                        >
                          {new Date(a.createdAt).toLocaleString("vi-VN")}
                        </div>
                      </div>
                      <Tag
                        color={actionTagColor(a.action)}
                        style={{ margin: 0, flexShrink: 0, borderRadius: 999 }}
                      >
                        {a.action}
                      </Tag>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
                Không có dữ liệu
              </div>
            )}
          </div>
        </Col>
      </Row>

      {/* Bottom summary */}
      <Row gutter={[14, 14]} style={{ marginTop: 14 }}>
        <Col xs={24} lg={8}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 14 }}>
              Tổng quan xử lý
            </div>
            <div style={{ display: "grid", gap: 12 }}>
              {processingOverview.map((item) => (
                <div key={item.name}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: "#475569", fontWeight: 600 }}>
                      {item.name}
                    </span>
                    <span style={{ color: "var(--gray-500)" }}>{item.value}</span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      borderRadius: 999,
                      background: "#f1f5f9",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(6, (item.value / maxProcess) * 100)}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Col>
        <Col xs={24} lg={8}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>
              Phân bổ độ khẩn
            </div>
            {urgencyPieData.length ? (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={urgencyPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {urgencyPieData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip content={renderPieTooltip} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
                Không có dữ liệu
              </div>
            )}
          </div>
        </Col>
        <Col xs={24} lg={8}>
          <div style={{ ...PANEL, padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 14 }}>
              Top loại văn bản
            </div>
            {topTypes.length ? (
              <div style={{ display: "grid", gap: 12 }}>
                {topTypes.map((item, index) => (
                  <div key={`${item.name}-${index}`}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        marginBottom: 6,
                        fontSize: 12,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          color: "#1e293b",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.name}
                      </span>
                      <span style={{ color: "var(--gray-500)", flexShrink: 0 }}>
                        {item.count}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        background: "#f1f5f9",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(8, (item.count / maxType) * 100)}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: DEPT_COLORS[index % DEPT_COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
                Không có dữ liệu
              </div>
            )}
          </div>
        </Col>
      </Row>
    </div>
  );
};

export default AdminDashboard;
