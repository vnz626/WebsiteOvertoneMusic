"""
Model database kedua: `focalpoint_eis` (data mart EIS / Executive Information System).

Semua model memakai `__bind_key__ = "eis"` sehingga tersimpan di database `focalpoint_eis`
(lihat SQLALCHEMY_BINDS di app/config.py), terpisah dari database operasional `overtone_store`.

Aturan:
- Tidak ada foreign key lintas database. Relasi ke data utama disimpan sebagai `source_*_id`.
- FK di dalam database EIS boleh (dimensi <- fakta, KPI, alert).
- Struktur star schema: 4 dimensi (eis_dim_*), 4 fakta (eis_fact_*), 2 KPI (eis_kpi_*),
  2 alert (eis_alert_rules, eis_alerts) dan 1 log ETL (eis_etl_runs) = 13 tabel.

Catatan MySQL: UNIQUE index tidak menganggap NULL sama. Untuk tabel yang unique-nya memuat kolom
nullable (eis_kpi_targets, eis_kpi_actuals), keunikan baris level perusahaan (branch/category NULL)
dijaga oleh kode (services/eis_kpi.py dan API Tahap 2), bukan oleh index.
"""

from datetime import datetime

from sqlalchemy.dialects.mysql import TINYINT

from ..extensions import db

EIS_BIND = "eis"


class _EisBase(db.Model):
    __abstract__ = True
    __bind_key__ = EIS_BIND


# ============================================================================
# A. TABEL DIMENSI
# ============================================================================

class EisDimDate(_EisBase):
    """Kalender: dasar drill-down waktu (tahun > kuartal > bulan > minggu > hari)."""
    __tablename__ = "eis_dim_date"

    date_key = db.Column(db.Integer, primary_key=True, autoincrement=False)  # YYYYMMDD
    full_date = db.Column(db.Date, nullable=False, unique=True)
    day = db.Column(TINYINT, nullable=False)
    day_name = db.Column(db.String(10), nullable=False)
    week_of_year = db.Column(TINYINT, nullable=False)
    month = db.Column(TINYINT, nullable=False)
    month_name = db.Column(db.String(12), nullable=False)
    quarter = db.Column(TINYINT, nullable=False)
    year = db.Column(db.SmallInteger, nullable=False)
    year_month = db.Column(db.CHAR(7), nullable=False, index=True)  # 2026-11
    is_weekend = db.Column(db.Boolean, nullable=False, default=False)


class EisDimBranch(_EisBase):
    """Cabang + kanal. Baris virtual `ONLINE` menampung order pengiriman ekspedisi."""
    __tablename__ = "eis_dim_branch"

    branch_key = db.Column(db.Integer, primary_key=True, autoincrement=True)
    source_branch_id = db.Column(db.Integer, nullable=True, unique=True)  # tps__store_branches.id
    branch_code = db.Column(db.String(30), nullable=False, unique=True)
    branch_name = db.Column(db.String(100), nullable=False)
    city = db.Column(db.String(100), nullable=False)
    branch_type = db.Column(db.String(20), nullable=False)  # showroom / flagship / warehouse / online
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    synced_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


class EisDimProduct(_EisBase):
    """Produk level SKU (varian) dan bundle."""
    __tablename__ = "eis_dim_product"

    product_key = db.Column(db.Integer, primary_key=True, autoincrement=True)
    item_type = db.Column(db.String(10), nullable=False)  # variant / bundle
    source_variant_id = db.Column(db.Integer, nullable=True)
    source_product_id = db.Column(db.Integer, nullable=True)
    source_bundle_id = db.Column(db.Integer, nullable=True)
    sku_code = db.Column(db.String(100), nullable=False)
    product_name = db.Column(db.String(200), nullable=False)
    variant_name = db.Column(db.String(100), nullable=True)
    category = db.Column(db.String(100), nullable=False)
    instrument_type = db.Column(db.String(100), nullable=False)
    brand_name = db.Column(db.String(100), nullable=False)
    source_brand_id = db.Column(db.Integer, nullable=True)
    current_cost_price = db.Column(db.BigInteger, nullable=False, default=0)
    current_price = db.Column(db.BigInteger, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    synced_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("item_type", "source_variant_id", "source_bundle_id", name="uq_eis_dim_product_source"),
        db.Index("ix_eis_dim_product_category", "category"),
        db.Index("ix_eis_dim_product_brand", "brand_name"),
    )


class EisDimKpi(_EisBase):
    """Katalog KPI."""
    __tablename__ = "eis_dim_kpi"

    kpi_code = db.Column(db.String(30), primary_key=True)
    kpi_name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text, nullable=True)
    perspective = db.Column(db.String(20), nullable=False)  # financial / customer / internal
    unit = db.Column(db.String(10), nullable=False)  # IDR / PCT / COUNT / RATIO
    direction = db.Column(db.String(15), nullable=False)  # higher_better / lower_better
    formula = db.Column(db.String(255), nullable=True)
    supports_branch = db.Column(db.Boolean, nullable=False, default=False)
    supports_category = db.Column(db.Boolean, nullable=False, default=False)
    display_order = db.Column(TINYINT, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)


# ============================================================================
# B. TABEL FAKTA
# ============================================================================

class EisFactSalesDaily(_EisBase):
    """Grain: 1 hari x 1 cabang x 1 produk x 1 kanal."""
    __tablename__ = "eis_fact_sales_daily"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    date_key = db.Column(db.Integer, db.ForeignKey("eis_dim_date.date_key"), nullable=False)
    branch_key = db.Column(db.Integer, db.ForeignKey("eis_dim_branch.branch_key"), nullable=False)
    product_key = db.Column(db.Integer, db.ForeignKey("eis_dim_product.product_key"), nullable=False)
    channel = db.Column(db.String(20), nullable=False)  # delivery / pickup / click_and_collect / in_store_pos
    orders_count = db.Column(db.Integer, nullable=False, default=0)
    units_sold = db.Column(db.Integer, nullable=False, default=0)
    gross_revenue = db.Column(db.BigInteger, nullable=False, default=0)
    shipping_revenue = db.Column(db.BigInteger, nullable=False, default=0)
    cogs = db.Column(db.BigInteger, nullable=False, default=0)
    gross_profit = db.Column(db.BigInteger, nullable=False, default=0)
    is_synthetic = db.Column(db.Boolean, nullable=False, default=False)
    loaded_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("date_key", "branch_key", "product_key", "channel", "is_synthetic", name="uq_eis_sales_grain"),
        db.Index("ix_eis_sales_date_branch", "date_key", "branch_key"),
        db.Index("ix_eis_sales_product", "product_key"),
    )


class EisFactInventorySnapshot(_EisBase):
    """Grain: 1 hari x 1 cabang x 1 varian (posisi stok untuk deadstock & perputaran stok)."""
    __tablename__ = "eis_fact_inventory_snapshot"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    date_key = db.Column(db.Integer, db.ForeignKey("eis_dim_date.date_key"), nullable=False)
    branch_key = db.Column(db.Integer, db.ForeignKey("eis_dim_branch.branch_key"), nullable=False)
    product_key = db.Column(db.Integer, db.ForeignKey("eis_dim_product.product_key"), nullable=False)
    qty_on_hand = db.Column(db.Integer, nullable=False, default=0)
    stock_value_cost = db.Column(db.BigInteger, nullable=False, default=0)
    aging_days = db.Column(db.Integer, nullable=False, default=0)
    aging_bucket = db.Column(db.String(15), nullable=False)  # fresh / moderate / slow / deadstock
    is_synthetic = db.Column(db.Boolean, nullable=False, default=False)
    loaded_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("date_key", "branch_key", "product_key", "is_synthetic", name="uq_eis_inventory_grain"),
        db.Index("ix_eis_inventory_bucket", "date_key", "aging_bucket"),
    )


class EisFactReturnsDaily(_EisBase):
    """Grain: 1 hari x 1 cabang x 1 produk (klaim retur/garansi)."""
    __tablename__ = "eis_fact_returns_daily"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    date_key = db.Column(db.Integer, db.ForeignKey("eis_dim_date.date_key"), nullable=False)
    branch_key = db.Column(db.Integer, db.ForeignKey("eis_dim_branch.branch_key"), nullable=False)
    product_key = db.Column(db.Integer, db.ForeignKey("eis_dim_product.product_key"), nullable=False)
    returns_requested = db.Column(db.Integer, nullable=False, default=0)
    returns_approved = db.Column(db.Integer, nullable=False, default=0)
    returns_rejected = db.Column(db.Integer, nullable=False, default=0)
    defect_returns = db.Column(db.Integer, nullable=False, default=0)
    refund_amount = db.Column(db.BigInteger, nullable=False, default=0)
    is_synthetic = db.Column(db.Boolean, nullable=False, default=False)
    loaded_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("date_key", "branch_key", "product_key", "is_synthetic", name="uq_eis_returns_grain"),
    )


class EisFactPurchaseSnapshot(_EisBase):
    """Grain: 1 hari x 1 supplier (posisi PO pengadaan untuk alert PO terlambat)."""
    __tablename__ = "eis_fact_purchase_snapshot"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    date_key = db.Column(db.Integer, db.ForeignKey("eis_dim_date.date_key"), nullable=False)
    source_supplier_id = db.Column(db.Integer, nullable=False)  # kms__brands_suppliers.id
    supplier_name = db.Column(db.String(100), nullable=False)
    po_open_count = db.Column(db.Integer, nullable=False, default=0)
    po_open_value = db.Column(db.BigInteger, nullable=False, default=0)
    po_overdue_count = db.Column(db.Integer, nullable=False, default=0)
    po_overdue_value = db.Column(db.BigInteger, nullable=False, default=0)
    loaded_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("date_key", "source_supplier_id", name="uq_eis_purchase_grain"),
    )


# ============================================================================
# C. TABEL KPI (Fitur 1: Scorecard vs Target)
# ============================================================================

class EisKpiTarget(_EisBase):
    """Target yang ditetapkan Owner. branch_key/category NULL = level perusahaan / semua kategori."""
    __tablename__ = "eis_kpi_targets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    kpi_code = db.Column(db.String(30), db.ForeignKey("eis_dim_kpi.kpi_code"), nullable=False)
    period_type = db.Column(db.String(10), nullable=False)  # monthly / quarterly / yearly
    period_start = db.Column(db.Date, nullable=False)
    period_end = db.Column(db.Date, nullable=False)
    branch_key = db.Column(db.Integer, nullable=True)
    category = db.Column(db.String(100), nullable=True)
    target_value = db.Column(db.Numeric(18, 2), nullable=False)
    green_threshold_pct = db.Column(db.Numeric(5, 2), nullable=False, default=100)
    yellow_threshold_pct = db.Column(db.Numeric(5, 2), nullable=False, default=85)
    notes = db.Column(db.String(255), nullable=True)
    set_by_staff_id = db.Column(db.Integer, nullable=True)  # oas__staff.id (tanpa FK lintas DB)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("kpi_code", "period_type", "period_start", "branch_key", "category", name="uq_eis_target_scope"),
        db.Index("ix_eis_target_period", "period_type", "period_start"),
    )


class EisKpiActual(_EisBase):
    """Hasil hitung KPI (pre-computed supaya dashboard ringan)."""
    __tablename__ = "eis_kpi_actuals"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    kpi_code = db.Column(db.String(30), db.ForeignKey("eis_dim_kpi.kpi_code"), nullable=False)
    period_type = db.Column(db.String(10), nullable=False)
    period_start = db.Column(db.Date, nullable=False)
    period_end = db.Column(db.Date, nullable=False)
    branch_key = db.Column(db.Integer, nullable=True)  # NULL = level perusahaan
    category = db.Column(db.String(100), nullable=True)  # NULL = semua kategori
    actual_value = db.Column(db.Numeric(18, 2), nullable=False)
    target_value = db.Column(db.Numeric(18, 2), nullable=True)
    achievement_pct = db.Column(db.Numeric(7, 2), nullable=True)
    status = db.Column(db.String(10), nullable=False, default="no_target")  # green / yellow / red / no_target
    prev_period_value = db.Column(db.Numeric(18, 2), nullable=True)
    change_pct = db.Column(db.Numeric(7, 2), nullable=True)
    is_period_to_date = db.Column(db.Boolean, nullable=False, default=False)
    computed_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    __table_args__ = (
        db.UniqueConstraint("kpi_code", "period_type", "period_start", "branch_key", "category", name="uq_eis_actual_scope"),
        db.Index("ix_eis_actual_period", "period_type", "period_start"),
    )


# ============================================================================
# D. TABEL EXCEPTION REPORTING (Fitur 3)
# ============================================================================

class EisAlertRule(_EisBase):
    """Aturan pengecualian. `scope_level` boleh berisi beberapa level dipisah koma (mis. 'company,branch')."""
    __tablename__ = "eis_alert_rules"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    rule_code = db.Column(db.String(40), nullable=False, unique=True)
    rule_name = db.Column(db.String(150), nullable=False)
    kpi_code = db.Column(db.String(30), db.ForeignKey("eis_dim_kpi.kpi_code"), nullable=True)
    metric = db.Column(db.String(40), nullable=False)  # achievement_pct, change_pct, actual_value, po_overdue_count
    operator = db.Column(db.String(5), nullable=False)  # < <= > >=
    threshold_value = db.Column(db.Numeric(18, 2), nullable=False)
    scope_level = db.Column(db.String(15), nullable=False)  # company / branch / category / supplier
    period_type = db.Column(db.String(10), nullable=False, default="monthly")  # monthly / daily
    severity = db.Column(db.String(10), nullable=False, default="warning")  # info / warning / critical
    notify_channels = db.Column(db.JSON, nullable=True)  # mis. ["in_app","whatsapp"] (dipakai Tahap 2)
    cooldown_hours = db.Column(db.Integer, nullable=False, default=24)
    message_template = db.Column(db.String(255), nullable=False)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class EisAlert(_EisBase):
    """Histori pengecualian yang terdeteksi."""
    __tablename__ = "eis_alerts"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    alert_code = db.Column(db.String(40), nullable=False, unique=True)  # EIS-ALT-20261120-0007
    rule_id = db.Column(db.Integer, db.ForeignKey("eis_alert_rules.id"), nullable=False)
    severity = db.Column(db.String(10), nullable=False)
    scope_level = db.Column(db.String(15), nullable=False)
    scope_key = db.Column(db.String(100), nullable=False)  # branch_key / nama kategori / supplier_id / ALL
    scope_label = db.Column(db.String(150), nullable=False)
    kpi_code = db.Column(db.String(30), nullable=True)
    period_start = db.Column(db.Date, nullable=True)
    metric_value = db.Column(db.Numeric(18, 2), nullable=False)
    threshold_value = db.Column(db.Numeric(18, 2), nullable=False)
    message = db.Column(db.String(500), nullable=False)
    drilldown_ref = db.Column(db.JSON, nullable=True)
    status = db.Column(db.String(15), nullable=False, default="open")  # open / acknowledged / resolved
    detected_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    acknowledged_by_staff_id = db.Column(db.Integer, nullable=True)
    acknowledged_at = db.Column(db.DateTime, nullable=True)
    resolved_at = db.Column(db.DateTime, nullable=True)
    notified_at = db.Column(db.DateTime, nullable=True)  # diisi Tahap 2

    rule = db.relationship("EisAlertRule", lazy="joined")

    __table_args__ = (
        db.Index("ix_eis_alert_status", "status", "severity"),
        db.Index("ix_eis_alert_cooldown", "rule_id", "scope_key", "detected_at"),
    )


# ============================================================================
# E. LOG ETL
# ============================================================================

class EisEtlRun(_EisBase):
    __tablename__ = "eis_etl_runs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    run_code = db.Column(db.String(40), nullable=False, unique=True)
    job_name = db.Column(db.String(50), nullable=False)  # full_load / incremental / kpi_compute / alert_scan / demo_backfill
    triggered_by = db.Column(db.String(20), nullable=False)  # init_script / scheduler / manual
    period_from = db.Column(db.Date, nullable=True)
    period_to = db.Column(db.Date, nullable=True)
    rows_extracted = db.Column(db.Integer, nullable=False, default=0)
    rows_loaded = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(10), nullable=False, default="running")  # running / success / failed
    error_message = db.Column(db.Text, nullable=True)
    started_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    finished_at = db.Column(db.DateTime, nullable=True)


EIS_MODELS = (
    EisDimDate,
    EisDimBranch,
    EisDimProduct,
    EisDimKpi,
    EisFactSalesDaily,
    EisFactInventorySnapshot,
    EisFactReturnsDaily,
    EisFactPurchaseSnapshot,
    EisKpiTarget,
    EisKpiActual,
    EisAlertRule,
    EisAlert,
    EisEtlRun,
)
