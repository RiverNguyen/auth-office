import React, { useCallback, useEffect, useState } from "react";
import { Breadcrumb, Button, Card, Dropdown, Empty, Input, Modal, Select, Space, Table, Tag, Upload, message } from "antd";
import type { MenuProps, TableColumnsType } from "antd";
import {
  DeleteOutlined,
  DownloadOutlined,
  DragOutlined,
  EditOutlined,
  EyeOutlined,
  FolderAddOutlined,
  MoreOutlined,
  ReloadOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import hrFileService, { type HrFileNode, type HrFolderListing } from "@/services/hrFileService";
import userService from "@/services/userService";
import { FileIcon, errorText, formatSize } from "../files/fileVisuals";

type EmployeeOption = { value: string; label: string };
type NameDialog = { mode: "create" } | { mode: "rename"; node: HrFileNode };

/**
 * Hồ sơ nhân sự. Nhân viên: xem/tải file, tạo thư mục con và sắp xếp file trong hồ sơ của mình.
 * HR (HR_FILES_MANAGE): chọn nhân viên bất kỳ, thêm upload/đổi tên/ẩn file.
 */
const HrFilesPage: React.FC = () => {
  const [employee, setEmployee] = useState<string | undefined>();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [data, setData] = useState<HrFolderListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [employeeOptions, setEmployeeOptions] = useState<EmployeeOption[]>([]);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [nameValue, setNameValue] = useState("");
  const [moving, setMoving] = useState<HrFileNode | null>(null);
  const [moveTarget, setMoveTarget] = useState<string>("");
  const [folderOptions, setFolderOptions] = useState<{ value: string; label: string }[]>([]);
  const canManage = !!data?.canManage;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await hrFileService.list(employee, folderId));
    } catch (error) {
      message.error(errorText(error, "Không tải được hồ sơ"));
    } finally {
      setLoading(false);
    }
  }, [employee, folderId]);

  useEffect(() => {
    void load();
  }, [load]);

  // HR: gợi ý sẵn nhân viên đã có hồ sơ
  useEffect(() => {
    if (!canManage || employeeOptions.length) return;
    hrFileService
      .employees()
      .then((rows) =>
        setEmployeeOptions(rows.map((r) => ({ value: r.username, label: `${r.fullName ?? r.username} (${r.username})` }))),
      )
      .catch(() => undefined);
  }, [canManage, employeeOptions.length]);

  const searchEmployees = async (search: string) => {
    if (!search.trim()) return;
    try {
      const { data: users } = await userService.getUsers({ search, limit: 20 });
      setEmployeeOptions(
        users.map((u) => ({ value: u.username, label: `${u.fullName || u.username} (${u.username})` })),
      );
    } catch {
      /* giữ danh sách cũ */
    }
  };

  const changeEmployee = (value?: string) => {
    setEmployee(value);
    setFolderId(null);
  };

  const run = async (action: () => Promise<unknown>, ok: string) => {
    try {
      await action();
      message.success(ok);
      await load();
      return true;
    } catch (error) {
      message.error(errorText(error, "Thao tác thất bại"));
      return false;
    }
  };

  const openFile = async (node: HrFileNode, inline: boolean) => {
    try {
      window.open(await hrFileService.downloadUrl(node.id, inline), "_blank", "noopener");
    } catch (error) {
      message.error(errorText(error, "Không tải được file"));
    }
  };

  const submitName = async () => {
    if (!nameDialog || !nameValue.trim()) return;
    const done =
      nameDialog.mode === "create"
        ? await run(() => hrFileService.createFolder(employee, folderId, nameValue.trim()), "Đã tạo thư mục")
        : await run(() => hrFileService.update(nameDialog.node.id, { name: nameValue.trim() }), "Đã đổi tên");
    if (done) setNameDialog(null);
  };

  const startMove = async (node: HrFileNode) => {
    try {
      const folders = await hrFileService.folders(employee);
      setFolderOptions([
        { value: "", label: "/ (gốc hồ sơ)" },
        ...folders.filter((f) => f.id !== node.id).map((f) => ({ value: f.id, label: f.path })),
      ]);
      setMoveTarget(node.parentId ?? "");
      setMoving(node);
    } catch (error) {
      message.error(errorText(error, "Không tải được danh sách thư mục"));
    }
  };

  const submitMove = async () => {
    if (!moving) return;
    const done = await run(() => hrFileService.update(moving.id, { parentId: moveTarget || null }), "Đã chuyển");
    if (done) setMoving(null);
  };

  const confirmRemove = (node: HrFileNode) =>
    Modal.confirm({
      title: node.type === "file" ? `Ẩn file "${node.name}"?` : `Xoá thư mục "${node.name}"?`,
      content:
        node.type === "file"
          ? "File sẽ biến mất với cả nhân viên và HR (dữ liệu vẫn được giữ trong kho)."
          : "Chỉ xoá được thư mục trống.",
      okButtonProps: { danger: true },
      onOk: () => run(() => hrFileService.remove(node.id), node.type === "file" ? "Đã ẩn file" : "Đã xoá thư mục"),
    });

  const menuOf = (node: HrFileNode): MenuProps["items"] => {
    const isFile = node.type === "file";
    return [
      ...(isFile
        ? [
            { key: "view", icon: <EyeOutlined />, label: "Xem", onClick: () => openFile(node, true) },
            { key: "download", icon: <DownloadOutlined />, label: "Tải về", onClick: () => openFile(node, false) },
          ]
        : []),
      { key: "move", icon: <DragOutlined />, label: "Chuyển tới…", onClick: () => startMove(node) },
      ...(!isFile || canManage
        ? [
            {
              key: "rename",
              icon: <EditOutlined />,
              label: "Đổi tên",
              onClick: () => {
                setNameValue(node.name);
                setNameDialog({ mode: "rename", node });
              },
            },
          ]
        : []),
      ...(!isFile || canManage
        ? [
            {
              key: "remove",
              icon: <DeleteOutlined />,
              danger: true,
              label: isFile ? "Ẩn file" : "Xoá thư mục",
              onClick: () => confirmRemove(node),
            },
          ]
        : []),
    ];
  };

  const columns: TableColumnsType<HrFileNode> = [
    {
      title: "Tên",
      dataIndex: "name",
      render: (_, node) => (
        <Space>
          <FileIcon node={node} />
          {node.type === "folder" ? (
            <a onClick={() => setFolderId(node.id)}>{node.name}</a>
          ) : (
            <a onClick={() => openFile(node, true)}>{node.name}</a>
          )}
        </Space>
      ),
    },
    {
      title: "Nguồn",
      dataIndex: "source",
      width: 110,
      responsive: ["md"],
      render: (source) =>
        source ? <Tag color={source === "portal" ? "blue" : "green"}>{source === "portal" ? "Portal" : "Office"}</Tag> : null,
    },
    {
      title: "Dung lượng",
      dataIndex: "size",
      width: 120,
      responsive: ["sm"],
      render: (size, node) => (node.type === "file" ? formatSize(size) : ""),
    },
    {
      title: "Ngày tạo",
      dataIndex: "createdAt",
      width: 150,
      responsive: ["md"],
      render: (v) => dayjs(v).format("DD/MM/YYYY HH:mm"),
    },
    {
      key: "actions",
      width: 56,
      render: (_, node) => (
        <Dropdown menu={{ items: menuOf(node) }} trigger={["click"]}>
          <Button type="text" icon={<MoreOutlined />} aria-label={`Thao tác với ${node.name}`} />
        </Dropdown>
      ),
    },
  ];

  const rootLabel = employee ? `Hồ sơ của ${employee}` : "Hồ sơ của tôi";

  return (
    <Card
      title="Hồ sơ nhân sự"
      extra={
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void load()} aria-label="Tải lại" />
          <Button
            icon={<FolderAddOutlined />}
            onClick={() => {
              setNameValue("");
              setNameDialog({ mode: "create" });
            }}
          >
            Tạo thư mục
          </Button>
          {canManage && (
            <Upload
              multiple
              showUploadList={false}
              customRequest={({ file, onSuccess, onError }) =>
                hrFileService
                  .upload(employee, folderId, file as File)
                  .then((r) => {
                    onSuccess?.(r);
                    message.success(`Đã tải lên ${(file as File).name}`);
                    void load();
                  })
                  .catch((error) => {
                    onError?.(error);
                    message.error(errorText(error, "Upload thất bại"));
                  })
              }
            >
              <Button type="primary" icon={<UploadOutlined />}>
                Tải lên
              </Button>
            </Upload>
          )}
        </Space>
      }
    >
      {canManage && (
        <Select
          showSearch
          allowClear
          style={{ width: "100%", maxWidth: 420, marginBottom: 16 }}
          placeholder="Chọn nhân viên (bỏ trống = hồ sơ của tôi)"
          value={employee}
          options={employeeOptions}
          filterOption={false}
          onSearch={searchEmployees}
          onChange={changeEmployee}
        />
      )}

      <Breadcrumb
        style={{ marginBottom: 12 }}
        items={[
          { title: <a onClick={() => setFolderId(null)}>{rootLabel}</a> },
          ...(data?.breadcrumb ?? []).map((b) => ({ title: <a onClick={() => setFolderId(b.id)}>{b.name}</a> })),
        ]}
      />

      <Table
        rowKey="id"
        size="middle"
        loading={loading}
        columns={columns}
        dataSource={data?.items ?? []}
        pagination={false}
        locale={{ emptyText: <Empty description="Chưa có tài liệu" /> }}
        scroll={{ x: "max-content" }}
      />

      <Modal
        open={!!nameDialog}
        title={nameDialog?.mode === "create" ? "Tạo thư mục" : "Đổi tên"}
        onOk={submitName}
        onCancel={() => setNameDialog(null)}
        okText="Lưu"
        destroyOnClose
      >
        <Input
          autoFocus
          aria-label="Tên"
          value={nameValue}
          maxLength={255}
          onChange={(e) => setNameValue(e.target.value)}
          onPressEnter={submitName}
        />
      </Modal>

      <Modal
        open={!!moving}
        title={`Chuyển "${moving?.name ?? ""}" tới`}
        onOk={submitMove}
        onCancel={() => setMoving(null)}
        okText="Chuyển"
        destroyOnClose
      >
        <Select
          style={{ width: "100%" }}
          aria-label="Thư mục đích"
          value={moveTarget}
          options={folderOptions}
          onChange={setMoveTarget}
          showSearch
          optionFilterProp="label"
        />
      </Modal>
    </Card>
  );
};

export default HrFilesPage;
