import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  message,
} from "antd";
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import positionService, {
  Position,
  type PositionPayload,
} from "@/services/positionService";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const statusOptions = [
  { value: "active", label: "Hoạt động" },
  { value: "inactive", label: "Ngừng" },
];

const PositionListPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm<PositionPayload>();

  const search = searchParams.get("q") || "";
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = Number(searchParams.get("limit")) || 10;

  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [viewing, setViewing] = useState<Position | null>(null);
  const [editing, setEditing] = useState<Position | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        value === "" ||
        (key === "page" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const load = () => {
    setLoading(true);
    positionService
      .getPositions({ includeInactive: true })
      .then((data) => setPositions(Array.isArray(data) ? data : []))
      .catch(() => message.error("Không thể tải danh sách chức danh"))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  useEffect(() => {
    if (!isSearchComposing) setSearchInput(search);
  }, [search, isSearchComposing]);

  const commitSearch = (value: string) => updateParams({ q: value, page: 1 });

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    if (!isSearchComposing) commitSearch(value);
  };

  const openEdit = (position: Position) => {
    setEditing(position);
    form.setFieldsValue({
      code: position.code,
      name: position.name,
      description: position.description,
      status: position.status as PositionPayload["status"],
    });
    setFormOpen(true);
  };

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ status: "active" });
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      const payload: PositionPayload = {
        code: values.code.trim(),
        name: values.name.trim(),
        description: values.description?.trim() || undefined,
        status: values.status,
      };
      if (editing) {
        await positionService.updatePosition(editing.id, payload);
        message.success("Đã cập nhật chức danh");
      } else {
        await positionService.createPosition(payload);
        message.success("Đã tạo chức danh");
      }
      closeForm();
      load();
    } catch (error: any) {
      message.error(error.response?.data?.message || "Không thể cập nhật chức danh");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (position: Position) => {
    try {
      const res = await positionService.deletePosition(position.id);
      message.success(res.message || "Đã xử lý chức danh");
      load();
    } catch (error: any) {
      message.error(error.response?.data?.message || "Không thể xóa chức danh");
    }
  };

  const handleSyncBravo = async () => {
    setSyncing(true);
    const hide = message.loading("Đang đồng bộ chức danh từ Bravo...", 0);
    try {
      const res = await positionService.syncBravoPositions();
      hide();
      message.success(res.message || "Đồng bộ chức danh Bravo thành công");
      load();
    } catch (error: any) {
      hide();
      message.error(
        error.response?.data?.message || "Đồng bộ chức danh Bravo thất bại",
      );
    } finally {
      setSyncing(false);
    }
  };

  const filtered = positions.filter(
    (p) =>
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.toLowerCase().includes(search.toLowerCase()),
  );

  const pagedForMobile = (() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  })();

  const renderStatus = (value: string) => (
    <span className={`status-badge ${value === "active" ? "active" : "inactive"}`}>
      {value === "active" ? "Hoạt động" : "Ngừng"}
    </span>
  );

  const deleteDescription = (record: Position) => {
    const userCount = record._count?.Users ?? 0;
    if (userCount > 0) {
      return `Chức danh đang gán cho ${userCount} nhân viên. Hệ thống sẽ chuyển sang Ngừng hoạt động thay vì xóa hẳn.`;
    }
    if (record.status === "inactive") {
      return "Xóa vĩnh viễn bản ghi chức danh khỏi DB local.";
    }
    return "Xóa khỏi DB local. Lần đồng bộ Bravo sau có thể tạo lại nếu chức danh vẫn còn trên Bravo.";
  };

  const renderActions = (record: Position, withText = false) => (
    <Space size={4} wrap>
      <Button
        type="text"
        icon={<EyeOutlined />}
        size="small"
        onClick={() => setViewing(record)}
      >
        {withText ? "Xem" : null}
      </Button>
      <Button
        type="text"
        icon={<EditOutlined />}
        size="small"
        onClick={() => openEdit(record)}
      >
        {withText ? "Sửa" : null}
      </Button>
      <Popconfirm
        title={record._count?.Users ? "Ngừng hoạt động" : "Xóa chức danh"}
        description={deleteDescription(record)}
        okText={record._count?.Users ? "Ngừng" : "Xóa"}
        cancelText="Hủy"
        okButtonProps={{ danger: true }}
        onConfirm={() => handleDelete(record)}
      >
        <Button type="text" danger icon={<DeleteOutlined />} size="small">
          {withText ? (record._count?.Users ? "Ngừng" : "Xóa") : null}
        </Button>
      </Popconfirm>
    </Space>
  );

  const columns = [
    {
      title: "Mã chức danh",
      dataIndex: "code",
      width: 110,
      render: (text: string) => <code className="code-primary">{text}</code>,
    },
    {
      title: "Tên chức danh",
      dataIndex: "name",
      width: 220,
      render: (text: string, record: Position) => (
        <span
          className="text-clamp-2 font-semibold text-gray-800"
          style={{ cursor: "pointer" }}
          onClick={() => setViewing(record)}
          title={text}
        >
          {text}
        </span>
      ),
    },
    {
      title: "RowId Bravo",
      dataIndex: "bravoRowId",
      width: 180,
      render: (value: string | null | undefined) => (
        <span className="text-clamp-2 text-sm text-gray-500">
          {value || <span style={{ color: "#94a3b8" }}>—</span>}
        </span>
      ),
    },
    {
      title: "Số NV",
      width: 80,
      render: (_: unknown, record: Position) => record._count?.Users ?? 0,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 120,
      render: renderStatus,
    },
    {
      title: "Thao tác",
      width: 150,
      fixed: "right" as const,
      render: (_: unknown, record: Position) => renderActions(record),
    },
  ];

  return (
    <div>
      <div className="content-card">
        <div
          style={{
            padding: isCompact ? "12px 12px" : "16px 24px",
            borderBottom: "1px solid var(--border-light)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: isCompact ? "stretch" : "center",
            flexDirection: isCompact ? "column" : "row",
            gap: isCompact ? 12 : 0,
          }}
        >
          <Input
            placeholder="Tìm kiếm chức danh..."
            prefix={<SearchOutlined />}
            value={searchInput}
            onChange={handleSearchChange}
            onCompositionStart={() => setIsSearchComposing(true)}
            onCompositionEnd={(e) => {
              setIsSearchComposing(false);
              setSearchInput(e.currentTarget.value);
              commitSearch(e.currentTarget.value);
            }}
            style={{ width: isCompact ? "100%" : 280, borderRadius: 8 }}
            allowClear
          />
          <Space
            direction={isCompact ? "vertical" : "horizontal"}
            style={isCompact ? { width: "100%" } : undefined }
          >
            <Button icon={<ReloadOutlined />} onClick={load} loading={loading} block={isCompact}>
              Làm mới
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={openCreate}
              block={isCompact}
            >
              Thêm chức danh
            </Button>
            <Button
              icon={<SyncOutlined />}
              onClick={handleSyncBravo}
              loading={syncing}
              block={isCompact}
            >
              Đồng bộ Bravo
            </Button>
          </Space>
        </div>
        <Spin spinning={loading}>
          {isCompact ? (
            <div style={{ padding: "12px 12px 16px" }}>
              {filtered.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--gray-400)" }}>
                  Chưa có chức danh. Bấm Thêm chức danh để tạo local hoặc Đồng bộ Bravo để tải dữ liệu.
                </div>
              ) : (
                <>
                  {pagedForMobile.map((record) => (
                    <Card key={record.id} size="small" style={{ marginBottom: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 900, color: "var(--gray-800)" }}>
                            {record.name}
                          </div>
                          <div style={{ color: "var(--gray-500)", fontSize: 12, marginTop: 4 }}>
                            Mã: <code className="code-primary">{record.code}</code>
                          </div>
                          <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 8 }}>
                            <Tag style={{ margin: 0 }}>{record._count?.Users ?? 0} NV</Tag>
                            {renderStatus(record.status)}
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {renderActions(record, true)}
                        </div>
                      </div>
                    </Card>
                  ))}
                  <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
                    <Pagination
                      current={page}
                      pageSize={pageSize}
                      total={filtered.length}
                      onChange={(p, ps) => updateParams({ page: p, limit: ps })}
                      showSizeChanger
                      pageSizeOptions={["5", "10", "15", "20", "50"]}
                    />
                  </div>
                </>
              )}
            </div>
          ) : (
            <Table
              columns={columns}
              dataSource={filtered}
              rowKey="id"
              pagination={{
                current: page,
                pageSize,
                showSizeChanger: true,
                pageSizeOptions: ["5", "10", "15", "20"],
                onChange: (p, ps) => updateParams({ page: p, limit: ps }),
              }}
              size="middle"
              className="responsive-table"
              scroll={{ x: "max-content", y: 400 }}
              locale={{ emptyText: "Chưa có chức danh. Bấm Thêm chức danh để tạo local hoặc Đồng bộ Bravo để tải dữ liệu." }}
            />
          )}
        </Spin>
      </div>

      <Modal
        title={editing ? `Cập nhật chức danh - ${editing.name}` : "Thêm chức danh"}
        open={formOpen}
        onCancel={closeForm}
        onOk={handleSubmit}
        okText="Lưu"
        cancelText="Hủy"
        confirmLoading={saving}
        width={480}
      >
        <>
          {editing?.bravoId || editing?.bravoRowId ? (
            <Descriptions column={1} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Mã (Bravo)">
                <code className="code-primary">{editing.code}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Tên (Bravo)">{editing.name}</Descriptions.Item>
              <Descriptions.Item label="RowId Bravo">
                {editing.bravoRowId || "—"}
              </Descriptions.Item>
            </Descriptions>
          ) : editing ? (
            <Descriptions column={1} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Nguồn dữ liệu">Local</Descriptions.Item>
            </Descriptions>
          ) : null}
          <Form form={form} layout="vertical">
            <Form.Item
              name="code"
              label="Mã chức danh"
              rules={[{ required: true, message: "Nhập mã chức danh" }]}
            >
              <Input placeholder="VD: POS_TGD hoặc 0001" />
            </Form.Item>
            <Form.Item
              name="name"
              label="Tên chức danh"
              rules={[{ required: true, message: "Nhập tên chức danh" }]}
            >
              <Input placeholder="VD: Tổng giám đốc" />
            </Form.Item>
            <Form.Item name="description" label="Mô tả">
              <Input.TextArea rows={3} placeholder="Ghi chú nội bộ (nếu có)" />
            </Form.Item>
            <Form.Item
              name="status"
              label="Trạng thái local"
              rules={[{ required: true, message: "Chọn trạng thái" }]}
            >
              <Select options={statusOptions} />
            </Form.Item>
          </Form>
        </>
      </Modal>

      <Modal
        title={viewing ? `Chi tiết chức danh - ${viewing.name}` : ""}
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={null}
        width={520}
      >
        {viewing && (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="Mã chức danh">
              <code className="code-primary">{viewing.code}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Tên chức danh">{viewing.name}</Descriptions.Item>
            <Descriptions.Item label="RowId Bravo" span={2}>
              {viewing.bravoRowId || <span style={{ color: "#94a3b8" }}>—</span>}
            </Descriptions.Item>
            <Descriptions.Item label="Số nhân viên">{viewing._count?.Users ?? 0}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái">{renderStatus(viewing.status)}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default PositionListPage;
