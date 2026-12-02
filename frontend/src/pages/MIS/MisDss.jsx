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
import { formatDateTime, formatPercent, formatRupiah } from "../../utils/format";
import MisDetailLink from "./components/MisDetailLink";
import MisKpiStrip from "./components/MisKpiStrip";
import MisShell, { MIS_CHART_COLORS, useMisPeriod } from "./components/MisShell";
import { misCrossSubsystem } from "./mis_api";

function WeightTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums">
      <p className="font-semibold text-ink mb-1">
        {item?.name || label} ({item?.attribute_type === "cost" ? "Cost" : "Benefit"})
      </p>
      <p className="font-semibold" style={{ color: payload[0].color }}>
        Bobot Aktif: {formatPercent(payload[0].value)}
      </p>
    </div>
  );
}

function AllocationTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 shadow-sm text-xs tabular-nums">
      <p className="font-semibold text-ink mb-1">Sesi {label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ color: entry.color }} className="font-semibold">
          {entry.name}: {formatRupiah(entry.value)}
        </p>
      ))}
    </div>
  );
}

export default function MisDss() {
  const { period } = useMisPeriod();
  const [data, setData] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await misCrossSubsystem("dss", period);
      setData(res.data?.data || null);
      setPeriodMeta(res.data?.period || null);
    } catch (err) {
      setError(err?.response?.data?.message || "Gagal memuat data MIS Keputusan (DSS).");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const sim = data?.simulations || {};
  const po = data?.po_from_dss || {};
  const criteria = data?.criteria || {};

  const kpiItems = [
    {
      key: "sim",
      label: "Simulasi DSS",
      unavailable: !sim.available,
      value: sim.available ? `${Number(sim.total || 0).toLocaleString("id-ID")} sesi` : null,
      deltaPct: sim.delta_pct,
      subtext: sim.available ? "Simulasi TOPSIS pada periode" : undefined,
    },
    {
      key: "po",
      label: "PO dari DSS",
      unavailable: !po.available,
      value: po.available ? `${Number(po.count || 0).toLocaleString("id-ID")} PO` : null,
      deltaPct: po.delta_pct,
      subtext: po.available && po.total_cost ? `Nilai ${formatRupiah(po.total_cost)}` : undefined,
    },
    {
      key: "raters",
      label: "Penilai AHP Aktif",
      unavailable: !criteria.available,
      value:
        criteria.active_rater_count !== null && criteria.active_rater_count !== undefined
          ? `${criteria.active_rater_count} penilai`
          : null,
      subtext:
        criteria.submitted_rater_count !== null && criteria.submitted_rater_count !== undefined
          ? `${criteria.submitted_rater_count} sudah submit matriks`
          : undefined,
    },
    {
      key: "cr",
      label: "Konsistensi & Kriteria",
      unavailable: !criteria.available,
      value:
        criteria.consistency_ratio !== null && criteria.consistency_ratio !== undefined
          ? `CR ${criteria.consistency_ratio}`
          : `${criteria.count ?? 0} kriteria`,
      subtext:
        criteria.applied_at
          ? `${criteria.count ?? 0} kriteria • ${formatDateTime(criteria.applied_at)}`
          : `${criteria.count ?? 0} kriteria aktif`,
    },
  ];

  const criteriaChartData = (criteria.items || []).map((c) => ({
    kode: c.code,
    name: c.name,
    attribute_type: c.attribute_type,
    bobot_pct: c.weight_pct,
  }));

  const sessionChartData = (sim.recent || [])
    .slice()
    .reverse()
    .map((s) => ({
      kode: s.session_code,
      anggaran: s.budget_limit || 0,
      teralokasi: s.total_allocated_cost || 0,
    }));

  const poColumns = [
    {
      key: "po_number",
      label: "Nomor PO",
      render: (r) => <span className="font-mono font-semibold text-ink">{r.po_number}</span>,
    },
    {
      key: "product_name",
      label: "Produk & Supplier",
      render: (r) => (
        <div className="min-w-[160px]">
          <p className="font-semibold text-ink">{r.product_name}</p>
          <p className="text-[11px] text-ink-muted">{r.supplier_name}</p>
        </div>
      ),
    },
    {
      key: "quantity",
      label: "Qty",
      align: "right",
      render: (r) => <span className="font-mono tabular-nums">{r.quantity} unit</span>,
    },
    {
      key: "total_cost",
      label: "Total Biaya PO",
      align: "right",
      render: (r) => <span className="font-mono font-semibold text-ink">{formatRupiah(r.total_cost)}</span>,
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <Badge status={r.status}>{r.status}</Badge>,
    },
    {
      key: "created_at",
      label: "Dibuat (WIB)",
      render: (r) => <span className="text-ink-secondary whitespace-nowrap">{formatDateTime(r.created_at)}</span>,
    },
  ];

  return (
    <MisShell
      title="MIS Keputusan (DSS)"
      description={`Ringkasan simulasi Smart Restock, PO yang diterbitkan dari DSS, dan bobot kriteria AHP aktif (${periodMeta?.label || "periode aktif"}).`}
      activeTab="dss"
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
              <h2 className="font-display text-sm font-bold text-ink">Bobot Kriteria AHP Aktif (%)</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {criteria.active_rater_count !== null && criteria.active_rater_count !== undefined
                  ? `Dihitung dari ${criteria.active_rater_count} penilai aktif`
                  : "Bobot kriteria saat ini"}
              </p>
            </div>
            <MisDetailLink
              to="/dss/penilaian-ahp"
              roles={["manager", "super_admin", "finance", "warehouse_staff"]}
              label="Penilaian AHP"
            />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : criteriaChartData.length === 0 ? (
            <EmptyState
              title="Belum ada kriteria DSS"
              description="Kriteria AHP akan tampil setelah dikonfigurasi pada modul DSS."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={criteriaChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="kode" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis width={42} unit="%" tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }} />
                  <Tooltip content={<WeightTooltip />} />
                  <Bar dataKey="bobot_pct" name="Bobot" fill={MIS_CHART_COLORS.navy} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-md border border-line bg-surface p-5 min-w-0">
          <div className="mb-4 border-b border-line pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">Anggaran vs Alokasi Simulasi DSS</h2>
              <p className="text-xs text-ink-secondary mt-0.5">Sesi simulasi restock pada periode terpilih</p>
            </div>
            <MisDetailLink to="/manager/dss" roles={["manager", "super_admin"]} />
          </div>
          {loading ? (
            <div className="h-60 skeleton rounded-sm" />
          ) : sessionChartData.length === 0 ? (
            <EmptyState
              title="Belum ada simulasi pada periode ini"
              description="Jalankan simulasi Smart Restock DSS agar perbandingan alokasi anggaran tampil di sini."
            />
          ) : (
            <div className="h-60 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sessionChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke={MIS_CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="kode" tick={{ fontSize: 10, fill: MIS_CHART_COLORS.navyMuted }} />
                  <YAxis
                    width={64}
                    tick={{ fontSize: 11, fill: MIS_CHART_COLORS.navyMuted }}
                    tickFormatter={(v) => (v >= 1_000_000 ? `${Math.round(v / 1_000_000)} jt` : v)}
                  />
                  <Tooltip content={<AllocationTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="anggaran" name="Batas Anggaran" fill={MIS_CHART_COLORS.navy} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="teralokasi" name="Teralokasi" fill={MIS_CHART_COLORS.orange} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 1 Tabel Ringkas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">Purchase Order yang Dibuat dari DSS</h2>
          <MisDetailLink to="/manager/po" roles={["manager", "super_admin"]} />
        </div>
        <DataTable
          columns={poColumns}
          rows={loading ? [] : po.items || []}
          rowKey={(r) => r.id}
          loading={loading}
          emptyState={
            <EmptyState
              title="Belum ada PO dari DSS pada periode ini"
              description="Purchase Order otomatis yang dibuat lewat hasil rekomendasi DSS akan muncul pada tabel ini."
            />
          }
        />
      </div>
    </MisShell>
  );
}
