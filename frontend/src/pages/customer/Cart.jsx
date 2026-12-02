import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowRight, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import api from "../../api";
import { useCart } from "../../cart/CartContext";
import EmptyState from "../../components/ui/EmptyState";
import ProductImage from "../../components/ui/ProductImage";
import Skeleton from "../../components/ui/Skeleton";
import useDocumentTitle from "../../hooks/useDocumentTitle";
import { formatRupiah } from "../../utils/format";

function unitPriceOf(variant, product) {
  const normal = variant?.price || product?.price || 0;
  return variant?.is_clearance_active && variant?.clearance_price ? Number(variant.clearance_price) : Number(normal);
}

export default function Cart() {
  useDocumentTitle("Keranjang", "Keranjang belanja Focalpoint.pro");
  const navigate = useNavigate();
  const { items, setQuantity, remove, removeMany, maxQuantity } = useCart();
  const [products, setProducts] = useState({});
  const [loading, setLoading] = useState(true);

  const productIds = useMemo(() => [...new Set(items.map((i) => i.productId))], [items]);
  const idsKey = productIds.join(",");

  // Ambil data terbaru (harga, stok, varian) setiap kali isi keranjang berubah produknya.
  useEffect(() => {
    let active = true;
    if (productIds.length === 0) {
      setLoading(false);
      return undefined;
    }
    const missing = productIds.filter((id) => !products[id]);
    if (missing.length === 0) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    Promise.all(
      missing.map((id) =>
        api
          .get(`/products/${id}`)
          .then((r) => [id, r.data?.data || null])
          .catch(() => [id, null])
      )
    ).then((pairs) => {
      if (!active) return;
      setProducts((prev) => {
        const next = { ...prev };
        pairs.forEach(([id, p]) => {
          next[id] = p || { _missing: true };
        });
        return next;
      });
      setLoading(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const lines = useMemo(
    () =>
      items.map((i) => {
        const product = products[i.productId];
        const variants = product?.variants || product?.tiers || [];
        const variant = variants.find((v) => v.id === i.variantId);
        const stock = Number(variant?.stock ?? variant?.remaining_quota ?? 0);
        const available = Boolean(product && !product._missing && variant && variant.is_active !== false && stock > 0);
        return { ...i, product, variant, stock, available, unit: available ? unitPriceOf(variant, product) : 0 };
      }),
    [items, products]
  );

  const buyable = lines.filter((l) => l.available);
  const subtotal = buyable.reduce((sum, l) => sum + l.unit * Math.min(l.quantity, l.stock), 0);
  const unitCount = buyable.reduce((sum, l) => sum + Math.min(l.quantity, l.stock), 0);

  function changeQty(line, next) {
    const cap = Math.max(1, Math.min(maxQuantity, line.stock || maxQuantity));
    if (next > cap) {
      toast.error(`Jumlah maksimal untuk varian ini ${cap} unit.`);
      return;
    }
    setQuantity(line.variantId, next);
  }

  function goCheckout() {
    if (buyable.length === 0) return;
    navigate("/checkout", {
      state: {
        cartItems: buyable.map((l) => ({
          product: l.product,
          variant: l.variant,
          quantity: Math.min(l.quantity, l.stock),
        })),
      },
    });
  }

  return (
    <div className="min-h-screen fp-home-canvas pb-24 px-4 sm:px-6 lg:px-12 pt-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">Keranjang</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Tambahkan beberapa produk, lalu bayar sekaligus. Setiap produk diterbitkan sebagai satu invoice.
          </p>
        </header>

        {items.length === 0 ? (
          <EmptyState
            title="Keranjang masih kosong"
            description="Pilih produk dari katalog lalu tekan Tambah ke Keranjang."
            action={
              <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-5">
                Jelajahi Katalog
              </Link>
            }
          />
        ) : loading && Object.keys(products).length === 0 ? (
          <Skeleton className="h-64 w-full rounded-3xl" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_340px] items-start">
            <ul className="space-y-3" aria-label="Isi keranjang">
              {lines.map((l) => (
                <li key={l.variantId} className="fp-glass-card !p-4 flex gap-4">
                  <div className="h-24 w-24 shrink-0 fp-glass-stage flex items-center justify-center p-1.5 overflow-hidden">
                    <ProductImage
                      src={l.variant?.image_url || l.product?.image_url}
                      alt={l.product?.name || "Produk"}
                      category={l.product?.category}
                      brand={l.product?.brand?.name}
                      className="h-full w-full rounded-lg"
                      iconSize={24}
                      showBrandOnFallback={false}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    {l.product && !l.product._missing ? (
                      <>
                        <Link
                          to={`/products/${l.productId}`}
                          className="block truncate text-sm font-bold text-ink hover:text-accent-strong"
                        >
                          {l.product.name}
                        </Link>
                        <p className="text-xs text-ink-secondary mt-0.5">
                          Varian: <strong className="text-ink">{l.variant?.variant_name || l.variant?.tier_name || "-"}</strong>
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-bold text-ink">Produk tidak ditemukan</p>
                    )}

                    {l.available ? (
                      <>
                        <p className="mt-1 text-sm font-bold text-ink tabular-nums">{formatRupiah(l.unit)}</p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                          <div className="inline-flex items-center rounded-full border border-ink/15 bg-white/80">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
                              disabled={l.quantity <= 1}
                              onClick={() => changeQty(l, l.quantity - 1)}
                              className="p-2 disabled:opacity-40"
                            >
                              <Minus size={14} aria-hidden="true" />
                            </button>
                            <span className="min-w-8 text-center text-sm font-bold tabular-nums" aria-live="polite">
                              {Math.min(l.quantity, l.stock)}
                            </span>
                            <button
                              type="button"
                              aria-label="Tambah jumlah"
                              disabled={l.quantity >= Math.min(maxQuantity, l.stock)}
                              onClick={() => changeQty(l, l.quantity + 1)}
                              className="p-2 disabled:opacity-40"
                            >
                              <Plus size={14} aria-hidden="true" />
                            </button>
                          </div>
                          <span className="text-sm font-extrabold text-ink tabular-nums">
                            {formatRupiah(l.unit * Math.min(l.quantity, l.stock))}
                          </span>
                        </div>
                        {l.quantity > l.stock && (
                          <p className="mt-1 text-xs text-ink-secondary">Stok tersisa {l.stock} unit; jumlah disesuaikan.</p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-xs font-semibold text-ink-secondary">
                        Stok varian ini habis atau tidak tersedia. Hapus dari keranjang untuk melanjutkan.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus ${l.product?.name || "produk"} dari keranjang`}
                    onClick={() => remove(l.variantId)}
                    className="self-start rounded-full p-2 text-ink-secondary hover:bg-ink/5 hover:text-ink"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>

            <aside className="fp-glass-card !p-5 space-y-4 lg:sticky lg:top-24">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-ink border-b border-ink/10 pb-3">
                Ringkasan Keranjang
              </h2>
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Subtotal ({unitCount} unit, {buyable.length} produk)</span>
                <span className="font-semibold text-ink tabular-nums">{formatRupiah(subtotal)}</span>
              </div>
              <p className="text-xs text-ink-secondary">Ongkos kirim dihitung di langkah checkout.</p>
              <button
                type="button"
                disabled={buyable.length === 0}
                onClick={goCheckout}
                className="fp-btn-glass-primary w-full !py-3.5 !text-sm !font-bold disabled:opacity-50"
              >
                <ShoppingCart size={15} aria-hidden="true" />
                <span>Checkout ({buyable.length})</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              {lines.some((l) => !l.available) && (
                <button
                  type="button"
                  onClick={() => removeMany(lines.filter((l) => !l.available).map((l) => l.variantId))}
                  className="w-full text-xs font-semibold text-accent-strong hover:underline"
                >
                  Hapus produk yang tidak tersedia
                </button>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
