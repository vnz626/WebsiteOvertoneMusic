import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  LayoutGrid,
  List,
  Package,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import api from "../../api";
import { formatRupiah } from "../../utils/format";
import { ProductCard } from "./Home";
import ProductImage from "../../components/ui/ProductImage";
import Skeleton from "../../components/ui/Skeleton";
import Drawer from "../../components/ui/Drawer";
import useDocumentTitle from "../../hooks/useDocumentTitle";

const PAGE_LIMIT = 24;

const OFFICIAL_CINEMA_CATEGORIES = [
  "Cinema & Mirrorless Cameras",
  "Cinema & Prime Lenses",
  "Gimbals & Camera Stabilizers",
  "Studio & Cinema Lighting",
  "Wireless & Broadcast Audio",
  "Monitors & Field Recorders",
];

const PRICE_PRESETS = [
  { label: "Semua Rentang Harga", min: null, max: null },
  { label: "Di bawah Rp 10.000.000", min: 0, max: 10000000 },
  { label: "Rp 10.000.000 – Rp 35.000.000", min: 10000000, max: 35000000 },
  { label: "Rp 35.000.000 – Rp 75.000.000", min: 35000000, max: 75000000 },
  { label: "Di atas Rp 75.000.000", min: 75000000, max: null },
];

export default function Catalog() {
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQuery = searchParams.get("q") || "";
  const selectedCategory = searchParams.get("category") || "all";
  const selectedBrands = useMemo(() => {
    const raw = searchParams.get("brand");
    return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : [];
  }, [searchParams]);
  const availability = searchParams.get("availability") || "all";
  const clearanceOnly = searchParams.get("clearance") === "1";
  const urlMinPrice = searchParams.get("min_price") || "";
  const urlMaxPrice = searchParams.get("max_price") || "";
  const sortBy = searchParams.get("sort") || "newest";
  const currentPage = Math.max(1, Number(searchParams.get("page") || 1) || 1);

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [minPriceInput, setMinPriceInput] = useState(urlMinPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(urlMaxPrice);
  const [viewMode, setViewMode] = useState("grid");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [categoryTiles, setCategoryTiles] = useState([]);
  const [brandList, setBrandList] = useState([]);
  const [bundles, setBundles] = useState([]);

  const [accordionOpen, setAccordionOpen] = useState({
    category: true,
    brand: true,
    availability: true,
    price: true,
  });

  const pageTitle =
    selectedCategory !== "all"
      ? selectedCategory
      : clearanceOnly
      ? "Promo Clearance"
      : urlQuery
      ? `Hasil Pencarian "${urlQuery}"`
      : "Katalog Produk";

  useDocumentTitle(
    pageTitle,
    "Katalog kamera sinema, lensa prime, lighting studio, stabilizer, dan audio broadcast resmi di Focalpoint.pro."
  );

  useEffect(() => {
    setSearchInput(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    setMinPriceInput(urlMinPrice);
  }, [urlMinPrice]);

  useEffect(() => {
    setMaxPriceInput(urlMaxPrice);
  }, [urlMaxPrice]);

  // Sinkronkan input pencarian dengan ?q= setelah berhenti mengetik
  useEffect(() => {
    if (searchInput.trim() === urlQuery.trim()) return;
    const timer = setTimeout(() => {
      updateParams({ q: searchInput.trim() || null });
    }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // Muat metadata kategori, merek, dan paket bundling sekali saat mount
  useEffect(() => {
    api
      .get("/products/meta")
      .then((res) => {
        const tiles = Array.isArray(res.data?.category_tiles) ? res.data.category_tiles : [];
        const brands = Array.isArray(res.data?.brands) ? res.data.brands : [];
        setCategoryTiles(tiles);
        setBrandList(brands);
      })
      .catch(() => {});

    fetch("/api/store/bundles")
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => {
        if (Array.isArray(d?.data)) setBundles(d.data);
      })
      .catch(() => {});
  }, []);

  // Muat produk terpaginasi dari server
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const params = {
      page: currentPage,
      limit: PAGE_LIMIT,
      sort: sortBy,
    };
    if (urlQuery) params.q = urlQuery;
    if (selectedCategory !== "all") params.category = selectedCategory;
    if (selectedBrands.length > 0) params.brand = selectedBrands.join(",");
    if (availability !== "all") params.availability = availability;
    if (clearanceOnly) params.clearance = "1";
    if (urlMinPrice) params.min_price = urlMinPrice;
    if (urlMaxPrice) params.max_price = urlMaxPrice;

    api
      .get("/products", { params })
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res.data?.data) ? res.data.data : [];
        const count = Number(res.data?.total ?? rows.length);
        const pages = Number(res.data?.pages ?? Math.max(1, Math.ceil(count / PAGE_LIMIT)));
        setProducts(rows);
        setTotal(count);
        setTotalPages(pages);
      })
      .catch(() => {
        if (!cancelled) {
          setProducts([]);
          setTotal(0);
          setTotalPages(1);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentPage,
    sortBy,
    urlQuery,
    selectedCategory,
    selectedBrands,
    availability,
    clearanceOnly,
    urlMinPrice,
    urlMaxPrice,
  ]);

  function updateParams(updates, { resetPage = true } = {}) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, val]) => {
      if (val === null || val === undefined || val === "" || val === "all") {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    });
    if (resetPage && !Object.prototype.hasOwnProperty.call(updates, "page")) {
      next.delete("page");
    }
    setSearchParams(next);
  }

  function handleCategoryChange(cat) {
    updateParams({
      category: cat === "all" ? null : cat,
      brand: null,
    });
  }

  function handleBrandToggle(brandName) {
    const exists = selectedBrands.some((b) => b.toLowerCase() === brandName.toLowerCase());
    const nextList = exists
      ? selectedBrands.filter((b) => b.toLowerCase() !== brandName.toLowerCase())
      : [...selectedBrands, brandName];
    updateParams({ brand: nextList.length > 0 ? nextList.join(",") : null });
  }

  function handleAvailabilityChange(val) {
    const next = availability === val ? null : val;
    updateParams({ availability: next });
  }

  function handlePageChange(nextPage) {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    updateParams({ page: clamped <= 1 ? null : String(clamped) }, { resetPage: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetAllFilters() {
    setSearchInput("");
    setMinPriceInput("");
    setMaxPriceInput("");
    setSearchParams({});
  }

  function toggleAccordion(key) {
    setAccordionOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const totalCatalogCount = useMemo(
    () => categoryTiles.reduce((sum, item) => sum + Number(item.count || 0), 0),
    [categoryTiles]
  );

  const categoryEntries = useMemo(() => {
    if (categoryTiles.length > 0) return categoryTiles;
    return OFFICIAL_CINEMA_CATEGORIES.map((name) => ({ name, count: null }));
  }, [categoryTiles]);

  const activeFilterCount =
    (selectedCategory !== "all" ? 1 : 0) +
    selectedBrands.length +
    (availability !== "all" ? 1 : 0) +
    (clearanceOnly ? 1 : 0) +
    (urlMinPrice || urlMaxPrice ? 1 : 0) +
    (urlQuery ? 1 : 0);

  const hasActiveFilters = activeFilterCount > 0;

  const startIdx = total === 0 ? 0 : (currentPage - 1) * PAGE_LIMIT + 1;
  const endIdx = Math.min(total, currentPage * PAGE_LIMIT);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    if (start > 2) pages.push("...");
    for (let p = start; p <= end; p += 1) pages.push(p);
    if (end < totalPages - 1) pages.push("...");
    pages.push(totalPages);
    return pages;
  }, [currentPage, totalPages]);

  function renderFilterBody() {
    return (
      <div className="space-y-4">
        {/* Kategori */}
        <div className="fp-glass-card !p-0 !rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={accordionOpen.category}
            onClick={() => toggleAccordion("category")}
            className="w-full px-4 py-3.5 bg-white/60 flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-ink hover:bg-white/80 transition-colors cursor-pointer"
          >
            <span>Kategori Cinema &amp; Broadcast</span>
            {accordionOpen.category ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>

          {accordionOpen.category && (
            <div className="p-2 space-y-1 border-t border-ink/10 bg-white/40">
              <button
                type="button"
                onClick={() => handleCategoryChange("all")}
                className={`w-full text-left px-3 py-2 text-xs transition-all flex items-center justify-between cursor-pointer rounded-xl ${
                  selectedCategory === "all"
                    ? "font-bold text-white bg-ink shadow-xs"
                    : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink"
                }`}
              >
                <span>Semua Kategori</span>
                {totalCatalogCount > 0 && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      selectedCategory === "all" ? "text-white/75" : "text-ink-secondary"
                    }`}
                  >
                    ({totalCatalogCount})
                  </span>
                )}
              </button>

              {categoryEntries.map((c) => {
                const isSelected = selectedCategory.toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => handleCategoryChange(c.name)}
                    className={`w-full text-left px-3 py-2 text-xs transition-all flex items-center justify-between cursor-pointer rounded-xl ${
                      isSelected
                        ? "font-bold text-white bg-ink shadow-xs"
                        : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    {c.count != null && (
                      <span
                        className={`text-[11px] tabular-nums ${
                          isSelected ? "text-white/75" : "text-ink-secondary"
                        }`}
                      >
                        ({c.count})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Merek Resmi */}
        <div className="fp-glass-card !p-0 !rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={accordionOpen.brand}
            onClick={() => toggleAccordion("brand")}
            className="w-full px-4 py-3.5 bg-white/60 flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-ink hover:bg-white/80 transition-colors cursor-pointer"
          >
            <span>Merek Resmi (Brand)</span>
            {accordionOpen.brand ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>

          {accordionOpen.brand && (
            <div className="p-3.5 space-y-2 border-t border-ink/10 max-h-60 overflow-y-auto bg-white/40">
              {brandList.length === 0 ? (
                <p className="text-xs text-ink-secondary py-1">Memuat daftar merek...</p>
              ) : (
                brandList.map((b) => {
                  const isChecked = selectedBrands.some(
                    (sb) => sb.toLowerCase() === b.name.toLowerCase()
                  );
                  return (
                    <label
                      key={b.id || b.name}
                      className="flex items-center justify-between cursor-pointer text-xs text-ink-secondary hover:text-ink py-1 px-1 rounded-lg hover:bg-white/60 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleBrandToggle(b.name)}
                          className="h-4 w-4 rounded-xs accent-accent cursor-pointer"
                        />
                        <span className={isChecked ? "font-bold text-ink" : "font-medium"}>
                          {b.name}
                        </span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Ketersediaan */}
        <div className="fp-glass-card !p-0 !rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={accordionOpen.availability}
            onClick={() => toggleAccordion("availability")}
            className="w-full px-4 py-3.5 bg-white/60 flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-ink hover:bg-white/80 transition-colors cursor-pointer"
          >
            <span>Ketersediaan</span>
            {accordionOpen.availability ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>

          {accordionOpen.availability && (
            <div className="p-3.5 space-y-2.5 border-t border-ink/10 bg-white/40">
              <label className="flex items-center justify-between cursor-pointer text-xs text-ink-secondary hover:text-ink py-0.5">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={availability === "in_stock"}
                    onChange={() => handleAvailabilityChange("in_stock")}
                    className="h-4 w-4 rounded-xs accent-accent cursor-pointer"
                  />
                  <span>Tersedia (Siap Kirim)</span>
                </div>
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              </label>

              <label className="flex items-center justify-between cursor-pointer text-xs text-ink-secondary hover:text-ink py-0.5">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={availability === "out_of_stock"}
                    onChange={() => handleAvailabilityChange("out_of_stock")}
                    className="h-4 w-4 rounded-xs accent-accent cursor-pointer"
                  />
                  <span>Habis</span>
                </div>
                <span className="h-2 w-2 rounded-full bg-ink-secondary/40" aria-hidden="true" />
              </label>

              <label className="flex items-center justify-between cursor-pointer text-xs text-ink-secondary hover:text-ink py-0.5 pt-1 border-t border-ink/10">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={clearanceOnly}
                    onChange={() => updateParams({ clearance: clearanceOnly ? null : "1" })}
                    className="h-4 w-4 rounded-xs accent-accent cursor-pointer"
                  />
                  <span>Hanya Promo Clearance</span>
                </div>
              </label>
            </div>
          )}
        </div>

        {/* Rentang Harga */}
        <div className="fp-glass-card !p-0 !rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={accordionOpen.price}
            onClick={() => toggleAccordion("price")}
            className="w-full px-4 py-3.5 bg-white/60 flex items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-ink hover:bg-white/80 transition-colors cursor-pointer"
          >
            <span>Rentang Harga (Rp)</span>
            {accordionOpen.price ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>

          {accordionOpen.price && (
            <div className="p-3.5 border-t border-ink/10 space-y-3 bg-white/40">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="catalog-min-price"
                    className="block text-[11px] font-bold text-ink-secondary uppercase mb-1"
                  >
                    Minimum (Rp)
                  </label>
                  <input
                    id="catalog-min-price"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={minPriceInput}
                    onChange={(e) => {
                      setMinPriceInput(e.target.value);
                      updateParams({ min_price: e.target.value || null });
                    }}
                    className="w-full rounded-xl border border-ink/15 bg-white/80 py-1.5 px-2.5 text-xs tabular-nums text-ink focus:border-accent focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="catalog-max-price"
                    className="block text-[11px] font-bold text-ink-secondary uppercase mb-1"
                  >
                    Maksimum (Rp)
                  </label>
                  <input
                    id="catalog-max-price"
                    type="number"
                    min="0"
                    placeholder="Maks"
                    value={maxPriceInput}
                    onChange={(e) => {
                      setMaxPriceInput(e.target.value);
                      updateParams({ max_price: e.target.value || null });
                    }}
                    className="w-full rounded-xl border border-ink/15 bg-white/80 py-1.5 px-2.5 text-xs tabular-nums text-ink focus:border-accent focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1 pt-1.5 border-t border-ink/10">
                {PRICE_PRESETS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      updateParams({
                        min_price: p.min !== null ? String(p.min) : null,
                        max_price: p.max !== null ? String(p.max) : null,
                      });
                    }}
                    className="block w-full text-left text-xs font-medium text-ink-secondary hover:text-accent-strong py-1 truncate tabular-nums cursor-pointer"
                  >
                    • {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen fp-home-canvas pb-24">
      {/* Header Frosted Glass Bar */}
      <div className="fp-glass-bar py-4 md:py-7 mb-5 md:mb-8">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12">
          <div className="flex items-center gap-2 mb-3">
            {selectedCategory !== "all" && (
              <span className="rounded-full bg-ink/[0.06] border border-ink/10 px-3 py-1 text-xs font-bold text-accent-strong">
                {selectedCategory}
              </span>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ink tracking-tight">
                {selectedCategory === "all"
                  ? clearanceOnly
                    ? "Promo Clearance Peralatan"
                    : "Katalog Kamera & Perlengkapan Produksi"
                  : selectedCategory}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-ink-secondary max-w-2xl leading-relaxed">
                Kamera sinema, lensa, lighting, dan audio produksi dengan garansi resmi merek 12 bulan.
              </p>
            </div>

            {/* Pencarian Katalog */}
            <div className="relative w-full md:w-84">
              <Search
                size={15}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-secondary"
                aria-hidden="true"
              />
              <input
                id="catalog-search-input"
                type="search"
                aria-label="Cari kamera cinema, lensa, atau kode SKU"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    updateParams({ q: searchInput.trim() || null });
                  }
                }}
                placeholder="Cari seri kamera, merek, atau SKU..."
                className="h-10 w-full rounded-full border border-white/80 bg-white/80 backdrop-blur-md pl-10 pr-8 text-xs font-medium text-ink placeholder:text-ink-secondary/80 focus:border-accent focus:bg-white focus:outline-none transition-all shadow-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Bersihkan kata kunci pencarian"
                  onClick={() => {
                    setSearchInput("");
                    updateParams({ q: null });
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-secondary hover:text-ink p-1 cursor-pointer"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* 1. SIDEBAR FILTER KIRI (Desktop lg+) */}
          <aside aria-label="Filter katalog produk" className="hidden lg:block lg:col-span-3 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-ink/10">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-2">
                <SlidersHorizontal size={14} className="text-accent-strong" aria-hidden="true" />
                <span>Filter Katalog</span>
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-bold text-accent-strong hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {renderFilterBody()}
          </aside>

          {/* 2. AREA UTAMA DAFTAR PRODUK */}
          <div className="lg:col-span-9">
            {/* Curated Rig Bundles: baris ringkas di mobile (< 768px), grid 3 kolom penuh di desktop */}
            {bundles.length > 0 &&
              selectedCategory === "all" &&
              !urlQuery &&
              !clearanceOnly &&
              currentPage === 1 && (
                <>
                  <div className="md:hidden mb-4 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
                    <span className="text-xs font-bold text-ink truncate">
                      Paket Rig Siap Pakai
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        document
                          .getElementById("catalog-bundles-mobile")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-accent-strong hover:underline cursor-pointer"
                    >
                      <span>Lihat {bundles.length} paket</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <section
                    aria-label="Paket Rig Siap Pakai"
                    className="hidden md:block mb-8 fp-dark-glass-section !rounded-3xl p-6 sm:p-7 border border-white/10"
                  >
                  <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-white/10 mb-5 gap-2">
                    <div>
                      <h2 className="text-xl font-display font-extrabold text-white tracking-tight">
                        Paket Rig Siap Pakai Focalpoint.pro
                      </h2>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {bundles.map((bundle) => (
                      <article
                        key={bundle.id}
                        className="fp-glass-card-dark p-4 flex flex-col justify-between"
                      >
                        <div>
                          <div className="relative aspect-[16/10] bg-black/40 overflow-hidden mb-3 border border-white/15 rounded-xl flex items-center justify-center">
                            <ProductImage
                              src={bundle.image_url}
                              alt={`Paket rig ${bundle.name}`}
                              category="Paket Rig"
                              brand={bundle.bundle_code}
                              className="h-full w-full !bg-transparent"
                              imgClassName="w-full h-full object-cover"
                              iconSize={32}
                            />
                            {bundle.savings_amount > 0 && (
                              <span className="absolute top-2 right-2 bg-accent text-white text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums">
                                Hemat {formatRupiah(bundle.savings_amount)}
                              </span>
                            )}
                            <span className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md border border-white/20 px-2 py-0.5 text-[11px] font-bold text-white rounded-md tabular-nums">
                              {bundle.bundle_code}
                            </span>
                          </div>

                          <h3 className="font-display font-bold text-sm text-white line-clamp-1">
                            {bundle.name}
                          </h3>
                          <p className="text-xs text-white/75 mt-1 line-clamp-2">
                            {bundle.description}
                          </p>

                          <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
                            <p className="text-[11px] uppercase tracking-wider text-white/60 font-bold">
                              Isi Paket:
                            </p>
                            {(bundle.items || []).slice(0, 3).map((item, idx) => (
                              <div
                                key={idx}
                                className="text-xs text-white/85 flex items-center gap-1.5 truncate tabular-nums"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {item.qty}x {item.product_name} ({item.variant_name})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-white/10">
                          <div className="text-xs text-white/60 line-through tabular-nums">
                            {formatRupiah(bundle.normal_total_price)}
                          </div>
                          <div className="text-base font-display font-extrabold text-white flex items-baseline justify-between tabular-nums">
                            <span>{formatRupiah(bundle.bundle_price)}</span>
                            <Link
                              to="/offline-stores"
                              className="inline-flex items-center gap-1 text-xs uppercase tracking-wider font-bold text-orange-300 hover:underline"
                            >
                              <span>Cek di Cabang</span>
                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </Link>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
                </>
              )}

            {/* Toolbar Pengurutan & Tombol Filter Mobile */}
            <div className="fp-glass-card !p-3 !rounded-2xl mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="lg:hidden inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3.5 py-1.5 text-xs font-bold text-ink hover:border-accent transition-colors cursor-pointer"
                >
                  <SlidersHorizontal size={14} className="text-accent-strong" aria-hidden="true" />
                  <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
                </button>

                <div className="text-xs text-ink-secondary font-medium tabular-nums pl-1">
                  {total > 0 ? (
                    <>
                      Menampilkan{" "}
                      <strong className="font-extrabold text-ink">
                        {startIdx}–{endIdx}
                      </strong>{" "}
                      dari <strong className="font-extrabold text-ink">{total}</strong> produk
                    </>
                  ) : (
                    <span>Tidak ada produk ditemukan</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 ml-auto">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="catalog-sort" className="text-ink-secondary font-bold hidden sm:inline">
                    Urutkan:
                  </label>
                  <select
                    id="catalog-sort"
                    value={sortBy}
                    onChange={(e) => updateParams({ sort: e.target.value })}
                    className="rounded-full border border-ink/15 bg-white/80 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold text-ink cursor-pointer focus:outline-none focus:border-accent shadow-xs"
                  >
                    <option value="newest">Terbaru</option>
                    <option value="best_selling">Terlaris</option>
                    <option value="price_asc">Harga: Rendah ke Tinggi</option>
                    <option value="price_desc">Harga: Tinggi ke Rendah</option>
                  </select>
                </div>

                <div className="flex items-center rounded-full border border-ink/10 bg-white/70 p-0.5 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    aria-pressed={viewMode === "grid"}
                    aria-label="Tampilan Grid"
                    title="Tampilan Grid"
                    className={`rounded-full p-1.5 transition-all cursor-pointer ${
                      viewMode === "grid"
                        ? "bg-ink text-white shadow-xs"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <LayoutGrid size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    aria-pressed={viewMode === "list"}
                    aria-label="Tampilan Daftar"
                    title="Tampilan Daftar"
                    className={`rounded-full p-1.5 transition-all cursor-pointer ${
                      viewMode === "list"
                        ? "bg-ink text-white shadow-xs"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <List size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Baris Chip Filter Aktif */}
            {hasActiveFilters && (
              <div className="mb-6 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                  Filter Aktif:
                </span>
                {urlQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      updateParams({ q: null });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-ink hover:border-accent shadow-xs cursor-pointer"
                  >
                    <span>Cari: &ldquo;{urlQuery}&rdquo;</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {selectedCategory !== "all" && (
                  <button
                    type="button"
                    onClick={() => handleCategoryChange("all")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-ink hover:border-accent shadow-xs cursor-pointer"
                  >
                    <span>Kategori: {selectedCategory}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {selectedBrands.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => handleBrandToggle(b)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-ink hover:border-accent shadow-xs cursor-pointer"
                  >
                    <span>Merek: {b}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
                {availability !== "all" && (
                  <button
                    type="button"
                    onClick={() => handleAvailabilityChange(availability)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-ink hover:border-accent shadow-xs cursor-pointer"
                  >
                    <span>{availability === "in_stock" ? "Tersedia" : "Habis"}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {clearanceOnly && (
                  <button
                    type="button"
                    onClick={() => updateParams({ clearance: null })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-accent-strong hover:border-accent shadow-xs cursor-pointer"
                  >
                    <span>Promo Clearance</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                {(urlMinPrice || urlMaxPrice) && (
                  <button
                    type="button"
                    onClick={() => updateParams({ min_price: null, max_price: null })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/90 px-3 py-1 text-xs font-bold text-ink hover:border-accent shadow-xs cursor-pointer tabular-nums"
                  >
                    <span>
                      Harga: {urlMinPrice ? formatRupiah(urlMinPrice) : "Rp 0"} –{" "}
                      {urlMaxPrice ? formatRupiah(urlMaxPrice) : "Maks"}
                    </span>
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-bold text-accent-strong hover:underline ml-1 cursor-pointer"
                >
                  Hapus semua
                </button>
              </div>
            )}

            {/* DAFTAR PRODUK */}
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <Skeleton key={n} className="h-80 w-full rounded-3xl" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="fp-glass-card !p-10 sm:!p-12 text-center my-4 space-y-4">
                <Package size={44} className="mx-auto text-ink-secondary" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-bold text-ink">
                    Tidak Ada Gear yang Sesuai Filter
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-ink-secondary max-w-md mx-auto leading-relaxed">
                    Longgarkan kata kunci atau batas harga, atau pilih kategori populer di bawah ini.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="fp-btn-glass-primary !py-2.5 !px-5"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>Reset Semua Filter</span>
                  </button>
                  <Link
                    to="/offline-stores"
                    className="fp-btn-glass-secondary !py-2.5 !px-5"
                  >
                    <span>Lihat Lokasi Showroom</span>
                  </Link>
                </div>
                <div className="pt-4 border-t border-ink/10 flex flex-wrap items-center justify-center gap-2">
                  {categoryEntries.slice(0, 4).map((cat) => (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setSearchParams({ category: cat.name });
                      }}
                      className="rounded-full border border-ink/15 bg-white/80 px-3 py-1 text-xs font-semibold text-ink hover:border-accent hover:text-accent-strong transition-colors cursor-pointer"
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {products.map((p) => {
                  const stock = Number(p.remaining_quota ?? p.stock ?? 0);
                  const brandName = p.brand?.name || p.brand || p.organizer || "Focalpoint Pro";
                  const hasClearance = Boolean(p.has_clearance || p.is_clearance_active);
                  const clearanceDiscount = p.max_discount_percent || p.discount_percent || 0;
                  const originalPrice = p.min_price || p.price || 0;
                  const activeDisplayPrice =
                    hasClearance && p.effective_min_price
                      ? p.effective_min_price
                      : originalPrice;
                  const reviewCount = Number(p.review_count || 0);
                  const avgRating = p.avg_rating ? Number(p.avg_rating).toFixed(1) : null;

                  const stockStatusLabel =
                    stock <= 0 ? "Habis" : stock <= 3 ? "Stok terbatas" : "Tersedia";
                  const stockStatusTone =
                    stock <= 0
                      ? "text-ink-secondary"
                      : stock <= 3
                      ? "text-status-warning-text"
                      : "text-emerald-700";

                  return (
                    <Link
                      key={p.id}
                      to={`/products/${p.id}`}
                      className="group fp-glass-card !p-4 sm:!p-5 flex flex-col sm:flex-row gap-5 items-center cursor-pointer"
                    >
                      <div className="h-28 w-28 aspect-square shrink-0 fp-glass-stage p-2 flex items-center justify-center overflow-hidden">
                        <ProductImage
                          src={p.image_url}
                          alt={`Foto ${p.name} oleh ${brandName}`}
                          category={p.category || p.instrument_type}
                          brand={brandName}
                          className="h-full w-full rounded-lg"
                          imgClassName="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                          iconSize={32}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-accent-strong">
                            {brandName}
                          </span>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                            • {p.instrument_type || p.category || "Cinema Gear"}
                          </span>
                          {hasClearance && clearanceDiscount > 0 && (
                            <span className="rounded-full bg-accent text-white px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                              Diskon -{clearanceDiscount}%
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-ink mt-1 truncate group-hover:text-accent-strong transition-colors">
                          {p.name}
                        </h3>
                        {avgRating && reviewCount > 0 && (
                          <div className="flex items-center gap-1.5 mt-1 text-xs">
                            <span className="text-accent-strong font-bold" aria-hidden="true">
                              ★
                            </span>
                            <span className="tabular-nums font-bold text-ink">{avgRating}</span>
                            <span className="tabular-nums text-xs text-ink-secondary">
                              ({reviewCount} ulasan)
                            </span>
                          </div>
                        )}
                        <p className="text-xs text-ink-secondary line-clamp-2 mt-1 leading-relaxed">
                          {p.description ||
                            "Peralatan kamera dan produksi bergaransi resmi merek di Focalpoint.pro."}
                        </p>
                      </div>

                      <div className="sm:text-right shrink-0 w-full sm:w-auto border-t sm:border-t-0 border-ink/10 pt-3 sm:pt-0 flex sm:block items-center justify-between">
                        {hasClearance && activeDisplayPrice < originalPrice ? (
                          <div>
                            <span className="block text-xs text-ink-secondary line-through tabular-nums">
                              {formatRupiah(originalPrice)}
                            </span>
                            <p className="font-display text-base font-extrabold text-accent-strong tabular-nums">
                              {formatRupiah(activeDisplayPrice)}
                            </p>
                          </div>
                        ) : (
                          <p className="font-display text-base font-extrabold text-ink tabular-nums">
                            {formatRupiah(originalPrice)}
                          </p>
                        )}
                        <p className={`mt-1 text-xs font-bold ${stockStatusTone}`}>
                          {stockStatusLabel}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* PAGINASI */}
            {!loading && totalPages > 1 && (
              <nav
                aria-label="Paginasi katalog produk"
                className="mt-8 flex flex-wrap items-center justify-between gap-4 fp-glass-card !p-3.5 !rounded-2xl"
              >
                <p className="text-xs text-ink-secondary tabular-nums pl-1">
                  Halaman <strong className="text-ink">{currentPage}</strong> dari{" "}
                  <strong className="text-ink">{totalPages}</strong> ({total} produk)
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => handlePageChange(currentPage - 1)}
                    className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-bold text-ink hover:border-accent disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    <span>Sebelumnya</span>
                  </button>

                  {pageNumbers.map((num, idx) =>
                    num === "..." ? (
                      <span key={`ellipsis-${idx}`} className="px-2 text-xs text-ink-secondary">
                        …
                      </span>
                    ) : (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handlePageChange(num)}
                        aria-current={num === currentPage ? "page" : undefined}
                        className={`h-8 min-w-8 rounded-full px-2.5 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          num === currentPage
                            ? "bg-ink text-white shadow-xs"
                            : "bg-white border border-ink/15 text-ink hover:border-accent"
                        }`}
                      >
                        {num}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => handlePageChange(currentPage + 1)}
                    className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-bold text-ink hover:border-accent disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>Selanjutnya</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}

            {/* Paket Rig di bawah grid produk untuk mobile (< 768px) */}
            {bundles.length > 0 &&
              selectedCategory === "all" &&
              !urlQuery &&
              !clearanceOnly &&
              currentPage === 1 && (
                <section
                  id="catalog-bundles-mobile"
                  aria-label="Daftar Paket Rig Siap Pakai Mobile"
                  className="md:hidden mt-8 fp-dark-glass-section !rounded-2xl p-5 border border-white/10 scroll-mt-20"
                >
                  <div className="mb-4 pb-3 border-b border-white/10">
                    <h2 className="text-base font-display font-extrabold text-white tracking-tight">
                      Paket Rig Siap Pakai Focalpoint.pro
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {bundles.map((bundle) => (
                      <article
                        key={bundle.id}
                        className="fp-glass-card-dark p-4 flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-bold text-orange-300 uppercase tracking-wider">
                              {bundle.bundle_code}
                            </span>
                            {bundle.savings_amount > 0 && (
                              <span className="bg-accent text-white text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums">
                                Hemat {formatRupiah(bundle.savings_amount)}
                              </span>
                            )}
                          </div>
                          <h3 className="font-display font-bold text-sm text-white">
                            {bundle.name}
                          </h3>
                          <p className="text-xs text-white/75 mt-1 line-clamp-2">
                            {bundle.description}
                          </p>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-baseline justify-between tabular-nums">
                          <span className="text-sm font-display font-extrabold text-white">
                            {formatRupiah(bundle.bundle_price)}
                          </span>
                          <Link
                            to="/offline-stores"
                            className="inline-flex items-center gap-1 text-xs font-bold text-orange-300 hover:underline"
                          >
                            <span>Cek di Cabang</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
          </div>
        </div>
      </div>

      {/* Drawer Filter Mobile (< lg) */}
      <Drawer
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        title="Filter Katalog"
        subtitle={`${total} produk tersedia`}
        footer={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={resetAllFilters}
              className="rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-bold text-ink hover:border-accent cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="fp-btn-glass-primary flex-1 !py-2.5 !text-xs"
            >
              Tampilkan {total} produk
            </button>
          </div>
        }
      >
        {renderFilterBody()}
      </Drawer>
    </div>
  );
}
