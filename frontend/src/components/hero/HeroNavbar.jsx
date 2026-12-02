import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Menu,
  X,
  User,
  Package,
  Bookmark,
  LogOut,
  Bell,
  LayoutDashboard,
  Search,
  ShoppingCart,
  ChevronDown,
} from "lucide-react";
import { useAuth, homeForRole } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import ProfileModal from "../profile/ProfileModal";
import SearchCombobox from "./SearchCombobox";
import "./hero.css";

const PRODUCT_CATEGORIES = [
  { label: "Kamera Sinema & Mirrorless", value: "Cinema & Mirrorless Cameras" },
  { label: "Lensa Prime & Sinema", value: "Cinema & Prime Lenses" },
  { label: "Gimbal & Stabilizer", value: "Gimbals & Camera Stabilizers" },
  { label: "Pencahayaan Studio & Sinema", value: "Studio & Cinema Lighting" },
  { label: "Audio Wireless & Broadcast", value: "Wireless & Broadcast Audio" },
  { label: "Monitor & Perekam Lapangan", value: "Monitors & Field Recorders" },
];

const NAV_LINKS = [
  { to: "/offline-stores", label: "Showroom", match: (p) => p.startsWith("/offline-store") },
  { to: "/track", label: "Lacak Pesanan", match: (p) => p.startsWith("/track") },
  { to: "/help", label: "Bantuan", match: (p) => p.startsWith("/help") },
];

const INTERNAL_ROLES = [
  "super_admin",
  "admin",
  "manager",
  "finance",
  "warehouse_staff",
  "warehouse",
  "store_staff",
  "promoter",
  "staff",
  "executive",
];

/**
 * Header navigasi publik Focalpoint.pro.
 * Menampilkan kotak pencarian di semua halaman publik (di beranda tampil setelah melewati hero).
 */
export default function HeroNavbar({ solid = false }) {
  const { isAuthenticated, user, role, logout } = useAuth();
  const { count: cartCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [scrolled, setScrolled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileCatOpen, setMobileCatOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const categoryMenuRef = useRef(null);
  const userMenuRef = useRef(null);
  const mobilePanelRef = useRef(null);
  const burgerBtnRef = useRef(null);

  // Sinkronkan input pencarian dengan ?q= jika sedang di halaman katalog
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setSearchQuery(params.get("q") || "");
  }, [location.search]);

  // Tutup drawer & dropdown setiap kali route berubah
  useEffect(() => {
    setMobileOpen(false);
    setMobileCatOpen(false);
    setMobileSearchOpen(false);
    setCategoryOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 360);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    function handleClickOutside(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(event.target)) {
        setCategoryOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
        setCategoryOpen(false);
        if (mobileOpen) {
          setMobileOpen(false);
          burgerBtnRef.current?.focus();
        }
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  // Focus trap untuk mobile drawer
  useEffect(() => {
    if (!mobileOpen) return;
    const panel = mobilePanelRef.current;
    if (!panel) return;

    const getFocusable = () =>
      Array.from(
        panel.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

    const firstEl = getFocusable()[0];
    const focusTimer = setTimeout(() => firstEl?.focus(), 20);

    function trapTab(e) {
      if (e.key !== "Tab") return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", trapTab);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", trapTab);
    };
  }, [mobileOpen]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    setMobileOpen(false);
    if (trimmed) {
      navigate(`/products?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/products");
    }
  }

  function handleLogout() {
    setUserMenuOpen(false);
    setMobileOpen(false);
    logout();
    navigate("/login");
  }

  const displayName = user?.name || user?.username || "Akun Saya";
  const isInternalStaff = INTERNAL_ROLES.includes(role);
  const showNavbarSearch = solid || scrolled;

  const openMobileSearch = () => {
    setMobileOpen(false);
    if (location.pathname === "/products") {
      const catInput = document.getElementById("catalog-search-input");
      if (catInput) {
        catInput.scrollIntoView({ behavior: "smooth", block: "center" });
        window.setTimeout(() => catInput.focus(), 180);
        return;
      }
    }
    setMobileSearchOpen(true);
  };

  return (
    <>
      <header
        className={`hero__nav ${scrolled || solid ? "hero__nav--scrolled" : ""}`}
        role="banner"
      >
        {/* Kiri: Logo */}
        <div className="hero__nav-left shrink-0">
          <Link
            to="/"
            className="hero__logo-link flex flex-col leading-none select-none"
            aria-label="Beranda Focalpoint Pro"
          >
            <span className="font-display text-[21px] sm:text-[22px] font-bold tracking-[-0.035em] text-white leading-none">
              Focalpoint<span className="text-accent-strong font-extrabold">.pro</span>
            </span>
          </Link>
        </div>

        {/* Tengah: Pencarian + Menu Kategori, Showroom, Lacak Pesanan, Bantuan */}
        <div className="hero__nav-center">
          {showNavbarSearch && (
            <SearchCombobox variant="navbar" initialQuery={searchQuery} />
          )}

          <nav className="hero__nav-menu glass" aria-label="Navigasi utama">
            <div className="relative" ref={categoryMenuRef}>
              <button
                type="button"
                onClick={() => setCategoryOpen((prev) => !prev)}
                aria-expanded={categoryOpen}
                aria-haspopup="menu"
                className={`hero__nav-link inline-flex items-center gap-1 ${
                  location.pathname.startsWith("/products") ? "hero__nav-link--active" : ""
                }`}
              >
                <span>Kategori</span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>

              {categoryOpen && (
                <div
                  role="menu"
                  className="absolute left-0 mt-2 w-64 rounded-xl border border-white/20 bg-[#0E1116]/95 backdrop-blur-xl py-2 shadow-2xl text-white z-50"
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <Link
                      key={cat.value}
                      to={`/products?category=${encodeURIComponent(cat.value)}`}
                      role="menuitem"
                      onClick={() => setCategoryOpen(false)}
                      className="block px-4 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      {cat.label}
                    </Link>
                  ))}
                  <div className="mt-1 border-t border-white/10 pt-1">
                    <Link
                      to="/products"
                      role="menuitem"
                      onClick={() => setCategoryOpen(false)}
                      className="block px-4 py-2 text-xs font-bold text-accent-strong hover:bg-white/10 transition-colors"
                    >
                      Semua Produk →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {NAV_LINKS.map((item) => {
              const active = item.match(location.pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`hero__nav-link ${active ? "hero__nav-link--active" : ""}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Kanan: Masuk / Akun + Mobile Burger */}
        <div className="hero__nav-right shrink-0">
          <Link
            to="/cart"
            className="nav-login"
            aria-label={cartCount > 0 ? `Keranjang, ${cartCount} item` : "Keranjang"}
            title="Keranjang"
          >
            <ShoppingCart size={15} aria-hidden="true" />
            {cartCount > 0 && <span className="tabular-nums">{cartCount}</span>}
          </Link>

          {isAuthenticated && isInternalStaff && (
            <Link
              to={homeForRole(role)}
              className="nav-login"
              title="Ruang Kerja Staf"
            >
              <LayoutDashboard size={14} aria-hidden="true" />
              <span>Workspace</span>
            </Link>
          )}

          {isAuthenticated ? (
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className="nav-login"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                title={displayName}
              >
                <User size={14} aria-hidden="true" />
                <span>{displayName.split(" ")[0]}</span>
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-white/25 bg-[#0E1116]/95 backdrop-blur-xl py-2 shadow-2xl text-white z-50"
                >
                  <div className="px-4 py-2.5 border-b border-white/10">
                    <p className="text-xs font-bold text-white truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-white/60 truncate">
                      {user?.email || "Pelanggan Focalpoint"}
                    </p>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setProfileModalOpen(true);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors text-left"
                    >
                      <User size={14} className="text-accent-strong shrink-0" />
                      <span>Profil Saya</span>
                    </button>

                    <Link
                      to="/orders"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      <Package size={14} className="text-accent-strong shrink-0" />
                      <span>Pesanan Saya</span>
                    </Link>

                    <Link
                      to="/wishlist"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      <Bookmark size={14} className="text-accent-strong shrink-0" />
                      <span>Wishlist</span>
                    </Link>

                    <Link
                      to="/notifications"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      <Bell size={14} className="text-accent-strong shrink-0" />
                      <span>Notifikasi</span>
                    </Link>

                    {isInternalStaff && (
                      <Link
                        to={homeForRole(role)}
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-[#F59E0B] hover:bg-white/10 transition-colors"
                      >
                        <LayoutDashboard size={14} className="shrink-0" />
                        <span>Ruang Kerja Staf</span>
                      </Link>
                    )}
                  </div>

                  <div className="border-t border-white/10 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/15 transition-colors text-left"
                    >
                      <LogOut size={14} className="shrink-0" />
                      <span>Keluar Akun</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="nav-login">
              Masuk
            </Link>
          )}

          <button
            type="button"
            onClick={openMobileSearch}
            className="hero__burger hero__mobile-search-btn"
            aria-label="Cari kamera, lensa, atau SKU"
          >
            <Search size={17} aria-hidden="true" />
          </button>

          <button
            ref={burgerBtnRef}
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="hero__burger"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
          >
            {mobileOpen ? (
              <X size={18} aria-hidden="true" />
            ) : (
              <Menu size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Drawer (< 1024px) */}
      {mobileOpen && (
        <nav
          ref={mobilePanelRef}
          className="hero__mobile-panel max-h-[82vh] overflow-y-auto"
          aria-label="Navigasi seluler Focalpoint"
        >
          {/* Pencarian mobile -> buka overlay pencarian fullscreen */}
          <button
            type="button"
            onClick={openMobileSearch}
            className="mb-2 flex w-full items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2.5 text-left text-sm text-white/75"
          >
            <Search size={15} className="text-white/75 shrink-0" aria-hidden="true" />
            <span>{searchQuery || "Cari kamera, lensa, SKU…"}</span>
          </button>

          {/* Kategori dropdown mobile */}
          <button
            type="button"
            onClick={() => setMobileCatOpen((p) => !p)}
            aria-expanded={mobileCatOpen}
            className="hero__mobile-link flex w-full items-center justify-between text-left"
          >
            <span>Kategori</span>
            <ChevronDown
              size={16}
              className={`transition-transform ${mobileCatOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>

          {mobileCatOpen && (
            <div className="mb-1 flex flex-col gap-0.5 pl-3 border-l border-white/15 ml-3">
              {PRODUCT_CATEGORIES.map((cat) => (
                <Link
                  key={cat.value}
                  to={`/products?category=${encodeURIComponent(cat.value)}`}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white"
                >
                  {cat.label}
                </Link>
              ))}
              <Link
                to="/products"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-accent-strong hover:bg-white/10"
              >
                Semua Produk
              </Link>
            </div>
          )}

          {NAV_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="hero__mobile-link"
            >
              {item.label}
            </Link>
          ))}

          <div className="my-1.5 border-t border-white/15" />

          {isAuthenticated ? (
            <>
              <div className="px-3.5 py-1.5">
                <p className="text-xs font-bold text-white truncate">{displayName}</p>
                <p className="text-[11px] text-white/60 truncate">
                  {user?.email || "Pelanggan Focalpoint"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setProfileModalOpen(true);
                }}
                className="hero__mobile-link flex items-center gap-2.5 text-left"
              >
                <User size={15} className="text-accent-strong shrink-0" aria-hidden="true" />
                <span>Profil Saya</span>
              </button>
              <Link
                to="/orders"
                onClick={() => setMobileOpen(false)}
                className="hero__mobile-link flex items-center gap-2.5"
              >
                <Package size={15} className="text-accent-strong shrink-0" aria-hidden="true" />
                <span>Pesanan Saya</span>
              </Link>
              <Link
                to="/wishlist"
                onClick={() => setMobileOpen(false)}
                className="hero__mobile-link flex items-center gap-2.5"
              >
                <Bookmark size={15} className="text-accent-strong shrink-0" aria-hidden="true" />
                <span>Wishlist</span>
              </Link>
              <Link
                to="/notifications"
                onClick={() => setMobileOpen(false)}
                className="hero__mobile-link flex items-center gap-2.5"
              >
                <Bell size={15} className="text-accent shrink-0" aria-hidden="true" />
                <span>Notifikasi</span>
              </Link>
              {isInternalStaff && (
                <Link
                  to={homeForRole(role)}
                  onClick={() => setMobileOpen(false)}
                  className="hero__mobile-link flex items-center gap-2.5 text-[#F59E0B]"
                >
                  <LayoutDashboard size={15} className="shrink-0" aria-hidden="true" />
                  <span>Ruang Kerja Staf</span>
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="hero__mobile-link flex items-center gap-2.5 text-left text-red-400 hover:bg-red-500/15"
              >
                <LogOut size={15} className="shrink-0" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </>
          ) : (
            <Link
              to="/login"
              onClick={() => setMobileOpen(false)}
              className="hero__mobile-link text-center bg-accent text-white"
            >
              Masuk Akun
            </Link>
          )}
        </nav>
      )}

      {mobileSearchOpen && (
        <SearchCombobox
          variant="mobile-overlay"
          initialQuery={searchQuery}
          onCloseOverlay={() => setMobileSearchOpen(false)}
        />
      )}

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
      />
    </>
  );
}
