import React, { useState, useEffect, useCallback } from "react";
import {
  Table,
  Tag,
  Button,
  Space,
  Modal,
  Input,
  message,
  Badge,
  Tooltip,
  Spin,
  Select,
  Card,
  Pagination,
} from "antd";
import {
  EyeOutlined,
  CheckOutlined,
  CheckCircleOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  HistoryOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import reviewService, {
  PendingApproval,
} from "../../../services/reviewService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { EOFFICE_DOCUMENTS_REFRESH } from "@/constants/events";

const URGENCY_MAP: Record<string, { color: string; label: string }> = {
  thuong: { color: "default", label: "Thường" },
  khan: { color: "orange", label: "Khẩn" },
  hoa_toc: { color: "red", label: "Hỏa tốc" },
};

const MOBILE_MAX = "(max-width: 768px)";

const getApprovalActionLabel = (
  doc: PendingApproval,
  variant: "button" | "tooltip" | "view" | "success" = "button",
) => {
  const actionType = doc.WorkflowStep?.actionType || doc.action;
  const documentNumber = doc.Document.documentNumber;

  if (actionType === "initial_sign") {
    if (variant === "success") return `Đã ký nháy "${documentNumber}"`;
    if (variant === "view") return "Xem & ký nháy";
    return "Ký nháy";
  }

  if (actionType === "sign") {
    if (variant === "success") return `Đã ký "${documentNumber}"`;
    if (variant === "view") return "Xem & ký";
    return variant === "tooltip" ? "Ký văn bản" : "Ký";
  }

  if (variant === "success") return `Đã phê duyệt "${documentNumber}"`;
  if (variant === "view") return "Xem & duyệt";
  return variant === "tooltip" ? "Phê duyệt" : "Duyệt";
};

const ApprovalPage: React.FC = () => {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [docs, setDocs] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(false);
  const [rejectModal, setRejectModal] = useState<PendingApproval | null>(null);
  const [note, setNote] = useState("");

  const [searchText, setSearchText] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const isMobile = useMediaQuery(MOBILE_MAX);
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const [mobilePage, setMobilePage] = useState(1);
  const pageSize = 10;

  const fetchDocs = useCallback(async () => {
    try {
      setLoading(true);
      const data = await reviewService.getPendingReviews();
      setDocs(Array.isArray(data) ? data : ((data as any).data ?? []));
    } catch {
      message.error("Không thể tải danh sách văn bản chờ duyệt");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDocs();
  }, [fetchDocs]);

  useEffect(() => {
    const handler = () => {
      void fetchDocs();
    };
    window.addEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
    return () => window.removeEventListener(EOFFICE_DOCUMENTS_REFRESH, handler);
  }, [fetchDocs]);

  const filteredDocs = React.useMemo(() => {
    let result = [...docs];
    if (searchText) {
      const lowSearch = searchText.toLowerCase();
      result = result.filter(
        (d) =>
          d.Document.title.toLowerCase().includes(lowSearch) ||
          d.Document.documentNumber.toLowerCase().includes(lowSearch),
      );
    }
    if (urgencyFilter !== "all") {
      result = result.filter((d) => d.Document.urgency === urgencyFilter);
    }
    result.sort((a, b) => {
      const timeA = new Date(a.Document.createdAt).getTime();
      const timeB = new Date(b.Document.createdAt).getTime();
      return sortOrder === "newest" ? timeB - timeA : timeA - timeB;
    });
    return result;
  }, [docs, searchText, urgencyFilter, sortOrder]);

  useEffect(() => {
    setMobilePage(1);
  }, [filteredDocs.length, searchText, urgencyFilter, sortOrder]);

  const pagedDocsForMobile = React.useMemo(() => {
    const start = (mobilePage - 1) * pageSize;
    return filteredDocs.slice(start, start + pageSize);
  }, [filteredDocs, mobilePage]);

  const handleApprove = async (doc: PendingApproval) => {
    try {
      await reviewService.approveDoc(doc.documentId);
      const successMsg = getApprovalActionLabel(doc, "success");
      message.success({
        content: successMsg,
        icon: <CheckCircleOutlined style={{ color: "#10b981" }} />,
      });
      fetchDocs();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Phê duyệt thất bại");
    }
  };

  const handleReject = async () => {
    if (!note.trim() || note.length < 10) {
      message.error("Nhập lý do từ chối (tối thiểu 10 ký tự)");
      return;
    }
    try {
      await reviewService.rejectDoc(rejectModal!.documentId, note);
      message.error(`Đã từ chối "${rejectModal!.Document.documentNumber}"`);
      setRejectModal(null);
      setNote("");
      fetchDocs();
      window.dispatchEvent(new CustomEvent(EOFFICE_DOCUMENTS_REFRESH));
    } catch {
      message.error("Từ chối thất bại");
    }
  };

  const urgentCount = docs.filter((d) =>
    ["khan", "hoa_toc"].includes(d.Document.urgency),
  ).length;

  const columns = [
    {
      title: "Văn bản",
      width: 260,
      render: (_: unknown, r: PendingApproval) => (
        <div>
          <a
            className="font-semibold text-indigo-600"
            onClick={() => navigate(`/approvals/reviewing/${r.documentId}`)}
          >
            {r.Document.documentNumber}
          </a>
          <div className="text-xs text-gray-500 mt-0.5">
            {r.Document.DocumentType?.name}
          </div>
        </div>
      ),
    },
    {
      title: "Tiêu đề",
      dataIndex: ["Document", "title"],
      render: (t: string, r: PendingApproval) => (
        <a
          className="text-gray-800 hover:text-indigo-600"
          onClick={() => navigate(`/approvals/reviewing/${r.documentId}`)}
        >
          {t}
        </a>
      ),
    },
    {
      title: "Người trình",
      width: 160,
      render: (_: unknown, r: PendingApproval) => (
        <div>
          <div className="font-medium text-sm">
            {r.Document.Creator?.fullName}
          </div>
        </div>
      ),
    },
    {
      title: "Độ khẩn",
      width: 90,
      render: (_: unknown, r: PendingApproval) => (
        <Tag color={URGENCY_MAP[r.Document.urgency]?.color ?? "default"}>
          {URGENCY_MAP[r.Document.urgency]?.label ?? r.Document.urgency}
        </Tag>
      ),
    },
    {
      title: "Thao tác",
      width: 180,
      render: (_: unknown, r: PendingApproval) => (
        <Space size={4}>
          <Tooltip title="Xem chi tiết">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => navigate(`/approvals/reviewing/${r.documentId}`)}
            />
          </Tooltip>
          <Tooltip title={getApprovalActionLabel(r, "tooltip")}>
            <Button
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              onClick={() => handleApprove(r)}
              style={{ background: "#10b981", borderColor: "#10b981" }}
            >
              {getApprovalActionLabel(r)}
            </Button>
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Chờ xét duyệt</h1>
          <p className="page-subtitle">
            {user?.fullName} — {user?.roleName} |{" "}
            <Badge count={filteredDocs.length} color="#f59e0b" /> văn bản chờ
            duyệt {searchText && `khớp với "${searchText}"`}
            {urgentCount > 0 && urgencyFilter === "all" && (
              <>
                {" "}
                · <Badge count={urgentCount} color="#ef4444" /> khẩn
              </>
            )}
          </p>
        </div>
      </div>

      <Spin spinning={loading}>
        <div className="content-card">
          <div
            style={{
              padding: isMobile ? "12px 12px" : "16px 24px",
              display: "flex",
              gap: 12,
              flexWrap: isCompact ? "nowrap" : "wrap",
              flexDirection: isCompact ? "column" : "row",
              borderBottom: "1px solid #f1f5f9",
            }}
          >
            <Input
              placeholder="Tìm theo số hiệu, tiêu đề..."
              prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              style={{ width: isCompact ? "100%" : 320, borderRadius: 6 }}
              allowClear
            />
            <Select
              value={urgencyFilter}
              onChange={setUrgencyFilter}
              style={{ width: isCompact ? "100%" : 180 }}
              suffixIcon={
                <ThunderboltOutlined
                  style={{
                    color: urgencyFilter === "all" ? "#94a3b8" : "#f59e0b",
                  }}
                />
              }
              options={[
                { value: "all", label: "Tất cả độ khẩn" },
                {
                  value: "thuong",
                  label: (
                    <Tag color="default" style={{ margin: 0 }}>
                      Thường
                    </Tag>
                  ),
                },
                {
                  value: "khan",
                  label: (
                    <Tag color="orange" style={{ margin: 0 }}>
                      Khẩn
                    </Tag>
                  ),
                },
                {
                  value: "hoa_toc",
                  label: (
                    <Tag color="red" style={{ margin: 0 }}>
                      Hỏa tốc
                    </Tag>
                  ),
                },
              ]}
            />
            <Select
              value={sortOrder}
              onChange={setSortOrder}
              style={{ width: isCompact ? "100%" : 220 }}
              suffixIcon={<HistoryOutlined style={{ color: "#94a3b8" }} />}
              options={[
                {
                  value: "newest",
                  label: (
                    <Space>
                      <ClockCircleOutlined /> Văn bản mới nhất
                    </Space>
                  ),
                },
                {
                  value: "oldest",
                  label: (
                    <Space>
                      <HistoryOutlined /> Văn bản sắp hết hạn
                    </Space>
                  ),
                },
              ]}
            />
          </div>

          {isCompact ? (
            <div>
              {filteredDocs.length === 0 ? (
                <div
                  style={{
                    padding: 24,
                    textAlign: "center",
                    color: "var(--gray-400)",
                  }}
                >
                  <CheckCircleOutlined
                    style={{
                      fontSize: 32,
                      color:
                        searchText || urgencyFilter !== "all"
                          ? "#cbd5e1"
                          : "#10b981",
                    }}
                  />
                  <div style={{ marginTop: 8, fontWeight: 600 }}>
                    {searchText || urgencyFilter !== "all"
                      ? "Không tìm thấy văn bản nào phù hợp với bộ lọc"
                      : "Không có văn bản nào cần duyệt"}
                  </div>
                  {(searchText || urgencyFilter !== "all") && (
                    <Button
                      type="link"
                      onClick={() => {
                        setSearchText("");
                        setUrgencyFilter("all");
                      }}
                      style={{ marginTop: 8 }}
                    >
                      Xóa bộ lọc
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <div style={{ padding: "0 12px 12px" }}>
                    {pagedDocsForMobile.map((r) => {
                      const urgencyInfo = URGENCY_MAP[r.Document.urgency];
                      const viewText = getApprovalActionLabel(r, "view");
                      return (
                        <Card
                          key={r.id}
                          size="small"
                          style={{ marginBottom: 12 }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 12,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <a
                                className="font-semibold text-indigo-600 hover:text-indigo-800"
                                onClick={() =>
                                  navigate(
                                    `/approvals/reviewing/${r.documentId}`,
                                  )
                                }
                              >
                                {r.Document.documentNumber}
                              </a>
                              <div
                                style={{
                                  color: "var(--gray-400)",
                                  fontSize: 12,
                                  marginTop: 4,
                                }}
                              >
                                {r.Document.DocumentType?.name}
                              </div>
                              <div
                                style={{
                                  marginTop: 8,
                                  fontWeight: 700,
                                  color: "var(--gray-800)",
                                }}
                              >
                                {r.Document.title}
                              </div>
                            </div>

                            <div>
                              <Tag color={urgencyInfo?.color ?? "default"}>
                                {urgencyInfo?.label ?? r.Document.urgency}
                              </Tag>
                            </div>
                          </div>

                          <div
                            style={{
                              color: "var(--gray-500)",
                              fontSize: 13,
                              marginTop: 10,
                            }}
                          >
                            Người trình:{" "}
                            <span
                              style={{
                                color: "var(--gray-800)",
                                fontWeight: 600,
                              }}
                            >
                              {r.Document.Creator?.fullName}
                            </span>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 8,
                              marginTop: 12,
                            }}
                          >
                            <Button
                              type="default"
                              block
                              icon={<EyeOutlined />}
                              onClick={() =>
                                navigate(`/approvals/reviewing/${r.documentId}`)
                              }
                            >
                              {viewText}
                            </Button>
                            <Button
                              type="primary"
                              block
                              icon={<CheckOutlined />}
                              style={{
                                background: "#10b981",
                                borderColor: "#10b981",
                              }}
                              onClick={() => handleApprove(r)}
                            >
                              {getApprovalActionLabel(r)}
                            </Button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>

                  {filteredDocs.length > pageSize && (
                    <div
                      style={{
                        padding: "0 12px 16px",
                        display: "flex",
                        justifyContent: "center",
                      }}
                    >
                      <Pagination
                        current={mobilePage}
                        pageSize={pageSize}
                        total={filteredDocs.length}
                        onChange={setMobilePage}
                        showSizeChanger={false}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <Table
              columns={columns}
              dataSource={filteredDocs}
              rowKey="id"
              pagination={{ pageSize: 10 }}
              size="middle"
              locale={{
                emptyText: (
                  <div className="py-12 text-center text-gray-400">
                    <CheckCircleOutlined
                      style={{
                        fontSize: 32,
                        color:
                          searchText || urgencyFilter !== "all"
                            ? "#cbd5e1"
                            : "#10b981",
                      }}
                    />
                    <div className="mt-2 font-medium">
                      {searchText || urgencyFilter !== "all"
                        ? "Không tìm thấy văn bản nào phù hợp với bộ lọc"
                        : "Không có văn bản nào cần duyệt"}
                    </div>
                    {(searchText || urgencyFilter !== "all") && (
                      <Button
                        type="link"
                        onClick={() => {
                          setSearchText("");
                          setUrgencyFilter("all");
                        }}
                        style={{ marginTop: 8 }}
                      >
                        Xóa bộ lọc
                      </Button>
                    )}
                  </div>
                ),
              }}
            />
          )}
        </div>
      </Spin>

      {/* Reject Modal */}
      <Modal
        title={<span className="text-red-600 font-bold">Từ chối văn bản</span>}
        open={!!rejectModal}
        onOk={handleReject}
        onCancel={() => setRejectModal(null)}
        okText="Xác nhận từ chối"
        cancelText="Hủy"
        okButtonProps={{ danger: true }}
        width={isCompact ? "100%" : 520}
        style={isCompact ? { top: 20 } : undefined}
      >
        <div className="mt-4">
          <p className="text-sm text-gray-600 mb-1">
            Văn bản: <strong>{rejectModal?.Document.documentNumber}</strong>
          </p>
          <p className="text-sm text-gray-600 mb-3">
            Nhập lý do từ chối để người tạo có thể chỉnh sửa lại:
          </p>
          <Input.TextArea
            rows={4}
            placeholder="Lý do từ chối..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
};

export default ApprovalPage;
