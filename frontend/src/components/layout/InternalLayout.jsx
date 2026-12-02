import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate, Outlet } from "react-router-dom";
import { Menu, X, Store, LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { getMenuForRole, getNavItemForPath, getSubsystemForPath, normalizeRole } from "./internalNav";
import InternalNavGroups from "./InternalNavGroups";
import useApprovalCount from "../../pages/oas/useApprovalCount";
import { useAuth } from "../../auth/AuthContext";
import NotificationBell from "./NotificationBell";
import StaffAttendanceGate from "../../pages/store/StaffAttendanceGate";
import api from "../../api";
import toast from "react-hot-toast";
import { useConfirm } from "../ui/ConfirmDialog";
import useDocumentTitle from "../../hooks/useDocumentTitle";
import { formatWibTime } from "../../utils/format";

const DESKTOP_SIDEBAR_KEY = "fp.sidebar.desktopCollapsed";

function readDesktopCollapsed() {
  try {
    return window.localStorage.getItem(DESKTOP_SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

// Nama halaman diambil dari registry menu (internalNav.js); daftar ini hanya untuk halaman di luar menu.
function getPageName(pathname, search) {
  if (pathname.startsWith("/admin/kms") && search.includes("compliance")) return "Matriks Kepatuhan SOP Staf";
  const item = getNavItemForPath(pathname, search);
  if (item) return item.label;
  if (pathname.startsWith("/admin/mis") || pathname.startsWith("/manager/mis")) return "Dashboard MIS";
  if (pathname.startsWith("/finance/laporan") || pathname.startsWith("/finance/pnl")) return "Laporan Laba Rugi";
  if (pathname.startsWith("/store/catalog")) return "Stok Cabang";
  if (pathname.startsWith("/admin/users")) return "Manajemen Akun Staf & Pelanggan";
  return "Ruang Kerja Internal";
}

export default function InternalLayout({ children }) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(readDesktopCollapsed);
  const [activeShift, setActiveShift] = useState(null);
  const [shiftLoading, setShiftLoading] = useState(true);
  const [branches, setBranches] = useState([]);
  const [savingShift, setSavingShift] = useState(false);

  const { user, role, logout } = useAuth();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();
  const approvalCount = useApprovalCount(role, location.pathname);
  const navBadges = { "/oas/persetujuan": approvalCount };

  const currentPageTitle = getPageName(location.pathname, location.search);
  useDocumentTitle(`${currentPageTitle} · Ruang Kerja`, null, { raw: true });

  function loadCurrentShift() {
    setShiftLoading(true);
    api
      .get("/store/shift")
      .then((res) => {
        setActiveShift(res.data?.data || null);
      })
      .catch(() => setActiveShift(null))
      .finally(() => setShiftLoading(false));
  }

  useEffect(() => {
    if (normalizeRole(role) !== "store_staff") {
      setActiveShift(null);
      setShiftLoading(false);
      return;
    }
    loadCurrentShift();
    api
      .get("/products/venues")
      .then((res) => {
        const brs = (res.data?.data || res.data?.venues || []).filter(
          (b) => b.branch_type !== "warehouse"
        );
        setBranches(brs);
      })
      .catch(() => {});
  }, [user, role]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setIsDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    document.body.style.overflow = isDrawerOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isDrawerOpen]);

  function toggleDesktopSidebar() {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(DESKTOP_SIDEBAR_KEY, next ? "1" : "0");
      } catch {
        /* localStorage tidak tersedia */
      }
      return next;
    });
  }

  function handleLogout() {
    setIsDrawerOpen(false);
    logout();
    navigate("/internal/portal");
  }

  async function handleClockOut() {
    const ok = await confirm({
      title: "Konfirmasi Check-out",
      message: "Apakah Anda yakin ingin mengakhiri shift aktif hari ini?",
      confirmText: "Ya, Check-out",
      isDanger: true,
    });
    if (!ok) return;

    setSavingShift(true);
    api
      .post("/store/shift/check-out")
      .then(() => {
        setActiveShift(null);
        window.dispatchEvent(new Event("fp:shift-changed"));
        setIsDrawerOpen(false);
        toast.success("Check-out berhasil dicatat.");
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Gagal mencatat check-out.");
      })
      .finally(() => setSavingShift(false));
  }

  const staffRole = role || "super_admin";
  const isStoreStaff = normalizeRole(staffRole) === "store_staff";
  const showAttendanceBanner = isStoreStaff && !shiftLoading && !activeShift;

  const menuGroups = getMenuForRole(staffRole);
  const pageName = getPageName(location.pathname, location.search);
  const subsystem = getSubsystemForPath(location.pathname, location.search);
  const displayName = user?.name || user?.username || "Staf Focalpoint.pro";

  const checkInTimeText = activeShift?.clock_in_at
    ? formatWibTime(activeShift.clock_in_at)
    : null;

  const sidebarFooter = (compact = false) => (
    <div className="border-t border-line bg-surface-muted/60 p-3 space-y-2.5">
      <Link
        to="/"
        onClick={() => setIsDrawerOpen(false)}
        title={compact ? "Buka Etalase Focalpoint.pro" : undefined}
        aria-label="Buka Etalase Focalpoint.pro"
        className={`flex items-center rounded-md border border-line bg-surface text-xs font-bold text-ink hover:border-accent hover:text-accent transition-colors duration-fast ${
          compact ? "justify-center h-9 w-9 mx-auto" : "gap-2.5 px-3 py-2"
        }`}
      >
        <Store size={15} className="text-accent shrink-0" aria-hidden="true" />
        {!compact && <span>Buka Etalase Focalpoint.pro</span>}
      </Link>

      {!compact ? (
        <div className="rounded-md border border-line bg-surface p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 border border-accent/25 text-xs font-bold text-accent uppercase">
              {displayName.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink truncate">{displayName}</p>
              <p className="text-[10px] text-ink-muted truncate">
                {user?.email || `${user?.username || "staff"}@focalpoint.pro`}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div
          title={`${displayName} (${staffRole.replace(/_/g, " ")})`}
          className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 border border-accent/25 text-xs font-bold text-accent uppercase"
        >
          {displayName.charAt(0)}
        </div>
      )}

      <button
        type="button"
        onClick={handleLogout}
        title={compact ? "Keluar Ruang Kerja" : undefined}
        aria-label="Keluar Ruang Kerja"
        className={`flex items-center justify-center rounded-sm border border-status-danger-border bg-status-danger-bg text-xs font-bold text-status-danger-text hover:opacity-90 transition-opacity duration-fast ${
          compact ? "h-9 w-9 mx-auto" : "w-full gap-2 py-2.5"
        }`}
      >
        <LogOut size={14} aria-hidden="true" />
        {!compact && <span>Keluar Ruang Kerja</span>}
      </button>
    </div>
  );

  return (
    <div className="internal-shell min-h-screen text-ink font-sans antialiased flex">
      {/* Sidebar Permanen Desktop (>= 1024px) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 bg-surface border-r border-line-strong transition-[width] duration-normal ${
          desktopCollapsed ? "w-16" : "w-[272px]"
        }`}
        aria-label="Sidebar ruang kerja internal"
      >
        <div
          className={`flex h-14 items-center border-b border-line bg-surface-muted/60 ${
            desktopCollapsed ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          {!desktopCollapsed && (
            <Link to="/" className="font-display text-[13px] font-extrabold tracking-tight text-ink">
              FOCALPOINT<span className="text-accent">.PRO</span>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleDesktopSidebar}
            aria-label={desktopCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            title={desktopCollapsed ? "Perluas sidebar" : "Ciutkan sidebar (mode ikon)"}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary hover:border-accent hover:text-ink transition-colors duration-fast"
          >
            {desktopCollapsed ? (
              <PanelLeftOpen size={15} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} aria-hidden="true" />
            )}
          </button>
        </div>

        <div className={`flex-1 overflow-y-auto space-y-4 ${desktopCollapsed ? "px-2 py-4" : "px-3.5 py-4"}`}>
          {isStoreStaff && !desktopCollapsed && (
            <div className="rounded-md border border-line bg-surface-muted p-3 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Presensi Hari Ini
                </span>
                {activeShift && (
                  <button
                    type="button"
                    onClick={handleClockOut}
                    disabled={savingShift}
                    className="text-[11px] font-bold text-status-danger-text hover:underline"
                  >
                    Check-out
                  </button>
                )}
              </div>
              {activeShift ? (
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-status-success-text shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">
                      {activeShift.branch_name || "Showroom"}
                    </p>
                    {checkInTimeText && (
                      <p className="text-[10px] text-ink-secondary tabular-nums">
                        Check-in {checkInTimeText}
                      </p>
                    )}
                    {activeShift.responsible_name && (
                      <p className="text-[10px] text-ink-secondary truncate">
                        PJ: {activeShift.responsible_name}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-ink-secondary text-[11px]">
                  Belum check-in — gunakan banner di atas halaman.
                </p>
              )}
            </div>
          )}

          <InternalNavGroups
            groups={menuGroups}
            location={location}
            compact={desktopCollapsed}
            badges={navBadges}
          />
        </div>

        {sidebarFooter(desktopCollapsed)}
      </aside>

      {/* Kolom Kanan: Topbar + Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 1. Frosted Glass Top Bar */}
        <header className="internal-topbar sticky top-0 z-40 h-14 w-full">
          <div className="flex h-full w-full items-center justify-between px-4 sm:px-6">
            {/* Kiri: Tombol Hamburger (hanya < 1024px) & Brand Breadcrumb */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                aria-expanded={isDrawerOpen}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface text-ink hover:border-accent hover:text-accent hover:bg-surface-muted transition-colors duration-fast lg:hidden"
                aria-label="Buka menu navigasi internal"
              >
                <Menu size={18} aria-hidden="true" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <Link to="/" className="flex items-center gap-1.5 group lg:hidden">
                  <span className="font-display text-sm font-extrabold tracking-tight text-ink group-hover:text-accent transition-colors">
                    FOCALPOINT<span className="text-accent">.PRO</span>
                  </span>
                </Link>
                {subsystem && (
                  <>
                    <span className="text-line-strong lg:hidden" aria-hidden="true">/</span>
                    <abbr
                      title={subsystem.name}
                      className="rounded-sm border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-ink no-underline shrink-0"
                    >
                      {subsystem.code}
                    </abbr>
                  </>
                )}
                <span className="text-line-strong hidden sm:inline" aria-hidden="true">/</span>
                <span className="text-ink font-semibold text-xs truncate hidden sm:inline">
                  {pageName}
                </span>
              </div>
            </div>

            {/* Kanan: Cabang & Jam Check-in + Check-out, Lonceng Notifikasi, Info Staf */}
            <div className="flex shrink-0 items-center gap-3">
              {activeShift && isStoreStaff && (
                <div className="hidden md:flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-status-success-border bg-status-success-bg px-3 py-1 text-[11px] font-bold text-status-success-text tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />
                    <span>
                      {activeShift.branch_name || "Showroom"}
                      {checkInTimeText ? ` · Masuk ${checkInTimeText}` : ""}
                      {activeShift.responsible_name ? ` · PJ ${activeShift.responsible_name}` : ""}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={handleClockOut}
                    disabled={savingShift}
                    className="px-2.5 py-1 text-[11px] font-bold text-status-danger-text bg-status-danger-bg hover:opacity-90 border border-status-danger-border rounded-full transition-opacity duration-fast"
                  >
                    Check-out
                  </button>
                </div>
              )}

              <NotificationBell />
              <div className="flex items-center gap-2">
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-bold text-ink leading-tight">{displayName}</p>
                  <p className="text-[10px] text-ink-muted uppercase tracking-wider">
                    {staffRole.replace(/_/g, " ")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* 2. Slide-Over Hamburger Drawer (khusus < 1024px) */}
        {isDrawerOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs transition-opacity duration-normal lg:hidden"
            onClick={() => setIsDrawerOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-[310px] flex-col justify-between bg-surface border-r border-line-strong shadow-xl transition-transform duration-normal lg:hidden ${
            isDrawerOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
          }`}
          aria-label="Navigasi ruang kerja internal"
        >
          <div className="flex h-14 items-center justify-between border-b border-line bg-surface-muted/60 px-5">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-line text-ink-secondary hover:bg-surface hover:text-ink transition-colors duration-fast"
              aria-label="Tutup menu navigasi"
            >
              <X size={17} aria-hidden="true" />
            </button>
            <div className="flex flex-col text-right">
              <span className="font-display text-[13px] font-extrabold tracking-tight text-ink">
                FOCALPOINT<span className="text-accent">.PRO</span>
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
            {isStoreStaff && (
              <div className="rounded-md border border-line bg-surface-muted p-3 text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Presensi Hari Ini
                  </span>
                  {activeShift && (
                    <button
                      type="button"
                      onClick={handleClockOut}
                      disabled={savingShift}
                      className="text-[11px] font-bold text-status-danger-text hover:underline"
                    >
                      Check-out
                    </button>
                  )}
                </div>
                {activeShift ? (
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-status-success-text shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-bold text-ink truncate">
                        {activeShift.branch_name || "Showroom"}
                      </p>
                      {checkInTimeText && (
                        <p className="text-[10px] text-ink-secondary tabular-nums">
                          Check-in {checkInTimeText}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-ink-secondary text-[11px]">
                    Belum check-in — gunakan banner di atas halaman.
                  </p>
                )}
              </div>
            )}

            <InternalNavGroups
              groups={menuGroups}
              location={location}
              onNavigate={() => setIsDrawerOpen(false)}
              badges={navBadges}
            />
          </div>

          {sidebarFooter(false)}
        </aside>

        {/* Area Konten Utama */}
        <main className="internal-main flex-1 w-full min-w-0">
          {showAttendanceBanner && (
            <StaffAttendanceGate
              branches={branches}
              onShiftStarted={(newShift) => {
                setActiveShift(newShift);
                window.dispatchEvent(new Event("fp:shift-changed"));
              }}
            />
          )}
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 md:py-8 lg:px-8">
            {children ?? <Outlet />}
          </div>
        </main>
      </div>
    </div>
  );
}
