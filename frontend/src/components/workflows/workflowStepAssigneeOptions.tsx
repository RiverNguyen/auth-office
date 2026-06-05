import React from 'react';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  QuestionCircleOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import type { Department } from '@/services/departmentService';
import type { Role } from '@/services/roleService';
import type { BackendUser } from '@/services/userService';

export const WORKFLOW_ACTION_CFG: Record<
  string,
  { label: string; color: string; icon: React.ReactNode }
> = {
  submit: { label: 'Trình ký', color: '#0ea5e9', icon: React.createElement(SendOutlined) },
  review: { label: 'Xét duyệt', color: '#3b82f6', icon: React.createElement(SyncOutlined) },
  approve: { label: 'Ký duyệt', color: '#10b981', icon: React.createElement(CheckCircleOutlined) },
  sign: { label: 'Ký số', color: '#4f46e5', icon: React.createElement(SafetyCertificateOutlined) },
  /** @deprecated Chỉ để hiển thị bước cũ — thiết kế mới dùng approve + checkbox Ký nháy */
  initial_sign: {
    label: 'Ký duyệt (ký nháy)',
    color: '#10b981',
    icon: React.createElement(CheckCircleOutlined),
  },
  publish: { label: 'Ban hành', color: '#8b5cf6', icon: React.createElement(SendOutlined) },
  reject: { label: 'Từ chối', color: '#ef4444', icon: React.createElement(CloseCircleOutlined) },
  request: {
    label: 'Yêu cầu TT',
    color: '#f59e0b',
    icon: React.createElement(QuestionCircleOutlined),
  },
};

const DEPT_HEAD_PICKER_EXCLUDED_CODES = new Set([
  'DEPT_HDQT',
  'DEPT_BGD',
  'DEPT_TGD',
  'DEPT_PTGD_1',
  'DEPT_PTGD_2',
]);

export function isExcludedTruongPhongCucThe(
  d: Pick<Department, 'code' | 'name' | 'type'> | undefined,
): boolean {
  if (!d) return false;
  if (d.type === 'board' || d.type === 'block') return true;
  const code = String(d.code || '');
  if (DEPT_HEAD_PICKER_EXCLUDED_CODES.has(code)) return true;
  const n = String(d.name || '').toLowerCase();
  const t = String(d.name || '').trim();
  return (
    /hội\s*đồng\s*quản\s*trị/.test(n) ||
    /ban\s*giám\s*đốc/.test(n) ||
    /^tổng\s*giám\s*đốc$/i.test(t) ||
    /^phó\s*tổng\s*giám\s*đốc/i.test(t)
  );
}

export function getAssigneeHelpText(action: string): React.ReactNode | undefined {
  if (action === 'submit') {
    return (
      <span style={{ color: '#0ea5e9', fontSize: 11 }}>
        Trình ký: mọi vai trò đều có thể thực hiện
      </span>
    );
  }
  if (action === 'review') {
    return (
      <span style={{ color: '#3b82f6', fontSize: 11 }}>
        Xét duyệt: chỉ Văn thư thực hiện
      </span>
    );
  }
  if (action === 'approve' || action === 'initial_sign') {
    return (
      <span style={{ color: '#10b981', fontSize: 11 }}>
        Ký duyệt (ký nháy): Trưởng phòng hoặc Giám đốc (có thể ký tuần tự)
      </span>
    );
  }
  if (action === 'sign') {
    return (
      <span style={{ color: '#4f46e5', fontSize: 11 }}>
        Ký số CA: Giám đốc / PTGD / Trưởng khối (có thể ký tuần tự)
      </span>
    );
  }
  if (action === 'publish') {
    return (
      <span style={{ color: '#8b5cf6', fontSize: 11 }}>
        Ban hành: Văn thư, Trưởng phòng hoặc Lãnh đạo
      </span>
    );
  }
  return undefined;
}

type AssigneeOpt = { label: string; value: string; roleCode?: string };

function stripRoleCode(opts: AssigneeOpt[]) {
  return opts.map(({ roleCode: _r, ...o }) => o);
}

export type BuildAssigneeOptionsParams = {
  /** Bước trình ký (tạo văn bản): chỉ vai trò người soạn. */
  submitterRoleId?: number;
};

export function buildFilteredAssigneeOptions(
  action: string,
  roles: Role[],
  departments: Department[],
  users: BackendUser[],
  params?: BuildAssigneeOptionsParams,
) {
  const submitterRoleId = params?.submitterRoleId;
  const roleGroup: AssigneeOpt[] = roles.map((r) => ({
    label: r.name,
    value: `role:${r.id}`,
    roleCode: r.code,
  }));
  const deptGroup = departments
    .filter((d) => d.type === 'department' && !isExcludedTruongPhongCucThe(d))
    .map((d) => ({ label: `TP. ${d.name}`, value: `dept:${d.id}` }));
  const blockGroup = departments
    .filter((d) => d.type === 'block')
    .map((d) => ({ label: `Trưởng ${d.name}`, value: `block_head:${d.id}` }));
  const leadershipGroup = [
    { label: 'Tổng Giám đốc (TGD)', value: 'tgd' },
    { label: 'Phó Tổng Giám đốc (PTGD)', value: 'ptgd' },
    { label: 'Trưởng khối (Phụ trách)', value: 'block_head' },
  ];
  const userGroup: AssigneeOpt[] = users
    .filter((u) => u.status === 'active')
    .map((u) => ({
      label: u.fullName,
      value: `user:${u.id}`,
      roleCode: u.Role?.code,
    }));

  if (action === 'submit') {
    if (submitterRoleId) {
      const submitRoles = roleGroup.filter(
        (r) => r.value === `role:${submitterRoleId}`,
      );
      return [{ label: 'Người trình ký', options: stripRoleCode(submitRoles) }];
    }
    return [
      { label: 'Theo vai trò', options: stripRoleCode(roleGroup) },
      { label: 'Lãnh đạo', options: leadershipGroup },
      { label: 'Trưởng khối cụ thể', options: blockGroup },
      { label: 'Trưởng phòng cụ thể', options: deptGroup },
    ];
  }
  if (action === 'review') {
    const filtered = roleGroup.filter(
      (r) =>
        r.roleCode !== 'ROLE_SECRETARY' &&
        ['ROLE_EMPLOYEE', 'ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(
          r.roleCode ?? '',
        ),
    );
    const legalDept = departments.find(
      (d) =>
        d.code === 'DEPT_PC' || d.name.toLowerCase().includes('pháp chế'),
    );
    const legalDeptHeadOpts = legalDept
      ? [{ label: `TP. ${legalDept.name}`, value: `dept:${legalDept.id}` }]
      : [];
    const legalUserOpts = stripRoleCode(
      userGroup.filter((u) => {
        const uid = Number(String(u.value).split(':')[1]);
        const user = users.find((x) => x.id === uid);
        const dept = user?.Department;
        return (
          dept?.code === 'DEPT_PC' ||
          dept?.name?.toLowerCase().includes('pháp chế')
        );
      }),
    );
    return [
      ...(legalDeptHeadOpts.length
        ? [{ label: 'Pháp chế', options: legalDeptHeadOpts }]
        : []),
      { label: 'Trưởng phòng cụ thể', options: deptGroup },
      { label: 'Vai trò có quyền xét duyệt', options: stripRoleCode(filtered) },
      ...(legalUserOpts.length
        ? [{ label: 'Nhân viên Pháp chế', options: legalUserOpts }]
        : [{ label: 'Người dùng cụ thể', options: stripRoleCode(userGroup) }]),
    ];
  }
  if (action === 'approve' || action === 'initial_sign') {
    const filtered = roleGroup.filter((r) =>
      ['ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(r.roleCode ?? ''),
    );
    return [
      { label: 'Theo vai trò (TP / GĐ)', options: stripRoleCode(filtered) },
      { label: 'Lãnh đạo', options: leadershipGroup },
      { label: 'Trưởng khối cụ thể', options: blockGroup },
      { label: 'Trưởng phòng cụ thể', options: deptGroup },
    ];
  }
  if (action === 'sign') {
    const directorRoles = roleGroup.filter((r) => r.roleCode === 'ROLE_DIRECTOR');
    const directorUsers = userGroup.filter((u) => u.roleCode === 'ROLE_DIRECTOR');
    return [
      { label: 'Theo vai trò (Lãnh đạo)', options: stripRoleCode(directorRoles) },
      { label: 'Lãnh đạo cấp cao', options: leadershipGroup },
      { label: 'Trưởng khối cụ thể', options: blockGroup },
      { label: 'Người dùng cụ thể', options: stripRoleCode(directorUsers) },
    ];
  }
  if (action === 'publish') {
    const forbiddenRoles = ['admin', 'superadmin', 'role_admin', 'role_superadmin'];
    const filtered = roleGroup.filter(
      (r) =>
        ['ROLE_SECRETARY', 'ROLE_MANAGER', 'ROLE_DIRECTOR'].includes(
          r.roleCode ?? '',
        ) && !forbiddenRoles.includes(String(r.roleCode).toLowerCase()),
    );
    return [
      { label: 'Theo vai trò', options: stripRoleCode(filtered) },
      { label: 'Lãnh đạo', options: leadershipGroup },
      { label: 'Trưởng khối cụ thể', options: blockGroup },
      { label: 'Trưởng phòng cụ thể', options: deptGroup },
    ];
  }
  return [
    { label: 'Lãnh đạo', options: leadershipGroup },
    { label: 'Trưởng khối', options: blockGroup },
    { label: 'Trưởng phòng', options: deptGroup },
    { label: 'Theo vai trò', options: stripRoleCode(roleGroup) },
  ];
}

export function isInvalidDepartmentHeadTarget(
  departments: Department[],
  departmentId?: number,
): boolean {
  if (!departmentId) return false;
  const dept = departments.find((d) => d.id === departmentId);
  if (!dept) return false;
  return dept.type !== 'department' || isExcludedTruongPhongCucThe(dept);
}
