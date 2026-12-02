import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import Skeleton from "../../components/ui/Skeleton";
import { errorMessage } from "../../utils/format";
import { getDrilldown, getMeta } from "./eis_api";
import {
  basisLabel, changeClass, formatAchievement, formatChange, formatKpiValue, formatPct, isGoodChange, periodLabel, statusMeta,
} from "./eisFormat";
import PeriodSelect from "./components/PeriodSelect";
import SyntheticNotice from "./components/SyntheticNotice";

const FILTER_KEYS = ["branch_key", "category", "brand"];
const LEVEL_LABELS = { company: "Perusahaan", branch: "Cabang", category: "Kategori", brand: "Brand", product: "Produk" };
// parameter filter yang diisi saat baris pada suatu level diklik
const LEVEL_PARAM = { branch: "branch_key", category: "category", brand: "brand" };
const CHART_LIMIT = 12;

export default function ExecutiveDrilldown() {
  const [searchParams, setSearchParams] = useSearchParams();
  const metric = searchParams.get("metric") || "REVENUE";
  const level = searchParams.get("level") || "branch";
  const period = searchParams.get("period") || "";
  const [meta, setMeta] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const query = searchParams.toString();

  useEffect(() => {
    getMeta().then(setMeta).catch((err) => setError(errorMessage(err, "Gagal memuat katalog")));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    const params = Object.fromEntries(new URLSearchParams(query));
    return getDrilldown({ ...params, metric, level })
      .then(setData)
      .catch((err) => setError(errorMessage(err, "Gagal memuat drill-down")))
      .finally(() => setLoading(false));
  }, [query, metric, level]);

  useEffect(() => {
    load();
  }, [load]);

  /** Seluruh state disimpan di URL supaya bisa di-refresh & dibagikan. */
  function go(next) {
    const params = { metric, period: period || data?.period, level, ...next };
    FILTER_KEYS.forEach((k) => {
      if (!(k in params)) {
        const current = searchParams.get(k);
        if (current && !next.resetFilters) params[k] = current;
      }
    });
    delete params.resetFilters;
    Object.keys(params).forEach((k) => (params[k] === null || params[k] === undefined || params[k] === "") && delete params[k]);
    setSearchParams(params);
  }

  function drillInto(row) {
    if (!row?.can_drill || !data?.next_level) return;
    const key = LEVEL_PARAM[data.level];
    go({ level: data.next_level, ...(key ? { [key]: row.key } : {}) });
  }

  const unit = data?.metric_meta.unit;
  const direction = data?.metric_meta.direction;
  const additive = data?.metric_meta.additive;
  const chartRows = (data?.rows || []).slice(0, CHART_LIMIT);
  const metricOptions = (meta?.drilldown_metrics || [metric]).map((code) => ({
    code,
    name: meta?.kpis.find((k) => k.kpi_code === code)?.kpi_name || code,
  }));

  return (
    <DashboardLayout
      title="Drill-down Kinerja"
      subtitle="Telusuri dari perusahaan ke cabang, kategori, brand, sampai SKU untuk menemukan sumber masalah."
      actions={
        <>
          <label htmlFor="eis-metric" className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
            <span className="sr-only sm:not-sr-only">Metrik</span>
            <select
              id="eis-metric"
              value={metric}
              onChange={(e) => go({ metric: e.target.value })}
              className="rounded-sm border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink"
            >
              {metricOptions.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <PeriodSelect periods={meta?.periods || []} value={period || data?.period} onChange={(p) => go({ period: p })} />
          <Link
            to={`/executive${period ? `?period=${period}` : ""}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:bg-surface-muted"
          >
            <ArrowLeft size={13} aria-hidden="true" /> Kembali ke Ringkasan
          </Link>
        </>
      }
    >
      {error ? (
        <EmptyState
          title="Gagal memuat drill-down"
          description={error}
          action={
            <Button type="button" variant="secondary" onClick={() => setSearchParams({ metric: "REVENUE", level: "branch" })}>
              Mulai dari awal
            </Button>
          }
        />
      ) : loading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      ) : (
        <div className="space-y-5">
          <nav aria-label="Jejak drill-down">
            <ol className="flex flex-wrap items-center gap-1 text-xs">
              {data.breadcrumb.map((crumb, i) => {
                const last = i === data.breadcrumb.length - 1 && crumb.target_level === data.level;
                return (
                  <li key={`${crumb.level}-${crumb.label}`} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight size={13} className="text-ink-muted" aria-hidden="true" />}
                    {last ? (
                      <span aria-current="page" className="font-bold text-ink">
                        {crumb.label}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => go({ level: crumb.target_level, ...crumb.params, resetFilters: true })}
                        className="font-semibold text-accent hover:underline"
                      >
                        {crumb.label}
                      </button>
                    )}
                  </li>
                );
              })}
              <li className="flex items-center gap-1 text-ink-muted">
                <ChevronRight size={13} aria-hidden="true" /> per {LEVEL_LABELS[data.level]}
              </li>
            </ol>
          </nav>

          <div className="flex flex-wrap items-end justify-between gap-3 rounded-md border border-line bg-surface p-4">
            <div>
              <p className="text-xs font-semibold text-ink-muted">
                {data.metric_meta.kpi_name} · {periodLabel(data.period)}
              </p>
              <p className="font-display text-2xl font-bold text-ink tabular-nums">{formatKpiValue(data.total, unit)}</p>
              {(() => {
                const topChg = formatChange(data.change_pct, data.prev_total, data.total);
                return (
                  <p
                    className={`text-xs font-semibold tabular-nums ${changeClass(isGoodChange(direction, data.change_pct))}`}
                    title={topChg.title}
                  >
                    {data.change_pct === null
                      ? "Tanpa pembanding"
                      : `${topChg.text} ${basisLabel(data.prev_basis)} (${formatKpiValue(data.prev_total, unit)})`}
                  </p>
                );
              })()}
            </div>
            {data.has_synthetic && <SyntheticNotice />}
          </div>

          {data.rows.length === 0 ? (
            <EmptyState title="Tidak ada data" description="Tidak ada transaksi pada cakupan dan periode ini." />
          ) : (
            <>
              <section className="rounded-md border border-line bg-surface p-4" aria-label="Grafik peringkat">
                {data.rows.length > CHART_LIMIT && (
                  <p className="mb-2 text-[11px] text-ink-muted">
                    Menampilkan {CHART_LIMIT} teratas dari {data.rows.length}. Sisanya ada di tabel.
                  </p>
                )}
                <div style={{ height: Math.max(180, chartRows.length * 34 + 40) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 4 }}>
                      <CartesianGrid stroke="var(--border-subtle)" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                        tickFormatter={(v) => formatKpiValue(v, unit, { compact: true })}
                      />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={150}
                        tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
                        tickFormatter={(v) => {
                          const short = String(v).replace(/^Focalpoint\.pro\s*[—–-]\s*/i, "");
                          return short.length > 24 ? `${short.slice(0, 23)}…` : short;
                        }}
                        interval={0}
                      />
                      <Tooltip
                        formatter={(v) => [formatKpiValue(v, unit), data.metric_meta.kpi_name]}
                        cursor={{ fill: "var(--bg-muted)" }}
                      />
                      <Bar
                        dataKey="value"
                        fill="var(--color-accent)"
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                        cursor={data.next_level ? "pointer" : "default"}
                        onClick={(entry) => drillInto(entry?.payload || entry)}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <div className="overflow-x-auto rounded-md border border-line bg-surface">
                <table className="w-full min-w-[680px] text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-line text-[11px] font-bold text-ink-muted">
                      <th className="px-4 py-3">{LEVEL_LABELS[data.level]}</th>
                      <th className="px-4 py-3 text-right">Nilai</th>
                      {additive && <th className="px-4 py-3 text-right">Kontribusi</th>}
                      <th className="px-4 py-3 text-right">Perubahan</th>
                      <th className="px-4 py-3 text-right">Target</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.rows.map((row) => {
                      const st = statusMeta(row.status, row.target !== null);
                      return (
                        <tr
                          key={row.key}
                          onClick={() => drillInto(row)}
                          className={row.can_drill ? "cursor-pointer hover:bg-surface-muted" : ""}
                        >
                          <td className="px-4 py-3">
                            {row.can_drill ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  drillInto(row);
                                }}
                                className="text-left font-semibold text-ink hover:text-accent"
                              >
                                {row.label}
                              </button>
                            ) : (
                              <span className="font-semibold text-ink">{row.label}</span>
                            )}
                            {row.sku && <span className="block font-mono text-xs text-ink-muted">{row.sku}</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-ink">{formatKpiValue(row.value, unit)}</td>
                          {additive && <td className="px-4 py-3 text-right">{formatPct(row.share_pct)}</td>}
                          {(() => {
                            const rowChg = formatChange(row.change_pct, row.prev_value, row.value);
                            return (
                              <td
                                className={`px-4 py-3 text-right font-semibold ${changeClass(isGoodChange(direction, row.change_pct))}`}
                                title={rowChg.title}
                              >
                                {rowChg.text}
                              </td>
                            );
                          })()}
                          <td className="px-4 py-3 text-right">
                            {formatKpiValue(row.target, unit)}
                            {row.achievement_pct !== null && (() => {
                              const rowAch = formatAchievement(row.achievement_pct);
                              return (
                                <span className="block text-xs text-ink-muted" title={rowAch.title}>
                                  capaian {rowAch.text}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={st.tone}>{st.label}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
