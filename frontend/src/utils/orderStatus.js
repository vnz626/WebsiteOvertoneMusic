/**
 * Satu sumber kebenaran frontend untuk metode pemenuhan, status order, warna badge, dan timeline.
 */

export const FULFILLMENT_METHODS = ["delivery", "pickup"];

export function normalizeFulfillmentMethod(method) {
  const raw = String(method || "").trim().toLowerCase();
  if (raw === "pickup" || raw === "click_and_collect") return "pickup";
  if (raw === "in_store_pos" || raw === "pos" || raw === "walk_in") return "in_store_pos";
  return "delivery";
}

export function getFulfillmentLabel(method) {
  const norm = normalizeFulfillmentMethod(method);
  if (norm === "pickup") return "Click & Collect";
  if (norm === "in_store_pos") return "Kasir Showroom POS";
  return "Ekspedisi";
}

export const ORDER_STATUS_META = {
  pending: { label: "Menunggu Pembayaran", tone: "warning" },
  processing: { label: "Diproses", tone: "info" },
  packed: { label: "Siap Kirim", tone: "info" },
  ready_for_pickup: { label: "Siap Diambil", tone: "warning" },
  shipped: { label: "Dalam Pengiriman", tone: "info" },
  delivered: { label: "Terkirim", tone: "success" },
  completed: { label: "Selesai", tone: "success" },
  refunded: { label: "Refunded", tone: "danger" },
  cancelled: { label: "Dibatalkan", tone: "danger" },
};

export function getOrderStatusMeta(order) {
  if (!order) return ORDER_STATUS_META.processing;
  if (order.payment_status === "refunded") return ORDER_STATUS_META.refunded;
  if (order.payment_status === "pending") return ORDER_STATUS_META.pending;
  const key = String(order.order_status || order.status || "processing").trim().toLowerCase();
  return ORDER_STATUS_META[key] || { label: key ? key.toUpperCase() : "Diproses", tone: "neutral" };
}

export const DELIVERY_TIMELINE_STEPS = [
  { key: "created", label: "Pesanan Dibuat", desc: "Menunggu pembayaran" },
  { key: "paid", label: "Pembayaran Lunas", desc: "Menunggu proses gudang" },
  { key: "processing", label: "Diproses Gudang", desc: "Verifikasi kelengkapan unit" },
  { key: "shipped", label: "Dalam Pengiriman", desc: "Kurir ekspedisi" },
  { key: "delivered", label: "Pesanan Diterima", desc: "Transaksi selesai" },
];

export const PICKUP_TIMELINE_STEPS = [
  { key: "created", label: "Pesanan Dibuat", desc: "Reservasi unit" },
  { key: "paid", label: "Pembayaran Lunas", desc: "Terbit Pickup Pass" },
  { key: "ready_for_pickup", label: "Siap di Showroom", desc: "Siap diambil di cabang" },
  { key: "completed", label: "Sudah Diambil", desc: "Serah terima toko" },
];
