"""
ETL EIS: Extract dari `overtone_store` (OLTP) -> Transform -> Load ke `focalpoint_eis` (data mart).

Prinsip:
- EIS hanya MEMBACA database utama; penulisan hanya ke focalpoint_eis.
- Semua proses idempoten: baris non-sintetis pada rentang tanggal yang di-load dihapus lalu
  di-insert ulang, jadi aman dijalankan berkali-kali.
- Fungsi di sini dipakai ulang oleh init_eis_db.py (Tahap 1) dan scheduler/API (Tahap 2).

Keputusan yang mengikuti kode aktual (berbeda dari dokumen arahan):
- `tps__orders.total_price` SUDAH termasuk ongkir (mis. 2 x 6.950.000 + 150.000 = 14.050.000),
  sehingga `gross_revenue = total_price - shipping_cost` (omset tanpa ongkir) dan
  `gross_revenue + shipping_revenue = total_price`.
- `fulfillment_method` di data aktual: delivery / pickup / in_store_pos (bukan click_and_collect);
  nilainya disalin apa adanya ke kolom `channel`.
- Status retur yang dihitung "disetujui": approved, received, refunded, completed.
  Retur berstatus `cancelled` tidak dihitung sebagai klaim.
- Alasan retur yang dihitung "cacat": defective_hardware, sensor_defect, optical_issue,
  electronic_failure, gimbal_drift.
- PO berstatus kosong/tidak dikenal (invalid enum) tidak dihitung sebagai PO terbuka.
"""

import re
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta

from sqlalchemy import text

from ..extensions import db
from ..models.eis_models import (
    EisDimBranch,
    EisDimDate,
    EisDimProduct,
    EisEtlRun,
    EisFactInventorySnapshot,
    EisFactPurchaseSnapshot,
    EisFactReturnsDaily,
    EisFactSalesDaily,
)

PO_OVERDUE_DAYS = 21  # PO approved/paid yang belum received dan umurnya > 21 hari = terlambat
ONLINE_BRANCH_CODE = "ONLINE"

APPROVED_RETURN_STATUSES = ("approved", "received", "refunded", "completed")
DEFECT_RETURN_REASONS = (
    "defective_hardware", "sensor_defect", "optical_issue", "electronic_failure", "gimbal_drift",
)

DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]
MONTH_NAMES = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]

_BRANCH_CODE_HINTS = (
    (r"senayan", "JKT-SENAYAN"),
    (r"\bpik\b", "JKT-PIK"),
    (r"dago", "BDG-DAGO"),
    (r"tunjungan", "SBY-TUNJUNGAN"),
    (r"seminyak", "BALI-SEMINYAK"),
    (r"cikarang", "WH-CIKARANG"),
)


# ============================================================================
# UTILITAS
# ============================================================================

def src_engine():
    """Engine database utama (overtone_store). Hanya dipakai untuk membaca."""
    return db.engine


def eis_engine():
    """Engine database EIS (focalpoint_eis)."""
    return db.engines["eis"]


def to_date_key(d):
    return int(d.strftime("%Y%m%d"))


def from_date_key(key):
    s = str(int(key))
    return date(int(s[:4]), int(s[4:6]), int(s[6:8]))


def aging_bucket(days):
    """Sama dengan _calculate_aging_bucket di api/clearance.py (Deadstock Simulator)."""
    if days <= 30:
        return "fresh"
    if days <= 60:
        return "moderate"
    if days <= 90:
        return "slow"
    return "deadstock"


def _branch_code(source_id, name):
    low = (name or "").lower()
    for pattern, code in _BRANCH_CODE_HINTS:
        if re.search(pattern, low):
            return code
    return f"BR-{int(source_id):02d}"


def _int(v):
    return int(v) if v is not None else 0


@contextmanager
def etl_run(job_name, triggered_by="manual", period_from=None, period_to=None):
    """Catat satu job ke eis_etl_runs. Yield dict counter {'extracted': n, 'loaded': n}."""
    counters = {"extracted": 0, "loaded": 0}
    run_code = f"ETL-{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4].upper()}"
    table = EisEtlRun.__table__
    with eis_engine().begin() as conn:
        res = conn.execute(table.insert().values(
            run_code=run_code, job_name=job_name, triggered_by=triggered_by,
            period_from=period_from, period_to=period_to, rows_extracted=0, rows_loaded=0,
            status="running", started_at=datetime.now(),
        ))
        run_id = res.inserted_primary_key[0]
    try:
        yield counters
    except Exception as exc:  # noqa: BLE001 - dicatat lalu dilempar ulang
        with eis_engine().begin() as conn:
            conn.execute(table.update().where(table.c.id == run_id).values(
                status="failed", error_message=str(exc)[:4000], finished_at=datetime.now(),
                rows_extracted=counters["extracted"], rows_loaded=counters["loaded"],
            ))
        raise
    else:
        with eis_engine().begin() as conn:
            conn.execute(table.update().where(table.c.id == run_id).values(
                status="success", finished_at=datetime.now(),
                rows_extracted=counters["extracted"], rows_loaded=counters["loaded"],
            ))


# ============================================================================
# DIMENSI
# ============================================================================

def ensure_dim_date(year_from=None, year_to=None):
    """Isi eis_dim_date: 1 Jan tahun lalu s/d 31 Des tahun depan. Hanya menambah yang belum ada."""
    today = date.today()
    year_from = year_from or today.year - 1
    year_to = year_to or today.year + 1
    start, end = date(year_from, 1, 1), date(year_to, 12, 31)

    table = EisDimDate.__table__
    with eis_engine().begin() as conn:
        existing = {r[0] for r in conn.execute(
            text("SELECT date_key FROM eis_dim_date WHERE date_key BETWEEN :a AND :b"),
            {"a": to_date_key(start), "b": to_date_key(end)},
        )}
        rows, d = [], start
        while d <= end:
            key = to_date_key(d)
            if key not in existing:
                rows.append({
                    "date_key": key,
                    "full_date": d,
                    "day": d.day,
                    "day_name": DAY_NAMES[d.weekday()],
                    "week_of_year": d.isocalendar()[1],
                    "month": d.month,
                    "month_name": MONTH_NAMES[d.month - 1],
                    "quarter": (d.month - 1) // 3 + 1,
                    "year": d.year,
                    "year_month": d.strftime("%Y-%m"),
                    "is_weekend": d.weekday() >= 5,
                })
            d += timedelta(days=1)
        if rows:
            conn.execute(table.insert(), rows)
    return len(rows)


def sync_dimensions():
    """
    Sinkronkan dimensi cabang & produk dari database utama (upsert).
    Return (branch_map, online_key, variant_map, bundle_map).
    """
    now = datetime.now()
    with src_engine().connect() as src:
        branches = src.execute(text(
            "SELECT id, name, branch_type, city, is_active FROM tps__store_branches ORDER BY id"
        )).mappings().all()
        variants = src.execute(text("""
            SELECT v.id AS vid, v.product_id AS pid, v.sku_code, v.variant_name, v.cost_price, v.price,
                   v.is_active AS v_active, p.name AS pname, p.category, p.instrument_type,
                   p.brand_id, b.name AS brand_name
            FROM tps__product_variants v
            JOIN tps__products p ON p.id = v.product_id
            LEFT JOIN kms__brands_suppliers b ON b.id = p.brand_id
            ORDER BY v.id
        """)).mappings().all()
        bundles = src.execute(text(
            "SELECT id, bundle_code, name, bundle_price, total_cogs, is_active FROM tps__bundles ORDER BY id"
        )).mappings().all()

    session = db.session
    session.expire_all()

    # --- cabang ---
    by_source = {b.source_branch_id: b for b in EisDimBranch.query.filter(EisDimBranch.source_branch_id.isnot(None))}
    seen = set()
    for r in branches:
        seen.add(r["id"])
        row = by_source.get(r["id"])
        if row is None:
            row = EisDimBranch(source_branch_id=r["id"])
            session.add(row)
        row.branch_code = _branch_code(r["id"], r["name"])
        row.branch_name = r["name"]
        row.city = r["city"]
        row.branch_type = r["branch_type"]
        row.is_active = bool(r["is_active"])
        row.synced_at = now
    for sid, row in by_source.items():
        if sid not in seen:
            row.is_active = False
    online = EisDimBranch.query.filter_by(branch_code=ONLINE_BRANCH_CODE).first()
    if online is None:
        online = EisDimBranch(source_branch_id=None, branch_code=ONLINE_BRANCH_CODE)
        session.add(online)
    online.branch_name = "Online (Pengiriman Ekspedisi)"
    online.city = "Nasional"
    online.branch_type = "online"
    online.is_active = True
    online.synced_at = now

    # --- produk ---
    existing_variants = {p.source_variant_id: p for p in EisDimProduct.query.filter_by(item_type="variant")}
    existing_bundles = {p.source_bundle_id: p for p in EisDimProduct.query.filter_by(item_type="bundle")}
    for r in variants:
        row = existing_variants.get(r["vid"])
        if row is None:
            row = EisDimProduct(item_type="variant", source_variant_id=r["vid"])
            session.add(row)
        row.source_product_id = r["pid"]
        row.sku_code = r["sku_code"]
        row.product_name = r["pname"]
        row.variant_name = r["variant_name"]
        row.category = r["category"]
        row.instrument_type = r["instrument_type"]
        row.brand_name = r["brand_name"] or "Tanpa Brand"
        row.source_brand_id = r["brand_id"]
        row.current_cost_price = _int(r["cost_price"])
        row.current_price = _int(r["price"])
        row.is_active = bool(r["v_active"])
        row.synced_at = now
    for r in bundles:
        row = existing_bundles.get(r["id"])
        if row is None:
            row = EisDimProduct(item_type="bundle", source_bundle_id=r["id"])
            session.add(row)
        row.sku_code = r["bundle_code"]
        row.product_name = r["name"]
        row.variant_name = None
        row.category = "Rig Bundle"
        row.instrument_type = "Rig Bundle"
        row.brand_name = "Focalpoint Bundle"
        row.current_cost_price = _int(r["total_cogs"])
        row.current_price = _int(r["bundle_price"])
        row.is_active = bool(r["is_active"])
        row.synced_at = now
    session.commit()

    branch_map = {b.source_branch_id: b.branch_key for b in EisDimBranch.query.filter(EisDimBranch.source_branch_id.isnot(None))}
    online_key = EisDimBranch.query.filter_by(branch_code=ONLINE_BRANCH_CODE).one().branch_key
    variant_map = {p.source_variant_id: p.product_key for p in EisDimProduct.query.filter_by(item_type="variant")}
    bundle_map = {p.source_bundle_id: p.product_key for p in EisDimProduct.query.filter_by(item_type="bundle")}
    return branch_map, online_key, variant_map, bundle_map


# ============================================================================
# FAKTA PENJUALAN
# ============================================================================

# Satu SQL agregat: cabang (delivery/NULL -> ONLINE), varian (NULL -> varian pertama produk), HPP varian/bundle.
_SALES_SQL = """
SELECT o.d AS d, o.channel AS channel, o.branch_id AS branch_id, o.bundle_id AS bundle_id, o.rv AS variant_id,
       COUNT(*) AS orders_count,
       SUM(o.quantity) AS units_sold,
       SUM(o.total_price - o.shipping_cost) AS gross_revenue,
       SUM(o.shipping_cost) AS shipping_revenue,
       SUM(o.quantity * CASE WHEN o.bundle_id IS NOT NULL THEN COALESCE(b.total_cogs, 0)
                             ELSE COALESCE(v.cost_price, 0) END) AS cogs
FROM (
    SELECT t.*,
           DATE(COALESCE(t.paid_at, t.created_at)) AS d,
           t.fulfillment_method AS channel,
           CASE WHEN t.fulfillment_method = 'delivery' THEN NULL ELSE t.pickup_branch_id END AS branch_id,
           CASE WHEN t.bundle_id IS NOT NULL THEN NULL
                ELSE COALESCE(t.variant_id, (SELECT MIN(v2.id) FROM tps__product_variants v2
                                             WHERE v2.product_id = t.product_id)) END AS rv
    FROM tps__orders t
    WHERE t.payment_status = 'paid' AND t.order_status <> 'cancelled'
      {date_filter}
) o
LEFT JOIN tps__product_variants v ON v.id = o.rv
LEFT JOIN tps__bundles b ON b.id = o.bundle_id
GROUP BY o.d, o.channel, o.branch_id, o.bundle_id, o.rv
"""


def load_sales(date_from=None, date_to=None, maps=None):
    """
    Load eis_fact_sales_daily dari tps__orders (paid, bukan cancelled).
    Tanpa rentang tanggal = full load (hapus semua baris non-sintetis lalu isi ulang).
    Return (rows_extracted, rows_loaded).
    """
    branch_map, online_key, variant_map, bundle_map = maps or sync_dimensions()
    params, date_filter = {}, ""
    if date_from and date_to:
        date_filter = "AND DATE(COALESCE(t.paid_at, t.created_at)) BETWEEN :a AND :b"
        params = {"a": date_from, "b": date_to}

    with src_engine().connect() as src:
        extracted = src.execute(text(_SALES_SQL.format(date_filter=date_filter)), params).mappings().all()

    now = datetime.now()
    rows, skipped = [], 0
    for r in extracted:
        product_key = bundle_map.get(r["bundle_id"]) if r["bundle_id"] else variant_map.get(r["variant_id"])
        if product_key is None:
            skipped += 1
            continue
        revenue, cogs = _int(r["gross_revenue"]), _int(r["cogs"])
        rows.append({
            "date_key": to_date_key(r["d"]),
            "branch_key": branch_map.get(r["branch_id"], online_key) if r["branch_id"] else online_key,
            "product_key": product_key,
            "channel": r["channel"],
            "orders_count": _int(r["orders_count"]),
            "units_sold": _int(r["units_sold"]),
            "gross_revenue": revenue,
            "shipping_revenue": _int(r["shipping_revenue"]),
            "cogs": cogs,
            "gross_profit": revenue - cogs,
            "is_synthetic": False,
            "loaded_at": now,
        })

    table = EisFactSalesDaily.__table__
    with eis_engine().begin() as conn:
        if date_from and date_to:
            conn.execute(table.delete().where(
                (table.c.is_synthetic == False)  # noqa: E712
                & table.c.date_key.between(to_date_key(date_from), to_date_key(date_to))
            ))
        else:
            conn.execute(table.delete().where(table.c.is_synthetic == False))  # noqa: E712
        if rows:
            conn.execute(table.insert(), rows)
    return len(extracted), len(rows)


# ============================================================================
# FAKTA RETUR
# ============================================================================

_RETURNS_SQL = """
SELECT x.d AS d, x.branch_id AS branch_id, x.bundle_id AS bundle_id, x.rv AS variant_id,
       SUM(x.status <> 'cancelled') AS requested,
       SUM(x.status IN :approved) AS approved,
       SUM(x.status = 'rejected') AS rejected,
       SUM(x.status <> 'cancelled' AND x.reason_code IN :defects) AS defects,
       SUM(CASE WHEN x.status IN :approved THEN COALESCE(x.refund_amount, 0) ELSE 0 END) AS refund_amount
FROM (
    SELECT r.status, r.reason_code, r.refund_amount, DATE(r.created_at) AS d, o.bundle_id,
           CASE WHEN o.fulfillment_method = 'delivery' THEN NULL ELSE o.pickup_branch_id END AS branch_id,
           CASE WHEN o.bundle_id IS NOT NULL THEN NULL
                ELSE COALESCE(o.variant_id, (SELECT MIN(v2.id) FROM tps__product_variants v2
                                             WHERE v2.product_id = o.product_id)) END AS rv
    FROM tps__return_requests r
    JOIN tps__orders o ON o.id = r.order_id
    WHERE 1 = 1 {date_filter}
) x
GROUP BY x.d, x.branch_id, x.bundle_id, x.rv
"""


def load_returns(date_from=None, date_to=None, maps=None):
    from sqlalchemy import bindparam

    branch_map, online_key, variant_map, bundle_map = maps or sync_dimensions()
    params, date_filter = {}, ""
    if date_from and date_to:
        date_filter = "AND DATE(r.created_at) BETWEEN :a AND :b"
        params = {"a": date_from, "b": date_to}
    stmt = text(_RETURNS_SQL.format(date_filter=date_filter)).bindparams(
        bindparam("approved", expanding=True), bindparam("defects", expanding=True),
    )
    params.update({"approved": list(APPROVED_RETURN_STATUSES), "defects": list(DEFECT_RETURN_REASONS)})

    with src_engine().connect() as src:
        extracted = src.execute(stmt, params).mappings().all()

    now = datetime.now()
    rows = []
    for r in extracted:
        product_key = bundle_map.get(r["bundle_id"]) if r["bundle_id"] else variant_map.get(r["variant_id"])
        if product_key is None or _int(r["requested"]) + _int(r["rejected"]) + _int(r["approved"]) == 0:
            continue
        rows.append({
            "date_key": to_date_key(r["d"]),
            "branch_key": branch_map.get(r["branch_id"], online_key) if r["branch_id"] else online_key,
            "product_key": product_key,
            "returns_requested": _int(r["requested"]),
            "returns_approved": _int(r["approved"]),
            "returns_rejected": _int(r["rejected"]),
            "defect_returns": _int(r["defects"]),
            "refund_amount": _int(r["refund_amount"]),
            "is_synthetic": False,
            "loaded_at": now,
        })
    # satu baris per (hari, cabang, produk): gabungkan bila beberapa kombinasi menghasilkan kunci sama
    merged = {}
    for row in rows:
        k = (row["date_key"], row["branch_key"], row["product_key"])
        if k in merged:
            for col in ("returns_requested", "returns_approved", "returns_rejected", "defect_returns", "refund_amount"):
                merged[k][col] += row[col]
        else:
            merged[k] = row
    rows = list(merged.values())

    table = EisFactReturnsDaily.__table__
    with eis_engine().begin() as conn:
        if date_from and date_to:
            conn.execute(table.delete().where(
                (table.c.is_synthetic == False)  # noqa: E712
                & table.c.date_key.between(to_date_key(date_from), to_date_key(date_to))
            ))
        else:
            conn.execute(table.delete().where(table.c.is_synthetic == False))  # noqa: E712
        if rows:
            conn.execute(table.insert(), rows)
    return len(extracted), len(rows)


# ============================================================================
# SNAPSHOT STOK & PO
# ============================================================================

_INVENTORY_SQL = """
SELECT bs.branch_id AS branch_id, bs.variant_id AS variant_id, bs.quantity AS qty,
       v.cost_price AS cost_price, COALESCE(v.stock_in_date, v.created_at) AS stock_in
FROM tps__branch_stocks bs
JOIN tps__product_variants v ON v.id = bs.variant_id
WHERE bs.quantity > 0
UNION ALL
SELECT NULL, v.id, v.stock, v.cost_price, COALESCE(v.stock_in_date, v.created_at)
FROM tps__product_variants v
WHERE v.stock > 0
  AND NOT EXISTS (SELECT 1 FROM tps__branch_stocks b WHERE b.variant_id = v.id)
"""


def snapshot_inventory(snapshot_date=None, maps=None):
    """Snapshot posisi stok pada `snapshot_date` (default hari ini). Stok tanpa rincian cabang -> gudang pusat."""
    snapshot_date = snapshot_date or date.today()
    branch_map, online_key, variant_map, _ = maps or sync_dimensions()
    warehouse = EisDimBranch.query.filter_by(branch_type="warehouse").order_by(EisDimBranch.branch_key).first()

    with src_engine().connect() as src:
        extracted = src.execute(text(_INVENTORY_SQL)).mappings().all()

    now, rows = datetime.now(), {}
    for r in extracted:
        product_key = variant_map.get(r["variant_id"])
        branch_key = branch_map.get(r["branch_id"]) if r["branch_id"] else (warehouse.branch_key if warehouse else None)
        if product_key is None or branch_key is None:
            continue
        stock_in = r["stock_in"].date() if isinstance(r["stock_in"], datetime) else r["stock_in"]
        age = max(0, (snapshot_date - stock_in).days) if stock_in else 0
        key = (branch_key, product_key)
        qty = _int(r["qty"])
        if key in rows:
            rows[key]["qty_on_hand"] += qty
            rows[key]["stock_value_cost"] += qty * _int(r["cost_price"])
            continue
        rows[key] = {
            "date_key": to_date_key(snapshot_date),
            "branch_key": branch_key,
            "product_key": product_key,
            "qty_on_hand": qty,
            "stock_value_cost": qty * _int(r["cost_price"]),
            "aging_days": age,
            "aging_bucket": aging_bucket(age),
            "is_synthetic": False,
            "loaded_at": now,
        }

    table = EisFactInventorySnapshot.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.delete().where(
            (table.c.is_synthetic == False) & (table.c.date_key == to_date_key(snapshot_date))  # noqa: E712
        ))
        if rows:
            conn.execute(table.insert(), list(rows.values()))
    return len(extracted), len(rows)


_PURCHASE_SQL = """
SELECT po.supplier_id AS supplier_id, s.name AS supplier_name,
       SUM(po.status IN ('submitted', 'approved', 'paid')) AS open_count,
       SUM(CASE WHEN po.status IN ('submitted', 'approved', 'paid') THEN po.total_cost ELSE 0 END) AS open_value,
       SUM(po.status IN ('approved', 'paid') AND DATEDIFF(:d, po.created_at) > :overdue) AS overdue_count,
       SUM(CASE WHEN po.status IN ('approved', 'paid') AND DATEDIFF(:d, po.created_at) > :overdue
                THEN po.total_cost ELSE 0 END) AS overdue_value
FROM tps__purchase_orders po
JOIN kms__brands_suppliers s ON s.id = po.supplier_id
GROUP BY po.supplier_id, s.name
"""


def snapshot_purchases(snapshot_date=None):
    """Snapshot posisi PO pengadaan per supplier pada `snapshot_date`."""
    snapshot_date = snapshot_date or date.today()
    with src_engine().connect() as src:
        extracted = src.execute(text(_PURCHASE_SQL), {"d": snapshot_date, "overdue": PO_OVERDUE_DAYS}).mappings().all()

    now = datetime.now()
    rows = [{
        "date_key": to_date_key(snapshot_date),
        "source_supplier_id": r["supplier_id"],
        "supplier_name": r["supplier_name"],
        "po_open_count": _int(r["open_count"]),
        "po_open_value": _int(r["open_value"]),
        "po_overdue_count": _int(r["overdue_count"]),
        "po_overdue_value": _int(r["overdue_value"]),
        "loaded_at": now,
    } for r in extracted]

    table = EisFactPurchaseSnapshot.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.delete().where(table.c.date_key == to_date_key(snapshot_date)))
        if rows:
            conn.execute(table.insert(), rows)
    return len(extracted), len(rows)


# ============================================================================
# ORKESTRASI JOB
# ============================================================================

def full_load(triggered_by="manual", today=None):
    """Sinkron dimensi + load seluruh fakta (penjualan & retur penuh, snapshot stok & PO hari ini)."""
    today = today or date.today()
    with etl_run("full_load", triggered_by, period_to=today) as run:
        ensure_dim_date()
        maps = sync_dimensions()
        for step in (
            lambda: load_sales(maps=maps),
            lambda: load_returns(maps=maps),
            lambda: snapshot_inventory(today, maps=maps),
            lambda: snapshot_purchases(today),
        ):
            extracted, loaded = step()
            run["extracted"] += extracted
            run["loaded"] += loaded
    return run


def incremental(days_back=1, triggered_by="scheduler", today=None):
    """ETL ringan: penjualan & retur H-`days_back` s/d hari ini + snapshot hari ini."""
    today = today or date.today()
    date_from = today - timedelta(days=days_back)
    with etl_run("incremental", triggered_by, period_from=date_from, period_to=today) as run:
        ensure_dim_date()
        maps = sync_dimensions()
        for step in (
            lambda: load_sales(date_from, today, maps=maps),
            lambda: load_returns(date_from, today, maps=maps),
            lambda: snapshot_inventory(today, maps=maps),
            lambda: snapshot_purchases(today),
        ):
            extracted, loaded = step()
            run["extracted"] += extracted
            run["loaded"] += loaded
    return run
