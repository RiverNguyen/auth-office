import React, { useState, useEffect, useCallback } from "react";
import {
  Row,
  Col,
  DatePicker,
  Button,
  Table,
  Tag,
  Progress,
  Spin,
  Card,
  Empty,
  App,
} from "antd";
import {
  FileTextOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  BarChartOutlined,
  DownloadOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartTooltip,
  ResponsiveContainer,
} from "recharts";
import archiveService from "@/services/archiveService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { EOFFICE_DOCUMENTS_REFRESH } from "@/constants/events";

// const { Option } = Select; // No longer needed for year selector

interface ReportData {
  year?: number;
  typeStats: { typeId: number; typeName: string; count: number }[];
  deptStats: {
    deptId: number;
    deptName: string;
    parentId?: number | null;
    depth?: number;
    total: number;
    signed: number;
    published: number;
    pending: number;
    rejected: number;
    overdue?: number;
  }[];
  monthlyStats: {
    month: string;
    signed: number;
    published: number;
    pending: number;
  }[];
  summary: {
    total: number;
    signed: number;
    published: number;
    pending: number;
    rejected: number;
    overdue?: number;
  };
  incomingSummary?: ReportData["summary"];
  outgoingSummary?: ReportData["summary"];
  signedDocuments?: {
    id: number;
    documentNumber: string;
    title: string;
    status: string;
    createdAt: string;
    completedAt?: string | null;
    signedAt?: string | null;
    Creator?: { id: number; fullName: string } | null;
    DocumentType?: { id: number; name: string; code: string } | null;
  }[];
}

const ReportPage: React.FC = () => {
  const navigate = useNavigate();
  const [filterYear, setFilterYear] = useState(
    String(new Date().getFullYear()),
  );
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReportData | null>(null);
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const { message: messageApi } = App.useApp();

  const fetchReports = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) setLoading(true);
      try {
        console.log("[ReportPage] Fetching report data...");
        const selectedYear = Number(filterYear);
        const reportData = await archiveService.getReports(
          Number.isFinite(selectedYear) ? selectedYear : undefined,
        );
        setData(reportData);
        console.log("[ReportPage] Report data refreshed:", reportData);
      } catch (error) {
        console.error("[ReportPage] Failed to fetch reports:", error);
        messageApi.error("Không thể tải dữ liệu báo cáo");
      } finally {
        setLoading(false);
      }
    },
    [filterYear],
  );

  const handleExportExcel = async () => {
    const msgKey = "export-excel";
    messageApi.open({
      key: msgKey,
      type: "loading",
      content: "Đang chuẩn bị file Excel...",
      duration: 0,
    });
    try {
      const selectedYear = Number(filterYear);
      const response = await archiveService.exportReportsExcel(
        Number.isFinite(selectedYear) ? selectedYear : undefined,
      );
      const blob = response?.data;
      if (!blob) {
        messageApi.open({
          key: msgKey,
          type: "error",
          content: "Không thể tạo file báo cáo Excel",
          duration: 4,
        });
        return;
      }
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Bao-cao-van-ban-${filterYear}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      messageApi.open({
        key: msgKey,
        type: "success",
        content: "Đã tải file báo cáo Excel",
        duration: 3,
      });
    } catch (error: any) {
      console.error("Export Error:", error);
      messageApi.open({
        key: msgKey,
        type: "error",
        content: "Xuất file Excel thất bại",
        duration: 4,
      });
    }
  };

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  useEffect(() => {
    const handler = () => {
      void fetchReports({ silent: true });
    };
    window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
  }, [fetchReports]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void fetchReports({ silent: true });
      }
    };

    const timer = window.setInterval(refreshIfVisible, 15000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [fetchReports]);

  const summary = data?.summary || {
    total: 0,
    signed: 0,
    published: 0,
    pending: 0,
    rejected: 0,
  };
  const incomingSummary = data?.incomingSummary || {
    total: 0,
    signed: 0,
    published: 0,
    pending: 0,
    rejected: 0,
    overdue: 0,
  };
  const outgoingSummary = data?.outgoingSummary || {
    total: 0,
    signed: 0,
    published: 0,
    pending: 0,
    rejected: 0,
    overdue: 0,
  };
  const deptStats = data?.deptStats || [];
  const typeStats = data?.typeStats || [];
  const monthlyStats = data?.monthlyStats || [];

  const typeTotal = typeStats.reduce((s, t) => s + t.count, 0);
  const maxMonthly = Math.max(
    ...monthlyStats.map((m) => m.published + m.pending),
    1,
  );

  const deptColumns = [
    {
      title: "Phòng ban",
      dataIndex: "deptName",
      render: (t: string, record: ReportData["deptStats"][number]) => (
        <strong style={{ paddingLeft: Math.max(0, record.depth ?? 0) * 18 }}>
          {t}
        </strong>
      ),
    },
    {
      title: "Tổng",
      dataIndex: "total",
      align: "center" as const,
      render: (n: number) => <Tag color="blue">{n}</Tag>,
    },
    {
      title: "Đã ban hành/hoàn tất",
      dataIndex: "published",
      align: "center" as const,
      render: (n: number) => <Tag color="green">{n}</Tag>,
    },
    {
      title: "Đang xử lý",
      dataIndex: "pending",
      align: "center" as const,
      render: (n: number) => <Tag color="orange">{n}</Tag>,
    },
    {
      title: "Bị từ chối",
      dataIndex: "rejected",
      align: "center" as const,
      render: (n: number) => <Tag color={n > 0 ? "red" : "default"}>{n}</Tag>,
    },
    {
      title: "Quá hạn",
      dataIndex: "overdue",
      align: "center" as const,
      render: (n?: number) => (
        <Tag color={(n ?? 0) > 0 ? "magenta" : "default"}>{n ?? 0}</Tag>
      ),
    },
    {
      title: "Tỷ lệ ban hành",
      align: "center" as const,
      render: (_: unknown, r: any) => {
        const pct = r.total > 0 ? Math.round((r.published / r.total) * 100) : 0;
        return (
          <Progress
            percent={pct}
            size="small"
            strokeColor={pct >= 80 ? "var(--success)" : "var(--warning)"}
            style={{ minWidth: 100 }}
          />
        );
      },
    },
  ];

  const TYPE_COLORS = [
    "#3b82f6",
    "#8b5cf6",
    "#06b6d4",
    "#f59e0b",
    "#ef4444",
    "#10b981",
  ];
  const STATUS_PIE_COLORS = [
    "#3b82f6",
    "#06b6d4",
    "#10b981",
    "#f59e0b",
    "#ef4444",
    "#a21caf",
  ];
  const summaryCards = [
    {
      title: "Tổng văn bản",
      value: summary.total,
      icon: <FileTextOutlined />,
      color: "#3b82f6",
      bg: "rgba(59, 130, 246, 0.1)",
    },
    {
      title: "Đã ban hành/hoàn tất",
      value: summary.published,
      icon: <CheckCircleOutlined />,
      color: "#10b981",
      bg: "rgba(16, 185, 129, 0.1)",
    },
    {
      title: "Đang xử lý",
      value: summary.pending,
      icon: <SyncOutlined spin={loading} />,
      color: "#f59e0b",
      bg: "rgba(245, 158, 11, 0.1)",
    },
    {
      title: "Bị từ chối",
      value: summary.rejected,
      icon: <ClockCircleOutlined />,
      color: "#ef4444",
      bg: "rgba(239, 68, 68, 0.1)",
    },
    {
      title: "Quá hạn",
      value: summary.overdue ?? 0,
      icon: <ClockCircleOutlined />,
      color: "#a21caf",
      bg: "rgba(162, 28, 175, 0.1)",
    },
  ];
  const statusPieData = summaryCards.slice(1).map((s) => ({
    name: s.title,
    value: Number(s.value) || 0,
    color: s.color,
  }));
  const directionCards = [
    {
      title: "Văn bản đến",
      subtitle: "Người khác gửi tới bạn qua luồng xử lý hoặc upload",
      data: incomingSummary,
      color: "#2563eb",
      bg: "rgba(37, 99, 235, 0.08)",
    },
    {
      title: "Văn bản đi",
      subtitle: "Văn bản bạn tự trình ký hoặc tự upload",
      data: outgoingSummary,
      color: "#16a34a",
      bg: "rgba(22, 163, 74, 0.08)",
    },
  ];
  const hasPieData = statusPieData.some((s) => s.value > 0);
  const signedDocuments = data?.signedDocuments || [];
  const signedDocumentColumns = [
    {
      title: "STT",
      key: "stt",
      width: 60,
      align: "center" as const,
      render: (_: any, __: any, index: number) => index + 1,
    },
    {
      title: "Văn bản",
      dataIndex: "title",
      render: (_: string, row: NonNullable<ReportData["signedDocuments"]>[number]) => (
        <div
          onClick={() => navigate(`/documents/${row.id}`)}
          style={{ cursor: "pointer" }}
        >
          <div
            style={{
              fontWeight: 700,
              color: "var(--primary)",
              textDecoration: "underline",
            }}
          >
            {row.documentNumber}
          </div>
          <div style={{ color: "var(--gray-600)" }}>{row.title}</div>
        </div>
      ),
    },
    {
      title: "Loại văn bản",
      dataIndex: ["DocumentType", "name"],
      width: 180,
      render: (_: string, row: NonNullable<ReportData["signedDocuments"]>[number]) =>
        row.DocumentType?.name || "-",
    },
    {
      title: "Người tạo",
      dataIndex: ["Creator", "fullName"],
      width: 180,
      render: (_: string, row: NonNullable<ReportData["signedDocuments"]>[number]) =>
        row.Creator?.fullName || "-",
    },
    {
      title: "Ngày hoàn tất",
      dataIndex: "completedAt",
      width: 130,
      render: (_: string, row: NonNullable<ReportData["signedDocuments"]>[number]) => {
        const value = row.signedAt || row.completedAt || row.createdAt;
        return value ? dayjs(value).format("DD/MM/YYYY") : "-";
      },
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 150,
      render: (status: string) => {
        const labelMap: Record<string, string> = {
          signed: "Đã ban hành",
          publishing: "Đang xử lý",
          published: "Đã ban hành",
          signing: "Đang ký",
          initial_signing: "Ký nháy",
        };
        return <Tag color="green">{labelMap[status] || status}</Tag>;
      },
    },
  ];

  if (loading && !data) {
    return (
      <div className="flex justify-center items-center h-64 flex-col gap-3">
        <Spin size="large" />
        <div style={{ color: "var(--gray-500)", fontSize: 13 }}>
          Đang tải báo cáo...
        </div>
      </div>
    );
  }

  return (
    <Spin spinning={loading}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Báo cáo thống kê</h1>
          <p className="page-subtitle">
            Tổng quan tình trạng xử lý văn bản liên quan đến bạn
          </p>
        </div>
        <div
          className="flex items-center gap-2"
          style={isCompact ? { width: "100%", flexWrap: "wrap" } : undefined}
        >
          <DatePicker
            value={filterYear ? dayjs(`${filterYear}-01-01`) : null}
            onChange={(date) =>
              setFilterYear(
                date ? String(date.year()) : String(new Date().getFullYear()),
              )
            }
            picker="year"
            style={{ width: 120 }}
            allowClear={false}
          />
          <Button
            icon={<DownloadOutlined />}
            onClick={handleExportExcel}
            style={isCompact ? { flex: "1 1 140px" } : undefined}
          >
            Xuất báo cáo
          </Button>
        </div>
      </div>

      {/* Summary + Pie Status */}
      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} lg={14}>
          <div style={{ height: "100%" }}>
            <div
              className="font-bold mb-4"
              style={{ color: "var(--gray-800)" }}
            >
              Tổng quan của tôi
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile
                  ? "1fr"
                  : isTablet
                    ? "repeat(2, minmax(0, 1fr))"
                    : "repeat(6, minmax(0, 1fr))",
                gap: 12,
              }}
            >
              {summaryCards.map((s, index) => (
                <div
                  key={s.title}
                  style={{
                    gridColumn: isMobile || isTablet ? undefined : `span ${index < 3 ? 2 : 3}`,
                    position: "relative",
                    overflow: "hidden",
                    minHeight: 106,
                    border: "1px solid rgba(148, 163, 184, 0.22)",
                    borderRadius: 18,
                    padding: "18px 18px 16px",
                    background: `linear-gradient(135deg, ${s.bg}, rgba(255,255,255,0.92))`,
                    boxShadow: "0 12px 28px rgba(15, 23, 42, 0.06)",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      right: -18,
                      top: -24,
                      width: 92,
                      height: 92,
                      borderRadius: "50%",
                      background: s.color,
                      opacity: 0.08,
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          color: s.color,
                          fontSize: 30,
                          lineHeight: 1,
                          fontWeight: 800,
                          letterSpacing: -0.5,
                        }}
                      >
                        {s.value}
                      </div>
                      <div
                        style={{
                          color: "var(--gray-600)",
                          fontSize: 13,
                          fontWeight: 700,
                          marginTop: 10,
                        }}
                      >
                        {s.title}
                      </div>
                    </div>
                    <div
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 14,
                        display: "grid",
                        placeItems: "center",
                        color: s.color,
                        background: "rgba(255,255,255,0.72)",
                        border: `1px solid ${s.color}33`,
                        fontSize: 20,
                        flexShrink: 0,
                      }}
                    >
                      {s.icon}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: 12,
                marginTop: 12,
              }}
            >
              {directionCards.map((card) => (
                <div
                  key={card.title}
                  style={{
                    border: "1px solid rgba(148, 163, 184, 0.22)",
                    borderRadius: 18,
                    padding: "16px 18px",
                    background: `linear-gradient(135deg, ${card.bg}, rgba(255,255,255,0.95))`,
                    boxShadow: "0 10px 24px rgba(15, 23, 42, 0.05)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "var(--gray-800)" }}>
                        {card.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--gray-500)", marginTop: 4 }}>
                        {card.subtitle}
                      </div>
                    </div>
                    <div style={{ fontSize: 30, fontWeight: 900, color: card.color, lineHeight: 1 }}>
                      {card.data.total}
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 6,
                      marginTop: 14,
                    }}
                  >
                    <Tag color="green">Hoàn tất: {card.data.published}</Tag>
                    <Tag color="orange">Đang xử lý: {card.data.pending}</Tag>
                    <Tag color="red">Từ chối: {card.data.rejected}</Tag>
                    <Tag color="magenta">Quá hạn: {card.data.overdue ?? 0}</Tag>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Col>
        <Col xs={24} lg={10}>
          <div className="chart-card" style={{ height: "100%" }}>
            <div
              className="font-bold mb-4"
              style={{ color: "var(--gray-800)" }}
            >
              Phân loại trạng thái văn bản
            </div>
            {!hasPieData ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Chưa có dữ liệu trạng thái"
              />
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexDirection: isCompact ? "column" : "row",
                }}
              >
                <div style={{ width: isCompact ? "100%" : "58%", height: 250 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={statusPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={92}
                        paddingAngle={2}
                      >
                        {statusPieData.map((entry, idx) => (
                          <Cell
                            key={`${entry.name}-${idx}`}
                            fill={
                              STATUS_PIE_COLORS[idx % STATUS_PIE_COLORS.length]
                            }
                          />
                        ))}
                      </Pie>
                      <RechartTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div
                  style={{
                    width: isCompact ? "100%" : "42%",
                    display: "grid",
                    gap: 6,
                  }}
                >
                  {statusPieData.map((item, idx) => (
                    <div
                      key={item.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        border: "1px solid var(--border-light)",
                        borderRadius: 8,
                        padding: "6px 10px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            display: "inline-block",
                            background:
                              STATUS_PIE_COLORS[idx % STATUS_PIE_COLORS.length],
                          }}
                        />
                        <span
                          style={{ color: "var(--gray-600)", fontSize: 13 }}
                        >
                          {item.name}
                        </span>
                      </div>
                      <strong style={{ color: item.color }}>
                        {item.value}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Col>
      </Row>

      <div className="chart-card" style={{ marginBottom: 20 }}>
        <div className="font-bold mb-4" style={{ color: "var(--gray-800)" }}>
          Văn bản đã ban hành/hoàn tất
        </div>
        {signedDocuments.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={`Không có văn bản đã ban hành/hoàn tất trong năm ${filterYear}`}
          />
        ) : (
          <Table
            rowKey="id"
            size="middle"
            pagination={{ pageSize: 8, showSizeChanger: false }}
            dataSource={signedDocuments}
            columns={signedDocumentColumns}
            scroll={isCompact ? { x: 980 } : undefined}
            onRow={(record) => ({
              onClick: () => navigate(`/documents/${record.id}`),
              style: { cursor: "pointer" },
            })}
          />
        )}
        <div style={{ marginTop: 10, color: "var(--gray-500)", fontSize: 12 }}>
          Danh sách các văn bản liên quan đến bạn đã hoàn tất quy trình. Hệ thống cũng gửi
          email thống kê cuối tháng cho người dùng có phát sinh văn bản đã ký
          hoặc đã trình ký.
        </div>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        {/* Monthly Bar Chart */}
        <Col xs={24} lg={14}>
          <div className="chart-card" style={{ height: "100%" }}>
            <div className="flex items-center gap-2 mb-4">
              <BarChartOutlined
                style={{ color: "var(--primary)", fontSize: 16 }}
              />
              <span className="font-bold" style={{ color: "var(--gray-800)" }}>
                Văn bản theo tháng — {filterYear}
              </span>
              <Button
                type="text"
                size="small"
                icon={<SyncOutlined />}
                onClick={() => void fetchReports()}
                disabled={loading}
              />
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                gap: 12,
                height: 160,
                padding: "0 8px",
                overflowX: "auto",
              }}
            >
              {monthlyStats.map((m) => {
                const h = Math.round(
                  ((m.published + m.pending) / maxMonthly) * 140,
                );
                const totalMonth = m.published + m.pending;
                const pubH =
                  totalMonth > 0
                    ? Math.round((m.published / totalMonth) * h)
                    : 0;
                return (
                  <div
                    key={m.month}
                    style={{
                      flex: 1,
                      minWidth: 40,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column-reverse",
                        height: 140,
                        width: "100%",
                        maxWidth: 40,
                        borderRadius: 6,
                        overflow: "hidden",
                        background: "var(--gray-100)",
                      }}
                    >
                      <div
                        style={{
                          height: pubH,
                          background: "#10b981",
                          borderRadius: "0 0 6px 6px",
                        }}
                        title={`Đã ban hành/hoàn tất: ${m.published}`}
                      />
                      <div
                        style={{
                          height: Math.max(h - pubH, 0),
                          background: "#fbbf24",
                        }}
                        title={`Đang xử lý: ${m.pending}`}
                      />
                      <div style={{ flex: 1 }} />
                    </div>
                    <span style={{ fontSize: 11, color: "var(--gray-400)" }}>
                      {m.month.replace("Tháng ", "T")}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-4 mt-3 justify-center">
              <span style={{ fontSize: 12, color: "#10b981" }}>
                ■ Đã ban hành/hoàn tất
              </span>
              <span style={{ fontSize: 12, color: "#fbbf24" }}>
                ■ Đang xử lý
              </span>
            </div>
          </div>
        </Col>

        {/* Breakdown by type */}
        <Col xs={24} lg={10}>
          <div className="chart-card" style={{ height: "100%" }}>
            <div
              className="font-bold mb-4"
              style={{ color: "var(--gray-800)" }}
            >
              Phân loại văn bản liên quan theo loại
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {typeStats.length === 0 && (
                <div className="text-center text-gray-400 my-8">
                  Chưa có dữ liệu
                </div>
              )}
              {typeStats.map((t, idx) => (
                <div key={t.typeName}>
                  <div
                    className="flex justify-between text-xs mb-1"
                    style={{ color: "var(--gray-600)" }}
                  >
                    <span style={{ fontWeight: 600, marginRight: 8 }}>
                      {t.typeName}:
                    </span>
                    <span>
                      {t.count} VB (
                      {typeTotal > 0
                        ? Math.round((t.count / typeTotal) * 100)
                        : 0}
                      %)
                    </span>
                  </div>
                  <Progress
                    percent={
                      typeTotal > 0
                        ? Math.round((t.count / typeTotal) * 100)
                        : 0
                    }
                    strokeColor={TYPE_COLORS[idx % TYPE_COLORS.length]}
                    size="small"
                    showInfo={false}
                  />
                </div>
              ))}
            </div>
          </div>
        </Col>
      </Row>

      {/* Department table */}
      <div className="chart-card">
        <div className="font-bold mb-4" style={{ color: "var(--gray-800)" }}>
          Chi tiết theo phòng ban liên quan
        </div>
        {isCompact ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {deptStats.map((d) => {
              const pct =
                d.total > 0 ? Math.round((d.published / d.total) * 100) : 0;
              return (
                <Card
                  key={d.deptId}
                  size="small"
                  variant="outlined"
                  style={{ borderRadius: 14 }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      alignItems: "flex-start",
                    }}
                  >
                    <div>
                      <div
                        style={{ fontWeight: 800, color: "var(--gray-800)" }}
                      >
                        {d.deptName}
                      </div>
                      <div
                        style={{
                          color: "var(--gray-500)",
                          fontSize: 12,
                          marginTop: 4,
                        }}
                      >
                        Tổng: <Tag color="blue">{d.total}</Tag> • Hoàn tất:{" "}
                        <Tag color="green">{d.published}</Tag>
                      </div>
                      <div
                        style={{
                          color: "var(--gray-500)",
                          fontSize: 12,
                          marginTop: 6,
                        }}
                      >
                        Đang xử lý: <Tag color="orange">{d.pending}</Tag> • Bị
                        từ chối:{" "}
                        <Tag color={d.rejected > 0 ? "red" : "default"}>
                          {d.rejected}
                        </Tag>{" "}
                        • Quá hạn:{" "}
                        <Tag
                          color={(d.overdue ?? 0) > 0 ? "magenta" : "default"}
                        >
                          {d.overdue ?? 0}
                        </Tag>
                      </div>
                    </div>
                    <div style={{ minWidth: 120, textAlign: "right" }}>
                      <div
                        style={{
                          color: "var(--gray-500)",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        Tỷ lệ ban hành
                      </div>
                      <div style={{ marginTop: 8 }}>
                        <Progress
                          percent={pct}
                          size="small"
                          strokeColor="#10b981"
                        />
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <Table
            columns={deptColumns}
            dataSource={deptStats}
            rowKey="deptId"
            pagination={false}
            size="middle"
            summary={() => {
              const t = summary.total;
              const p = summary.published;
              const pe = summary.pending;
              const rej = summary.rejected;
              const od = summary.overdue ?? 0;
              return (
                <>
                  <Table.Summary.Row style={{ background: "transparent" }}>
                    <Table.Summary.Cell index={0} colSpan={7}>
                      <div
                        style={{
                          height: 3,
                          background: "#ebebebff",
                          borderRadius: 4,
                          marginTop: 8,
                        }}
                      />
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                  <Table.Summary.Row
                    style={{
                      background: "rgba(0, 0, 0, 0.02)",
                      fontWeight: 700,
                    }}
                  >
                    <Table.Summary.Cell index={0}>
                      <span style={{ color: "var(--gray-800)" }}>
                        Tổng cộng
                      </span>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="center">
                      <Tag color="blue">{t}</Tag>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2} align="center">
                      <Tag color="green">{p}</Tag>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="center">
                      <Tag color="orange">{pe}</Tag>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="center">
                      <Tag color="red">{rej}</Tag>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5} align="center">
                      <Tag color="magenta">{od}</Tag>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={6} align="center">
                      <Progress
                        percent={t > 0 ? Math.round((p / t) * 100) : 0}
                        size="small"
                        strokeColor="#10b981"
                        style={{ minWidth: 100 }}
                      />
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                </>
              );
            }}
          />
        )}
      </div>

    </Spin>
  );
};

export default ReportPage;
