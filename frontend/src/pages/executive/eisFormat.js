import { formatRupiah, formatRelative as fmtRelative, formatWibDateTime, parseServerDate } from "../../utils/format";

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const nf = (min, max) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: min, maximumFractionDigits: max });

export function formatKpiValue(value, unit, { compact = false } = {}) {
  if (value === null || value === undefined) return "—";
  const v = Number(value);
  if (unit === "IDR") {
    if (!compact) return formatRupiah(v);
    const abs = Math.abs(v);
    if (abs >= 1e12) return `Rp ${nf(0, 1).format(v / 1e12)} T`;
    if (abs >= 1e9) return `Rp ${nf(0, 1).format(v / 1e9)} M`;
    if (abs >= 1e6) return `Rp ${nf(0, 1).format(v / 1e6)} jt`;
    if (abs >= 1e3) return `Rp ${nf(0, 0).format(v / 1e3)} rb`;
    return `Rp ${nf(0, 0).format(v)}`;
  }
  if (unit === "PCT") return `${nf(1, 1).format(v)}%`;
  if (unit === "RATIO") return `${nf(2, 2).format(v)}×`;
  return nf(0, 0).format(v);
}

export function formatPct(value, digits = 1) {
  if (value === null || value === undefined) return "—";
  return `${nf(digits, digits).format(Number(value))}%`;
}

export function periodLabel(period) {
  if (!period) return "—";
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function periodShort(period) {
  if (!period) return "";
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${String(y).slice(2)}`;
}

const STATUS = {
  green: { label: "Tercapai", tone: "success", bar: "bg-status-success-text", text: "text-status-success-text" },
  yellow: { label: "Mendekati target", tone: "warning", bar: "bg-status-warning-text", text: "text-status-warning-text" },
  red: { label: "Di bawah target", tone: "danger", bar: "bg-status-danger-text", text: "text-status-danger-text" },
  no_target: { label: "Tanpa target", tone: "muted", bar: "bg-line-strong", text: "text-ink-muted" },
};

// Ada target tetapi belum bisa dibandingkan (mis. tanggal 1: belum ada satu hari lengkap)
const PENDING = { ...STATUS.no_target, label: "Belum dibandingkan" };

export const statusMeta = (status, hasTarget = false) =>
  status === "no_target" && hasTarget ? PENDING : STATUS[status] || STATUS.no_target;

const SEVERITY = {
  critical: { label: "Kritis", tone: "danger", border: "border-l-status-danger-text" },
  warning: { label: "Peringatan", tone: "warning", border: "border-l-status-warning-text" },
  info: { label: "Info", tone: "info", border: "border-l-status-info-text" },
};

export const severityMeta = (severity) => SEVERITY[severity] || SEVERITY.info;

export function changeClass(isGood) {
  if (isGood === null || isGood === undefined) return "text-ink-muted";
  return isGood ? "text-status-success-text" : "text-status-danger-text";
}

export function isGoodChange(direction, change) {
  if (change === null || change === undefined || change === 0) return null;
  return direction === "lower_better" ? change < 0 : change > 0;
}

export function changeText(change) {
  if (change === null || change === undefined) return "—";
  const arrow = change > 0 ? "▲" : change < 0 ? "▼" : "•";
  return `${arrow} ${formatPct(Math.abs(change))}`;
}

export function basisLabel(basis) {
  return basis === "like_for_like" ? "vs periode sama bulan lalu" : "vs bulan lalu";
}

export function formatWib(iso) {
  if (!iso) return "—";
  const d = parseServerDate(iso);
  if (!d) return iso;
  return formatWibDateTime(d);
}

export function relativeTime(iso) {
  if (!iso) return "";
  return fmtRelative(iso);
}

/** Format persentase capaian target; nilai > 300% diringkas agar tidak menipu mata. */
export function formatAchievement(value) {
  if (value === null || value === undefined) {
    return { text: "—", title: "", isExtreme: false };
  }
  const num = Number(value);
  const exact = formatPct(num);
  if (num > 300) {
    return { text: "> 3× target", title: `Capaian persis: ${exact}`, isExtreme: true };
  }
  return { text: exact, title: exact, isExtreme: false };
}

/**
 * Format persentase perubahan; bila pembanding sangat kecil (< 10% nilai sekarang atau 0)
 * atau lonjakan ekstrem (> 300%), tampilkan label kualitatif + angka persis di tooltip.
 */
export function formatChange(changePct, prevValue, currentValue) {
  if (changePct === null || changePct === undefined) {
    return { text: "—", title: "", isExtreme: false };
  }
  const ch = Number(changePct);
  const exact = changeText(ch);
  const prevNum = prevValue !== null && prevValue !== undefined ? Number(prevValue) : null;
  const curNum = currentValue !== null && currentValue !== undefined ? Number(currentValue) : null;

  if (prevNum === 0 && curNum !== null && curNum > 0) {
    return { text: "Baru ada data", title: `Perubahan persis: ${exact}`, isExtreme: true };
  }
  const smallBase =
    prevNum !== null && curNum !== null && Math.abs(curNum) > 0 && Math.abs(prevNum) < 0.1 * Math.abs(curNum);
  if (smallBase || Math.abs(ch) > 300) {
    return {
      text: ch >= 0 ? "Naik tajam" : "Turun tajam",
      title: `Perubahan persis: ${exact}`,
      isExtreme: true,
    };
  }
  return { text: exact, title: exact, isExtreme: false };
}

/** Unit nilai alert: tergantung metrik aturan. */
export function alertUnit(metric, unit) {
  if (metric === "achievement_pct" || metric === "change_pct") return "PCT";
  if (metric === "po_overdue_count") return "COUNT";
  return unit || "COUNT";
}
