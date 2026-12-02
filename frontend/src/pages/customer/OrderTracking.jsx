import { useState, useEffect } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Truck,
  Store,
  CheckCircle2,
  Clock,
  Search,
  Copy,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  FileDown,
  CreditCard,
  Package,
} from "lucide-react";
import api from "../../api";
import {
  formatRupiah,
  formatWibDateTime,
  fileUrl,
  errorMessage,
} from "../../utils/format";
import {
  DELIVERY_TIMELINE_STEPS,
  PICKUP_TIMELINE_STEPS,
  normalizeFulfillmentMethod,
} from "../../utils/orderStatus";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const STEP_ICON_MAP = {
  placed: CreditCard,
  paid: CheckCircle2,
  processing: Package,
  packed: Package,
  ready_for_pickup: Store,
  shipped: Truck,
  delivered: CheckCircle2,
  completed: CheckCircle2,
};

export default function OrderTracking({ isGuest = false }) {
  const { invoice } = useParams();
  const [searchParams] = useSearchParams();

  const [invoiceInput, setInvoiceInput] = useState(
    invoice || searchParams.get("invoice") || ""
  );
  const [contactInput, setContactInput] = useState(searchParams.get("contact") || "");

  const [loading, setLoading] = useState(false);
  const [trackingData, setTrackingData] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);

  const order = trackingData?.order || trackingData;

  useDocumentTitle(
    order?.invoice_code ? `Lacak ${order.invoice_code}` : "Lacak Pesanan",
    "Lacak status pemrosesan, nomor resi pengiriman, atau kode pengambilan showroom pesanan Anda di Focalpoint.pro."
  );

  useEffect(() => {
    const targetInvoice = invoice || searchParams.get("invoice");
    const targetContact = searchParams.get("contact");
    if (targetInvoice) {
      setInvoiceInput(targetInvoice);
      if (targetContact) setContactInput(targetContact);
      if (!isGuest || targetContact) {
        fetchTracking(targetInvoice, targetContact);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice, searchParams]);

  async function fetchTracking(inv, contact) {
    if (!inv) return;
    setLoading(true);
    setHasSearched(true);
    try {
      let res;
      if (isGuest || contact) {
        res = await api.get(
          `/orders/track?invoice=${encodeURIComponent(inv)}&contact=${encodeURIComponent(
            contact || ""
          )}`
        );
      } else {
        res = await api.get(`/orders/${encodeURIComponent(inv)}/timeline`);
      }
      setTrackingData(res.data);
    } catch (err) {
      setTrackingData(null);
      toast.error(errorMessage(err, "Pesanan tidak ditemukan"));
    } finally {
      setLoading(false);
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    if (!invoiceInput.trim()) {
      toast.error("Masukkan nomor invoice pesanan");
      return;
    }
    fetchTracking(invoiceInput.trim(), contactInput.trim());
  }

  function handleCopy(txt, label = "Nomor") {
    navigator.clipboard?.writeText(txt);
    toast.success(`${label} berhasil disalin!`);
  }

  const isClickAndCollect = normalizeFulfillmentMethod(order?.fulfillment_method) === "pickup";
  const timeline = trackingData?.timeline || [];
  const steps = isClickAndCollect ? PICKUP_TIMELINE_STEPS : DELIVERY_TIMELINE_STEPS;

  function getStepStatus(stepKey, stepIdx) {
    if (!order) return "upcoming";
    const status = String(order.order_status || order.status || "").toLowerCase();

    if (!isClickAndCollect) {
      if (status === "delivered" || status === "completed") return "completed";
      if (status === "shipped") {
        if (stepIdx <= 3) return stepIdx === 3 ? "active" : "completed";
        return "upcoming";
      }
      if (status === "processing" || status === "packed") {
        if (stepIdx <= 2) return stepIdx === 2 ? "active" : "completed";
        return "upcoming";
      }
      if (order.payment_status === "paid") {
        if (stepIdx <= 1) return stepIdx === 1 ? "active" : "completed";
        return "upcoming";
      }
      return stepIdx === 0 ? "active" : "upcoming";
    }

    if (
      order.ticket_status === "used" ||
      order.pickup_status === "collected" ||
      status === "completed"
    ) {
      return "completed";
    }
    if (status === "ready_for_pickup" || order.pickup_status === "ready") {
      if (stepIdx <= 2) return stepIdx === 2 ? "active" : "completed";
      return "upcoming";
    }
    if (order.payment_status === "paid") {
      if (stepIdx <= 1) return stepIdx === 1 ? "active" : "completed";
      return "upcoming";
    }
    return stepIdx === 0 ? "active" : "upcoming";
  }

  return (
    <div className="min-h-screen fp-home-canvas pb-24">
      {/* Header Frosted Glass Bar */}
      <div className="fp-glass-bar py-8 sm:py-10 mb-8">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-ink">
            Lacak Status &amp; Timeline Pesanan
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-ink-secondary max-w-xl">
            Pantau proses pengemasan, pengiriman ekspedisi, atau kode pengambilan unit di showroom Focalpoint.pro.
          </p>

          {(isGuest || !trackingData) && (
            <form onSubmit={handleSearchSubmit} className="mt-6 fp-glass-card !p-5 sm:!p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label
                    htmlFor="track-invoice-input"
                    className="block text-xs font-semibold text-ink mb-1.5"
                  >
                    Nomor Invoice Pesanan <span className="text-accent-strong">*</span>
                  </label>
                  <input
                    id="track-invoice-input"
                    type="text"
                    required
                    value={invoiceInput}
                    onChange={(e) => setInvoiceInput(e.target.value)}
                    placeholder="Contoh: FP-20261022-XXXXXX"
                    className="w-full rounded-full border border-ink/15 bg-white/85 px-4 py-2.5 text-xs font-mono uppercase tabular-nums text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                {isGuest && (
                  <div>
                    <label
                      htmlFor="track-contact-input"
                      className="block text-xs font-semibold text-ink mb-1.5"
                    >
                      Email / Nomor WhatsApp Pemesan{" "}
                      <span className="text-accent-strong">*</span>
                    </label>
                    <input
                      id="track-contact-input"
                      type="text"
                      required
                      value={contactInput}
                      onChange={(e) => setContactInput(e.target.value)}
                      placeholder="Email atau No. HP saat checkout"
                      className="w-full rounded-full border border-ink/15 bg-white/85 px-4 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={loading}
                className="fp-btn-glass-primary !py-2.5 !px-5 !text-xs w-full sm:w-auto"
              >
                <Search size={14} aria-hidden="true" />
                <span>{loading ? "Melacak Pesanan..." : "Lacak Status Pesanan"}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Konten Pelacakan */}
      <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6">
        {loading ? (
          <div className="space-y-4" role="status" aria-busy="true">
            <div className="h-44 rounded-3xl bg-white/60 skeleton" />
            <div className="h-64 rounded-3xl bg-white/60 skeleton" />
          </div>
        ) : trackingData && order ? (
          <div className="space-y-6">
            {/* Header Status Card */}
            <section className="fp-glass-card p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-ink/10 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <span className="font-mono text-xs font-bold text-ink bg-white px-3 py-1 rounded-full border border-ink/10 tabular-nums shadow-2xs">
                      {order.invoice_code}
                    </span>
                    <span className="rounded-full bg-ink/[0.06] border border-ink/10 px-3 py-1 text-xs font-bold text-ink-secondary">
                      {isClickAndCollect ? "Click & Collect Showroom" : "Ekspedisi Delivery"}
                    </span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
                    {order.product_name || order.product_title || order.product?.name || "Produk Focalpoint"}
                  </h2>
                  <p className="text-xs text-ink-secondary mt-1 tabular-nums">
                    Total Transaksi:{" "}
                    <strong className="text-ink font-bold">{formatRupiah(order.total_price)}</strong>{" "}
                    &bull; Dipesan: {formatWibDateTime(order.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={fileUrl(`/api/orders/${order.invoice_code}/invoice`)}
                    download={`invoice-${order.invoice_code}.pdf`}
                    className="fp-btn-glass-secondary !py-2 !px-4 !text-xs"
                  >
                    <FileDown size={14} aria-hidden="true" />
                    <span>Unduh Invoice PDF</span>
                  </a>
                </div>
              </div>

              {/* Stepper Timeline Visual dengan Ikon */}
              <div className="py-8">
                <div className="relative">
                  <div
                    className="hidden sm:block absolute top-5 left-8 right-8 h-0.5 bg-ink/10"
                    aria-hidden="true"
                  />
                  <ol
                    className={`grid grid-cols-1 ${
                      isClickAndCollect ? "sm:grid-cols-4" : "sm:grid-cols-5"
                    } gap-4 sm:gap-2`}
                  >
                    {steps.map((st, idx) => {
                      const state = getStepStatus(st.key, idx);
                      const StepIcon = STEP_ICON_MAP[st.key] || Clock;
                      return (
                        <li
                          key={st.key}
                          aria-current={state === "active" ? "step" : undefined}
                          className="relative flex sm:flex-col items-start sm:items-center gap-3 sm:gap-2 text-left sm:text-center"
                        >
                          <div
                            className={`z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-all tabular-nums shadow-xs ${
                              state === "completed"
                                ? "border-ink bg-ink text-white"
                                : state === "active"
                                ? "border-accent bg-white text-accent-strong ring-4 ring-accent/20"
                                : "border-ink/15 bg-white text-ink-secondary"
                            }`}
                          >
                            <StepIcon size={17} aria-hidden="true" />
                          </div>
                          <div>
                            <p
                              className={`text-xs font-bold leading-tight ${
                                state === "upcoming" ? "text-ink-secondary" : "text-ink"
                              }`}
                            >
                              {st.label}
                            </p>
                            <p className="text-[11px] text-ink-secondary mt-0.5 hidden sm:block">
                              {st.desc}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              {/* Resi ATAU Pickup Pass Card */}
              <div className="mt-2 rounded-2xl border border-ink/10 bg-white/80 p-5 shadow-xs">
                {!isClickAndCollect ? (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                        Ekspedisi &amp; Nomor Resi Pengiriman
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3">
                        <span className="text-base font-bold text-ink">
                          {trackingData?.shipping_courier || order.shipping_courier || "JNE Trucking"}
                        </span>
                        {trackingData?.tracking_number ? (
                          <div className="flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3.5 py-1 shadow-2xs">
                            <code className="text-xs font-bold text-ink tracking-wider tabular-nums">
                              {trackingData.tracking_number}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy(trackingData.tracking_number, "Nomor Resi")}
                              className="text-ink-secondary hover:text-ink transition-colors p-1 cursor-pointer"
                              aria-label="Salin Nomor Resi"
                            >
                              <Copy size={13} aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <span className="rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-800 px-3 py-1 text-xs font-bold">
                            Menunggu Penjemputan Kurir
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-ink-secondary">
                        Alamat Tujuan:{" "}
                        <span className="text-ink font-medium">
                          {order.shipping_address || "Alamat terdaftar"}
                        </span>
                      </p>
                    </div>

                    {trackingData?.tracking_number && (
                      <a
                        href="https://berdu.id/cek-resi"
                        target="_blank"
                        rel="noreferrer"
                        className="fp-btn-glass-secondary !py-2 !px-4 !text-xs self-start sm:self-auto"
                      >
                        <span>Cek Resi Ekspedisi</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-accent-strong flex items-center gap-1.5">
                        <Store size={14} aria-hidden="true" />
                        <span>Showroom Pickup Pass</span>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        Lokasi Pengambilan:{" "}
                        <strong className="text-ink">
                          {trackingData?.branch?.name || "Focalpoint.pro Showroom"}
                        </strong>
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {trackingData?.branch?.address || "Jakarta"}
                      </p>
                    </div>

                    {trackingData?.pickup_code ? (
                      <div className="rounded-2xl border border-ink/10 bg-white px-5 py-3 text-center shadow-xs">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                          Kode Verifikasi Pickup
                        </div>
                        <div className="flex items-center justify-center gap-2 mt-1">
                          <span className="font-mono text-lg font-extrabold tracking-widest text-ink tabular-nums">
                            {trackingData.pickup_code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(trackingData.pickup_code, "Kode Pickup")}
                            className="text-ink-secondary hover:text-ink transition-colors p-1 cursor-pointer"
                            aria-label="Salin Kode Pickup"
                          >
                            <Copy size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-800 px-3 py-1 text-xs font-bold">
                        Kode aktif setelah pembayaran lunas
                      </span>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Riwayat Kronologis Status */}
            <section className="fp-glass-card p-6 sm:p-8">
              <h2 className="font-display text-base font-bold text-ink mb-5 flex items-center gap-2">
                <Clock size={16} className="text-accent-strong" aria-hidden="true" />
                <span>Log Kronologis Pesanan (WIB)</span>
              </h2>

              <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-ink/15">
                {timeline.map((entry, idx) => (
                  <div key={entry.id || idx} className="relative">
                    <div className="absolute -left-6 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-ink">
                      <div className="h-1.5 w-1.5 rounded-full bg-white" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-bold text-ink uppercase tracking-wide">
                          {entry.status.replace(/_/g, " ")}
                        </p>
                        <span className="text-xs text-ink-secondary font-mono tabular-nums">
                          {formatWibDateTime(entry.created_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                        {entry.note || "Status pesanan telah diperbarui."}
                      </p>
                      {entry.actor && (
                        <p className="mt-0.5 text-xs text-ink-secondary">
                          Petugas: <span className="font-medium text-ink">{entry.actor}</span>
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Bantuan */}
            <div className="fp-glass-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-white shadow-xs">
                  <ShieldCheck size={20} aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-ink">
                    Butuh Bantuan Pengiriman atau Klaim Garansi?
                  </h3>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Tim staf showroom Focalpoint.pro siap membantu verifikasi pesanan Anda.
                  </p>
                </div>
              </div>
              <Link
                to="/help"
                className="fp-btn-glass-secondary !py-2 !px-4 !text-xs shrink-0"
              >
                <span>Pusat Bantuan</span>
                <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : hasSearched ? (
          <div className="fp-glass-card !p-12 text-center" role="alert">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600 mb-3 border border-rose-200">
              <AlertCircle size={24} aria-hidden="true" />
            </div>
            <h2 className="font-display text-base font-bold text-ink">Pesanan Tidak Ditemukan</h2>
            <p className="mt-1 text-xs text-ink-secondary max-w-sm mx-auto">
              Periksa kembali nomor invoice dan email atau nomor WhatsApp yang digunakan saat checkout.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
