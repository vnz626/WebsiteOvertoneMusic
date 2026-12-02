import { ArrowDownRight, ArrowUpRight } from "lucide-react";

/**
 * Strip KPI satu baris rapat (bukan kartu besar berbayang),
 * menampilkan 4-5 metrik inti dengan label ringkas, nilai jelas,
 * dan perubahan dibanding periode sebelumnya bila tersedia.
 */
export default function MisKpiStrip({ items = [], loading = false }) {
  const count = items.length || 4;
  const colsClass =
    count >= 5
      ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
      : count === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : "grid-cols-2 lg:grid-cols-4";

  if (loading) {
    return (
      <div className="rounded-md border border-line bg-surface p-4">
        <div className="h-14 skeleton rounded-sm" />
      </div>
    );
  }

  return (
    <div
      className={`rounded-md border border-line bg-surface grid ${colsClass} divide-y lg:divide-y-0 lg:divide-x divide-line tabular-nums`}
    >
      {items.map((item) => {
        const hasDelta =
          item.deltaPct !== null &&
          item.deltaPct !== undefined &&
          !Number.isNaN(Number(item.deltaPct));
        const deltaNum = hasDelta ? Number(item.deltaPct) : 0;
        const deltaPositive = deltaNum >= 0;

        return (
          <div key={item.key || item.label} className="px-4 py-3.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted truncate">
                {item.label}
              </span>
              {hasDelta && (
                <span
                  className={`inline-flex items-center gap-0.5 text-[11px] font-semibold shrink-0 ${
                    deltaPositive ? "text-ink" : "text-accent-strong"
                  }`}
                >
                  {deltaPositive ? (
                    <ArrowUpRight size={12} aria-hidden="true" />
                  ) : (
                    <ArrowDownRight size={12} aria-hidden="true" />
                  )}
                  {deltaPositive ? `+${deltaNum}%` : `${deltaNum}%`}
                </span>
              )}
            </div>
            <p className="mt-1 font-display text-xl font-bold text-ink truncate">
              {item.unavailable ? "Belum tersedia" : item.value ?? "—"}
            </p>
            {item.subtext && (
              <p className="mt-0.5 text-[11px] text-ink-secondary truncate">{item.subtext}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
