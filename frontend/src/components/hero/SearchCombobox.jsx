import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Loader2, Search, X } from "lucide-react";
import api from "../../api";
import ProductImage from "../ui/ProductImage";
import { formatRupiah } from "../../utils/format";

/**
 * Combobox pencarian produk dengan autocomplete langsung (debounce 250ms, maks 6 item).
 * Mendukung navigasi keyboard (ArrowUp/Down, Enter, Esc) dan mode overlay seluler.
 */
export default function SearchCombobox({
  variant = "navbar",
  initialQuery = "",
  onNavigate,
  onCloseOverlay,
  placeholder = "Cari kamera, lensa, SKU…",
}) {
  const navigate = useNavigate();
  const listboxId = useId();
  const inputRef = useRef(null);
  const containerRef = useRef(null);

  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (variant === "mobile-overlay") {
      const t = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
  }, [variant]);

  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get("/products", {
          params: { q: trimmed, limit: 6 },
        });
        if (cancelled) return;
        const list = res.data?.data || [];
        setItems(list.slice(0, 6));
        setTotal(Number(res.data?.total ?? list.length));
        setActiveIndex(-1);
      } catch {
        if (!cancelled) {
          setItems([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const trimmed = query.trim();
  const showResults = open && trimmed.length >= 2;
  const totalOptions = items.length + (trimmed.length >= 2 ? 1 : 0);

  function goToProduct(id) {
    setOpen(false);
    setActiveIndex(-1);
    onNavigate?.();
    onCloseOverlay?.();
    navigate(`/products/${id}`);
  }

  function goToCatalogSearch(qStr = trimmed) {
    setOpen(false);
    setActiveIndex(-1);
    onNavigate?.();
    onCloseOverlay?.();
    navigate(qStr ? `/products?q=${encodeURIComponent(qStr)}` : "/products");
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (activeIndex >= 0 && activeIndex < items.length) {
      goToProduct(items[activeIndex].id);
      return;
    }
    goToCatalogSearch(trimmed);
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (open) {
        setOpen(false);
        setActiveIndex(-1);
      } else {
        onCloseOverlay?.();
      }
      return;
    }
    if (!showResults || totalOptions === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalOptions);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      if (activeIndex < items.length) {
        goToProduct(items[activeIndex].id);
      } else {
        goToCatalogSearch(trimmed);
      }
    }
  }

  const activeDescendantId =
    activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  function renderResultRow(p, idx) {
    const active = idx === activeIndex;
    const price = p.effective_min_price || p.min_price || p.price || 0;
    const brandName = p.brand?.name || p.brand || p.category || "Focalpoint.pro";

    return (
      <li
        key={p.id}
        id={`${listboxId}-opt-${idx}`}
        role="option"
        aria-selected={active}
        onMouseEnter={() => setActiveIndex(idx)}
        onMouseDown={(e) => {
          e.preventDefault();
          goToProduct(p.id);
        }}
        className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
          active ? "bg-accent/10 text-ink" : "hover:bg-ink/[0.04] text-ink"
        }`}
      >
        <div className="h-10 w-10 shrink-0 rounded-lg bg-surface-subtle border border-ink/10 overflow-hidden flex items-center justify-center p-0.5">
          <ProductImage
            src={p.image_url}
            alt={p.name}
            category={p.category}
            brand={brandName}
            className="h-full w-full rounded-md"
            iconSize={16}
            showBrandOnFallback={false}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-ink truncate">{p.name}</p>
          <p className="text-[11px] text-ink-secondary truncate">{brandName}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs font-extrabold text-accent-strong tabular-nums">
            {formatRupiah(price)}
          </p>
        </div>
      </li>
    );
  }

  if (variant === "mobile-overlay") {
    return (
      <div
        ref={containerRef}
        className="fixed inset-0 z-[130] bg-surface flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label="Pencarian produk Focalpoint.pro"
      >
        <form
          onSubmit={handleSubmit}
          role="search"
          className="flex items-center gap-2 border-b border-ink/10 px-4 py-3 bg-surface"
        >
          <Search size={18} className="text-ink-secondary shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={trimmed.length >= 2}
            aria-controls={listboxId}
            aria-activedescendant={activeDescendantId}
            aria-label="Cari kamera, lensa, atau SKU"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="flex-1 min-w-0 bg-transparent text-sm font-medium text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Hapus kata kunci"
              className="p-2 text-ink-secondary hover:text-ink"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onCloseOverlay}
            className="px-2.5 py-1.5 text-xs font-bold text-ink-secondary hover:text-ink"
          >
            Tutup
          </button>
        </form>

        <div className="flex-1 overflow-y-auto p-3">
          {trimmed.length < 2 ? (
            <p className="px-2 py-4 text-xs text-ink-secondary">
              Ketik minimal 2 karakter (contoh: &ldquo;FX3&rdquo;, &ldquo;A7S&rdquo;, &ldquo;Lensa&rdquo;, atau kode SKU).
            </p>
          ) : (
            <ul id={listboxId} role="listbox" className="divide-y divide-ink/10">
              {loading && (
                <li className="flex items-center gap-2 px-3 py-4 text-xs text-ink-secondary">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Mencari di katalog…</span>
                </li>
              )}
              {!loading && items.length === 0 && (
                <li className="px-3 py-4 text-xs text-ink-secondary">
                  Tidak ada produk yang cocok untuk &ldquo;{trimmed}&rdquo;.
                </li>
              )}
              {!loading && items.map((p, idx) => renderResultRow(p, idx))}
              {!loading && (
                <li
                  id={`${listboxId}-opt-${items.length}`}
                  role="option"
                  aria-selected={activeIndex === items.length}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    goToCatalogSearch(trimmed);
                  }}
                  className="flex items-center justify-between px-3.5 py-3 text-xs font-bold text-accent-strong hover:bg-accent/10 cursor-pointer"
                >
                  <span>
                    Lihat semua hasil untuk &ldquo;{trimmed}&rdquo;
                    {total > 0 ? ` (${total})` : ""}
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <form
        onSubmit={handleSubmit}
        role="search"
        aria-label="Cari produk di katalog"
        className="hero__nav-search"
      >
        <Search size={14} className="text-white/75 shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showResults}
          aria-controls={listboxId}
          aria-activedescendant={activeDescendantId}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Cari kamera, lensa, atau peralatan"
          className="hero__search-input"
        />
        {query && (
          <button
            type="button"
            aria-label="Bersihkan pencarian"
            onClick={() => {
              setQuery("");
              setItems([]);
              inputRef.current?.focus();
            }}
            className="p-1 text-white/70 hover:text-white cursor-pointer"
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </form>

      {showResults && (
        <div className="absolute left-0 right-0 sm:min-w-[340px] mt-2 rounded-2xl border border-ink/10 bg-white shadow-2xl overflow-hidden z-[120]">
          <ul id={listboxId} role="listbox" className="divide-y divide-ink/10 max-h-[380px] overflow-y-auto">
            {loading && (
              <li className="flex items-center gap-2 px-4 py-3 text-xs text-ink-secondary">
                <Loader2 size={14} className="animate-spin text-accent" aria-hidden="true" />
                <span>Mencari gear…</span>
              </li>
            )}
            {!loading && items.length === 0 && (
              <li className="px-4 py-3 text-xs text-ink-secondary">
                Tidak ada produk untuk &ldquo;{trimmed}&rdquo;.
              </li>
            )}
            {!loading && items.map((p, idx) => renderResultRow(p, idx))}
            {!loading && (
              <li
                id={`${listboxId}-opt-${items.length}`}
                role="option"
                aria-selected={activeIndex === items.length}
                onMouseEnter={() => setActiveIndex(items.length)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  goToCatalogSearch(trimmed);
                }}
                className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                  activeIndex === items.length
                    ? "bg-accent/10 text-accent-strong"
                    : "bg-surface-subtle text-accent-strong hover:bg-accent/10"
                }`}
              >
                <span className="truncate">
                  Lihat semua hasil untuk &ldquo;{trimmed}&rdquo;
                  {total > 0 ? ` (${total})` : ""}
                </span>
                <ArrowRight size={14} className="shrink-0" aria-hidden="true" />
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
