import React, { useEffect, useState } from "react";
import { useAuthStore } from "@/store/authStore";
import UserPermissionOverrides from "./UserPermissionOverrides";
import {
  Form,
  Input,
  Select,
  Switch,
  Button,
  Row,
  Col,
  message,
  Spin,
  Modal,
  Alert,
} from "antd";
import { SaveOutlined, ArrowLeftOutlined } from "@ant-design/icons";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import internalUserService, {
  employeeLookupLabel,
  employeeLookupValue,
} from "@/services/internalUserService";
import type {
  LookupEmployee,
  UpdateInternalUserPayload,
} from "@/services/internalUserService";
import roleService from "@/services/roleService";
import type { Role } from "@/services/roleService";
import userService from "@/services/userService";
import type { CreateUserPayload, UpdateUserPayload } from "@/services/userService";
import departmentService from "@/services/departmentService";
import positionService from "@/services/positionService";
import type { Position } from "@/services/positionService";
import { flattenBravoDepartmentSelectOptions } from "@/utils/bravoDepartment";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Supplier/Bravo thường trả gender dạng 1/2; cũng chấp nhận male/female. */
const GENDER_OPTIONS = [
  { value: "1", label: "Nam" },
  { value: "2", label: "Nữ" },
  { value: "0", label: "Khác" },
] as const;

interface PositionOption {
  value: string;
  label: string;
  localId?: number | null;
}

function toPositionOption(position: Position): PositionOption | null {
  const rowId = String(position.bravoRowId ?? "").trim();
  if (!rowId) return null;
  const name = String(position.name ?? "").trim() || rowId;
  return {
    value: rowId,
    label: rowId !== name ? `${name} (${rowId})` : name,
    localId: position.localId ?? null,
  };
}

function normalizeGenderValue(raw: unknown): string | undefined {
  if (raw == null || raw === "") return undefined;
  const v = String(raw).trim().toLowerCase();
  if (v === "1" || v === "male" || v === "nam" || v === "m") return "1";
  if (v === "2" || v === "female" || v === "nữ" || v === "nu" || v === "f")
    return "2";
  if (v === "0" || v === "3" || v === "other" || v === "khác" || v === "khac")
    return "0";
  return undefined;
}

function toEmployeeOptions(
  list: LookupEmployee[],
  currentValues: Array<string | null | undefined>,
) {
  const options = list
    .map((emp) => {
      const value = employeeLookupValue(emp);
      if (!value) return null;
      return { value, label: employeeLookupLabel(emp) };
    })
    .filter((o): o is { value: string; label: string } => !!o);

  const seen = new Set(options.map((o) => o.value));
  for (const raw of currentValues) {
    if (raw == null || raw === "") continue;
    const value = String(raw);
    if (!seen.has(value)) {
      options.unshift({ value, label: value });
      seen.add(value);
    }
  }
  return options;
}

async function findLocalUserByUsername(username: string) {
  const needle = username.trim().toLowerCase();
  if (!needle) return null;
  const res = await userService.getUsers({
    search: username.trim(),
    limit: 100,
  });
  return (
    res.data.find(
      (u) =>
        String(u.username || "")
          .trim()
          .toLowerCase() === needle,
    ) ?? null
  );
}

async function syncBofficeLocal(
  username: string,
  data: UpdateUserPayload,
  fallback?: Pick<
    CreateUserPayload,
    "employeeCode" | "fullName" | "email" | "phone" | "roleId" | "status"
  >,
) {
  let local = await findLocalUserByUsername(username);
  if (!local) {
    if (!fallback?.roleId) {
      throw new Error(
        "Chưa có tài khoản nội bộ B-Office tương ứng và chưa chọn vai trò để tạo mirror.",
      );
    }
    await userService.createUser({
      username,
      employeeCode: fallback.employeeCode || username,
      fullName: fallback.fullName || username,
      email: fallback.email || `${username}@bateco.local`,
      phone: fallback.phone,
      roleId: fallback.roleId,
      status: fallback.status ?? "active",
    });
    local = await findLocalUserByUsername(username);
  }
  if (!local) {
    throw new Error("Không thể tạo/đồng bộ tài khoản B-Office tương ứng.");
  }
  const localKey = local.username || local.id;
  await userService.updateUser(localKey, data);
  return localKey;
}

/** Resolve local positions.id from Bravo RowId; sync mirror if missing. */
async function resolveLocalPositionId(
  rowId: string,
  knownLocalId?: number | null,
): Promise<number | null> {
  if (knownLocalId != null && Number.isFinite(knownLocalId)) {
    return knownLocalId;
  }
  try {
    await positionService.syncBravoPositions();
  } catch {
    /* vẫn thử đọc list hiện có */
  }
  const list = await positionService.getPositions();
  const match = list.find((p) => String(p.bravoRowId ?? "").trim() === rowId);
  return match?.localId ?? null;
}

interface CreateLocationState {
  username?: string;
  fullName?: string;
}

const UserFormPage: React.FC<{ isEdit?: boolean }> = ({ isEdit = false }) => {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const isTablet = useMediaQuery("(min-width: 769px) and (max-width: 1024px)");
  const isCompact = isMobile || isTablet;
  const navigate = useNavigate();
  const location = useLocation();
  const createState = (location.state || {}) as CreateLocationState;
  const { id } = useParams<{ id: string }>();
  /** Route param is username (UserOrg / Supplier username). */
  const routeUsername = id ? decodeURIComponent(id) : undefined;
  const authUser = useAuthStore((s) => s.user);
  const canEditOverrides = !!authUser?.permissions?.includes("PERM_MANAGE");
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [roles, setRoles] = useState<Role[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [employees, setEmployees] = useState<LookupEmployee[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [departments, setDepartments] = useState<
    ReturnType<typeof flattenBravoDepartmentSelectOptions>
  >([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [orgLoading, setOrgLoading] = useState(false);
  const [managerIds, setManagerIds] = useState<{
    qltt?: string | null;
    qlgt?: string | null;
  }>({});
  const [localUserMissing, setLocalUserMissing] = useState(false);
  /** Supplier numeric id for internal-users API (looked up by username). */
  const [supplierUserId, setSupplierUserId] = useState<number | null>(null);

  useEffect(() => {
    setRolesLoading(true);
    roleService
      .getRoles()
      .then((list) => {
        const active = (Array.isArray(list) ? list : []).filter(
          (r) => String(r.status ?? "active") === "active",
        );
        setRoles(active);
        // Tạo mới: mặc định vai trò quyền thấp nhất, tránh tạo tài khoản không có vai trò
        if (!isEdit && form.getFieldValue("roleId") == null) {
          const employee = active.find((r) => r.code === "ROLE_EMPLOYEE");
          if (employee) form.setFieldsValue({ roleId: employee.id });
        }
      })
      .catch(() => message.error("Không thể tải danh sách vai trò B-Office"))
      .finally(() => setRolesLoading(false));
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    setOrgLoading(true);
    Promise.all([
      departmentService.getBravoTree().then((res) => {
        setDepartments(flattenBravoDepartmentSelectOptions(res.data ?? []));
      }),
      positionService.getPositions({ includeInactive: true }).then((list) => {
        setPositions(
          (Array.isArray(list) ? list : [])
            .map(toPositionOption)
            .filter((p): p is PositionOption => !!p),
        );
      }),
    ])
      .catch((err: unknown) => {
        const apiMessage = (
          err as { response?: { data?: { message?: string } } }
        )?.response?.data?.message;
        message.error(
          apiMessage ||
            (err instanceof Error ? err.message : null) ||
            "Không thể tải phòng ban / chức danh từ Bravo",
        );
      })
      .finally(() => setOrgLoading(false));
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;
    setEmployeesLoading(true);
    internalUserService
      .getEmployees(supplierUserId)
      .then((list) => setEmployees(list))
      .catch((err: unknown) => {
        message.error(
          internalUserService.errorMessage(
            err,
            "Không thể tải danh sách nhân sự",
          ),
        );
      })
      .finally(() => setEmployeesLoading(false));
  }, [isEdit, supplierUserId]);

  useEffect(() => {
    if (!isEdit) {
      form.setFieldsValue({
        username: createState.username,
        language: "vi",
        isActive: true,
      });
      return;
    }
    if (!routeUsername) return;

    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const list = await internalUserService.getUsers({
          search: routeUsername,
          per_page: 100,
        });
        const match =
          list.items.find(
            (u) =>
              String(u.username || "")
                .trim()
                .toLowerCase() === routeUsername.trim().toLowerCase(),
          ) ?? null;
        if (!match?.id) {
          throw new Error("Không tìm thấy tài khoản ");
        }
        if (cancelled) return;
        setSupplierUserId(match.id);

        const user = await internalUserService.getUser(match.id);
        if (cancelled) return;

        const qltt = user.profile?.employee_id_qltt ?? null;
        const qlgt = user.profile?.employee_id_qlgt ?? null;
        setManagerIds({ qltt, qlgt });

        let bofficeRoleId: number | undefined;
        try {
          const local = await findLocalUserByUsername(user.username);
          setLocalUserMissing(!local);
          bofficeRoleId = local?.Role?.id;
        } catch {
          setLocalUserMissing(true);
        }

        const deptIdRaw = user.profile?.dept_id;
        const deptId =
          deptIdRaw != null && Number.isFinite(Number(deptIdRaw))
            ? Number(deptIdRaw)
            : undefined;
        const deptName = String(user.profile?.dept_name ?? "").trim();
        if (deptId != null && deptName) {
          setDepartments((prev) => {
            if (prev.some((d) => d.value === deptId)) return prev;
            return [...prev, { value: deptId, label: deptName }];
          });
        }

        const positionRowId = String(
          user.profile?.row_id_job_position ?? "",
        ).trim();
        const positionName = String(
          user.profile?.job_position_name ?? "",
        ).trim();
        if (positionRowId) {
          setPositions((prev) => {
            if (prev.some((p) => p.value === positionRowId)) return prev;
            return [
              ...prev,
              {
                value: positionRowId,
                label: positionName
                  ? `${positionName} (${positionRowId})`
                  : positionRowId,
                localId: null,
              },
            ];
          });
        }

        form.setFieldsValue({
          username: user.username,
          name: user.profile?.name,
          email: user.profile?.email,
          tel: user.profile?.tel,
          language: user.language || "vi",
          roleId: bofficeRoleId,
          dept_id: deptId,
          row_id_job_position: positionRowId || undefined,
          isActive: user.status === "active",
          can_login_boffice: user.can_login_boffice !== false,
          can_login_portal: user.can_login_portal !== false,
          can_login_supplier: user.can_login_supplier !== false,
          gender: normalizeGenderValue(user.profile?.gender),
          employee_id_qltt:
            qltt != null && qltt !== "" ? String(qltt) : undefined,
          employee_id_qlgt:
            qlgt != null && qlgt !== "" ? String(qlgt) : undefined,
        });
      } catch (err: unknown) {
        if (!cancelled) {
          message.error(
            err instanceof Error
              ? err.message
              : internalUserService.errorMessage(
                  err,
                  "Không thể tải thông tin người dùng",
                ),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isEdit, routeUsername, form, createState.username]);

  const onFinish = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const username = String(values.username ?? "").trim();
      const roleId =
        values.roleId == null || values.roleId === ""
          ? null
          : Number(values.roleId);

      const positionRaw = values.row_id_job_position;
      const rowIdJobPosition =
        positionRaw == null || positionRaw === ""
          ? null
          : String(positionRaw).trim() || null;
      const selectedPosition = rowIdJobPosition
        ? positions.find((p) => p.value === rowIdJobPosition)
        : undefined;

      const localPayload: UpdateUserPayload = {};
      if (roleId != null && Number.isFinite(roleId)) {
        localPayload.roleId = roleId;
      }
      // Sync local positionId so workflow "chọn người theo chức danh" matches.
      if (rowIdJobPosition == null) {
        localPayload.positionId = null;
      } else {
        const localPositionId = await resolveLocalPositionId(
          rowIdJobPosition,
          selectedPosition?.localId,
        );
        if (localPositionId != null) {
          localPayload.positionId = localPositionId;
        }
      }

      if (isEdit && id) {
        if (supplierUserId == null) {
          throw new Error("Thiếu id tài khoản Supplier — không thể cập nhật.");
        }

        const deptRaw = values.dept_id;
        const deptId =
          deptRaw == null || deptRaw === "" ? null : Number(deptRaw);

        const payload: UpdateInternalUserPayload = {
          name: values.name as string | undefined,
          email: values.email as string | undefined,
          tel: String(values.tel ?? "").trim(),
          language: values.language as "vi" | "en",
          can_login_boffice: Boolean(values.can_login_boffice),
          can_login_portal: Boolean(values.can_login_portal),
          can_login_supplier: Boolean(values.can_login_supplier),
          gender: values.gender as string | undefined,
          employee_id_qltt:
            values.employee_id_qltt == null || values.employee_id_qltt === ""
              ? undefined
              : String(values.employee_id_qltt),
          employee_id_qlgt:
            values.employee_id_qlgt == null || values.employee_id_qlgt === ""
              ? undefined
              : String(values.employee_id_qlgt),
          dept_id:
            deptId != null && Number.isFinite(deptId) && deptId > 0
              ? deptId
              : null,
          row_id_job_position: rowIdJobPosition,
        };
        if (values.password) {
          payload.password = values.password as string;
        }
        await internalUserService.updateUser(supplierUserId, payload);

        let localSyncWarning: string | null = null;
        if (Object.keys(localPayload).length > 0) {
          try {
            await syncBofficeLocal(username, localPayload, {
              employeeCode:
                values.employee_id_qltt == null ||
                values.employee_id_qltt === ""
                  ? username
                  : String(values.employee_id_qltt),
              fullName: String(values.name ?? "").trim() || username,
              email:
                String(values.email ?? "").trim() || `${username}@bateco.local`,
              phone: String(values.tel ?? "").trim() || undefined,
              roleId:
                roleId != null && Number.isFinite(roleId)
                  ? roleId
                  : undefined,
              status: "active",
            });
            setLocalUserMissing(false);
          } catch (err: unknown) {
            setLocalUserMissing(true);
            localSyncWarning =
              err instanceof Error
                ? err.message
                : "Đã cập nhật Supplier nhưng chưa đồng bộ vai trò / chức danh B-Office.";
          }
        }

        if (localSyncWarning) {
          message.warning(
            `Đã cập nhật Supplier. ${localSyncWarning}`,
          );
        } else {
          message.success("Cập nhật tài khoản nội bộ thành công");
        }
      } else {
        await internalUserService.createUsers([
          {
            username,
            password: values.password as string,
            language: (values.language as "vi" | "en") || "vi",
            can_login_boffice: true,
            can_login_portal: true,
            can_login_supplier: true,
          },
        ]);

        if (Object.keys(localPayload).length > 0) {
          try {
            await syncBofficeLocal(username, localPayload);
          } catch (err: unknown) {
            message.warning(
              err instanceof Error
                ? err.message
                : "Đã tạo tài khoản Supplier nhưng chưa gán được thông tin B-Office.",
            );
            navigate("/admin/users");
            return;
          }
        }

        message.success(
          "Tạo tài khoản nội bộ thành công. User phải đổi mật khẩu khi đăng nhập.",
        );
      }
      navigate("/admin/users");
    } catch (err: unknown) {
      const msg = internalUserService.errorMessage(
        err,
        err instanceof Error
          ? err.message
          : isEdit
            ? "Cập nhật thất bại"
            : "Tạo người dùng thất bại",
      );
      const field = internalUserService.errorField(err);
      if (field) {
        form.setFields([{ name: field, errors: [msg] }]);
      }
      Modal.error({
        title: "Thao tác thất bại",
        content: msg,
        centered: true,
        okText: "Đóng",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", paddingTop: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  const roleOptions = roles.map((r) => ({
    value: r.id,
    label: r.name,
  }));

  const employeeOptions = toEmployeeOptions(employees, [
    managerIds.qltt,
    managerIds.qlgt,
  ]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isEdit ? "Chỉnh sửa tài khoản nội bộ" : "Thêm tài khoản nội bộ"}
          </h1>
          <p className="page-subtitle">
            {isEdit
              ? "Cập nhật thông tin tài khoản nội bộ trên Supplier"
              : "Tạo tài khoản nội bộ trên Supplier"}
          </p>
        </div>
        <Button
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate(-1)}
          block={isCompact}
        >
          Quay lại
        </Button>
      </div>

      {!isEdit && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Tài khoản mới sẽ bắt buộc đổi mật khẩu khi đăng nhập lần đầu"
          description="Tên đăng nhập cần khớp nhân sự trên Bravo khi tạo từ danh sách chưa có tài khoản. Mật khẩu tạm chỉ dùng cho lần đăng nhập đầu."
        />
      )}

      <Form
        form={form}
        layout="vertical"
        onFinish={onFinish}
        size="large"
        initialValues={{ language: "vi", isActive: true }}
        className="user-admin-form"
      >
        {!isEdit ? (
          <div
            className="content-card"
            style={{ padding: isCompact ? 16 : 24, marginBottom: 16 }}
          >
            <div className="user-form-section user-form-section-last">
              <h3 className="user-form-section-title">Tài khoản</h3>
              <Row gutter={[16, 0]}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="username"
                    label="Tên đăng nhập"
                    rules={[
                      { required: true, message: "Nhập tên đăng nhập" },
                      { min: 3, message: "Tối thiểu 3 ký tự" },
                      { max: 100, message: "Tối đa 100 ký tự" },
                    ]}
                  >
                    <Input placeholder="VD: nv002" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="language"
                    label="Ngôn ngữ"
                    rules={[{ required: true, message: "Chọn ngôn ngữ" }]}
                  >
                    <Select
                      options={[
                        { value: "vi", label: "Tiếng Việt" },
                        { value: "en", label: "English" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="password"
                    label="Mật khẩu tạm"
                    rules={[
                      { required: true, message: "Nhập mật khẩu" },
                      { min: 6, message: "Tối thiểu 6 ký tự" },
                    ]}
                  >
                    <Input.Password placeholder="Tối thiểu 6 ký tự" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="roleId"
                    label="Vai trò B-Office"
                    extra="Phân quyền truy cập E-Office."
                  >
                    <Select
                      placeholder="Chọn vai trò"
                      options={roleOptions}
                      loading={rolesLoading}
                      showSearch
                      optionFilterProp="label"
                      allowClear
                    />
                  </Form.Item>
                </Col>
              </Row>
            </div>
          </div>
        ) : (
          <Row gutter={[16, 16]} align="stretch">
            <Col xs={24} lg={14}>
              <div
                className="content-card user-form-panel"
                style={{ padding: isCompact ? 16 : 24 }}
              >
                <div className="user-form-section">
                  <h3 className="user-form-section-title">Tài khoản</h3>
                  <Row gutter={[16, 0]}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="username"
                        label="Tên đăng nhập"
                        rules={[
                          { required: true, message: "Nhập tên đăng nhập" },
                          { min: 3, message: "Tối thiểu 3 ký tự" },
                          { max: 100, message: "Tối đa 100 ký tự" },
                        ]}
                      >
                        <Input placeholder="VD: nv002" disabled />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="language"
                        label="Ngôn ngữ"
                        rules={[{ required: true, message: "Chọn ngôn ngữ" }]}
                      >
                        <Select
                          options={[
                            { value: "vi", label: "Tiếng Việt" },
                            { value: "en", label: "English" },
                          ]}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item label="Trạng thái" style={{ marginBottom: 8 }}>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "10px 28px",
                            alignItems: "center",
                          }}
                        >
                          {(
                            [
                              {
                                name: "can_login_boffice",
                                label: "B-Office",
                              },
                              {
                                name: "can_login_portal",
                                label: "Portal",
                              },
                              {
                                name: "can_login_supplier",
                                label: "Supplier",
                              },
                            ] as const
                          ).map((item) => (
                            <div
                              key={item.name}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                              }}
                            >
                              <span style={{ color: "rgba(0,0,0,0.65)" }}>
                                {item.label}
                              </span>
                              <Form.Item
                                name={item.name}
                                valuePropName="checked"
                                noStyle
                              >
                                <Switch />
                              </Form.Item>
                            </div>
                          ))}
                        </div>
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="password"
                        label="Mật khẩu mới (tuỳ chọn)"
                        extra="Để trống nếu không đổi. Nếu nhập, bắt buộc đổi mật khẩu khi đăng nhập lại."
                        rules={[{ min: 6, message: "Tối thiểu 6 ký tự" }]}
                      >
                        <Input.Password placeholder="Để trống nếu không đổi" />
                      </Form.Item>
                    </Col>
                  </Row>
                </div>

                <div className="user-form-section user-form-section-last">
                  <h3 className="user-form-section-title">Thông tin cá nhân</h3>
                  <Row gutter={[16, 0]}>
                    <Col xs={24} md={12}>
                      <Form.Item name="name" label="Họ và tên">
                        <Input placeholder="Nguyễn Văn A" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="email"
                        label="Email"
                        rules={[
                          { type: "email", message: "Email không hợp lệ" },
                        ]}
                      >
                        <Input placeholder="email@bateco.vn" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="tel"
                        label="Số điện thoại"
                        rules={[
                          ...(isEdit
                            ? [
                                {
                                  required: true,
                                  whitespace: true,
                                  message: "Vui lòng nhập số điện thoại",
                                } as const,
                              ]
                            : []),
                          {
                            validator: async (_, value) => {
                              const v = String(value ?? "").trim();
                              if (!v) return;
                              if (!/^[0-9+\-\s()]{8,20}$/.test(v)) {
                                throw new Error("Số điện thoại không hợp lệ");
                              }
                            },
                          },
                        ]}
                      >
                        <Input placeholder="0901234567" maxLength={20} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item name="gender" label="Giới tính">
                        <Select allowClear options={[...GENDER_OPTIONS]} />
                      </Form.Item>
                    </Col>
                  </Row>
                </div>
              </div>
            </Col>

            <Col xs={24} lg={10}>
              <div
                className="content-card user-form-panel"
                style={{ padding: isCompact ? 16 : 24 }}
              >
                <div className="user-form-section user-form-section-last">
                  <h3 className="user-form-section-title">
                    Tổ chức & phân quyền
                  </h3>
                  <Row gutter={[16, 0]}>
                    <Col span={24}>
                      <Form.Item
                        name="roleId"
                        label="Vai trò B-Office"
                        extra={
                          localUserMissing
                            ? "Chưa tìm thấy user B-Office theo username — cần có tài khoản nội bộ để gán vai trò."
                            : "Phân quyền truy cập E-Office."
                        }
                      >
                        <Select
                          placeholder="Chọn vai trò"
                          options={roleOptions}
                          loading={rolesLoading}
                          showSearch
                          optionFilterProp="label"
                          allowClear
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="dept_id" label="Phòng ban">
                        <Select
                          allowClear
                          showSearch
                          loading={orgLoading}
                          placeholder="Chọn phòng ban"
                          options={departments}
                          optionFilterProp="label"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item name="row_id_job_position" label="Chức danh">
                        <Select
                          allowClear
                          showSearch
                          loading={orgLoading}
                          placeholder="Chọn chức danh"
                          options={positions}
                          optionFilterProp="label"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="employee_id_qltt"
                        label="Người quản lý trực tiếp"
                      >
                        <Select
                          allowClear
                          showSearch
                          loading={employeesLoading}
                          placeholder="Tìm và chọn người quản lý"
                          options={employeeOptions}
                          optionFilterProp="label"
                          filterOption={(input, option) =>
                            String(option?.label ?? "")
                              .toLowerCase()
                              .includes(input.trim().toLowerCase())
                          }
                        />
                      </Form.Item>
                    </Col>
                    <Col span={24}>
                      <Form.Item
                        name="employee_id_qlgt"
                        label="Người quản lý gián tiếp"
                      >
                        <Select
                          allowClear
                          showSearch
                          loading={employeesLoading}
                          placeholder="Tìm và chọn người quản lý"
                          options={employeeOptions}
                          optionFilterProp="label"
                          filterOption={(input, option) =>
                            String(option?.label ?? "")
                              .toLowerCase()
                              .includes(input.trim().toLowerCase())
                          }
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </div>
              </div>
            </Col>
          </Row>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 12,
            marginTop: 16,
            flexDirection: isCompact ? "column" : "row",
          }}
        >
          <Button size="large" onClick={() => navigate(-1)} block={isCompact}>
            Hủy
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            icon={<SaveOutlined />}
            size="large"
            loading={submitting}
            block={isCompact}
          >
            {isEdit ? "Cập nhật" : "Tạo tài khoản"}
          </Button>
        </div>
      </Form>

      {/* API đặt quyền riêng yêu cầu PERM_MANAGE */}
      {isEdit && routeUsername && canEditOverrides && (
        <UserPermissionOverrides username={routeUsername} />
      )}
    </div>
  );
};

export const UserCreatePage: React.FC = () => <UserFormPage />;
export const UserEditPage: React.FC = () => <UserFormPage isEdit />;
export default UserFormPage;
