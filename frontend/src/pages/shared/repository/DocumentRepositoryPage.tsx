import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FileProtectOutlined,
  PlusOutlined,
  InboxOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import repositoryFileService, {
  RepositoryFile,
} from "@/services/repositoryFileService";
import userService, { BackendUser } from "@/services/userService";
import { useAuthStore } from "@/store/authStore";
import { useSearchParams } from "react-router-dom";

const formatSize = (bytes: number) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

const DocumentRepositoryPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();
  const [files, setFiles] = useState<RepositoryFile[]>([]);
  const [metadata, setMetadata] = useState({
    page: Number(searchParams.get("page") || 1),
    limit: Number(searchParams.get("limit") || 10),
    total: 0,
  });
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailFile, setDetailFile] = useState<RepositoryFile | null>(null);
  const [editingFile, setEditingFile] = useState<RepositoryFile | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [keyword, setKeyword] = useState(searchParams.get("q") ?? "");
  const [visibilityFilter, setVisibilityFilter] = useState<
    "all" | "public" | "private" | "mine"
  >((searchParams.get("visibility") as any) || "all");

  const visibility = Form.useWatch("visibility", form) ?? "public";

  const updateUrl = (next: {
    page?: number;
    limit?: number;
    keyword?: string;
    visibility?: "all" | "public" | "private" | "mine";
  }) => {
    const page = next.page ?? metadata.page;
    const limit = next.limit ?? metadata.limit;
    const q = next.keyword ?? keyword;
    const visibility = next.visibility ?? visibilityFilter;
    const params = new URLSearchParams();
    if (page > 1) params.set("page", String(page));
    if (limit !== 10) params.set("limit", String(limit));
    if (q.trim()) params.set("q", q.trim());
    if (visibility !== "all") params.set("visibility", visibility);
    setSearchParams(params, { replace: true });
  };

  const loadFiles = async (
    searchKeyword = keyword,
    page = metadata.page,
    limit = metadata.limit,
    visibility = visibilityFilter,
  ) => {
    setLoading(true);
    try {
      const res = await repositoryFileService.getFiles({
        keyword: searchKeyword.trim() || undefined,
        visibility,
        page,
        limit,
      });
      setFiles(res.data ?? []);
      setMetadata({
        page: res.metadata?.page ?? page,
        limit: res.metadata?.limit ?? limit,
        total: res.metadata?.total ?? 0,
      });
    } catch (error: any) {
      messageApi.error(
        error?.response?.data?.message ?? "Không tải được kho văn bản",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const page = Number(searchParams.get("page") || 1);
    const limit = Number(searchParams.get("limit") || 10);
    const q = searchParams.get("q") ?? "";
    const visibility =
      (searchParams.get("visibility") as "all" | "public" | "private" | "mine") ||
      "all";
    setKeyword(q);
    setVisibilityFilter(visibility);
    setMetadata((prev) => ({ ...prev, page, limit }));
    loadFiles(q, page, limit, visibility);
  }, [searchParams]);

  useEffect(() => {
    userService
      .getUsers({ limit: 1000 })
      .then((res) => setUsers(res.data.filter((u) => u.status === "active")))
      .catch(() => setUsers([]));
  }, []);

  const userOptions = useMemo(
    () =>
      users
        .filter((u) => u.id !== Number(currentUser?.id))
        .map((u) => ({
          value: u.id,
          label: `${u.fullName} (${u.username})`,
        })),
    [users, currentUser?.id],
  );

  const handleUpload = async () => {
    const values = await form.validateFields();
    if (editingFile) {
      setUploading(true);
      try {
        await repositoryFileService.updateFile(editingFile.id, {
          title: values.title,
          description: values.description,
          visibility: values.visibility,
          viewerUserIds:
            values.visibility === "private" ? values.viewerUserIds : [],
        });
        messageApi.success("Đã cập nhật file");
        closeModal();
        await loadFiles();
      } catch (error: any) {
        messageApi.error(
          error?.response?.data?.message ?? "Cập nhật file thất bại",
        );
      } finally {
        setUploading(false);
      }
      return;
    }

    if (selectedFiles.length === 0) {
      messageApi.warning("Vui lòng chọn ít nhất một file cần upload");
      return;
    }
    setUploading(true);
    try {
      for (const file of selectedFiles) {
        await repositoryFileService.uploadFile({
          file,
          title:
            selectedFiles.length === 1
              ? values.title
              : `${values.title} - ${file.name.replace(/\.[^.]+$/, "")}`,
          description: values.description,
          visibility: values.visibility,
          viewerUserIds:
            values.visibility === "private" ? values.viewerUserIds : [],
        });
      }
      messageApi.success(
        `Đã upload ${selectedFiles.length} file vào kho văn bản`,
      );
      closeModal();
      await loadFiles();
    } catch (error: any) {
      messageApi.error(
        error?.response?.data?.message ?? "Upload file thất bại",
      );
    } finally {
      setUploading(false);
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingFile(null);
    setSelectedFiles([]);
    form.resetFields();
  };

  const openEditModal = (file: RepositoryFile) => {
    setEditingFile(file);
    setSelectedFiles([]);
    form.setFieldsValue({
      title: file.title,
      description: file.description,
      visibility: file.visibility,
      viewerUserIds: file.Viewers?.map((viewer) => viewer.User.id) ?? [],
    });
    setModalOpen(true);
  };

  const handleDownload = async (file: RepositoryFile) => {
    try {
      await repositoryFileService.downloadFile(file);
    } catch (error: any) {
      let msg =
        error?.message ??
        error?.response?.data?.message ??
        "Không tải được file";
      const data = error?.response?.data;
      if (data instanceof Blob) {
        const text = await data.text().catch(() => "");
        if (text) {
          try {
            msg = JSON.parse(text)?.message ?? text;
          } catch {
            msg = text;
          }
        }
      }
      messageApi.error(msg);
    }
  };

  const openDetailModal = async (file: RepositoryFile) => {
    try {
      const detail = await repositoryFileService.getFile(file.id);
      setDetailFile(detail);
      setDetailOpen(true);
    } catch (error: any) {
      messageApi.error(error?.response?.data?.message ?? "Không tải được chi tiết file");
    }
  };

  const columns: ColumnsType<RepositoryFile> = [
    {
      title: "Tên file",
      dataIndex: "title",
      render: (_, record) => (
        <div>
          <button
            type="button"
            onClick={() => openDetailModal(record)}
            style={{
              border: 0,
              padding: 0,
              background: "transparent",
              fontWeight: 700,
              color: "#0f172a",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            {record.title}
          </button>
          <div style={{ color: "#64748b", fontSize: 12 }}>
            {record.originalName}
          </div>
        </div>
      ),
    },
    {
      title: "Chế độ",
      dataIndex: "visibility",
      width: 130,
      render: (value) =>
        value === "public" ? (
          <Tag color="green">Public</Tag>
        ) : (
          <Tag color="purple">Private</Tag>
        ),
    },
    {
      title: "Người upload",
      width: 180,
      render: (_, record) => record.Uploader?.fullName ?? "—",
    },
    {
      title: "Dung lượng",
      dataIndex: "fileSize",
      width: 120,
      render: formatSize,
    },
    {
      title: "Ngày upload",
      dataIndex: "createdAt",
      width: 160,
      render: (value) => dayjs(value).format("DD/MM/YYYY HH:mm"),
    },
    {
      title: "Thao tác",
      width: 96,
      align: "center",
      render: (_, record) => (
        <Space size={10}>
          <Button
            type="text"
            icon={<DownloadOutlined />}
            title="Tải về"
            onClick={() => handleDownload(record)}
            style={{ color: "#0f172a" }}
            size="small"
          />
          {record.uploadedBy === Number(currentUser?.id) && (
            <Button
              type="text"
              icon={<EditOutlined />}
              title="Chỉnh sửa"
              onClick={() => openEditModal(record)}
              style={{ color: "#0f172a" }}
              size="small"
            />
          )}
          {record.uploadedBy === Number(currentUser?.id) && (
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              title="Xóa"
              onClick={() => {
                Modal.confirm({
                  title: "Xóa file khỏi kho văn bản?",
                  content: record.title,
                  okText: "Xóa",
                  cancelText: "Hủy",
                  okButtonProps: { danger: true },
                  onOk: async () => {
                    await repositoryFileService.deleteFile(record.id);
                    messageApi.success("Đã xóa file");
                    await loadFiles();
                  },
                });
              }}
              size="small"
            />
          )}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 24 }}>
      {contextHolder}
      <Card
        title={
          <Space>
            <FileProtectOutlined />
            <span>Kho văn bản</span>
          </Space>
        }
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setEditingFile(null);
              setSelectedFiles([]);
              form.resetFields();
              setModalOpen(true);
            }}
          >
            Upload file
          </Button>
        }
      >
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <Input
            prefix={<SearchOutlined style={{ color: "#64748b" }} />}
            placeholder="Tìm theo tên, mã PB..."
            allowClear
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={(e) =>
              updateUrl({ keyword: e.currentTarget.value, page: 1 })
            }
            onClear={() => {
              setKeyword("");
              updateUrl({ keyword: "", page: 1 });
            }}
            style={{ width: 360, maxWidth: "100%", height: 44, borderRadius: 10 }}
          />
          <Select
            value={visibilityFilter}
            onChange={(value) => updateUrl({ visibility: value, page: 1 })}
            style={{ width: 180 }}
            options={[
              { value: "all", label: "Tất cả" },
              { value: "public", label: "Public" },
              { value: "private", label: "Private" },
              { value: "mine", label: "File của tôi" },
            ]}
          />
        </div>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={files}
          loading={loading}
          pagination={{
            current: metadata.page,
            pageSize: metadata.limit,
            total: metadata.total,
            showSizeChanger: true,
            pageSizeOptions: ["10", "20", "50", "100"],
            showTotal: (total, range) =>
              `${range[0]}-${range[1]} / ${total} file`,
            onChange: (page, pageSize) =>
              updateUrl({ page, limit: pageSize }),
          }}
        />
      </Card>

      <Modal
        title={
          editingFile
            ? "Chỉnh sửa file kho văn bản"
            : "Upload file vào kho văn bản"
        }
        open={modalOpen}
        onCancel={closeModal}
        onOk={handleUpload}
        okText={editingFile ? "Lưu" : "Upload"}
        confirmLoading={uploading}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ visibility: "public" }}
        >
          <Form.Item
            name="title"
            label="Tên hiển thị"
            rules={[{ required: true, message: "Nhập tên hiển thị" }]}
          >
            <Input placeholder="Ví dụ: Quy chế nội bộ 2026" />
          </Form.Item>
          <Form.Item name="description" label="Mô tả">
            <Input.TextArea rows={3} placeholder="Ghi chú ngắn về file" />
          </Form.Item>
          <Form.Item
            name="visibility"
            label="Chế độ"
            rules={[{ required: true }]}
          >
            <Radio.Group>
              <Radio value="public">Public - mọi người đều xem được</Radio>
              <Radio value="private">
                Private - chỉ người được chọn xem được
              </Radio>
            </Radio.Group>
          </Form.Item>
          {visibility === "private" && (
            <Form.Item
              name="viewerUserIds"
              label="Người được xem"
              rules={[
                { required: true, message: "Chọn ít nhất một người được xem" },
              ]}
            >
              <Select
                mode="multiple"
                showSearch
                optionFilterProp="label"
                placeholder="Chọn người được xem file"
                options={userOptions}
              />
            </Form.Item>
          )}
          {!editingFile && (
            <Form.Item label="File">
              <Upload.Dragger
                multiple
                fileList={selectedFiles.map((file) => ({
                  uid: `${file.name}-${file.lastModified}`,
                  name: file.name,
                  status: "done" as const,
                  size: file.size,
                  type: file.type,
                }))}
                beforeUpload={(file, batch) => {
                  setSelectedFiles((prev) => {
                    const next = [...prev];
                    for (const item of batch as File[]) {
                      if (
                        !next.some(
                          (existing) =>
                            existing.name === item.name &&
                            existing.size === item.size &&
                            existing.lastModified === item.lastModified,
                        )
                      ) {
                        next.push(item);
                      }
                    }
                    return next;
                  });
                  if (!form.getFieldValue("title")) {
                    form.setFieldValue(
                      "title",
                      file.name.replace(/\.[^.]+$/, ""),
                    );
                  }
                  return false;
                }}
                onRemove={(file) => {
                  setSelectedFiles((prev) =>
                    prev.filter(
                      (item) =>
                        `${item.name}-${item.lastModified}` !== file.uid,
                    ),
                  );
                }}
              >
                <p className="ant-upload-drag-icon">
                  <InboxOutlined />
                </p>
                <p className="ant-upload-text">
                  Kéo thả file vào đây hoặc bấm để chọn
                </p>
                <p className="ant-upload-hint">
                  Có thể chọn nhiều file cùng lúc
                </p>
              </Upload.Dragger>
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal
        title="Chi tiết file kho văn bản"
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={
          detailFile
            ? [
                <Button key="download" type="primary" icon={<DownloadOutlined />} onClick={() => handleDownload(detailFile)}>
                  Tải về
                </Button>,
                <Button key="close" onClick={() => setDetailOpen(false)}>
                  Đóng
                </Button>,
              ]
            : null
        }
      >
        {detailFile && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Tên hiển thị">
              {detailFile.title}
            </Descriptions.Item>
            <Descriptions.Item label="Tên file gốc">
              {detailFile.originalName}
            </Descriptions.Item>
            <Descriptions.Item label="Mô tả">
              {detailFile.description || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Chế độ">
              {detailFile.visibility === "public" ? (
                <Tag color="green">Public</Tag>
              ) : detailFile.visibility === "private" ? (
                <Tag color="purple">Private</Tag>
              ) : (
                "—"
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Người upload">
              {detailFile.Uploader?.fullName ?? "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Dung lượng">
              {formatSize(detailFile.fileSize)}
            </Descriptions.Item>
            <Descriptions.Item label="Ngày upload">
              {detailFile.createdAt
                ? dayjs(detailFile.createdAt).format("DD/MM/YYYY HH:mm")
                : "—"}
            </Descriptions.Item>
            {detailFile.visibility === "private" && (
              <Descriptions.Item label="Người được xem">
                {detailFile.Viewers?.length ? (
                  <Space wrap>
                    {detailFile.Viewers.map((viewer) => (
                      <Tag key={viewer.User.id}>{viewer.User.fullName}</Tag>
                    ))}
                  </Space>
                ) : (
                  "Chỉ người upload"
                )}
              </Descriptions.Item>
            )}
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};

export default DocumentRepositoryPage;
