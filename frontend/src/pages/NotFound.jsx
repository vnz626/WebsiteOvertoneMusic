import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, Store, HelpCircle, Package } from "lucide-react";
import Button from "../components/ui/Button";
import useDocumentTitle from "../hooks/useDocumentTitle";

export default function NotFound() {
  useDocumentTitle("Halaman Tidak Ditemukan", "Halaman tidak ditemukan di Focalpoint.pro.");
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  function handleSearch(e) {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : "/products");
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-20 text-center sm:px-6">
      <span className="rounded-md bg-surface-muted px-3 py-1 font-mono text-xs font-bold text-ink-secondary border border-line">
        404
      </span>
      <h1 className="mt-4 font-display text-2xl sm:text-3xl font-bold text-ink">
        Halaman Tidak Ditemukan
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        Tautan yang Anda buka tidak tersedia atau sudah dipindahkan. Cari peralatan langsung di katalog kami atau pilih menu di bawah.
      </p>

      <form onSubmit={handleSearch} role="search" className="mt-6 flex w-full max-w-md gap-2">
        <div className="relative flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kamera, lensa, atau SKU..."
            aria-label="Cari produk di katalog"
            className="h-10 w-full rounded-sm border border-line bg-surface pl-10 pr-4 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>
        <Button type="submit" variant="primary" size="md">
          Cari
        </Button>
      </form>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/products"
          className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <Package size={15} className="text-accent-strong" aria-hidden="true" />
          <span>Katalog Produk</span>
        </Link>
        <Link
          to="/offline-stores"
          className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <Store size={15} className="text-accent-strong" aria-hidden="true" />
          <span>Showroom</span>
        </Link>
        <Link
          to="/help"
          className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <HelpCircle size={15} className="text-accent-strong" aria-hidden="true" />
          <span>Bantuan</span>
        </Link>
      </div>
    </div>
  );
}
