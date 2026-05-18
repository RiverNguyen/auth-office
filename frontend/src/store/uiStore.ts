import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface UIState {
    darkMode: boolean;
    theme?: 'light' | 'dark' | 'auto';
    density?: 'compact' | 'default' | 'comfortable';
    companyLogoUrl?: string | null;
    breadcrumbLabels: Record<string, string>;
    headerExtra: React.ReactNode;
    toggleDarkMode: () => void;
    setTheme: (theme: 'light' | 'dark' | 'auto') => void;
    setDensity: (density: 'compact' | 'default' | 'comfortable') => void;
    setCompanyLogo: (url: string | null) => void;
    setBreadcrumbLabel: (key: string, label: string) => void;
    setHeaderExtra: (extra: React.ReactNode) => void;
}

export const useUIStore = create<UIState>()(
    persist(
        (set, get) => ({
            darkMode: false,
            theme: 'light',
            density: 'default',
            companyLogoUrl: null,
            breadcrumbLabels: {},
            headerExtra: null,
            toggleDarkMode: () => {
                const next = !get().darkMode;
                const nextTheme = next ? 'dark' : 'light';
                set({ darkMode: next, theme: nextTheme });
                document.documentElement.setAttribute('data-theme', nextTheme);
            },
            setTheme: (theme) => {
                set({ theme });
                let actualTheme = theme;
                if (theme === 'auto') {
                    actualTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                }
                set({ darkMode: actualTheme === 'dark' });
                document.documentElement.setAttribute('data-theme', actualTheme);
            },
            setDensity: (density) => {
                set({ density });
                document.documentElement.setAttribute('data-density', density);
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
                theme: state.theme ?? 'light',
                density: state.density ?? 'default',
                companyLogoUrl: state.companyLogoUrl,
                breadcrumbLabels: state.breadcrumbLabels,
            }),
            onRehydrateStorage: () => (state) => {
                if (state) {
                    // Restore theme on page load
                    const theme = state.theme ?? (state.darkMode ? 'dark' : 'light');
                    let actualTheme = theme;
                    if (theme === 'auto') {
                        actualTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                    }
                    document.documentElement.setAttribute('data-theme', actualTheme);

                    // Restore density on page load
                    const density = state.density ?? 'default';
                    document.documentElement.setAttribute('data-density', density);
                }
            },
        },
    ),
);
