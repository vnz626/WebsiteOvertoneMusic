export function formatRupiah(value) {
  const number = Number(value || 0);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(number);
}

function parseUtcDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const raw = String(value).trim();
  if (!raw) return null;
  // String ISO dari SQLAlchemy/MySQL sering tanpa akhiran zona waktu; anggap UTC lalu tampilkan ke WIB
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const d = new Date(hasTz ? normalized : `${normalized}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

export function formatWibDateTime(value) {
  const d = parseUtcDate(value);
  if (!d) return "-";
  const datePart = d.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart}, ${timePart.replace(".", ":")} WIB`;
}

export function formatWibTime(value) {
  const d = parseUtcDate(value);
  if (!d) return "-";
  const timePart = d.toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${timePart.replace(".", ":")} WIB`;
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
