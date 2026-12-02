import toast from "react-hot-toast";
import api from "../../api";
import { parseServerDate } from "../../utils/format";

export const ROLE_LABELS = {
  super_admin: "Super Admin",
  manager: "Manager",
  finance: "Finance",
  warehouse_staff: "Staf Gudang",
  store_staff: "Staf Toko",
  executive: "Eksekutif",
};

export const LEAVE_TYPE_LABELS = { sakit: "Sakit", izin: "Izin", cuti: "Cuti" };

export const LEAVE_STATUS = {
  pending: ["warning", "Menunggu"],
  approved: ["success", "Disetujui"],
  rejected: ["danger", "Ditolak"],
  cancelled: ["muted", "Dibatalkan"],
};

const WIB_MS = 7 * 3600 * 1000;

/** Tanggal hari ini (WIB) dalam format YYYY-MM-DD. */
export function todayWib() {
  return new Date(Date.now() + WIB_MS).toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(iso) {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

export function dayLabel(iso, options = { weekday: "short", day: "numeric", month: "short" }) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("id-ID", { ...options, timeZone: "UTC" });
}

export function periodLabel(start, end) {
  const long = { day: "numeric", month: "short", year: "numeric" };
  return start === end ? dayLabel(start, long) : `${dayLabel(start, long)} – ${dayLabel(end, long)}`;
}

/** Waktu server (UTC) -> nilai <input type="datetime-local"> dalam WIB. */
export function toWibInput(value) {
  const d = parseServerDate(value);
  return d ? new Date(d.getTime() + WIB_MS).toISOString().slice(0, 16) : "";
}

export function documentPath(type, refId) {
  return type === "daily"
    ? `/oas/documents/daily?date=${encodeURIComponent(refId)}`
    : `/oas/documents/${type}/${encodeURIComponent(refId)}`;
}

/** Unduh PDF lewat axios agar token login ikut terkirim. */
export async function downloadPdf(type, refId) {
  try {
    const res = await api.get(documentPath(type, refId), { responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${type}-${String(refId).replace(/[^\w-]+/g, "-")}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  } catch (err) {
    let message = "Gagal membuat dokumen PDF.";
    try {
      message = JSON.parse(await err.response.data.text()).message || message;
    } catch {
      /* respons bukan JSON */
    }
    toast.error(message);
    return false;
  }
}
