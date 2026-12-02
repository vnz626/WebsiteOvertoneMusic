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
import { formatDateTime, formatPercent } from "../../utils/format";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisShell, { MIS_CHART_COLORS, useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem } from "./mis_api";

function truncateTitle(text, max = 22) {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function KmsTooltip({ active, payload, label, suffix = "" }) {
  if (!active || !payload?.length) return null;
  const fullTitle = payload[0]?.payload?.fullTitle || label;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums max-w-xs">
      <p className="font-semibold text-ink mb-1">{fullTitle}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ color: entry.color }} className="font-semibold">
          {entry.name}: {Number(entry.value ?? 0).toLocaleString("id-ID")}
          {suffix}
        </p>
      ))}
    </div>
  );
}

export default function MisKms() {
  const { period } = useMisPeriod();
  const [data, setData] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await misCrossSubsystem("kms", period);
      setData(res.data?.data || null);
      setPeriodMeta(res.data?.period || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Gagal memuat data MIS Pengetahuan (KMS).");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const pub = data?.published || {};
  const compliance = data?.compliance || {};
  const feedback = data?.feedback || {};
  const topArticle = data?.top_article || null;
  const topArticles = data?.top_articles || [];
  const unavailable = data?.available === false;

  const kpiItems = [
    {
      key: "articles",
      label: "Artikel Publik Terbit",
      unavailable,
      value: !unavailable ? `${Number(pub.articles_count || 0).toLocaleString("id-ID")} artikel` : null,
      subtext: !unavailable ? `${pub.created_in_period ?? 0} terbit periode ini` : undefined,
    },
    {
      key: "sops",
      label: "SOP Internal Terbit",
      unavailable,
      value: !unavailable ? `${Number(pub.sops_count || 0).toLocaleString("id-ID")} SOP` : null,
      subtext: topArticle ? `Teratas: ${truncateTitle(topArticle.title, 26)}` : undefined,
    },
    {
      key: "compliance",
      label: "Kepatuhan SOP",
      unavailable: unavailable || !compliance.available || compliance.compliance_pct === null || compliance.compliance_pct === undefined,
      value:
        compliance.available && compliance.compliance_pct !== null && compliance.compliance_pct !== undefined
          ? formatPercent(compliance.compliance_pct)
          : null,
      subtext: compliance.available
        ? `${compliance.total_acknowledged ?? 0} dari ${compliance.total_required ?? 0} konfirmasi`
        : "Belum ada kewajiban SOP",
    },
    {
      key: "helpful",
      label: "Umpan Balik Membantu",
      unavailable: unavailable || !feedback.available || feedback.helpful_pct === null || feedback.helpful_pct === undefined,
      value:
        feedback.available && feedback.helpful_pct !== null && feedback.helpful_pct !== undefined
          ? formatPercent(feedback.helpful_pct)
          : null,
      subtext: feedback.available
        ? `${feedback.helpful ?? 0}/${feedback.total_votes ?? 0} (${feedback.scope_label})`
        : "Belum ada suara umpan balik",
    },
  ];

  const feedbackChartData = topArticles
    .filter((a) => (a.helpful_count || 0) + (a.not_helpful_count || 0) > 0)
    .slice(0, 6)
    .map((a) => ({
      nama: truncateTitle(a.title, 18),
      fullTitle: a.title,
      membantu: a.helpful_count || 0,
      tidak_membantu: a.not_helpful_count || 0,
    }));

  const complianceChartData = (compliance.by_sop || [])
    .filter((s) => s.compliance_pct !== null && s.compliance_pct !== undefined)
    .map((s) => ({
      kode: s.sop_code,
      fullTitle: `${s.sop_code} — ${s.title}`,
      persentase: s.compliance_pct,
    }));

  const columns = [
    {
      key: "title",
      label: "Judul Artikel / SOP",
      render: (row) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-ink">{row.title}</p>
          <p className="text-[11px] text-ink-muted">{row.view_count?.toLocaleString("id-ID") || 0} tayangan</p>
        </div>
      ),
    },
    {
      key: "audience_type",
      label: "Jenis",
      render: (row) => (
        <Badge tone={row.audience_type === "SOP Internal" ? "info" : "primary"}>
          {row.audience_type}
        </Badge>
      ),
    },
    {
      key: "target_role",
      label: "Target",
      render: (row) => <span className="text-ink-secondary">{row.target_role}</span>,
    },
    {
      key: "helpful_count",
      label: "Membantu",
      align: "right",
      render: (row) => (
        <span className="font-mono font-semibold text-ink tabular-nums">
          {row.helpful_count ?? 0} / {(row.helpful_count ?? 0) + (row.not_helpful_count ?? 0)}
        </span>
      ),
    },
    {
      key: "helpful_pct",
      label: "Rasio",
      align: "right",
      render: (row) => (
        <span className="font-mono text-ink-secondary tabular-nums">
          {row.helpful_pct !== null && row.helpful_pct !== undefined ? formatPercent(row.helpful_pct) : "—"}
        </span>
      ),
    },
    {
      key: "updated_at",
      label: "Diperbarui (WIB)",
      render: (row) => <span className="text-ink-secondary whitespace-nowrap">{formatDateTime(row.updated_at)}</span>,
    },
  ];

  return (
    <MisShell
      title="MIS Pengetahuan (KMS)"
      description={`Penerbitan artikel, tingkat kepatuhan SOP internal, dan efektivitas umpan balik (${periodMeta?.label || "periode aktif"}).`}
      activeTab="kms"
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
              <h2 className="font-display text-sm font-bold text-ink">Umpan Balik Artikel Teratas</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Perbandingan suara membantu vs tidak membantu</p>
            </div>
            <MisDetailLink to="/admin/kms" roles={["manager", "super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : feedbackChartData.length === 0 ? (
            <EmptyState
              title="Belum ada umpan balik artikel"
              description="Grafik akan tampil setelah pembaca memberikan penilaian membantu atau tidak membantu."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={feedbackChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="nama" tick={{ fontSize: 10, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<KmsTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="membantu" name="Membantu" fill={MIS_CHART_COLORS.orange} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="tidak_membantu" name="Tidak Membantu" fill={MIS_CHART_COLORS.navy} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Persentase Kepatuhan per SOP</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Konfirmasi pemahaman versi aktif oleh staf terkait</p>
            </div>
            <MisDetailLink to="/manager/sop" roles={["manager"]} label="Lihat portal SOP" />
            <MisDetailLink to="/admin/sop" roles={["super_admin"]} label="Lihat portal SOP" />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : complianceChartData.length === 0 ? (
            <EmptyState
              title="Belum ada data kepatuhan SOP"
              description="Data kepatuhan tampil bila terdapat SOP internal terbit beserta staf target."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={complianceChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="kode" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={42} domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<KmsTooltip suffix="%" />} />
                  <Bar dataKey="persentase" name="Kepatuhan SOP" fill={MIS_CHART_COLORS.navy} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 1 Tabel Ringkas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Artikel dengan Umpan Balik Membantu Tertinggi</h2>
          <MisDetailLink to="/admin/kms?tab=compliance" roles={["manager", "super_admin"]} />
        </div>
        <DataTable
          columns={columns}
          rows={loading ? [] : topArticles}
          rowKey={(row) => row.id}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada artikel atau SOP terbit"
              description="Tambahkan dan terbitkan konten KMS agar efektivitasnya muncul di sini."
            />
          }
        />
      </div>
    </MisShell>
  );
}
