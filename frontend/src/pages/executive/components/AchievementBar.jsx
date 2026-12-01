import { formatPct, statusMeta } from "../eisFormat";

/** Progress capaian terhadap target. Lebar dibatasi 100%, teks boleh lebih. */
export default function AchievementBar({ value, status, label = "Capaian target" }) {
  const meta = statusMeta(status);
  const known = value !== null && value !== undefined;
  const width = known ? Math.max(0, Math.min(100, Number(value))) : 0;
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round(width) : undefined}
        aria-valuetext={known ? formatPct(value) : "Belum ada capaian"}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle"
      >
        <div className={`h-full rounded-full ${meta.bar}`} style={{ width: `${width}%` }} />
      </div>
      <span className="w-14 text-right text-xs font-bold tabular-nums text-ink">{known ? formatPct(value) : "—"}</span>
    </div>
  );
}
