/**
 * mis_api.js – Dedicated API helpers for MIS Phase 1 endpoints.
 *
 * All functions return the axios promise so callers can use .then()/.catch()
 * or async/await with useEffect.
 */
import api from "../../api";

// ─── Dashboard ────────────────────────────────────────────────────────────────

export const misDashboardSummary = (period = "all") =>
  api.get("/mis/dashboard/summary", { params: { period } });

export const misDashboardHistory = (period_type = "daily", limit = 30) =>
  api.get("/mis/dashboard/summary/history", { params: { period_type, limit } });

export const misTriggerSync = (days_back = 90) =>
  api.post("/mis/dashboard/sync", { days_back });

export const misCrossSubsystem = (subsystem = "summary", period = "this_month") =>
  api.get(`/mis/dashboard/cross-subsystem/${subsystem}`, { params: { period } });

// ─── Revenue ─────────────────────────────────────────────────────────────────

export const misRevenueTrend = (period_type = "monthly", limit = 6) =>
  api.get("/mis/revenue/trend", { params: { period_type, limit } });

export const misRevenueKpi = () => api.get("/mis/revenue/kpi");

// ─── Event Analytics ─────────────────────────────────────────────────────────

export const misEventPerformance = (params = {}) =>
  api.get("/mis/events/performance", { params });

export const misEventPerformanceDetail = (event_id) =>
  api.get(`/mis/events/performance/${event_id}`);

// ─── Ticket Analytics ────────────────────────────────────────────────────────

export const misTicketTrendGlobal = (days = 30) =>
  api.get("/mis/tickets/trend", { params: { days } });
