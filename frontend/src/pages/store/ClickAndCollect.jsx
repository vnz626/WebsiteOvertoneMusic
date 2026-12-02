import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Eye, FileDown, PackageCheck, QrCode, RefreshCw } from "lucide-react";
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
import { formatDateTime, formatRupiah } from "../../utils/format";

export default function StoreClickAndCollect() {
  const confirm = useConfirm();
  const [pickupCode, setPickupCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifiedOrder, setVerifiedOrder] = useState(null);
  const [verifyError, setVerifyError] = useState("");

  const [pickups, setPickups] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState(null);
  const [drawerOrder, setDrawerOrder] = useState(null);

  function loadPickups() {
    setLoadingList(true);
    setError(null);
    api
      .get("/store/pickups")
      .then((res) => setPickups(res.data?.data || []))
      .catch(() => {
        setError("Gagal memuat daftar pesanan Click & Collect.");
        setPickups([]);
      })
      .finally(() => setLoadingList(false));
  }

  useEffect(() => {
    loadPickups();
  }, []);

  function handleVerify(e) {
    e?.preventDefault();
    if (!pickupCode.trim()) return;
    setVerifying(true);
    setVerifyError("");
    setVerifiedOrder(null);

    api
      .post("/store/pickups/verify", { code: pickupCode.trim() })
      .then((res) => {
        setVerifiedOrder(res.data?.data);
      })
      .catch((err) => {
        setVerifyError(err.response?.data?.message || "Kode pengambilan tidak valid");
        if (err.response?.data?.data) setVerifiedOrder(err.response.data.data);
      })
      .finally(() => setVerifying(false));
  }

  async function handleHandover(targetOrder = verifiedOrder) {
    if (!targetOrder) return;
    const ok = await confirm({
      title: "Konfirmasi Serah-Terima Barang?",
      message: `Pastikan kelengkapan unit dan serial number pesanan ${targetOrder.invoice_code} sudah dicek bersama ${targetOrder.buyer_name}.`,
      confirmText: "Serahkan ke Pelanggan",
    });
    if (!ok) return;

    setVerifying(true);
    try {
      await api.post(`/store/pickups/${targetOrder.id}/handover`);
      toast.success("Serah-terima selesai & status pesanan diperbarui.");
      setVerifiedOrder(null);
      setDrawerOrder(null);
      setPickupCode("");
      loadPickups();
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal memproses serah-terima");
    } finally {
      setVerifying(false);
    }
  }

  const columns = [
    {
      key: "invoice_code",
      header: "Invoice & Kode Ambil",
      render: (ord) => (
        <div>
          <p className="font-mono font-bold text-ink">{ord.invoice_code}</p>
          <p className="font-mono text-xs font-semibold text-accent-strong">
            {ord.pickup_code || ord.ticket_code || "-"}
          </p>
        </div>
      ),
    },
    {
      key: "buyer_name",
      header: "Pelanggan",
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
      key: "branch",
      header: "Showroom",
      render: (ord) => (
        <div>
          <p className="font-semibold text-ink">
            {ord.pickup_venue?.name || ord.store_branch?.name || "Showroom"}
          </p>
          <p className="text-xs text-ink-secondary">
            {formatDateTime(ord.created_at)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      render: (ord) =>
        ord.order_status === "completed" || ord.pickup_status === "collected" || ord.status === "used" ? (
          <Badge tone="success">Selesai Diambil</Badge>
        ) : (
          <Badge tone="warning">Siap Diambil</Badge>
        ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (ord) => {
        const done =
          ord.order_status === "completed" || ord.pickup_status === "collected" || ord.status === "used";
        return (
          <RowActions
            items={[
              { label: "Detail Pickup", icon: Eye, onClick: () => setDrawerOrder(ord) },
              {
                label: "Serahkan ke Pelanggan",
                icon: PackageCheck,
                hidden: done,
                onClick: () => handleHandover(ord),
              },
              {
                label: "Cetak Berita Acara",
                icon: FileDown,
                hidden: ord.order_status !== "completed",
                onClick: () => downloadPdf("handover", ord.invoice_code),
              },
            ]}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-6 pb-6 text-ink font-sans">
      <PageHeader
        title="Serah-Terima Click & Collect"
        description="Verifikasi kode pickup pelanggan dan selesaikan serah-terima unit di showroom."
        action={
          <Button variant="secondary" size="sm" onClick={loadPickups} disabled={loadingList}>
            <RefreshCw size={13} className={loadingList ? "animate-spin" : ""} aria-hidden="true" />
            Muat Ulang
          </Button>
        }
      />

      {/* Kotak Verifikasi Kode */}
      <div className="rounded-md border border-line-strong bg-surface p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-bold text-ink flex items-center gap-2">
            <QrCode size={16} className="text-accent-strong" aria-hidden="true" />
            Verifikasi Kode Pengambilan
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Masukkan kode pickup (mis. PICKUP-XXXXXXXX) atau kode invoice pesanan.
          </p>
        </div>

        <form onSubmit={handleVerify} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            required
            value={pickupCode}
            onChange={(e) => setPickupCode(e.target.value.toUpperCase())}
            placeholder="Ketik kode pickup atau nomor invoice..."
            aria-label="Kode pickup atau nomor invoice"
            className="ot-input flex-1 py-2.5 px-4 font-mono text-sm font-bold uppercase tabular-nums"
          />
          <Button type="submit" variant="primary" disabled={verifying}>
            {verifying ? "Memeriksa..." : "Verifikasi Kode"}
          </Button>
        </form>

        {verifyError && (
          <div role="alert" className="flex items-center gap-2 rounded-sm border border-status-danger/30 bg-status-danger-bg p-3 text-xs font-bold text-status-danger-text">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{verifyError}</span>
          </div>
        )}

        {verifiedOrder && (
          <div className="rounded-md border border-line bg-canvas p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="font-mono font-bold text-accent-strong">{verifiedOrder.invoice_code}</p>
                <p className="font-display text-base font-bold text-ink">
                  {verifiedOrder.product_name || verifiedOrder.event?.name}
                </p>
                <p className="text-ink-secondary">
                  {verifiedOrder.buyer_name} · {verifiedOrder.buyer_phone}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-display text-base font-bold text-ink">
                  {formatRupiah(verifiedOrder.total_price)}
                </p>
                <Badge tone="success">{verifiedOrder.payment_status || "paid"}</Badge>
              </div>
            </div>
            {verifiedOrder.order_status !== "completed" && verifiedOrder.pickup_status !== "collected" ? (
              <div className="flex justify-end">
                <Button type="button" variant="primary" size="sm" onClick={() => handleHandover(verifiedOrder)}>
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Konfirmasi Serah-Terima
                </Button>
              </div>
            ) : (
              <p className="text-center font-semibold text-status-success">
                Pesanan ini sudah diserahkan sebelumnya.
              </p>
            )}
          </div>
        )}
      </div>

      {error && !loadingList ? (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-6 text-center space-y-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadPickups}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={pickups}
          loading={loadingList}
          pageSize={25}
          onRowClick={setDrawerOrder}
          emptyState={
            <EmptyState
              title="Belum ada antrean Click & Collect"
              description="Pesanan showroom pickup dari pelanggan akan tampil di sini."
            />
          }
        />
      )}

      <Drawer
        isOpen={Boolean(drawerOrder)}
        onClose={() => setDrawerOrder(null)}
        title={`Pickup ${drawerOrder?.invoice_code || ""}`}
        subtitle={drawerOrder?.buyer_name}
        footer={
          drawerOrder?.order_status === "completed" ? (
            <div className="flex justify-end">
              <PrintPdfButton type="handover" refId={drawerOrder.invoice_code} label="Cetak Berita Acara" />
            </div>
          ) : drawerOrder &&
          drawerOrder.pickup_status !== "collected" && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDrawerOrder(null)}>
                Tutup
              </Button>
              <Button variant="primary" size="sm" onClick={() => handleHandover(drawerOrder)}>
                <PackageCheck size={14} aria-hidden="true" />
                Serahkan Unit
              </Button>
            </div>
          )
        }
      >
        {drawerOrder && (
          <div className="space-y-3 text-xs tabular-nums">
            <div className="rounded-sm border border-line bg-surface-muted p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-ink-secondary">Kode Pickup</span>
                <span className="font-mono font-bold text-accent-strong">
                  {drawerOrder.pickup_code || drawerOrder.ticket_code || "-"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Produk</span>
                <span className="font-bold text-ink">
                  {drawerOrder.product_name || drawerOrder.event?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Showroom</span>
                <span className="text-ink">
                  {drawerOrder.pickup_venue?.name || drawerOrder.store_branch?.name || "-"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-secondary">Waktu Order</span>
                <span className="text-ink">{formatDateTime(drawerOrder.created_at)}</span>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
