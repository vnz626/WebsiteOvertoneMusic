import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, FileDown, Package, RefreshCw, Truck } from "lucide-react";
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
import PrintPdfButton from "../oas/PrintPdfButton";
import { downloadPdf } from "../oas/oasUtils";
import { errorMessage, formatDateTime } from "../../utils/format";
import { getOrderStatusMeta } from "../../utils/orderStatus";

export default function WarehouseDeliveryOrders() {
  const confirm = useConfirm();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filterStatus, setFilterStatus] = useState("all");

  const [drawerOrder, setDrawerOrder] = useState(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [courier, setCourier] = useState("JNE Trucking");
  const [submitting, setSubmitting] = useState(false);

  function loadOrders() {
    setLoading(true);
    setError(null);
    api
      .get("/warehouse/orders")
      .then((res) => {
        setOrders(Array.isArray(res.data?.data) ? res.data.data : []);
      })
      .catch(() => {
        setError("Gagal memuat daftar pesanan pengiriman.");
        setOrders([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadOrders();
  }, []);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (!o) return false;
      if (filterStatus === "all") return true;
      return o.order_status === filterStatus;
    });
  }, [orders, filterStatus]);

  function openDrawer(ord) {
    setDrawerOrder(ord);
    setTrackingNumber(ord.tracking_number || "");
    setCourier(ord.shipping_courier || "JNE Trucking");
  }

  async function handlePack(order) {
    const ok = await confirm({
      title: "Tandai Selesai Pack?",
      message: `Pesanan ${order.invoice_code} akan diubah ke status siap kirim (packed).`,
      confirmText: "Selesai Pack",
    });
    if (!ok) return;

    try {
      await api.post(`/warehouse/orders/${order.id}/pack`);
      toast.success(`Pesanan ${order.invoice_code} selesai dipacking.`);
      loadOrders();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memperbarui status packing"));
    }
  }

  async function handleSubmitShip(e) {
    e.preventDefault();
    if (!drawerOrder) return;
    if (!trackingNumber.trim()) {
      toast.error("Nomor resi wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/warehouse/orders/${drawerOrder.id}/ship`, {
        tracking_number: trackingNumber.trim(),
        shipping_courier: courier,
      });
      toast.success("Nomor resi disimpan & pesanan dikirim.");
      setDrawerOrder(null);
      loadOrders();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal menyimpan nomor resi"));
    } finally {
      setSubmitting(false);
    }
  }

  const columns = [
    {
      key: "invoice_code",
      header: "Invoice & Waktu (WIB)",
      render: (ord) => (
        <div>
          <p className="font-mono font-bold text-ink">{ord.invoice_code}</p>
          <p className="text-xs text-ink-secondary tabular-nums">
            {formatDateTime(ord.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: "buyer_name",
      header: "Pembeli",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">{ord.buyer_name}</p>
          <p className="text-xs text-ink-secondary">{ord.buyer_phone || "-"}</p>
        </div>
      ),
    },
    {
      key: "product",
      header: "Produk & Varian",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">{ord.product_name || ord.event?.name || "-"}</p>
          <p className="text-xs text-ink-secondary">
            {ord.variant_name || ord.ticket_tier?.tier_name || "Standar"} ({ord.quantity} unit)
          </p>
        </div>
      ),
    },
    {
      key: "shipping",
      header: "Ekspedisi & Resi",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">{ord.shipping_courier || "JNE Trucking"}</p>
          <p className="font-mono text-xs text-ink-secondary">
            {ord.tracking_number || "Belum ada resi"}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (ord) => (
        <Badge tone={getOrderStatusMeta(ord).tone}>{getOrderStatusMeta(ord).label}</Badge>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (ord) => (
        <RowActions
          items={[
            { label: "Detail & Input Resi", icon: Eye, onClick: () => openDrawer(ord) },
            {
              label: "Selesai Pack",
              icon: Package,
              hidden: ord.order_status !== "processing",
              onClick: () => handlePack(ord),
            },
            {
              label: ord.tracking_number ? "Ubah Resi" : "Input Resi & Kirim",
              icon: Truck,
              onClick: () => openDrawer(ord),
            },
            {
              label: "Cetak Surat Jalan",
              icon: FileDown,
              hidden: ord.order_status === "cancelled",
              onClick: () => downloadPdf("delivery", ord.invoice_code),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Pengiriman & Nomor Resi"
        description="Proses packing pesanan ekspedisi dan input nomor resi pengiriman pelanggan."
        action={
          <Button variant="secondary" size="sm" onClick={loadOrders} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "all", label: `Semua (${orders.length})` },
          { id: "processing", label: "Perlu Dipacking" },
          { id: "shipped", label: "Sudah Dikirim" },
          { id: "delivered", label: "Terkirim" },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilterStatus(f.id)}
            className={`rounded-sm px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              filterStatus === f.id
                ? "bg-ink text-canvas"
                : "border border-line bg-surface text-ink-secondary hover:text-ink"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && !loading ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadOrders}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={filtered}
          loading={loading}
          pageSize={25}
          onRowClick={openDrawer}
          emptyState={
            <EmptyState
              icon={CheckCircle2}
              title="Tidak ada pesanan pengiriman"
              description="Belum ada pesanan ekspedisi pada status ini."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerOrder)}
        onClose={() => setDrawerOrder(null)}
        title={`Pengiriman ${drawerOrder?.invoice_code || ""}`}
        subtitle={drawerOrder?.buyer_name}
      >
        {drawerOrder && (
          <form onSubmit={handleSubmitShip} className="space-y-4 text-xs">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-1.5">
              <p className="font-bold text-ink">Alamat Tujuan</p>
              <p className="text-ink-secondary leading-relaxed">
                {drawerOrder.shipping_address || "Alamat terdaftar"}
              </p>
            </div>

            <div>
              <label htmlFor="ship-courier" className="mb-1 block font-bold text-ink">
                Kurir / Ekspedisi
              </label>
              <select
                id="ship-courier"
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                className="ot-input text-xs"
              >
                <option value="JNE Trucking">JNE Trucking</option>
                <option value="SiCepat Cargo">SiCepat Cargo</option>
                <option value="Focalpoint Express">Focalpoint Express</option>
              </select>
            </div>

            <div>
              <label htmlFor="ship-resi" className="mb-1 block font-bold text-ink">
                Nomor Resi Pelacakan
              </label>
              <input
                id="ship-resi"
                type="text"
                required
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                className="ot-input font-mono text-sm"
                placeholder="Contoh: JNE0928371928"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
              <PrintPdfButton type="delivery" refId={drawerOrder.invoice_code} label="Cetak Surat Jalan" className="mr-auto" />
              <Button type="button" variant="secondary" size="sm" onClick={() => setDrawerOrder(null)}>
                Tutup
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={submitting}>
                <Truck size={14} aria-hidden="true" />
                Simpan &amp; Kirim Paket
              </Button>
            </div>
          </form>
        )}
      </Drawer>
    </div>
  );
}
