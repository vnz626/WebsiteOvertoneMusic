import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Share2,
  Heart,
  MapPin,
  ShieldCheck,
  Truck,
  Store,
  Sparkles,
  Layers,
  Award,
  Star,
  MessageSquare,
  BellRing,
  ArrowRight,
  Stethoscope,
  ShoppingCart,
} from "lucide-react";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import ProductImage from "../../components/ui/ProductImage";
import ProductCard from "../../components/home/ProductCard";
import Skeleton from "../../components/ui/Skeleton";
import EmptyState from "../../components/ui/EmptyState";
import { formatDate, formatRupiah } from "../../utils/format";
import useDocumentTitle from "../../hooks/useDocumentTitle";

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, role } = useAuth();
  const cart = useCart();

  const [instrument, setInstrument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [variants, setVariants] = useState([]);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [activePhoto, setActivePhoto] = useState(null);
  const [saved, setSaved] = useState(false);
  const [notifyRequested, setNotifyRequested] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState("");
  const [allBundles, setAllBundles] = useState([]);

  // Ulasan
  const [reviewsList, setReviewsList] = useState([]);
  const [newRating, setNewRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [newTitle, setNewTitle] = useState("");
  const [newComment, setNewComment] = useState("");
  const [newVariantName, setNewVariantName] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  useDocumentTitle(
    instrument?.name || "Detail Produk",
    instrument?.description?.slice(0, 150) ||
      "Spesifikasi teknis, ketersediaan cabang showroom, dan garansi resmi produk Focalpoint.pro."
  );

  useEffect(() => {
    setLoading(true);
    setNotifyRequested(false);
    setActivePhoto(null);
    setQuantity(1);

    api
      .get(`/products/${id}`)
      .then((res) => {
        const prod = res.data?.data;
        setInstrument(prod || null);

        if (prod?.reviews && prod.reviews.length > 0) {
          setReviewsList(prod.reviews);
        } else {
          api
            .get(`/products/${id}/reviews`)
            .then((r) => setReviewsList(r.data?.data || []))
            .catch(() => setReviewsList([]));
        }

        const vList = prod?.variants || prod?.tiers || [];
        if (vList.length > 0) {
          setVariants(vList);
          setSelectedVariant(vList[0]);
        } else {
          api
            .get(`/products/${id}/variants`)
            .then((r) => {
              const list = r.data?.data || [];
              setVariants(list);
              if (list.length > 0) setSelectedVariant(list[0]);
            })
            .catch(() => {});
        }
      })
      .catch(() => setInstrument(null))
      .finally(() => setLoading(false));

    fetch("/api/store/bundles")
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => {
        if (Array.isArray(d?.data)) setAllBundles(d.data);
      })
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    if (isAuthenticated && (role === "user" || role === "customer")) {
      api
        .get("/wishlist")
        .then((r) => {
          const list = r.data?.data || [];
          setSaved(list.some((it) => it.id === Number(id)));
        })
        .catch(() => {});
    } else {
      setSaved(false);
    }
  }, [id, isAuthenticated, role]);

  const galleryPhotos = useMemo(() => {
    if (!instrument) return [];
    const list = [];
    const pushUnique = (url) => {
      if (url && typeof url === "string" && !list.includes(url)) list.push(url);
    };
    pushUnique(instrument.image_url);
    if (Array.isArray(instrument.gallery)) {
      instrument.gallery.forEach(pushUnique);
    }
    variants.forEach((v) => pushUnique(v?.image_url));
    return list;
  }, [instrument, variants]);

  async function toggleSave() {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/products/${id}` } });
      return;
    }
    try {
      if (saved) {
        await api.delete(`/wishlist/${id}`);
        setSaved(false);
        toast.success("Dihapus dari Wishlist");
      } else {
        await api.post("/wishlist", { product_id: Number(id) });
        setSaved(true);
        toast.success("Disimpan ke Wishlist");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal memperbarui wishlist");
    }
  }

  function addToCart() {
    if (!selectedVariant) {
      toast.error("Silakan pilih konfigurasi / varian produk terlebih dahulu");
      return;
    }
    cart.add(instrument.id, selectedVariant.id, quantity, selectedVariant.stock ?? selectedVariant.remaining_quota);
    toast.success("Ditambahkan ke keranjang");
  }

  function goCheckout() {
    if (!selectedVariant) {
      toast.error("Silakan pilih konfigurasi / varian produk terlebih dahulu");
      return;
    }
    navigate("/checkout", {
      state: {
        productId: instrument.id,
        variantId: selectedVariant.id,
        quantity,
        product: instrument,
        variant: selectedVariant,
      },
    });
  }

  async function submitReview(e) {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/products/${id}` } });
      return;
    }
    if (!newComment.trim()) {
      toast.error("Silakan tulis ulasan teknis Anda");
      return;
    }
    setSubmittingReview(true);
    try {
      const payload = {
        rating: newRating,
        title: newTitle.trim() || undefined,
        comment: newComment.trim(),
        variant_name:
          newVariantName ||
          selectedVariant?.variant_name ||
          selectedVariant?.color_finish ||
          undefined,
      };
      const res = await api.post(`/products/${id}/reviews`, payload);
      toast.success("Ulasan berhasil dipublikasikan!");
      setReviewsList((prev) => [res.data.data, ...prev]);
      setNewTitle("");
      setNewComment("");
      setNewRating(5);
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal mengirimkan ulasan");
    } finally {
      setSubmittingReview(false);
    }
  }

  function handleNotifyRestock(e) {
    e.preventDefault();
    if (!notifyEmail) {
      toast.error("Masukkan alamat email valid");
      return;
    }
    setNotifyRequested(true);
    toast.success(`Notifikasi restock untuk ${notifyEmail} dicatat.`);
  }

  function share() {
    const url = window.location.href;
    const notifyCopied = () => toast.success("Link disalin");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(notifyCopied)
        .catch(() => {
          const ta = document.createElement("textarea");
          ta.value = url;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand("copy");
            notifyCopied();
          } catch {
            toast.error("Gagal menyalin link");
          } finally {
            document.body.removeChild(ta);
          }
        });
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      notifyCopied();
    } catch {
      toast.error("Gagal menyalin link");
    } finally {
      document.body.removeChild(ta);
    }
  }

  const { matchedBundles, bundleHeading } = useMemo(() => {
    if (!instrument || allBundles.length === 0) {
      return { matchedBundles: [], bundleHeading: "" };
    }
    const variantIdSet = new Set((variants || []).map((v) => v.id));
    const direct = allBundles.filter((b) =>
      (b.items || []).some(
        (it) => it.product_id === instrument.id || (it.variant_id && variantIdSet.has(it.variant_id))
      )
    );
    if (direct.length > 0) {
      return { matchedBundles: direct.slice(0, 2), bundleHeading: "Ada di paket ini" };
    }
    const related = allBundles.filter((b) =>
      (b.items || []).some((it) => it.category && instrument.category && it.category === instrument.category)
    );
    if (related.length > 0) {
      return { matchedBundles: related.slice(0, 2), bundleHeading: "Paket terkait" };
    }
    return { matchedBundles: [], bundleHeading: "" };
  }, [allBundles, instrument, variants]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-12">
        <Skeleton className="h-96 w-full rounded-3xl" />
      </div>
    );
  }

  if (!instrument) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-12">
        <EmptyState
          title="Produk Tidak Ditemukan"
          description="Produk yang Anda cari mungkin telah diarsipkan atau tautan tidak valid."
          action={
            <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-5">
              Kembali ke Katalog
            </Link>
          }
        />
      </div>
    );
  }

  const isClearance = Boolean(selectedVariant?.is_clearance_active);
  const normalPrice = selectedVariant?.price || instrument.price || 0;
  const activePrice =
    isClearance && selectedVariant?.clearance_price
      ? Number(selectedVariant.clearance_price)
      : normalPrice;

  const activeStock = Number(
    selectedVariant
      ? selectedVariant.stock !== undefined
        ? selectedVariant.stock
        : selectedVariant.remaining_quota ?? 0
      : instrument.remaining_quota ?? 0
  );
  const isSoldOut = activeStock <= 0;
  const availabilityLabel =
    activeStock <= 0 ? "Habis" : activeStock <= 3 ? "Stok terbatas" : "Tersedia";
  const availabilityTone =
    activeStock <= 0
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : activeStock <= 3
      ? "border-status-warning-border bg-status-warning-bg text-status-warning-text"
      : "border-emerald-200 bg-emerald-50 text-emerald-800";

  const total = activePrice * quantity;
  const brandName = instrument.brand?.name || instrument.organizer || "Focalpoint.pro";
  const categoryName = instrument.category || instrument.instrument_type || "Katalog Produk";
  const displayImage = activePhoto || selectedVariant?.image_url || instrument.image_url;
  const branchStocks = Array.isArray(instrument.branch_stocks) ? instrument.branch_stocks : [];
  const relatedProducts = Array.isArray(instrument.related_products)
    ? instrument.related_products.slice(0, 4)
    : [];

  return (
    <div className="min-h-screen fp-home-canvas pb-28 lg:pb-24">
      {/* Header Breadcrumb Bar */}
      <div className="fp-glass-bar py-4 mb-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-12 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            <Link to="/" className="hover:text-ink transition-colors font-medium">
              Beranda
            </Link>
            <span aria-hidden="true" className="text-ink-muted">/</span>
            <Link
              to={`/products?category=${encodeURIComponent(categoryName)}`}
              className="text-accent-strong font-bold hover:underline truncate max-w-[180px]"
            >
              {categoryName}
            </Link>
            <span aria-hidden="true" className="text-ink-muted">/</span>
            <span className="text-ink font-bold line-clamp-1 max-w-[200px] sm:max-w-md">
              {instrument.name}
            </span>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={share}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-white hover:border-accent/40 transition-all shadow-xs cursor-pointer"
            >
              <Share2 size={13} aria-hidden="true" />
              <span>Bagikan</span>
            </button>
            <button
              type="button"
              onClick={toggleSave}
              aria-pressed={saved}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all shadow-xs cursor-pointer ${
                saved
                  ? "border-rose-300 bg-rose-50 text-rose-700"
                  : "border-white/80 bg-white/75 backdrop-blur-md text-ink hover:bg-white hover:border-accent/40"
              }`}
            >
              <Heart size={13} aria-hidden="true" className={saved ? "fill-current" : ""} />
              <span>{saved ? "Tersimpan" : "Wishlist"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Konten Utama */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
          {/* Kolom Kiri (7 Kolom): Foto, Deskripsi, Spesifikasi, Cabang, Paket */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            {/* Stage Foto Hardware */}
            <div className="fp-glass-card !p-6 lg:!p-8 space-y-4">
              <div className="relative overflow-hidden flex items-center justify-center aspect-square max-h-[460px] rounded-2xl bg-white/60 border border-ink/10 p-4">
                <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/90 border border-ink/10 px-3 py-1 text-xs font-bold text-ink uppercase tracking-wider shadow-xs">
                    {brandName}
                  </span>
                  {(selectedVariant?.sku_code || instrument.sku_prefix) && (
                    <span className="rounded-full bg-white/80 border border-ink/10 px-3 py-1 text-[11px] tabular-nums font-bold text-ink-secondary">
                      SKU: {selectedVariant?.sku_code || instrument.sku_prefix}
                    </span>
                  )}
                </div>

                <ProductImage
                  src={displayImage}
                  alt={`Foto ${instrument.name}`}
                  category={categoryName}
                  brand={brandName}
                  className="h-[320px] w-full rounded-xl"
                  imgClassName="max-h-[320px] w-auto max-w-full object-contain transition-transform duration-300 hover:scale-[1.03]"
                  iconSize={64}
                />

                <div className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-white/90 border border-ink/10 px-3 py-1 text-xs font-bold text-ink shadow-xs">
                  <ShieldCheck size={14} className="text-emerald-600" aria-hidden="true" />
                  <span>Garansi Resmi</span>
                </div>
              </div>

              {/* Strip thumbnail hanya muncul jika > 1 foto */}
              {galleryPhotos.length > 1 && (
                <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                  {galleryPhotos.map((url, idx) => {
                    const selected = displayImage === url;
                    return (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setActivePhoto(url)}
                        aria-label={`Lihat foto ${idx + 1}`}
                        className={`h-16 w-16 shrink-0 rounded-xl border bg-white p-1 overflow-hidden cursor-pointer transition-all ${
                          selected
                            ? "border-accent ring-2 ring-accent/30"
                            : "border-ink/15 hover:border-ink/30"
                        }`}
                      >
                        <img
                          src={url}
                          alt={`${instrument.name} sudut ${idx + 1}`}
                          className="h-full w-full object-contain"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Deskripsi Produk */}
            <section className="fp-glass-card p-6 lg:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-ink/10 pb-3">
                <h2 className="font-display font-bold text-base text-ink flex items-center gap-2">
                  <Sparkles size={16} className="text-accent-strong" aria-hidden="true" />
                  <span>Deskripsi Produk</span>
                </h2>
                <div className="flex items-center gap-1.5 text-xs text-emerald-800 bg-emerald-500/12 border border-emerald-500/25 px-3 py-1 rounded-full font-bold tabular-nums">
                  <Award size={13} aria-hidden="true" />
                  <span>Garansi Resmi {instrument.warranty_months || 12} Bulan</span>
                </div>
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink-secondary editorial-measure">
                {instrument.description ||
                  "Peralatan kamera dan produksi resmi di Focalpoint.pro."}
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-white/80 bg-white/70 p-4 shadow-xs">
                  <Award className="text-accent-strong mb-2" size={18} aria-hidden="true" />
                  <p className="text-xs font-bold text-ink">Kondisi Baru (BNIB)</p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Garansi resmi merek {instrument.warranty_months || 12} bulan
                  </p>
                </div>
                <div className="rounded-2xl border border-white/80 bg-white/70 p-4 shadow-xs">
                  <Store className="text-accent-strong mb-2" size={18} aria-hidden="true" />
                  <p className="text-xs font-bold text-ink">Click &amp; Collect</p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Cek kelengkapan unit di showroom cabang
                  </p>
                </div>
                <div className="rounded-2xl border border-white/80 bg-white/70 p-4 shadow-xs">
                  <Truck className="text-accent-strong mb-2" size={18} aria-hidden="true" />
                  <p className="text-xs font-bold text-ink">Pengiriman Terproteksi</p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Kemasan proteksi untuk pengiriman ekspedisi
                  </p>
                </div>
              </div>
            </section>

            {/* Spesifikasi Teknis */}
            <section className="fp-glass-card p-6 lg:p-7">
              <h2 className="font-display font-bold text-base text-ink mb-4 flex items-center gap-2">
                <Layers size={16} className="text-accent-strong" aria-hidden="true" />
                <span>Spesifikasi Teknis</span>
              </h2>
              <div className="rounded-2xl border border-ink/10 bg-white/70 overflow-hidden shadow-xs">
                {Array.isArray(instrument.specs_list) && instrument.specs_list.length > 0 ? (
                  <table className="w-full text-left text-xs sm:text-sm divide-y divide-ink/10">
                    <tbody>
                      {instrument.specs_list.map((row, idx) => (
                        <tr key={idx} className={idx % 2 === 0 ? "bg-white/60" : "bg-transparent"}>
                          {row.label ? (
                            <>
                              <th scope="row" className="w-2/5 px-4 py-2.5 font-medium text-ink-secondary align-top">
                                {row.label}
                              </th>
                              <td className="px-4 py-2.5 font-semibold text-ink">{row.value}</td>
                            </>
                          ) : (
                            <td colSpan={2} className="px-4 py-2.5 text-ink">
                              {row.value}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left text-xs sm:text-sm divide-y divide-ink/10">
                    <tbody>
                      <tr className="bg-white/60">
                        <th scope="row" className="w-2/5 px-4 py-2.5 font-medium text-ink-secondary">
                          Merek
                        </th>
                        <td className="px-4 py-2.5 font-semibold text-ink">{brandName}</td>
                      </tr>
                      <tr>
                        <th scope="row" className="w-2/5 px-4 py-2.5 font-medium text-ink-secondary">
                          Kategori
                        </th>
                        <td className="px-4 py-2.5 font-semibold text-ink">{categoryName}</td>
                      </tr>
                      <tr className="bg-white/60">
                        <th scope="row" className="w-2/5 px-4 py-2.5 font-medium text-ink-secondary">
                          Kode SKU
                        </th>
                        <td className="px-4 py-2.5 font-mono font-semibold text-ink">
                          {selectedVariant?.sku_code || instrument.sku_prefix || "-"}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row" className="w-2/5 px-4 py-2.5 font-medium text-ink-secondary">
                          Bobot Kemasan
                        </th>
                        <td className="px-4 py-2.5 font-semibold text-ink tabular-nums">
                          {selectedVariant?.weight_kg || 2.5} kg
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* Gear Troubleshooter */}
            <section className="fp-glass-card p-6 lg:p-7">
              <div className="rounded-2xl border border-ink/10 bg-white/75 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-ink">
                    <Stethoscope size={16} className="text-accent-strong" aria-hidden="true" />
                    <h2 className="font-display font-bold text-sm">Ada kendala dengan perangkat ini?</h2>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-secondary leading-relaxed">
                    Jawab beberapa pertanyaan diagnostik untuk melihat langkah pemeriksaan perangkat.
                  </p>
                </div>
                <Link
                  to="/troubleshoot"
                  className="fp-btn-glass-secondary !py-2 !px-4 !text-xs shrink-0"
                >
                  Buka Troubleshooter
                </Link>
              </div>
            </section>

            {/* Ketersediaan Lintas Cabang Showroom */}
            <section className="fp-glass-card p-6 lg:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-display font-bold text-base text-ink flex items-center gap-2 uppercase tracking-wider">
                  <MapPin size={16} className="text-accent-strong" aria-hidden="true" />
                  <span>Ketersediaan di Cabang Showroom</span>
                </h2>
                <Link
                  to="/offline-stores"
                  className="text-xs font-bold text-accent-strong hover:underline"
                >
                  Lihat Lokasi Cabang
                </Link>
              </div>
              <p className="text-xs text-ink-secondary mb-3">
                Status kesiapan unit untuk pengambilan Click &amp; Collect berdasarkan varian yang dipilih:
              </p>

              {branchStocks.length > 0 ? (
                <div className="space-y-2">
                  {branchStocks.map((br) => {
                    const variantQty =
                      selectedVariant && br.by_variant
                        ? Number(br.by_variant[String(selectedVariant.id)] ?? 0)
                        : Number(br.quantity || 0);
                    const availableHere = variantQty > 0;
                    return (
                      <div
                        key={br.branch_id}
                        className="rounded-2xl border border-ink/10 bg-white/75 px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-display font-bold text-xs sm:text-sm text-ink truncate">
                            {br.short_name || br.branch_name}
                          </p>
                          <p className="text-xs text-ink-secondary">{br.city}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${
                            availableHere
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-ink/10 bg-surface-subtle text-ink-secondary"
                          }`}
                        >
                          {availableHere ? "Tersedia di cabang" : "Perlu transfer stok"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border border-ink/10 bg-white/70 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-ink text-sm">
                      Showroom Resmi Focalpoint.pro
                    </h3>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Jakarta • Bandung • Surabaya • Bali
                    </p>
                  </div>
                  <span className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold px-3 py-1 rounded-full">
                    Mendukung Click &amp; Collect
                  </span>
                </div>
              )}
            </section>

            {/* Paket Bundling */}
            {matchedBundles.length > 0 && (
              <section className="fp-dark-glass-section !rounded-3xl p-6 lg:p-7 border border-white/10">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display font-bold text-base text-white uppercase tracking-wider">
                    {bundleHeading}
                  </h2>
                  <span className="text-xs font-bold text-orange-300">Harga Paket</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {matchedBundles.map((b) => (
                    <div
                      key={b.id}
                      className="fp-glass-card-dark p-4 flex flex-col justify-between"
                    >
                      <div>
                        <span className="text-[11px] font-bold text-orange-300 uppercase tracking-wider">
                          {b.bundle_code}
                        </span>
                        <h3 className="font-display text-xs font-bold text-white mt-0.5">
                          {b.name}
                        </h3>
                        <p className="text-xs text-white/75 mt-1 line-clamp-2">{b.description}</p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-white/10 flex items-baseline justify-between">
                        <span className="tabular-nums font-display text-sm font-extrabold text-white">
                          {formatRupiah(b.bundle_price)}
                        </span>
                        <Link
                          to="/offline-stores"
                          className="text-xs font-bold text-orange-300 hover:underline inline-flex items-center gap-0.5"
                        >
                          <span>Cek di Cabang</span>
                          <ArrowRight size={11} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Kolom Kanan (5 Kolom): Sticky Buy Box Desktop */}
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-24 fp-glass-card p-6 lg:p-7">
              <div className="mb-4">
                <p className="text-xs font-bold text-accent-strong uppercase tracking-widest">
                  {brandName}
                </p>
                <h1 className="mt-1 font-display font-extrabold text-xl sm:text-2xl text-ink tracking-tight">
                  {instrument.name}
                </h1>

                {reviewsList.length > 0 && (
                  <div className="flex items-center gap-2 mt-2">
                    <div className="flex items-center gap-1 text-accent-strong text-sm font-bold tabular-nums">
                      <span aria-hidden="true">★</span>
                      <span>
                        {(
                          reviewsList.reduce((acc, r) => acc + (r.rating || 5), 0) /
                          reviewsList.length
                        ).toFixed(1)}
                      </span>
                    </div>
                    <span className="text-xs text-ink/30" aria-hidden="true">
                      •
                    </span>
                    <a
                      href="#reviews-section"
                      className="text-xs font-bold text-ink-secondary hover:text-accent-strong underline underline-offset-2 transition-colors"
                    >
                      Lihat {reviewsList.length} Ulasan
                    </a>
                  </div>
                )}
              </div>

              {/* Harga & Status Ketersediaan */}
              <div className="border-y border-ink/10 py-4 my-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${availabilityTone}`}
                  >
                    {availabilityLabel}
                  </span>
                  {isClearance && (
                    <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
                      Diskon -{selectedVariant.discount_percent}%
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5 tabular-nums flex-wrap">
                  {isClearance ? (
                    <>
                      <span className="font-display text-2xl sm:text-3xl font-extrabold text-accent-strong">
                        {formatRupiah(activePrice)}
                      </span>
                      <span className="text-sm font-bold text-ink-secondary line-through">
                        {formatRupiah(normalPrice)}
                      </span>
                    </>
                  ) : (
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-ink">
                      {formatRupiah(activePrice)}
                    </span>
                  )}
                  <span className="text-xs text-ink-secondary">/ unit</span>
                </div>

                {selectedVariant?.sku_code && (
                  <p className="mt-1.5 text-xs text-ink-secondary tabular-nums">
                    Kode SKU: <strong className="text-ink font-bold">{selectedVariant.sku_code}</strong>
                  </p>
                )}
              </div>

              {/* Pemilih Varian */}
              {variants.length > 1 && (
                <div className="mb-6">
                  <span className="block text-xs font-bold uppercase tracking-wider text-ink mb-2.5">
                    Pilih Varian Konfigurasi
                  </span>
                  <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Pilih varian produk">
                    {variants.map((v) => {
                      const isSelected = selectedVariant?.id === v.id;
                      const vStock = Number(v.stock !== undefined ? v.stock : v.remaining_quota || 0);
                      const vStatus =
                        vStock <= 0 ? "Habis" : vStock <= 3 ? "Stok terbatas" : "Tersedia";
                      const vStatusTone =
                        vStock <= 0
                          ? "text-rose-800 bg-rose-50 border-rose-200"
                          : vStock <= 3
                          ? "text-status-warning-text bg-status-warning-bg border-status-warning-border"
                          : "text-emerald-800 bg-emerald-50 border-emerald-200";

                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => {
                            setSelectedVariant(v);
                            setQuantity(1);
                            setNotifyRequested(false);
                            if (v.image_url) setActivePhoto(v.image_url);
                          }}
                          className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                            isSelected
                              ? "border-accent bg-accent/10 ring-1 ring-accent"
                              : vStock <= 0
                              ? "border-ink/10 bg-white/50 opacity-75 hover:border-ink/25"
                              : "border-ink/10 bg-white/80 hover:bg-white hover:border-accent/40"
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-ink">
                                {v.variant_name || v.color_finish || v.tier_name}
                              </span>
                              {v.is_clearance_active ? (
                                <span className="text-[11px] font-bold uppercase text-accent-strong bg-accent/10 border border-accent/30 px-2 py-0.5 rounded-full">
                                  -{v.discount_percent}%
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-xs text-ink-secondary tabular-nums">
                              {v.is_clearance_active && v.clearance_price ? (
                                <>
                                  <span className="font-bold text-accent-strong">
                                    {formatRupiah(v.clearance_price)}
                                  </span>
                                  <span className="line-through text-ink-secondary/60">
                                    {formatRupiah(v.price)}
                                  </span>
                                </>
                              ) : (
                                <span className="font-bold text-ink">
                                  {formatRupiah(v.price)}
                                </span>
                              )}
                              {v.weight_kg && <span>• {v.weight_kg} kg</span>}
                            </div>
                          </div>

                          <span
                            className={`text-xs font-bold border px-2.5 py-0.5 rounded-full shrink-0 ${vStatusTone}`}
                          >
                            {vStatus}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pemilih Kuantitas */}
              {!isSoldOut && (
                <div className="mb-5">
                  <label
                    htmlFor="qty-display"
                    className="block text-xs font-bold uppercase tracking-wider text-ink mb-2"
                  >
                    Jumlah Unit
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center rounded-full border border-ink/15 bg-white shadow-xs p-0.5">
                      <button
                        type="button"
                        aria-label="Kurangi jumlah unit"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        disabled={quantity <= 1}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] disabled:opacity-30 font-bold transition-all cursor-pointer"
                      >
                        −
                      </button>
                      <span
                        id="qty-display"
                        aria-live="polite"
                        className="px-3 py-1 text-sm font-bold text-ink min-w-[36px] text-center tabular-nums"
                      >
                        {quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Tambah jumlah unit"
                        onClick={() => setQuantity((q) => Math.min(activeStock || 10, q + 1))}
                        disabled={quantity >= activeStock}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-ink hover:bg-ink/[0.06] disabled:opacity-30 font-bold transition-all cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Ringkasan Sebelum Membeli */}
              <div className="mb-6 rounded-2xl border border-ink/10 bg-white/75 p-4 space-y-2 text-xs shadow-xs">
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>Subtotal ({quantity} unit)</span>
                  <span className="font-bold text-ink tabular-nums">{formatRupiah(total)}</span>
                </div>
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>Opsi Pemenuhan</span>
                  <span className="text-ink font-bold">Click &amp; Collect / Ekspedisi</span>
                </div>
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>Kebijakan Retur</span>
                  <Link to="/help?info=kebijakan-retur" className="text-accent-strong font-medium hover:underline">
                    Lihat Ketentuan Retur
                  </Link>
                </div>
                <div className="border-t border-ink/10 pt-2 flex items-center justify-between">
                  <span className="font-bold text-sm text-ink">Estimasi Subtotal</span>
                  <span className="font-display font-extrabold text-base text-ink tabular-nums">
                    {formatRupiah(total)}
                  </span>
                </div>
              </div>

              {/* CTA Utama */}
              {!isSoldOut ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={goCheckout}
                    className="fp-btn-glass-primary w-full !py-3.5 !text-sm !font-bold"
                  >
                    <span>Beli Sekarang</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={addToCart}
                    className="fp-btn-glass-secondary w-full !py-3 !text-sm !font-bold"
                  >
                    <ShoppingCart size={15} aria-hidden="true" />
                    <span>Tambah ke Keranjang</span>
                  </button>
                  <p className="text-center text-xs text-ink-secondary">
                    Pembayaran langsung lunas · E-Invoice &amp; garansi resmi
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-ink/10 bg-white/75 p-4 space-y-3 shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <BellRing size={15} className="text-accent-strong shrink-0" aria-hidden="true" />
                    <span>Varian Sedang Habis — Beritahu Saya</span>
                  </div>
                  {notifyRequested ? (
                    <p
                      role="status"
                      className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl"
                    >
                      Permintaan notifikasi restock untuk {notifyEmail} dicatat.
                    </p>
                  ) : (
                    <form onSubmit={handleNotifyRestock} className="flex gap-2">
                      <label htmlFor="restock-email" className="sr-only">
                        Alamat Email untuk Notifikasi Stok
                      </label>
                      <input
                        id="restock-email"
                        type="email"
                        required
                        value={notifyEmail}
                        onChange={(e) => setNotifyEmail(e.target.value)}
                        placeholder="Email Anda..."
                        className="rounded-full border border-ink/15 bg-white px-4 py-2 text-xs text-ink flex-1 focus:border-accent focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="fp-btn-glass-primary !py-2 !px-4 !text-xs shrink-0"
                      >
                        Beritahu Saya
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* SEKSI ULASAN PELANGGAN */}
        <section
          id="reviews-section"
          aria-labelledby="reviews-heading"
          className="mt-16 border-t border-ink/10 pt-12"
        >
          <div className="mb-8">
            <h2
              id="reviews-heading"
              className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink"
            >
              Ulasan Pembeli
            </h2>
            <p className="text-xs sm:text-sm text-ink-secondary mt-1">
              Catatan penggunaan perangkat dari pelanggan Focalpoint.pro.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Kolom Kiri: Ringkasan (hanya jika > 0 ulasan) & Form (hanya jika login) */}
            <div className="lg:col-span-5 space-y-6">
              {reviewsList.length > 0 && (
                <div className="fp-glass-card p-6">
                  <div className="flex items-center gap-4 border-b border-ink/10 pb-5">
                    <div className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-ink tabular-nums">
                      {(
                        reviewsList.reduce((acc, r) => acc + (r.rating || 5), 0) /
                        reviewsList.length
                      ).toFixed(1)}
                    </div>
                    <div>
                      <div className="flex items-center text-accent-strong text-lg" aria-hidden="true">
                        {"★".repeat(
                          Math.round(
                            reviewsList.reduce((acc, r) => acc + (r.rating || 5), 0) /
                              reviewsList.length
                          )
                        )}
                      </div>
                      <p className="text-xs font-bold text-ink-secondary mt-1 tabular-nums">
                        Berdasarkan {reviewsList.length} ulasan tercatat
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 mt-5">
                    {[5, 4, 3, 2, 1].map((sVal) => {
                      const count = reviewsList.filter((r) => (r.rating || 5) === sVal).length;
                      const pct = Math.round((count / reviewsList.length) * 100);
                      return (
                        <div
                          key={sVal}
                          className="flex items-center gap-2 text-xs font-medium text-ink-secondary tabular-nums"
                        >
                          <span className="w-7 text-right font-bold text-ink">{sVal} ★</span>
                          <div className="flex-1 h-2 bg-white rounded-full overflow-hidden border border-ink/10">
                            <div
                              className="h-full bg-accent transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs text-ink-secondary">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Form Tulis Ulasan: hanya tampil penuh jika login */}
              <div className="fp-glass-card p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-ink/10 pb-3">
                  <MessageSquare className="w-4 h-4 text-accent-strong" aria-hidden="true" />
                  <h3 className="font-display font-bold text-sm text-ink">Tulis Ulasan</h3>
                </div>

                {isAuthenticated ? (
                  <form onSubmit={submitReview} className="space-y-4">
                    <fieldset>
                      <legend className="block text-xs font-bold uppercase tracking-wider text-ink mb-1.5">
                        Penilaian (1 – 5)
                      </legend>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            aria-label={`Beri nilai ${star} bintang`}
                            aria-pressed={newRating === star}
                            onClick={() => setNewRating(star)}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            className="px-1.5 py-0.5 text-2xl rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
                          >
                            <span
                              aria-hidden="true"
                              className={
                                (hoverRating || newRating) >= star
                                  ? "text-accent-strong"
                                  : "text-ink-secondary/30"
                              }
                            >
                              ★
                            </span>
                          </button>
                        ))}
                        <span className="text-xs font-bold text-ink ml-2 tabular-nums">
                          {hoverRating || newRating} / 5
                        </span>
                      </div>
                    </fieldset>

                    {variants.length > 0 && (
                      <div>
                        <label
                          htmlFor="review-variant"
                          className="block text-xs font-bold uppercase tracking-wider text-ink mb-1"
                        >
                          Varian
                        </label>
                        <select
                          id="review-variant"
                          value={newVariantName}
                          onChange={(e) => setNewVariantName(e.target.value)}
                          className="w-full rounded-full border border-ink/15 bg-white px-4 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                        >
                          <option value="">Pilih Varian (Opsional)</option>
                          {variants.map((v) => (
                            <option key={v.id} value={v.color_finish || v.variant_name}>
                              {v.color_finish || v.variant_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="review-title"
                        className="block text-xs font-bold uppercase tracking-wider text-ink mb-1"
                      >
                        Judul Ulasan
                      </label>
                      <input
                        id="review-title"
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Ringkasan pengalaman Anda..."
                        className="w-full rounded-full border border-ink/15 bg-white px-4 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="review-comment"
                        className="block text-xs font-bold uppercase tracking-wider text-ink mb-1"
                      >
                        Detail Ulasan *
                      </label>
                      <textarea
                        id="review-comment"
                        rows={4}
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        placeholder="Bagikan kualitas dan kondisi perangkat..."
                        className="w-full rounded-2xl border border-ink/15 bg-white p-3 text-xs text-ink leading-relaxed focus:border-accent focus:outline-none"
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="fp-btn-glass-primary w-full !py-2.5 !text-xs"
                    >
                      {submittingReview ? "Mengirim Ulasan..." : "Publikasikan Ulasan"}
                    </button>
                  </form>
                ) : (
                  <div className="p-5 bg-white/70 rounded-2xl border border-ink/10 text-center space-y-3">
                    <p className="text-xs text-ink-secondary">
                      Masuk ke akun Anda untuk menulis ulasan produk ini.
                    </p>
                    <button
                      type="button"
                      className="fp-btn-glass-primary !py-2 !px-4 !text-xs"
                      onClick={() => navigate("/login", { state: { from: `/products/${id}` } })}
                    >
                      Masuk untuk menulis ulasan
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Kolom Kanan: Daftar Ulasan */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-ink/10">
                <span className="font-display text-xs font-bold text-ink">
                  Daftar Ulasan ({reviewsList.length})
                </span>
              </div>

              {reviewsList.length === 0 ? (
                <div className="fp-glass-card !p-10 text-center space-y-2">
                  <Star className="w-7 h-7 text-ink-secondary mx-auto opacity-50" aria-hidden="true" />
                  <p className="font-display text-sm font-bold text-ink">
                    Belum ada ulasan untuk produk ini
                  </p>
                  <p className="text-xs text-ink-secondary max-w-sm mx-auto">
                    Jadilah pelanggan pertama yang membagikan pengalaman menggunakan perangkat ini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {reviewsList.map((rev) => (
                    <article key={rev.id} className="fp-glass-card !p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-ink text-white flex items-center justify-center font-display font-bold text-xs shrink-0 shadow-xs">
                            {(rev.customer_name || "F").charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs font-bold text-ink">
                                {rev.customer_name || "Pelanggan Focalpoint"}
                              </p>
                              {rev.is_verified_purchase && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px] border border-emerald-200">
                                  Pembeli Tercatat
                                </span>
                              )}
                            </div>
                            {rev.variant_name && (
                              <p className="text-xs text-ink-secondary mt-0.5">
                                Varian: <span className="text-ink font-bold">{rev.variant_name}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className="text-accent-strong text-sm font-bold"
                            aria-label={`Rating ${rev.rating || 5} dari 5 bintang`}
                          >
                            {"★".repeat(rev.rating || 5)}
                            {"☆".repeat(Math.max(0, 5 - (rev.rating || 5)))}
                          </div>
                          <time className="block text-xs text-ink-secondary mt-0.5 tabular-nums">
                            {rev.created_at ? formatDate(rev.created_at) : "Baru saja"}
                          </time>
                        </div>
                      </div>

                      <div>
                        {rev.title && (
                          <h4 className="font-display font-bold text-xs sm:text-sm text-ink mb-1">
                            {rev.title}
                          </h4>
                        )}
                        <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                          {rev.comment}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* PRODUK TERKAIT (maks 4) */}
        {relatedProducts.length > 0 && (
          <section
            aria-labelledby="related-heading"
            className="mt-16 border-t border-ink/10 pt-12"
          >
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h2
                  id="related-heading"
                  className="font-display text-2xl font-extrabold tracking-tight text-ink"
                >
                  Produk Terkait
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary mt-0.5">
                  Perangkat lain di kategori {categoryName}.
                </p>
              </div>
              <Link
                to={`/products?category=${encodeURIComponent(categoryName)}`}
                className="text-xs font-bold text-accent-strong hover:underline inline-flex items-center gap-1"
              >
                <span>Lihat semua</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5">
              {relatedProducts.map((rp) => (
                <ProductCard key={rp.id} product={rp} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Fixed Mobile Bottom CTA Bar (< lg) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-ink/10 bg-white/95 backdrop-blur-md px-4 py-3 shadow-lg flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-ink-secondary truncate">{instrument.name}</p>
          <p className="font-display text-base font-extrabold text-ink tabular-nums">
            {formatRupiah(activePrice)}
          </p>
        </div>
        <button
          type="button"
          disabled={isSoldOut}
          onClick={goCheckout}
          className="fp-btn-glass-primary !py-2.5 !px-5 !text-xs shrink-0 disabled:opacity-50"
        >
          {isSoldOut ? "Habis" : "Beli Sekarang"}
        </button>
      </div>
    </div>
  );
}
