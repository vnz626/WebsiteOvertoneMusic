import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { formatPercent } from "../../utils/format";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisShell, { MIS_CHART_COLORS, useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem } from "./mis_api";

function EsTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const fullTitle = payload[0]?.payload?.title || label;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums max-w-xs">
      <p className="font-semibold text-ink mb-1">{fullTitle}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ color: entry.color }} className="font-semibold">
          {entry.name}: {Number(entry.value || 0).toLocaleString("id-ID")}
        </p>
      ))}
    </div>
  );
}

const ACTION_TONES = {
  SELF_FIX: "success",
  SETTING_CHANGE: "info",
  SERVICE: "warning",
  PAID_SERVICE: "warning",
  RMA_CANDIDATE: "danger",
  RMA_APPROVE: "danger",
};

export default function MisEs() {
  const { period } = useMisPeriod();
  const [data, setData] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await misCrossSubsystem("es", period);
      setData(res.data?.data || null);
      setPeriodMeta(res.data?.period || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Gagal memuat data MIS Sistem Pakar (ES).");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const consult = data?.consultations || {};
  const topDiag = data?.top_diagnosis || null;
  const diagnoses = data?.diagnoses || [];
  const dailySeries = data?.daily_series || [];
  const unavailable = data?.available === false;

  const kpiItems = [
    {
      key: "total",
      label: "Konsultasi Troubleshooter",
      unavailable,
      value: !unavailable ? `${Number(consult.total || 0).toLocaleString("id-ID")} sesi` : null,
      deltaPct: consult.delta_pct,
      subtext: !unavailable ? `${consult.active_rules_count ?? 0} aturan aktif` : undefined,
    },
    {
      key: "concluded",
      label: "Terdiagnosis vs Inkonklusif",
      unavailable,
      value: !unavailable ? `${consult.concluded ?? 0} / ${consult.inconclusive ?? 0}` : null,
      subtext: !unavailable ? "Berhasil terdiagnosis vs belum konklusif" : undefined,
    },
    {
      key: "top_diag",
      label: "Diagnosis Terbanyak",
      unavailable: unavailable || !topDiag,
      value: topDiag ? topDiag.title : null,
      subtext: topDiag
        ? `${topDiag.count} kasus (${formatPercent(topDiag.share_pct)})`
        : "Belum ada diagnosis pada periode ini",
    },
    {
      key: "avg_cf",
      label: "Rata-rata CF Hasil Teratas",
      unavailable: unavailable || consult.avg_top_cf_pct === null || consult.avg_top_cf_pct === undefined,
      value:
        consult.avg_top_cf_pct !== null && consult.avg_top_cf_pct !== undefined
          ? formatPercent(consult.avg_top_cf_pct)
          : null,
      subtext:
        consult.prev_avg_cf_pct !== null && consult.prev_avg_cf_pct !== undefined
          ? `Periode lalu ${formatPercent(consult.prev_avg_cf_pct)}`
          : undefined,
    },
  ];

  const columns = [
    {
      key: "code",
      label: "Kode",
      render: (r) => <span className="font-mono font-semibold text-ink">{r.code}</span>,
    },
    {
      key: "title",
      label: "Diagnosis",
      render: (r) => <span className="font-semibold text-ink">{r.title}</span>,
    },
    {
      key: "action_type",
      label: "Rekomendasi",
      render: (r) => <Badge tone={ACTION_TONES[r.action_type] || "muted"}>{r.action_type}</Badge>,
    },
    {
      key: "count",
      label: "Jumlah Kasus",
      align: "right",
      render: (r) => <span className="font-mono font-semibold text-ink tabular-nums">{r.count}</span>,
    },
    {
      key: "avg_cf_pct",
      label: "Rata-rata CF",
      align: "right",
      render: (r) => (
        <span className="font-mono text-ink-secondary tabular-nums">
          {r.avg_cf_pct !== null && r.avg_cf_pct !== undefined ? formatPercent(r.avg_cf_pct) : "—"}
        </span>
      ),
    },
    {
      key: "share_pct",
      label: "Porsi",
      align: "right",
      render: (r) => <span className="font-mono text-ink-secondary tabular-nums">{formatPercent(r.share_pct)}</span>,
    },
  ];

  return (
    <MisShell
      title="MIS Pakar (ES)"
      description={`Statistik konsultasi Gear Troubleshooter, diagnosis dominan, dan Certainty Factor (${periodMeta?.label || "periode aktif"}).`}
      activeTab="es"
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
              <h2 className="font-display text-sm font-bold text-ink">Diagnosis Terbanyak</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Frekuensi hasil diagnosis pada periode terpilih</p>
            </div>
            <MisDetailLink to="/admin/es-rules" roles={["super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : diagnoses.length === 0 ? (
            <EmptyState
              title="Belum ada diagnosis Troubleshooter"
              description="Grafik diagnosis terbanyak akan muncul setelah ada konsultasi terdiagnosis pada periode ini."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={diagnoses.slice(0, 6)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 10, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<EsTooltip />} />
                  <Bar dataKey="count" name="Jumlah Kasus" fill={MIS_CHART_COLORS.navy} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Tren Konsultasi Harian</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Total konsultasi vs konsultasi terdiagnosis</p>
            </div>
            <MisDetailLink to="/admin/es-rules" roles={["super_admin"]} label="Basis Aturan" />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : dailySeries.length === 0 ? (
            <EmptyState
              title="Belum ada tren konsultasi"
              description="Aktivitas konsultasi harian belum tercatat pada periode terpilih."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<EsTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="total" name="Total Sesi" fill={MIS_CHART_COLORS.navy} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="terdiagnosis" name="Terdiagnosis" fill={MIS_CHART_COLORS.orange} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 1 Tabel Ringkas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Daftar Diagnosis &amp; Rata-rata CF</h2>
          <MisDetailLink to="/admin/es-rules" roles={["super_admin"]} />
        </div>
        <DataTable
          columns={columns}
          rows={loading ? [] : diagnoses}
          rowKey={(r) => r.code}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada konsultasi Troubleshooter pada periode ini"
              description="Riwayat diagnosis Gear Troubleshooter akan dirangkum di tabel ini."
            />
          }
        />
      </div>
    </MisShell>
  );
}
