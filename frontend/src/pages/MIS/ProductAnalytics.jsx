/**
 * MIS Product & Instrument Analytics – Halaman detail performa penjualan satu produk/instrumen.
 *
 * Route: /admin/mis/products/:id dan /admin/mis/events/:id
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  CalendarDays,
  Tag,
  Package,
  TrendingUp,
  Wallet,
  Users,
} from "lucide-react";

import api from "../../api";
import { formatDate, formatRupiah } from "../../utils/format";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import DataTable from "../../components/ui/DataTable";
import PageHeader from "../../components/ui/PageHeader";

import MisKpiCard from "./components/MisKpiCard";
import MisTicketChart from "./components/MisTicketChart";
import { misEventPerformanceDetail } from "./mis_api";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRupiah as fmt } from "../../utils/format";

function CumulativeChart({ data = [], loading = false }) {
  if (loading) return <div className="h-56 skeleton rounded-md border border-line" />;
  if (!data.length)
    return (
      <div className="flex h-56 items-center justify-center rounded-md bg-surface-muted border border-line">
        <p className="text-xs text-ink-muted">Belum ada data</p>
      </div>
    );

  return (
    <ResponsiveContainer width="100%" height={224}>
      <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="gradCum" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.25} />
            <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
        <XAxis
          dataKey="date"
          tickFormatter={(v) =>
            new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "short" })
          }
          tick={{ fontSize: 11, fill: "var(--color-ink-muted)" }}
          interval="preserveStartEnd"
        />
        <YAxis tick={{ fontSize: 11, fill: "var(--color-ink-muted)" }} width={44} />
        <Tooltip
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            return (
              <div className="rounded-sm border border-line bg-surface px-4 py-3 shadow-md tabular-nums">
                <p className="text-xs font-semibold text-ink-muted">
                  {new Date(label).toLocaleDateString("id-ID", { day: "numeric", month: "long" })}
                </p>
                <p className="text-sm font-bold text-ink">
                  {payload[0]?.value?.toLocaleString("id-ID")} unit terjual
                </p>
                <p className="text-xs text-accent font-semibold">
                  {fmt(payload[1]?.value)} omset kumulatif
                </p>
              </div>
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="cumulative_tickets_sold"
          name="Unit Kumulatif"
          stroke="var(--color-accent)"
          strokeWidth={2}
          fill="url(#gradCum)"
          dot={false}
          activeDot={{ r: 5 }}
        />
        <Area
          type="monotone"
          dataKey="cumulative_revenue"
          name="Revenue Kumulatif"
          stroke="var(--color-status-success)"
          strokeWidth={1.5}
          fill="none"
          dot={false}
          yAxisId={1}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function MisProductAnalytics() {
  const { id } = useParams();
  const productId = Number(id);

  const [perf, setPerf] = useState(null);
  const [sales, setSales] = useState([]);
  const [tierSales, setTierSales] = useState([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const fetch = useCallback(() => {
    setLoading(true);
    setError("");
    Promise.all([
      misEventPerformanceDetail(productId),
      api.get(`/products/${productId}/variants`),
    ])
      .then(([r, tierRes]) => {
        setPerf(r.data.data);
        setSales(r.data.data.daily_sales || []);
        setTierSales(tierRes.data.data || []);
      })
      .catch(() => {
        const msg = "Gagal memuat detail analitik produk";
        setError(msg);
        toast.error(msg);
      })
      .finally(() => setLoading(false));
  }, [productId]);

  useEffect(() => {
    fetch();
  }, [fetch]);

  const occupancy = perf?.occupancy_rate ?? 0;

  const variantColumns = [
    {
      key: "variant_name",
      label: "Varian / SKU",
      render: (t) => (
        <div>
          <p className="font-bold text-ink">{t.variant_name || t.tier_name || "Standard SKU"}</p>
          <p className="font-mono text-xs text-ink-muted">{t.sku_code || `VAR-${t.id}`}</p>
        </div>
      ),
    },
    {
      key: "price",
      label: "Harga Satuan",
      align: "right",
      render: (t) => <span className="font-semibold text-ink tabular-nums">{formatRupiah(t.price)}</span>,
    },
    {
      key: "quota",
      label: "Total Stok",
      align: "right",
      render: (t) => <span className="text-ink-secondary font-medium tabular-nums">{t.quota || t.stock || 0}</span>,
    },
    {
      key: "tickets_sold",
      label: "Unit Terjual",
      align: "right",
      render: (t) => <span className="font-bold text-ink tabular-nums">{t.tickets_sold || 0}</span>,
    },
    {
      key: "remaining_quota",
      label: "Sisa Stok Fisik",
      render: (t) => {
        const rem = t.remaining_quota ?? t.stock ?? t.quota ?? 0;
        return (
          <Badge status={rem <= 0 ? "danger" : "completed"}>
            {rem <= 0 ? "Habis (Sold Out)" : `${rem} unit`}
          </Badge>
        );
      },
    },
    {
      key: "est_revenue",
      label: "Estimasi Omset Varian",
      align: "right",
      render: (t) => (
        <span className="font-mono font-bold text-status-success tabular-nums">
          {formatRupiah((t.tickets_sold || 0) * t.price)}
        </span>
      ),
    },
  ];

  const dailySalesColumns = [
    {
      key: "date",
      label: "Tanggal",
      render: (s) => <span className="font-medium text-ink-secondary">{formatDate(s.date)}</span>,
    },
    {
      key: "tickets_sold",
      label: "Unit Terjual",
      align: "right",
      render: (s) => <span className="font-bold text-ink tabular-nums">{s.tickets_sold.toLocaleString("id-ID")} unit</span>,
    },
    {
      key: "daily_revenue",
      label: "Revenue Harian",
      align: "right",
      render: (s) => <span className="font-mono font-semibold text-ink tabular-nums">{formatRupiah(s.daily_revenue)}</span>,
    },
    {
      key: "cumulative_tickets_sold",
      label: "Kumulatif Unit",
      align: "right",
      render: (s) => <span className="text-ink-secondary font-medium tabular-nums">{s.cumulative_tickets_sold.toLocaleString("id-ID")}</span>,
    },
    {
      key: "cumulative_revenue",
      label: "Kumulatif Revenue",
      align: "right",
      render: (s) => <span className="font-mono text-ink-secondary tabular-nums">{formatRupiah(s.cumulative_revenue)}</span>,
    },
  ];

  const reversedSales = [...sales].reverse().map((s) => ({ ...s, id: s.date }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Detail Analitik Performa Produk"
        description="Analitik mendalam perputaran stok, varian SKU & omset instrumen ritel"
        onRefresh={fetch}
        loading={loading}
        actions={
          <Link to="/admin/mis">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={14} aria-hidden="true" /> Kembali ke MIS Dashboard
            </Button>
          </Link>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-status-danger/30 bg-status-danger/10 px-4 py-3 text-xs text-status-danger"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={fetch}>
            Coba lagi
          </Button>
        </div>
      )}
      {/* ─── Product Info ───────────────────────────────────────────────── */}
      {loading ? (
        <div className="mb-6 h-24 skeleton rounded-md border border-line" />
      ) : perf ? (
        <div className="mb-6 rounded-md border border-line bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-ink bg-surface-muted px-2.5 py-0.5 rounded-xs border border-line tabular-nums">
                  ID: #{perf.event_id || productId}
                </span>
                <span className="text-xs text-ink-secondary font-semibold">{perf.event_category || "Instrumen Ritel"}</span>
              </div>
              <h2 className="font-display text-xl font-bold text-ink mt-1.5">
                {perf.event_name}
              </h2>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink-secondary tabular-nums">
                <span className="flex items-center gap-1">
                  <CalendarDays size={14} className="text-accent" aria-hidden="true" />
                  Terdaftar: {formatDate(perf.event_date)}
                </span>
                <span className="flex items-center gap-1">
                  <Tag size={14} className="text-accent" aria-hidden="true" />
                  Kategori: {perf.event_category || "—"}
                </span>
                <span className="flex items-center gap-1">
                  <Users size={14} className="text-accent" aria-hidden="true" />
                  Brand / Distributor: {perf.event_organizer || "Official Partner"}
                </span>
              </div>
            </div>

            {/* Occupancy / Sales Rate */}
            <div className="text-right tabular-nums">
              <p className="text-xs text-ink-muted font-bold uppercase tracking-wider">Perputaran Stok</p>
              <p className="font-display text-3xl font-bold text-ink my-1">
                {occupancy.toFixed(1)}%
              </p>
              <Badge
                status={
                  perf.performance_status === "hot"
                    ? "completed"
                    : perf.performance_status === "slow"
                    ? "warning"
                    : "neutral"
                }
              >
                {perf.performance_status === "hot"
                  ? "Fast Moving"
                  : perf.performance_status === "slow"
                  ? "Slow Moving"
                  : "Normal"}
              </Badge>
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-4 tabular-nums">
            <div className="mb-1.5 flex justify-between text-xs text-ink-secondary font-medium">
              <span>{(perf.tickets_sold || 0).toLocaleString("id-ID")} unit terjual</span>
              <span>{(perf.ticket_quota || 0).toLocaleString("id-ID")} total kuota stok</span>
            </div>
            <div className="h-2 overflow-hidden rounded-xs bg-surface-muted border border-line">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${Math.min(occupancy, 100)}%` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-6 rounded-md bg-surface p-8 text-center border border-line">
          <p className="text-ink-muted text-xs">Data analitik produk tidak ditemukan</p>
        </div>
      )}

      {/* ─── KPI Cards ────────────────────────────────────────────────── */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MisKpiCard
          icon={Package}
          label="Unit Terjual"
          value={(perf?.tickets_sold ?? 0).toLocaleString("id-ID")}
          sub={`dari ${(perf?.ticket_quota ?? 0).toLocaleString("id-ID")} stok total`}
          loading={loading}
        />
        <MisKpiCard
          icon={Wallet}
          label="Gross Revenue"
          value={formatRupiah(perf?.gross_revenue)}
          sub="Pendapatan kotor ritel"
          loading={loading}
        />
        <MisKpiCard
          icon={TrendingUp}
          label="Harga Rata-rata"
          value={formatRupiah(perf?.avg_ticket_price)}
          sub="Per unit terjual"
          loading={loading}
        />
        <MisKpiCard
          icon={Tag}
          label="Total Transaksi"
          value={(perf?.total_transactions ?? 0).toLocaleString("id-ID")}
          sub="Invoice terselesaikan"
          loading={loading}
        />
      </div>

      {/* ─── Charts ────────────────────────────────────────────────────── */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-line bg-surface p-6">
          <h3 className="mb-1 text-sm font-bold text-ink font-display">
            Penjualan Unit Harian
          </h3>
          <p className="mb-4 text-xs text-ink-secondary">Jumlah instrumen terjual per hari</p>
          <MisTicketChart
            data={sales.map((s) => ({
              date: s.date,
              tickets_sold: s.tickets_sold,
              daily_revenue: s.daily_revenue,
            }))}
            loading={loading}
          />
        </div>

        <div className="rounded-md border border-line bg-surface p-6">
          <h3 className="mb-1 text-sm font-bold text-ink font-display">
            Tren Akumulasi Penjualan
          </h3>
          <p className="mb-4 text-xs text-ink-secondary">Akumulasi unit terjual &amp; omset sejak produk dirilis</p>
          <CumulativeChart data={sales} loading={loading} />
        </div>
      </div>

      {/* ─── Variant / Tier Breakdown ─────────────────────────────────── */}
      {tierSales.length > 0 && (
        <div className="mb-6 rounded-md border border-line bg-surface p-6">
          <h3 className="mb-1 text-sm font-bold text-ink font-display">
            Performa Penjualan per Varian SKU / Finishing
          </h3>
          <p className="mb-4 text-xs text-ink-secondary">Analisis penjualan dan sisa stok fisik untuk tiap varian instrumen</p>
          <DataTable
            columns={variantColumns}
            rows={tierSales}
            loading={loading}
            pageSize={25}
            emptyTitle="Belum ada data varian"
            emptyDescription="Belum ada varian SKU terdaftar untuk produk ini."
          />
        </div>
      )}

      {/* Riwayat Penjualan Harian */}
      <div className="rounded-md border border-line bg-surface p-6">
        <h3 className="mb-4 text-sm font-bold text-ink font-display">
          Riwayat Penjualan Harian
        </h3>
        <DataTable
          columns={dailySalesColumns}
          rows={reversedSales}
          loading={loading}
          pageSize={25}
          emptyTitle="Belum ada data transaksi harian"
          emptyDescription="Transaksi penjualan harian produk ini akan muncul di sini."
        />
      </div>
    </div>
  );
}
