import { LEAVE_TYPE_LABELS } from "./oasUtils";

export const LEAVE_MARKER = {
  sakit: "bg-status-danger-bg text-status-danger-text border-status-danger-border",
  izin: "bg-status-warning-bg text-status-warning-text border-status-warning-border",
  cuti: "bg-status-info-bg text-status-info-text border-status-info-border",
};

/** Sel jadwal; jadwal bertanda izin dicoret dan memakai warna jenis izinnya. */
export function ShiftBlock({ shift, onClick }) {
  const away = shift.status === "izin";
  const tone = away ? LEAVE_MARKER[shift.leave_type] || LEAVE_MARKER.izin : "bg-accent-subtle text-ink border-accent/30";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button", onClick } : {})}
      title={shift.note || undefined}
      className={`block w-full rounded-sm border px-2 py-1 text-left ${tone} ${onClick ? "hover:border-accent" : ""}`}
    >
      <span className={`block font-mono font-bold tabular-nums ${away ? "line-through" : ""}`}>
        {shift.start_time}–{shift.end_time}
      </span>
      <span className="block truncate text-[11px]">{shift.branch_name}</span>
      {away && <span className="block text-[11px] font-bold">{LEAVE_TYPE_LABELS[shift.leave_type] || "Izin"}</span>}
    </Tag>
  );
}
