import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Truck,
  Store,
  CreditCard,
  Copy,
  RotateCcw,
  FileDown,
  ArrowRight,
} from "lucide-react";
import api from "../../api";
import EmptyState from "../../components/ui/EmptyState";
import ProductImage from "../../components/ui/ProductImage";
import { SkeletonGrid } from "../../components/ui/Skeleton";
import {
  errorMessage,
  fileUrl,
  formatWibDateTime,
  formatRupiah,
} from "../../utils/format";
import { normalizeFulfillmentMethod } from "../../utils/orderStatus";
import useDocumentTitle from "../../hooks/useDocumentTitle";

export default function MyOrders() {
  useDocumentTitle("Pesanan Saya", "Riwayat pesanan, status pengiriman, kode pickup showroom, dan e-invoice PDF di Focalpoint.pro.");

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterMethod, setFilterMethod] = useState("all"); // 'all' | 'delivery' | 'pickup'
  const [payingCode, setPayingCode] = useState(null);

  useEffect(() => {
    fetchOrders();
  }, []);

  function fetchOrders() {
    api
      .get("/orders/my")
      .then((res) => setOrders(res.data?.data || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }

  async function handleSimulatePayment(invoiceCode) {
    setPayingCode(invoiceCode);
    try {
      const res = await api.post(`/orders/${invoiceCode}/pay`);
      toast.success(res.data?.message || "Pembayaran simulasi berhasil!");
      fetchOrders();
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses pembayaran"));
    } finally {
      setPayingCode(null);
    }
  }

  function copyText(txt, label = "Teks") {
    navigator.clipboard?.writeText(txt);
    toast.success(`${label} berhasil disalin!`);
  }

  const filteredOrders = orders.filter((o) => {
    const norm = normalizeFulfillmentMethod(o.fulfillment_method);
    if (filterMethod === "delivery") return norm === "delivery";
    if (filterMethod === "pickup") return norm === "pickup";
    return true;
  });

  return (
    <div className="min-h-screen fp-home-canvas pb-24 px-4 sm:px-6 lg:px-12 pt-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-ink/10 pb-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              Pesanan Saya &amp; E-Invoice
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-2xl">
              Pantau status pengiriman, unduh e-invoice PDF, atau salin kode pengambilan showroom.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link to="/returns" className="fp-btn-glass-secondary !py-2.5 !px-4 !text-xs">
              <RotateCcw size={14} className="text-accent-strong" aria-hidden="true" />
              <span>Klaim Retur / Garansi</span>
            </Link>
            <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-4 !text-xs">
              <span>Belanja Produk Lain</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Filter Tabs */}
        <div
          className="flex flex-wrap gap-2 border-b border-ink/10 pb-4"
          role="tablist"
          aria-label="Filter metode pesanan"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filterMethod === "all"}
            onClick={() => setFilterMethod("all")}
            className={`rounded-full px-4 py-2 text-xs font-bold transition-all tabular-nums cursor-pointer ${
              filterMethod === "all"
                ? "bg-ink text-white shadow-xs"
                : "bg-white/80 border border-ink/15 text-ink-secondary hover:bg-white hover:text-ink"
            }`}
          >
            Semua Pesanan ({orders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMethod === "delivery"}
            onClick={() => setFilterMethod("delivery")}
            className={`rounded-full px-4 py-2 text-xs font-bold transition-all flex items-center gap-1.5 tabular-nums cursor-pointer ${
              filterMethod === "delivery"
                ? "bg-ink text-white shadow-xs"
                : "bg-white/80 border border-ink/15 text-ink-secondary hover:bg-white hover:text-ink"
            }`}
          >
            <Truck size={14} aria-hidden="true" />
            <span>
              Ekspedisi (
              {orders.filter((o) => normalizeFulfillmentMethod(o.fulfillment_method) === "delivery").length}
              )
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMethod === "pickup"}
            onClick={() => setFilterMethod("pickup")}
            className={`rounded-full px-4 py-2 text-xs font-bold transition-all flex items-center gap-1.5 tabular-nums cursor-pointer ${
              filterMethod === "pickup"
                ? "bg-ink text-white shadow-xs"
                : "bg-white/80 border border-ink/15 text-ink-secondary hover:bg-white hover:text-ink"
            }`}
          >
            <Store size={14} aria-hidden="true" />
            <span>
              Showroom Pickup (
              {orders.filter((o) => normalizeFulfillmentMethod(o.fulfillment_method) === "pickup").length}
              )
            </span>
          </button>
        </div>

        {/* Orders List */}
        <div>
          {loading ? (
            <SkeletonGrid />
          ) : filteredOrders.length === 0 ? (
            <div className="fp-glass-card !p-12 text-center">
              <EmptyState
                title="Belum Ada Pesanan"
                description="Anda belum memiliki riwayat pesanan pada filter ini."
                action={
                  <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-5 mt-4">
                    Buka Katalog Focalpoint.pro
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {filteredOrders.map((o) => {
                const isPaid = o.status === "paid" || o.payment_status === "paid";
                const isClickAndCollect = normalizeFulfillmentMethod(o.fulfillment_method) === "pickup";
                const isHandedOver =
                  o.ticket_status === "used" ||
                  o.order_status === "completed" ||
                  o.pickup_status === "collected";
                const hasTracking = Boolean(o.tracking_number);

                return (
                  <article key={o.id} className="fp-glass-card p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-mono text-xs font-bold text-ink">
                              {o.invoice_code}
                            </span>
                            <span className="text-xs text-ink-secondary">
                              &bull; {formatWibDateTime(o.created_at)}
                            </span>
                          </div>
                          <p className="text-xs text-ink-secondary mt-0.5">
                            Pembeli:{" "}
                            <span className="font-semibold text-ink">
                              {o.buyer_name || o.buyer_email}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold shrink-0 ${
                            isPaid
                              ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                              : "bg-amber-50 border border-amber-200 text-amber-800"
                          }`}
                        >
                          {isPaid ? "Lunas" : "Menunggu"}
                        </span>
                      </div>

                      <div className="py-4 flex gap-3.5 border-b border-ink/10">
                        <div className="h-16 w-16 shrink-0 fp-glass-stage flex items-center justify-center p-1 overflow-hidden">
                          <ProductImage
                            src={o.product?.image_url || o.event?.image_url}
                            alt={o.product_name || o.event_title || "Produk"}
                            category={o.product?.category}
                            brand={o.product?.brand?.name}
                            className="h-full w-full rounded-lg"
                            iconSize={22}
                            showBrandOnFallback={false}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-accent-strong">
                            {o.product?.brand?.name || o.product?.brand || "Focalpoint.pro"}
                          </p>
                          <h3 className="text-sm font-bold text-ink truncate mt-0.5">
                            {o.product_name || o.event_title || "Produk"}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-ink-secondary">
                            <span>
                              Varian:{" "}
                              <strong className="text-ink">
                                {o.variant_name || o.tier_name || "Standar"}
                              </strong>
                            </span>
                            <span>&bull;</span>
                            <span className="tabular-nums font-semibold text-ink">
                              {o.quantity} unit
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="py-3 text-xs">
                        {isClickAndCollect ? (
                          <div className="rounded-2xl border border-ink/10 bg-white/75 p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold flex items-center gap-1.5 text-ink">
                                <Store size={14} className="text-accent-strong" aria-hidden="true" />
                                <span>Click &amp; Collect Showroom</span>
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                  isHandedOver
                                    ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                                    : "bg-blue-50 border border-blue-200 text-blue-800"
                                }`}
                              >
                                {isHandedOver ? "Sudah Diambil" : "Siap Diambil"}
                              </span>
                            </div>
                            <p className="text-xs text-ink-secondary">
                              Lokasi:{" "}
                              <strong className="text-ink">
                                {o.store_branch?.name || o.venue?.name || "Showroom Resmi"}
                              </strong>{" "}
                              ({o.store_branch?.city || o.venue?.city || "-"})
                            </p>
                            {o.pickup_code && (
                              <div className="flex items-center justify-between rounded-xl bg-white border border-ink/10 px-3 py-1.5 mt-1">
                                <span className="text-xs text-ink-secondary">Kode Pickup:</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-extrabold text-ink text-xs tracking-wider">
                                    {o.pickup_code}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(o.pickup_code, "Kode Pickup")}
                                    className="text-ink-secondary hover:text-ink p-1 cursor-pointer"
                                    aria-label="Salin Kode Pickup"
                                  >
                                    <Copy size={12} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-ink/10 bg-white/75 p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-bold flex items-center gap-1.5 text-ink">
                                <Truck size={14} className="text-accent-strong" aria-hidden="true" />
                                <span>Ekspedisi {o.courier_name || o.shipping_courier || "Kargo"}</span>
                              </span>
                            </div>
                            <p className="text-xs text-ink-secondary line-clamp-1">
                              Alamat: {o.shipping_address || "Alamat terdaftar"}
                            </p>
                            {hasTracking ? (
                              <div className="flex items-center justify-between rounded-xl bg-white border border-ink/10 px-3 py-1.5 mt-1">
                                <span className="text-xs text-ink-secondary">No. Resi:</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-bold text-ink text-xs">
                                    {o.tracking_number}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(o.tracking_number, "Nomor Resi")}
                                    className="text-ink-secondary hover:text-ink p-1 cursor-pointer"
                                    aria-label="Salin No Resi"
                                  >
                                    <Copy size={12} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-amber-700">
                                Menunggu pemrosesan &amp; nomor resi ekspedisi.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-ink/10 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-xs text-ink-secondary block">Total</span>
                        <span className="font-display font-extrabold text-base text-ink tabular-nums">
                          {formatRupiah(o.total_price || o.total_amount)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={fileUrl(`/api/orders/${o.invoice_code}/invoice`)}
                          download={`invoice-${o.invoice_code}.pdf`}
                          className="fp-btn-glass-secondary !py-2 !px-3 !text-xs"
                          title="Unduh E-Invoice PDF"
                        >
                          <FileDown size={13} aria-hidden="true" />
                          <span>Invoice PDF</span>
                        </a>

                        {!isPaid ? (
                          <button
                            type="button"
                            onClick={() => handleSimulatePayment(o.invoice_code)}
                            disabled={payingCode === o.invoice_code}
                            className="fp-btn-glass-primary !py-2 !px-3.5 !text-xs"
                          >
                            <CreditCard size={13} aria-hidden="true" />
                            <span>
                              {payingCode === o.invoice_code ? "Memproses..." : "Bayar (Demo)"}
                            </span>
                          </button>
                        ) : (
                          <Link
                            to={`/orders/${o.invoice_code}`}
                            className="fp-btn-glass-primary !py-2 !px-3.5 !text-xs"
                          >
                            <span>Lacak Timeline</span>
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
