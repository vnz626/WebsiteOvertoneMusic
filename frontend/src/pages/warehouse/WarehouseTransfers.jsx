import { useEffect, useMemo, useState } from "react";
import { Eye, RefreshCw, Truck } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import Drawer from "../../components/ui/Drawer";
import EmptyState from "../../components/ui/EmptyState";
import PageHeader from "../../components/ui/PageHeader";
import RowActions from "../../components/ui/RowActions";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { errorMessage, formatDateTime } from "../../utils/format";

export default function WarehouseTransfers() {
  const confirm = useConfirm();
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("pending");

  const [drawerTransfer, setDrawerTransfer] = useState(null);
  const [serialNumbers, setSerialNumbers] = useState("");
  const [dispatching, setDispatching] = useState(false);

  function fetchTransfers() {
    setLoading(true);
    setError(null);
    api
      .get("/warehouse/transfers")
      .then((res) => {
        setTransfers(res.data?.data || []);
      })
      .catch(() => {
        setError("Gagal memuat daftar transfer stok cabang.");
        setTransfers([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchTransfers();
  }, []);

  const pendingList = useMemo(
    () => transfers.filter((t) => t.status === "pending_warehouse"),
    [transfers]
  );
  const completedList = useMemo(
    () => transfers.filter((t) => t.status === "completed" || t.status === "shipped_to_branch"),
    [transfers]
  );
  const visibleRows = tab === "pending" ? pendingList : completedList;

  function openDrawer(t) {
    setDrawerTransfer(t);
    setSerialNumbers(t.serial_numbers || "");
  }

  async function handleDispatch(e) {
    e.preventDefault();
    if (!drawerTransfer) return;
    if (!serialNumbers.trim()) {
      toast.error("Masukkan minimal satu nomor seri unit.");
      return;
    }

    const ok = await confirm({
      title: "Kirim Stok ke Cabang?",
      message: `Kirim ${drawerTransfer.qty} unit ${drawerTransfer.product_name} (${drawerTransfer.transfer_code}) ke ${drawerTransfer.branch_name}. Stok pusat akan dipotong otomatis.`,
      confirmText: "Kirim Stok",
    });
    if (!ok) return;

    setDispatching(true);
    try {
      const res = await api.post(`/warehouse/transfers/${drawerTransfer.id}/dispatch`, {
        serial_numbers: serialNumbers.trim(),
      });
      toast.success(res.data?.message || `Stok berhasil ditransfer ke ${drawerTransfer.branch_name}.`);
      setDrawerTransfer(null);
      setSerialNumbers("");
      fetchTransfers();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal mengirim transfer stok"));
    } finally {
      setDispatching(false);
    }
  }

  const columns = [
    {
      key: "transfer_code",
      header: "No. Transfer",
      render: (t) => (
        <div>
          <p className="font-mono font-bold text-ink">{t.transfer_code}</p>
          <p className="text-xs text-ink-secondary">{formatDateTime(t.created_at)}</p>
        </div>
      ),
    },
    {
      key: "product_name",
      header: "Produk & Varian",
      render: (t) => (
        <div>
          <p className="font-semibold text-ink">{t.product_name}</p>
          <p className="font-mono text-xs text-ink-secondary">
            {t.variant_name} ({t.sku})
          </p>
        </div>
      ),
    },
    {
      key: "branch_name",
      header: "Cabang Tujuan",
      render: (t) => <span className="font-semibold text-ink">{t.branch_name}</span>,
    },
    {
      key: "qty",
      header: "Qty",
      align: "right",
      render: (t) => <span className="font-bold text-ink">{t.qty} unit</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (t) =>
        t.status === "pending_warehouse" ? (
          <Badge tone="warning">Menunggu Gudang</Badge>
        ) : (
          <Badge tone="success">Selesai Dikirim</Badge>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (t) => (
        <RowActions
          items={[
            { label: "Detail Transfer", icon: Eye, onClick: () => openDrawer(t) },
            {
              label: "Kirim Stok",
              icon: Truck,
              hidden: t.status !== "pending_warehouse",
              onClick: () => openDrawer(t),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Transfer Stok Antar Cabang"
        description="Eksekusi pemindahan unit fisik dari Gudang Pusat ke 5 cabang showroom Focalpoint.pro."
        action={
          <Button variant="secondary" size="sm" onClick={fetchTransfers} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-status-warning">
            Menunggu Pengiriman
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {pendingList.length} dokumen
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-status-success">
            Transfer Selesai
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-status-success">
            {completedList.length} pengiriman
          </p>
        </div>
        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Total Riwayat
          </span>
          <p className="mt-1.5 font-display text-xl font-bold text-ink">
            {transfers.length} transfer
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "pending"
              ? "bg-ink text-canvas"
              : "border border-line bg-surface text-ink-secondary hover:text-ink"
          }`}
        >
          Antrean Gudang ({pendingList.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("completed")}
          className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            tab === "completed"
              ? "bg-ink text-canvas"
              : "border border-line bg-surface text-ink-secondary hover:text-ink"
          }`}
        >
          Riwayat Selesai ({completedList.length})
        </button>
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchTransfers}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={visibleRows}
          loading={loading}
          pageSize={25}
          onRowClick={openDrawer}
          emptyState={
            <EmptyState
              title="Tidak ada permintaan transfer stok"
              description="Pengajuan stok dari staf showroom akan tampil pada tab ini."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerTransfer)}
        onClose={() => setDrawerTransfer(null)}
        title={`Transfer ${drawerTransfer?.transfer_code || ""}`}
        subtitle={drawerTransfer?.branch_name}
      >
        {drawerTransfer && (
          <div className="space-y-4 text-xs">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-2 tabular-nums">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Produk</span>
                <span className="font-bold text-ink">{drawerTransfer.product_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Varian &amp; SKU</span>
                <span className="font-mono text-ink">
                  {drawerTransfer.variant_name} ({drawerTransfer.sku})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Tujuan</span>
                <span className="font-semibold text-accent-strong">{drawerTransfer.branch_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Jumlah Unit</span>
                <span className="font-bold text-ink">{drawerTransfer.qty} unit</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Waktu Pengajuan</span>
                <span className="text-ink">{formatDateTime(drawerTransfer.created_at)}</span>
              </div>
            </div>

            {drawerTransfer.status === "pending_warehouse" ? (
              <form onSubmit={handleDispatch} className="space-y-4 border-t border-line pt-4">
                <div>
                  <label
                    htmlFor="transfer-sn"
                    className="mb-1.5 block font-bold uppercase tracking-wider text-ink"
                  >
                    Nomor Seri Unit Dikirim *
                  </label>
                  <textarea
                    id="transfer-sn"
                    rows={3}
                    required
                    value={serialNumbers}
                    onChange={(e) => setSerialNumbers(e.target.value)}
                    placeholder="Contoh: SN-FX3-001, SN-FX3-002"
                    className="ot-input font-mono text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerTransfer(null)}>
                    Tutup
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={dispatching}>
                    <Truck size={14} aria-hidden="true" />
                    Kirim Stok
                  </Button>
                </div>
              </form>
            ) : (
              <div className="rounded-sm border border-line p-4 space-y-1">
                <p className="font-bold text-ink">Nomor Seri Terkirim</p>
                <p className="font-mono text-ink-secondary">
                  {drawerTransfer.serial_numbers || "-"}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
