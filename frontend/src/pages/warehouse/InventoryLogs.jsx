import { useEffect, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import { formatDateTime } from "../../utils/format";

function changeTypeBadge(type) {
  switch (type) {
    case "po_received":
    case "po_receive":
      return <Badge tone="success">Masuk PO</Badge>;
    case "sale_delivery":
    case "sale_online":
      return <Badge tone="info">Penjualan Online</Badge>;
    case "sale_pickup":
    case "sale_pos":
      return <Badge tone="accent">Penjualan Toko</Badge>;
    case "stock_adjustment":
    case "adjustment":
      return <Badge tone="warning">Opname / Koreksi</Badge>;
    case "return_refund":
    case "return_restock":
      return <Badge tone="danger">Retur / Restock</Badge>;
    default:
      return <Badge tone="neutral">{type}</Badge>;
  }
}

export default function WarehouseInventoryLogs() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [querySearch, setQuerySearch] = useState("");
  const [changeType, setChangeType] = useState("all");

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQuerySearch(searchInput.trim());
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  function loadLogs(targetPage = page) {
    setLoading(true);
    setError(null);
    api
      .get("/warehouse/logs", {
        params: {
          page: targetPage,
          limit: 25,
          q: querySearch || undefined,
          change_type: changeType !== "all" ? changeType : undefined,
        },
      })
      .then((res) => {
        setLogs(Array.isArray(res.data?.data) ? res.data.data : []);
        setTotal(Number(res.data?.total ?? 0));
      })
      .catch(() => {
        setError("Gagal memuat log mutasi inventaris.");
        setLogs([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadLogs(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, querySearch, changeType]);

  const columns = [
    {
      key: "reference_id",
      header: "Referensi & Waktu (WIB)",
      render: (log) => (
        <div>
          <p className="font-mono font-bold text-ink">{log.reference_id || "-"}</p>
          <p className="text-xs text-ink-secondary tabular-nums">
            {formatDateTime(log.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: "product_name",
      header: "Produk & Varian",
      render: (log) => (
        <div>
          <p className="font-semibold text-ink">{log.product_name}</p>
          {log.variant_name && (
            <p className="text-xs text-ink-secondary">{log.variant_name}</p>
          )}
        </div>
      ),
    },
    {
      key: "serial_number",
      header: "Serial Number",
      render: (log) => (
        <span className="font-mono font-semibold text-accent-strong">
          {log.serial_number || "-"}
        </span>
      ),
    },
    {
      key: "change_type",
      header: "Jenis Mutasi",
      align: "center",
      render: (log) => changeTypeBadge(log.change_type),
    },
    {
      key: "quantity_change",
      header: "Selisih",
      align: "right",
      render: (log) => (
        <span
          className={`font-bold ${
            log.quantity_change > 0 ? "text-status-success" : "text-status-danger"
          }`}
        >
          {log.quantity_change > 0 ? `+${log.quantity_change}` : log.quantity_change} unit
        </span>
      ),
    },
    {
      key: "operator_name",
      header: "Operator & Catatan",
      render: (log) => (
        <div>
          <p className="font-semibold text-ink">{log.operator_name || "Sistem"}</p>
          <p className="max-w-xs truncate text-xs text-ink-secondary">{log.notes || "-"}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Log Mutasi Stok & Serial Number"
        description="Riwayat keluar-masuk stok gudang dengan paginasi server dan timestamp WIB."
        action={
          <Button variant="secondary" size="sm" onClick={() => loadLogs(page)} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-md">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Cari nomor referensi, serial number, atau catatan..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Cari log mutasi stok"
            className="w-full rounded-sm border border-line bg-surface py-2 pl-9 pr-4 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="log-type-filter" className="text-xs font-semibold text-ink-secondary">
            Jenis:
          </label>
          <select
            id="log-type-filter"
            value={changeType}
            onChange={(e) => {
              setPage(1);
              setChangeType(e.target.value);
            }}
            className="rounded-sm border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-ink focus:outline-none"
          >
            <option value="all">Semua Mutasi</option>
            <option value="sale_online">Penjualan Online</option>
            <option value="sale_pos">Penjualan POS</option>
            <option value="po_receive">Penerimaan PO</option>
            <option value="adjustment">Opname / Koreksi</option>
            <option value="return_restock">Retur / Restock</option>
            <option value="transfer_out">Transfer Keluar</option>
          </select>
        </div>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={() => loadLogs(page)}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={logs}
          loading={loading}
          page={page}
          pageSize={25}
          total={total}
          onPageChange={(next) => setPage(next)}
          emptyState={
            <EmptyState
              title="Belum ada mutasi stok tercatat"
              description="Catatan pergerakan barang akan muncul secara otomatis di sini."
            />
          }
        />
      )}
    </div>
  );
}
