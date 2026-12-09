import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Modal, Select, Space, Table, Tag, Tooltip, Typography, message } from "antd";
import type { TableColumnsType } from "antd";
import { DeleteOutlined, FolderAddOutlined, InboxOutlined, UploadOutlined } from "@ant-design/icons";
import hrFileService from "@/services/hrFileService";
import { FileIcon, errorText, formatSize } from "./fileVisuals";
import { batchFromEntries, batchFromFiles, entriesFromDrop, runPool, type UploadItem } from "./folderUpload";
import { cleanFolder, duplicateKeys, matchBulk, targetOf, type BulkEmployee, type BulkRow } from "./bulkMatch";
import { getUnsafeUploadFilenameError } from "@/utils/allowedFileExtensions";

type Status = { state: "uploading" | "done" | "error"; error?: string };

const label = (e: BulkEmployee) => (e.fullName ? `${e.fullName} (${e.username})` : e.username);

/** HR upload nhiều file một lần, tự gắn từng file vào hồ sơ nhân viên theo tên thư mục / tên file. */
const BulkHrUploadModal: React.FC<{ open: boolean; onClose: () => void; onDone: () => void }> = ({
  open,
  onClose,
  onDone,
}) => {
  const [messageApi, ctx] = message.useMessage();
  const [employees, setEmployees] = useState<BulkEmployee[]>([]);
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  /** Đích ("user|thư mục") → tên file đang có trong hồ sơ, để báo trùng trước khi upload. */
  const [existing, setExisting] = useState<Map<string, string[]>>(new Map());
  const [allowDup, setAllowDup] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStatus({});
    setExisting(new Map());
    setAllowDup(false);
    hrFileService
      .employees()
      .then(setEmployees)
      .catch((e) => messageApi.error(errorText(e, "Không tải được danh sách nhân viên")));
  }, [open, messageApi]);

  // Danh sách nhân viên về sau khi đã thả file: gắn lại các file chưa gắn
  useEffect(() => {
    if (!employees.length) return;
    setRows((prev) =>
      prev.map((r) => (r.employee ? r : { ...matchBulk([{ file: r.file, path: r.path }], employees)[0], key: r.key })),
    );
  }, [employees]);

  // Tải tên file đang có ở các đích chưa biết (debounce vì ô thư mục con sửa được)
  const targets = useMemo(
    () => [...new Set(rows.filter((r) => r.employee).map(targetOf))].filter((t) => !existing.has(t)).sort().join("\n"),
    [rows, existing],
  );
  useEffect(() => {
    if (!targets) return;
    const timer = setTimeout(async () => {
      const found = new Map<string, string[]>();
      const byEmp = new Map<string, string[]>();
      for (const t of targets.split("\n")) {
        const [emp, folder] = [t.slice(0, t.indexOf("|")), t.slice(t.indexOf("|") + 1)];
        byEmp.set(emp, [...(byEmp.get(emp) ?? []), folder]);
      }
      await runPool([...byEmp], 3, async ([emp, folders]) => {
        try {
          const ids = new Map((await hrFileService.folders(emp)).map((f) => [f.path.replace(/^\/+/, ""), f.id]));
          for (const folder of folders) {
            const id = folder ? ids.get(folder) : null;
            // Thư mục chưa có → chắc chắn chưa có file trùng
            const items = id === undefined ? [] : (await hrFileService.list(emp, id)).items;
            found.set(`${emp}|${folder}`, items.filter((n) => n.type === "file").map((n) => n.name));
          }
        } catch {
          // Không kiểm tra được thì coi như không trùng; backend vẫn tự đổi tên nên không mất file
          for (const folder of folders) found.set(`${emp}|${folder}`, []);
        }
      });
      setExisting((prev) => new Map([...prev, ...found]));
    }, 400);
    return () => clearTimeout(timer);
  }, [targets]);

  // React chưa có kiểu cho webkitdirectory nên gắn thuộc tính trực tiếp
  useEffect(() => folderInput.current?.setAttribute("webkitdirectory", ""), [open]);

  const add = (items: UploadItem[]) => {
    const safe: UploadItem[] = [];
    const rejected: string[] = [];
    let firstErr = "";
    for (const item of items) {
      const err = getUnsafeUploadFilenameError(item.file.name);
      if (err) {
        rejected.push(item.file.name);
        if (!firstErr) firstErr = err;
      } else {
        safe.push(item);
      }
    }
    if (rejected.length) {
      messageApi.error(
        rejected.length === 1
          ? `Đã bỏ qua "${rejected[0]}": ${firstErr}`
          : `Đã bỏ qua ${rejected.length} file không hợp lệ (${firstErr})`,
      );
    }
    if (!safe.length) return;
    setRows((prev) => {
      const seen = new Set(prev.map((r) => r.path));
      const fresh = matchBulk(safe.filter((i) => !seen.has(i.path)), employees);
      return [...prev, ...fresh.map((r) => ({ ...r, key: `${prev.length}:${r.key}` }))];
    });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (busy) return;
    const entries = entriesFromDrop(e.dataTransfer);
    if (!entries) return add(batchFromFiles(Array.from(e.dataTransfer.files)).files);
    batchFromEntries(entries)
      .then((b) => add(b.files))
      .catch((err) => messageApi.error(errorText(err, "Không đọc được thư mục kéo vào")));
  };

  const patch = (key: string, p: Partial<BulkRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const doneKeys = useMemo(
    () => new Set(Object.entries(status).filter(([, s]) => s.state === "done").map(([k]) => k)),
    [status],
  );
  const dups = useMemo(() => duplicateKeys(rows, existing, doneKeys), [rows, existing, doneKeys]);
  const checking = targets !== "";
  const pending = rows.filter((r) => r.employee && !doneKeys.has(r.key) && (allowDup || !dups.has(r.key)));
  const unmatched = rows.filter((r) => !r.employee).length;
  const done = rows.filter((r) => status[r.key]?.state === "done").length;
  const failed = rows.filter((r) => status[r.key]?.state === "error").length;

  const upload = async () => {
    setBusy(true);
    const set = (keys: string[], s: Status) =>
      setStatus((prev) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, s])) }));
    const todo = pending.map((r) => ({ ...r, folder: cleanFolder(r.folder) }));
    set(todo.map((r) => r.key), { state: "uploading" });

    // Tạo trước thư mục con (tuần tự, cha trước con) để các upload song song không tạo trùng
    const folderId = new Map<string, string | null>(); // "user|A/B" → id
    for (const emp of [...new Set(todo.filter((r) => r.folder).map((r) => r.employee!))]) {
      try {
        for (const f of await hrFileService.folders(emp)) folderId.set(`${emp}|${f.path.replace(/^\/+/, "")}`, f.id);
        const paths = [...new Set(todo.filter((r) => r.employee === emp && r.folder).map((r) => r.folder))];
        for (const path of paths) {
          let parent: string | null = null;
          let sofar = "";
          for (const name of path.split("/")) {
            sofar = sofar ? `${sofar}/${name}` : name;
            const key = `${emp}|${sofar}`;
            if (!folderId.has(key)) folderId.set(key, (await hrFileService.createFolder(emp, parent, name)).id);
            parent = folderId.get(key)!;
          }
        }
      } catch (e) {
        const keys = todo.filter((r) => r.employee === emp && r.folder).map((r) => r.key);
        set(keys, { state: "error", error: errorText(e, "Không tạo được thư mục") });
      }
    }

    await runPool(
      todo.filter((r) => !r.folder || folderId.has(`${r.employee}|${r.folder}`)),
      3,
      async (r) => {
        try {
          await hrFileService.upload(r.employee!, r.folder ? folderId.get(`${r.employee}|${r.folder}`)! : null, r.file);
          set([r.key], { state: "done" });
        } catch (e) {
          set([r.key], { state: "error", error: errorText(e, "Upload lỗi") });
        }
      },
    );
    setBusy(false);
    setExisting(new Map()); // hồ sơ đã đổi: lần thả file sau kiểm tra trùng lại
    onDone();
  };

  const options = useMemo(() => employees.map((e) => ({ value: e.username, label: label(e) })), [employees]);

  const columns: TableColumnsType<BulkRow> = [
    {
      title: "File",
      dataIndex: "path",
      ellipsis: true,
      render: (path: string, r) => (
        <Space size={8}>
          <FileIcon node={{ type: "file", name: r.file.name }} />
          <Tooltip title={path}>
            <span>{r.file.name}</span>
          </Tooltip>
          <Typography.Text type="secondary">{formatSize(r.file.size)}</Typography.Text>
        </Space>
      ),
    },
    {
      title: "Nhân viên",
      dataIndex: "employee",
      width: 280,
      render: (v: string | null, r) => (
        <Select
          showSearch
          allowClear
          size="small"
          style={{ width: "100%" }}
          placeholder="Chọn nhân viên…"
          status={v ? undefined : "warning"}
          value={v ?? undefined}
          options={options}
          optionFilterProp="label"
          disabled={busy || status[r.key]?.state === "done"}
          onChange={(u) => patch(r.key, { employee: u ?? null, matchedBy: null })}
        />
      ),
    },
    {
      title: "Thư mục con",
      dataIndex: "folder",
      width: 180,
      render: (v: string, r) => (
        <Input
          size="small"
          placeholder="(gốc hồ sơ)"
          value={v}
          disabled={busy || status[r.key]?.state === "done"}
          onChange={(e) => patch(r.key, { folder: e.target.value })}
        />
      ),
    },
    {
      title: "Trạng thái",
      width: 120,
      render: (_, r) => {
        const s = status[r.key];
        if (s?.state === "done") return <Tag color="success">Đã tải lên</Tag>;
        if (s?.state === "uploading") return <Tag color="processing">Đang tải…</Tag>;
        if (s?.state === "error")
          return (
            <Tooltip title={s.error}>
              <Tag color="error">Lỗi</Tag>
            </Tooltip>
          );
        if (dups.has(r.key))
          return (
            <Tooltip title={allowDup ? "Sẽ tạo bản sao (tên thêm số)" : "Đã có file cùng tên ở đích, sẽ bỏ qua"}>
              <Tag color={allowDup ? "orange" : "default"}>Đã có</Tag>
            </Tooltip>
          );
        if (!r.employee)
          return (
            <Tooltip title={r.note}>
              <Tag color="warning">{r.note ? "Trùng tên" : "Chưa gắn"}</Tag>
            </Tooltip>
          );
        return <Tag>{r.matchedBy === "folder" ? "Theo thư mục" : r.matchedBy === "name" ? "Theo tên file" : "Chọn tay"}</Tag>;
      },
    },
    {
      width: 44,
      render: (_, r) => (
        <Button
          type="text"
          size="small"
          aria-label="Bỏ file"
          icon={<DeleteOutlined />}
          disabled={busy}
          onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
        />
      ),
    },
  ];

  return (
    <Modal
      title="Upload hồ sơ hàng loạt"
      open={open}
      width={1000}
      onCancel={busy ? undefined : onClose}
      closable={!busy}
      maskClosable={false}
      footer={
        <Space>
          <Button onClick={onClose} disabled={busy}>
            Đóng
          </Button>
          <Button
            type="primary"
            icon={<UploadOutlined />}
            loading={busy || checking}
            disabled={!pending.length}
            onClick={upload}
          >
            {failed ? `Thử lại / upload ${pending.length} file` : `Upload ${pending.length} file`}
          </Button>
        </Space>
      }
    >
      {ctx}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          add(batchFromFiles(Array.from(e.target.files ?? [])).files);
          e.target.value = "";
        }}
      />
      <input
        ref={folderInput}
        type="file"
        hidden
        onChange={(e) => {
          add(batchFromFiles(Array.from(e.target.files ?? [])).files);
          e.target.value = "";
        }}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        style={{
          border: `1px dashed ${over ? "#7c3aed" : "#d9d9d9"}`,
          background: over ? "#f5f3ff" : "#fafafa",
          borderRadius: 8,
          padding: 16,
          textAlign: "center",
          marginBottom: 12,
        }}
      >
        <InboxOutlined style={{ fontSize: 28, color: "#7c3aed" }} />
        <div style={{ margin: "6px 0 10px" }}>Kéo thả file hoặc thư mục vào đây</div>
        <Space>
          <Button icon={<UploadOutlined />} disabled={busy} onClick={() => fileInput.current?.click()}>
            Chọn file
          </Button>
          <Button icon={<FolderAddOutlined />} disabled={busy} onClick={() => folderInput.current?.click()}>
            Chọn thư mục
          </Button>
        </Space>
        <Typography.Paragraph type="secondary" style={{ margin: "10px 0 0", fontSize: 12 }}>
          Tự gắn nhân viên theo <b>thư mục</b> (vd <code>Đinh Huy Tuân/CCCD/mat-truoc.jpg</code>,{" "}
          <code>tuandh/hop-dong.pdf</code>) hoặc <b>tên file</b> có họ tên / username / mã NV (vd{" "}
          <code>CCCD - Đinh Huy Tuân.pdf</code>, <code>tuandh_cccd.pdf</code>). Họ tên không phân biệt dấu; trùng họ
          tên thì chọn tay. Thư mục bên dưới được tạo thành thư mục con trong hồ sơ.
        </Typography.Paragraph>
      </div>

      {rows.length > 0 && (
        <>
          <Space style={{ marginBottom: 8 }} wrap>
            <span>{rows.length} file</span>
            <Tag color="success">{rows.length - unmatched} đã gắn</Tag>
            {unmatched > 0 && <Tag color="warning">{unmatched} chưa gắn (sẽ bỏ qua)</Tag>}
            {done > 0 && <Tag color="success">{done} đã tải lên</Tag>}
            {failed > 0 && <Tag color="error">{failed} lỗi</Tag>}
            {dups.size > 0 && (
              <Checkbox checked={allowDup} disabled={busy} onChange={(e) => setAllowDup(e.target.checked)}>
                {dups.size} file đã có trong hồ sơ — vẫn upload (tạo bản sao)
              </Checkbox>
            )}
            {unmatched > 0 && !busy && (
              <Button size="small" type="link" onClick={() => setRows((prev) => prev.filter((r) => r.employee))}>
                Bỏ file chưa gắn
              </Button>
            )}
          </Space>
          {!employees.length && (
            <Alert type="warning" showIcon style={{ marginBottom: 8 }} message="Chưa có danh sách nhân viên để gắn tự động" />
          )}
          <Table
            size="small"
            rowKey="key"
            columns={columns}
            dataSource={rows}
            pagination={rows.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
            scroll={{ y: 420 }}
          />
        </>
      )}
    </Modal>
  );
};

export default BulkHrUploadModal;
