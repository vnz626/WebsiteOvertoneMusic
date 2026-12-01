import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, Eye, Laptop, RefreshCw, Search } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { formatWibDateTime } from "../../utils/format";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";

function getActionStatus(action) {
  if (!action) return "muted";
  if (
    action.includes("APPROVE") ||
    action.includes("ACTIVATE") ||
    action.includes("UNBLOCK") ||
    action.includes("SUCCESS")
  ) {
    return "completed";
  }
  if (
    action.includes("REJECT") ||
    action.includes("SUSPEND") ||
    action.includes("BLOCK") ||
    action.includes("FAILED")
  ) {
    return "danger";
  }
  if (action.includes("UPDATE") || action.includes("CLEARANCE") || action.includes("ADJUST")) {
    return "warning";
  }
  return "info";
}

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [pagination, setPagination] = useState({ total: 0, page: 1, per_page: 25, pages: 1 });
  const [kpis, setKpis] = useState({
    total_logs: 0,
    today_logs: 0,
    staff_logs: 0,
    sensitive_actions: 0,
  });

  const [actionFilter, setActionFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedLog, setSelectedLog] = useState(null);

  const fetchLogs = useCallback(
    async (pageToLoad = 1) => {
      setLoading(true);
      setErrorMsg("");
      try {
        const params = {
          page: pageToLoad,
          per_page: 25,
        };
        if (actionFilter) params.action = actionFilter;
        if (roleFilter) params.actor_role = roleFilter;
        if (searchQuery) params.q = searchQuery;

        const res = await api.get("/admin/audit-logs", { params });
        setLogs(res.data?.data || []);
        setPagination(res.data?.pagination || { total: 0, page: 1, per_page: 25, pages: 1 });
        if (res.data?.kpis) {
          setKpis(res.data.kpis);
        }
      } catch (err) {
        console.error("Gagal memuat audit logs:", err);
        setErrorMsg(err.response?.data?.message || "Gagal memuat log audit sistem.");
      } finally {
        setLoading(false);
      }
    },
    [actionFilter, roleFilter, searchQuery]
  );

  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (actionFilter) params.append("action", actionFilter);
    if (roleFilter) params.append("actor_role", roleFilter);
    if (searchQuery) params.append("q", searchQuery);

    const token = localStorage.getItem("token") || localStorage.getItem("jwt");
    fetch(`/api/admin/audit-logs/export?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Gagal mengunduh CSV");
        return res.blob();
      })
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      })
      .catch((err) => toast.error(err.message || "Gagal mengunduh CSV"));
  };

  const columns = [
    {
      key: "created_at",
      label: "Waktu (WIB)",
      render: (log) => (
        <span className="font-mono text-ink-secondary whitespace-nowrap tabular-nums">
          {formatWibDateTime(log.created_at)}
        </span>
      ),
    },
    {
      key: "action",
      label: "Aksi",
      render: (log) => <Badge status={getActionStatus(log.action)}>{log.action}</Badge>,
    },
    {
      key: "actor",
      label: "Aktor",
      render: (log) => (
        <div>
          <p className="font-semibold text-ink">{log.actor_name}</p>
          <p className="font-mono text-xs text-ink-muted">
            {log.actor_role || log.actor_type}
          </p>
        </div>
      ),
    },
    {
      key: "entity",
      label: "Entitas",
      render: (log) => (
        <span className="font-mono text-ink">
          {log.entity_type}
          {log.entity_id ? ` #${log.entity_id}` : ""}
        </span>
      ),
    },
    {
      key: "ip",
      label: "IP",
      render: (log) => (
        <span className="font-mono text-ink-muted tabular-nums">{log.ip || "127.0.0.1"}</span>
      ),
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (log) => (
        <RowActions
          items={[
            {
              label: "Lihat Diff State",
              icon: Eye,
              onClick: () => setSelectedLog(log),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5 pb-6 text-ink">
      <PageHeader
        title="Audit Log"
        description="Riwayat aktivitas sensitif dan perubahan data oleh pengguna sistem."
        secondaryActions={
          <Button variant="secondary" onClick={() => fetchLogs(pagination.page)}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            <span>Segarkan</span>
          </Button>
        }
        action={
          <Button variant="primary" onClick={handleExportCsv}>
            <Download size={14} aria-hidden="true" />
            <span>Ekspor CSV</span>
          </Button>
        }
      />

      {/* 2 Kartu KPI Ringkas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Total Log</span>
          <p className="mt-1 font-display text-2xl font-bold text-ink">
            {Number(kpis.total_logs || 0).toLocaleString("id-ID")}
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Aksi Sensitif Hari Ini</span>
          <p className="mt-1 font-display text-2xl font-bold text-ink">
            {Number(kpis.sensitive_actions ?? kpis.today_logs ?? 0).toLocaleString("id-ID")}
          </p>
        </div>
      </div>

      {/* Filter 1 Baris */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari aksi, entitas, aktor, atau IP..."
            aria-label="Cari audit log"
            className="ot-input pl-9 text-xs"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Filter aksi"
          className="ot-input text-xs"
        >
          <option value="">Semua Aksi</option>
          <option value="UPDATE_PRICE">Update Harga</option>
          <option value="APPROVE_PO">Setujui PO</option>
          <option value="PAY_PO">Bayar PO</option>
          <option value="PROCESS_REFUND">Proses Refund</option>
          <option value="APPLY_CLEARANCE">Terapkan Clearance</option>
          <option value="REVOKE_CLEARANCE">Batalkan Clearance</option>
          <option value="ADJUST_STOCK">Penyesuaian Stok</option>
          <option value="DISPATCH_ORDER">Kirim Pesanan</option>
          <option value="UPDATE_STAFF_ROLE">Ubah Role Staf</option>
          <option value="LOGIN_STAFF_SUCCESS">Login Sukses</option>
          <option value="LOGIN_STAFF_FAILED">Login Gagal</option>
        </select>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filter role"
          className="ot-input text-xs"
        >
          <option value="">Semua Role</option>
          <option value="super_admin">Super Admin</option>
          <option value="manager">Manajer</option>
          <option value="finance">Keuangan</option>
          <option value="warehouse_staff">Staf Gudang</option>
          <option value="store_staff">Staf Toko</option>
          <option value="executive">Executive</option>
        </select>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-sm border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger-text"
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={logs}
        loading={loading}
        page={pagination.page}
        pageSize={25}
        total={pagination.total}
        onPageChange={(nextPage) => fetchLogs(nextPage)}
        onRowClick={setSelectedLog}
      />

      {/* Drawer Diff State */}
      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Diff State: ${selectedLog.action}` : "Diff State"}
        subtitle={
          selectedLog
            ? `#${selectedLog.id} · ${selectedLog.entity_type} ${selectedLog.entity_id ? `#${selectedLog.entity_id}` : ""}`
            : ""
        }
        width="max-w-2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface-muted p-4 tabular-nums">
              <div>
                <span className="text-ink-muted block">Aktor</span>
                <span className="font-semibold text-ink">{selectedLog.actor_name}</span>
                <span className="block font-mono text-ink-muted">
                  {selectedLog.actor_role || selectedLog.actor_type}
                </span>
              </div>
              <div>
                <span className="text-ink-muted block">Waktu (WIB)</span>
                <span className="font-mono text-ink">{formatWibDateTime(selectedLog.created_at)}</span>
              </div>
              <div>
                <span className="text-ink-muted block">Alamat IP</span>
                <span className="font-mono text-ink">{selectedLog.ip || "127.0.0.1"}</span>
              </div>
              <div>
                <span className="text-ink-muted block">Entitas</span>
                <span className="font-mono text-ink">
                  {selectedLog.entity_type}
                  {selectedLog.entity_id ? ` #${selectedLog.entity_id}` : ""}
                </span>
              </div>
            </div>

            {selectedLog.user_agent && (
              <div className="flex items-center gap-2 rounded-sm border border-line bg-surface-muted px-3 py-2 font-mono text-ink-secondary">
                <Laptop size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="truncate">{selectedLog.user_agent}</span>
              </div>
            )}

            <div className="space-y-3">
              <div className="overflow-hidden rounded-sm border border-status-danger-border bg-status-danger-bg/40">
                <div className="border-b border-status-danger-border bg-status-danger-bg px-3.5 py-2 font-bold text-status-danger-text">
                  State Sebelum (Before)
                </div>
                <div className="p-3.5 overflow-x-auto">
                  {selectedLog.before_json ? (
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs text-ink">
                      {JSON.stringify(selectedLog.before_json, null, 2)}
                    </pre>
                  ) : (
                    <p className="text-ink-muted">Tidak ada data sebelumnya.</p>
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-sm border border-status-success-border bg-status-success-bg/40">
                <div className="border-b border-status-success-border bg-status-success-bg px-3.5 py-2 font-bold text-status-success-text">
                  State Sesudah (After)
                </div>
                <div className="p-3.5 overflow-x-auto">
                  {selectedLog.after_json ? (
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs text-ink">
                      {JSON.stringify(selectedLog.after_json, null, 2)}
                    </pre>
                  ) : (
                    <p className="text-ink-muted">Tidak ada data sesudah.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
