/**
 * MIS Dashboard — Ringkasan omset, laba kotor, kanal penjualan, dan performa cabang.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowUpRight, Cpu, RotateCw } from "lucide-react";
import api from "../../api";
import { formatRupiah } from "../../utils/format";
import { formatChange, periodLabel } from "../executive/eisFormat";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";
import MisRevenueChart from "./components/MisRevenueChart";
import { misDashboardSummary, misRevenueTrend, misTriggerSync } from "./mis_api";

function recentMonths(count = 6) {
  const now = new Date();
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export default function MisDashboard() {
  const navigate = useNavigate();

  const [periodType, setPeriodType] = useState("monthly");
  const [selectedPeriod, setSelectedPeriod] = useState(() => recentMonths(1)[0]);
  const [syncing, setSyncing] = useState(false);

  const [summary, setSummary] = useState(null);
  const [managerSummary, setManagerSummary] = useState({});
  const [revenueTrend, setRevenueTrend] = useState([]);
  const [esAnalytics, setEsAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summaryPeriod = periodType === "monthly" ? selectedPeriod : "all";
      const [sumRes, trendRes, esRes, mgrRes] = await Promise.all([
        misDashboardSummary(summaryPeriod),
        misRevenueTrend(periodType, periodType === "daily" ? 14 : 6),
        api.get("/es/analytics").catch(() => null),
        api.get("/manager/summary").catch(() => ({ data: { data: {} } })),
      ]);
      setSummary(sumRes.data.data);
      setRevenueTrend(trendRes.data.data || []);
      setManagerSummary(mgrRes?.data?.data || {});
      if (esRes?.data?.success) {
        setEsAnalytics(esRes.data);
      }
    } catch {
      setError("Gagal memuat data MIS.");
      toast.error("Gagal memuat data MIS");
    } finally {
      setLoading(false);
    }
  }, [periodType, selectedPeriod]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await misTriggerSync();
      toast.success("Metrik MIS diperbarui");
      await fetchData();
    } catch {
      toast.error("Sinkronisasi gagal");
    } finally {
      setSyncing(false);
    }
  };

  const channelBreakdown = summary?.channel_breakdown || [];
  const revLen = revenueTrend.length;
  const lastRev =
    revLen >= 2
      ? Number(revenueTrend[revLen - 1]?.gross_revenue ?? revenueTrend[revLen - 1]?.gross_sales ?? 0)
      : 0;
  const prevRev =
    revLen >= 2
      ? Number(revenueTrend[revLen - 2]?.gross_revenue ?? revenueTrend[revLen - 2]?.gross_sales ?? 0)
      : 0;
  const revenueDeltaPct =
    revLen >= 2 && prevRev > 0
      ? Number((((lastRev - prevRev) / prevRev) * 100).toFixed(1))
      : revLen >= 2 && prevRev === 0 && lastRev > 0
      ? 100
      : null;
  const revenueDeltaFmt = formatChange(revenueDeltaPct, prevRev, lastRev);

  const branchPerformance = summary?.branch_performance || [];

  const branchColumns = [
    {
      key: "name",
      label: "Cabang",
      render: (b) => <span className="font-semibold text-ink">{b.name || b.short_name}</span>,
    },
    {
      key: "city",
      label: "Kota",
      render: (b) => <span className="text-ink-secondary">{b.city}</span>,
    },
    {
      key: "pos_revenue",
      label: "Kasir POS",
      align: "right",
      render: (b) => <span className="font-mono">{formatRupiah(b.pos_revenue || 0)}</span>,
    },
    {
      key: "pickup_revenue",
      label: "Click & Collect",
      align: "right",
      render: (b) => <span className="font-mono">{formatRupiah(b.pickup_revenue || 0)}</span>,
    },
    {
      key: "total_revenue",
      label: "Total Omset",
      align: "right",
      render: (b) => (
        <span className="font-mono font-semibold text-ink">
          {formatRupiah(b.total_revenue || 0)}
        </span>
      ),
    },
    {
      key: "total_orders",
      label: "Transaksi",
      align: "right",
      render: (b) => (
        <span className="font-mono text-ink-secondary">
          {b.total_orders || 0} ({b.total_units || 0} unit)
        </span>
      ),
    },
    {
      key: "margin",
      label: "Laba Kotor",
      align: "right",
      render: (b) => (
        <span className="font-mono font-semibold text-status-success-text">
          {formatRupiah(b.margin || 0)} ({b.margin_pct || 0}%)
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6 pb-6 text-ink">
      <PageHeader
        title="Dashboard MIS"
        description="Ringkasan omset, laba kotor, komposisi kanal, dan performa cabang."
        secondaryActions={
          <div className="flex flex-wrap items-center gap-2">
            {periodType === "monthly" && (
              <select
                aria-label="Pilih bulan laporan MIS"
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="rounded-sm border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink"
              >
                {recentMonths(6).map((m) => (
                  <option key={m} value={m}>
                    {periodLabel(m)}
                  </option>
                ))}
                <option value="all">Sepanjang waktu</option>
              </select>
            )}
            <div className="inline-flex rounded-sm border border-line bg-surface p-0.5" role="tablist" aria-label="Pilih periode">
              <button
                type="button"
                role="tab"
                aria-selected={periodType === "daily"}
                onClick={() => setPeriodType("daily")}
                className={`rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${
                  periodType === "daily" ? "bg-ink text-surface" : "text-ink-secondary hover:text-ink"
                }`}
              >
                Harian (14 Hari)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={periodType === "monthly"}
                onClick={() => setPeriodType("monthly")}
                className={`rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${
                  periodType === "monthly"
                    ? "bg-ink text-surface"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Bulanan
              </button>
            </div>
          </div>
        }
        action={
          <Button variant="primary" onClick={handleSync} loading={syncing}>
            <RotateCw size={14} aria-hidden="true" />
            <span>Sinkronkan</span>
          </Button>
        }
      />

      <ActionCardsStrip
        loading={loading}
        items={[
          {
            label: "PO menunggu persetujuan",
            count: managerSummary.pending_po_approvals ?? 0,
            to: "/manager/po",
          },
          {
            label: "SKU prioritas restock (DSS)",
            count: managerSummary.priority_restock_skus ?? 0,
            to: "/manager/dss",
          },
        ]}
      />

      {error && !loading && (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-4 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchData}>
            Coba lagi
          </Button>
        </div>
      )}

      {/* Maksimal 4 Kartu KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 tabular-nums">
        <div className="rounded-md border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-secondary">
              Total Omset{periodType === "monthly" ? ` (${selectedPeriod === "all" ? "Sepanjang waktu" : periodLabel(selectedPeriod)})` : ""}
            </span>
            {revenueDeltaPct !== null && (
              <span
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-ink-secondary"
                title={revenueDeltaFmt.title}
              >
                <ArrowUpRight size={13} aria-hidden="true" />
                {revenueDeltaFmt.isExtreme
                  ? revenueDeltaFmt.text
                  : revenueDeltaPct >= 0
                  ? `+${revenueDeltaPct}%`
                  : `${revenueDeltaPct}%`}
              </span>
            )}
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink">
            {loading ? "..." : formatRupiah(summary?.total_gross_revenue || 0)}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-secondary">Laba Kotor</span>
            <Badge tone="info">Margin {summary?.gross_margin_pct ?? 0}%</Badge>
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink">
            {loading ? "..." : formatRupiah(summary?.total_net_revenue || 0)}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Unit Terjual</span>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink">
            {loading
              ? "..."
              : `${(summary?.total_units_sold || 0).toLocaleString("id-ID")} unit`}
          </p>
        </div>

        <div className="rounded-md border border-line bg-surface p-4">
          <span className="text-xs font-semibold text-ink-secondary">Pesanan Lunas</span>
          <p className="mt-1.5 font-display text-2xl font-bold text-ink">
            {loading ? "..." : `${(summary?.total_orders || 0).toLocaleString("id-ID")} order`}
          </p>
        </div>
      </div>

      {/* 2 Grafik: Tren Omset & Laba Kotor + Komposisi Kanal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8">
          <MisRevenueChart data={revenueTrend} loading={loading} periodType={periodType} />
        </div>

        <div className="lg:col-span-4 rounded-md border border-line bg-surface p-5 flex flex-col justify-between tabular-nums">
          <div>
            <h2 className="font-display text-sm font-bold text-ink border-b border-line pb-3 mb-4">
              Komposisi Kanal
            </h2>
            <div className="space-y-4">
              {channelBreakdown.length === 0 ? (
                <p className="text-xs text-ink-muted">Belum ada data transaksi kanal.</p>
              ) : (
                channelBreakdown.map((ch) => {
                  const colorMap = {
                    in_store_pos: "bg-ink",
                    pickup: "bg-accent",
                    delivery: "bg-ink-muted",
                  };
                  return (
                    <div key={ch.key} className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">
                          {ch.short_name || ch.name}
                        </span>
                        <span className="font-mono font-semibold text-ink">
                          {ch.percentage}% ({formatRupiah(ch.revenue)})
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-xs border border-line bg-surface-muted">
                        <div
                          className={`h-full ${colorMap[ch.key] || "bg-accent"}`}
                          style={{ width: `${Math.max(ch.percentage, 4)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 1 Tabel Performa Cabang */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-ink">Performa Cabang</h2>
        <DataTable
          columns={branchColumns}
          rows={branchPerformance}
          rowKey={(b, idx) => b.branch_id ?? idx}
          loading={loading}
          pageSize={25}
        />
      </section>

      {/* Panel ES Ringkas */}
      <section className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-accent-subtle text-accent">
            <Cpu size={18} aria-hidden="true" />
          </div>
          <div className="text-xs">
            <p className="font-display text-sm font-bold text-ink">Gear Troubleshooter (ES)</p>
            {esAnalytics ? (
              <p className="text-ink-secondary tabular-nums">
                {esAnalytics.total_consultations} sesi · Rata-rata CF{" "}
                {esAnalytics.average_confidence_pct != null
                  ? `${esAnalytics.average_confidence_pct}%`
                  : "-"}{" "}
                · {esAnalytics.active_rules_count} aturan aktif
              </p>
            ) : (
              <p className="text-ink-muted">Statistik sesi Troubleshooter.</p>
            )}
          </div>
        </div>
        <Button variant="secondary" onClick={() => navigate("/troubleshoot")}>
          Buka Troubleshooter
        </Button>
      </section>
    </div>
  );
}
