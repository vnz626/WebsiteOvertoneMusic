"""
Checkout peralatan sinema, verifikasi pesanan, simulator pembayaran instan, dan resi / kode ambil barang.
Mendukung fulfillment: 'delivery' (ekspedisi) dan 'pickup' (ambil di cabang showroom / Click & Collect).
"""
import io
import uuid
from datetime import datetime

from flask import Blueprint, jsonify, request, send_file
from flask_jwt_extended import jwt_required

from ..constants import normalize_fulfillment_method
from ..documents import PDF_AVAILABLE, build_invoice_pdf, build_ticket_pdf
from ..extensions import db
from ..models.models import TPSProduct, TPSProductVariant, TPSOrder, TPSStoreBranch, OASStaff, TPSCustomer, TPSOrderStatusHistory
from ..notifications import notify, send_mail
from ..services.inventory_service import InsufficientStock, apply_stock_movement
from ..services.outbox_service import trigger_order_notifications
from ..security import (
    ROLE_SUPER_ADMIN,
    ROLE_USER,
    current_user,
    roles_required,
)
from ..serializers import order_to_dict

orders_bp = Blueprint("orders", __name__)


def _new_invoice_code():
    return "FP-" + datetime.utcnow().strftime("%Y%m%d") + "-" + uuid.uuid4().hex[:6].upper()


def _new_pickup_code():
    return "PICKUP-" + uuid.uuid4().hex[:8].upper()


@orders_bp.post("")
@orders_bp.post("/")
@roles_required()
def create_order():
    """Checkout peralatan sinema dengan pilihan pengiriman (Delivery atau Click & Collect)."""
    data = request.get_json(silent=True) or {}
    user = current_user()

    prod_id = data.get("product_id") or data.get("event_id") or 0
    variant_id = data.get("variant_id") or data.get("tier_id")

    product = TPSProduct.query.get(prod_id)
    if not product or product.status != "published":
        return jsonify({"message": "Produk tidak ditemukan atau belum dipublikasikan"}), 404

    variant = TPSProductVariant.query.get(variant_id) if variant_id else None
    if variant and variant.product_id != product.id:
        variant = None
    if not variant:
        variant = (
            TPSProductVariant.query.filter_by(product_id=product.id, is_active=True)
            .order_by(TPSProductVariant.id.asc())
            .first()
            or TPSProductVariant.query.filter_by(product_id=product.id)
            .order_by(TPSProductVariant.id.asc())
            .first()
        )

    try:
        quantity = int(data.get("quantity") or 1)
    except (TypeError, ValueError):
        quantity = 1
    if quantity < 1:
        return jsonify({"message": "Jumlah pembelian minimal 1 unit"}), 400

    if not variant:
        return jsonify({"message": "Varian produk tidak tersedia untuk transaksi ini"}), 400

    if quantity > int(variant.stock or 0):
        return jsonify({"message": f"Stok varian {variant.variant_name} hanya tersisa {variant.stock} unit"}), 400

    buyer_name = (data.get("buyer_name") or (user.name if user else "")).strip()
    buyer_email = (data.get("buyer_email") or (user.email if user else "")).strip()
    buyer_phone = (data.get("buyer_phone") or (user.phone if user else "") or "").strip()
    if not buyer_name or not buyer_email or not buyer_phone:
        return jsonify({"message": "Nama, email, dan nomor HP pembeli wajib diisi"}), 400

    # Metode pemenuhan pesanan yang ternormalisasi ('delivery' / 'pickup')
    fulfillment_method = normalize_fulfillment_method(data.get("fulfillment_method"))
    if fulfillment_method not in ("delivery", "pickup"):
        fulfillment_method = "delivery"

    pickup_branch_id = None
    shipping_address = None
    shipping_courier = None
    shipping_cost = 0

    if fulfillment_method == "pickup":
        pickup_branch_id = (
            data.get("pickup_branch_id")
            or data.get("store_branch_id")
            or data.get("pickup_venue_id")
            or product.branch_id
        )
        if not pickup_branch_id:
            first_branch = TPSStoreBranch.query.filter(TPSStoreBranch.branch_type != "warehouse").first() or TPSStoreBranch.query.first()
            pickup_branch_id = first_branch.id if first_branch else None
    else:
        shipping_address = (data.get("shipping_address") or "Alamat pengiriman pelanggan").strip()
        shipping_courier = (data.get("shipping_courier") or data.get("courier_name") or "JNE Trucking").strip()
        shipping_cost = int(data.get("shipping_cost") or 45000)

    # Unit price (Gunakan clearance_price jika promo clearance aktif)
    if getattr(variant, "is_clearance_active", False) and getattr(variant, "clearance_price", None) is not None:
        item_price = int(variant.clearance_price)
    else:
        item_price = int(variant.price or product.price)

    subtotal = item_price * quantity
    total_price = subtotal + (shipping_cost if fulfillment_method == "delivery" else 0)

    # Simulator Pembayaran Otomatis: langsung 'paid'
    simulate_pay = data.get("simulate_payment", True)
    payment_status = "paid" if simulate_pay else "pending"
    pickup_code = _new_pickup_code() if (simulate_pay and fulfillment_method == "pickup") else None
    paid_at = datetime.utcnow() if simulate_pay else None
    order_status = "ready_for_pickup" if (simulate_pay and fulfillment_method == "pickup") else "processing"

    order = TPSOrder(
        invoice_code=_new_invoice_code(),
        customer_id=user.id if isinstance(user, TPSCustomer) else None,
        product_id=product.id,
        variant_id=variant.id,
        quantity=quantity,
        unit_price=item_price,
        total_price=total_price,
        fulfillment_method=fulfillment_method,
        pickup_branch_id=pickup_branch_id,
        pickup_code=pickup_code,
        pickup_status="ready" if pickup_code else "pending",
        shipping_address=shipping_address,
        shipping_courier=shipping_courier,
        shipping_cost=shipping_cost,
        payment_method=data.get("payment_method") or "Focalpoint Pay (Simulasi)",
        payment_status=payment_status,
        order_status=order_status,
        buyer_name=buyer_name,
        buyer_email=buyer_email,
        buyer_phone=buyer_phone,
        paid_at=paid_at,
    )
    db.session.add(order)
    db.session.flush()

    if simulate_pay:
        try:
            apply_stock_movement(
                variant_id=variant.id,
                qty_delta=-quantity,
                movement_type="sale_online",
                reference_code=order.invoice_code,
                branch_id=pickup_branch_id if fulfillment_method == "pickup" else None,
                operator=user if isinstance(user, OASStaff) else None,
                note=f"Penjualan online ({fulfillment_method}) Invoice: {order.invoice_code}",
            )
        except InsufficientStock as exc:
            db.session.rollback()
            return jsonify({"message": str(exc)}), 400

    db.session.commit()

    # Trigger Notifikasi Email/WhatsApp & Dashboard
    initial_trigger = "ready_for_pickup" if (simulate_pay and fulfillment_method == "pickup") else ("payment_confirmed" if simulate_pay else "order_created")
    trigger_order_notifications(
        order=order,
        template_key=initial_trigger,
        actor=buyer_name,
        note=f"Pesanan berhasil dibuat ({fulfillment_method}). Status: {order.order_status}"
    )

    return jsonify({
        "message": "Pesanan berhasil diproses dan lunas!" if simulate_pay else "Pesanan dibuat",
        "data": order_to_dict(order),
    }), 201


@orders_bp.get("/my")
@jwt_required()
def my_orders():
    """Daftar riwayat pesanan milik akun yang sedang login."""
    user = current_user()
    if not user:
        return jsonify({"message": "Pengguna tidak ditemukan"}), 404

    query = TPSOrder.query
    if isinstance(user, TPSCustomer):
        query = query.filter((TPSOrder.customer_id == user.id) | (TPSOrder.buyer_email == user.email))
    else:
        query = query.filter_by(buyer_email=user.email)

    orders = query.order_by(TPSOrder.created_at.desc()).all()
    return jsonify({"data": [order_to_dict(o) for o in orders], "total": len(orders)})


@orders_bp.get("/<invoice_code>")
@jwt_required()
def detail_order(invoice_code):
    """Detail satu order transaksi berdasarkan kode invoice."""
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return jsonify({"message": "Transaksi tidak ditemukan"}), 404
    return jsonify({"data": order_to_dict(order)})


@orders_bp.post("/<invoice_code>/pay")
@jwt_required()
def pay_order(invoice_code):
    """Simulator pembayaran instan pesanan."""
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    if order.payment_status == "paid":
        return jsonify({"message": "Pesanan sudah lunas", "data": order_to_dict(order)})

    user = current_user()
    norm_method = normalize_fulfillment_method(order.fulfillment_method)
    order.fulfillment_method = norm_method
    order.payment_status = "paid"
    order.paid_at = datetime.utcnow()
    if norm_method == "pickup":
        order.pickup_code = order.pickup_code or _new_pickup_code()
        order.pickup_status = "ready"
        order.order_status = "ready_for_pickup"
    else:
        order.order_status = "processing"

    target_variant = order.variant
    if not target_variant and order.product_id:
        target_variant = (
            TPSProductVariant.query.filter_by(product_id=order.product_id)
            .order_by(TPSProductVariant.id.asc())
            .first()
        )
        if target_variant:
            order.variant_id = target_variant.id

    if target_variant:
        try:
            apply_stock_movement(
                variant_id=target_variant.id,
                qty_delta=-order.quantity,
                movement_type="sale_online",
                reference_code=order.invoice_code,
                branch_id=order.pickup_branch_id if norm_method == "pickup" else None,
                operator=user if isinstance(user, OASStaff) else None,
                note=f"Pelunasan simulator. Invoice: {order.invoice_code}",
            )
        except InsufficientStock as exc:
            db.session.rollback()
            return jsonify({"message": str(exc)}), 400

    db.session.commit()

    # Trigger Notifikasi Pelunasan
    trigger_order_notifications(
        order=order,
        template_key="ready_for_pickup" if norm_method == "pickup" else "payment_confirmed",
        actor=user.name if user else "Pembayaran Simulator",
        note=f"Pembayaran berhasil diverifikasi. Status: {order.order_status}"
    )

    return jsonify({"message": "Pembayaran instan berhasil!", "data": order_to_dict(order)})


@orders_bp.get("/<invoice_code>/timeline")
@jwt_required()
def get_order_timeline(invoice_code):
    """Mengambil riwayat kronologis status pesanan untuk timeline stepper UI."""
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    user = current_user()
    # Pastikan user berhak melihat (customer pemilik atau staf internal)
    if isinstance(user, TPSCustomer) and order.customer_id != user.id and order.buyer_email != user.email:
        return jsonify({"message": "Akses ditolak"}), 403

    history = TPSOrderStatusHistory.query.filter_by(order_id=order.id).order_by(TPSOrderStatusHistory.created_at.asc()).all()

    # Jika history belum ada (pesanan lama sebelum migrasi), buat entry representasi awal
    timeline_data = [h.to_dict() for h in history]
    if not timeline_data:
        timeline_data = [{
            "id": 0,
            "order_id": order.id,
            "status": order.order_status,
            "note": f"Pesanan dibuat dan tercatat dalam sistem ({order.order_status})",
            "actor": "Sistem Focalpoint",
            "created_at": order.created_at.isoformat() if order.created_at else None
        }]

    return jsonify({
        "order": order_to_dict(order),
        "timeline": timeline_data,
        "current_status": order.order_status,
        "fulfillment_method": order.fulfillment_method,
        "tracking_number": order.tracking_number,
        "shipping_courier": order.shipping_courier,
        "pickup_code": order.pickup_code,
        "pickup_status": order.pickup_status,
        "branch": {
            "name": order.pickup_branch.name,
            "address": order.pickup_branch.address,
            "city": order.pickup_branch.city
        } if order.pickup_branch else None
    })


@orders_bp.get("/track")
def track_guest_order():
    """Endpoint pelacakan pesanan publik / tamu (tanpa perlu login). Verifikasi invoice + email/phone."""
    invoice_code = (request.args.get("invoice") or request.args.get("invoice_code") or "").strip()
    contact = (request.args.get("contact") or request.args.get("email") or request.args.get("phone") or "").strip().lower()

    if not invoice_code or not contact:
        return jsonify({"message": "Kode invoice dan kontak (email / no. WhatsApp) wajib diisi"}), 400

    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return jsonify({"message": "Pesanan dengan nomor invoice tersebut tidak ditemukan"}), 404

    # Normalisasi nomor telepon dan email untuk pencocokan aman
    clean_contact = contact.replace(" ", "").replace("-", "")
    order_email = (order.buyer_email or "").strip().lower()
    order_phone = (order.buyer_phone or "").strip().replace(" ", "").replace("-", "")

    # Cek apakah kontak cocok dengan email atau nomor hp
    is_match = False
    if clean_contact == order_email:
        is_match = True
    elif clean_contact in order_phone or order_phone in clean_contact:
        is_match = True
    elif (clean_contact.startswith("08") and ("628" + clean_contact[2:]) in order_phone) or \
         (clean_contact.startswith("628") and ("08" + clean_contact[3:]) in order_phone):
        is_match = True

    if not is_match:
        return jsonify({"message": "Nomor invoice atau kontak tidak cocok. Mohon periksa kembali email atau nomor WhatsApp yang digunakan saat pemesanan."}), 403

    history = TPSOrderStatusHistory.query.filter_by(order_id=order.id).order_by(TPSOrderStatusHistory.created_at.asc()).all()
    timeline_data = [h.to_dict() for h in history]
    if not timeline_data:
        timeline_data = [{
            "id": 0,
            "order_id": order.id,
            "status": order.order_status,
            "note": f"Pesanan dibuat dan tercatat dalam sistem ({order.order_status})",
            "actor": "Sistem Focalpoint",
            "created_at": order.created_at.isoformat() if order.created_at else None
        }]

    return jsonify({
        "order": order_to_dict(order),
        "timeline": timeline_data,
        "current_status": order.order_status,
        "fulfillment_method": order.fulfillment_method,
        "tracking_number": order.tracking_number,
        "shipping_courier": order.shipping_courier,
        "pickup_code": order.pickup_code if order.payment_status == "paid" else None,
        "pickup_status": order.pickup_status,
        "branch": {
            "name": order.pickup_branch.name,
            "address": order.pickup_branch.address,
            "city": order.pickup_branch.city
        } if order.pickup_branch else None
    })


@orders_bp.get("/<invoice_code>/invoice")
def get_invoice_pdf(invoice_code):
    """Download PDF Invoice pesanan instrumen."""
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    if not PDF_AVAILABLE:
        return jsonify({"message": "Modul PDF Reportlab tidak tersedia di server"}), 501

    pdf_bytes = build_invoice_pdf(order)
    return send_file(
        io.BytesIO(pdf_bytes),
        mimetype="application/pdf",
        as_attachment=True,
        download_name=f"invoice-{order.invoice_code}.pdf",
    )
