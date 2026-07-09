/**
 * M18 — User Dashboard Service
 * API: /api/v1/dashboard
 */
import apiClient from "./apiClient";

export interface DashboardStats {
  stats: {
    created: number;
    draft: number;
    pending: number;
    approved: number;
    signing: number;
    signed: number;
    publishing: number;
    published: number;
    rejected: number;
    overdue: number;
  };
  recentDocuments: {
    id: number;
    title: string;
    documentNumber: string;
    status: string;
    updatedAt: string;
  }[];
  statusDistribution?: Record<string, number>;
  monthlyDocuments?: { month: string; total: number; published: number }[];
  statusChart?: { key: string; label: string; value: number; color: string }[];
  urgencyChart?: { key: string; label: string; value: number; color: string }[];
}

const dashboardService = {
  /** Lấy thống kê cá nhân — được gọi mỗi 5 phút */
  getStatistics: () =>
    apiClient
      .get("/api/v1/dashboard/statistics")
      .then((r) => {
        console.log("[Dashboard API] Response Data:", r.data);
        // Destructuring response.data.data according to standard
        return r.data.data || r.data;
      })
      .catch((err) => {
        console.error("[Dashboard API] Error Context:", err);
        if (err.response) {
          console.error(
            "[Dashboard API] Response Error Info:",
            err.response.data,
          );
        }
        throw err;
      }),
};

export default dashboardService;
