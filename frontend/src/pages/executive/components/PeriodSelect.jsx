import { periodLabel } from "../eisFormat";

export default function PeriodSelect({ periods = [], value, onChange, id = "eis-period" }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
      <span className="sr-only sm:not-sr-only">Periode</span>
      <select
        id={id}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-sm border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink"
      >
        {value && !periods.includes(value) && <option value={value}>{periodLabel(value)}</option>}
        {periods.map((p) => (
          <option key={p} value={p}>
            {periodLabel(p)}
          </option>
        ))}
      </select>
    </label>
  );
}
