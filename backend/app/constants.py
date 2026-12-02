"""Satu sumber kebenaran enum & helper normalisasi untuk status order, metode pemenuhan, dan mutasi stok."""

FULFILLMENT_METHODS = ("delivery", "pickup")
ALL_FULFILLMENT_METHODS = ("delivery", "pickup", "in_store_pos")

FULFILLMENT_LABELS = {
    "delivery": "Ekspedisi",
    "pickup": "Click & Collect",
    "in_store_pos": "Kasir Showroom POS",
}

ORDER_STATUSES = (
    "processing",
    "ready_for_pickup",
    "shipped",
    "delivered",
    "completed",
    "cancelled",
)

ORDER_STATUS_LABELS = {
    "processing": "Diproses",
    "ready_for_pickup": "Siap Diambil",
    "shipped": "Dalam Pengiriman",
    "delivered": "Terkirim",
    "completed": "Selesai",
    "cancelled": "Dibatalkan",
}

VALID_TRANSITIONS = {
    "delivery": {
        "processing": ("shipped", "delivered", "completed", "cancelled"),
        "shipped": ("delivered", "completed", "cancelled"),
        "delivered": ("completed", "cancelled"),
        "completed": (),
        "cancelled": (),
    },
    "pickup": {
        "processing": ("ready_for_pickup", "completed", "cancelled"),
        "ready_for_pickup": ("completed", "cancelled"),
        "completed": (),
        "cancelled": (),
    },
    "in_store_pos": {
        "completed": ("cancelled",),
        "cancelled": (),
    },
}

STOCK_MOVEMENT_TYPES = (
    "sale_online",
    "sale_pos",
    "sale_bundle",
    "return_restock",
    "po_receive",
    "transfer_out",
    "transfer_in",
    "adjustment",
)


def normalize_fulfillment_method(value: str | None) -> str:
    """Samakan alias metode pemenuhan ('click_and_collect' -> 'pickup', 'pos'/'walk_in' -> 'in_store_pos')."""
    raw = (value or "").strip().lower()
    if raw in ("pickup", "click_and_collect"):
        return "pickup"
    if raw in ("in_store_pos", "pos", "walk_in"):
        return "in_store_pos"
    return "delivery"


def is_valid_transition(fulfillment_method: str, current_status: str, next_status: str) -> bool:
    """Cek apakah perpindahan status sah untuk metode pemenuhan tertentu."""
    norm = normalize_fulfillment_method(fulfillment_method)
    if next_status == current_status:
        return True
    allowed = VALID_TRANSITIONS.get(norm, {}).get(current_status, ())
    return next_status in allowed


# --- OAS: pengajuan izin, sakit, cuti ---
LEAVE_TYPES = ("sakit", "izin", "cuti")
LEAVE_TYPE_LABELS = {"sakit": "Sakit", "izin": "Izin", "cuti": "Cuti"}
ANNUAL_LEAVE_QUOTA = 12                 # hari kalender per tahun, hanya dipotong jenis cuti yang disetujui
LEAVE_BACKDATE_MAX_DAYS = 3             # tanggal lampau hanya untuk sakit/izin
SICK_ATTACHMENT_REQUIRED_OVER_DAYS = 2  # sakit lebih dari N hari wajib lampiran
LEAVE_MAX_RANGE_DAYS = 30
MIN_BRANCH_STAFF = 2                    # di bawah ini manager diberi peringatan
LEAVE_REQUESTER_ROLES = ("store_staff", "warehouse_staff", "finance", "manager")
