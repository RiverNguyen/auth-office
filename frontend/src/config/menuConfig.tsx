import {
    DashboardOutlined,
    FileTextOutlined,
    PlusCircleOutlined,
    CheckCircleOutlined,
    EditOutlined,
    SendOutlined,
    SearchOutlined,
    RobotOutlined,
    UserOutlined,
    ApartmentOutlined,
    IdcardOutlined,
    NodeIndexOutlined,
    SettingOutlined,
    AuditOutlined,
    FileSearchOutlined,
    BarChartOutlined,
    BellOutlined,
    FolderOpenOutlined,
} from '@ant-design/icons';
import React from 'react';
import type { Role } from '@/types';

export interface MenuItem {
    key: string;
    icon: React.ReactNode;
    label: string;
    path: string;
    divider?: boolean;
    /** Permission codes — any match shows this item (OR logic) */
    requiredPermissions?: string[];
}

const ADMIN_MENU: MenuItem[] = [
    { key: 'dashboard-admin', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/admin/dashboard', requiredPermissions: ['ADMIN_DASHBOARD'] },
    { key: 'divider-1', icon: null as never, label: '', path: '', divider: true },
    { key: 'users', icon: React.createElement(UserOutlined), label: 'Quản lý người dùng', path: '/admin/users', requiredPermissions: ['USER_VIEW'] },
    { key: 'customers', icon: React.createElement(UserOutlined), label: 'Khách hàng', path: '/admin/customers', requiredPermissions: ['USER_VIEW'] },
    { key: 'departments', icon: React.createElement(ApartmentOutlined), label: 'Phòng ban', path: '/admin/departments', requiredPermissions: ['DEPT_VIEW'] },
    { key: 'positions', icon: React.createElement(IdcardOutlined), label: 'Chức danh', path: '/admin/positions', requiredPermissions: ['DEPT_VIEW'] },
    { key: 'divider-2', icon: null as never, label: '', path: '', divider: true },
    { key: 'doc-types', icon: React.createElement(FileSearchOutlined), label: 'Loại văn bản', path: '/admin/document-types', requiredPermissions: ['WORKFLOW_MANAGE'] },
    { key: 'workflows', icon: React.createElement(NodeIndexOutlined), label: 'Luồng trình ký', path: '/admin/workflows', requiredPermissions: ['WORKFLOW_MANAGE'] },
    { key: 'divider-3', icon: null as never, label: '', path: '', divider: true },
    { key: 'settings', icon: React.createElement(SettingOutlined), label: 'Cài đặt hệ thống', path: '/admin/settings', requiredPermissions: ['PERM_MANAGE'] },
    { key: 'logs', icon: React.createElement(AuditOutlined), label: 'Nhật ký hệ thống', path: '/admin/logs', requiredPermissions: ['SYSTEM_LOG'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
];

const DIRECTOR_MENU: MenuItem[] = [
    { key: 'dashboard', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/archive/reports' },
    { key: 'divider-1', icon: null as never, label: '', path: '', divider: true },
    { key: 'my-docs', icon: React.createElement(FileTextOutlined), label: 'Văn bản của tôi', path: '/documents', requiredPermissions: ['DOC_VIEW'] },
    { key: 'create-doc', icon: React.createElement(PlusCircleOutlined), label: 'Tạo văn bản', path: '/documents/create', requiredPermissions: ['DOC_CREATE'] },
    { key: 'signing', icon: React.createElement(EditOutlined), label: 'Chờ ký duyệt', path: '/signatures/pending', requiredPermissions: ['DOC_SIGN'] },
    { key: 'publishing', icon: React.createElement(SendOutlined), label: 'Chờ ban hành', path: '/publishing/pending', requiredPermissions: ['DOC_PUBLISH'] },
    { key: 'divider-2', icon: null as never, label: '', path: '', divider: true },
    { key: 'archive', icon: React.createElement(SearchOutlined), label: 'Tra cứu văn bản', path: '/archive', requiredPermissions: ['DOC_VIEW'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
    { key: 'ai-chat', icon: React.createElement(RobotOutlined), label: 'Trợ lý AI', path: '/ai-chat' },
];

const MANAGER_MENU: MenuItem[] = [
    { key: 'dashboard', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/dashboard' },
    { key: 'divider-1', icon: null as never, label: '', path: '', divider: true },
    { key: 'my-docs', icon: React.createElement(FileTextOutlined), label: 'Văn bản của tôi', path: '/documents', requiredPermissions: ['DOC_VIEW'] },
    { key: 'create-doc', icon: React.createElement(PlusCircleOutlined), label: 'Tạo văn bản', path: '/documents/create', requiredPermissions: ['DOC_CREATE'] },
    { key: 'signing', icon: React.createElement(EditOutlined), label: 'Chờ ký duyệt', path: '/signatures/pending', requiredPermissions: ['DOC_SIGN'] },
    { key: 'publishing', icon: React.createElement(SendOutlined), label: 'Chờ ban hành', path: '/publishing/pending', requiredPermissions: ['DOC_PUBLISH'] },
    { key: 'divider-2', icon: null as never, label: '', path: '', divider: true },
    { key: 'archive', icon: React.createElement(SearchOutlined), label: 'Tra cứu văn bản', path: '/archive', requiredPermissions: ['DOC_VIEW'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
    { key: 'reports', icon: React.createElement(BarChartOutlined), label: 'Báo cáo', path: '/archive/reports', requiredPermissions: ['REPORT_VIEW'] },
    { key: 'ai-chat', icon: React.createElement(RobotOutlined), label: 'Trợ lý AI', path: '/ai-chat' },
];

const SECRETARY_MENU: MenuItem[] = [
    { key: 'dashboard', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/dashboard' },
    { key: 'divider-1', icon: null as never, label: '', path: '', divider: true },
    { key: 'my-docs', icon: React.createElement(FileTextOutlined), label: 'Văn bản của tôi', path: '/documents', requiredPermissions: ['DOC_VIEW'] },
    { key: 'create-doc', icon: React.createElement(PlusCircleOutlined), label: 'Tạo văn bản', path: '/documents/create', requiredPermissions: ['DOC_CREATE'] },
    { key: 'reviewing', icon: React.createElement(CheckCircleOutlined), label: 'Chờ xét duyệt', path: '/approvals/reviewing', requiredPermissions: ['DOC_APPROVE'] },
    { key: 'publishing', icon: React.createElement(SendOutlined), label: 'Chờ ban hành', path: '/publishing/pending', requiredPermissions: ['DOC_PUBLISH'] },
    { key: 'divider-2', icon: null as never, label: '', path: '', divider: true },
    { key: 'archive', icon: React.createElement(SearchOutlined), label: 'Tra cứu văn bản', path: '/archive', requiredPermissions: ['DOC_VIEW'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
    { key: 'ai-chat', icon: React.createElement(RobotOutlined), label: 'Trợ lý AI', path: '/ai-chat' },
];

const EMPLOYEE_MENU: MenuItem[] = [
    { key: 'dashboard', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/dashboard' },
    { key: 'divider-1', icon: null as never, label: '', path: '', divider: true },
    { key: 'my-docs', icon: React.createElement(FileTextOutlined), label: 'Văn bản của tôi', path: '/documents', requiredPermissions: ['DOC_VIEW'] },
    { key: 'create-doc', icon: React.createElement(PlusCircleOutlined), label: 'Tạo văn bản', path: '/documents/create', requiredPermissions: ['DOC_CREATE'] },
    { key: 'divider-2', icon: null as never, label: '', path: '', divider: true },
    { key: 'archive', icon: React.createElement(SearchOutlined), label: 'Tra cứu văn bản', path: '/archive', requiredPermissions: ['DOC_VIEW'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
    { key: 'ai-chat', icon: React.createElement(RobotOutlined), label: 'Trợ lý AI', path: '/ai-chat' },
];

/** 
 * Master list of all functional menu items in the system.
 * Used for the hybrid permission model ONLY for Custom Roles.
 */
const MASTER_FUNCTIONAL_MENU: MenuItem[] = [
    { key: 'users', icon: React.createElement(UserOutlined), label: 'Quản lý người dùng', path: '/admin/users', requiredPermissions: ['USER_VIEW'] },
    { key: 'customers', icon: React.createElement(UserOutlined), label: 'Khách hàng', path: '/admin/customers', requiredPermissions: ['USER_VIEW'] },
    { key: 'departments', icon: React.createElement(ApartmentOutlined), label: 'Phòng ban', path: '/admin/departments', requiredPermissions: ['DEPT_VIEW'] },
    { key: 'positions', icon: React.createElement(IdcardOutlined), label: 'Chức danh', path: '/admin/positions', requiredPermissions: ['DEPT_VIEW'] },
    { key: 'doc-types', icon: React.createElement(FileSearchOutlined), label: 'Loại văn bản', path: '/admin/document-types', requiredPermissions: ['WORKFLOW_MANAGE'] },
    { key: 'workflows', icon: React.createElement(NodeIndexOutlined), label: 'Luồng trình ký', path: '/admin/workflows', requiredPermissions: ['WORKFLOW_MANAGE'] },
    { key: 'settings', icon: React.createElement(SettingOutlined), label: 'Cài đặt hệ thống', path: '/admin/settings', requiredPermissions: ['PERM_MANAGE'] },
    { key: 'logs', icon: React.createElement(AuditOutlined), label: 'Nhật ký hệ thống', path: '/admin/logs', requiredPermissions: ['SYSTEM_LOG'] },
    
    { key: 'my-docs', icon: React.createElement(FileTextOutlined), label: 'Văn bản của tôi', path: '/documents', requiredPermissions: ['DOC_VIEW'] },
    { key: 'create-doc', icon: React.createElement(PlusCircleOutlined), label: 'Tạo văn bản', path: '/documents/create', requiredPermissions: ['DOC_CREATE'] },
    { key: 'reviewing', icon: React.createElement(CheckCircleOutlined), label: 'Chờ xét duyệt', path: '/approvals/reviewing', requiredPermissions: ['DOC_APPROVE'] },
    { key: 'signing', icon: React.createElement(EditOutlined), label: 'Chờ ký duyệt', path: '/signatures/pending', requiredPermissions: ['DOC_SIGN'] },
    { key: 'publishing', icon: React.createElement(SendOutlined), label: 'Chờ ban hành', path: '/publishing/pending', requiredPermissions: ['DOC_PUBLISH'] },
    { key: 'archive', icon: React.createElement(SearchOutlined), label: 'Tra cứu văn bản', path: '/archive', requiredPermissions: ['DOC_VIEW'] },
    { key: 'repository', icon: React.createElement(FolderOpenOutlined), label: 'Kho văn bản', path: '/repository' },
    { key: 'reports', icon: React.createElement(BarChartOutlined), label: 'Báo cáo', path: '/archive/reports', requiredPermissions: ['REPORT_VIEW'] },
    { key: 'ai-chat', icon: React.createElement(RobotOutlined), label: 'Trợ lý AI', path: '/ai-chat' },
];

const COMMON_BOTTOM: MenuItem[] = [
    { key: 'divider-bottom', icon: null as never, label: '', path: '', divider: true },
    { key: 'notifications', icon: React.createElement(BellOutlined), label: 'Thông báo', path: '/notifications' },
    { key: 'profile', icon: React.createElement(UserOutlined), label: 'Hồ sơ cá nhân', path: '/profile' },
];

function filterByPermissions(items: MenuItem[], permSet: Set<string>): MenuItem[] {
    return items.filter((item) => {
        if (item.divider) return true;
        if (!item.requiredPermissions || item.requiredPermissions.length === 0) return true;
        return item.requiredPermissions.some((p) => permSet.has(p));
    });
}

export function getMenuByRole(role: Role, userPermissions?: string[]): MenuItem[] {
    const normalizedRole = role.toUpperCase();
    const permSet = new Set(userPermissions || []);
    const systemRoleMenus: Record<string, MenuItem[]> = {
        ADMIN: ADMIN_MENU,
        DIRECTOR: DIRECTOR_MENU,
        MANAGER: MANAGER_MENU,
        SECRETARY: SECRETARY_MENU,
        EMPLOYEE: EMPLOYEE_MENU,
        CUSTOMER: EMPLOYEE_MENU,
    };

    const common = normalizedRole === 'ADMIN'
        ? COMMON_BOTTOM.filter(item => item.key !== 'notifications')
        : COMMON_BOTTOM;

    // 1. If it's a standard system role, use base menu + merge extra items allowed by permissions.
    if (systemRoleMenus[normalizedRole]) {
        let systemMenu = systemRoleMenus[normalizedRole];
        // AI Chat removal for Admin as requested earlier
        if (normalizedRole === 'ADMIN') {
            systemMenu = systemMenu.filter(m => m.key !== 'ai-chat');
        }
        const filteredSystemMenu = filterByPermissions(systemMenu, permSet);
        // Admin: menu đã gồm mục văn bản theo quyền — không gộp thêm MASTER (tránh trùng / lộn thứ tự).
        if (normalizedRole === 'ADMIN') {
            return [...filteredSystemMenu, ...common];
        }

        const authorizedFunctionalItems = filterByPermissions(MASTER_FUNCTIONAL_MENU, permSet);
        const merged = new Map<string, MenuItem>();
        filteredSystemMenu.forEach((item) => merged.set(item.key, item));
        authorizedFunctionalItems.forEach((item) => {
            if (!merged.has(item.key)) merged.set(item.key, item);
        });

        const finalSystemItems = Array.from(merged.values());
        return [...finalSystemItems, ...common];
    }

    // 2. If it's a Custom Role, use the dynamic hybrid logic
    const authorizedFunctionalItems = filterByPermissions(MASTER_FUNCTIONAL_MENU, permSet);

    // Merge logic for custom roles: Dashboard (dynamic) + Authorized items
    const mergedMenuMap = new Map<string, MenuItem>();
    
    // Always provide a base dashboard even for custom roles
    mergedMenuMap.set('dashboard', { key: 'dashboard', icon: React.createElement(DashboardOutlined), label: 'Trang chủ', path: '/dashboard' });
    
    authorizedFunctionalItems.forEach(item => mergedMenuMap.set(item.key, item));

    const finalFunctionalList = Array.from(mergedMenuMap.values());
    const filtered = filterByPermissions(finalFunctionalList, permSet);

    return [...filtered, ...common];
}
