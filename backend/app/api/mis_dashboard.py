"""
MIS API – Executive Dashboard Module.

Endpoint:
  GET  /api/mis/dashboard/summary          – KPI cards (latest snapshot)
  GET  /api/mis/dashboard/summary/history  – riwayat snapshot harian
  POST /api/mis/sync                       – trigger full sync manual (admin only)
"""

from collections import defaultdict

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..constants import normalize_fulfillment_method
from ..extensions import db
from ..models.models import (
    TPSOrder,
    TPSProduct,
    TPSStoreBranch,
    TPSCustomer,
)
from ..models.mis_models import (
    MisDashboardSummary,
)
from ..security import ROLE_FINANCE, ROLE_MANAGER, ROLE_SUPER_ADMIN, current_user, roles_required

mis_dashboard_bp = Blueprint("mis_dashboard", __name__)


def _resolve_unit_cost(o) -> int:
    """Samakan rumus HPP dengan Finance & ETL EIS."""
    if o.bundle_id and o.bundle:
        return int(o.bundle.total_cogs or 0)
    if o.variant:
        return int(o.variant.cost_price or 0)
    if o.product and o.product.variants:
        first_var = min(o.product.variants, key=lambda v: v.id)
        return int(first_var.cost_price or 0)
    return 0


def _slow_products(prod_stats, limit: int = 10) -> list[dict]:
    """Produk terbit yang masih berstok, diurutkan dari penjualan paling sedikit pada periode,
    lalu nilai stok (HPP) terbesar."""
    rows = []
    for p in TPSProduct.query.filter_by(status="published").all():
        stock = sum(int(v.stock or 0) for v in p.variants)
        if stock <= 0:
            continue
        sold = prod_stats[p.id]["units_sold"] if p.id in prod_stats else 0
        rows.append({
            "product_id": p.id,
            "product_name": p.name,
            "brand_name": p.brand.name if p.brand else "Focalpoint",
            "category": p.category or "Gear",
            "units_sold": sold,
            "current_stock": stock,
            "stock_value": sum(int(v.stock or 0) * int(v.cost_price or 0) for v in p.variants),
        })
    rows.sort(key=lambda r: (r["units_sold"], -r["stock_value"]))
    return rows[:limit]


def _compute_executive_metrics(period: str = ""):
    """Menghitung metrik real-time ritel langsung dari transaksi TPS (identik dengan Finance & EIS)."""
    query = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    )
    if period:
        query = query.filter(func.date_format(func.coalesce(TPSOrder.paid_at, TPSOrder.created_at), "%Y-%m") == period)

    paid_orders = query.all()

    total_gross = sum(int(o.total_price or 0) - int(o.shipping_cost or 0) for o in paid_orders)
    total_shipping_revenue = sum(int(o.shipping_cost or 0) for o in paid_orders)
    total_units = sum(int(o.quantity or 0) for o in paid_orders)
    total_orders = len(paid_orders)

    total_cogs = 0
    prod_stats = defaultdict(lambda: {
        "product_id": None,
        "product_name": "",
        "brand_name": "",
        "category": "",
        "units_sold": 0,
        "gross_revenue": 0,
        "cogs": 0,
        "current_stock": 0,
    })
    cat_stats = defaultdict(lambda: {"revenue": 0, "units": 0})
    brand_stats = defaultdict(lambda: {"revenue": 0, "units": 0})
    
    # 1. Omnichannel Split stats
    channel_data = {
        "in_store_pos": {
            "key": "in_store_pos",
            "name": "In-Store POS (Offline Store)",
            "short_name": "In-Store POS",
            "revenue": 0,
            "orders": 0,
            "units": 0,
            "cogs": 0,
        },
        "pickup": {
            "key": "pickup",
            "name": "Click & Collect (Ambil di Toko)",
            "short_name": "Click & Collect",
            "revenue": 0,
            "orders": 0,
            "units": 0,
            "cogs": 0,
        },
        "delivery": {
            "key": "delivery",
            "name": "Online Courier (Ekspedisi)",
            "short_name": "Online Courier",
            "revenue": 0,
            "orders": 0,
            "units": 0,
            "cogs": 0,
        },
    }

    # 2. Branch performance stats
    branches = TPSStoreBranch.query.order_by(TPSStoreBranch.id.asc()).all()
    branch_map = {}
    for b in branches:
        if b.branch_type != "warehouse":
            branch_map[b.id] = {
                "branch_id": b.id,
                "name": b.name,
                "short_name": b.name.replace("Focalpoint.pro — ", "").replace("Overtone Offline Store — ", "").split(" (")[0],
                "city": b.city,
                "pos_revenue": 0,
                "pickup_revenue": 0,
                "total_revenue": 0,
                "pos_orders": 0,
                "pickup_orders": 0,
                "total_orders": 0,
                "total_units": 0,
                "cogs": 0,
                "margin": 0,
                "margin_pct": 0.0,
            }

    for o in paid_orders:
        order_rev = int(o.total_price or 0) - int(o.shipping_cost or 0)
        unit_cost = _resolve_unit_cost(o)
        order_cogs = unit_cost * int(o.quantity or 0)
        total_cogs += order_cogs

        ch_key = normalize_fulfillment_method(o.fulfillment_method)

        channel_data[ch_key]["revenue"] += order_rev
        channel_data[ch_key]["orders"] += 1
        channel_data[ch_key]["units"] += int(o.quantity or 0)
        channel_data[ch_key]["cogs"] += order_cogs

        # Branch mapping
        b_id = o.pickup_branch_id
        if b_id and b_id in branch_map and ch_key != "delivery":
            b_info = branch_map[b_id]
            if ch_key == "in_store_pos":
                b_info["pos_revenue"] += order_rev
                b_info["pos_orders"] += 1
            else:
                b_info["pickup_revenue"] += order_rev
                b_info["pickup_orders"] += 1
            b_info["total_revenue"] += order_rev
            b_info["total_orders"] += 1
            b_info["total_units"] += int(o.quantity or 0)
            b_info["cogs"] += order_cogs

        # Product breakdown
        if o.product:
            pid = o.product.id
            prod_stats[pid]["product_id"] = pid
            prod_stats[pid]["product_name"] = o.product.name
            prod_stats[pid]["brand_name"] = o.product.brand.name if o.product.brand else "Focalpoint"
            prod_stats[pid]["category"] = o.product.category or "Gear"
            prod_stats[pid]["units_sold"] += int(o.quantity or 0)
            prod_stats[pid]["gross_revenue"] += order_rev
            prod_stats[pid]["cogs"] += order_cogs
            prod_stats[pid]["current_stock"] = sum(v.stock for v in o.product.variants) if o.product.variants else 0

            cat_stats[o.product.category or "Other"]["revenue"] += order_rev
            cat_stats[o.product.category or "Other"]["units"] += int(o.quantity or 0)

            brand_name = prod_stats[pid]["brand_name"]
            brand_stats[brand_name]["revenue"] += order_rev
            brand_stats[brand_name]["units"] += int(o.quantity or 0)

    total_net = total_gross - total_cogs
    gross_margin_pct = round((total_net / total_gross * 100), 1) if total_gross > 0 else 0.0

    # Format channels with percentages and margins
    channels_list = []
    for k, item in channel_data.items():
        margin = item["revenue"] - item["cogs"]
        pct = round((item["revenue"] / total_gross * 100), 1) if total_gross > 0 else 0.0
        channels_list.append({
            "key": k,
            "name": item["name"],
            "short_name": item["short_name"],
            "revenue": item["revenue"],
            "orders": item["orders"],
            "units": item["units"],
            "cogs": item["cogs"],
            "margin": margin,
            "margin_pct": round((margin / item["revenue"] * 100), 1) if item["revenue"] > 0 else 0.0,
            "percentage": pct,
        })

    # Format branches
    branches_list = []
    for b_id, b_info in branch_map.items():
        margin = b_info["total_revenue"] - b_info["cogs"]
        b_info["margin"] = margin
        b_info["margin_pct"] = round((margin / b_info["total_revenue"] * 100), 1) if b_info["total_revenue"] > 0 else 0.0
        branches_list.append(b_info)
    branches_list.sort(key=lambda x: x["total_revenue"], reverse=True)

    # Format top products
    top_prods_list = []
    for p_id, p_info in prod_stats.items():
        profit = p_info["gross_revenue"] - p_info["cogs"]
        m_pct = round((profit / p_info["gross_revenue"] * 100), 1) if p_info["gross_revenue"] > 0 else 0.0
        top_prods_list.append({
            "product_id": p_info["product_id"],
            "product_name": p_info["product_name"],
            "brand_name": p_info["brand_name"],
            "category": p_info["category"],
            "units_sold": p_info["units_sold"],
            "gross_revenue": p_info["gross_revenue"],
            "cogs": p_info["cogs"],
            "net_profit": profit,
            "margin_pct": m_pct,
            "current_stock": p_info["current_stock"],
        })
    top_prods_list.sort(key=lambda x: x["gross_revenue"], reverse=True)

    # Format category distribution
    cat_list = []
    for c_name, c_info in cat_stats.items():
        pct = round((c_info["revenue"] / total_gross * 100), 1) if total_gross > 0 else 0.0
        cat_list.append({
            "category_name": c_name,
            "units_sold": c_info["units"],
            "revenue": c_info["revenue"],
            "percentage": pct,
        })
    cat_list.sort(key=lambda x: x["revenue"], reverse=True)

    brand_list = [
        {
            "brand_name": name,
            "units_sold": info["units"],
            "revenue": info["revenue"],
            "percentage": round((info["revenue"] / total_gross * 100), 1) if total_gross > 0 else 0.0,
        }
        for name, info in brand_stats.items()
    ]
    brand_list.sort(key=lambda x: x["revenue"], reverse=True)

    total_customers = TPSCustomer.query.count()
    total_products = TPSProduct.query.filter_by(status="published").count()

    return {
        "period": period or "all",
        "total_gross_revenue": total_gross,
        "total_revenue": total_gross,
        "total_shipping_revenue": total_shipping_revenue,
        "total_cogs": total_cogs,
        "total_net_revenue": total_net,
        "gross_profit": total_net,
        "gross_margin_pct": gross_margin_pct,
        "total_units_sold": total_units,
        "total_tickets_sold": total_units,
        "total_orders": total_orders,
        "total_transactions_success": total_orders,
        "total_products": total_products,
        "total_events": total_products,
        "total_customers": total_customers,
        "channels": channels_list,
        "channel_breakdown": channels_list,
        "branch_performance": branches_list,
        "top_products": top_prods_list[:10],
        "product_sales": top_prods_list,
        "category_distribution": cat_list,
        "brand_distribution": brand_list,
        "slow_products": _slow_products(prod_stats),
    }


@mis_dashboard_bp.get("/summary")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def get_summary():
    """Ambil snapshot KPI terbaru untuk Dashboard MIS."""
    period = (request.args.get("period") or "").strip()
    if period == "all":
        period = ""
    metrics = _compute_executive_metrics(period=period)
    return jsonify({"data": metrics})


@mis_dashboard_bp.get("/summary/history")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def get_summary_history():
    """Riwayat snapshot dashboard (untuk grafik tren KPI)."""
    period_type = request.args.get("period_type", "daily")
    limit = min(int(request.args.get("limit", 30)), 90)

    rows = (
        MisDashboardSummary.query
        .order_by(MisDashboardSummary.metric_date.desc())
        .limit(limit)
        .all()
    )
    data = []
    for r in rows:
        data.append({
            "period_type": period_type,
            "period_label": r.metric_date.strftime("%Y-%m-%d") if r.metric_date else "Today",
            "period_start": r.metric_date.isoformat() if r.metric_date else None,
            "period_end": r.metric_date.isoformat() if r.metric_date else None,
            "total_gross_revenue": r.total_revenue,
            "total_cogs": r.total_cogs,
            "total_net_revenue": r.gross_profit,
            "gross_margin_pct": r.gross_margin_pct,
            "total_units_sold": r.total_units_sold,
            "total_transactions_success": r.total_orders,
            "total_customers": 5,
        })
    return jsonify({
        "data": data,
        "total": len(data),
    })


@mis_dashboard_bp.post("/sync")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def trigger_sync():
    """Trigger full MIS sync secara manual (admin/manager only): update ringkasan bulan berjalan & bulan lalu."""
    from .. import mis_service

    sync_res = mis_service.run_full_sync()
    metrics = _compute_executive_metrics()
    return jsonify({
        "message": "Sinkronisasi metrik ritel eksekutif selesai",
        "sync": sync_res,
        "data": metrics,
    })


@mis_dashboard_bp.get("/cross-subsystem/<string:subsystem>")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE)
def get_cross_subsystem(subsystem: str):
    """Endpoint MIS lintas subsistem (Ringkasan, TPS, OAS, KMS, DSS, ES)."""
    from ..services.mis_cross_service import get_cross_subsystem_report

    norm_sub = (subsystem or "").strip().lower()
    valid_subs = {"summary", "ringkasan", "tps", "oas", "kms", "dss", "es"}
    if norm_sub not in valid_subs:
        return jsonify({
            "success": False,
            "message": f"Subsistem MIS '{subsystem}' tidak ditemukan.",
        }), 404

    user = current_user()
    role = (user.role if user else "").strip().lower()
    if role == ROLE_FINANCE and norm_sub not in {"summary", "ringkasan", "tps"}:
        return jsonify({
            "success": False,
            "message": "Akses ditolak: role Finance hanya diizinkan melihat Ringkasan dan Penjualan (TPS).",
        }), 403

    period = (request.args.get("period") or "this_month").strip()
    report = get_cross_subsystem_report(norm_sub, period, role)
    return jsonify(report)
