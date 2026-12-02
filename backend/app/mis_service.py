"""
MIS Service – Business Logic & Synchronization Engine.

Tanggung jawab:
  1. Sinkronisasi data dari tabel utama ke tabel MIS summary.
  2. Kalkulasi KPI: revenue, event performance, ticket velocity.
  3. Menyediakan helper query untuk modul API MIS.

Arsitektur:
  - Semua operasi baca dari tabel existing (Event, Transaction, User).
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
    MisEventPerformance,
    MisRevenueSummary,
    MisTicketSalesSummary,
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
# 2. Sinkronisasi Event Performance
# ===========================================================================

def _performance_status(occupancy: float) -> str:
    if occupancy >= 80:
        return "hot"
    if occupancy >= 40:
        return "normal"
    return "slow"


def sync_event_performance() -> list[MisEventPerformance]:
    """Refresh seluruh baris MisEventPerformance dari semua event approved."""

    approved_events = Event.query.filter_by(status="approved").all()
    results = []

    # Hitung dulu semua revenue untuk keperluan ranking
    event_metrics: list[dict] = []
    for event in approved_events:
        paid_trx  = [t for t in event.transactions if t.status == "paid"]
        sold      = sum(t.quantity for t in paid_trx)
        revenue   = sum(t.total_price for t in paid_trx)
        occ       = round((sold / event.quota * 100), 2) if event.quota > 0 else 0.0
        avg_price = (revenue // sold) if sold > 0 else event.price

        event_metrics.append({
            "event":    event,
            "sold":     sold,
            "revenue":  revenue,
            "occ":      occ,
            "avg":      avg_price,
            "trx_count": len(paid_trx),
        })

    # Sort untuk ranking
    by_revenue = sorted(event_metrics, key=lambda x: x["revenue"], reverse=True)
    by_sales   = sorted(event_metrics, key=lambda x: x["sold"],    reverse=True)
    revenue_rank = {m["event"].id: i + 1 for i, m in enumerate(by_revenue)}
    sales_rank   = {m["event"].id: i + 1 for i, m in enumerate(by_sales)}

    for m in event_metrics:
        event = m["event"]
        row = MisEventPerformance.query.filter_by(event_id=event.id).first()
        if not row:
            row = MisEventPerformance(event_id=event.id)
            db.session.add(row)

        row.event_name      = event.name
        row.event_category  = event.category
        row.event_organizer = event.organizer
        row.event_date      = event.event_date
        row.event_status    = event.status

        row.tickets_sold       = m["sold"]
        row.total_transactions = m["trx_count"]
        row.gross_revenue      = m["revenue"]
        row.avg_ticket_price   = m["avg"]

        row.ticket_quota       = event.quota
        row.occupancy_rate     = m["occ"]
        row.revenue_rank       = revenue_rank[event.id]
        row.sales_rank         = sales_rank[event.id]
        row.performance_status = _performance_status(m["occ"])
        row.updated_at         = datetime.utcnow()
        results.append(row)

    db.session.commit()
    log.info("MIS event performance synced: %d events", len(results))
    return results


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


def get_event_rankings(
    sort_by: str = "revenue",
    limit: int = 20,
    status_filter: str | None = None,
) -> list[MisEventPerformance]:
    """Ambil daftar event diurutkan berdasarkan metrik tertentu."""
    q = MisEventPerformance.query
    if sort_by == "sales":
        q = q.order_by(MisEventPerformance.units_sold.desc())
    else:
        q = q.order_by(MisEventPerformance.gross_revenue.desc())
    return q.limit(limit).all()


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


def get_ticket_sales_trend(
    event_id: int | None = None,
    days: int = 30,
) -> list[MisTicketSalesSummary]:
    """Ambil trend penjualan tiket, opsional filter per event."""
    since = date.today() - timedelta(days=days)
    q = MisTicketSalesSummary.query.filter(MisTicketSalesSummary.sale_date >= since)
    if event_id:
        q = q.filter_by(event_id=event_id)
    return q.order_by(MisTicketSalesSummary.sale_date.asc()).all()


def get_event_performance_detail(event_id: int) -> MisEventPerformance | None:
    """Ambil detail performa satu event."""
    return MisEventPerformance.query.filter_by(event_id=event_id).first()
