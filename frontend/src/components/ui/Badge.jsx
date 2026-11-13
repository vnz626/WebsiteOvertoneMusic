const TONES = {
  primary: "bg-surface-muted text-ink border border-line",
  accent: "bg-accent-subtle text-accent border border-accent/30",
  success: "bg-status-success-bg text-status-success-text border border-status-success-border",
  warning: "bg-status-warning-bg text-status-warning-text border border-status-warning-border",
  danger: "bg-status-danger-bg text-status-danger-text border border-status-danger-border",
  info: "bg-status-info-bg text-status-info-text border border-status-info-border",
  muted: "bg-surface-muted text-ink-secondary border border-line",
};

/** Alias nama tone lama yang masih dipakai di beberapa halaman. */
const TONE_ALIASES = {
  gold: "warning",
  amber: "warning",
  teal: "success",
  rose: "danger",
  neutral: "muted",
  active: "success",
};

/** Peta status backend -> tampilan badge dengan teks jelas. */
const STATUS_MAP = {
  approved: ["success", "Disetujui"],
  pending: ["warning", "Menunggu"],
  rejected: ["danger", "Ditolak"],
  paid: ["success", "Lunas"],
  completed: ["success", "Selesai"],
  shipped: ["info", "Dikirim"],
  ready_for_pickup: ["info", "Siap Diambil"],
  processing: ["warning", "Diproses"],
  cancelled: ["danger", "Dibatalkan"],
  failed: ["danger", "Ditolak"],
  menunggu_verifikasi: ["warning", "Menunggu Verifikasi"],
  active: ["success", "Aktif"],
};

function resolveTone(name) {
  if (!name) return null;
  const key = TONE_ALIASES[name] || name;
  return TONES[key] ? key : null;
}

/**
 * Penanda status (data), bukan dekorasi.
 * Menerima `tone` atau `variant` (alias), dan `status` (kode backend atau nama tone).
 */
export default function Badge({ children, tone, variant, status, className = "" }) {
  const [mappedTone, label] = STATUS_MAP[status] || [];
  const activeTone =
    mappedTone || resolveTone(variant) || resolveTone(tone) || resolveTone(status) || "primary";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONES[activeTone]} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80 shrink-0" aria-hidden="true" />
      <span>{children || label || status || "-"}</span>
    </span>
  );
}
