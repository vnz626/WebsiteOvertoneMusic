/** Wrapper axios untuk API EIS (/api/eis). */
import api from "../../api";

const data = (promise) => promise.then((res) => res.data);

export const getMeta = () => data(api.get("/eis/meta"));
export const getOverview = (period) => data(api.get("/eis/overview", { params: period ? { period } : {} }));
export const getTrend = (kpiCode, params) => data(api.get(`/eis/kpi/${kpiCode}/trend`, { params }));
export const getDrilldown = (params) => data(api.get("/eis/drilldown", { params }));

export const getTargets = (params) => data(api.get("/eis/targets", { params }));
export const createTarget = (body) => data(api.post("/eis/targets", body));
export const updateTarget = (id, body) => data(api.put(`/eis/targets/${id}`, body));
export const deleteTarget = (id) => data(api.delete(`/eis/targets/${id}`));

export const getAlerts = (params) => data(api.get("/eis/alerts", { params }));
export const acknowledgeAlert = (id) => data(api.post(`/eis/alerts/${id}/acknowledge`));
export const resolveAlert = (id) => data(api.post(`/eis/alerts/${id}/resolve`));
export const getAlertRules = () => data(api.get("/eis/alert-rules"));
export const updateAlertRule = (id, body) => data(api.put(`/eis/alert-rules/${id}`, body));

export const runEtl = () => data(api.post("/eis/etl/run"));
export const getEtlRuns = (limit = 10) => data(api.get("/eis/etl/runs", { params: { limit } }));
