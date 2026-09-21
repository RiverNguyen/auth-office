import React, { useState, useEffect } from "react";
import {
  Layout,
  Menu,
  Badge,
  Avatar,
  Dropdown,
  Breadcrumb,
  Drawer,
  Button,
  message,
} from "antd";
import {
  BellOutlined,
  UserOutlined,
  LogoutOutlined,
  MoonOutlined,
  SunOutlined,
  LeftOutlined,
  RightOutlined,
  BookOutlined,
  MenuOutlined,
  SwapOutlined,
  ShopOutlined,
  AppstoreOutlined,
} from "@ant-design/icons";
import { Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import { getMenuByRole } from "@/config/menuConfig";
import notificationService from "@/services/notificationService";
import { useWorkflowDesktopNotifications } from "@/hooks/useWorkflowDesktopNotifications";
import settingsService from "@/services/settingsService";
import authService from "@/services/authService";
import {
  firstReachableUrl,
  gatewayRememberUrls,
  redirectToSupplierLogin,
} from "@/utils/supplierAuth";
import {
  getSystemNotificationPermission,
  isSystemNotificationSupported,
  requestSystemNotificationPermission,
} from "@/utils/systemNotifications";
import logoImg from "@/assets/logo.png";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import MustChangePasswordModal from "@/components/auth/MustChangePasswordModal";

const { Sider, Content } = Layout;

const MOBILE_BREAKPOINT_QUERY = "(max-width: 768px)";
const NOTIF_PERMISSION_ASKED_KEY = "eoffice:notifPermissionAsked";

const breadcrumbMap: Record<string, string> = {
  admin: "Quản trị",
  dashboard: "Dashboard",
  users: "Người dùng",
  departments: "Phòng ban",
  positions: "Chức danh",
  roles: "Vai trò",
  permissions: "Phân quyền",
  workflows: "Luồng trình ký",
  settings: "Cài đặt",
  logs: "Nhật ký",
  documents: "Văn bản",
  create: "Tạo mới",
  edit: "Chỉnh sửa",
  approvals: "Xét duyệt",
  reviewing: "Chờ xét duyệt",
  signatures: "Ký duyệt",
  pending: "Đang chờ",
  publishing: "Ban hành",
  archive: "Tra cứu văn bản",
  all: "Tất cả",
  incoming: "Văn bản đến",
  outgoing: "Văn bản đi",
  reports: "Báo cáo",
  "ai-chat": "AI Chatbot",
  profile: "Hồ sơ cá nhân",
  notifications: "Thông báo",
  "document-types": "Loại văn bản",
  "org-chart": "Sơ đồ tổ chức",
  details: "Chi tiết",
  diagram: "Sơ đồ",
};

const AppLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [switchingApp, setSwitchingApp] = useState<"portal" | "supplier" | null>(
    null,
  );
  const isMobile = useMediaQuery(MOBILE_BREAKPOINT_QUERY);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, setUser } = useAuthStore();
  const {
    darkMode,
    toggleDarkMode,
    companyLogoUrl,
    setCompanyLogo,
    breadcrumbLabels,
    headerExtra,
  } = useUIStore();

  // Thông báo góc màn hình + badge + refetch danh sách (hook có polling nội bộ)
  useWorkflowDesktopNotifications(user, navigate, setUnreadCount);
  useEffect(() => {
    if (!user) return;
    const fetchCount = () => {
      notificationService
        .getNotifications(1, 1)
        .then((res) => setUnreadCount(res.metadata.unreadCount))
        .catch(() => {});
    };
    window.addEventListener("notification-updated", fetchCount);
    return () => window.removeEventListener("notification-updated", fetchCount);
  }, [user]);

  // Ask notification permission right after user enters app (one-time prompt).
  useEffect(() => {
    if (!user) return;
    if (!isSystemNotificationSupported()) return;
    const perm = getSystemNotificationPermission();
    if (perm !== "default") return;
    try {
      if (localStorage.getItem(NOTIF_PERMISSION_ASKED_KEY) === "1") return;
      localStorage.setItem(NOTIF_PERMISSION_ASKED_KEY, "1");
    } catch {
      // ignore storage issue and still try once in this session
    }
    void requestSystemNotificationPermission();
  }, [user?.id]);

  // Load company logo for sidebar
  useEffect(() => {
    if (!user || companyLogoUrl) return;
    // Fetch company settings — now accessible by all authenticated users
    settingsService
      .getByGroup("company")
      .then((group) => {
        const url = (group as any).logo_url as string | undefined;
        if (url) setCompanyLogo(url);
      })
      .catch(() => {
        /* ignore */
      });
  }, [user, companyLogoUrl, setCompanyLogo]);

  // Sync hồ sơ từ Supplier /me (tên, avatar, phòng ban, chức danh)
  useEffect(() => {
    if (!user) return;

    void (async () => {
      try {
        const p = await authService.getProfile();
        if (!p) return;
        const latest = useAuthStore.getState().user;
        if (!latest) return;

        const supplierProfile =
          p?.profile && typeof p.profile === "object" ? p.profile : {};

        // Gắn phòng ban / chức danh Supplier → user_org (position_id, Số NV…)
        void authService
          .syncSupplierOrg(supplierProfile as Record<string, unknown>)
          .catch(() => {});

        const departmentName =
          (typeof p.departmentName === "string" && p.departmentName.trim()) ||
          (typeof (supplierProfile as any).dept_name === "string" &&
            (supplierProfile as any).dept_name.trim()) ||
          latest.departmentName;

        const positionName =
          (typeof p.positionName === "string" && p.positionName.trim()) ||
          (typeof (supplierProfile as any).job_position_name === "string" &&
            (supplierProfile as any).job_position_name.trim()) ||
          latest.positionName;

        setUser({
          ...latest,
          fullName:
            p?.fullName ?? (supplierProfile as any).name ?? latest.fullName,
          displayName:
            p?.displayName ??
            (supplierProfile as any).displayName ??
            (supplierProfile as any).display_name ??
            (supplierProfile as any).name ??
            p?.fullName ??
            latest.displayName,
          email: p?.email ?? (supplierProfile as any).email ?? latest.email,
          phone:
            p?.phone ??
            (supplierProfile as any).phone ??
            (supplierProfile as any).tel ??
            (supplierProfile as any).mobile ??
            latest.phone,
          avatar:
            p?.avatarUrl ??
            (supplierProfile as any).avatarUrl ??
            (supplierProfile as any).avatar_url ??
            (supplierProfile as any).avatar ??
            (supplierProfile as any).image ??
            latest.avatar,
          departmentName,
          positionName,
          roleName: p?.roleName ?? (p as any)?.Role?.name ?? latest.roleName,
          profile: p?.profile ?? latest.profile,
          mustChangePassword: Boolean(
            p?.mustChangePassword ??
            (p as any)?.must_change_password ??
            latest.mustChangePassword,
          ),
        });
      } catch {
        /* ignore — có thể chưa có supplier token */
      }
    })();
  }, [user?.id]);

  // Keep permissions fresh so sidebar/routes reflect admin changes without requiring re-login.
  useEffect(() => {
    if (!user) return;
    const syncPermissions = () => {
      authService
        .getMyPermissions()
        .then((perms) => {
          const latestUser = useAuthStore.getState().user;
          if (!latestUser) return;
          if (!Array.isArray(perms)) return;
          const current = latestUser.permissions ?? [];
          const changed =
            current.length !== perms.length ||
            !perms.every((p) => current.includes(p)) ||
            !current.every((p) => perms.includes(p));
          if (changed) {
            setUser({ ...latestUser, permissions: perms });
          }
        })
        .catch(() => {
          /* ignore */
        });
    };

    syncPermissions();
    const intervalId = window.setInterval(syncPermissions, 15000);
    const onFocus = () => syncPermissions();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") syncPermissions();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [user?.id]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const menuItems = getMenuByRole(
    user.role,
    user.permissions,
    user.username || user.employeeId,
  );

  const antMenuItems = menuItems
    .filter((item) => !item.divider)
    .map((item) => ({
      key: item.key,
      icon: item.icon,
      label: item.label,
      onClick: () => {
        navigate(item.path);
        setMobileMenuOpen(false);
      },
    }));

  // Find active menu key — longest matching path wins
  const activeKey = (() => {
    const path = location.pathname;
    const validItems = menuItems.filter((item) => !item.divider && item.path);

    // 1. First check special cases where detail pages don't follow the menu path structure
    if (path.startsWith("/signatures/")) return "signing";
    if (path.startsWith("/approvals/reviewing/")) return "reviewing";
    if (path.startsWith("/publishing/pending/")) return "publishing";

    // 2. Handle document detail/edit (should match 'my-docs' unless it's 'create-doc')
    if (path.startsWith("/documents/") && path !== "/documents/create")
      return "my-docs";

    // 3. Standard direct or sub-path match (longest match wins)
    const matched = validItems
      .filter((item) => path === item.path || path.startsWith(item.path + "/"))
      .sort((a, b) => b.path.length - a.path.length);

    return matched[0]?.key || "dashboard";
  })();

  const handleSsoSwitch = async (appCode: "portal" | "supplier") => {
    if (switchingApp) return;
    setSwitchingApp(appCode);
    try {
      // Remember the new software on the hub when its session cookie can be sent.
      // If that hop is missing, keep the working switch path.
      const probe = await fetch("/api/v1/auth/sso/remember-go?probe=1", {
        credentials: "include",
        cache: "no-store",
      }).catch(() => null);
      if (probe?.ok) {
        const hop = await firstReachableUrl(gatewayRememberUrls(appCode));
        if (hop) {
          window.location.assign(hop);
          return;
        }
      }
      const res = await authService.ssoSwitch(appCode);
      window.location.assign(res.redirect_url);
    } catch (err: any) {
      const apiMessage =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Không thể chuyển hệ thống. Vui lòng thử lại.";
      message.error(apiMessage);
      setSwitchingApp(null);
    }
  };

  const userMenuItems = [
    {
      key: "profile",
      icon: <UserOutlined />,
      label: "Hồ sơ cá nhân",
      onClick: () => navigate("/profile"),
    },
    {
      key: "theme",
      icon: darkMode ? <SunOutlined /> : <MoonOutlined />,
      label: darkMode ? "Chế độ sáng" : "Chế độ tối",
      onClick: toggleDarkMode,
    },
    {
      key: "guide",
      icon: <BookOutlined />,
      label: "Hướng dẫn sử dụng",
      onClick: () => window.open("/huong-dan-su-dung.html", "_blank"),
    },
    { type: "divider" as const },
    {
      key: "switch-system",
      icon: <SwapOutlined />,
      label: "Chuyển hệ thống",
      disabled: Boolean(switchingApp),
      children: [
        {
          key: "switch-supplier",
          icon: <ShopOutlined />,
          label:
            switchingApp === "supplier" ? "Đang chuyển..." : "Supplier",
          disabled: Boolean(switchingApp),
          onClick: () => handleSsoSwitch("supplier"),
        },
        {
          key: "switch-portal",
          icon: <AppstoreOutlined />,
          label: switchingApp === "portal" ? "Đang chuyển..." : "Portal",
          disabled: Boolean(switchingApp),
          onClick: () => handleSsoSwitch("portal"),
        },
      ],
    },
    { type: "divider" as const },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: "Đăng xuất",
      danger: true,
      onClick: async () => {
        try {
          await authService.logout();
        } catch {
          /* ignore */
        }
        logout();
        redirectToSupplierLogin({ force: true });
      },
    },
  ];

  // Generate breadcrumb from path
  const pathSegments = location.pathname.split("/").filter(Boolean);

  // Check if a path is a valid menu route for the current user
  const findMenuItemByPath = (path: string) => {
    return menuItems.find((item) => item.path === path);
  };

  const getBreadcrumbLabel = (seg: string, fullPath: string) => {
    const isIdSegment = /^\d+$/.test(seg);

    if (isIdSegment) {
      return "Chi tiết";
    }

    // 1. Try to find label from role-based menu
    const menuItem = findMenuItemByPath(fullPath);
    if (menuItem) return menuItem.label;

    // 2. Custom labels from uiStore (e.g., document number for an ID segment)
    if (breadcrumbLabels[seg]) {
      return breadcrumbLabels[seg];
    }

    // 3. Fallback to static mapping
    return breadcrumbMap[seg] || seg;
  };

  const breadcrumbItems = pathSegments.map((seg, idx) => {
    let url = "/" + pathSegments.slice(0, idx + 1).join("/");
    const isLast = idx === pathSegments.length - 1;
    const label = getBreadcrumbLabel(seg, url);

    // Custom URL for archive sub-segments to point back to the tab
    if (url === "/archive/all") url = "/archive?tab=all";
    if (url === "/archive/incoming") url = "/archive?tab=incoming";
    if (url === "/archive/outgoing") url = "/archive?tab=outgoing";

    // Only link if it's not the last segment AND it's a valid menu route
    // OR if it's a known top-level path that we want to support
    const validMenu = findMenuItemByPath(url);

    // USER REQUEST: Special case for /archive - make it non-clickable root
    const isArchiveRoot = url === "/archive";
    const isLinkable =
      !isLast && (validMenu || url === "/dashboard") && !isArchiveRoot;

    return {
      title: isLinkable ? <Link to={url}>{label}</Link> : label,
    };
  });

  const sidebarLogoCollapsed = isMobile ? false : collapsed;

  const sidebarNav = (
    <>
      <div
        className={`sidebar-logo ${sidebarLogoCollapsed ? "collapsed" : ""}`}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
          }}
        >
          <img
            src={logoImg}
            alt="Bateco Logo"
            style={{
              height: sidebarLogoCollapsed ? 36 : 42,
              width: "auto",
              objectFit: "contain",
              flex: "0 0 auto",
            }}
          />
          {!sidebarLogoCollapsed && (
            <h2
              style={{
                margin: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              <span>BATECO</span>
            </h2>
          )}
          {sidebarLogoCollapsed && !companyLogoUrl && !logoImg && (
            <h2 style={{ margin: 0 }}>
              <span>B</span>
            </h2>
          )}
        </div>
        {!isMobile && (
          <div
            className="sidebar-toggle"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Thu gọn menu"
          >
            {collapsed ? <RightOutlined /> : <LeftOutlined />}
          </div>
        )}
      </div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[activeKey]}
        items={antMenuItems}
        style={{ borderRight: 0, marginTop: 8, flex: 1 }}
      />
      <div className="sidebar-footer">
        <div className="sidebar-footer-row">
          <Dropdown
            menu={{ items: userMenuItems }}
            placement="topLeft"
            trigger={["click"]}
          >
            <div className="sidebar-user">
              <Avatar
                src={user.avatar}
                icon={!user.avatar ? <UserOutlined /> : undefined}
                size={sidebarLogoCollapsed ? 32 : 40}
                style={{
                  backgroundColor: user.avatar ? undefined : "#1677ff",
                  flexShrink: 0,
                }}
              />
              {!sidebarLogoCollapsed && (
                <div className="sidebar-user-info">
                  <div className="sidebar-user-name">
                    {user.displayName ?? user.roleName ?? user.fullName}
                  </div>
                  <div className="sidebar-user-role">
                    {user.positionName ?? user.roleName}
                  </div>
                </div>
              )}
            </div>
          </Dropdown>

          {user.role !== "ADMIN" && (
            <Badge count={unreadCount} size="small">
              <div
                className="header-notification"
                onClick={() => navigate("/notifications")}
              >
                <BellOutlined style={{ fontSize: 18 }} />
              </div>
            </Badge>
          )}
        </div>
      </div>
    </>
  );

  const mainMarginLeft = isMobile ? 0 : collapsed ? 80 : 256;

  return (
    <Layout className="app-layout">
      {!isMobile && (
        <Sider
          trigger={null}
          collapsible
          collapsed={collapsed}
          width={256}
          collapsedWidth={80}
          theme="dark"
        >
          {sidebarNav}
        </Sider>
      )}

      <Drawer
        rootClassName="app-mobile-nav-drawer"
        title="Danh mục"
        placement="right"
        width={280}
        open={isMobile && mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        destroyOnClose={false}
        styles={{ body: { padding: 0 } }}
      >
        <div className="app-mobile-drawer-sidebar">{sidebarNav}</div>
      </Drawer>

      <Layout
        style={{
          marginLeft: mainMarginLeft,
          transition: "margin-left 0.3s ease",
        }}
      >
        {isMobile && (
          <div className="app-mobile-topbar">
            <span className="app-mobile-topbar-title">E-Office Bateco</span>
            <Button
              type="text"
              icon={<MenuOutlined style={{ fontSize: 18 }} />}
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở danh mục"
            />
          </div>
        )}
        <Content className={`app-content ${collapsed ? "collapsed" : ""}`}>
          {(() => {
            const p = location.pathname;
            const hideBreadcrumb =
              p === "/ai-chat" ||
              p === "/notifications" ||
              p === "/profile" ||
              p === "/archive/reports" ||
              p.startsWith("/archive/reports/");

            return (
              !hideBreadcrumb &&
              p !== "/dashboard" &&
              p !== "/admin/dashboard" &&
              p !== "/admin/settings"
            );
          })() && (
            <div
              className="page-header-v2"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <Breadcrumb
                  style={{ marginBottom: 0 }}
                  items={breadcrumbItems}
                />
              </div>
              {headerExtra && (
                <div className="page-header-extra">{headerExtra}</div>
              )}
            </div>
          )}
          <Outlet />
        </Content>
      </Layout>
      <MustChangePasswordModal />
    </Layout>
  );
};

export default AppLayout;
