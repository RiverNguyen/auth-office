import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
    darkMode: boolean;
    companyLogoUrl?: string | null;
    breadcrumbLabels: Record<string, string>;
    headerExtra: React.ReactNode;
    toggleDarkMode: () => void;
    setCompanyLogo: (url: string | null) => void;
    setBreadcrumbLabel: (key: string, label: string) => void;
    setHeaderExtra: (extra: React.ReactNode) => void;
}

export const useUIStore = create<UIState>()(
    persist(
        (set, get) => ({
            darkMode: false,
            companyLogoUrl: null,
            breadcrumbLabels: {},
            headerExtra: null,
            toggleDarkMode: () => {
                const next = !get().darkMode;
                set({ darkMode: next });
                document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light');
            },
            setCompanyLogo: (url) => {
                set({ companyLogoUrl: url });
            },
            setBreadcrumbLabel: (key, label) => {
                set((state) => ({
                    breadcrumbLabels: { ...state.breadcrumbLabels, [key]: label },
                }));
            },
            setHeaderExtra: (headerExtra) => {
                set({ headerExtra });
            },
        }),
        {
            name: 'dms-ui',
            partialize: (state) => ({
                darkMode: state.darkMode,
                companyLogoUrl: state.companyLogoUrl,
                breadcrumbLabels: state.breadcrumbLabels,
            }),
            onRehydrateStorage: () => (state) => {
                if (state) {
                    // Restore theme on page load
                    document.documentElement.setAttribute('data-theme', state.darkMode ? 'dark' : 'light');
                }
            },
        },
    ),
);

