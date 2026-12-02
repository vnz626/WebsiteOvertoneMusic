"""
API Warehouse & Fulfillment untuk `warehouse_staff` dan `super_admin`:
1. Mengelola stok fisik & serial number (tps_inventory_logs).
2. Pemrosesan pesanan delivery: packing & input nomor resi (tracking_number).
3. Pemantauan stok menipis (low stock alerts) untuk kebutuhan restock PO.
"""
from datetime import datetime
import math
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models.models import (
    TPSProduct,
    TPSProductVariant,
    TPSInventoryLog,
    TPSOrder,
    TPSStoreBranch,
    TPSStockTransfer,
    TPSBranchStock,
    TPSPurchaseOrder,
    TPSReturnRequest,
)
from ..security import (
    ROLE_MANAGER,
    ROLE_SUPER_ADMIN,
    ROLE_WAREHOUSE_STAFF,
    current_user,
    roles_required,
)
from ..serializers import product_to_dict, inventory_log_to_dict, order_to_dict
from ..audit import log_action
from ..notifications import notify_low_stock
from ..services.inventory_service import InsufficientStock, apply_stock_movement
from ..services.outbox_service import trigger_order_notifications

warehouse_bp = Blueprint("warehouse", __name__)


def _inventory_handler():
    q = (request.args.get("q") or "").strip()
    category = (request.args.get("category") or "").strip()
    raw_page = request.args.get("page")
    raw_limit = request.args.get("limit")

    query = TPSProduct.query.filter_by(status="published")
    if category and category != "all":
        query = query.filter(TPSProduct.category == category)
    if q:
        like = f"%{q}%"
        var_pids = (
            db.session.query(TPSProductVariant.product_id)
            .filter(
                TPSProductVariant.is_active == True,
                (TPSProductVariant.sku_code.ilike(like))
                | (TPSProductVariant.variant_name.ilike(like)),
            )
            .distinct()
        )
        query = query.filter(
            (TPSProduct.name.ilike(like))
            | (TPSProduct.sku_prefix.ilike(like))
            | (TPSProduct.id.in_(var_pids))
        )

    total = query.count()
    ordered = query.order_by(TPSProduct.name.asc())

    limit = None
    page = 1
    pages = 1
    if raw_page is not None or raw_limit is not None:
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
        products = ordered.offset((page - 1) * limit).limit(limit).all()
    else:
        products = ordered.all()

    inventory_items = []
    for p in products:
        variants = p.variants.filter_by(is_active=True).all()
        variants_list = []
        for v in variants:
            is_low = v.stock <= 3
            variants_list.append({
                "id": v.id,
                "variant_name": v.variant_name,
                "tier_name": v.variant_name,
                "sku_code": v.sku_code,
                "color_finish": v.color_finish,
                "cost_price": v.cost_price,
                "price": v.price,
                "stock": v.stock,
                "quota": v.stock,
                "sold": 0,
                "weight_kg": v.weight_kg,
                "is_low_stock": is_low,
            })

        is_product_low = p.remaining_quota <= 5
        inventory_items.append({
            "id": p.id,
            "name": p.name,
            "sku_prefix": p.sku_prefix,
            "category": p.category,
            "instrument_type": p.instrument_type,
            "brand": p.brand.name if p.brand else "Official",
            "branch": p.branch.name if p.branch else "Gudang Pusat",
            "location": p.branch.name if p.branch else "Gudang Pusat",
            "stock": p.remaining_quota,
            "total_quota": p.remaining_quota,
            "remaining": p.remaining_quota,
            "is_low_stock": is_product_low,
            "variants": variants_list,
        })

    low_stock_count = TPSProductVariant.query.filter(
        TPSProductVariant.stock <= 3, TPSProductVariant.is_active == True
    ).count()

    return jsonify({
        "data": inventory_items,
        "total": total,
        "page": page,
        "pages": pages,
        "limit": limit or total,
        "total_products": TPSProduct.query.filter_by(status="published").count(),
        "low_stock_count": low_stock_count,
    })


warehouse_bp.get("/inventory")(_inventory_handler)
warehouse_bp.get("/stock")(_inventory_handler)


@warehouse_bp.get("/summary")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def warehouse_summary():
    """Metrik ringkas kartu gudang."""
    total_skus = TPSProductVariant.query.filter_by(is_active=True).count()
    low_stock_skus = TPSProductVariant.query.filter(
        TPSProductVariant.stock <= 3, TPSProductVariant.is_active == True
    ).count()
    pending_dispatch = TPSOrder.query.filter(
        TPSOrder.fulfillment_method == "delivery",
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status.in_(["processing", "packed"]),
    ).count()
    pending_returns = TPSReturnRequest.query.filter_by(status="approved").count()
    pending_receive_pos = TPSPurchaseOrder.query.filter_by(status="paid").count()

    return jsonify({
        "data": {
            "total_skus": total_skus,
            "low_stock_skus": low_stock_skus,
            "low_stock_count": low_stock_skus,
            "pending_dispatch": pending_dispatch,
            "pending_pack_orders": pending_dispatch,
            "pending_returns": pending_returns,
            "pending_receive_pos": pending_receive_pos,
        }
    })


@warehouse_bp.get("/logs")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def get_inventory_logs():
    """Audit trail mutasi stok & serial number dengan paginasi server opsional."""
    raw_page = request.args.get("page")
    raw_limit = request.args.get("limit")
    change_type = (request.args.get("change_type") or "").strip()
    serial = (request.args.get("serial") or "").strip()
    q = (request.args.get("q") or "").strip()

    query = TPSInventoryLog.query
    if change_type and change_type != "all":
        query = query.filter_by(change_type=change_type)
    if serial:
        query = query.filter(TPSInventoryLog.serial_number.ilike(f"%{serial}%"))
    if q:
        like = f"%{q}%"
        query = query.filter(
            (TPSInventoryLog.reference_id.ilike(like))
            | (TPSInventoryLog.serial_number.ilike(like))
            | (TPSInventoryLog.notes.ilike(like))
        )

    total = query.count()
    ordered = query.order_by(TPSInventoryLog.created_at.desc(), TPSInventoryLog.id.desc())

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
        logs = ordered.offset((page - 1) * limit).limit(limit).all()
        return jsonify({
            "data": [inventory_log_to_dict(l) for l in logs],
            "total": total,
            "page": page,
            "pages": pages,
            "limit": limit,
        })

    limit = int(raw_limit or 100)
    logs = ordered.limit(limit).all()
    return jsonify({
        "data": [inventory_log_to_dict(l) for l in logs],
        "total": total,
    })


@warehouse_bp.post("/logs")
@warehouse_bp.post("/stock/adjust")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN)
def add_inventory_log():
    """Penyesuaian stok opname manual / input serial number fisik produk."""
    user = current_user()
    data = request.get_json(silent=True) or {}

    variant_id = data.get("variant_id") or data.get("tier_id")
    branch_id = data.get("branch_id") or data.get("venue_id")
    req_change_type = data.get("change_type") or "adjustment"
    movement_type = req_change_type if req_change_type in (
        "sale_online", "sale_pos", "sale_bundle", "return_restock",
        "po_receive", "transfer_out", "transfer_in", "adjustment"
    ) else "adjustment"
    quantity_change = int(data.get("quantity_change") or 0)
    serial_number = data.get("serial_number")
    notes = data.get("notes") or "Penyesuaian stok fisik gudang"

    variant = TPSProductVariant.query.get(variant_id)
    if not variant:
        return jsonify({"message": "Varian SKU tidak ditemukan"}), 404

    stock_before = int(variant.stock or 0)
    ref_code = (data.get("reference_id") or f"ADJ-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}").strip()
    try:
        log_entry = apply_stock_movement(
            variant_id=variant.id,
            qty_delta=quantity_change,
            movement_type=movement_type,
            reference_code=ref_code,
            branch_id=branch_id,
            operator=user,
            serial_number=serial_number,
            note=notes,
        )
    except (InsufficientStock, ValueError) as exc:
        db.session.rollback()
        return jsonify({"message": str(exc)}), 400

    stock_after = int(log_entry.stock_after)
    db.session.commit()

    log_action(
        action="ADJUST_STOCK",
        entity_type="product_variant",
        entity_id=str(variant.id),
        before={"stock": stock_before, "sku_code": variant.sku_code},
        after={
            "stock": stock_after,
            "quantity_change": quantity_change,
            "change_type": movement_type,
            "serial_number": serial_number,
            "notes": notes,
        },
    )

    # Trigger Notifikasi Stok Menipis ke Tim Gudang
    if stock_after <= 3:
        product_name = variant.product.name if variant.product else variant.variant_name
        notify_low_stock(
            variant_id=variant.id,
            sku=variant.sku_code,
            product_name=product_name,
            current_stock=stock_after,
            threshold=3
        )

    return jsonify({
        "message": "Penyesuaian stok berhasil disimpan",
        "data": inventory_log_to_dict(log_entry),
    }), 201


@warehouse_bp.get("/orders")
@warehouse_bp.get("/orders/delivery")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN)
def get_delivery_orders():
    """Daftar pesanan ekspedisi (delivery) yang perlu dipacking & dikirim."""
    status = request.args.get("status")
    query = TPSOrder.query.filter_by(fulfillment_method="delivery")

    if status:
        query = query.filter_by(order_status=status)
    else:
        # Default: pesanan yang sudah lunas dan menunggu pengiriman / dalam pengiriman
        query = query.filter(TPSOrder.order_status.in_(["processing", "shipped", "delivered"]))

    orders = query.order_by(TPSOrder.created_at.desc()).all()
    return jsonify({
        "data": [order_to_dict(o) for o in orders],
        "total": len(orders),
    })


@warehouse_bp.post("/orders/<int:order_id>/pack")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN)
def pack_order(order_id):
    """Warehouse staff menandai pesanan selesai dipacking kayu/kardus."""
    order = TPSOrder.query.get(order_id)
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    user = current_user()
    if order.order_status in ("", None):
        order.order_status = "processing"
    order.handled_by_staff_id = user.id
    db.session.commit()

    # Catat tahap pengemasan di timeline history (kolom ENUM order_status tetap 'processing')
    trigger_order_notifications(
        order=order,
        template_key="packed",
        actor=user.name if user else "Warehouse Specialist",
        note="Pesanan telah diperiksa kelengkapannya dan selesai dikemas untuk pengiriman."
    )

    return jsonify({
        "message": f"Pesanan {order.invoice_code} selesai dikemas dan siap diserahkan ke kurir",
        "data": order_to_dict(order),
    })


@warehouse_bp.post("/orders/<int:order_id>/ship")
@warehouse_bp.post("/orders/<int:order_id>/dispatch")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN)
def ship_order(order_id):
    """Warehouse staff input nomor resi pengiriman kurir (tracking_number)."""
    order = TPSOrder.query.get(order_id)
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    data = request.get_json(silent=True) or {}
    tracking_number = (data.get("tracking_number") or "").strip()
    courier = (data.get("shipping_courier") or order.shipping_courier or "JNE Trucking").strip()

    if not tracking_number:
        return jsonify({"message": "Nomor resi kurir wajib diisi"}), 400

    user = current_user()
    order.tracking_number = tracking_number
    order.shipping_courier = courier
    order.order_status = "shipped"
    order.handled_by_staff_id = user.id
    db.session.commit()

    log_action(
        action="DISPATCH_ORDER",
        entity_type="order",
        entity_id=str(order.id),
        before={"order_status": "packed", "tracking_number": None},
        after={"order_status": "shipped", "tracking_number": tracking_number, "shipping_courier": courier},
    )

    # Trigger Notifikasi Order Shipped dengan Resi (Fitur 1.3)
    trigger_order_notifications(
        order=order,
        template_key="shipped",
        actor=user.name if user else "Logistics Staff",
        note=f"Pesanan telah diserahkan ke kurir {courier}. No. Resi: {tracking_number}"
    )

    return jsonify({
        "message": f"Pesanan {order.invoice_code} berhasil diproses kirim dengan nomor resi {tracking_number}",
        "data": order_to_dict(order),
    })


# ===========================================================================
# 4. Distribusi & Transfer Stok ke Showroom (Fitur Baru #1)
# ===========================================================================

@warehouse_bp.get("/transfers")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN, ROLE_MANAGER)
def get_warehouse_transfers():
    """Warehouse staff melihat antrean permintaan transfer unit dari cabang showroom."""
    status = request.args.get("status")
    query = TPSStockTransfer.query
    if status:
        query = query.filter_by(status=status)

    transfers = query.order_by(TPSStockTransfer.created_at.desc()).all()
    return jsonify({
        "data": [t.to_dict() for t in transfers],
        "total": len(transfers),
        "pending_count": TPSStockTransfer.query.filter_by(status="pending_warehouse").count(),
    })


@warehouse_bp.post("/transfers/<int:transfer_id>/dispatch")
@roles_required(ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN, ROLE_MANAGER)
def dispatch_transfer(transfer_id):
    """
    Warehouse staff mengeksekusi pengiriman unit ke showroom tujuan:
    1. Mengurangi kuota stok di Gudang Pusat (tps__branch_stocks).
    2. Menambah kuota stok di Showroom tujuan (tps__branch_stocks).
    3. Mencatat mutasi inventaris 'stock_transfer_out' dan 'stock_transfer_in' di tps__inventory_logs.
    4. Mengupdate status transfer menjadi 'completed' beserta nomor seri fisik unit.
    """
    transfer = TPSStockTransfer.query.get(transfer_id)
    if not transfer:
        return jsonify({"message": "Data transfer stok tidak ditemukan"}), 404

    if transfer.status == "completed":
        return jsonify({"message": "Transfer ini sudah selesai diproses sebelumnya"}), 400

    data = request.get_json(silent=True) or {}
    serial_numbers = (data.get("serial_numbers") or "").strip()
    notes = (data.get("notes") or "").strip()

    user = current_user()
    var = transfer.variant
    from_branch_id = transfer.from_branch_id
    to_branch_id = transfer.to_branch_id
    qty = transfer.qty
    to_branch_name = transfer.to_branch.name if transfer.to_branch else f"Cabang {to_branch_id}"

    try:
        apply_stock_movement(
            variant_id=var.id,
            qty_delta=-qty,
            movement_type="transfer_out",
            reference_code=transfer.transfer_code,
            branch_id=from_branch_id,
            operator=user,
            serial_number=serial_numbers or None,
            note=f"Kirim stok transfer {transfer.transfer_code} ke {to_branch_name}",
        )
        apply_stock_movement(
            variant_id=var.id,
            qty_delta=qty,
            movement_type="transfer_in",
            reference_code=transfer.transfer_code,
            branch_id=to_branch_id,
            operator=user,
            serial_number=serial_numbers or None,
            note=f"Terima stok transfer {transfer.transfer_code} dari Gudang Pusat",
        )
    except (InsufficientStock, ValueError) as exc:
        db.session.rollback()
        return jsonify({"message": str(exc)}), 400

    # Update status transfer
    transfer.status = "completed"
    transfer.processed_by = user.id if user else None
    if serial_numbers:
        transfer.serial_numbers = serial_numbers
    if notes:
        transfer.notes = f"{transfer.notes} | {notes}" if transfer.notes else notes
    transfer.updated_at = datetime.utcnow()

    db.session.commit()

    return jsonify({
        "message": f"Transfer stok {transfer.transfer_code} ({qty} unit {var.sku_code}) berhasil dipindahkan ke {to_branch_name}!",
        "data": transfer.to_dict(),
    })

