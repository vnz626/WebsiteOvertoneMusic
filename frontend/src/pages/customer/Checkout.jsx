import { useEffect, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  CreditCard,
  FileDown,
  MapPin,
  ShieldCheck,
  Store,
  Truck,
} from "lucide-react";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import ProductImage from "../../components/ui/ProductImage";
import Skeleton from "../../components/ui/Skeleton";
import EmptyState from "../../components/ui/EmptyState";
import { errorMessage, fileUrl, formatRupiah } from "../../utils/format";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const COURIER_OPTIONS = [
  { id: "JNE Trucking", name: "JNE Trucking (Packing Kayu & Asuransi)", cost: 45000, etd: "2–4 hari kerja" },
  { id: "SiCepat Cargo", name: "SiCepat Cargo (Berasuransi)", cost: 50000, etd: "1–3 hari kerja" },
  { id: "Focalpoint Express", name: "Focalpoint Express (Kurir Khusus)", cost: 75000, etd: "1 hari kerja" },
];

const PAYMENT_OPTIONS = [
  { id: "Transfer Bank (Virtual Account)", label: "Transfer Bank (Virtual Account)", desc: "BCA, Mandiri, BNI, dan BRI. Nomor virtual account dibuat untuk pesanan ini." },
  { id: "QRIS", label: "QRIS", desc: "Bayar dari aplikasi bank atau dompet digital apa pun yang mendukung QRIS." },
  { id: "Kartu Kredit/Debit", label: "Kartu Kredit / Debit", desc: "Visa dan Mastercard." },
  { id: "E-Wallet", label: "E-Wallet", desc: "GoPay, OVO, DANA, dan ShopeePay." },
];

const STEPS = [
  { num: 1, label: "Pengiriman" },
  { num: 2, label: "Pembayaran" },
  { num: 3, label: "Konfirmasi" },
];

function validateIndonesianPhone(raw) {
  const cleaned = String(raw || "").replace(/[\s\-().]/g, "");
  return /^(\+62|62|0)8[0-9]{7,12}$/.test(cleaned);
}

export default function Checkout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  useDocumentTitle("Checkout");

  const searchParams = new URLSearchParams(location.search);
  const eventId =
    location.state?.eventId ||
    location.state?.productId ||
    searchParams.get("productId") ||
    searchParams.get("eventId");
  const tierId =
    location.state?.tierId ||
    location.state?.variantId ||
    searchParams.get("variantId") ||
    searchParams.get("tierId");
  const cartItems = Array.isArray(location.state?.cartItems)
    ? location.state.cartItems.filter((c) => c?.product && c?.variant && Number(c.quantity) > 0)
    : [];
  const isCart = cartItems.length > 0;
  const cart = useCart();
  const initialQuantity = Number(isCart ? cartItems[0].quantity : location.state?.quantity || 1);

  const [instrument, setInstrument] = useState(
    location.state?.instrument || location.state?.product || (isCart ? cartItems[0].product : null)
  );
  const [tier, setTier] = useState(
    location.state?.tier || location.state?.variant || (isCart ? cartItems[0].variant : null)
  );
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(Boolean(!instrument));
  const [submitting, setSubmitting] = useState(false);

  // Stepper & mobile summary toggle
  const [step, setStep] = useState(1);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);
  const [createdOrders, setCreatedOrders] = useState([]);

  // Form states
  const [quantity] = useState(initialQuantity);
  const [fulfillmentMethod, setFulfillmentMethod] = useState("delivery"); // 'delivery' | 'pickup'
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [selectedCourier, setSelectedCourier] = useState(COURIER_OPTIONS[0]);
  const [buyerName, setBuyerName] = useState(user?.name || "");
  const [buyerEmail, setBuyerEmail] = useState(user?.email || "");
  const [buyerPhone, setBuyerPhone] = useState(user?.phone || "");
  const [fieldErrors, setFieldErrors] = useState({});
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_OPTIONS[0].id);

  useEffect(() => {
    if (user) {
      if (!buyerName && user.name) setBuyerName(user.name);
      if (!buyerEmail && user.email) setBuyerEmail(user.email);
      if (!buyerPhone && user.phone) setBuyerPhone(user.phone);
      if (!shippingAddress && user.address) setShippingAddress(user.address);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Ambil daftar showroom aktif dari /products/branches
  useEffect(() => {
    api
      .get("/products/branches")
      .then((res) => {
        const list = (res.data?.data || []).filter((b) => b.branch_type !== "warehouse");
        setBranches(list);
        if (list.length > 0 && !selectedBranchId) {
          setSelectedBranchId(String(list[0].id));
        }
      })
      .catch(() => {});

    if (!instrument && eventId) {
      setLoading(true);
      api
        .get(`/products/${eventId}`)
        .then((res) => {
          const prod = res.data?.data;
          setInstrument(prod);
          const vList = prod?.variants || prod?.tiers || [];
          if (vList.length > 0) {
            const targetTier = tierId
              ? vList.find((v) => String(v.id) === String(tierId))
              : vList[0];
            setTier(targetTier || vList[0]);
          }
        })
        .catch(() => setInstrument(null))
        .finally(() => setLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, tierId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <Skeleton className="h-96 w-full rounded-3xl" />
      </div>
    );
  }

  if (!instrument) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <EmptyState
          title="Tidak Ada Produk yang Dipilih"
          description="Silakan buka katalog produk untuk memilih peralatan yang ingin Anda beli."
          action={
            <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-5">
              Jelajahi Katalog Produk
            </Link>
          }
        />
      </div>
    );
  }

  // Satu produk (Beli Sekarang) atau beberapa produk (dari keranjang)
  const lines = (isCart ? cartItems : [{ product: instrument, variant: tier, quantity }]).map((l) => {
    const clear = Boolean(l.variant?.is_clearance_active);
    const normal = Number(l.variant?.price || l.product?.price || 0);
    const unit = clear && l.variant?.clearance_price ? Number(l.variant.clearance_price) : normal;
    return { ...l, clear, normal, unit };
  });
  const totalUnits = lines.reduce((sum, l) => sum + l.quantity, 0);
  const subtotal = lines.reduce((sum, l) => sum + l.unit * l.quantity, 0);
  const shippingCost = fulfillmentMethod === "delivery" ? selectedCourier.cost : 0;
  const grandTotal = subtotal + shippingCost;
  const totalSavings = lines.reduce((sum, l) => (l.clear ? sum + (l.normal - l.unit) * l.quantity : sum), 0);
  const selectedBranch = branches.find((b) => String(b.id) === String(selectedBranchId));

  function clearError(field) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validateStep1() {
    const errs = {};
    if (buyerName.trim().length < 2) {
      errs.buyerName = "Nama lengkap minimal 2 karakter.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail.trim())) {
      errs.buyerEmail = "Masukkan alamat email yang valid.";
    }
    if (!validateIndonesianPhone(buyerPhone)) {
      errs.buyerPhone = "Gunakan nomor WhatsApp Indonesia valid (contoh: 081234567890).";
    }
    if (fulfillmentMethod === "delivery" && shippingAddress.trim().length < 8) {
      errs.shippingAddress = "Alamat pengiriman lengkap wajib diisi (jalan, kota, kode pos).";
    }
    if (fulfillmentMethod === "pickup" && !selectedBranchId) {
      errs.selectedBranchId = "Pilih salah satu lokasi showroom.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleNextStep(e) {
    e.preventDefault();
    if (!validateStep1()) {
      toast.error("Periksa kembali data yang ditandai.");
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleConfirmOrder() {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const base = {
        fulfillment_method: fulfillmentMethod,
        shipping_address: fulfillmentMethod === "delivery" ? shippingAddress.trim() : undefined,
        shipping_courier: fulfillmentMethod === "delivery" ? selectedCourier.id : undefined,
        courier_name: fulfillmentMethod === "delivery" ? selectedCourier.name : undefined,
        pickup_branch_id: fulfillmentMethod === "pickup" ? Number(selectedBranchId) : undefined,
        buyer_name: buyerName.trim(),
        buyer_email: buyerEmail.trim(),
        buyer_phone: buyerPhone.trim(),
        payment_method: paymentMethod,
        simulate_payment: true,
      };

      // Satu invoice per produk; ongkos kirim hanya dibebankan pada invoice pertama.
      const created = [];
      let failure = null;
      for (let i = 0; i < lines.length; i += 1) {
        const l = lines[i];
        try {
          const res = await api.post("/orders", {
            ...base,
            product_id: l.product.id,
            variant_id: l.variant?.id,
            quantity: l.quantity,
            shipping_cost: i === 0 ? shippingCost : 0,
          });
          created.push({ order: res.data?.data || {}, line: l });
        } catch (err) {
          failure = { line: l, message: errorMessage(err, "Gagal memproses pesanan") };
          break;
        }
      }

      if (created.length > 0) {
        if (isCart) cart.removeMany(created.map((c) => c.line.variant?.id));
        setCreatedOrders(created);
        setCreatedOrder(created[0].order);
        setStep(3);
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (failure) {
          toast.error(`${failure.line.product.name}: ${failure.message}. Produk lain sudah diproses.`);
        } else {
          toast.success(created.length > 1 ? `${created.length} pesanan berhasil dikonfirmasi!` : "Pesanan berhasil dikonfirmasi!");
        }
      } else if (failure) {
        toast.error(failure.message);
      }
    } catch (err) {
      toast.error(errorMessage(err, "Gagal memproses pesanan"));
    } finally {
      setSubmitting(false);
    }
  }

  function copyText(text, label) {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    toast.success(`${label} disalin.`);
  }

  function renderSummaryCard() {
    return (
      <div className="fp-glass-card p-6 sm:p-7">
        <h2 className="font-display font-bold text-sm text-ink uppercase tracking-wider border-b border-ink/10 pb-3">
          Ringkasan Pesanan
        </h2>

        <ul className="divide-y divide-ink/10 border-b border-ink/10">
          {lines.map((l) => (
            <li key={l.variant?.id ?? l.product.id} className="py-4 flex gap-3.5">
              <div className="h-20 w-20 shrink-0 fp-glass-stage flex items-center justify-center p-1.5 overflow-hidden">
                <ProductImage
                  src={l.variant?.image_url || l.product?.image_url}
                  alt={l.product?.name || "Produk"}
                  category={l.product?.category}
                  brand={l.product?.brand?.name || l.product?.organizer}
                  className="h-full w-full rounded-lg"
                  iconSize={24}
                  showBrandOnFallback={false}
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-accent-strong">
                  {l.product?.brand?.name || l.product?.brand || l.product?.organizer || "Focalpoint.pro"}
                </p>
                <h3 className="text-sm font-bold text-ink truncate mt-0.5">{l.product?.name}</h3>
                {l.variant && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="text-xs text-ink-secondary">
                      Varian:{" "}
                      <strong className="text-ink font-semibold">
                        {l.variant.variant_name || l.variant.color_finish || l.variant.tier_name}
                      </strong>
                    </span>
                    {l.clear && (
                      <span className="rounded-full bg-accent text-white px-2 py-0.5 text-[11px] font-bold">
                        Diskon -{l.variant.discount_percent}%
                      </span>
                    )}
                  </div>
                )}
                <p className="text-xs font-bold text-ink mt-1.5 tabular-nums">
                  {formatRupiah(l.unit)}{" "}
                  <span className="text-xs font-normal text-ink-secondary">&times; {l.quantity} unit</span>
                </p>
              </div>
            </li>
          ))}
        </ul>

        <div className="py-4 space-y-2.5 border-b border-ink/10 text-xs tabular-nums">
          {totalSavings > 0 && (
            <div className="flex items-center justify-between text-emerald-900 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-200 font-bold">
              <span>Hemat Clearance</span>
              <span>-{formatRupiah(totalSavings)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-ink-secondary">
            <span>Subtotal ({totalUnits} unit)</span>
            <span className="text-ink font-semibold">{formatRupiah(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-ink-secondary">
            <span>Pemenuhan</span>
            <span className="text-ink font-medium">
              {fulfillmentMethod === "delivery" ? "Ekspedisi Berasuransi" : "Click & Collect Showroom"}
            </span>
          </div>
          <div className="flex items-center justify-between text-ink-secondary">
            <span>Ongkos Kirim</span>
            <span className="text-ink font-semibold">
              {shippingCost === 0 ? (
                <span className="text-emerald-700 font-bold">GRATIS (Rp 0)</span>
              ) : (
                formatRupiah(shippingCost)
              )}
            </span>
          </div>
        </div>

        <div className="py-4 flex items-baseline justify-between tabular-nums">
          <span className="font-bold text-sm text-ink">Total Pembayaran</span>
          <span className="font-display font-extrabold text-xl sm:text-2xl text-ink">
            {formatRupiah(grandTotal)}
          </span>
        </div>

        <div className="pt-3 border-t border-ink/10 flex items-center justify-center gap-1.5 text-xs text-ink-secondary text-center">
          <ShieldCheck size={14} className="text-emerald-600 shrink-0" aria-hidden="true" />
          <span>Garansi resmi &amp; e-invoice otomatis</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen fp-home-canvas pb-24">
      {/* Header Bar */}
      <div className="fp-glass-bar py-3.5 mb-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link
            to={isCart ? "/cart" : `/products/${instrument.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>{isCart ? "Kembali ke Keranjang" : "Kembali ke Produk"}</span>
          </Link>
          <div className="flex items-center gap-2 text-xs text-ink font-bold tracking-wider uppercase">
            <ShieldCheck size={14} className="text-emerald-600" aria-hidden="true" />
            <span>Checkout Focalpoint.pro</span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              Checkout Pesanan
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary">
              Selesaikan 3 langkah di bawah untuk membuat pesanan dan menerbitkan e-invoice.
            </p>
          </div>

          {/* 3-Step Indicator */}
          <nav aria-label="Tahapan Checkout" className="flex items-center gap-2 sm:gap-3">
            {STEPS.map((st, idx) => {
              const active = step === st.num;
              const completed = step > st.num;
              return (
                <div key={st.num} className="flex items-center gap-2">
                  <div
                    aria-current={active ? "step" : undefined}
                    className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold border transition-all ${
                      active
                        ? "bg-ink text-white border-ink shadow-xs"
                        : completed
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-white/80 text-ink-secondary border-ink/10"
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                        active
                          ? "bg-accent text-white"
                          : completed
                          ? "bg-emerald-600 text-white"
                          : "bg-ink/10 text-ink"
                      }`}
                    >
                      {completed ? <Check size={11} aria-hidden="true" /> : st.num}
                    </span>
                    <span className="hidden sm:inline">{st.label}</span>
                  </div>
                  {idx < STEPS.length - 1 && (
                    <span className="h-px w-4 bg-ink/15" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Ringkasan Mobile (Collapsible di atas form saat Step 1 & 2) */}
        {step < 3 && (
          <div className="lg:hidden mb-6 fp-glass-card !p-4">
            <button
              type="button"
              aria-expanded={mobileSummaryOpen}
              onClick={() => setMobileSummaryOpen((o) => !o)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <p className="text-xs font-semibold text-ink-secondary">
                  {isCart ? `${lines.length} produk · ${totalUnits} unit` : `${instrument.name} × ${quantity}`}
                </p>
                <p className="font-display text-base font-extrabold text-ink tabular-nums">
                  Total: {formatRupiah(grandTotal)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-accent-strong">
                <span>{mobileSummaryOpen ? "Tutup" : "Rincian"}</span>
                <ChevronDown
                  size={15}
                  className={`transition-transform ${mobileSummaryOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </span>
            </button>
            {mobileSummaryOpen && <div className="mt-4 pt-3 border-t border-ink/10">{renderSummaryCard()}</div>}
          </div>
        )}

        {/* LANGKAH 3: KONFIRMASI PESANAN */}
        {step === 3 && createdOrder ? (
          <div className="mx-auto max-w-2xl fp-glass-card p-6 sm:p-8 text-center space-y-6">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={30} aria-hidden="true" />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-accent-strong">
                Pembayaran Berhasil
              </p>
              <h2 className="mt-1 font-display text-2xl font-extrabold text-ink">
                Pesanan Dikonfirmasi
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-ink-secondary">
                Simpan kode invoice di bawah untuk pelacakan status atau pengambilan di showroom.
              </p>
            </div>

            <div className="rounded-2xl border border-ink/10 bg-white/80 p-4 flex flex-wrap items-center justify-between gap-3 text-left">
              <div>
                <p className="text-xs text-ink-secondary">Nomor Invoice</p>
                <p className="font-mono text-base font-extrabold text-ink tabular-nums">
                  {createdOrder.invoice_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(createdOrder.invoice_code, "Nomor invoice")}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-bold text-ink hover:border-accent cursor-pointer"
              >
                <Copy size={13} aria-hidden="true" />
                <span>Salin</span>
              </button>
            </div>

            {/* QR Pickup Pass bila Click & Collect */}
            {fulfillmentMethod === "pickup" ? (
              <div className="rounded-2xl border border-ink/10 bg-white p-6 space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-ink">
                  QR Code &amp; Kode Pengambilan Showroom
                </p>
                <div className="inline-flex rounded-2xl border border-ink/10 bg-white p-4 shadow-xs">
                  <QRCodeSVG
                    value={createdOrder.pickup_code || createdOrder.invoice_code}
                    size={160}
                    level="M"
                  />
                </div>
                {createdOrder.pickup_code && (
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-base font-extrabold text-accent-strong tracking-wider">
                      {createdOrder.pickup_code}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(createdOrder.pickup_code, "Kode pickup")}
                      aria-label="Salin kode pickup"
                      className="rounded-full border border-ink/15 p-1.5 text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      <Copy size={13} aria-hidden="true" />
                    </button>
                  </div>
                )}
                {selectedBranch && (
                  <div className="rounded-xl bg-surface-subtle p-3.5 text-left text-xs space-y-1">
                    <p className="font-bold text-ink flex items-center gap-1.5">
                      <MapPin size={14} className="text-accent-strong shrink-0" aria-hidden="true" />
                      <span>{selectedBranch.name}</span>
                    </p>
                    <p className="text-ink-secondary">
                      {selectedBranch.address}, {selectedBranch.city}
                    </p>
                    {selectedBranch.operating_hours && (
                      <p className="text-ink-secondary">
                        Jam operasional: {selectedBranch.operating_hours}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-ink/10 bg-white/80 p-4 text-left text-xs space-y-1.5">
                <p className="font-bold text-ink flex items-center gap-1.5">
                  <Truck size={14} className="text-accent-strong" aria-hidden="true" />
                  <span>{selectedCourier.name}</span>
                </p>
                <p className="text-ink-secondary">{shippingAddress}</p>
                <p className="text-ink-secondary">Estimasi tiba: {selectedCourier.etd}</p>
              </div>
            )}

            {createdOrders.length > 1 && (
              <div className="rounded-2xl border border-ink/10 bg-white/80 p-4 text-left space-y-3">
                <p className="text-xs font-bold text-ink">Seluruh invoice ({createdOrders.length})</p>
                <ul className="divide-y divide-ink/10">
                  {createdOrders.map(({ order, line }) => (
                    <li key={order.invoice_code} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="min-w-0">
                        <span className="block font-semibold text-ink truncate">{line.product.name}</span>
                        <span className="block font-mono text-ink-secondary">
                          {order.invoice_code}
                          {order.pickup_code ? ` · ${order.pickup_code}` : ""}
                        </span>
                      </span>
                      <a
                        href={fileUrl(`/api/orders/${order.invoice_code}/invoice`)}
                        download={`invoice-${order.invoice_code}.pdf`}
                        className="inline-flex items-center gap-1 font-bold text-accent-strong hover:underline"
                      >
                        <FileDown size={13} aria-hidden="true" />
                        <span>PDF</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to={
                  isAuthenticated
                    ? `/orders/${createdOrder.invoice_code}`
                    : `/track?invoice=${encodeURIComponent(createdOrder.invoice_code)}`
                }
                className="fp-btn-glass-primary !py-2.5 !px-5 !text-xs"
              >
                <span>{isAuthenticated ? "Lihat Pesanan" : "Lacak Pesanan"}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
              <a
                href={fileUrl(`/api/orders/${createdOrder.invoice_code}/invoice`)}
                download={`invoice-${createdOrder.invoice_code}.pdf`}
                className="fp-btn-glass-secondary !py-2.5 !px-5 !text-xs"
              >
                <FileDown size={14} aria-hidden="true" />
                <span>Unduh Invoice PDF</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Kolom Kiri (Step 1 & 2) */}
            <div className="lg:col-span-7 space-y-6">
              {step === 1 && (
                <form onSubmit={handleNextStep} noValidate className="space-y-6">
                  {/* Identitas Pembeli */}
                  <section className="fp-glass-card p-6 sm:p-7">
                    <h2 className="font-display text-sm font-bold text-ink uppercase tracking-wider mb-4 pb-3 border-b border-ink/10">
                      Identitas Pembeli &amp; Garansi
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="checkout-buyer-name"
                          className="block text-xs font-semibold text-ink mb-1.5"
                        >
                          Nama Lengkap <span className="text-accent-strong">*</span>
                        </label>
                        <input
                          id="checkout-buyer-name"
                          type="text"
                          value={buyerName}
                          aria-invalid={Boolean(fieldErrors.buyerName)}
                          onChange={(e) => {
                            setBuyerName(e.target.value);
                            clearError("buyerName");
                          }}
                          className={`w-full rounded-full border bg-white/85 px-4 py-2 text-xs text-ink focus:outline-none ${
                            fieldErrors.buyerName
                              ? "border-rose-500 focus:border-rose-600"
                              : "border-ink/15 focus:border-accent"
                          }`}
                          placeholder="Contoh: Hendra Wijaya"
                        />
                        {fieldErrors.buyerName && (
                          <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                            {fieldErrors.buyerName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-buyer-email"
                          className="block text-xs font-semibold text-ink mb-1.5"
                        >
                          Email (E-Invoice) <span className="text-accent-strong">*</span>
                        </label>
                        <input
                          id="checkout-buyer-email"
                          type="email"
                          value={buyerEmail}
                          aria-invalid={Boolean(fieldErrors.buyerEmail)}
                          onChange={(e) => {
                            setBuyerEmail(e.target.value);
                            clearError("buyerEmail");
                          }}
                          className={`w-full rounded-full border bg-white/85 px-4 py-2 text-xs text-ink focus:outline-none ${
                            fieldErrors.buyerEmail
                              ? "border-rose-500 focus:border-rose-600"
                              : "border-ink/15 focus:border-accent"
                          }`}
                          placeholder="nama@email.com"
                        />
                        {fieldErrors.buyerEmail && (
                          <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                            {fieldErrors.buyerEmail}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-buyer-phone"
                          className="block text-xs font-semibold text-ink mb-1.5"
                        >
                          Nomor WhatsApp <span className="text-accent-strong">*</span>
                        </label>
                        <input
                          id="checkout-buyer-phone"
                          type="tel"
                          value={buyerPhone}
                          aria-invalid={Boolean(fieldErrors.buyerPhone)}
                          onChange={(e) => {
                            setBuyerPhone(e.target.value);
                            clearError("buyerPhone");
                          }}
                          className={`w-full rounded-full border bg-white/85 px-4 py-2 text-xs text-ink tabular-nums focus:outline-none ${
                            fieldErrors.buyerPhone
                              ? "border-rose-500 focus:border-rose-600"
                              : "border-ink/15 focus:border-accent"
                          }`}
                          placeholder="081234567890"
                        />
                        {fieldErrors.buyerPhone && (
                          <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                            {fieldErrors.buyerPhone}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Metode Pemenuhan */}
                  <section className="fp-glass-card p-6 sm:p-7">
                    <h2 className="font-display text-sm font-bold text-ink uppercase tracking-wider mb-4 pb-3 border-b border-ink/10">
                      Metode Pengiriman atau Pengambilan
                    </h2>

                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5"
                      role="radiogroup"
                      aria-label="Metode pemenuhan pesanan"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={fulfillmentMethod === "delivery"}
                        onClick={() => setFulfillmentMethod("delivery")}
                        className={`flex items-center justify-center gap-2.5 rounded-full p-3.5 text-xs font-bold transition-all cursor-pointer ${
                          fulfillmentMethod === "delivery"
                            ? "bg-ink text-white shadow-xs"
                            : "bg-white/80 border border-ink/15 text-ink-secondary hover:bg-white hover:text-ink"
                        }`}
                      >
                        <Truck size={16} aria-hidden="true" />
                        <span>Kirim Ekspedisi</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={fulfillmentMethod === "pickup"}
                        onClick={() => setFulfillmentMethod("pickup")}
                        className={`flex items-center justify-center gap-2.5 rounded-full p-3.5 text-xs font-bold transition-all cursor-pointer ${
                          fulfillmentMethod === "pickup"
                            ? "bg-ink text-white shadow-xs"
                            : "bg-white/80 border border-ink/15 text-ink-secondary hover:bg-white hover:text-ink"
                        }`}
                      >
                        <Store size={16} aria-hidden="true" />
                        <span>Click &amp; Collect Showroom</span>
                      </button>
                    </div>

                    {fulfillmentMethod === "delivery" ? (
                      <div className="space-y-4">
                        <div>
                          <label
                            htmlFor="checkout-shipping-address"
                            className="block text-xs font-semibold text-ink mb-1.5"
                          >
                            Alamat Lengkap Pengiriman <span className="text-accent-strong">*</span>
                          </label>
                          <textarea
                            id="checkout-shipping-address"
                            rows={3}
                            value={shippingAddress}
                            aria-invalid={Boolean(fieldErrors.shippingAddress)}
                            onChange={(e) => {
                              setShippingAddress(e.target.value);
                              clearError("shippingAddress");
                            }}
                            placeholder="Jalan, nomor, kelurahan/kecamatan, kota, dan kode pos"
                            className={`w-full rounded-2xl border bg-white/85 p-3 text-xs text-ink focus:outline-none ${
                              fieldErrors.shippingAddress
                                ? "border-rose-500 focus:border-rose-600"
                                : "border-ink/15 focus:border-accent"
                            }`}
                          />
                          {fieldErrors.shippingAddress && (
                            <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                              {fieldErrors.shippingAddress}
                            </p>
                          )}
                        </div>

                        <div>
                          <span className="block text-xs font-semibold text-ink mb-2">
                            Pilihan Kurir
                          </span>
                          <div className="space-y-2">
                            {COURIER_OPTIONS.map((c) => {
                              const checked = selectedCourier.id === c.id;
                              return (
                                <label
                                  key={c.id}
                                  className={`flex items-center justify-between rounded-2xl border p-3.5 cursor-pointer transition-all ${
                                    checked
                                      ? "border-accent bg-accent/10 ring-1 ring-accent"
                                      : "border-ink/10 bg-white/80 hover:bg-white"
                                  }`}
                                >
                                  <div className="flex items-center gap-3">
                                    <input
                                      type="radio"
                                      name="courier"
                                      checked={checked}
                                      onChange={() => setSelectedCourier(c)}
                                      className="h-4 w-4 accent-accent"
                                    />
                                    <div>
                                      <p className="text-xs font-bold text-ink">{c.name}</p>
                                      <p className="text-xs text-ink-secondary">Estimasi: {c.etd}</p>
                                    </div>
                                  </div>
                                  <span className="text-xs font-bold text-ink tabular-nums">
                                    {formatRupiah(c.cost)}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="rounded-2xl border border-ink/10 bg-white/80 p-4 text-xs text-ink-secondary">
                          <p className="font-bold flex items-center gap-1.5 text-ink">
                            <Store size={15} className="text-accent-strong" aria-hidden="true" />
                            <span>Gratis Ongkir (Rp 0) — Ambil di Cabang Showroom</span>
                          </p>
                          <p className="mt-1 leading-relaxed">
                            Setelah konfirmasi selesai, Anda menerima QR Code dan kode pickup untuk ditunjukkan di kasir cabang.
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="checkout-pickup-branch"
                            className="block text-xs font-semibold text-ink mb-1.5"
                          >
                            Pilih Lokasi Showroom <span className="text-accent-strong">*</span>
                          </label>
                          <select
                            id="checkout-pickup-branch"
                            value={selectedBranchId}
                            onChange={(e) => {
                              setSelectedBranchId(e.target.value);
                              clearError("selectedBranchId");
                            }}
                            className="w-full rounded-full border border-ink/15 bg-white/85 px-4 py-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                          >
                            {branches.length === 0 ? (
                              <option value="">Memuat lokasi showroom...</option>
                            ) : (
                              branches.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name} ({v.city})
                                </option>
                              ))
                            )}
                          </select>
                          {fieldErrors.selectedBranchId && (
                            <p role="alert" className="mt-1 text-xs text-rose-700 font-medium">
                              {fieldErrors.selectedBranchId}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </section>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="fp-btn-glass-primary w-full sm:w-auto !py-3.5 !px-7 !text-sm !font-bold"
                    >
                      <span>Lanjut ke Pembayaran</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <section className="fp-glass-card p-6 sm:p-7 space-y-5">
                    <h2 className="font-display text-sm font-bold text-ink uppercase tracking-wider pb-3 border-b border-ink/10 flex items-center gap-2">
                      <CreditCard size={16} className="text-accent-strong" aria-hidden="true" />
                      <span>Metode Pembayaran</span>
                    </h2>

                    <div className="space-y-3" role="radiogroup" aria-label="Metode pembayaran">
                      {PAYMENT_OPTIONS.map((opt) => {
                        const active = paymentMethod === opt.id;
                        return (
                          <label
                            key={opt.id}
                            className={`rounded-2xl border p-4 flex items-start gap-3 cursor-pointer transition-colors ${
                              active ? "border-accent bg-accent/10" : "border-ink/10 bg-white/70 hover:border-ink/25"
                            }`}
                          >
                            <input
                              type="radio"
                              name="payment_method"
                              checked={active}
                              onChange={() => setPaymentMethod(opt.id)}
                              className="mt-1 h-4 w-4 accent-accent"
                            />
                            <div className="text-xs space-y-1">
                              <p className="font-bold text-sm text-ink">{opt.label}</p>
                              <p className="text-ink-secondary leading-relaxed">{opt.desc}</p>
                            </div>
                          </label>
                        );
                      })}
                      <p className="text-xs text-ink-secondary">
                        Pembayaran terkonfirmasi otomatis. Pesanan langsung berstatus lunas dan e-invoice PDF diterbitkan.
                      </p>
                    </div>

                    {/* Ringkasan Data Tujuan */}
                    <div className="rounded-2xl border border-ink/10 bg-white/80 p-4 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-ink-secondary">Pembeli</span>
                        <span className="font-bold text-ink">
                          {buyerName} · {buyerPhone}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-ink-secondary shrink-0">
                          {fulfillmentMethod === "delivery" ? "Alamat Kirim" : "Showroom Pickup"}
                        </span>
                        <span className="font-semibold text-ink text-right">
                          {fulfillmentMethod === "delivery"
                            ? `${shippingAddress} (${selectedCourier.id})`
                            : selectedBranch
                            ? `${selectedBranch.name} (${selectedBranch.city})`
                            : "-"}
                        </span>
                      </div>
                    </div>
                  </section>

                  <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="fp-btn-glass-secondary w-full sm:w-auto !py-3 !px-5 !text-xs"
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>Ubah Pengiriman</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmOrder}
                      className="fp-btn-glass-primary w-full sm:w-auto !py-3.5 !px-7 !text-sm !font-bold disabled:opacity-50"
                    >
                      <span>
                        {submitting ? "Memproses Pesanan..." : "Konfirmasi & Bayar"}
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Kolom Kanan Desktop (Sticky) */}
            <div className="hidden lg:block lg:col-span-5">
              <div className="sticky top-24">{renderSummaryCard()}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
