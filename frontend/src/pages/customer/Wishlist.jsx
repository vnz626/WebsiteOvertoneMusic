import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Heart, ArrowRight, Trash2 } from "lucide-react";
import api from "../../api";
import { ProductCard } from "./Home";
import useDocumentTitle from "../../hooks/useDocumentTitle";

export default function Wishlist() {
  useDocumentTitle("Wishlist");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState(null);

  useEffect(() => {
    api
      .get("/wishlist")
      .then((r) => setItems(r.data.data || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  async function handleRemove(productId) {
    setRemovingId(productId);
    try {
      await api.delete(`/wishlist/${productId}`);
      setItems((prev) => prev.filter((it) => it.id !== productId));
      toast.success("Dihapus dari Wishlist");
    } catch (err) {
      toast.error(err.response?.data?.message || "Gagal menghapus dari wishlist");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="min-h-screen fp-home-canvas pb-24 px-4 sm:px-6 lg:px-12 pt-8">
      <div className="mx-auto max-w-[1440px]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-ink/10 pb-6 mb-8">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
              Wishlist Produk
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-2xl">
              Daftar produk yang Anda simpan untuk dibandingkan atau dibeli nanti.
            </p>
          </div>
          <Link to="/products" className="fp-btn-glass-secondary !py-2.5 !px-5 !text-xs self-start sm:self-auto">
            <span>Jelajahi Katalog</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4" role="status" aria-busy="true">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton rounded-3xl h-80" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="fp-glass-card !p-12 text-center max-w-lg mx-auto">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/80 border border-white text-ink-secondary mb-4 shadow-xs">
              <Heart size={26} aria-hidden="true" className="text-accent-strong" />
            </div>
            <h2 className="font-display font-bold text-ink text-lg">Wishlist Anda Masih Kosong</h2>
            <p className="mt-1.5 text-xs text-ink-secondary max-w-sm mx-auto leading-relaxed">
              Simpan kamera, lensa, gimbal, atau perlengkapan lain saat menjelajah katalog.
            </p>
            <Link to="/products" className="fp-btn-glass-primary !py-2.5 !px-5 mt-6 inline-flex">
              <span>Mulai Eksplorasi Katalog</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:gap-6 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <div key={item.id} className="flex flex-col gap-2">
                <ProductCard product={item} />
                <button
                  type="button"
                  disabled={removingId === item.id}
                  onClick={() => handleRemove(item.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors disabled:opacity-50"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{removingId === item.id ? "Menghapus..." : "Hapus dari Wishlist"}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
