import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthState, User } from '@/types';
import { clearAuthTokens } from '@/utils/authTokenStorage';

// Demo users for each role
export const DEMO_USERS: Record<string, User> = {
    admin: {
        id: 'admin',
        employeeId: 'NV-0001',
        fullName: 'Nguyễn Quản Trị',
        email: 'admin@dms.vn',
        phone: '0901234567',
        role: 'ADMIN',
        roleName: 'Quản trị viên',
        departmentName: 'Phòng IT',
        positionName: 'Quản trị viên hệ thống',
        isActive: true,
    },
    director: {
        id: 'director',
        employeeId: 'NV-0002',
        fullName: 'Trần Văn Giám Đốc',
        email: 'giamdoc@dms.vn',
        phone: '0902345678',
        role: 'DIRECTOR',
        roleName: 'Giám đốc',
        departmentName: 'Ban Giám đốc',
        positionName: 'Giám đốc',
        isActive: true,
    },
    manager: {
        id: 'manager',
        employeeId: 'NV-0003',
        fullName: 'Lê Thị Trưởng Phòng',
        email: 'truongphong@dms.vn',
        phone: '0903456789',
        role: 'MANAGER',
        roleName: 'Trưởng phòng',
        departmentName: 'Phòng Hành chính',
        positionName: 'Trưởng phòng',
        isActive: true,
    },
    employee: {
        id: 'employee',
        employeeId: 'NV-0005',
        fullName: 'Hoàng Văn Nhân Viên',
        email: 'nhanvien@dms.vn',
        phone: '0905678901',
        role: 'EMPLOYEE',
        roleName: 'Nhân viên',
        departmentName: 'Phòng IT',
        positionName: 'Chuyên viên',
        isActive: true,
    },
    external: {
        id: 'external',
        employeeId: 'EXT-0001',
        fullName: 'Người dùng ngoài',
        email: 'external@dms.vn',
        phone: '0906789012',
        role: 'CUSTOMER',
        roleName: 'Người dùng ngoài',
        departmentName: 'Bên ngoài',
        positionName: 'Khách',
        isActive: true,
    },
};

export const useAuthStore = create<AuthState>()(
    persist(
        (set, get) => ({
            user: null,
            token: null,
            isAuthenticated: false,
            sessionReady: false,
            login: (user: User, token?: string) => {
                set({
                    user,
                    token: token ?? null,
                    isAuthenticated: true,
                    sessionReady: true,
                });
            },
            logout: () => {
                clearAuthTokens();
                set({
                    user: null,
                    token: null,
                    isAuthenticated: false,
                    sessionReady: true,
                });
            },
            setUser: (user: User | null) => set({ user }),
            setSessionReady: (sessionReady: boolean) => set({ sessionReady }),
            checkAuth: (): boolean => get().isAuthenticated && Boolean(get().user),
        }),
        {
            name: 'dms-auth',
            version: 4,
            partialize: (state) => ({ user: state.user }),
        }
    )
);
