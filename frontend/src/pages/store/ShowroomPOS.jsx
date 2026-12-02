import { useEffect, useRef, useState } from "react";
import {
  CreditCard,
  Layers,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { normalizeRole } from "../../components/layout/internalNav";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import { formatDateTime, formatRupiah } from "../../utils/format";

export default function ShowroomPOS() {
  const { role } = useAuth();
  const isStoreStaff = normalizeRole(role) === "store_staff";

  const [activeShift, setActiveShift] = useState(null);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState(2);
  const [catalogItems, setCatalogItems] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);

  // Search & Filter
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const searchInputRef = useRef(null);

  // Cart & Customer
  const [cart, setCart] = useState([]);
  const [isGuest, setIsGuest] = useState(true);
  const [customerName, setCustomerName] = useState("Walk-In Pelanggan");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("QRIS");
  const [cashTendered, setCashTendered] = useState("");

  // Receipt
  const [processing, setProcessing] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);

  function loadData() {
    setLoading(true);
    Promise.all([
      api.get("/store/shift/current").catch(() => ({ data: {} })),
      api.get("/products/branches").catch(() => ({ data: {} })),
      api.get("/store/branch-stocks").catch(() => ({ data: {} })),
      api.get("/store/bundles").catch(() => ({ data: {} })),
      api.get("/store/summary").catch(() => ({ data: {} })),
    ])
      .then(([shiftRes, branchRes, stockRes, bundleRes, sumRes]) => {
        if (shiftRes.data?.data) {
          setActiveShift(shiftRes.data.data);
          if (shiftRes.data.data.branch_id) {
            setSelectedBranchId(shiftRes.data.data.branch_id);
          }
        }
        const brs = (branchRes.data?.data || []).filter((b) => b.branch_type !== "warehouse");
        setBranches(brs);
        setCatalogItems(stockRes.data?.data || []);
        setBundles(bundleRes.data?.data || []);
        setSummary(sumRes.data?.data || {});
      })
      .finally(() => setLoading(false));
  }

  // Segarkan status shift saat check-in/check-out dilakukan dari banner atau header layout.
  useEffect(() => {
    const onShiftChanged = () => {
      setActiveShift(null);
      loadData();
    };
    window.addEventListener("fp:shift-changed", onShiftChanged);
    return () => window.removeEventListener("fp:shift-changed", onShiftChanged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadData();
  }, []);

  // Shortcut keyboard global: "/" untuk fokus pencarian
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const currentBranch = branches.find((b) => b.id === selectedBranchId) || {
    id: selectedBranchId,
    name: "Showroom Senayan City",
    city: "Jakarta Pusat",
  };

  const filteredProducts = catalogItems.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      item.product_name.toLowerCase().includes(q) ||
      item.sku_code.toLowerCase().includes(q) ||
      item.brand_name.toLowerCase().includes(q) ||
      item.variant_name.toLowerCase().includes(q);
    if (!matchSearch) return false;
    if (activeTab === "all") return true;
    if (activeTab === "bundles") return false;
    if (activeTab === "cameras") return item.category?.toLowerCase().includes("camera");
    if (activeTab === "lenses") return item.category?.toLowerCase().includes("lens");
    if (activeTab === "lighting_audio") {
      return (
        item.category?.toLowerCase().includes("light") ||
        item.category?.toLowerCase().includes("audio")
      );
    }
    return true;
  });

  const filteredBundles = bundles.filter((b) => {
    if (activeTab !== "all" && activeTab !== "bundles") return false;
    const q = search.trim().toLowerCase();
    return (
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.bundle_code.toLowerCase().includes(q) ||
      (b.description || "").toLowerCase().includes(q)
    );
  });

  function getBranchStock(item) {
    const s = (item.branch_stocks || []).find((b) => b.branch_id === selectedBranchId);
    return s ? s.stock : 0;
  }

  function addToCart(item, isBundle = false) {
    if (isBundle) {
      const existing = cart.find((c) => c.bundle_id === item.id);
      if (existing) {
        setCart(cart.map((c) => (c.bundle_id === item.id ? { ...c, quantity: c.quantity + 1 } : c)));
      } else {
        setCart([
          ...cart,
          {
            bundle_id: item.id,
            variant_id: null,
            name: item.name,
            code: item.bundle_code,
            price: item.bundle_price,
            quantity: 1,
            isBundle: true,
            bundle_items: item.items || [],
          },
        ]);
      }
      return;
    }

    const branchStock = getBranchStock(item);
    const existing = cart.find((c) => c.variant_id === item.variant_id);
    const currentQty = existing ? existing.quantity : 0;
    if (currentQty >= branchStock) {
      toast.error(`Stok cabang tidak cukup (${branchStock} unit tersedia untuk ${item.sku_code}).`);
      return;
    }

    if (existing) {
      setCart(
        cart.map((c) =>
          c.variant_id === item.variant_id ? { ...c, quantity: c.quantity + 1 } : c
        )
      );
    } else {
      setCart([
        ...cart,
        {
          variant_id: item.variant_id,
          bundle_id: null,
          name: `${item.product_name} - ${item.color_finish || item.variant_name}`,
          code: item.sku_code,
          price: item.price,
          quantity: 1,
          isBundle: false,
        },
      ]);
    }
  }

  function handleSearchKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      const firstAvailable = filteredProducts.find((p) => getBranchStock(p) > 0);
      if (firstAvailable) {
        addToCart(firstAvailable, false);
        toast.success(`${firstAvailable.product_name} ditambahkan ke keranjang.`);
      } else if (filteredBundles.length > 0) {
        addToCart(filteredBundles[0], true);
        toast.success(`${filteredBundles[0].name} ditambahkan ke keranjang.`);
      }
    }
  }

  function updateQuantity(idx, change) {
    const item = cart[idx];
    const newQty = item.quantity + change;
    if (newQty <= 0) {
      setCart(cart.filter((_, i) => i !== idx));
      return;
    }
    if (!item.isBundle) {
      const catItem = catalogItems.find((c) => c.variant_id === item.variant_id);
      if (catItem) {
        const branchStock = getBranchStock(catItem);
        if (newQty > branchStock) {
          toast.error(`Maksimal stok cabang ${branchStock} unit.`);
          return;
        }
      }
    }
    setCart(cart.map((c, i) => (i === idx ? { ...c, quantity: newQty } : c)));
  }

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalAmount = subtotal;
  const parsedCash = parseFloat(cashTendered) || 0;
  const changeAmount = paymentMethod === "Cash" ? Math.max(0, parsedCash - totalAmount) : 0;
  const isCashInsufficient = paymentMethod === "Cash" && parsedCash < totalAmount;

  // ES: Cek kompatibilitas mount kamera vs lensa
  const cameraInCart = cart.find(
    (c) =>
      (c.name || "").includes("FX") ||
      (c.name || "").includes("Camera") ||
      (c.name || "").includes("C70") ||
      (c.name || "").includes("Z8")
  );
  const lensInCart = cart.find(
    (c) =>
      (c.name || "").includes("Lens") ||
      (c.name || "").includes("GM") ||
      (c.name || "").includes("RF") ||
      (c.name || "").includes("Cine")
  );
  let mountWarning = null;
  if (cameraInCart && lensInCart) {
    const isSonyCam = (cameraInCart.name || "").includes("Sony") || (cameraInCart.name || "").includes("FX");
    const isCanonCam = (cameraInCart.name || "").includes("Canon") || (cameraInCart.name || "").includes("C70");
    const isSonyLens = (lensInCart.name || "").includes("Sony") || (lensInCart.name || "").includes("FE ");
    const isCanonLens = (lensInCart.name || "").includes("Canon") || (lensInCart.name || "").includes("RF ");
    if (isSonyCam && isCanonLens) {
      mountWarning =
        "Peringatan Mount (ES): Bodi kamera Sony E-Mount dan lensa Canon RF-Mount berbeda flange. Pastikan pembeli memiliki adapter.";
    } else if (isCanonCam && isSonyLens) {
      mountWarning =
        "Peringatan Mount (ES): Bodi kamera Canon RF-Mount dan lensa Sony E-Mount tidak dapat dipasang langsung tanpa adapter.";
    }
  }

  function handleProcessCheckout(e) {
    e.preventDefault();
    if (isStoreStaff && !activeShift) {
      toast.error("Silakan check-in shift terlebih dahulu sebelum memproses transaksi kasir.");
      return;
    }
    if (cart.length === 0) {
      toast.error("Keranjang kasir masih kosong.");
      return;
    }
    if (paymentMethod === "Cash" && isCashInsufficient) {
      toast.error("Nominal tunai kurang dari total belanja.");
      return;
    }

    setProcessing(true);
    api
      .post("/store/pos/checkout", {
        branch_id: selectedBranchId,
        customer_name: isGuest ? "Walk-In Pelanggan" : customerName || "Pelanggan Showroom",
        customer_email: isGuest
          ? "walkin@focalpoint.pro"
          : customerEmail || "customer@focalpoint.pro",
        customer_phone: customerPhone || "081200000000",
        payment_method: paymentMethod,
        cash_tendered: paymentMethod === "Cash" ? parsedCash : totalAmount,
        items: cart.map((c) => ({
          variant_id: c.variant_id,
          bundle_id: c.bundle_id,
          quantity: c.quantity,
          unit_price: c.price,
        })),
      })
      .then((res) => {
        setReceiptData(res.data?.receipt);
        setReceiptModalOpen(true);
        setCart([]);
        setCashTendered("");
        toast.success("Transaksi kasir POS berhasil dicatat.");
        loadData();
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal memproses transaksi kasir");
      })
      .finally(() => setProcessing(false));
  }

  const actionItems = [
    { label: "Pickup menunggu", count: summary.pending_pickups ?? 0, to: "/store/pickups" },
    { label: "Klaim retur baru", count: summary.pending_returns ?? 0, to: "/store/returns" },
    { label: "Tiket bantuan terbuka", count: summary.open_tickets ?? 0, to: "/store/tickets" },
  ];

  return (
    <div className="space-y-6 pb-6 text-ink font-sans">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-ink text-canvas">
            <CreditCard size={18} aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Kasir Showroom (POS)
            </h1>
            <p className="text-xs text-ink-secondary">
              Transaksi walk-in terintegrasi real-time ke stok cabang. Tekan{" "}
              <kbd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[11px]">
                /
              </kbd>{" "}
              untuk mencari,{" "}
              <kbd className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[11px]">
                Enter
              </kbd>{" "}
              untuk menambah produk teratas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2.5 rounded-sm border border-line bg-surface px-3 py-2">
            <Store size={15} className="text-ink-muted" aria-hidden="true" />
            <div className="text-left">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Cabang Aktif
              </p>
              {isStoreStaff ? (
                <p className="text-xs font-bold text-ink" title="Terkunci sesuai cabang shift aktif">
                  {activeShift
                    ? `${activeShift.branch_name || currentBranch.name}`
                    : "Belum check-in shift"}
                </p>
              ) : (
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(parseInt(e.target.value, 10))}
                  className="bg-transparent text-xs font-bold text-ink focus:outline-none cursor-pointer"
                  aria-label="Pilih Showroom Aktif"
                >
                  {branches.length > 0 ? (
                    branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))
                  ) : (
                    <option value={2}>Showroom Senayan City</option>
                  )}
                </select>
              )}
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={loadData}
            aria-label="Muat ulang stok"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Ringkasan tindakan cepat Staf Toko */}
      <ActionCardsStrip items={actionItems} loading={loading} />

      {/* Dua Kolom: Kiri Produk & Paket | Kanan Keranjang Sticky */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* KOLOM KIRI */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-md border border-line bg-surface p-4 space-y-3">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Cari kamera, lensa, SKU, atau brand (tekan / untuk fokus)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                aria-label="Cari produk kasir POS"
                className="ot-input w-full pl-10 pr-4 py-2.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { id: "all", label: "Semua Produk" },
                { id: "bundles", label: "Paket Rig", icon: Layers, highlight: true },
                { id: "cameras", label: "Kamera" },
                { id: "lenses", label: "Lensa" },
                { id: "lighting_audio", label: "Lighting & Audio" },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors ${
                      active
                        ? "bg-ink text-canvas"
                        : tab.highlight
                        ? "bg-accent-subtle text-accent-strong border border-accent/20"
                        : "bg-surface-muted text-ink-secondary hover:text-ink border border-line"
                    }`}
                  >
                    {Icon && <Icon size={13} aria-hidden="true" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {(activeTab === "all" || activeTab === "bundles") && filteredBundles.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-accent-strong" aria-hidden="true" />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-ink">
                  Paket Bundling Rig
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredBundles.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-col justify-between rounded-md border border-line-strong bg-surface p-4 hover:border-ink transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span className="rounded-xs bg-surface-muted border border-line px-2 py-0.5 font-mono text-xs font-bold uppercase text-ink tabular-nums">
                          {b.bundle_code}
                        </span>
                        <Badge tone="success">Hemat {formatRupiah(b.savings_amount)}</Badge>
                      </div>
                      <h3 className="font-display text-sm font-bold text-ink line-clamp-1">{b.name}</h3>
                      <p className="text-xs text-ink-secondary mt-1 line-clamp-2">{b.description}</p>
                    </div>
                    <div className="mt-4 flex items-center justify-between pt-3 border-t border-line">
                      <div className="tabular-nums">
                        <span className="text-xs text-ink-muted line-through">
                          {formatRupiah(b.normal_total_price)}
                        </span>
                        <p className="font-display text-sm font-bold text-ink">
                          {formatRupiah(b.bundle_price)}
                        </p>
                      </div>
                      <Button type="button" variant="primary" size="sm" onClick={() => addToCart(b, true)}>
                        <Plus size={14} aria-hidden="true" />
                        Pilih
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grid Produk Ringkas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-ink tabular-nums">
                Produk &amp; SKU ({filteredProducts.length})
              </h2>
              <span className="text-xs text-ink-secondary">
                Stok cabang: <strong className="text-ink">{currentBranch.name}</strong>
              </span>
            </div>

            {loading ? (
              <div className="rounded-md border border-line bg-surface p-12 text-center text-xs text-ink-muted">
                Memuat stok showroom...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-md border border-line bg-surface p-12 text-center text-xs text-ink-muted">
                Tidak ada produk yang cocok.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[580px] overflow-y-auto pr-1">
                {filteredProducts.map((p) => {
                  const branchStock = getBranchStock(p);
                  const inStock = branchStock > 0;
                  return (
                    <div
                      key={p.variant_id}
                      className="flex flex-col justify-between rounded-md border border-line bg-surface p-3.5 hover:border-line-strong transition-colors"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider truncate max-w-[130px]">
                            {p.brand_name}
                          </span>
                          <Badge tone={inStock ? "success" : "danger"}>
                            {inStock ? `${branchStock} Unit` : "Habis"}
                          </Badge>
                        </div>
                        <h4 className="font-display text-xs font-bold text-ink line-clamp-1">
                          {p.product_name}
                        </h4>
                        <p className="text-xs text-ink-secondary line-clamp-1 mt-0.5">
                          {p.color_finish || p.variant_name}
                        </p>
                        <p className="text-xs text-ink-muted font-mono mt-0.5 tabular-nums">
                          {p.sku_code}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between pt-2.5 border-t border-line">
                        <span className="font-display text-sm font-bold text-ink tabular-nums">
                          {formatRupiah(p.price)}
                        </span>
                        <Button
                          type="button"
                          variant={inStock ? "secondary" : "ghost"}
                          size="xs"
                          disabled={!inStock}
                          onClick={() => addToCart(p, false)}
                        >
                          <Plus size={13} aria-hidden="true" />
                          <span>{inStock ? "Tambah" : "Habis"}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* KOLOM KANAN: Keranjang Sticky */}
        <div className="lg:col-span-5 lg:sticky lg:top-4 space-y-4">
          <form
            onSubmit={handleProcessCheckout}
            className="rounded-md border border-line bg-surface p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <ShoppingCart size={17} className="text-ink" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-ink">Keranjang Kasir</h3>
                <span className="rounded-xs bg-ink px-2 py-0.5 text-xs font-bold text-canvas tabular-nums">
                  {cart.reduce((s, i) => s + i.quantity, 0)}
                </span>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-semibold text-status-danger hover:underline"
                >
                  Kosongkan
                </button>
              )}
            </div>

            <div className="rounded-sm bg-canvas p-3 space-y-2 border border-line text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink">Pembeli</span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isGuest}
                    onChange={(e) => setIsGuest(e.target.checked)}
                    className="rounded-xs border-line-strong text-ink focus:ring-accent"
                  />
                  <span className="text-xs text-ink-secondary font-medium">Walk-In</span>
                </label>
              </div>

              {!isGuest && (
                <div className="space-y-2 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                      Nama Pembeli
                    </label>
                    <input
                      type="text"
                      placeholder="Nama Pembeli"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="ot-input w-full px-2.5 py-1.5 text-xs"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                        No. WhatsApp
                      </label>
                      <input
                        type="tel"
                        placeholder="0812xxxx"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        className="ot-input w-full px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        placeholder="email@contoh.com"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        className="ot-input w-full px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <div className="rounded-sm border border-dashed border-line-strong p-6 text-center text-xs text-ink-muted">
                  Pilih produk di kiri atau tekan <kbd className="font-mono font-bold">Enter</kbd> di kolom pencarian.
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-sm border border-line bg-canvas p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="flex items-center gap-1.5">
                        {item.isBundle && <Badge tone="warning">PAKET</Badge>}
                        <p className="font-bold text-ink truncate">{item.name}</p>
                      </div>
                      <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                        {formatRupiah(item.price)} &times; {item.quantity} ={" "}
                        <strong className="text-ink">{formatRupiah(item.price * item.quantity)}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateQuantity(idx, -1)}
                        aria-label="Kurangi jumlah"
                        className="flex h-6 w-6 items-center justify-center rounded-xs border border-line-strong bg-surface text-ink-secondary hover:text-ink"
                      >
                        <Minus size={11} aria-hidden="true" />
                      </button>
                      <span className="w-5 text-center font-bold text-xs tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(idx, 1)}
                        aria-label="Tambah jumlah"
                        className="flex h-6 w-6 items-center justify-center rounded-xs border border-line-strong bg-surface text-ink-secondary hover:text-ink"
                      >
                        <Plus size={11} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                        aria-label="Hapus item"
                        className="ml-1 text-ink-muted hover:text-status-danger p-1"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-line text-xs">
              <label className="block font-bold text-ink">Metode Pembayaran</label>
              <div className="grid grid-cols-2 gap-2">
                {["QRIS", "Debit/Credit EDC", "Bank Transfer", "Cash"].map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-sm border p-2 text-xs font-semibold text-center transition-colors ${
                      paymentMethod === method
                        ? "border-ink bg-ink text-canvas"
                        : "border-line bg-surface text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>

              {paymentMethod === "Cash" && (
                <div className="rounded-sm border border-line bg-canvas p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-ink">Uang Tunai Diterima</label>
                    <button
                      type="button"
                      onClick={() => setCashTendered(totalAmount.toString())}
                      className="text-xs font-bold text-accent-strong hover:underline"
                    >
                      Uang Pas
                    </button>
                  </div>
                  <input
                    type="number"
                    placeholder="Rp 0"
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="ot-input w-full px-3 py-2 text-xs font-bold tabular-nums"
                    min={0}
                  />
                  {parsedCash > 0 && (
                    <div className="flex items-center justify-between pt-1 text-xs tabular-nums">
                      <span className="font-medium text-ink-secondary">Kembalian:</span>
                      <span
                        className={`font-bold ${
                          isCashInsufficient ? "text-status-danger" : "text-status-success"
                        }`}
                      >
                        {isCashInsufficient
                          ? `Kurang ${formatRupiah(totalAmount - parsedCash)}`
                          : formatRupiah(changeAmount)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {mountWarning && (
              <div className="rounded-md border border-status-warning/40 bg-status-warning-bg p-3 text-xs text-status-warning-text">
                <p className="font-bold">{mountWarning}</p>
              </div>
            )}

            <div className="rounded-sm bg-canvas p-3.5 border border-line tabular-nums flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                Total Bayar
              </span>
              <span className="font-display text-2xl font-extrabold text-ink">
                {formatRupiah(totalAmount)}
              </span>
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full justify-center py-3"
              disabled={
                (isStoreStaff && !activeShift) ||
                cart.length === 0 ||
                processing ||
                (paymentMethod === "Cash" && isCashInsufficient)
              }
            >
              <Printer size={16} aria-hidden="true" />
              <span>
                {isStoreStaff && !activeShift
                  ? "Check-in Shift Dahulu untuk Bayar"
                  : processing
                  ? "Memproses..."
                  : "Bayar & Cetak Struk"}
              </span>
            </Button>
          </form>
        </div>
      </div>

      {/* Modal Struk POS */}
      <Modal
        open={receiptModalOpen && Boolean(receiptData)}
        onClose={() => setReceiptModalOpen(false)}
        title="Struk Transaksi Kasir POS"
        maxWidth="max-w-md"
      >
        {receiptData && (
          <div className="space-y-4">
            <div className="rounded-sm border border-dashed border-line-strong bg-surface p-5 text-ink font-mono text-xs leading-relaxed space-y-3 tabular-nums">
              <div className="text-center space-y-0.5 border-b border-dashed border-line-strong pb-3">
                <h2 className="font-display text-base font-bold tracking-wider text-ink">
                  Focalpoint.pro
                </h2>
                <p className="text-xs text-ink-secondary">{receiptData.branch_name}</p>
                <p className="text-xs text-ink-muted">{receiptData.branch_address}</p>
              </div>

              <div className="space-y-0.5 text-xs border-b border-dashed border-line-strong pb-2">
                <div className="flex justify-between">
                  <span>Invoice</span>
                  <span className="font-bold">{receiptData.invoice_code}</span>
                </div>
                <div className="flex justify-between">
                  <span>Waktu (WIB)</span>
                  <span>
                    {receiptData.created_at
                      ? formatDateTime(receiptData.created_at)
                      : receiptData.transaction_time}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Kasir</span>
                  <span>{receiptData.cashier_name}</span>
                </div>
              </div>

              <div className="space-y-1.5 border-b border-dashed border-line-strong pb-2">
                {(receiptData.orders || []).map((o, idx) => (
                  <div key={idx}>
                    <p className="font-bold">{o.product_name || o.product?.name || "Produk"}</p>
                    <div className="flex justify-between text-ink-secondary">
                      <span>
                        {o.quantity} x {formatRupiah(o.unit_price)}
                      </span>
                      <span className="font-bold text-ink">{formatRupiah(o.total_price)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-bold text-sm">
                  <span>TOTAL</span>
                  <span>{formatRupiah(receiptData.total_amount)}</span>
                </div>
                <div className="flex justify-between text-ink-secondary">
                  <span>Metode</span>
                  <span>{receiptData.payment_method}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" variant="primary" className="flex-1 justify-center" onClick={() => window.print()}>
                <Printer size={15} aria-hidden="true" />
                Cetak Struk
              </Button>
              <Button type="button" variant="secondary" onClick={() => setReceiptModalOpen(false)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
