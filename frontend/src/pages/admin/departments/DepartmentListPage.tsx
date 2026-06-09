import React, { useEffect, useMemo, useState } from "react";
import {
  Table,
  Button,
  Input,
  Modal,
  Form,
  Select,
  Tag,
  Space,
  message,
  Tabs,
  Descriptions,
  Spin,
  Row,
  Col,
  Tooltip,
} from "antd";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  ApartmentOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import departmentService from "../../../services/departmentService";
import type {
  Department,
  DepartmentPayload,
} from "../../../services/departmentService";
import departmentGroupService from "../../../services/departmentGroupService";
import type { DepartmentGroup } from "../../../services/departmentGroupService";
import userService from "../../../services/userService";
import DepartmentBravoOrgPage from "./DepartmentBravoOrgPage";
import DepartmentBravoTreeTab from "./DepartmentBravoTreeTab";
import { useSearchParams } from "react-router-dom";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { showErrorNotification } from "../../../utils/notificationUtils";

const DepartmentListPage: React.FC = () => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const [searchParams, setSearchParams] = useSearchParams();

  // URL state
  const rawTab = searchParams.get("tab") || "tree";
  const tab = rawTab === "domains" ? "tree" : rawTab;
  const search = searchParams.get("q") || "";
  const page = Number(searchParams.get("p")) || 1;
  const pageSize = Number(searchParams.get("ps")) || 20;

  const [open, setOpen] = useState(false);
  const [editing] = useState<Department | null>(null);
  const [form] = Form.useForm();
  const [groupForm] = Form.useForm();
  const [viewing, setViewing] = useState<Department | null>(null);
  const [depts, setDepts] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [userOptions, setUserOptions] = useState<
    { value: number; label: string }[]
  >([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [groupUsersModal, setGroupUsersModal] = useState<{
    open: boolean;
    groupName: string;
    users: any[];
  }>({ open: false, groupName: "", users: [] });
  const [groups, setGroups] = useState<DepartmentGroup[]>([]);
  const [groupOpen] = useState(false);
  const [editingGroup] = useState<DepartmentGroup | null>(null);
  const [searchInput, setSearchInput] = useState(search);
  const [isSearchComposing, setIsSearchComposing] = useState(false);

  const updateParams = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined ||
        (key === "q" && value === "") ||
        (key === "tab" && value === "tree") ||
        (key === "p" && value === 1)
      ) {
        newParams.delete(key);
      } else {
        newParams.set(key, String(value));
      }
    });
    setSearchParams(newParams, { replace: true });
  };

  const fetchUsers = async () => {
    try {
      const res = await userService.getUsers({ page: 1, limit: 500 });
      setUserOptions(res.data.map((u) => ({ value: u.id, label: u.fullName })));
      setAllUsers(res.data);
    } catch {
      // keep silent
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const deptTypeWatch = Form.useWatch("type", form);

  const userRoleCode = (u: any) => String(u?.Role?.code ?? "").toUpperCase();
  const userPosCode = (u: any) => String(u?.Position?.code ?? "").toUpperCase();

  const managerOptionsByDeptType = useMemo(() => {
    const t = String(deptTypeWatch || "department");
    const isEditMode = !!editing;

    const filteredUsers = (allUsers || []).filter((u: any) => {
      const rc = userRoleCode(u);
      const pc = userPosCode(u);
      const isActive = u.status === "active";

      if (isEditMode && editing?.managerId === u.id) return true;

      let eligibleByType = false;
      if (t === "board") {
        eligibleByType =
          rc === "ROLE_DIRECTOR" && ["POS_TGD", "POS_PTGD"].includes(pc);
      } else {
        eligibleByType = rc === "ROLE_DIRECTOR" || rc === "ROLE_MANAGER";
      }

      return isActive && eligibleByType;
    });

    const groups: Record<string, any[]> = {};
    filteredUsers.forEach((u: any) => {
      const posName = u?.Position?.name || "Chưa xác định vị trí";
      const groupKey = posName;
      if (!groups[groupKey]) groups[groupKey] = [];

      const managedNames = (u?.DepartmentManaged ?? [])
        .map((d: any) => d?.name)
        .filter(Boolean);
      const managedLabel =
        managedNames.length > 0 ? ` [${managedNames.join(", ")}]` : "";

      groups[groupKey].push({
        value: u.id,
        label: `${u.fullName}${managedLabel} - ${posName}`,
      });
    });

    return Object.keys(groups)
      .sort()
      .map((key) => ({
        label: key,
        options: groups[key],
      }));
  }, [allUsers, deptTypeWatch, editing]);

  const groupMemberOptions = useMemo(() => {
    const arr = (allUsers || []).filter(
      (u: any) => userRoleCode(u) === "ROLE_EMPLOYEE",
    );
    return arr.map((u: any) => ({ value: u.id, label: u.fullName }));
  }, [allUsers]);

  const parentOptionsByDeptType = useMemo(() => {
    const t = String(deptTypeWatch || "department");
    if (t === "block") {
      return depts
        .filter((d) => d.type === "board" && (!editing || d.id !== editing.id))
        .map((d) => ({ value: d.id, label: d.name }));
    }
    if (t === "department") {
      return depts
        .filter((d) => d.type === "block" && (!editing || d.id !== editing.id))
        .map((d) => ({ value: d.id, label: d.name }));
    }
    return depts
      .filter((d) => d.type === "board" && (!editing || d.id !== editing.id))
      .map((d) => ({ value: d.id, label: d.name }));
  }, [depts, deptTypeWatch, editing]);

  const fetchDepts = async () => {
    try {
      setLoading(true);
      const data = await departmentService.getDepartments();
      setDepts(data);
    } catch {
      showErrorNotification("Không thể tải danh sách phòng ban");
    } finally {
      setLoading(false);
    }
  };

  const fetchGroups = async () => {
    try {
      const data = await departmentGroupService.getGroups();
      setGroups(data);
    } catch {
      showErrorNotification("Không thể tải danh sách nhóm");
    }
  };

  useEffect(() => {
    fetchDepts();
  }, []);
  useEffect(() => {
    fetchGroups();
  }, []);

  const userById = useMemo(() => {
    const m = new Map<number, any>();
    (allUsers || []).forEach((u: any) => {
      if (u?.id) m.set(Number(u.id), u);
    });
    return m;
  }, [allUsers]);

  const groupMemberIdsByDeptId = useMemo(() => {
    const m = new Map<number, Set<number>>();
    (groups || []).forEach((g: any) => {
      const deptId = Number(g?.departmentId);
      if (!deptId) return;
      if (!m.has(deptId)) m.set(deptId, new Set<number>());
      const set = m.get(deptId)!;
      (g?.Members ?? []).forEach((mem: any) => {
        const uid = Number(mem?.userId ?? mem?.User?.id);
        if (uid) set.add(uid);
      });
    });
    return m;
  }, [groups]);

  const directUserIdsByDeptId = useMemo(() => {
    const m = new Map<number, Set<number>>();
    (allUsers || []).forEach((u: any) => {
      const deptId = Number(u?.Department?.id);
      if (!deptId) return;
      const deptType = String(u?.Department?.type ?? "");
      if (deptType === "board" || deptType === "block") return;
      if (!m.has(deptId)) m.set(deptId, new Set<number>());
      m.get(deptId)!.add(Number(u.id));
    });
    return m;
  }, [allUsers]);

  const deptEmployeeUserIds = useMemo(() => {
    const memo = new Map<number, Set<number>>();
    return (deptId: number) => {
      if (memo.has(deptId)) return memo.get(deptId)!;
      const set = new Set<number>();
      (directUserIdsByDeptId.get(deptId) ?? new Set()).forEach((id) =>
        set.add(id),
      );
      (groupMemberIdsByDeptId.get(deptId) ?? new Set()).forEach((id) =>
        set.add(id),
      );
      for (const id of Array.from(set)) {
        const u = userById.get(id);
        if (!u) continue;
        if (u?.status && u.status !== "active") set.delete(id);
      }
      memo.set(deptId, set);
      return set;
    };
  }, [directUserIdsByDeptId, groupMemberIdsByDeptId, userById]);

  const deptEmployeeCount = (deptId: number) =>
    deptEmployeeUserIds(deptId).size;

  const deptChildrenByParentId = useMemo(() => {
    const m = new Map<number, Department[]>();
    (depts || []).forEach((d) => {
      const pid = Number((d as any).parentId ?? 0);
      if (!pid) return;
      if (!m.has(pid)) m.set(pid, []);
      m.get(pid)!.push(d);
    });
    return m;
  }, [depts]);

  const blockEmployeeCount = useMemo(() => {
    const memo = new Map<number, Set<number>>();
    const collectDesc = (id: number): Set<number> => {
      if (memo.has(id)) return memo.get(id)!;
      const kids = deptChildrenByParentId.get(id) ?? [];
      const set = new Set<number>();
      for (const k of kids) {
        const kidType = String((k as any).type ?? "department");
        const kidId = Number((k as any).id);
        if (kidType !== "board" && kidType !== "block") {
          deptEmployeeUserIds(kidId).forEach((uid) => set.add(uid));
        }
        collectDesc(kidId).forEach((uid) => set.add(uid));
      }
      memo.set(id, set);
      return set;
    };
    return (blockId: number) => collectDesc(blockId).size;
  }, [deptChildrenByParentId, deptEmployeeUserIds]);

  const allEmployeeCountMap = useMemo(() => {
    const out: Record<number, number> = {};
    (depts || []).forEach((d) => {
      if (d.type === "block") {
        out[d.id] = blockEmployeeCount(d.id);
      } else {
        out[d.id] = deptEmployeeCount(d.id);
      }
    });
    return out;
  }, [depts, blockEmployeeCount, deptEmployeeCount]);

  const totalEmployeesInOrg = useMemo(() => {
    return (allUsers || []).filter((u: any) => {
      const isActive = String(u?.status ?? "").toLowerCase() === "active";
      const hasDepartment = !!u?.Department?.id;
      return isActive && hasDepartment;
    }).length;
  }, [allUsers]);

  const onSave = () => {
    form.validateFields().then((values) => {
      const dto: DepartmentPayload = {
        name: values.name,
        code: values.code,
        parentId: values.parentId ?? null,
        managerId: values.managerId ?? null,
        description: values.description || undefined,
        type: values.type ?? "department",
        quota: Number(values.quota) || 0,
        sortOrder: Number(values.sortOrder) || 0,
        status: values.isActive ? "active" : "inactive",
      };
      const request = editing
        ? departmentService.updateDepartment(editing.id, dto)
        : departmentService.createDepartment(dto);
      request
        .then(() => {
          message.success(
            editing
              ? "Cập nhật phòng ban thành công!"
              : "Tạo phòng ban thành công!",
          );
          setOpen(false);
          return Promise.all([fetchDepts(), fetchUsers()]);
        })
        .catch((err: any) => {
          const msg = err?.response?.data?.message;
          const text = Array.isArray(msg)
            ? msg.join(", ")
            : msg || "Thao tác thất bại. Vui lòng thử lại!";
          showErrorNotification(text);
        });
    });
  };

  useEffect(() => {
    if (!isSearchComposing) {
      setSearchInput(search);
    }
  }, [search, isSearchComposing]);

  const commitSearch = (value: string) => {
    updateParams({ q: value, p: 1 });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    if (!isSearchComposing) {
      commitSearch(value);
    }
  };

  const handleSearchCompositionStart = () => {
    setIsSearchComposing(true);
  };

  const handleSearchCompositionEnd = (
    e: React.CompositionEvent<HTMLInputElement>,
  ) => {
    const value = e.currentTarget.value;
    setIsSearchComposing(false);
    setSearchInput(value);
    commitSearch(value);
  };

  const onSaveGroup = () => {
    groupForm.validateFields().then((values) => {
      const dto = {
        departmentId: Number(values.departmentId),
        code: String(values.code || "").trim(),
        name: String(values.name || "").trim(),
        tone: values.tone || "mustard",
        sortOrder: Number(values.sortOrder) || 0,
        status: values.status || "active",
        memberUserIds: (values.memberUserIds ?? [])
          .map((x: any) => Number(x))
          .filter((x: number) => !!x),
      };
      const req = editingGroup
        ? departmentGroupService.updateGroup(editingGroup.id, dto)
        : departmentGroupService.createGroup(dto);
      req
        .then(() => {
          message.success(
            editingGroup ? "Cập nhật nhóm thành công!" : "Tạo nhóm thành công!",
          );
          fetchGroups();
        })
        .catch(() =>
          showErrorNotification("Thao tác thất bại. Vui lòng thử lại!"),
        );
    });
  };

  return (
    <div>
      <div className="content-card">
        <Tabs
          activeKey={tab}
          onChange={(k) => updateParams({ tab: k, p: 1 })}
          className={isCompact ? "tabs-scroll-x" : undefined}
          style={{ padding: isCompact ? "0 12px" : "0 24px" }}
          items={[
            {
              key: "tree",
              label: (
                <span>
                  <ApartmentOutlined /> Phòng ban
                </span>
              ),
              children: (
                <DepartmentBravoTreeTab
                  search={search}
                  searchInput={searchInput}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={(p, ps) => updateParams({ p, ps })}
                  onSearchChange={handleSearchChange}
                  onSearchCompositionStart={handleSearchCompositionStart}
                  onSearchCompositionEnd={handleSearchCompositionEnd}
                />
              ),
            },
            {
              key: "org",
              label: (
                <span>
                  <ApartmentOutlined /> Sơ đồ tổ chức
                </span>
              ),
              children: (
                <div
                  style={{
                    borderTop: "1px solid var(--border-color)",
                    margin: isCompact ? "0 -12px" : "0 -24px",
                  }}
                >
                  <DepartmentBravoOrgPage />
                </div>
              ),
            },
          ]}
        />
      </div>

      <Modal
        title={editing ? "Sửa phòng ban" : "Thêm phòng ban"}
        open={open}
        onOk={onSave}
        onCancel={() => setOpen(false)}
        okText="Lưu"
        cancelText="Hủy"
        width={1000}
        centered
        styles={{ body: { paddingTop: 16 } }}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 8 }}>
          <Row gutter={20}>
            <Col xs={24} md={12}>
              <Form.Item
                name="code"
                label="Mã phòng ban"
                rules={[{ required: true, message: "Nhập mã" }]}
              >
                <Input placeholder="VD: PKD" disabled={!!editing} />
              </Form.Item>
              <Form.Item
                name="name"
                label="Tên phòng ban/Ban"
                rules={[{ required: true, message: "Nhập tên" }]}
              >
                <Input placeholder="Phòng Kinh doanh" />
              </Form.Item>
              <Form.Item
                name="type"
                label="Loại hình"
                initialValue="department"
              >
                <Select
                  options={[
                    { value: "board", label: "👑 Ban Lãnh đạo" },
                    { value: "block", label: "🏛️ Khối (Block)" },
                    { value: "department", label: "🏢 Phòng/Mảng nghiệp vụ" },
                  ]}
                />
              </Form.Item>
              <Form.Item name="quota" label="Định mức nhân sự" initialValue={0}>
                <Input type="number" min={0} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="isActive" label="Trạng thái" initialValue={true}>
                <Select
                  options={[
                    { value: true, label: "✅ Đang hoạt động" },
                    { value: false, label: "🔴 Ngừng hoạt động" },
                  ]}
                />
              </Form.Item>
              <Form.Item name="parentId" label="Cấp trên">
                <Select
                  placeholder="Chọn cấp trên (nếu có)"
                  allowClear
                  options={parentOptionsByDeptType}
                />
              </Form.Item>
              <Form.Item name="managerId" label="Người đại diện / Trưởng phòng">
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn..."
                  allowClear
                  options={managerOptionsByDeptType}
                />
              </Form.Item>
              <Form.Item
                name="sortOrder"
                label="Thứ tự sắp xếp"
                initialValue={0}
              >
                <Input type="number" min={0} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="description" label="Mô tả">
                <Input.TextArea rows={2} placeholder="Mô tả chức năng..." />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        title={editingGroup ? "Sửa nhóm" : "Thêm nhóm"}
        open={groupOpen}
        onOk={onSaveGroup}
        onCancel={() => undefined}
        okText="Lưu"
        cancelText="Hủy"
        width={820}
        centered
        styles={{ body: { paddingTop: 16 } }}
      >
        <Form form={groupForm} layout="vertical" style={{ marginTop: 8 }}>
          <Row gutter={20}>
            <Col xs={24} md={12}>
              <Form.Item
                name="departmentId"
                label="Phòng ban"
                rules={[{ required: true }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={depts
                    .filter(
                      (d) =>
                        d.type !== "board" &&
                        d.type !== "block" &&
                        d.parentId !== null,
                    )
                    .map((d) => ({ value: d.id, label: d.name }))}
                />
              </Form.Item>
              <Form.Item
                name="code"
                label="Mã nhóm"
                rules={[{ required: true }]}
              >
                <Input placeholder="VD: GRP_IT_KS" disabled={!!editingGroup} />
              </Form.Item>
              <Form.Item
                name="name"
                label="Tên nhóm"
                rules={[{ required: true }]}
              >
                <Input placeholder="VD: Kỹ sư công nghệ TT" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="status" label="Trạng thái" initialValue="active">
                <Select
                  options={[
                    { value: "active", label: "✅ Hoạt động" },
                    { value: "inactive", label: "🔴 Ngừng" },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="tone"
                label="Màu hiển thị"
                initialValue="mustard"
              >
                <Select
                  options={[
                    { value: "teal", label: "Teal" },
                    { value: "mustard", label: "Mustard" },
                    { value: "purple", label: "Purple" },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="sortOrder"
                label="Thứ tự sắp xếp"
                initialValue={0}
              >
                <Input type="number" min={0} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                name="memberUserIds"
                label="Nhân viên"
                initialValue={[]}
              >
                <Select
                  mode="multiple"
                  showSearch
                  optionFilterProp="label"
                  options={groupMemberOptions}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        title={
          <span className="font-bold">
            Nhân viên — {groupUsersModal.groupName}
          </span>
        }
        open={groupUsersModal.open}
        onCancel={() =>
          setGroupUsersModal({ open: false, groupName: "", users: [] })
        }
        footer={null}
        width={420}
        styles={{ body: { paddingTop: 12 } }}
      >
        <Table
          rowKey="id"
          size="small"
          pagination={{ pageSize: 8 }}
          columns={[
            {
              title: "Họ tên",
              dataIndex: "fullName",
              render: (t: string) => (
                <span className="font-semibold text-gray-800">{t}</span>
              ),
            },
          ]}
          dataSource={groupUsersModal.users}
        />
      </Modal>

      <Modal
        title={viewing ? `Sơ đồ chi tiết — ${viewing.name}` : ""}
        open={!!viewing}
        onCancel={() => setViewing(null)}
        footer={null}
        width={720}
        styles={{ body: { paddingTop: 16 } }}
      >
        {viewing && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.4fr 1fr",
              gap: 20,
            }}
          >
            <div>
              <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Sơ đồ cây phòng ban
              </h4>
              <div
                style={{
                  borderRadius: 16,
                  border: "1px dashed var(--border-color)",
                  padding: 16,
                  background: "var(--bg-card-hover)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: 12,
                  }}
                >
                  <div
                    style={{
                      padding: "6px 14px",
                      borderRadius: 999,
                      background: "#0f172a",
                      color: "#e5e7eb",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {viewing.Parent?.name ?? "Tập đoàn"}
                  </div>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: 12,
                  }}
                >
                  <div
                    style={{
                      width: 2,
                      height: 18,
                      background: "var(--gray-300)",
                    }}
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <div
                    style={{
                      minWidth: 220,
                      padding: 12,
                      borderRadius: 14,
                      background: "#eef2ff",
                      border: "1px solid #c7d2fe",
                      textAlign: "center",
                      boxShadow: "0 4px 12px rgba(79,70,229,.15)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#4f46e5",
                        marginBottom: 4,
                      }}
                    >
                      PHÒNG BAN
                    </div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "#111827",
                      }}
                    >
                      {viewing.name}
                    </div>
                    <div
                      style={{ marginTop: 6, fontSize: 12, color: "#6b7280" }}
                    >
                      Trưởng phòng:{" "}
                      <strong>
                        {viewing.Head?.fullName ?? "Chưa phân công"}
                      </strong>
                    </div>
                    <div
                      style={{ marginTop: 4, fontSize: 12, color: "#6b7280" }}
                    >
                      Nhân viên:{" "}
                      <strong>{deptEmployeeCount(viewing.id)}</strong>
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 16 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      marginBottom: 8,
                    }}
                  >
                    <div
                      style={{
                        width: 2,
                        height: 18,
                        background: "var(--gray-300)",
                      }}
                    />
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    {depts.filter((d) => d.parentId === viewing.id).length >
                    0 ? (
                      depts
                        .filter((d) => d.parentId === viewing.id)
                        .map((child) => (
                          <div
                            key={child.id}
                            style={{
                              padding: "8px 12px",
                              borderRadius: 12,
                              border: "1px solid var(--border-color)",
                              background: "white",
                              minWidth: 160,
                              textAlign: "center",
                              fontSize: 12,
                            }}
                          >
                            <div style={{ fontWeight: 600, color: "#111827" }}>
                              {child.name}
                            </div>
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 11,
                                color: "#6b7280",
                              }}
                            >
                              {deptEmployeeCount(child.id)} NV
                            </div>
                          </div>
                        ))
                    ) : (
                      <span style={{ fontSize: 12, color: "var(--gray-400)" }}>
                        Không có phòng ban con
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div>
              <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Thông tin & trạng thái
              </h4>
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="Mã PB">
                  <code className="code-primary">{viewing.code}</code>
                </Descriptions.Item>
                <Descriptions.Item label="Khối">
                  {viewing.Parent?.name ?? "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Trưởng phòng">
                  {viewing.Head?.fullName ?? "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Nhân viên">
                  <Tag icon={<TeamOutlined />} color="blue">
                    {deptEmployeeCount(viewing.id)}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Trạng thái">
                  <span
                    className={`status-badge ${viewing.isActive ? "active" : "inactive"}`}
                  >
                    {viewing.isActive ? "Hoạt động" : "Ngừng"}
                  </span>
                </Descriptions.Item>
              </Descriptions>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default DepartmentListPage;
