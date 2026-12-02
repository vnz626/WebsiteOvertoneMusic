import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../../../auth/AuthContext";
import { normalizeRole } from "../../../components/layout/internalNav";
import PageHeader from "../../../components/ui/PageHeader";

export const MIS_PERIOD_OPTIONS = [
  { key: "7d", label: "7 hari" },
  { key: "30d", label: "30 hari" },
  { key: "this_month", label: "Bulan ini" },
  { key: "last_month", label: "Bulan lalu" },
];

export const MIS_VALID_PERIODS = new Set(MIS_PERIOD_OPTIONS.map((p) => p.key));

export const MIS_CHART_COLORS = {
  navy: "#0F1B2D",
  navyMuted: "#56657C",
  navySoft: "#A9B6C7",
  orange: "#C94F1D",
  orangeBright: "#E8622C",
  grid: "#DDE4EE",
};

const MIS_TABS = [
  { key: "summary", label: "Ringkasan", suffix: "", roles: ["manager", "super_admin", "finance"] },
  { key: "tps", label: "Penjualan (TPS)", suffix: "/tps", roles: ["manager", "super_admin", "finance"] },
  { key: "oas", label: "Operasional (OAS)", suffix: "/oas", roles: ["manager", "super_admin"] },
  { key: "kms", label: "Pengetahuan (KMS)", suffix: "/kms", roles: ["manager", "super_admin"] },
  { key: "dss", label: "Keputusan (DSS)", suffix: "/dss", roles: ["manager", "super_admin"] },
  { key: "es", label: "Pakar (ES)", suffix: "/es", roles: ["manager", "super_admin"] },
];

export function useMisPeriod() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname } = useLocation();
  const raw = (searchParams.get("period") || "this_month").trim().toLowerCase();
  const period = MIS_VALID_PERIODS.has(raw) ? raw : "this_month";
  const basePath = pathname.startsWith("/admin/mis") ? "/admin/mis" : "/manager/mis";

  const setPeriod = (nextKey) => {
    if (!MIS_VALID_PERIODS.has(nextKey)) return;
    const next = new URLSearchParams(searchParams);
    next.set("period", nextKey);
    setSearchParams(next, { replace: true });
  };

  return { period, setPeriod, basePath };
}

export function misTabUrl(basePath, suffix, period) {
  return `${basePath}${suffix}?period=${encodeURIComponent(period || "this_month")}`;
}

export default function MisShell({
  title,
  description,
  activeTab,
  action,
  onRefresh,
  loading = false,
  children,
}) {
  const { role } = useAuth();
  const normRole = normalizeRole(role);
  const { period, setPeriod, basePath } = useMisPeriod();

  const visibleTabs = MIS_TABS.filter((tab) => tab.roles.includes(normRole));

  const periodControl = (
    <div
      className="inline-flex flex-wrap items-center rounded-sm border border-line bg-surface p-0.5"
      role="group"
      aria-label="Filter periode MIS"
    >
      {MIS_PERIOD_OPTIONS.map((opt) => {
        const selected = period === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={selected}
            onClick={() => setPeriod(opt.key)}
            className={`rounded-xs px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              selected ? "bg-ink text-surface" : "text-ink-secondary hover:text-ink"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5 pb-6 text-ink min-w-0">
      <PageHeader
        title={title}
        description={description}
        secondaryActions={periodControl}
        action={action}
        onRefresh={onRefresh}
        loading={loading}
      />

      <nav
        aria-label="Submenu MIS lintas subsistem"
        className="border-b border-line overflow-x-auto"
      >
        <div className="flex items-center gap-1 min-w-max">
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                to={misTabUrl(basePath, tab.suffix, period)}
                aria-current={isActive ? "page" : undefined}
                className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? "border-accent text-ink"
                    : "border-transparent text-ink-secondary hover:text-ink hover:border-line-strong"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {children}
    </div>
  );
}
