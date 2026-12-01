"""
Perhitungan KPI EIS (Fitur 1: KPI Scorecard vs Target).

Membaca tabel fakta di focalpoint_eis, menghitung KPI level perusahaan, per cabang dan per kategori,
mencocokkan dengan target (eis_kpi_targets), lalu menyimpan hasilnya ke eis_kpi_actuals
(pre-computed supaya dashboard ringan).

Rumus capaian & status (lihat EIS_ARAHAN.md §1.5):
    higher_better : achievement_pct = actual / target x 100
    lower_better  : achievement_pct = target / actual x 100   (actual = 0 -> 100)
    status        : green >= green_threshold_pct, yellow >= yellow_threshold_pct, selain itu red,
                    no_target bila tidak ada target yang cocok
    Periode berjalan (is_period_to_date = 1): target KPI akumulatif (REVENUE, GROSS_PROFIT, ORDERS,
    UNITS_SOLD) dibandingkan prorata = target x hari_berjalan / jumlah_hari_periode.
    hari_berjalan = jumlah hari LENGKAP (s/d kemarin), lihat period_progress(). Pada tanggal 1 nilainya 0,
    sehingga KPI akumulatif belum dibandingkan (achievement NULL) dan tidak memicu alert palsu 0%.
    `target_value` di eis_kpi_actuals menyimpan target PENUH periode (salinan dari eis_kpi_targets).

Catatan desain:
- Untuk KPI akumulatif pada periode berjalan, `prev_period_value`/`change_pct` dibandingkan dengan periode
  sebelumnya pada jumlah hari yang sama (like-for-like), bukan seluruh bulan lalu, supaya perubahan tidak
  tampak turun hanya karena bulan belum selesai. KPI lain memakai nilai penuh periode sebelumnya.
- Baris KPI yang tidak terdefinisi (mis. margin saat omset 0, AOV saat order 0) tidak disimpan.
"""

import random
from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import text

from ..extensions import db
from ..models.eis_models import EisDimKpi, EisKpiTarget
from .eis_etl import (
    eis_engine,
    etl_run,
    to_date_key,
)

ACCUMULATIVE_KPIS = ("REVENUE", "GROSS_PROFIT", "ORDERS", "UNITS_SOLD")

# (kode, nama, deskripsi, perspektif, unit, arah, rumus, per_cabang, per_kategori, urutan)
KPI_CATALOG = [
    ("REVENUE", "Omset Penjualan", "Total omset penjualan (tanpa ongkir) pada periode.",
     "financial", "IDR", "higher_better", "Σ gross_revenue", True, True, 1),
    ("GROSS_PROFIT", "Laba Kotor", "Omset dikurangi harga pokok penjualan (HPP).",
     "financial", "IDR", "higher_better", "Σ gross_profit", True, True, 2),
    ("GROSS_MARGIN", "Margin Kotor", "Persentase laba kotor terhadap omset.",
     "financial", "PCT", "higher_better", "Σ gross_profit / Σ gross_revenue × 100", True, True, 3),
    ("ORDERS", "Jumlah Order", "Jumlah order berbayar pada periode.",
     "customer", "COUNT", "higher_better", "Σ orders_count", True, True, 4),
    ("AOV", "Rata-rata Nilai Order", "Rata-rata omset per order.",
     "customer", "IDR", "higher_better", "Σ gross_revenue / Σ orders_count", True, False, 5),
    ("UNITS_SOLD", "Unit Terjual", "Jumlah unit gear yang terjual.",
     "customer", "COUNT", "higher_better", "Σ units_sold", True, True, 6),
    ("RMA_RATE", "Rasio Klaim Retur", "Persentase klaim retur/garansi terhadap unit terjual.",
     "customer", "PCT", "lower_better", "Σ returns_requested / Σ units_sold × 100", True, True, 7),
    ("DEADSTOCK_VALUE", "Nilai Modal Deadstock", "Nilai modal (HPP) stok berumur lebih dari 90 hari.",
     "internal", "IDR", "lower_better",
     "Σ stock_value_cost where aging_bucket='deadstock' (snapshot terakhir periode)", True, True, 8),
    ("INVENTORY_TURNOVER", "Perputaran Stok", "Berapa kali nilai stok berputar menjadi HPP pada periode.",
     "internal", "RATIO", "higher_better", "Σ cogs periode / rata-rata Σ stock_value_cost snapshot periode",
     False, True, 9),
    ("PO_OVERDUE", "PO Terlambat", "Jumlah PO pengadaan yang melewati batas waktu penerimaan.",
     "internal", "COUNT", "lower_better", "po_overdue_count snapshot terakhir periode", False, False, 10),
]


# ============================================================================
# KATALOG & PERIODE
# ============================================================================

def seed_kpi_catalog():
    """Upsert katalog KPI awal. Return jumlah KPI di katalog."""
    existing = {k.kpi_code: k for k in EisDimKpi.query.all()}
    for code, name, desc, persp, unit, direction, formula, br, cat, order in KPI_CATALOG:
        row = existing.get(code)
        if row is None:
            row = EisDimKpi(kpi_code=code, is_active=True)
            db.session.add(row)
        row.kpi_name, row.description, row.perspective = name, desc, persp
        row.unit, row.direction, row.formula = unit, direction, formula
        row.supports_branch, row.supports_category, row.display_order = br, cat, order
    db.session.commit()
    return len(KPI_CATALOG)


def _add_months(d, n):
    m = d.month - 1 + n
    year, month = d.year + m // 12, m % 12 + 1
    return date(year, month, min(d.day, monthrange(year, month)[1]))


def normalize_period_start(period_type, d):
    if period_type == "monthly":
        return d.replace(day=1)
    if period_type == "quarterly":
        return date(d.year, ((d.month - 1) // 3) * 3 + 1, 1)
    if period_type == "yearly":
        return date(d.year, 1, 1)
    raise ValueError(f"period_type tidak dikenal: {period_type}")


def shift_period(period_type, start, n):
    """Geser `n` periode (negatif = mundur) dari awal periode `start`."""
    step = {"monthly": 1, "quarterly": 3, "yearly": 12}[period_type]
    return _add_months(start, step * n)


def period_bounds(period_type, start):
    nxt = shift_period(period_type, start, 1)
    return start, nxt - timedelta(days=1)


def _dec(x, places=2):
    return Decimal(str(round(float(x), places)))


def _clamp(x, limit):
    return max(-limit, min(limit, x))


# ============================================================================
# NILAI KPI DARI TABEL FAKTA
# ============================================================================

def _scope_rows(conn, sql, params):
    return conn.execute(text(sql), params).all()


def _values(conn, a, b, kpis):
    """
    Hitung nilai semua KPI aktif untuk rentang tanggal [a, b].
    Return dict {(kpi_code, branch_key|None, category|None): nilai float}.
    """
    p = {"a": to_date_key(a), "b": to_date_key(b)}
    out = {}

    # --- penjualan & retur per scope ---
    def metrics_template():
        return {"orders": 0, "units": 0, "rev": 0, "gp": 0, "cogs": 0, "returns": 0, "has_sales": False}

    m = {}  # (branch_key, category) -> metrics

    def put(scope, **vals):
        d = m.setdefault(scope, metrics_template())
        for k, v in vals.items():
            d[k] = int(v or 0)
        return d

    sales_cols = ("COALESCE(SUM(f.orders_count),0), COALESCE(SUM(f.units_sold),0), "
                  "COALESCE(SUM(f.gross_revenue),0), COALESCE(SUM(f.gross_profit),0), COALESCE(SUM(f.cogs),0)")
    row = conn.execute(text(f"SELECT {sales_cols} FROM eis_fact_sales_daily f WHERE f.date_key BETWEEN :a AND :b"), p).one()
    put((None, None), orders=row[0], units=row[1], rev=row[2], gp=row[3], cogs=row[4])["has_sales"] = True
    for r in _scope_rows(conn, f"SELECT f.branch_key, {sales_cols} FROM eis_fact_sales_daily f "
                               "WHERE f.date_key BETWEEN :a AND :b GROUP BY f.branch_key", p):
        put((r[0], None), orders=r[1], units=r[2], rev=r[3], gp=r[4], cogs=r[5])["has_sales"] = True
    for r in _scope_rows(conn, f"SELECT d.category, {sales_cols} FROM eis_fact_sales_daily f "
                               "JOIN eis_dim_product d ON d.product_key = f.product_key "
                               "WHERE f.date_key BETWEEN :a AND :b GROUP BY d.category", p):
        put((None, r[0]), orders=r[1], units=r[2], rev=r[3], gp=r[4], cogs=r[5])["has_sales"] = True

    row = conn.execute(text("SELECT COALESCE(SUM(returns_requested),0) FROM eis_fact_returns_daily "
                            "WHERE date_key BETWEEN :a AND :b"), p).one()
    put((None, None))["returns"] = int(row[0])
    for r in _scope_rows(conn, "SELECT branch_key, COALESCE(SUM(returns_requested),0) FROM eis_fact_returns_daily "
                               "WHERE date_key BETWEEN :a AND :b GROUP BY branch_key", p):
        put((r[0], None))["returns"] = int(r[1])
    for r in _scope_rows(conn, "SELECT d.category, COALESCE(SUM(f.returns_requested),0) FROM eis_fact_returns_daily f "
                               "JOIN eis_dim_product d ON d.product_key = f.product_key "
                               "WHERE f.date_key BETWEEN :a AND :b GROUP BY d.category", p):
        put((None, r[0]))["returns"] = int(r[1])

    # --- stok: snapshot terakhir dalam periode + rata-rata nilai stok ---
    sdate = conn.execute(text("SELECT MAX(date_key) FROM eis_fact_inventory_snapshot "
                              "WHERE date_key BETWEEN :a AND :b"), p).scalar()
    inv = {}  # scope -> (total, dead)
    avg_stock = {}  # scope -> rata-rata nilai stok
    if sdate:
        ps = {"s": sdate}
        tot_cols = "COALESCE(SUM(i.stock_value_cost),0), COALESCE(SUM(CASE WHEN i.aging_bucket='deadstock' THEN i.stock_value_cost ELSE 0 END),0)"
        r = conn.execute(text(f"SELECT {tot_cols} FROM eis_fact_inventory_snapshot i WHERE i.date_key = :s"), ps).one()
        inv[(None, None)] = (int(r[0]), int(r[1]))
        for r in _scope_rows(conn, f"SELECT i.branch_key, {tot_cols} FROM eis_fact_inventory_snapshot i "
                                   "WHERE i.date_key = :s GROUP BY i.branch_key", ps):
            inv[(r[0], None)] = (int(r[1]), int(r[2]))
        for r in _scope_rows(conn, f"SELECT d.category, {tot_cols} FROM eis_fact_inventory_snapshot i "
                                   "JOIN eis_dim_product d ON d.product_key = i.product_key "
                                   "WHERE i.date_key = :s GROUP BY d.category", ps):
            inv[(None, r[0])] = (int(r[1]), int(r[2]))
        r = conn.execute(text("SELECT AVG(v) FROM (SELECT SUM(stock_value_cost) AS v FROM eis_fact_inventory_snapshot "
                              "WHERE date_key BETWEEN :a AND :b GROUP BY date_key) t"), p).scalar()
        avg_stock[(None, None)] = float(r or 0)
        for r in _scope_rows(conn, "SELECT cat, AVG(v) FROM (SELECT d.category AS cat, SUM(i.stock_value_cost) AS v "
                                   "FROM eis_fact_inventory_snapshot i JOIN eis_dim_product d ON d.product_key = i.product_key "
                                   "WHERE i.date_key BETWEEN :a AND :b GROUP BY d.category, i.date_key) t GROUP BY cat", p):
            avg_stock[(None, r[0])] = float(r[1] or 0)

    po_overdue = None
    pdate = conn.execute(text("SELECT MAX(date_key) FROM eis_fact_purchase_snapshot "
                              "WHERE date_key BETWEEN :a AND :b"), p).scalar()
    if pdate:
        po_overdue = int(conn.execute(text("SELECT COALESCE(SUM(po_overdue_count),0) FROM eis_fact_purchase_snapshot "
                                           "WHERE date_key = :d"), {"d": pdate}).scalar() or 0)

    # --- himpunan cabang & kategori yang dihitung ---
    sales_branches = {r[0] for r in conn.execute(text(
        "SELECT branch_key FROM eis_dim_branch WHERE is_active = 1 AND branch_type <> 'warehouse'"))}
    sales_branches |= {s[0] for s in m if s[0] is not None}
    inv_branches = {s[0] for s in inv if s[0] is not None}
    categories = {s[1] for s in m if s[1] is not None} | {s[1] for s in inv if s[1] is not None}

    for code, kpi in kpis.items():
        scopes = [(None, None)]
        if kpi.supports_branch:
            scopes += [(bk, None) for bk in sorted(sales_branches | (inv_branches if code == "DEADSTOCK_VALUE" else set()))]
        if kpi.supports_category:
            scopes += [(None, c) for c in sorted(categories)]

        for scope in scopes:
            d = m.get(scope) or metrics_template()
            value = None
            if code == "REVENUE":
                value = d["rev"]
            elif code == "GROSS_PROFIT":
                value = d["gp"]
            elif code == "GROSS_MARGIN":
                value = d["gp"] / d["rev"] * 100 if d["rev"] > 0 else None
            elif code == "ORDERS":
                value = d["orders"]
            elif code == "AOV":
                value = d["rev"] / d["orders"] if d["orders"] > 0 else None
            elif code == "UNITS_SOLD":
                value = d["units"]
            elif code == "RMA_RATE":
                value = d["returns"] / d["units"] * 100 if d["units"] > 0 else None
            elif code == "DEADSTOCK_VALUE":
                value = inv[scope][1] if scope in inv else None
            elif code == "INVENTORY_TURNOVER":
                avg = avg_stock.get(scope)
                value = d["cogs"] / avg if avg and avg > 0 else None
            elif code == "PO_OVERDUE":
                value = po_overdue if scope == (None, None) else None
            if value is not None:
                out[(code, scope[0], scope[1])] = float(value)
    return out


# ============================================================================
# HITUNG & SIMPAN
# ============================================================================

def _status(achievement, green, yellow):
    if achievement is None:
        return "no_target"
    if achievement >= float(green):
        return "green"
    if achievement >= float(yellow):
        return "yellow"
    return "red"


def period_progress(period_type, period_start, today=None):
    """
    Return (is_period_to_date, days_elapsed, days_total) untuk satu periode.
    days_elapsed = hari LENGKAP s/d kemarin (data hari ini belum lengkap, ETL harian jalan 01:00).
    Dipakai bersama oleh perhitungan KPI dan API EIS supaya angka prorata selalu sama.
    """
    today = today or date.today()
    p_start, p_end = period_bounds(period_type, period_start)
    total = (p_end - p_start).days + 1
    is_ptd = p_end >= today
    elapsed = max(0, min(total, (today - p_start).days)) if is_ptd else total
    return is_ptd, elapsed, total


def _compute_period(period_type, period_start, today):
    """Hitung & simpan KPI satu periode. Return jumlah baris yang disimpan."""
    p_start, p_end = period_bounds(period_type, period_start)
    if p_start > today:
        return 0
    is_ptd, elapsed, total_days = period_progress(period_type, p_start, today)

    # Akhiri transaksi ORM lama (REPEATABLE READ) agar katalog yang diubah lewat jalur lain terbaca
    db.session.commit()
    db.session.expire_all()
    kpis = {k.kpi_code: k for k in EisDimKpi.query.filter_by(is_active=True).order_by(EisDimKpi.display_order)}
    if not kpis:
        raise RuntimeError("Katalog KPI kosong. Jalankan seed_kpi_catalog() terlebih dahulu.")

    prev_start = shift_period(period_type, p_start, -1)
    prev_end = p_start - timedelta(days=1)

    with eis_engine().connect() as conn:
        cur = _values(conn, p_start, p_end, kpis)
        prev_full = _values(conn, prev_start, prev_end, kpis)
        prev_ptd = {}
        if is_ptd and elapsed > 0:
            prev_ptd = _values(conn, prev_start, min(prev_end, prev_start + timedelta(days=elapsed - 1)), kpis)

    # target dibaca lewat koneksi baru (bukan sesi ORM) supaya selalu melihat data terbaru
    with eis_engine().connect() as conn:
        target_rows = conn.execute(text(
            "SELECT kpi_code, branch_key, category, target_value, green_threshold_pct, yellow_threshold_pct "
            "FROM eis_kpi_targets WHERE period_type = :t AND period_start = :s"), {"t": period_type, "s": p_start}).all()
    targets = {(r[0], r[1], r[2]): r for r in target_rows}

    now = datetime.now()
    rows = []
    for key, actual in cur.items():
        code, branch_key, category = key
        kpi = kpis[code]
        use_ptd_prev = is_ptd and code in ACCUMULATIVE_KPIS
        prev = (prev_ptd if use_ptd_prev else prev_full).get(key)
        change = None
        if prev not in (None, 0):
            change = _clamp((actual - prev) / abs(prev) * 100, 99999.99)

        target = targets.get(key)
        achievement, status, target_value = None, "no_target", None
        if target is not None:
            target_value = float(target[3])
            effective = target_value * elapsed / total_days if (is_ptd and code in ACCUMULATIVE_KPIS) else target_value
            if is_ptd and code in ACCUMULATIVE_KPIS and elapsed == 0:
                achievement = None  # belum ada hari lengkap untuk dibandingkan
            elif kpi.direction == "higher_better":
                achievement = actual / effective * 100 if effective > 0 else None
            else:
                achievement = 100.0 if actual == 0 else target_value / actual * 100
            if achievement is not None:
                achievement = _clamp(achievement, 99999.99)
            status = _status(achievement, target[4], target[5])

        rows.append({
            "kpi_code": code,
            "period_type": period_type,
            "period_start": p_start,
            "period_end": p_end,
            "branch_key": branch_key,
            "category": category,
            "actual_value": _dec(actual),
            "target_value": _dec(target_value) if target_value is not None else None,
            "achievement_pct": _dec(achievement) if achievement is not None else None,
            "status": status,
            "prev_period_value": _dec(prev) if prev is not None else None,
            "change_pct": _dec(change) if change is not None else None,
            "is_period_to_date": is_ptd,
            "computed_at": now,
        })

    from ..models.eis_models import EisKpiActual
    table = EisKpiActual.__table__
    with eis_engine().begin() as conn:
        # keunikan baris level perusahaan (NULL) dijaga di sini: ganti seluruh baris periode ini
        conn.execute(table.delete().where(
            (table.c.period_type == period_type) & (table.c.period_start == p_start)
        ))
        if rows:
            conn.execute(table.insert(), rows)
    return len(rows)


def compute_kpis(period_type="monthly", period_start=None, today=None, triggered_by="manual"):
    """Hitung KPI untuk satu periode (default bulan berjalan) dan simpan ke eis_kpi_actuals."""
    today = today or date.today()
    p_start = normalize_period_start(period_type, period_start or today)
    p_start, p_end = period_bounds(period_type, p_start)
    with etl_run("kpi_compute", triggered_by, p_start, p_end) as run:
        n = _compute_period(period_type, p_start, today)
        run["extracted"] = run["loaded"] = n
    return n


def compute_range(period_type="monthly", periods_back=12, today=None, triggered_by="manual"):
    """Hitung KPI untuk `periods_back` periode terakhir + periode berjalan. Return total baris."""
    today = today or date.today()
    current = normalize_period_start(period_type, today)
    first = shift_period(period_type, current, -periods_back)
    total = 0
    with etl_run("kpi_compute", triggered_by, first, period_bounds(period_type, current)[1]) as run:
        for i in range(periods_back + 1):
            total += _compute_period(period_type, shift_period(period_type, first, i), today)
        run["extracted"] = run["loaded"] = total
    return total


# ============================================================================
# SEED TARGET DEMO (§1.6.3)
# ============================================================================

def _round_target(value, unit):
    if unit == "IDR":
        return float(round(value, -5))
    if unit == "COUNT":
        return float(max(1, round(value)))
    return round(float(value), 2)


def seed_demo_targets(today=None, rng_seed=42):
    """
    Seed target bulanan (12 bulan lalu s/d +2 bulan) bila belum ada. Tidak menimpa target yang sudah ada.

    - Perusahaan: REVENUE, GROSS_MARGIN, ORDERS, RMA_RATE, DEADSTOCK_VALUE.
      target = rata-rata aktual (maks. 3 bulan lengkap sebelumnya) x faktor.
      KPI higher_better: faktor 1,05-1,10. KPI lower_better (RMA_RATE, DEADSTOCK_VALUE) memakai
      faktor penurunan 0,90-0,97 agar target tetap menantang.
    - Per cabang: REVENUE = target perusahaan x kontribusi historis cabang x 1,10. Kontribusi historis =
      porsi omset cabang pada SEMUA bulan lengkap sebelumnya (bukan hanya 3 bulan terakhir), seperti
      target tahunan yang ditetapkan di muka, sehingga cabang yang menurun tidak otomatis "menurunkan" targetnya.
    Return jumlah target baru.
    """
    today = today or date.today()
    rng = random.Random(rng_seed)
    current = today.replace(day=1)
    months = [shift_period("monthly", current, i) for i in range(-12, 3)]
    kpi_meta = {k.kpi_code: k for k in EisDimKpi.query.all()}
    company_kpis = ["REVENUE", "GROSS_MARGIN", "ORDERS", "RMA_RATE", "DEADSTOCK_VALUE"]

    with eis_engine().connect() as conn:
        company = {(r[0], r[1]): float(r[2]) for r in conn.execute(text(
            "SELECT kpi_code, period_start, actual_value FROM eis_kpi_actuals "
            "WHERE period_type='monthly' AND branch_key IS NULL AND category IS NULL "
            "AND is_period_to_date = 0"))}
        branch_rev = {(r[0], r[1]): float(r[2]) for r in conn.execute(text(
            "SELECT branch_key, period_start, actual_value FROM eis_kpi_actuals "
            "WHERE period_type='monthly' AND kpi_code='REVENUE' AND branch_key IS NOT NULL "
            "AND category IS NULL AND is_period_to_date = 0"))}
        existing = {(r[0], r[1], r[2], r[3]) for r in conn.execute(text(
            "SELECT kpi_code, period_start, branch_key, category FROM eis_kpi_targets WHERE period_type='monthly'"))}

    def prior_months(target_month, n=3):
        """Maksimal n bulan lengkap sebelum target_month (dan sebelum bulan berjalan)."""
        out, m = [], shift_period("monthly", target_month, -1)
        limit = shift_period("monthly", current, -1)  # bulan lengkap terakhir
        if m > limit:
            m = limit
        while len(out) < n and m >= months[0]:
            out.append(m)
            m = shift_period("monthly", m, -1)
        return out

    def all_prior_months(target_month):
        """Semua bulan lengkap sebelum target_month dan sebelum bulan berjalan (mulai bulan pertama)."""
        limit = shift_period("monthly", current, -1)
        return [m for m in months if m < target_month and m <= limit]

    created, now = 0, datetime.now()
    new_rows, company_targets = [], {}

    def is_new(code, month, branch_key=None, category=None):
        return (code, month, branch_key, category) not in existing

    for code in company_kpis:
        meta = kpi_meta.get(code)
        if meta is None:
            continue
        for month in months:
            prev = [company[(code, mm)] for mm in prior_months(month) if (code, mm) in company]
            if not prev:
                own = company.get((code, month))
                if own is None:
                    continue
                prev = [own]
            base = sum(prev) / len(prev)
            factor = rng.uniform(0.90, 0.97) if meta.direction == "lower_better" else rng.uniform(1.05, 1.10)
            value = _round_target(base * factor, meta.unit)
            company_targets[(code, month)] = value
            if is_new(code, month):
                p_start, p_end = period_bounds("monthly", month)
                new_rows.append({
                    "kpi_code": code, "period_type": "monthly", "period_start": p_start, "period_end": p_end,
                    "branch_key": None, "category": None, "target_value": _dec(value),
                    "green_threshold_pct": Decimal("100"), "yellow_threshold_pct": Decimal("85"),
                    "notes": "Target demo (seed)", "set_by_staff_id": None, "created_at": now, "updated_at": now,
                })

    branches = sorted({k[0] for k in branch_rev})
    for month in months:
        company_target = company_targets.get(("REVENUE", month))
        if not company_target:
            continue
        hist = all_prior_months(month) or [month]
        total_hist = sum(company.get(("REVENUE", mm), 0) for mm in hist)
        for bk in branches:
            if not is_new("REVENUE", month, bk):
                continue
            branch_hist = sum(branch_rev.get((bk, mm), 0) for mm in hist)
            if total_hist <= 0 or branch_hist <= 0:
                continue
            value = _round_target(company_target * (branch_hist / total_hist) * 1.10, "IDR")
            p_start, p_end = period_bounds("monthly", month)
            new_rows.append({
                "kpi_code": "REVENUE", "period_type": "monthly", "period_start": p_start, "period_end": p_end,
                "branch_key": bk, "category": None, "target_value": _dec(value),
                "green_threshold_pct": Decimal("100"), "yellow_threshold_pct": Decimal("85"),
                "notes": "Target cabang demo (seed)", "set_by_staff_id": None, "created_at": now, "updated_at": now,
            })

    if new_rows:
        with eis_engine().begin() as conn:
            conn.execute(EisKpiTarget.__table__.insert(), new_rows)
        created = len(new_rows)
    return created
