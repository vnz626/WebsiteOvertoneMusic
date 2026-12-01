import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatKpiValue, periodLabel, periodShort } from "../eisFormat";

function TrendTooltip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-sm border border-line bg-surface px-3 py-2 text-xs shadow-md">
      <p className="font-bold text-ink">
        {periodLabel(p.period)}
        {p.is_period_to_date && " (berjalan)"}
      </p>
      <p className="tabular-nums text-ink-secondary">Aktual: {formatKpiValue(p.actual, unit)}</p>
      <p className="tabular-nums text-ink-secondary">Target: {formatKpiValue(p.target, unit)}</p>
    </div>
  );
}

/** Bar = aktual, garis putus-putus = target. Bulan berjalan digambar transparan dan diberi label. */
export default function KpiTrendChart({ points, unit }) {
  const rows = points.map((p) => ({
    ...p,
    axis: p.is_period_to_date ? `${periodShort(p.period)}*` : periodShort(p.period),
  }));
  const hasRunning = rows.some((r) => r.is_period_to_date);
  return (
    <figure>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
            <XAxis dataKey="axis" tick={{ fontSize: 11, fill: "var(--text-muted)" }} tickLine={false} />
            <YAxis
              width={74}
              tick={{ fontSize: 11, fill: "var(--text-muted)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatKpiValue(v, unit, { compact: true })}
            />
            <Tooltip content={<TrendTooltip unit={unit} />} cursor={{ fill: "var(--bg-muted)" }} />
            <Bar dataKey="actual" name="Aktual" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell
                  key={r.period}
                  fill="var(--text-secondary)"
                  fillOpacity={r.is_period_to_date ? 0.35 : 0.85}
                  stroke={r.is_period_to_date ? "var(--text-secondary)" : "none"}
                  strokeDasharray={r.is_period_to_date ? "4 3" : undefined}
                />
              ))}
            </Bar>
            <Line
              type="monotone"
              dataKey="target"
              name="Target"
              stroke="var(--color-accent)"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 2.5, fill: "var(--color-accent)" }}
              isAnimationActive={false}
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-ink-secondary" aria-hidden="true" /> Aktual
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-accent" aria-hidden="true" /> Target
        </span>
        {hasRunning && <span>* bulan berjalan</span>}
      </figcaption>
    </figure>
  );
}
