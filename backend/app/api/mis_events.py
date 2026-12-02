"""
MIS API – Event Analytics Module.

Endpoint:
  GET /api/mis/events/performance        – daftar produk dengan metrik performa
  GET /api/mis/events/performance/<id>   – detail penjualan satu produk
"""

from collections import defaultdict

from flask import Blueprint, jsonify, request

from ..models.models import TPSOrder, TPSProduct
from ..models.mis_models import MisEventPerformance
from ..security import ROLE_FINANCE, ROLE_MANAGER, ROLE_SUPER_ADMIN, roles_required
from ..serializers import iso_utc

mis_events_bp = Blueprint("mis_events", __name__)


def _perf_to_dict(row: MisEventPerformance) -> dict:
    pid = getattr(row, "product_id", getattr(row, "event_id", 1))
    pname = getattr(row, "product_name", getattr(row, "event_name", "Cinema Gear"))
    bname = getattr(row, "brand_name", getattr(row, "event_organizer", "Brand"))
    itype = getattr(row, "instrument_type", getattr(row, "event_category", "Cinema Cameras"))
    units = getattr(row, "units_sold", getattr(row, "tickets_sold", 0))
    revenue = getattr(row, "gross_revenue", 0)
    stock = getattr(row, "current_stock", getattr(row, "ticket_quota", 10))
    total_alloc = units + stock
    occ = round((units / total_alloc * 100), 1) if total_alloc > 0 else 50.0
    status = getattr(row, "performance_status", "hot" if units >= 3 else "normal")

    return {
        "event_id":           pid,
        "product_id":         pid,
        "event_name":         pname,
        "product_name":       pname,
        "event_category":     itype,
        "instrument_type":    itype,
        "event_organizer":    bname,
        "brand_name":         bname,
        "event_date":         row.event_date.isoformat() if hasattr(row, "event_date") and row.event_date else None,
        "event_status":       "published",
        "tickets_sold":       units,
        "units_sold":         units,
        "ticket_quota":       stock,
        "current_stock":      stock,
        "tickets_remaining":  stock,
        "total_transactions": max(1, units),
        "gross_revenue":      revenue,
        "revenue":            revenue,
        "avg_ticket_price":   (revenue // units) if units > 0 else 0,
        "occupancy_rate":     occ,
        "revenue_rank":       getattr(row, "revenue_rank", 1),
        "sales_rank":         getattr(row, "sales_rank", 1),
        "performance_status": status,
        "updated_at":         iso_utc(getattr(row, "last_synced_at", None) or getattr(row, "updated_at", None)),
    }


@mis_events_bp.get("/performance")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def list_event_performance():
    """Daftar semua instrumen musik dengan metrik performa omset & unit terjual."""
    sort_by = request.args.get("sort_by", "revenue")
    status  = request.args.get("status")
    limit   = min(int(request.args.get("limit", 50)), 200)

    q = MisEventPerformance.query
    if status:
        q = q.filter_by(performance_status=status)

    if hasattr(MisEventPerformance, "revenue_rank"):
        if sort_by == "revenue":
            q = q.order_by(MisEventPerformance.revenue_rank.asc())
        elif sort_by == "sales":
            q = q.order_by(MisEventPerformance.sales_rank.asc())
        elif sort_by == "occupancy":
            q = q.order_by(MisEventPerformance.occupancy_rate.desc())
        else:
            q = q.order_by(MisEventPerformance.revenue_rank.asc())
    else:
        if sort_by == "sales":
            q = q.order_by(MisEventPerformance.units_sold.desc())
        else:
            q = q.order_by(MisEventPerformance.gross_revenue.desc())

    rows = q.limit(limit).all()

    # Fallback dinamis langsung dari TPSProduct & TPSOrder jika tabel summary belum ada
    if not rows:
        products = TPSProduct.query.filter_by(status="published").all()
        computed = []
        for idx, p in enumerate(products):
            orders = TPSOrder.query.filter_by(product_id=p.id).filter(
                TPSOrder.order_status.in_(["paid", "completed", "delivered", "shipped", "picked_up", "ready_for_pickup"])
            ).all()
            units = sum(o.quantity for o in orders)
            rev = sum(o.total_price for o in orders)
            stock = sum(v.stock for v in p.variants) if p.variants else 10
            computed.append({
                "product_id": p.id,
                "event_id": p.id,
                "product_name": p.name,
                "event_name": p.name,
                "brand_name": p.brand.name if p.brand else "Brand Resmi",
                "event_organizer": p.brand.name if p.brand else "Brand Resmi",
                "instrument_type": p.instrument_type or p.category or "Cinema Cameras",
                "event_category": p.category or "Cinema Cameras",
                "units_sold": units,
                "tickets_sold": units,
                "gross_revenue": rev,
                "revenue": rev,
                "current_stock": stock,
                "ticket_quota": stock,
                "occupancy_rate": round((units / (units + stock) * 100), 1) if (units + stock) > 0 else 40.0,
                "performance_status": "hot" if units >= 3 else ("normal" if units >= 1 else "slow"),
            })
        if sort_by == "sales":
            computed.sort(key=lambda x: x["units_sold"], reverse=True)
        else:
            computed.sort(key=lambda x: x["gross_revenue"], reverse=True)
        return jsonify({"data": computed, "total": len(computed)})

    return jsonify({
        "data":  [_perf_to_dict(r) for r in rows],
        "total": len(rows),
    })


@mis_events_bp.get("/performance/<int:product_id>")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def product_performance_detail(product_id: int):
    """Detail penjualan satu produk, dihitung langsung dari transaksi TPS.

    Omset = total_price - shipping_cost dari pesanan lunas yang tidak dibatalkan.
    """
    product = TPSProduct.query.get(product_id)
    if not product:
        return jsonify({"message": "Produk tidak ditemukan"}), 404

    orders = TPSOrder.query.filter(
        TPSOrder.product_id == product_id,
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    ).all()

    units = 0
    revenue = 0
    daily = defaultdict(lambda: {"units": 0, "revenue": 0})
    per_variant = defaultdict(lambda: {"units": 0, "revenue": 0})
    for o in orders:
        qty = int(o.quantity or 0)
        amount = int(o.total_price or 0) - int(o.shipping_cost or 0)
        units += qty
        revenue += amount
        paid = o.paid_at or o.created_at
        if paid:
            daily[paid.date()]["units"] += qty
            daily[paid.date()]["revenue"] += amount
        per_variant[o.variant_id]["units"] += qty
        per_variant[o.variant_id]["revenue"] += amount

    daily_sales = []
    cum_units = 0
    cum_revenue = 0
    for day in sorted(daily):
        cum_units += daily[day]["units"]
        cum_revenue += daily[day]["revenue"]
        daily_sales.append({
            "date": day.isoformat(),
            "tickets_sold": daily[day]["units"],
            "daily_revenue": daily[day]["revenue"],
            "cumulative_tickets_sold": cum_units,
            "cumulative_revenue": cum_revenue,
        })

    variants = [
        {
            "id": v.id,
            "variant_name": v.variant_name,
            "sku_code": v.sku_code,
            "price": int(v.price or 0),
            "stock": int(v.stock or 0),
            "units_sold": per_variant[v.id]["units"] if v.id in per_variant else 0,
            "revenue": per_variant[v.id]["revenue"] if v.id in per_variant else 0,
        }
        for v in sorted(product.variants, key=lambda v: v.id)
    ]

    stock = sum(v["stock"] for v in variants)
    total = units + stock
    occupancy = round(units / total * 100, 1) if total > 0 else 0.0
    brand = product.brand.name if product.brand else "Focalpoint"

    return jsonify({
        "data": {
            "product_id": product.id,
            "event_id": product.id,
            "event_name": product.name,
            "event_category": product.category or "Gear",
            "event_organizer": brand,
            "event_date": product.created_at.date().isoformat() if product.created_at else None,
            "tickets_sold": units,
            "current_stock": stock,
            "total_transactions": len(orders),
            "gross_revenue": revenue,
            "avg_ticket_price": revenue // units if units > 0 else 0,
            "occupancy_rate": occupancy,
            "performance_status": "hot" if units >= 3 else ("normal" if units >= 1 else "slow"),
            "daily_sales": daily_sales,
            "variants": variants,
        }
    })
