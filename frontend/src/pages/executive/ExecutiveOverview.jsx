import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { RefreshCw, X } from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import Skeleton, { SkeletonGrid } from "../../components/ui/Skeleton";
import { errorMessage } from "../../utils/format";
import { getMeta, getOverview, getTrend, runEtl } from "./eis_api";
import { formatWib, formatKpiValue, periodLabel } from "./eisFormat";
import PeriodSelect from "./components/PeriodSelect";
import KpiScoreCard from "./components/KpiScoreCard";
import KpiTrendChart from "./components/KpiTrendChart";
import AlertItem from "./components/AlertItem";
import SyntheticNotice from "./components/SyntheticNotice";

const JOB_STATUS = { success: "berhasil", failed: "gagal", running: "sedang berjalan" };

export default function ExecutiveOverview() {
  const [searchParams, setSearchParams] = useSearchParams();
  const periodParam = searchParams.get("period") || "";
  const [meta, setMeta] = useState(null);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [trend, setTrend] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    return Promise.all([getMeta(), getOverview(periodParam)])
      .then(([m, o]) => {
        setMeta(m);
        setOverview(o);
      })
      .catch((err) => setError(errorMessage(err, "Gagal memuat ringkasan eksekutif")))
      .finally(() => setLoading(false));
  }, [periodParam]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!selected || !overview) {
      setTrend(null);
      return;
    }
    let active = true;
    setTrend(null);
    getTrend(selected, { months: 12, period: overview.period })
      .then((t) => active && setTrend(t))
      .catch((err) => active && toast.error(errorMessage(err, "Gagal memuat tren KPI")));
    return () => {
      active = false;
    };
  }, [selected, overview]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const res = await runEtl();
      toast.success(
        res.new_alerts > 0 ? `Data diperbarui: ${res.new_alerts} alert baru` : "Data diperbarui: tidak ada alert baru"
      );
      await load();
    } catch (err) {
      if (err?.response?.status === 409) toast.error("ETL sedang berjalan");
      else toast.error(errorMessage(err, "Refresh data gagal"));
    } finally {
      setRefreshing(false);
    }
  }

  const refreshButton = (
    <Button type="button" onClick={handleRefresh} loading={refreshing}>
      {!refreshing && <RefreshCw size={14} aria-hidden="true" />}
      <span>Refresh Data</span>
    </Button>
  );

  const openCount = overview ? Object.values(overview.alerts.open).reduce((a, b) => a + b, 0) : 0;

  return (
    <DashboardLayout
      title="Ringkasan Eksekutif"
      subtitle="Capaian KPI terhadap target, perubahan, dan pengecualian yang butuh perhatian."
      actions={
        <>
          <PeriodSelect
            periods={meta?.periods || []}
            value={periodParam || overview?.period}
            onChange={(p) => setSearchParams({ period: p })}
          />
          {refreshButton}
        </>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <SkeletonGrid count={6} />
        </div>
      ) : error ? (
        <EmptyState
          title="Gagal memuat data"
          description={error}
          action={
            <Button type="button" variant="secondary" onClick={load}>
              Coba lagi
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-secondary">
              <strong className="text-ink">{periodLabel(overview.period)}</strong>
              {overview.is_period_to_date &&
                (overview.days_elapsed > 0
                  ? ` · Periode berjalan: data lengkap s/d hari ke-${overview.days_elapsed} dari ${overview.days_total}. Target akumulatif dibandingkan secara prorata.`
                  : " · Periode berjalan: belum ada satu hari lengkap, jadi KPI akumulatif belum dibandingkan dengan target.")}
            </p>
            {overview.has_synthetic && <SyntheticNotice />}
          </div>

          {overview.reconciliation && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface px-4 py-2.5 text-xs text-ink-secondary tabular-nums">
              <span>
                <strong className="text-ink">Rekonsiliasi ({periodLabel(overview.period)}):</strong>{" "}
                Omset transaksi riil bulan ini:{" "}
                <strong className="text-ink">{formatKpiValue(overview.reconciliation.real_revenue, "IDR")}</strong>{" "}
                (sama dengan Laporan Laba Rugi). Data simulasi:{" "}
                <strong className="text-ink">{formatKpiValue(overview.reconciliation.synthetic_revenue, "IDR")}</strong>.
              </span>
              <Link to="/finance/dashboard" className="font-bold text-accent hover:underline shrink-0">
                Buka Laba Rugi →
              </Link>
            </div>
          )}

          {overview.kpis.length === 0 ? (
            <EmptyState title="Belum ada data KPI untuk periode ini" action={refreshButton} />
          ) : (
            <section aria-label="Scorecard KPI" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {overview.kpis.map((kpi) => (
                <KpiScoreCard
                  key={kpi.kpi_code}
                  kpi={kpi}
                  active={selected === kpi.kpi_code}
                  onSelect={() => setSelected((s) => (s === kpi.kpi_code ? null : kpi.kpi_code))}
                />
              ))}
            </section>
          )}

          {selected && (
            <section aria-live="polite" className="rounded-md border border-line bg-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-ink">
                  Tren 12 bulan: {trend?.kpi.kpi_name || overview.kpis.find((k) => k.kpi_code === selected)?.kpi_name}
                </h2>
                <div className="flex items-center gap-2">
                  {trend?.has_synthetic && <SyntheticNotice />}
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    aria-label="Tutup grafik tren"
                    className="rounded-sm p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
              {trend ? <KpiTrendChart points={trend.points} unit={trend.kpi.unit} /> : <Skeleton className="h-72 w-full" />}
            </section>
          )}

          <section className="rounded-md border border-line bg-surface p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-ink">Butuh Perhatian</h2>
                <p className="text-xs text-ink-muted tabular-nums">
                  {openCount} peringatan terbuka · {overview.alerts.open.critical || 0} kritis ·{" "}
                  {overview.alerts.open.warning || 0} peringatan · {overview.alerts.open.info || 0} info
                </p>
              </div>
              <Link to="/executive/alerts" className="text-xs font-bold text-accent hover:underline">
                Semua peringatan →
              </Link>
            </div>
            {overview.alerts.top.length === 0 ? (
              <p className="text-xs text-ink-muted">Tidak ada peringatan terbuka.</p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {overview.alerts.top.map((a) => (
                  <AlertItem key={a.id} alert={a} compact />
                ))}
              </div>
            )}
          </section>

          <footer className="border-t border-line pt-3 text-[11px] text-ink-muted">
            {overview.last_etl ? (
              <>
                Data terakhir diperbarui: {formatWib(overview.last_etl.finished_at)} · job {overview.last_etl.job_name}{" "}
                {JOB_STATUS[overview.last_etl.status] || overview.last_etl.status}
              </>
            ) : (
              "Belum ada riwayat ETL."
            )}
          </footer>
        </div>
      )}
    </DashboardLayout>
  );
}
