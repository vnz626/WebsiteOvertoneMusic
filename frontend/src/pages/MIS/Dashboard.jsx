/**
 * MIS Executive Dashboard – Retail Executive Dashboard Overtone Music Store.
 * 3-Row Bento Grid Architecture:
 * - Row 1: 4 Executive KPI Cards (Total Omset, Laba Kotor, Unit Terjual, Katalog & Musisi).
 * - Row 2: 2-Column Asymmetric Bento (Left 8-col: Revenue & Profit Trend, Right 4-col: Omnichannel Revenue Split).
 * - Row 3: 1 Clean Card Container with Segmented Pill Switcher (5 Offline Stores, Top Products, Gear Categories).
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Store,
  Award,
  Layers,
  ArrowUpRight,
  RotateCw,
  Sparkles,
  Cpu,
  ShieldCheck,
} from "lucide-react";

import DashboardLayout from "../../components/layout/DashboardLayout";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import { formatRupiah } from "../../utils/format";
import MisRevenueChart from "./components/MisRevenueChart";
import api from "../../api";

import {
  misDashboardSummary,
  misRevenueTrend,
  misTriggerSync,
} from "./mis_api";

export default function MisDashboard() {
  const navigate = useNavigate();

  const [periodType, setPeriodType] = useState("monthly");
  const [activePill, setActivePill] = useState("stores"); // "stores" | "products" | "categories"
  const [syncing, setSyncing] = useState(false);

  // Data states
  const [summary, setSummary] = useState(null);
  const [revenueTrend, setRevenueTrend] = useState([]);
  const [esAnalytics, setEsAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, trendRes, esRes] = await Promise.all([
        misDashboardSummary(periodType),
        misRevenueTrend(periodType, periodType === "daily" ? 14 : 12),
        api.get("/es/analytics").catch(() => null),
      ]);
      setSummary(sumRes.data.data);
      setRevenueTrend(trendRes.data.data || []);
      if (esRes?.data?.success) {
        setEsAnalytics(esRes.data);
      }
    } catch {
      // Error handled gracefully
    } finally {
      setLoading(false);
    }
  }, [periodType]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await misTriggerSync();
      toast.success("Metrik ritel berhasil diperbarui!");
      await fetchData();
    } catch {
      toast.error("Sinkronisasi gagal");
    } finally {
      setSyncing(false);
    }
  };

  const channelBreakdown = summary?.channel_breakdown || [];
  const dominantChannel = [...channelBreakdown].sort((a, b) => (b.percentage || 0) - (a.percentage || 0))[0];

  const revLen = revenueTrend.length;
  const lastRev = revLen >= 2 ? Number(revenueTrend[revLen - 1]?.gross_revenue ?? revenueTrend[revLen - 1]?.gross_sales ?? 0) : 0;
  const prevRev = revLen >= 2 ? Number(revenueTrend[revLen - 2]?.gross_revenue ?? revenueTrend[revLen - 2]?.gross_sales ?? 0) : 0;
  const revenueDeltaPct = revLen >= 2 && prevRev > 0 ? Number((((lastRev - prevRev) / prevRev) * 100).toFixed(1)) : null;

  const branchPerformance = summary?.branch_performance || [];
  const topProducts = summary?.top_products || [];
  const categoryDistribution = summary?.category_distribution || [];

  return (
    <DashboardLayout
      title="MIS Executive Dashboard"
      subtitle="Analitik kinerja penjualan, omset, dan kanal omnichannel untuk manajer."
    >
      <div className="space-y-6">
        {/* Header Controls: Time Period Switcher & Sync */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Periode:</span>
            <div className="inline-flex rounded-sm border border-line bg-surface p-1" role="tablist" aria-label="Pilih periode analitik">
              <button
                type="button"
                role="tab"
                aria-selected={periodType === "daily"}
                onClick={() => setPeriodType("daily")}
                className={`rounded-xs px-3 py-1 text-xs font-semibold transition-colors ${periodType === "daily"
                  ? "bg-ink text-canvas"
                  : "text-ink-secondary hover:text-ink"
                  }`}
              >
                Harian (14 Hari)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={periodType === "monthly"}
                onClick={() => setPeriodType("monthly")}
                className={`rounded-xs px-3 py-1 text-xs font-semibold transition-colors ${periodType === "monthly"
                  ? "bg-ink text-canvas"
                  : "text-ink-secondary hover:text-ink"
                  }`}
              >
                Bulanan (Tahunan)
              </button>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSync}
            disabled={syncing}
          >
            <RotateCw size={13} className={syncing ? "animate-spin text-accent" : ""} aria-hidden="true" />
            <span>{syncing ? "Memperbarui..." : "Sinkronkan Data"}</span>
          </Button>
        </div>

        {/* ==================================================================== */}
        {/* BARIS 1: 4 KARTU KPI EKSEKUTIF                                       */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
          {/* KPI 1: Total Omset */}
          <div className="rounded-md border border-line bg-surface p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Total Omset
              </span>
              {revenueDeltaPct !== null && (
                <span className={`inline-flex items-center gap-0.5 rounded-xs px-2 py-0.5 text-[11px] font-bold border ${
                  revenueDeltaPct >= 0
                    ? "bg-status-success-bg text-status-success border-status-success/30"
                    : "bg-status-danger-bg text-status-danger border-status-danger/30"
                }`}>
                  <ArrowUpRight size={12} aria-hidden="true" />
                  {revenueDeltaPct >= 0 ? `+${revenueDeltaPct}%` : `${revenueDeltaPct}%`}
                </span>
              )}
            </div>
            <div className="font-display text-2xl font-bold tracking-tight text-ink">
              {loading ? "..." : formatRupiah(summary?.total_gross_revenue || 0)}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Pendapatan Kotor Seluruh Kanal
            </p>
          </div>

          {/* KPI 2: Laba Kotor */}
          <div className="rounded-md border border-line bg-surface p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Laba Kotor
              </span>
              <Badge status="info">
                Margin {summary?.gross_margin_pct ?? 0}%
              </Badge>
            </div>
            <div className="font-display text-2xl font-bold tracking-tight text-ink">
              {loading ? "..." : formatRupiah(summary?.total_net_revenue || 0)}
            </div>
            <p className="mt-1 text-xs text-ink-secondary truncate">
              HPP: <span className="font-semibold text-ink">{formatRupiah(summary?.total_cogs || 0)}</span>
            </p>
          </div>

          {/* KPI 3: Unit Terjual */}
          <div className="rounded-md border border-line bg-surface p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Unit Terjual
              </span>
              <span className="rounded-xs bg-surface-muted border border-line px-2 py-0.5 text-[11px] font-bold text-ink">
                {summary?.total_orders || 0} Pesanan
              </span>
            </div>
            <div className="font-display text-2xl font-bold tracking-tight text-ink">
              {loading ? "..." : `${(summary?.total_units_sold || 0).toLocaleString("id-ID")} Unit`}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Pesanan Lunas Terproses
            </p>
          </div>

          {/* KPI 4: Katalog & Pelanggan */}
          <div className="rounded-md border border-line bg-surface p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Katalog &amp; Pelanggan
              </span>
            </div>
            <div className="font-display text-2xl font-bold tracking-tight text-ink">
              {loading ? "..." : `${summary?.total_products || 0} Produk`}
            </div>
            <p className="mt-1 text-xs text-ink-secondary truncate">
              {summary?.total_customers || 0} Pelanggan Terdaftar
            </p>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* BARIS 2: ASYMMETRIC BENTO GRID (8-COL CHART + 4-COL OMNICHANNEL)     */}
        {/* ==================================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Kolom Kiri (8-Col): Grafik Tren Pendapatan & Laba Kotor */}
          <div className="lg:col-span-8">
            <MisRevenueChart
              data={revenueTrend}
              loading={loading}
              periodType={periodType}
            />
          </div>

          {/* Kolom Kanan (4-Col): Omnichannel Revenue Split */}
          <div className="lg:col-span-4">
            <div className="h-full rounded-md border border-line bg-surface p-6 flex flex-col justify-between tabular-nums">
              <div>
                <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
                  <div>
                    <h2 className="font-display font-bold text-sm tracking-tight text-ink">
                      Omnichannel Revenue Split
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Proporsi kanal penjualan ritel
                    </p>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-accent">
                    3 Channel
                  </span>
                </div>

                <div className="space-y-4">
                  {channelBreakdown.length === 0 ? (
                    <div className="rounded-sm border border-line bg-surface-muted p-6 text-center text-xs text-ink-muted">
                      Belum ada data transaksi per kanal.
                    </div>
                  ) : (
                    channelBreakdown.map((ch) => {
                      const colorMap = {
                        in_store_pos: "bg-ink",
                        pickup: "bg-accent",
                        delivery: "bg-ink-muted",
                      };
                      const barColor = colorMap[ch.key] || "bg-accent";

                      return (
                        <div key={ch.key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-ink">
                              {ch.short_name || ch.name}
                            </span>
                            <div className="text-right">
                              <span className="font-bold text-ink">{ch.percentage}%</span>
                              <span className="ml-1 text-[11px] text-ink-muted">
                                ({formatRupiah(ch.revenue)})
                              </span>
                            </div>
                          </div>

                          <div className="h-2 w-full rounded-xs bg-surface-muted overflow-hidden border border-line">
                            <div
                              className={`h-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${Math.max(ch.percentage, 4)}%` }}
                            />
                          </div>

                          <div className="flex justify-between items-center text-[11px] text-ink-muted">
                            <span>{ch.orders} Transaksi</span>
                            {ch.margin ? (
                              <span>Laba Kotor: {formatRupiah(ch.margin)}</span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Sub Info Ringkas */}
              {dominantChannel && dominantChannel.percentage > 0 && (
                <div className="mt-5 rounded-sm border border-line bg-surface-muted p-3 text-center">
                  <p className="text-xs text-ink-secondary font-medium">
                    {dominantChannel.short_name || dominantChannel.name} mendominasi{" "}
                    <span className="font-bold text-ink">{dominantChannel.percentage}%</span> total omset.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SUBSISTEM KE-6: ES (SISTEM PAKAR)                                    */}
        {/* ==================================================================== */}
        <div className="rounded-md border border-line bg-surface p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-accent/30 bg-accent/10 text-accent">
                <Cpu size={20} aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-ink tracking-tight">
                  Sistem Pakar (ES)
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Forward chaining + Certainty Factor untuk Gear Troubleshooter pelanggan
                </p>
              </div>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => navigate("/troubleshoot")}>
              <Sparkles size={13} className="text-accent" aria-hidden="true" />
              <span>Buka Gear Troubleshooter</span>
            </Button>
          </div>

          {esAnalytics ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums mb-4">
                <div className="rounded-sm border border-line bg-surface-muted p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Total Sesi Inferensi
                  </span>
                  <p className="mt-1 font-display text-2xl font-bold text-ink">
                    {esAnalytics.total_consultations}{" "}
                    <span className="text-xs font-normal text-ink-secondary">sesi</span>
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {esAnalytics.concluded_consultations} terdiagnosis · {esAnalytics.inconclusive_consultations} tidak tersimpulkan
                  </p>
                </div>

                <div className="rounded-sm border border-line bg-surface-muted p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Rata-rata CF Kesimpulan
                  </span>
                  <p className="mt-1 font-display text-2xl font-bold text-ink">
                    {esAnalytics.average_confidence_pct != null ? `${esAnalytics.average_confidence_pct}%` : "—"}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Hanya dari sesi yang menghasilkan diagnosis
                  </p>
                </div>

                <div className="rounded-sm border border-line bg-surface-muted p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Basis Pengetahuan
                  </span>
                  <p className="mt-1 font-display text-2xl font-bold text-ink">
                    {esAnalytics.active_rules_count}{" "}
                    <span className="text-xs font-normal text-ink-secondary">rule aktif</span>
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {esAnalytics.technical_facts_count} fakta · {esAnalytics.conclusions_count} kesimpulan
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line bg-canvas px-4 py-2.5 text-xs">
                <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                  Sesi aktif
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink">
                  <span>Gear Troubleshooter: <strong>{esAnalytics.domain_distribution?.gear_troubleshoot ?? esAnalytics.total_consultations ?? 0}</strong></span>
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-ink-muted">Data analitik sistem pakar belum tersedia.</p>
          )}
        </div>

        {/* ==================================================================== */}
        {/* BARIS 3: 1 KARTU TABEL DENGAN SEGMENTED PILL SWITCHER                */}
        {/* ==================================================================== */}
        <div className="rounded-md border border-line bg-surface p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4 mb-5">
            <div>
              <h2 className="font-display font-bold text-base text-ink tracking-tight">
                {activePill === "stores" && "Performa 5 Cabang Offline Store"}
                {activePill === "products" && "Top Instrumen Musik Terlaris"}
                {activePill === "categories" && "Distribusi Kategori Gear"}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {activePill === "stores" && "Peringkat omset In-Store POS, Click & Collect, dan estimasi laba per toko fisik"}
                {activePill === "products" && "Peringkat instrumen musik berdasarkan total unit terjual dan profitabilitas"}
                {activePill === "categories" && "Volume penjualan dan kontribusi omset menurut kelompok instrumen"}
              </p>
            </div>

            {/* Segmented Pill Switcher */}
            <div className="inline-flex flex-wrap rounded-sm border border-line bg-surface-muted p-1" role="tablist" aria-label="Pilih tabel analitik">
              <button
                type="button"
                role="tab"
                aria-selected={activePill === "stores"}
                onClick={() => setActivePill("stores")}
                className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${activePill === "stores"
                  ? "bg-surface text-ink border border-line"
                  : "text-ink-secondary hover:text-ink"
                  }`}
              >
                <Store size={13} className={activePill === "stores" ? "text-accent" : ""} aria-hidden="true" />
                Performa 5 Offline Store
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activePill === "products"}
                onClick={() => setActivePill("products")}
                className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${activePill === "products"
                  ? "bg-surface text-ink border border-line"
                  : "text-ink-secondary hover:text-ink"
                  }`}
              >
                <Award size={13} className={activePill === "products" ? "text-accent" : ""} aria-hidden="true" />
                Top Instrumen Terlaris
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activePill === "categories"}
                onClick={() => setActivePill("categories")}
                className={`inline-flex items-center gap-1.5 rounded-xs px-3 py-1.5 text-xs font-semibold transition-colors ${activePill === "categories"
                  ? "bg-surface text-ink border border-line"
                  : "text-ink-secondary hover:text-ink"
                  }`}
              >
                <Layers size={13} className={activePill === "categories" ? "text-accent" : ""} aria-hidden="true" />
                Distribusi Kategori Gear
              </button>
            </div>
          </div>

          {/* TABEL CONTENT BASED ON ACTIVE PILL */}
          <div className="overflow-x-auto tabular-nums">
            {/* PILL 1: PERFORMA 5 CABANG OFFLINE STORE */}
            {activePill === "stores" && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th className="py-3 px-4">Cabang Offline Store</th>
                    <th className="py-3 px-4">Kota</th>
                    <th className="py-3 px-4 text-right">Omset Walk-In POS</th>
                    <th className="py-3 px-4 text-right">Click &amp; Collect</th>
                    <th className="py-3 px-4 text-right">Total Omset</th>
                    <th className="py-3 px-4 text-right">Transaksi</th>
                    <th className="py-3 px-4 text-right">Laba Kotor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {branchPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-ink-muted">
                        Memuat data cabang Offline Store...
                      </td>
                    </tr>
                  ) : (
                    branchPerformance.map((b, idx) => (
                      <tr key={b.branch_id || idx}>
                        <td className="py-3.5 px-4 font-bold text-ink">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-xs bg-surface-muted border border-line text-[10px] font-mono font-bold text-ink">
                              {idx + 1}
                            </span>
                            <span>{b.name || b.short_name}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary font-medium">{b.city}</td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink-secondary">
                          {formatRupiah(b.pos_revenue || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink-secondary">
                          {formatRupiah(b.pickup_revenue || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-ink">
                          {formatRupiah(b.total_revenue || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink-secondary">
                          {b.total_orders || 0} Trx ({b.total_units || 0} unit)
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-status-success">
                          {formatRupiah(b.margin || 0)}{" "}
                          <span className="text-[10px] text-ink-muted font-normal">
                            ({b.margin_pct || 0}%)
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* PILL 2: TOP INSTRUMEN TERLARIS */}
            {activePill === "products" && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th className="py-3 px-4">Instrumen Musik &amp; Brand</th>
                    <th className="py-3 px-4">Kategori Gear</th>
                    <th className="py-3 px-4 text-right">Unit Terjual</th>
                    <th className="py-3 px-4 text-right">Omset Penjualan</th>
                    <th className="py-3 px-4 text-right">Laba Kotor</th>
                    <th className="py-3 px-4 text-right">Stok Gudang &amp; Toko</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-ink-muted">
                        Memuat data produk...
                      </td>
                    </tr>
                  ) : (
                    topProducts.map((p, idx) => (
                      <tr
                        key={p.product_id || idx}
                        onClick={() => p.product_id && navigate(`/products/${p.product_id}`)}
                        className="cursor-pointer"
                      >
                        <td className="py-3.5 px-4 font-bold text-ink">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-xs bg-surface-muted border border-line text-[10px] font-mono font-bold text-ink">
                              {idx + 1}
                            </span>
                            <div>
                              <div className="hover:text-accent transition-colors">{p.product_name}</div>
                              <span className="text-[10px] font-semibold text-accent uppercase tracking-wider">
                                {p.brand_name}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary font-medium">{p.category}</td>
                        <td className="py-3.5 px-4 text-right font-bold text-ink">
                          {p.units_sold} Unit
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink">
                          {formatRupiah(p.gross_revenue || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-status-success">
                          {formatRupiah(p.net_profit || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink-secondary">
                          {p.current_stock ?? 10} SKU
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* PILL 3: DISTRIBUSI KATEGORI GEAR */}
            {activePill === "categories" && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th className="py-3 px-4">Kelompok Instrumen</th>
                    <th className="py-3 px-4 text-right">Unit Terjual</th>
                    <th className="py-3 px-4 text-right">Total Omset</th>
                    <th className="py-3 px-4 text-right">Kontribusi Omset (%)</th>
                    <th className="py-3 px-4">Visualisasi Pangsa Pasar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {categoryDistribution.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-ink-muted">
                        Memuat data kategori...
                      </td>
                    </tr>
                  ) : (
                    categoryDistribution.map((cat, idx) => (
                      <tr key={cat.category_name || idx}>
                        <td className="py-3.5 px-4 font-bold text-ink">
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 items-center justify-center rounded-xs bg-surface-muted border border-line text-[10px] font-mono font-bold text-ink">
                              {idx + 1}
                            </span>
                            <span>{cat.category_name}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-ink-secondary">
                          {cat.units_sold} Unit
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-ink">
                          {formatRupiah(cat.revenue || 0)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-accent">
                          {cat.percentage}%
                        </td>
                        <td className="py-3.5 px-4 w-48">
                          <div className="h-2 w-full rounded-xs bg-surface-muted border border-line overflow-hidden">
                            <div
                              className="h-full bg-accent transition-all duration-300"
                              style={{ width: `${Math.max(cat.percentage, 4)}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
