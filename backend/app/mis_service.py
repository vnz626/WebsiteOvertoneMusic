"""
MIS Service – Business Logic & Synchronization Engine.

Tanggung jawab:
  1. Sinkronisasi data dari tabel utama ke tabel MIS summary.
  2. Kalkulasi KPI omset, HPP, dan laba kotor.
  3. Menyediakan helper query untuk modul API MIS.

Arsitektur:
  - Semua operasi baca dari tabel TPS.
  - Semua operasi tulis ke tabel MIS (mis_*).
  - Tidak pernah memodifikasi tabel utama.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import func, and_, extract

from .extensions import db
from .constants import normalize_fulfillment_method
from .serializers import iso_utc
from .models.models import TPSOrder, TPSProduct, TPSProductVariant, TPSPurchaseOrder
from .models.mis_models import (
    MisDashboardSummary,
    MisRevenueSummary,
)

log = logging.getLogger(__name__)


# ===========================================================================
# Helpers
# ===========================================================================

def _week_label(d: date) -> str:
    """Menghasilkan label ISO week, mis. '2026-W40'."""
    return f"{d.isocalendar()[0]}-W{d.isocalendar()[1]:02d}"


def _month_label(d: date) -> str:
    return d.strftime("%Y-%m")


def _week_range(d: date):
    """Kembalikan (start, end) dari minggu ISO yang mengandung tanggal d."""
    monday = d - timedelta(days=d.weekday())
    sunday = monday + timedelta(days=6)
    return monday, sunday


def _month_range(d: date):
    import calendar
    first = d.replace(day=1)
    last_day = calendar.monthrange(d.year, d.month)[1]
    return first, d.replace(day=last_day)


# ===========================================================================
# 1. Sinkronisasi Dashboard Summary
# ===========================================================================

def _resolve_order_unit_cogs(o) -> int:
    if o.bundle_id and o.bundle:
        return int(o.bundle.total_cogs or 0)
    if o.variant:
        return int(o.variant.cost_price or 0)
    if o.product and o.product.variants:
        first_var = min(o.product.variants, key=lambda v: v.id)
        return int(first_var.cost_price or 0)
    return 0


def sync_dashboard_summary(target_date: date | None = None) -> MisDashboardSummary:
    """Buat / update baris MisDashboardSummary (`mis__daily_metrics`) untuk tanggal target_date."""
    today = target_date or date.today()

    row = MisDashboardSummary.query.filter_by(metric_date=today).first()
    if not row:
        row = MisDashboardSummary(
            metric_date=today,
            total_revenue=0,
            total_cogs=0,
            gross_profit=0,
            gross_margin_pct=0.0,
            total_orders=0,
            total_units_sold=0,
            pending_pos=0,
            low_stock_skus_count=0,
        )
        db.session.add(row)

    paid_orders = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    ).all()
    total_rev = sum(int(o.total_price or 0) - int(o.shipping_cost or 0) for o in paid_orders)
    total_cogs = sum(_resolve_order_unit_cogs(o) * int(o.quantity or 0) for o in paid_orders)
    gross_profit = total_rev - total_cogs

    row.total_orders = len(paid_orders)
    row.total_revenue = total_rev
    row.total_cogs = total_cogs
    row.gross_profit = gross_profit
    row.gross_margin_pct = round((gross_profit / total_rev * 100), 2) if total_rev > 0 else 0.0
    row.total_units_sold = sum(int(o.quantity or 0) for o in paid_orders)
    row.pending_pos = TPSPurchaseOrder.query.filter(
        TPSPurchaseOrder.status.in_(["submitted", "approved"])
    ).count()
    row.low_stock_skus_count = TPSProductVariant.query.filter(
        TPSProductVariant.is_active.is_(True),
        TPSProductVariant.stock <= 3,
    ).count()
    row.last_synced_at = datetime.utcnow()
    db.session.commit()
    log.info("MIS dashboard summary synced for %s", today.isoformat())
    return row


# ===========================================================================
# 3. Sinkronisasi Revenue Summary
# ===========================================================================

def _shift_month_start(d: date, delta: int) -> date:
    idx = (d.year * 12 + (d.month - 1)) + delta
    return date(idx // 12, (idx % 12) + 1, 1)


def sync_revenue_summary(
    days_back: int = 90,
    target_date: date | None = None,
) -> None:
    """Sinkronkan ringkasan pendapatan MIS (`mis__executive_reports`) dari `TPSOrder`.

    Menjaga 6 bulan kalender terakhir hingga bulan berjalan (minimal memperbarui
    bulan berjalan dan bulan lalu), serta data harian 14 hari terakhir.
    """
    today = target_date or date.today()
    cur_month = today.replace(day=1)
    prev_month = _shift_month_start(cur_month, -1)
    start_6m = _shift_month_start(cur_month, -5)

    paid_orders = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    ).all()

    by_day: dict[date, dict] = {}
    by_month: dict[date, dict] = {}

    for o in paid_orders:
        dt = o.paid_at or o.created_at
        if not dt:
            continue
        d = dt.date()
        m_start = d.replace(day=1)
        rev = int(o.total_price or 0) - int(o.shipping_cost or 0)
        cogs = _resolve_order_unit_cogs(o) * int(o.quantity or 0)
        ch = normalize_fulfillment_method(o.fulfillment_method)
        is_delivery = ch == "delivery"

        for bucket_map, key in ((by_day, d), (by_month, m_start)):
            b = bucket_map.setdefault(
                key, {"gross": 0, "cogs": 0, "delivery": 0, "pickup": 0}
            )
            b["gross"] += rev
            b["cogs"] += cogs
            if is_delivery:
                b["delivery"] += rev
            else:
                b["pickup"] += rev

    now = datetime.utcnow()
    # Pastikan 6 bulan terakhir (minimal bulan berjalan & bulan lalu) sinkron
    for i in range(6):
        m = _shift_month_start(start_6m, i)
        row = MisRevenueSummary.query.filter_by(period_type="monthly", period_date=m).first()
        stats = by_month.get(m)
        if stats is not None or m in (prev_month, cur_month) or row is None:
            s = stats or {"gross": 0, "cogs": 0, "delivery": 0, "pickup": 0}
            if not row:
                row = MisRevenueSummary(period_type="monthly", period_date=m)
                db.session.add(row)
            row.gross_sales = s["gross"]
            row.cogs_total = s["cogs"]
            row.gross_profit = s["gross"] - s["cogs"]
            row.delivery_sales = s["delivery"]
            row.pickup_sales = s["pickup"]
            row.last_synced_at = now

    # Sinkronkan harian untuk rentang days_back terakhir
    since = today - timedelta(days=days_back)
    for d, s in by_day.items():
        if d < since:
            continue
        row = MisRevenueSummary.query.filter_by(period_type="daily", period_date=d).first()
        if not row:
            row = MisRevenueSummary(period_type="daily", period_date=d)
            db.session.add(row)
        row.gross_sales = s["gross"]
        row.cogs_total = s["cogs"]
        row.gross_profit = s["gross"] - s["cogs"]
        row.delivery_sales = s["delivery"]
        row.pickup_sales = s["pickup"]
        row.last_synced_at = now

    db.session.commit()
    log.info("MIS revenue summary synced through %s", _month_label(cur_month))


def run_full_sync(days_back: int = 90, target_date: date | None = None) -> dict[str, Any]:
    """Jalankan sinkronisasi penuh MIS (dashboard + tren pendapatan bulanan/harian)."""
    today = target_date or date.today()
    log.info("MIS full sync started for %s", today.isoformat())

    dashboard = sync_dashboard_summary(today)
    sync_revenue_summary(days_back=days_back, target_date=today)

    log.info("MIS full sync completed")
    return {
        "synced_at": iso_utc(datetime.utcnow()),
        "period": today.strftime("%Y-%m"),
        "dashboard": {
            "total_orders": dashboard.total_orders,
            "total_revenue": dashboard.total_revenue,
            "gross_profit": dashboard.gross_profit,
            "units_sold": dashboard.total_units_sold,
        },
    }


# ===========================================================================
# 6. Query helpers untuk API endpoints
# ===========================================================================

def get_dashboard_summary(period_type: str = "daily") -> MisDashboardSummary | None:
    """Ambil snapshot terbaru untuk period_type tertentu."""
    return (
        MisDashboardSummary.query
        .order_by(MisDashboardSummary.metric_date.desc())
        .first()
    )


def get_revenue_trend(
    period_type: str = "monthly",
    limit: int = 12,
) -> list[MisRevenueSummary]:
    """Ambil tren pendapatan untuk grafik."""
    return (
        MisRevenueSummary.query
        .filter_by(period_type=period_type)
        .order_by(MisRevenueSummary.period_date.desc())
        .limit(limit)
        .all()
    )
