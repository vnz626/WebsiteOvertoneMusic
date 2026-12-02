import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { formatPercent, formatRupiah } from "../../utils/format";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisShell, { MIS_CHART_COLORS, misTabUrl, useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem } from "./mis_api";

function formatMetricValue(m) {
  if (!m || m.value === null || m.value === undefined) return "Belum tersedia";
  if (m.type === "currency") return formatRupiah(m.value);
  if (m.type === "percent") return formatPercent(m.value);
  return `${Number(m.value).toLocaleString("id-ID")}${m.suffix || ""}`;
}

function ChartTooltipCurrency({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }} className="font-semibold">
          {p.name}: {formatRupiah(p.value)}
        </p>
      ))}
    </div>
  );
}

function ChartTooltipCount({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums">
      <p className="font-semibold text-ink mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }} className="font-semibold">
          {p.name}: {Number(p.value || 0).toLocaleString("id-ID")}
        </p>
      ))}
    </div>
  );
}

const CHANNEL_NAMES = {
  in_store_pos: "Kasir POS",
  pickup: "Click & Collect",
  delivery: "Pengiriman",
};

export default function MisRingkasan() {
  const { period, basePath } = useMisPeriod();
  const [payload, setPayload] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await misCrossSubsystem("summary", period);
      setPayload(res.data?.data || null);
      setPeriodMeta(res.data?.period || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Gagal memuat ringkasan MIS lintas subsistem.");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const kpisRaw = payload?.kpis || {};
  const isFinance = Boolean(payload?.finance_restricted);

  const kpiItems = isFinance
    ? [
        {
          key: "omset",
          label: "Omset Lunas",
          value: kpisRaw.omset !== null && kpisRaw.omset !== undefined ? formatRupiah(kpisRaw.omset) : null,
          unavailable: kpisRaw.omset === null || kpisRaw.omset === undefined,
          deltaPct: kpisRaw.omset_delta_pct,
        },
        {
          key: "laba",
          label: "Laba Kotor",
          value: kpisRaw.laba_kotor !== null && kpisRaw.laba_kotor !== undefined ? formatRupiah(kpisRaw.laba_kotor) : null,
          unavailable: kpisRaw.laba_kotor === null || kpisRaw.laba_kotor === undefined,
          subtext: kpisRaw.margin_pct !== null && kpisRaw.margin_pct !== undefined ? `Margin ${formatPercent(kpisRaw.margin_pct)}` : undefined,
        },
        {
          key: "pesanan",
          label: "Pesanan Lunas",
          value: kpisRaw.pesanan !== null && kpisRaw.pesanan !== undefined ? `${Number(kpisRaw.pesanan).toLocaleString("id-ID")} order` : null,
          unavailable: kpisRaw.pesanan === null || kpisRaw.pesanan === undefined,
        },
        {
          key: "unit",
          label: "Unit Terjual",
          value: kpisRaw.unit_terjual !== null && kpisRaw.unit_terjual !== undefined ? `${Number(kpisRaw.unit_terjual).toLocaleString("id-ID")} unit` : null,
          unavailable: kpisRaw.unit_terjual === null || kpisRaw.unit_terjual === undefined,
        },
      ]
    : [
        {
          key: "omset",
          label: "Omset TPS",
          value: kpisRaw.omset !== null && kpisRaw.omset !== undefined ? formatRupiah(kpisRaw.omset) : null,
          unavailable: kpisRaw.omset === null || kpisRaw.omset === undefined,
          deltaPct: kpisRaw.omset_delta_pct,
        },
        {
          key: "tiket",
          label: "Tiket OAS Terbuka",
          value: kpisRaw.tiket_terbuka !== null && kpisRaw.tiket_terbuka !== undefined ? `${Number(kpisRaw.tiket_terbuka).toLocaleString("id-ID")} tiket` : null,
          unavailable: kpisRaw.tiket_terbuka === null || kpisRaw.tiket_terbuka === undefined,
        },
        {
          key: "sop",
          label: "Kepatuhan SOP (KMS)",
          value: kpisRaw.kepatuhan_sop_pct !== null && kpisRaw.kepatuhan_sop_pct !== undefined ? formatPercent(kpisRaw.kepatuhan_sop_pct) : null,
          unavailable: kpisRaw.kepatuhan_sop_pct === null || kpisRaw.kepatuhan_sop_pct === undefined,
        },
        {
          key: "dss",
          label: "Simulasi DSS",
          value: kpisRaw.simulasi_dss !== null && kpisRaw.simulasi_dss !== undefined ? `${Number(kpisRaw.simulasi_dss).toLocaleString("id-ID")} sesi` : null,
          unavailable: kpisRaw.simulasi_dss === null || kpisRaw.simulasi_dss === undefined,
        },
        {
          key: "es",
          label: "Konsultasi Pakar (ES)",
          value: kpisRaw.konsultasi_es !== null && kpisRaw.konsultasi_es !== undefined ? `${Number(kpisRaw.konsultasi_es).toLocaleString("id-ID")} sesi` : null,
          unavailable: kpisRaw.konsultasi_es === null || kpisRaw.konsultasi_es === undefined,
        },
      ];

  const channelChartData = (payload?.channel_chart || []).map((c) => ({
    kanal: CHANNEL_NAMES[c.key] || c.key,
    omset: c.revenue || 0,
  }));

  const secondChartData = isFinance
    ? (payload?.branch_chart || []).map((b) => ({
        nama: b.name,
        nilai: b.revenue || 0,
      }))
    : payload?.activity_chart || [];

  const columns = [
    {
      key: "name",
      label: "Subsistem",
      render: (row) => (
        <span className="font-semibold text-ink">{row.name}</span>
      ),
    },
    {
      key: "metric_1",
      label: "Indikator Utama 1",
      render: (row) => {
        const m = row.metrics?.[0];
        if (!m) return <span className="text-ink-muted">Belum tersedia</span>;
        return (
          <div className="tabular-nums">
            <span className="text-ink-muted mr-1.5">{m.label}:</span>
            <span className="font-semibold text-ink">{formatMetricValue(m)}</span>
          </div>
        );
      },
    },
    {
      key: "metric_2",
      label: "Indikator Utama 2",
      render: (row) => {
        const m = row.metrics?.[1];
        if (!m) return <span className="text-ink-muted">Belum tersedia</span>;
        return (
          <div className="tabular-nums">
            <span className="text-ink-muted mr-1.5">{m.label}:</span>
            <span className="font-semibold text-ink">{formatMetricValue(m)}</span>
          </div>
        );
      },
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <Badge tone={row.status_tone || "muted"}>{row.status}</Badge>,
    },
    {
      key: "actions",
      label: "Navigasi",
      align: "right",
      render: (row) => (
        <div className="inline-flex items-center gap-3">
          <Link
            to={misTabUrl(basePath, `/${row.submenu}`, period)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-accent hover:underline whitespace-nowrap"
          >
            <span>Buka Submenu</span>
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
          <MisDetailLink to={row.detail_to} roles={row.detail_roles || []} label="Lihat detail" />
        </div>
      ),
    },
  ];

  return (
    <MisShell
      title="Ringkasan MIS Lintas Subsistem"
      description={`Ikhtisar indikator utama seluruh subsistem untuk periode ${periodMeta?.label || "berjalan"}.`}
      activeTab="summary"
      onRefresh={fetchData}
      loading={loading}
    >
      {error && !loading && (
        <div className="rounded-md border border-status-danger/30 bg-status-danger-bg p-4 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-status-danger-text">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchData}>
            Coba lagi
          </Button>
        </div>
      )}

      <MisKpiStrip items={kpiItems} loading={loading} />

      {/* Maksimal 2 Grafik Recharts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Omset per Kanal Penjualan</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Perbandingan transaksi lunas tiap kanal</p>
            </div>
            <MisDetailLink to="/manager/po" roles={["manager", "super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : channelChartData.length === 0 ? (
            <EmptyState
              title="Belum ada transaksi periode ini"
              description="Data omset kanal akan tampil setelah ada pesanan lunas pada periode terpilih."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={channelChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="kanal" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis
                    width={68}
                    tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }}
                    tickFormatter={(v) => (v >= 1_000_000 ? `${Math.round(v / 1_000_000)} jt` : v)}
                  />
                  <Tooltip content={<ChartTooltipCurrency />} />
                  <Bar dataKey="omset" name="Omset" fill={MIS_CHART_COLORS.orange} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">
                {isFinance ? "Omset per Cabang Showroom" : "Volume Aktivitas Lintas Subsistem"}
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {isFinance
                  ? "Kontribusi cabang pada periode terpilih"
                  : "Jumlah order, tiket, konten terbit, simulasi, dan konsultasi"}
              </p>
            </div>
            <MisDetailLink
              to={isFinance ? "/finance/dashboard" : "/manager/dss"}
              roles={isFinance ? ["finance", "manager", "super_admin"] : ["manager", "super_admin"]}
            />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : secondChartData.length === 0 ? (
            <EmptyState
              title="Belum ada data grafik"
              description="Aktivitas subsistem belum tercatat pada periode yang dipilih."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={secondChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey={isFinance ? "nama" : "subsistem"}
                    tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }}
                  />
                  <YAxis
                    width={isFinance ? 68 : 40}
                    tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }}
                    tickFormatter={
                      isFinance
                        ? (v) => (v >= 1_000_000 ? `${Math.round(v / 1_000_000)} jt` : v)
                        : undefined
                    }
                  />
                  <Tooltip content={isFinance ? <ChartTooltipCurrency /> : <ChartTooltipCount />} />
                  <Bar
                    dataKey={isFinance ? "nilai" : "periode_ini"}
                    name={isFinance ? "Omset" : "Jumlah Aktivitas"}
                    fill={MIS_CHART_COLORS.navy}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 1 Tabel Ringkas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Indikator Utama per Subsistem</h2>
          <MisDetailLink
            to="/finance/dashboard"
            roles={["finance", "manager", "super_admin"]}
            label="Laporan Laba Rugi"
          />
        </div>
        <DataTable
          columns={columns}
          rows={payload?.rows || []}
          rowKey={(row) => row.code}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada data ringkasan"
              description="Silakan periksa kembali filter periode yang dipilih."
            />
          }
        />
      </div>
    </MisShell>
  );
}
