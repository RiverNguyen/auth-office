import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Empty, Spin, Switch, Tag, Tooltip, message } from "antd";
import { SaveOutlined, UndoOutlined } from "@ant-design/icons";
import permissionService, { type Permission } from "@/services/permissionService";
import { PERM_MODULES } from "@/pages/admin/permissions/permissionModules";

/**
 * Quyền riêng của một người, chồng lên quyền của vai trò.
 * Công tắc thể hiện quyền thực tế; lệch khỏi vai trò thì thành grant (bật) / deny (tắt).
 */
const UserPermissionOverrides: React.FC<{
  username: string;
  /** Như ma trận vai trò: nhóm quyền ngoài danh sách chỉ xem, không bật/tắt được */
  editableModules?: string[];
  readOnly?: boolean;
}> = ({ username, editableModules, readOnly = false }) => {
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [roleName, setRoleName] = useState("");
  const [roleIds, setRoleIds] = useState<Set<number>>(new Set());
  // id → true (grant) / false (deny); không có key = theo vai trò
  const [overrides, setOverrides] = useState<Map<number, boolean>>(new Map());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([permissionService.getAll(), permissionService.getUserOverrides(username)])
      .then(([all, data]) => {
        if (cancelled) return;
        setPermissions(all);
        setRoleName(data.role.name);
        setRoleIds(new Set(data.rolePermissionIds));
        setOverrides(
          new Map([
            ...data.grants.map((id) => [id, true] as const),
            ...data.denies.map((id) => [id, false] as const),
          ]),
        );
        setDirty(false);
      })
      .catch(() => message.error("Không tải được quyền riêng của người dùng"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [username]);

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>();
    permissions.forEach((p) => map.set(p.module, [...(map.get(p.module) ?? []), p]));
    return [...map.entries()];
  }, [permissions]);

  const toggle = (id: number, on: boolean) => {
    setOverrides((prev) => {
      const next = new Map(prev);
      // Trùng mặc định của vai trò → bỏ quyền riêng, khỏi lưu bản ghi thừa
      if (on === roleIds.has(id)) next.delete(id);
      else next.set(id, on);
      return next;
    });
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const grants = [...overrides].filter(([, on]) => on).map(([id]) => id);
      const denies = [...overrides].filter(([, on]) => !on).map(([id]) => id);
      await permissionService.setUserOverrides(username, grants, denies);
      message.success("Đã lưu quyền riêng — có hiệu lực sau khoảng 10 giây");
      setDirty(false);
    } catch (err: any) {
      message.error(err?.response?.data?.message ?? "Lưu quyền riêng thất bại");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title="Quyền riêng"
      style={{ marginTop: 16, borderRadius: 14 }}
      extra={
        !readOnly && (
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={saving}
          disabled={!dirty}
          onClick={save}
        >
          Lưu quyền riêng
        </Button>
        )
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={`Mặc định người này có đúng quyền của vai trò "${roleName || "…"}".`}
        description="Bật một quyền vai trò không có để cho thêm, tắt một quyền vai trò có để chặn riêng người này. Quyền đã chỉnh riêng có nhãn “Riêng”."
      />
      <Spin spinning={loading}>
        {!loading && groups.length === 0 ? (
          <Empty description="Chưa có quyền nào" />
        ) : (
          groups.map(([module, perms]) => (
            <div key={module} style={{ marginBottom: 16 }}>
              <div style={{ fontWeight: 600, marginBottom: 8, color: "var(--gray-700)" }}>
                {PERM_MODULES[module] ?? module}
              </div>
              {perms.map((p) => {
                const fromRole = roleIds.has(p.id);
                const override = overrides.get(p.id);
                const effective = override ?? fromRole;
                return (
                  <div
                    key={p.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "8px 0",
                      borderBottom: "1px solid var(--border-color)",
                    }}
                  >
                    <Switch
                      checked={effective}
                      onChange={(on) => toggle(p.id, on)}
                      size="small"
                      disabled={readOnly || (!!editableModules && !editableModules.includes(module))}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div>{p.name}</div>
                      <div style={{ fontSize: 12, color: "var(--gray-500)" }}>{p.code}</div>
                    </div>
                    {override !== undefined && !readOnly && (
                      <>
                        <Tag color={override ? "green" : "red"} style={{ margin: 0 }}>
                          Riêng: {override ? "cho thêm" : "chặn"}
                        </Tag>
                        <Tooltip title="Về theo vai trò">
                          <Button
                            type="text"
                            size="small"
                            icon={<UndoOutlined />}
                            aria-label="Về theo vai trò"
                            onClick={() => toggle(p.id, fromRole)}
                          />
                        </Tooltip>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </Spin>
    </Card>
  );
};

export default UserPermissionOverrides;
