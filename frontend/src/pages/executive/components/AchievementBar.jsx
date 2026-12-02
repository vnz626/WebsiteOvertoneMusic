import { formatAchievement, statusMeta } from "../eisFormat";

/** Progress capaian terhadap target. Lebar dibatasi 100%, nilai > 300% diringkas dengan tooltip. */
export default function AchievementBar({ value, status, label = "Capaian target" }) {
  const meta = statusMeta(status);
  const known = value !== null && value !== undefined;
  const width = known ? Math.max(0, Math.min(100, Number(value))) : 0;
  const ach = formatAchievement(value);
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round(width) : undefined}
        aria-valuetext={known ? ach.text : "Belum ada capaian"}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle"
      >
        <div className={`h-full rounded-full ${meta.bar}`} style={{ width: `${width}%` }} />
      </div>
      <span
        className="min-w-14 max-w-24 shrink-0 text-right text-xs font-bold tabular-nums text-ink truncate"
        title={ach.title}
      >
        {ach.text}
      </span>
    </div>
  );
}
