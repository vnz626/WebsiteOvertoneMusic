export function formatRupiah(value) {
  const number = Number(value || 0);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(number);
}

export function formatPercent(value, digits = 1) {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return "0,0%";
  return `${num.toFixed(digits).replace(".", ",")}%`;
}

export function parseServerDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const raw = String(value).trim();
  if (!raw) return null;
  // Pure date YYYY-MM-DD: jangan digeser ke UTC midnight hari sebelumnya
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  }
  // String ISO dari SQLAlchemy/MySQL tanpa zona waktu dianggap UTC lalu ditampilkan ke WIB
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const d = new Date(hasTz ? normalized : `${normalized}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const parseUtcDate = parseServerDate;

export function formatDate(value) {
  const d = parseServerDate(value) || (value ? new Date(value) : null);
  if (!d || Number.isNaN(d.getTime())) return value || "-";
  return d.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatDateTime(value) {
  const d = parseServerDate(value);
  if (!d) return "-";
  const datePart = d.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart}, ${timePart.replace(":", ".")} WIB`;
}

export function formatRelative(value) {
  const d = parseServerDate(value);
  if (!d) return "-";
  const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay <= 7) return `${diffDay} hari lalu`;
  return formatDateTime(value);
}

export function formatWibDateTime(value) {
  return formatDateTime(value);
}

export function formatWibTime(value) {
  const d = parseServerDate(value);
  if (!d) return "-";
  const timePart = d.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${timePart.replace(":", ".")} WIB`;
}

export function errorMessage(err, fallback = "Terjadi kesalahan") {
  return err?.response?.data?.message || err?.message || fallback;
}

/** File yang di-upload disimpan sebagai path relatif ("/uploads/xxx.jpg"). */
export function fileUrl(path) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
  const origin = apiBase.replace(/\/api\/?$/, "");
  return `${origin}${path}`;
}
