"""
API Finance:
1. Membayar tagihan Purchase Order (PO) ke supplier.
2. Memproses refund pesanan batal / retur pelanggan.
3. Laporan keuangan: Omset Penjualan, HPP (Cost of Goods Sold), Laba Kotor (Gross Margin), Margin %.
"""
from datetime import date, datetime
import math
import re
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..constants import normalize_fulfillment_method
from ..extensions import db
from ..models.models import TPSProduct, TPSProductVariant, TPSPurchaseOrder, TPSOrder, TPSReturnRequest
from ..security import (
    ROLE_FINANCE,
    ROLE_SUPER_ADMIN,
    current_user,
    roles_required,
)
from ..serializers import purchase_order_to_dict, order_to_dict
from ..audit import log_action
from ..notifications import notify_role
from ..services.outbox_service import trigger_order_notifications

finance_bp = Blueprint("finance", __name__)


# ===========================================================================
# 1. Purchase Orders (Pembayaran Tagihan Supplier)
# ===========================================================================

@finance_bp.get("/pos")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def list_finance_pos():
    """Daftar PO yang menunggu pembayaran atau yang sudah dibayar."""
    status = request.args.get("status")
    query = TPSPurchaseOrder.query
    if status:
        query = query.filter_by(status=status)
    else:
        query = query.filter(TPSPurchaseOrder.status.in_(["approved", "paid", "received"]))

    pos = query.order_by(TPSPurchaseOrder.created_at.desc()).all()
    return jsonify({
        "data": [purchase_order_to_dict(po) for po in pos],
        "total": len(pos),
    })


@finance_bp.post("/pos/<int:po_id>/pay")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def finance_pay_po(po_id):
    """Finance memproses pembayaran tagihan PO restock ke Supplier."""
    po = TPSPurchaseOrder.query.get(po_id)
    if not po:
        return jsonify({"message": "PO tidak ditemukan"}), 404
    if po.status != "approved":
        return jsonify({"message": f"PO belum disetujui Manager (status saat ini: {po.status})"}), 400

    data = request.get_json(silent=True) or {}
    notes = data.get("notes") or ""

    user = current_user()
    old_status = po.status
    po.status = "paid"
    po.paid_by = user.id
    if notes:
        po.notes = f"{po.notes or ''} [Finance: {notes}]"

    db.session.commit()

    log_action(
        action="PAY_PO",
        entity_type="purchase_order",
        entity_id=str(po.id),
        before={"status": old_status, "po_number": po.po_number, "total_cost": float(po.total_cost)},
        after={"status": "paid", "po_number": po.po_number, "total_cost": float(po.total_cost), "notes": notes},
    )

    formatted_amount = f"Rp {int(po.total_cost or 0):,}".replace(",", ".")
    notify_role(
        role="warehouse_staff",
        type="po_approval",
        title=f"PO Dibayar Siap Diterima: {po.po_number}",
        body=f"Tagihan {po.po_number} ({formatted_amount}) telah dilunasi Finance. Silakan catat penerimaan fisik saat barang tiba.",
        link="/warehouse/po",
        dedupe_key=f"po-{po.id}-paid-wh"
    )

    return jsonify({
        "message": f"Tagihan PO {po.po_number} sebesar Rp{po.total_cost:,} berhasil dibayarkan ke supplier.",
        "data": purchase_order_to_dict(po),
    })


# ===========================================================================
# 2. Refund Klaim Retur Pelanggan (hanya klaim yang sudah diterima gudang)
# ===========================================================================

@finance_bp.get("/refunds")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def list_refundable_orders():
    """Daftar klaim retur yang siap dicairkan (status 'received') atau sudah di-refund ('refunded')."""
    status = (request.args.get("status") or "").strip().lower()
    query = TPSReturnRequest.query
    if status in ("received", "refunded"):
        query = query.filter_by(status=status)
    else:
        query = query.filter(TPSReturnRequest.status.in_(["received", "refunded"]))

    claims = query.order_by(TPSReturnRequest.updated_at.desc(), TPSReturnRequest.id.desc()).limit(100).all()
    results = []
    pending_claims_count = 0
    for ret in claims:
        if ret.status == "received":
            pending_claims_count += 1
        od = order_to_dict(ret.order) if ret.order else {"id": ret.order_id}
        od["return_request"] = ret.to_dict()
        results.append(od)

    return jsonify({
        "data": results,
        "total": len(results),
        "pending_claims_count": pending_claims_count,
    })


@finance_bp.post("/orders/<int:order_id>/refund")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def process_order_refund(order_id):
    """Finance memproses pencairan dana (refund) untuk klaim retur berstatus 'received'."""
    order = TPSOrder.query.get(order_id)
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    if order.payment_status == "refunded":
        return jsonify({"message": "Pesanan ini sudah pernah di-refund"}), 409

    # Wajib ada klaim retur dengan status 'received' (sudah diverifikasi toko & diterima fisik gudang)
    return_req = (
        TPSReturnRequest.query.filter_by(order_id=order.id)
        .order_by(TPSReturnRequest.id.desc())
        .first()
    )
    if not return_req or return_req.status != "received":
        curr = return_req.status if return_req else "belum ada klaim retur"
        return jsonify({
            "message": f"Refund ditolak: klaim retur harus diverifikasi toko dan diterima gudang terlebih dahulu (status saat ini: {curr})."
        }), 409

    data = request.get_json(silent=True) or {}
    reason = (data.get("reason") or "Pengembalian dana klaim retur disetujui Finance").strip()

    user = current_user()
    old_order_status = order.order_status
    old_payment_status = order.payment_status

    order.payment_status = "refunded"
    order.order_status = "cancelled"
    order.handled_by_staff_id = user.id if user else order.handled_by_staff_id

    return_req.status = "refunded"
    return_req.refund_amount = order.total_price
    return_req.updated_at = datetime.utcnow()

    db.session.commit()

    log_action(
        action="PROCESS_REFUND",
        entity_type="order",
        entity_id=str(order.id),
        before={
            "order_status": old_order_status,
            "payment_status": old_payment_status,
            "invoice_code": order.invoice_code,
            "total_price": float(order.total_price),
        },
        after={
            "order_status": "cancelled",
            "payment_status": "refunded",
            "reason": reason,
            "return_number": return_req.return_number,
        },
    )

    from ..notifications import notify
    if order.customer:
        formatted_amount = f"Rp {int(order.total_price):,}".replace(",", ".")
        notify(
            recipient=order.customer,
            type="refund",
            title=f"Dana Refund Telah Dicairkan: {order.invoice_code}",
            body=f"Pengembalian dana sebesar {formatted_amount} untuk klaim {return_req.return_number} telah diproses Finance.",
            link="/returns",
            dedupe_key=f"refund-done-{order.id}"
        )

    res_data = order_to_dict(order)
    res_data["return_request"] = return_req.to_dict()

    return jsonify({
        "message": f"Refund klaim {return_req.return_number} ({order.invoice_code}) berhasil diproses",
        "data": res_data,
    })


# ===========================================================================
# 3. Laporan Keuangan: Pendapatan vs HPP (Cost of Goods Sold & Margin)
# ===========================================================================

def _resolve_order_unit_cogs(o) -> int:
    """Samakan rumus HPP dengan ETL EIS (_SALES_SQL)."""
    if o.bundle_id and o.bundle:
        return int(o.bundle.total_cogs or 0)
    if o.variant:
        return int(o.variant.cost_price or 0)
    if o.product and o.product.variants:
        first_var = min(o.product.variants, key=lambda v: v.id)
        return int(first_var.cost_price or 0)
    return 0


_PNL_PERIOD_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _shift_ym(year: int, month: int, delta: int) -> str:
    idx = (year * 12 + (month - 1)) + delta
    return f"{idx // 12:04d}-{(idx % 12) + 1:02d}"


@finance_bp.get("/pnl")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def get_pnl_report():
    """Laporan Pendapatan Penjualan vs HPP (Harga Pokok Penjualan) & Laba Kotor (identik dengan MIS/EIS)."""
    raw_period = (request.args.get("period") or "").strip().lower()
    today = date.today()
    cur_ym = today.strftime("%Y-%m")
    if raw_period == "all":
        effective_period = "all"
    elif _PNL_PERIOD_RE.match(raw_period):
        effective_period = raw_period
    else:
        effective_period = cur_ym

    ym_rows = (
        db.session.query(func.date_format(func.coalesce(TPSOrder.paid_at, TPSOrder.created_at), "%Y-%m"))
        .filter(TPSOrder.payment_status == "paid", TPSOrder.order_status != "cancelled")
        .distinct()
        .all()
    )
    periods_set = {r[0] for r in ym_rows if r[0]}
    for i in range(6):
        periods_set.add(_shift_ym(today.year, today.month, -i))
    available_periods = sorted(periods_set, reverse=True)

    query = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    )
    if effective_period != "all":
        query = query.filter(
            func.date_format(func.coalesce(TPSOrder.paid_at, TPSOrder.created_at), "%Y-%m") == effective_period
        )

    paid_orders = query.all()

    total_revenue = sum(int(o.total_price or 0) - int(o.shipping_cost or 0) for o in paid_orders)
    total_shipping_revenue = sum(int(o.shipping_cost or 0) for o in paid_orders)
    total_items_sold = sum(int(o.quantity or 0) for o in paid_orders)

    total_cogs = 0
    product_pnl_map = {}

    channels_map = {
        "in_store_pos": {"name": "In-Store POS (Offline Store)", "revenue": 0, "orders": 0, "cogs": 0},
        "pickup": {"name": "Click & Collect (Ambil di Toko)", "revenue": 0, "orders": 0, "cogs": 0},
        "delivery": {"name": "Online Courier (Ekspedisi)", "revenue": 0, "orders": 0, "cogs": 0},
    }
    branch_pnl = {}

    for o in paid_orders:
        order_rev = int(o.total_price or 0) - int(o.shipping_cost or 0)
        unit_c = _resolve_order_unit_cogs(o)
        c_cost = unit_c * int(o.quantity or 0)
        total_cogs += c_cost

        prod_name = o.bundle.name if (o.bundle_id and o.bundle) else (o.product.name if o.product else "Produk Tanpa Referensi")
        prod_cat = "Rig Bundle" if o.bundle_id else (o.product.category if o.product else "")
        if prod_name not in product_pnl_map:
            product_pnl_map[prod_name] = {
                "product_name": prod_name,
                "category": prod_cat,
                "units_sold": 0,
                "revenue": 0,
                "cogs": 0,
                "gross_profit": 0,
            }
        product_pnl_map[prod_name]["units_sold"] += int(o.quantity or 0)
        product_pnl_map[prod_name]["revenue"] += order_rev
        product_pnl_map[prod_name]["cogs"] += c_cost
        product_pnl_map[prod_name]["gross_profit"] += (order_rev - c_cost)

        ckey = normalize_fulfillment_method(o.fulfillment_method)
        channels_map[ckey]["revenue"] += order_rev
        channels_map[ckey]["orders"] += 1
        channels_map[ckey]["cogs"] += c_cost

        if o.pickup_branch and ckey != "delivery":
            b_name = o.pickup_branch.name.replace("Focalpoint.pro — ", "").replace("Overtone Offline Store — ", "").split(" (")[0]
            if b_name not in branch_pnl:
                branch_pnl[b_name] = {"branch_name": b_name, "revenue": 0, "orders": 0, "cogs": 0, "margin": 0}
            branch_pnl[b_name]["revenue"] += order_rev
            branch_pnl[b_name]["orders"] += 1
            branch_pnl[b_name]["cogs"] += c_cost
            branch_pnl[b_name]["margin"] += (order_rev - c_cost)

    gross_profit = total_revenue - total_cogs
    gross_margin_pct = round((gross_profit / total_revenue * 100), 2) if total_revenue > 0 else 0.0

    paid_pos = TPSPurchaseOrder.query.filter(TPSPurchaseOrder.status.in_(["paid", "received"])).all()
    total_po_expenditure = sum(po.total_cost for po in paid_pos)

    top_products = sorted(product_pnl_map.values(), key=lambda x: x["gross_profit"], reverse=True)

    return jsonify({
        "period": effective_period,
        "available_periods": available_periods,
        "summary": {
            "total_revenue": total_revenue,
            "total_shipping_revenue": total_shipping_revenue,
            "total_cogs": total_cogs,
            "gross_profit": gross_profit,
            "gross_margin_pct": gross_margin_pct,
            "total_items_sold": total_items_sold,
            "total_orders": len(paid_orders),
            "total_po_expenditure": total_po_expenditure,
        },
        "breakdown": top_products[:20],
        "channel_breakdown": [
            {
                "key": k,
                "name": v["name"],
                "revenue": v["revenue"],
                "orders": v["orders"],
                "cogs": v["cogs"],
                "margin": v["revenue"] - v["cogs"],
                "percentage": round((v["revenue"] / total_revenue * 100), 1) if total_revenue > 0 else 0,
            }
            for k, v in channels_map.items()
        ],
        "branch_performance": sorted(branch_pnl.values(), key=lambda x: x["revenue"], reverse=True),
    })


@finance_bp.get("/stats")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def finance_stats():
    """Statistik ringkas dashboard Finance."""
    paid_orders = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
    ).all()
    total_revenue = sum(int(o.total_price or 0) - int(o.shipping_cost or 0) for o in paid_orders)

    pending_pos = TPSPurchaseOrder.query.filter_by(status="approved").count()
    paid_pos = TPSPurchaseOrder.query.filter(TPSPurchaseOrder.status.in_(["paid", "received"])).count()
    refunded_count = TPSReturnRequest.query.filter_by(status="refunded").count()
    pending_refunds = TPSReturnRequest.query.filter_by(status="received").count()

    return jsonify({
        "data": {
            "total_revenue": total_revenue,
            "pending_po_payments": pending_pos,
            "completed_pos": paid_pos,
            "pending_refunds": pending_refunds,
            "refunded_orders": refunded_count,
            "items_sold": sum(int(o.quantity or 0) for o in paid_orders),
        }
    })


@finance_bp.get("/transactions")
@roles_required(ROLE_FINANCE, ROLE_SUPER_ADMIN)
def list_transactions():
    """Audit transaksi penjualan retail dengan dukungan paginasi server."""
    raw_page = request.args.get("page")
    raw_limit = request.args.get("limit")
    q = (request.args.get("q") or "").strip()
    payment_status = (request.args.get("payment_status") or "").strip()
    method = (request.args.get("method") or "").strip()

    query = TPSOrder.query
    if q:
        like = f"%{q}%"
        query = query.filter(
            (TPSOrder.invoice_code.ilike(like))
            | (TPSOrder.buyer_name.ilike(like))
            | (TPSOrder.buyer_email.ilike(like))
        )
    if payment_status and payment_status != "all":
        query = query.filter(TPSOrder.payment_status == payment_status)
    if method and method != "all":
        if method == "pickup":
            query = query.filter(TPSOrder.fulfillment_method.in_(["pickup", "click_and_collect"]))
        else:
            query = query.filter(TPSOrder.fulfillment_method == method)

    total = query.count()
    ordered = query.order_by(TPSOrder.created_at.desc(), TPSOrder.id.desc())

    if raw_page is not None:
        try:
            limit = max(1, min(100, int(raw_limit or 25)))
        except (TypeError, ValueError):
            limit = 25
        try:
            page = max(1, int(raw_page or 1))
        except (TypeError, ValueError):
            page = 1
        pages = max(1, math.ceil(total / limit))
        if page > pages:
            page = pages
        items = ordered.offset((page - 1) * limit).limit(limit).all()
        return jsonify({
            "data": [order_to_dict(o) for o in items],
            "total": total,
            "page": page,
            "pages": pages,
            "limit": limit,
        })

    items = ordered.limit(100).all()
    return jsonify({
        "data": [order_to_dict(o) for o in items],
        "total": total,
    })
