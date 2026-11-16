import React, { useEffect, useRef, useState } from "react";
import { Empty, Select } from "antd";
import userService, { type BackendUser } from "@/services/userService";
import UserPermissionOverrides from "@/pages/admin/users/UserPermissionOverrides";

/** Tab "Theo người dùng" của trang phân quyền: chọn 1 người rồi chỉnh quyền riêng. */
const UserPermissionPanel: React.FC<{ editableModules?: string[]; readOnly?: boolean }> = ({
  editableModules,
  readOnly,
}) => {
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState<string>();
  const requestId = useRef(0);

  useEffect(() => {
    // Debounce + bỏ kết quả cũ về muộn khi gõ nhanh
    const id = ++requestId.current;
    const t = window.setTimeout(() => {
      setLoading(true);
      userService
        .getUsers({ search: search.trim() || undefined, limit: 20 })
        .then((res) => id === requestId.current && setUsers(res.data))
        .catch(() => id === requestId.current && setUsers([]))
        .finally(() => id === requestId.current && setLoading(false));
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  return (
    <div>
      <Select
        showSearch
        filterOption={false}
        onSearch={setSearch}
        loading={loading}
        value={username}
        onChange={setUsername}
        placeholder="Tìm người dùng theo tên, tên đăng nhập…"
        style={{ width: "100%", maxWidth: 520 }}
        notFoundContent={loading ? null : "Không tìm thấy người dùng"}
        options={users.map((u) => ({
          value: u.username || u.id,
          label: `${u.fullName || u.displayName || u.username} (${u.username || u.id})${
            u.Role?.name ? ` — ${u.Role.name}` : ""
          }`,
        }))}
      />
      {username ? (
        <UserPermissionOverrides
          key={username}
          username={username}
          editableModules={editableModules}
          readOnly={readOnly}
        />
      ) : (
        <Empty
          style={{ marginTop: 32 }}
          description="Chọn một người để xem và chỉnh quyền riêng của họ"
        />
      )}
    </div>
  );
};

export default UserPermissionPanel;
