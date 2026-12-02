/**
 * MIS Penjualan (TPS) – Omset, laba kotor, kanal penjualan, performa cabang, dan produk.
 * Menggunakan konten MIS yang sudah ada dan terhubung ke filter periode bersama (?period=).
 */
import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Download, RotateCw } from "lucide-react";
import api from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { normalizeRole } from "../../components/layout/internalNav";
import { formatPercent, formatRupiah } from "../../utils/format";
import { downloadCsv } from "../../utils/csv";
import { periodLabel } from "../executive/eisFormat";
import ActionCardsStrip from "../../components/ui/ActionCardsStrip";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisProductReports from "./components/MisProductReports";
import MisRevenueChart from "./components/MisRevenueChart";
import MisShell, { useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem, misDashboardSummary, misRevenueTrend, misTriggerSync } from "./mis_api";

function monthStringOffset(offset = 0) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const CHANNEL_LABEL_MAP = {
  in_store_pos: "Kasir POS",
  pickup: "Click & Collect",
  delivery: "Pengiriman",
};

export default function MisDashboard() {
  const { role } = useAuth();
  const normRole = normalizeRole(role);
  const canManageOps = normRole === "manager" || normRole === "super_admin";
  const { period } = useMisPeriod();

  const [syncing, setSyncing] = useState(false);
  const [summary, setSummary] = useState(null);
  const [crossTps, setCrossTps] = useState(null);
  const [managerSummary, setManagerSummary] = useState({});
  const [revenueTrend, setRevenueTrend] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const isMonthlyFilter = period === "this_month" || period === "last_month";
  const targetMonth = period === "last_month" ? monthStringOffset(-1) : monthStringOffset(0);
  const trendPeriodType = isMonthlyFilter ? "monthly" : "daily";
  const trendLimit = period === "7d" ? 7 : period === "30d" ? 30 : 6;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summaryPeriod = isMonthlyFilter ? targetMonth : "all";
      const [sumRes, trendRes, crossRes, mgrRes] = await Promise.all([
        misDashboardSummary(summaryPeriod),
        misRevenueTrend(trendPeriodType, trendLimit),
        misCrossSubsystem("tps", period),
        canManageOps ? api.get("/manager/summary").catch(() => ({ data: { data: {} } })) : Promise.resolve({ data: { data: {} } }),
      ]);
      setSummary(sumRes.data.data);
      setRevenueTrend(trendRes.data.data || []);
      setCrossTps(crossRes.data?.data || null);
      setManagerSummary(mgrRes?.data?.data || {});
    } catch {
      setError("Gagal memuat data MIS Penjualan (TPS).");
      toast.error("Gagal memuat data MIS");
    } finally {
      setLoading(false);
    }
  }, [canManageOps, isMonthlyFilter, period, targetMonth, trendLimit, trendPeriodType]);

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

  // Untuk bulan ini / bulan lalu, pakai metrik snapshot bulanan eksisting tanpa mengubah rumus;
  // untuk 7d / 30d pakai agregasi rentang hari yang sama dari endpoint lintas subsistem.
  const activeSummary = !isMonthlyFilter && crossTps?.summary ? crossTps.summary : summary;
  const rawChannels =
    !isMonthlyFilter && crossTps?.channel_breakdown
      ? crossTps.channel_breakdown
      : summary?.channel_breakdown || [];
  const totalChanRev = rawChannels.reduce((acc, c) => acc + Number(c.revenue || 0), 0);
  const channelBreakdown = rawChannels.map((ch) => ({
    ...ch,
    short_name: ch.short_name || ch.name || CHANNEL_LABEL_MAP[ch.key] || ch.key,
    percentage:
      ch.percentage !== undefined
        ? ch.percentage
        : totalChanRev > 0
          ? Math.round((Number(ch.revenue || 0) / totalChanRev) * 100)
          : 0,
  }));

  const branchPerformance =
    !isMonthlyFilter && crossTps?.branch_breakdown
      ? crossTps.branch_breakdown
      : summary?.branch_performance || [];
  const periodText =
    period === "7d"
      ? "7 hari terakhir"
      : period === "30d"
        ? "30 hari terakhir"
        : `Periode ${periodLabel(targetMonth)}`;
  const fileSuffix = isMonthlyFilter ? targetMonth : period;

  const kpiItems = [
    {
      key: "omset",
      label: "Total Omset",
      value: formatRupiah(activeSummary?.total_gross_revenue || 0),
      deltaPct: crossTps?.summary?.revenue_delta_pct ?? null,
    },
    {
      key: "laba",
      label: "Laba Kotor",
      value: formatRupiah(activeSummary?.total_net_revenue || 0),
      subtext:
        activeSummary?.gross_margin_pct !== null && activeSummary?.gross_margin_pct !== undefined
          ? `Margin ${formatPercent(activeSummary.gross_margin_pct)}`
          : undefined,
    },
    {
      key: "units",
      label: "Unit Terjual",
      value: `${Number(activeSummary?.total_units_sold || 0).toLocaleString("id-ID")} unit`,
      deltaPct: crossTps?.summary?.units_delta_pct ?? null,
    },
    {
      key: "orders",
      label: "Pesanan Lunas",
      value: `${Number(activeSummary?.total_orders || 0).toLocaleString("id-ID")} order`,
      deltaPct: crossTps?.summary?.orders_delta_pct ?? null,
    },
  ];

  const exportBranches = () =>
    downloadCsv(
      `mis-performa-cabang-${fileSuffix}.csv`,
      [
        { key: "name", label: "Cabang" },
        { key: "city", label: "Kota" },
        { key: "pos_revenue", label: "Kasir POS (Rp)" },
        { key: "pickup_revenue", label: "Click & Collect (Rp)" },
        { key: "total_revenue", label: "Total omset (Rp)" },
        { key: "total_orders", label: "Transaksi" },
        { key: "total_units", label: "Unit" },
        { key: "margin", label: "Laba kotor (Rp)" },
        { key: "margin_pct", label: "Margin (%)" },
      ],
      branchPerformance
    );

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
    <MisShell
      title="MIS Penjualan (TPS)"
      description={`Ringkasan omset, laba kotor, kanal penjualan, cabang, dan performa produk (${periodText}).`}
      activeTab="tps"
      action={
        canManageOps ? (
          <Button variant="primary" onClick={handleSync} loading={syncing}>
            <RotateCw size={14} aria-hidden="true" />
            <span>Sinkronkan</span>
          </Button>
        ) : undefined
      }
      onRefresh={fetchData}
      loading={loading}
    >
      {canManageOps && (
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
      )}

      {error && !loading && (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-4 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchData}>
            Coba lagi
          </Button>
        </div>
      )}

      <MisKpiStrip items={kpiItems} loading={loading} />

      {/* 2 Grafik: Tren Omset & Laba Kotor + Komposisi Kanal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 min-w-0">
          <MisRevenueChart data={revenueTrend} loading={loading} periodType={trendPeriodType} />
        </div>

        <div className="lg:col-span-4 rounded-md border border-line bg-surface p-5 flex flex-col justify-between tabular-nums min-w-0">
          <div>
            <div className="border-b border-line pb-3 mb-4 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-ink">Komposisi Kanal</h2>
              <MisDetailLink to="/finance/dashboard" roles={["finance", "manager", "super_admin"]} />
            </div>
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
                      <div className="flex items-center justify-between gap-2">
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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Performa Cabang</h2>
            <p className="text-xs text-ink-secondary">{periodText}. Penjualan kasir dan ambil di toko, tanpa ekspedisi.</p>
          </div>
          <div className="flex items-center gap-3">
            <MisDetailLink to="/manager/catalog" roles={["manager", "super_admin"]} />
            <Button variant="secondary" size="sm" disabled={loading || branchPerformance.length === 0} onClick={exportBranches}>
              <Download size={14} aria-hidden="true" />
              <span>Ekspor CSV</span>
            </Button>
          </div>
        </div>
        <DataTable
          columns={branchColumns}
          rows={branchPerformance}
          rowKey={(b, idx) => b.branch_id ?? idx}
          loading={loading}
          pageSize={25}
        />
      </section>

      <MisProductReports
        summary={summary}
        loading={loading}
        periodText={isMonthlyFilter ? periodText : "Sepanjang waktu (agregat produk)"}
        fileSuffix={fileSuffix}
      />
    </MisShell>
  );
}
