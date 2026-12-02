"""
MIS API – Distribusi penjualan per kategori.

Endpoint:
  GET /api/mis/tickets/trend – distribusi penjualan per kategori gear
"""

from flask import Blueprint, jsonify

from ..security import ROLE_FINANCE, ROLE_MANAGER, ROLE_SUPER_ADMIN, roles_required

mis_tickets_bp = Blueprint("mis_tickets", __name__)


@mis_tickets_bp.get("/trend")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def ticket_trend_global():
    """Distribusi penjualan per kategori gear ritel & tren penjualan instrumen."""
    from ..models.mis_models import MisSalesSummary
    from ..models.models import TPSOrder, TPSProduct

    # 1. Cek dari MisSalesSummary (Tabel Distribusi Kategori Gear)
    cat_summaries = MisSalesSummary.query.order_by(MisSalesSummary.units_sold.desc()).all()
    if cat_summaries:
        data = [
            {
                "date": s.instrument_category,
                "category": s.instrument_category,
                "label": s.instrument_category,
                "tickets_sold": s.units_sold,
                "units_sold": s.units_sold,
                "daily_revenue": s.revenue,
                "revenue": s.revenue,
                "profit_margin_pct": s.profit_margin_pct,
            }
            for s in cat_summaries
        ]
        return jsonify({
            "status": "success",
            "data": data,
            "total": len(data),
            "type": "category_distribution"
        })

    # 2. Fallback dinamis dari TPSOrder & TPSProduct
    orders = TPSOrder.query.filter(
        TPSOrder.order_status.in_(["paid", "completed", "delivered", "shipped", "picked_up", "ready_for_pickup"])
    ).all()

    by_cat = {}
    for o in orders:
        cat = "Cinema Cameras"
        if o.product and o.product.category:
            cat = o.product.category
        by_cat.setdefault(cat, {"units": 0, "rev": 0})
        by_cat[cat]["units"] += (o.quantity or 1)
        by_cat[cat]["rev"] += (o.total_price or 0)

    data = [
        {
            "date": cat,
            "category": cat,
            "label": cat,
            "tickets_sold": v["units"],
            "units_sold": v["units"],
            "daily_revenue": v["rev"],
            "revenue": v["rev"],
        }
        for cat, v in sorted(by_cat.items(), key=lambda x: x[1]["units"], reverse=True)
    ]
    return jsonify({
        "status": "success",
        "data": data,
        "total": len(data),
        "type": "category_distribution"
    })
