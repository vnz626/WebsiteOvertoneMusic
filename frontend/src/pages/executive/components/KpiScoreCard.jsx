import { Info } from "lucide-react";
import Badge from "../../../components/ui/Badge";
import AchievementBar from "./AchievementBar";
import { basisLabel, changeClass, formatChange, formatKpiValue, statusMeta } from "../eisFormat";

export default function KpiScoreCard({ kpi, active, onSelect }) {
  const meta = statusMeta(kpi.status, kpi.target !== null);
  const info = [kpi.description, kpi.formula && `Rumus: ${kpi.formula}`].filter(Boolean).join("\n");
  const compare = basisLabel(kpi.change_basis);
  const chg = formatChange(kpi.change_pct, kpi.prev_value, kpi.actual);

  return (
    <article
      className={`relative flex flex-col gap-2 rounded-md border bg-surface p-4 shadow-xs transition-colors duration-fast ${
        active ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-bold text-ink-secondary">
          {/* seluruh kartu dapat diklik lewat tombol yang membentang */}
          <button
            type="button"
            onClick={onSelect}
            aria-pressed={active}
            className="text-left after:absolute after:inset-0 after:rounded-md"
          >
            {kpi.kpi_name}
          </button>
        </h2>
        <span className="relative z-10 shrink-0 text-ink-muted" title={info} tabIndex={0} aria-label={info}>
          <Info size={14} aria-hidden="true" />
        </span>
      </div>

      <p
        className="font-display text-2xl font-bold text-ink tabular-nums"
        title={formatKpiValue(kpi.actual, kpi.unit)}
      >
        {formatKpiValue(kpi.actual, kpi.unit, { compact: true })}
      </p>

      <p className="text-[11px] text-ink-muted tabular-nums">
        {kpi.target === null ? (
          "Belum ada target"
        ) : (
          <>
            Target {formatKpiValue(kpi.target, kpi.unit, { compact: true })}
            {kpi.target_prorated !== null &&
              ` · prorata ${formatKpiValue(kpi.target_prorated, kpi.unit, { compact: true })}`}
          </>
        )}
      </p>

      <AchievementBar value={kpi.achievement_pct} status={kpi.status} label={`Capaian ${kpi.kpi_name}`} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={meta.tone}>{meta.label}</Badge>
        <span
          className={`text-[11px] font-semibold tabular-nums ${changeClass(kpi.is_good_change)}`}
          title={chg.title}
        >
          {kpi.change_pct === null ? "Tanpa pembanding" : `${chg.text} ${compare}`}
        </span>
      </div>
    </article>
  );
}
