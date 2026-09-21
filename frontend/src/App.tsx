import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ConfigProvider, App as AntApp, theme as antdTheme } from "antd";
import viVN from "antd/locale/vi_VN";

import { lightTheme, darkTheme } from "@/config/theme";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import authService from "@/services/authService";
import { clearAuthTokens } from "@/utils/authTokenStorage";
import AppLayout from "@/layouts/AppLayout";

// ─── Auth (public) ───
import RedirectToSupplierLogin from "@/pages/auth/RedirectToSupplierLogin";
import SsoCallbackPage from "@/pages/auth/SsoCallbackPage";
import SsoLeavePage from "@/pages/auth/SsoLeavePage";
import ForgotPasswordPage from "@/pages/auth/ForgotPasswordPage";

// ─── Admin pages ───
import AdminDashboard from "@/pages/admin/dashboard/AdminDashboard";
import UserListPage from "@/pages/admin/users/UserListPage";
import { UserCreatePage, UserEditPage } from "@/pages/admin/users/UserFormPage";
import CustomerListPage from "@/pages/admin/customers/CustomerListPage";
import DepartmentListPage from "@/pages/admin/departments/DepartmentListPage";
import DepartmentDiagramPage from "@/pages/admin/departments/DepartmentDiagramPage";
import PositionListPage from "@/pages/admin/positions/PositionListPage";
import RoleListPage from "@/pages/admin/roles/RoleListPage";
import PermissionMatrixPage from "@/pages/admin/permissions/PermissionMatrixPage";
// import DomainListPage from '@/pages/admin/domains/DomainListPage';
import WorkflowListPage, {
  WorkflowCreatePage,
} from "@/pages/admin/workflows/WorkflowPages";
import WorkflowDetailPage from "@/pages/admin/workflows/WorkflowDetailPage";
import SettingsPage from "@/pages/admin/settings/SettingsPage";
import LogPage from "@/pages/admin/logs/LogPage";
import DocumentTypesPage from "@/pages/admin/document-types/DocumentTypesPage";

// ─── Employee pages ───
import UserDashboard from "@/pages/employee/dashboard/UserDashboard";
import DocumentListPage from "@/pages/employee/documents/DocumentListPage";
import DocumentCreatePage from "@/pages/employee/documents/DocumentCreatePage";
import DocumentEditPage from "@/pages/employee/documents/DocumentEditPage";
import DocumentDetailPage from "@/pages/employee/documents/DocumentDetailPage";
import ApprovalPage from "@/pages/employee/approvals/ApprovalPage";
import PublishPendingPage from "@/pages/employee/approvals/PublishPendingPage";
import SignaturePendingPage from "@/pages/employee/signatures/SignaturePendingPage";
import SignatureDetailPage from "@/pages/employee/signatures/SignatureDetailPage";

// ─── Shared pages ───
import ProfilePage from "@/pages/shared/profile/ProfilePage";
import ArchivePage from "@/pages/shared/archive/ArchivePage";
import ReportPage from "@/pages/shared/archive/ReportPage";
import AIChatPage from "@/pages/shared/ai/AIChatPage";
import NotificationsPage from "@/pages/shared/notifications/NotificationsPage";
import Error403Page from "@/pages/shared/error/Error403Page";

// ─── Auth Guard — validates JWT token on every route access ───
const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  roles?: string[];
  permissions?: string[];
}> = ({ children, roles, permissions }) => {
  const { isAuthenticated, user, sessionReady } = useAuthStore();

  if (!sessionReady) return null;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!user) return <Navigate to="/login" replace />;

  // 1. Permission check: ALWAYS check if screen requires specific permissions
  if (permissions && permissions.length > 0) {
    const userPerms = new Set(user.permissions || []);
    if (!permissions.some((p) => userPerms.has(p))) {
      return <Navigate to="/403" replace />;
    }
  }

  // 2. Role check: Only if explicitly required
  if (roles && roles.length > 0) {
    const normalizedUserRole = user.role.startsWith("ROLE_")
      ? user.role.substring(5)
      : user.role;
    const normalizedRoles = roles.map((r) =>
      r.startsWith("ROLE_") ? r.substring(5) : r,
    );
    if (!normalizedRoles.includes(normalizedUserRole)) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  return <>{children}</>;
};

const A = ["ADMIN"]; // Admin only

const HomeRedirect: React.FC = () => {
  const { sessionReady, isAuthenticated, user } = useAuthStore();
  if (!sessionReady) return null;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return (
    <Navigate
      to={user.role === "ADMIN" ? "/admin/dashboard" : "/dashboard"}
      replace
    />
  );
};

const DashboardHome: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  if (user?.role === "DIRECTOR") {
    return <Navigate to="/archive/reports" replace />;
  }
  return <UserDashboard />;
};

const SessionBootstrap: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const setSessionReady = useAuthStore((s) => s.setSessionReady);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      clearAuthTokens();
      try {
        const user = await authService.getSession();
        if (!cancelled) useAuthStore.getState().login(user);
      } catch {
        if (!cancelled) {
          useAuthStore.setState({
            user: null,
            token: null,
            isAuthenticated: false,
            sessionReady: true,
          });
        }
      } finally {
        if (!cancelled) setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setSessionReady]);

  return <>{children}</>;
};

const App: React.FC = () => {
  const { darkMode } = useUIStore();
  const currentTheme = {
    ...(darkMode ? darkTheme : lightTheme),
    algorithm: darkMode ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
  };
  return (
    <ConfigProvider theme={currentTheme} locale={viVN}>
      <AntApp>
        <BrowserRouter
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <SessionBootstrap>
          <Routes>
            {/* ─── Public ─── */}
            <Route path="/login" element={<RedirectToSupplierLogin />} />
            <Route path="/sso/callback" element={<SsoCallbackPage />} />
            <Route path="/sso/error" element={<SsoCallbackPage />} />
            <Route path="/sso/leave" element={<SsoLeavePage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* ─── Protected (with Layout) ─── */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Dashboard */}
              <Route path="/dashboard" element={<DashboardHome />} />
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute roles={A} permissions={["ADMIN_DASHBOARD"]}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />

              {/* ─── ADMIN: User Management ─── */}
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute roles={A} permissions={["USER_VIEW"]}>
                    <UserListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/customers"
                element={
                  <ProtectedRoute roles={A} permissions={["USER_VIEW"]}>
                    <CustomerListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users/create"
                element={
                  <ProtectedRoute roles={A} permissions={["USER_CREATE"]}>
                    <UserCreatePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users/:id/edit"
                element={
                  <ProtectedRoute roles={A} permissions={["USER_UPDATE"]}>
                    <UserEditPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── ADMIN: Organization ─── */}
              <Route
                path="/admin/departments"
                element={
                  <ProtectedRoute roles={A} permissions={["DEPT_VIEW"]}>
                    <DepartmentListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/departments/:id/diagram"
                element={<DepartmentDiagramPage />}
              />
              <Route
                path="/admin/positions"
                element={
                  <ProtectedRoute roles={A} permissions={["DEPT_VIEW"]}>
                    <PositionListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/roles"
                element={
                  <ProtectedRoute roles={A} permissions={["ROLE_VIEW"]}>
                    <RoleListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/permissions"
                element={
                  <ProtectedRoute roles={A} permissions={["PERM_MANAGE"]}>
                    <PermissionMatrixPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── ADMIN: Workflow ─── */}
              <Route
                path="/admin/workflows"
                element={
                  <ProtectedRoute permissions={["WORKFLOW_MANAGE"]}>
                    <WorkflowListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/workflows/create"
                element={
                  <ProtectedRoute permissions={["WORKFLOW_MANAGE"]}>
                    <WorkflowCreatePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/workflows/:id"
                element={
                  <ProtectedRoute permissions={["WORKFLOW_MANAGE"]}>
                    <WorkflowDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/workflows/:id/edit"
                element={
                  <ProtectedRoute permissions={["WORKFLOW_MANAGE"]}>
                    <WorkflowCreatePage />
                  </ProtectedRoute>
                }
              />

              {/* ─── ADMIN: Settings & Logs ─── */}
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute roles={A} permissions={["PERM_MANAGE"]}>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/logs"
                element={
                  <ProtectedRoute roles={A} permissions={["SYSTEM_LOG"]}>
                    <LogPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── ADMIN: Doc Types ─── */}
              <Route
                path="/admin/document-types"
                element={
                  <ProtectedRoute permissions={["WORKFLOW_MANAGE", "DOC_TYPE_CREATE", "DOC_TYPE_UPDATE", "DOC_TYPE_DELETE"]}>
                    <DocumentTypesPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── EMPLOYEE: Documents ─── */}
              <Route
                path="/documents"
                element={
                  <ProtectedRoute permissions={["DOC_VIEW"]}>
                    <DocumentListPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/create"
                element={
                  <ProtectedRoute permissions={["DOC_CREATE"]}>
                    <DocumentCreatePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/upload"
                element={
                  <ProtectedRoute permissions={["DOC_CREATE"]}>
                    <DocumentCreatePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/:id/edit"
                element={
                  <ProtectedRoute permissions={["DOC_CREATE"]}>
                    <DocumentEditPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents/:id"
                element={
                  <ProtectedRoute permissions={["DOC_VIEW"]}>
                    <DocumentDetailPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── Approvals / Publishing ─── */}
              <Route
                path="/approvals/reviewing"
                element={
                  <ProtectedRoute permissions={["DOC_APPROVE"]}>
                    <ApprovalPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/publishing/pending"
                element={
                  <ProtectedRoute permissions={["DOC_PUBLISH"]}>
                    <PublishPendingPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── Signature ─── */}
              <Route
                path="/signatures/pending"
                element={
                  <ProtectedRoute permissions={["DOC_SIGN"]}>
                    <SignaturePendingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/signatures/:id"
                element={
                  <ProtectedRoute permissions={["DOC_SIGN"]}>
                    <SignatureDetailPage />
                  </ProtectedRoute>
                }
              />

              {/* ─── SHARED ─── */}
              <Route path="/archive" element={<ArchivePage />} />
              <Route path="/archive/all/:id" element={<DocumentDetailPage />} />
              <Route
                path="/archive/incoming/:id"
                element={<DocumentDetailPage />}
              />
              <Route
                path="/archive/outgoing/:id"
                element={<DocumentDetailPage />}
              />
              <Route path="/archive/reports" element={<ReportPage />} />

              {/* ─── Contextual detail views (proper breadcrumbs) ─── */}
              <Route
                path="/approvals/reviewing/:id"
                element={<DocumentDetailPage />}
              />
              <Route
                path="/signatures/pending/:id"
                element={<DocumentDetailPage />}
              />
              <Route
                path="/publishing/pending/:id"
                element={<DocumentDetailPage />}
              />
              <Route path="/ai-chat" element={<AIChatPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>

            {/* Default */}
            <Route path="/403" element={<Error403Page />} />
            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </SessionBootstrap>
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  );
};

export default App;
