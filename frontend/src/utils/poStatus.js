/**
 * Pemetaan status Purchase Order yang konsisten di seluruh halaman internal PO
 * (Pengajuan PO Gudang, Persetujuan Manager, Pembayaran Finance).
 */
export function getPoStatusMeta(status) {
  const raw = String(status || "").trim().toLowerCase();
  if (!raw || raw === "draft" || raw === "submitted" || raw === "pending" || raw === "pending_approval") {
    return { label: "Menunggu Persetujuan", tone: "warning", isPending: true };
  }
  if (raw === "approved") {
    return { label: "Disetujui", tone: "info", isPending: false };
  }
  if (raw === "sent_to_supplier") {
    return { label: "Dikirim ke Supplier", tone: "info", isPending: false };
  }
  if (raw === "paid") {
    return { label: "Dibayar", tone: "info", isPending: false };
  }
  if (raw === "received") {
    return { label: "Diterima", tone: "success", isPending: false };
  }
  if (raw === "rejected") {
    return { label: "Ditolak", tone: "danger", isPending: false };
  }
  if (raw === "cancelled") {
    return { label: "Dibatalkan", tone: "danger", isPending: false };
  }
  return { label: status || "Menunggu Persetujuan", tone: "muted", isPending: false };
}
