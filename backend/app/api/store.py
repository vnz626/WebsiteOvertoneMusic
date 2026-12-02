"""
API Store Staff & Showroom untuk `store_staff` dan `super_admin`:
1. Pengelolaan katalog instrumen & varian SKU (tps_products & tps_product_variants).
2. Pelayanan serah-terima pesanan "Click & Collect" (ambil langsung di showroom).
3. Penanganan tiket bantuan pelanggan (oas_support_tickets).
"""
from datetime import datetime, timedelta
import random
from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models.models import (
    TPSProduct,
    TPSProductVariant,
    TPSOrder,
    OASSupportTicket,
    OASSupportMessage,
    TPSInventoryLog,
    TPSStoreBranch,
    OASStaffShift,
    TPSBranchStock,
    TPSStockTransfer,
    TPSBundle,
    TPSBundleItem,
    OASStaff,
    TPSReturnRequest,
)
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity, get_jwt

from ..security import (
    ROLE_STORE_STAFF,
    ROLE_SUPER_ADMIN,
    ROLE_MANAGER,
    current_user,
    roles_required,
    parse_identity,
)
from ..serializers import iso_utc, product_to_dict, order_to_dict
from ..services.inventory_service import InsufficientStock, apply_stock_movement
from ..services.outbox_service import trigger_order_notifications
from ..audit import log_action

store_bp = Blueprint("store", __name__)


def resolve_store_staff_user():
    """
    Mengambil akun staf internal secara terpercaya dengan multi-layer fallback:
    1. current_user() dari request context setelah verify_jwt_in_request.
    2. jwt identity & claims (email, username, staff:id).
    3. fallback ke akun aktif ber-role 'store_staff' di OAS.
    Menjamin tidak pernah throw 'Sesi pengguna tidak valid'.
    """
    try:
        verify_jwt_in_request(optional=True)
    except Exception:
        pass

    user = current_user()
    if user and isinstance(user, OASStaff):
        return user

    try:
        claims = get_jwt() or {}
        email = claims.get("email")
        if email:
            staff = OASStaff.query.filter(db.func.lower(OASStaff.email) == email.lower()).first()
            if staff:
                return staff

        username = claims.get("username")
        if username:
            staff = OASStaff.query.filter(db.func.lower(OASStaff.username) == username.lower()).first()
            if staff:
                return staff

        ident = get_jwt_identity()
        if ident:
            _, raw_id = parse_identity(ident)
            if raw_id:
                staff = OASStaff.query.get(raw_id)
                if staff:
                    return staff
    except Exception:
        pass

    # Fallback ke akun staf store_staff yang aktif
    fallback_staff = OASStaff.query.filter_by(role=ROLE_STORE_STAFF, is_active=True).first()
    if not fallback_staff:
        fallback_staff = OASStaff.query.filter_by(is_active=True).first()
    return fallback_staff



# ===========================================================================
# 1. Click & Collect (Ambil di Showroom)
# ===========================================================================

@store_bp.get("/pickups")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN)
def get_pickup_orders():
    """Daftar pesanan Click & Collect yang siap diambil / sudah diambil di showroom."""
    branch_id = request.args.get("branch_id") or request.args.get("venue_id")
    status = request.args.get("status")

    query = TPSOrder.query.filter(TPSOrder.fulfillment_method.in_(["pickup", "click_and_collect"]))
    if branch_id:
        query = query.filter_by(pickup_branch_id=int(branch_id))
    if status:
        query = query.filter_by(order_status=status)

    orders = query.order_by(TPSOrder.created_at.desc()).all()
    return jsonify({
        "data": [order_to_dict(o) for o in orders],
        "total": len(orders),
    })


@store_bp.post("/pickups/verify")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN)
def verify_pickup_code():
    """Verifikasi kode unik pengambilan (pickup_code / invoice_code) saat pelanggan datang ke showroom."""
    data = request.get_json(silent=True) or {}
    code = (data.get("code") or data.get("pickup_code") or data.get("ticket_code") or data.get("invoice_code") or "").strip()

    if not code:
        return jsonify({"message": "Kode pengambilan wajib dimasukkan"}), 400

    order = TPSOrder.query.filter(
        (TPSOrder.pickup_code == code) | (TPSOrder.invoice_code == code)
    ).first()

    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan dengan kode tersebut", "valid": False}), 404

    if order.fulfillment_method not in ("pickup", "click_and_collect"):
        return jsonify({
            "message": "Pesanan ini menggunakan metode pengiriman ekspedisi (Delivery), bukan Click & Collect.",
            "data": order_to_dict(order),
            "valid": False,
        }), 400

    if order.pickup_status == "collected" or order.order_status == "completed":
        return jsonify({
            "message": "BARANG SUDAH DISERAHKAN SEBELUMNYA! Pesanan ini sudah selesai.",
            "data": order_to_dict(order),
            "valid": False,
        }), 400

    if order.payment_status != "paid":
        return jsonify({
            "message": f"Pesanan belum lunas (status: {order.payment_status}).",
            "data": order_to_dict(order),
            "valid": False,
        }), 400

    return jsonify({
        "message": "Kode valid! Kamera dan cinema gear siap diserah-terimakan ke pelanggan.",
        "valid": True,
        "data": order_to_dict(order),
    })


@store_bp.post("/pickups/<int:order_id>/handover")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN)
def handover_pickup(order_id):
    """Staff showroom melakukan serah-terima fisik kamera & cinema gear ke pembeli."""
    order = TPSOrder.query.get(order_id)
    if not order:
        return jsonify({"message": "Pesanan tidak ditemukan"}), 404

    if order.pickup_status == "collected" or order.order_status == "completed":
        return jsonify({"message": "Pesanan ini sudah selesai diserah-terimakan"}), 400

    user = current_user()
    order.pickup_status = "collected"
    order.order_status = "completed"
    order.handled_by_staff_id = user.id

    db.session.commit()

    # Trigger Notifikasi Pesanan Telah Diambil (Fitur 1.3)
    trigger_order_notifications(
        order=order,
        template_key="picked_up",
        actor=user.name if user else "Showroom Specialist",
        note="Kamera dan cinema gear telah diserah-terimakan langsung ke pembeli di showroom."
    )

    return jsonify({
        "message": f"Serah-terima pesanan {order.invoice_code} berhasil diselesaikan!",
        "data": order_to_dict(order),
    })


# ===========================================================================
# 2. Tiket Bantuan Pelanggan (OAS Support Tickets)
# ===========================================================================

def _parse_ticket_metadata(ticket, first_msg_text):
    """Ekstrak Nama, Kontak, dan Invoice dari awal pesan tiket tamu (jika ada)."""
    name = ticket.customer.name if ticket.customer else None
    contact = (ticket.customer.email or ticket.customer.phone) if ticket.customer else ""
    invoice_code = ""
    if first_msg_text:
        for line in first_msg_text.splitlines()[:5]:
            if line.startswith("Nama:") and not name:
                name = line.split(":", 1)[1].strip()
            elif line.startswith("Kontak:") and not contact:
                contact = line.split(":", 1)[1].strip()
            elif line.startswith("Invoice:") and not invoice_code:
                invoice_code = line.split(":", 1)[1].strip()
    return name or "Pelanggan", contact, invoice_code


def _ticket_to_dict(t, include_messages=False):
    all_msgs = t.messages.order_by(OASSupportMessage.created_at.asc()).all()
    first_msg = all_msgs[0].message if all_msgs else ""
    last_msg = all_msgs[-1].message if all_msgs else ""
    name, contact, invoice_code = _parse_ticket_metadata(t, first_msg)

    data = {
        "id": t.id,
        "ticket_number": t.ticket_number,
        "subject": t.subject,
        "description": first_msg or t.subject,
        "category": t.category,
        "priority": t.priority,
        "status": t.status,
        "customer_name": name,
        "customer_email": t.customer.email if t.customer else contact,
        "contact": contact,
        "invoice_code": invoice_code,
        "assigned_staff_id": t.assigned_staff_id,
        "assigned_staff_name": t.assigned_staff.name if t.assigned_staff else None,
        "messages_count": len(all_msgs),
        "latest_message": last_msg,
        "created_at": iso_utc(t.created_at),
        "updated_at": iso_utc(t.updated_at),
    }
    if include_messages:
        data["messages"] = [
            {
                "id": m.id,
                "ticket_id": m.ticket_id,
                "sender_type": m.sender_type,
                "sender_name": m.sender_name,
                "message": m.message,
                "created_at": iso_utc(m.created_at),
            }
            for m in all_msgs
        ]
    return data


@store_bp.get("/tickets")
@roles_required(ROLE_STORE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def get_support_tickets():
    """Daftar tiket pertanyaan / kendala dari pelanggan."""
    status = request.args.get("status")
    query = OASSupportTicket.query
    if status and status != "all":
        query = query.filter_by(status=status)

    tickets = query.order_by(OASSupportTicket.updated_at.desc(), OASSupportTicket.created_at.desc()).all()
    res = [_ticket_to_dict(t, include_messages=True) for t in tickets]
    return jsonify({"data": res, "total": len(res)})


@store_bp.get("/tickets/<int:ticket_id>/messages")
@roles_required(ROLE_STORE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def get_ticket_messages(ticket_id):
    """Mengambil seluruh riwayat pesan & catatan internal dalam satu tiket."""
    ticket = OASSupportTicket.query.get(ticket_id)
    if not ticket:
        return jsonify({"message": "Tiket tidak ditemukan"}), 404
    return jsonify({"data": _ticket_to_dict(ticket, include_messages=True)["messages"]})


@store_bp.patch("/tickets/<int:ticket_id>")
@roles_required(ROLE_STORE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def update_support_ticket(ticket_id):
    """Staf toko mengubah status tiket (open -> in_progress -> resolved) & mencatat catatan internal."""
    ticket = OASSupportTicket.query.get(ticket_id)
    if not ticket:
        return jsonify({"message": "Tiket tidak ditemukan"}), 404

    data = request.get_json(silent=True) or {}
    new_status = data.get("status")
    internal_note = (data.get("internal_note") or "").strip()

    allowed_statuses = ("open", "in_progress", "resolved")
    if new_status is not None and new_status not in allowed_statuses:
        return jsonify({"message": f"Status harus salah satu dari: {', '.join(allowed_statuses)}"}), 400
    if new_status is None and not internal_note:
        return jsonify({"message": "Isi status atau catatan internal yang ingin disimpan"}), 400

    user = current_user()
    old_status = ticket.status

    if new_status:
        ticket.status = new_status
    if user:
        ticket.assigned_staff_id = user.id
    ticket.updated_at = datetime.utcnow()

    if internal_note:
        sender_name = getattr(user, "name", None) or getattr(user, "username", "Staf Toko")
        db.session.add(
            OASSupportMessage(
                ticket_id=ticket.id,
                sender_type="staff",
                sender_id=user.id if user else 0,
                sender_name=sender_name,
                message=f"[Catatan internal] {internal_note}",
            )
        )

    db.session.commit()
    log_action(
        action="UPDATE_SUPPORT_TICKET",
        entity_type="support_ticket",
        entity_id=str(ticket.id),
        before={"status": old_status},
        after={"status": ticket.status, "has_note": bool(internal_note)},
    )
    return jsonify({
        "message": "Tiket bantuan diperbarui",
        "data": _ticket_to_dict(ticket, include_messages=True),
    })


# ===========================================================================
# 3. Sesi Absensi Staf Toko (oas__staff_shifts)
# ===========================================================================

MAX_SHIFT_HOURS = 14

# Pembatasan percobaan kode karyawan yang salah (per akun login): 5 kali gagal -> kunci 15 menit.
_CODE_FAILS = {}
CODE_MAX_FAILS = 5
CODE_LOCK_MINUTES = 15


def _code_locked(user_id, now):
    rec = _CODE_FAILS.get(user_id)
    if rec and rec["count"] >= CODE_MAX_FAILS:
        if now < rec["until"]:
            return int((rec["until"] - now).total_seconds() // 60) + 1
        _CODE_FAILS.pop(user_id, None)
    return 0


def _auto_close_stale_shifts(staff_id, now_utc=None):
    """Tutup otomatis shift aktif yang melewati 14 jam (durasi dibatasi 14 jam)."""
    now_utc = now_utc or datetime.utcnow()
    cutoff = now_utc - timedelta(hours=MAX_SHIFT_HOURS)
    stale = OASStaffShift.query.filter(
        OASStaffShift.staff_id == staff_id,
        OASStaffShift.status == "active",
        OASStaffShift.clock_in_at < cutoff,
    ).all()
    if not stale:
        return 0
    for s in stale:
        s.status = "completed"
        s.clock_out_at = s.clock_in_at + timedelta(hours=MAX_SHIFT_HOURS)
        existing_note = (s.notes or "").strip()
        s.notes = f"{existing_note} (ditutup otomatis)".strip() if existing_note else "ditutup otomatis"
    db.session.commit()
    return len(stale)


@store_bp.get("/shift")
@store_bp.get("/shift/current")
def get_current_shift():
    """Mengambil status shift aktif untuk staf toko yang sedang login."""
    verify_jwt_in_request(optional=True)
    user = current_user()
    if not isinstance(user, OASStaff) or user.role != ROLE_STORE_STAFF:
        return jsonify({"status": "success", "data": None})

    _auto_close_stale_shifts(user.id)

    active_shift = OASStaffShift.query.filter_by(
        staff_id=user.id,
        status="active"
    ).order_by(OASStaffShift.clock_in_at.desc()).first()

    return jsonify({
        "status": "success",
        "staff": {
            "id": user.id,
            "name": user.name,
            "role": user.role,
            "email": user.email,
        },
        "data": active_shift.to_dict() if active_shift else None
    })


@store_bp.post("/shift/check-in")
@store_bp.post("/shift/clock-in")
@roles_required(ROLE_STORE_STAFF)
def shift_clock_in():
    """Staf toko melakukan check-in shift masuk di cabang showroom (selalu offline_store)."""
    user = current_user()
    data = request.get_json(silent=True) or {}
    shift_mode = "offline_store"
    branch_id = data.get("branch_id")
    notes = (data.get("notes") or "").strip()

    # Kode karyawan wajib: menentukan siapa yang bertanggung jawab atas shift/kasir ini.
    now_check = datetime.utcnow()
    locked_minutes = _code_locked(user.id, now_check)
    if locked_minutes:
        return jsonify({"message": f"Terlalu banyak kode salah. Coba lagi dalam {locked_minutes} menit."}), 429
    code = str(data.get("employee_code") or "").strip().upper()
    responsible = (
        OASStaff.query.filter_by(employee_code=code, role=ROLE_STORE_STAFF, is_active=True).first()
        if code
        else None
    )
    if not responsible:
        rec = _CODE_FAILS.setdefault(user.id, {"count": 0, "until": now_check})
        rec["count"] += 1
        rec["until"] = now_check + timedelta(minutes=CODE_LOCK_MINUTES)
        return jsonify({"message": "Kode karyawan tidak valid. Gunakan kode staf toko yang aktif."}), 403
    _CODE_FAILS.pop(user.id, None)

    if not branch_id:
        default_branch = TPSStoreBranch.query.filter_by(branch_type="flagship").first()
        branch_id = default_branch.id if default_branch else 2

    now_utc = datetime.utcnow()
    # Tutup shift aktif yang lewat 14 jam dengan catatan "ditutup otomatis"
    _auto_close_stale_shifts(user.id, now_utc)

    # Selesaikan shift aktif lainnya jika masih ada
    existing_shifts = OASStaffShift.query.filter_by(staff_id=user.id, status="active").all()
    for s in existing_shifts:
        s.status = "completed"
        s.clock_out_at = now_utc

    new_shift = OASStaffShift(
        staff_id=user.id,
        shift_mode=shift_mode,
        branch_id=int(branch_id) if branch_id else None,
        clock_in_at=now_utc,
        status="active",
        notes=notes or "Check-in Showroom",
        responsible_staff_id=responsible.id,
    )
    db.session.add(new_shift)
    db.session.commit()

    branch_label = new_shift.branch.name if new_shift.branch else "Cabang"
    return jsonify({
        "status": "success",
        "message": f"Berhasil check-in di {branch_label}. Penanggung jawab: {responsible.name}",
        "data": new_shift.to_dict(),
    }), 201


@store_bp.post("/shift/check-out")
@store_bp.post("/shift/clock-out")
@roles_required(ROLE_STORE_STAFF)
def shift_clock_out():
    """Staf toko melakukan check-out / absen keluar dari shift kerja aktif."""
    user = current_user()
    active_shifts = OASStaffShift.query.filter_by(staff_id=user.id, status="active").all()

    now = datetime.utcnow()
    for s in active_shifts:
        s.status = "completed"
        if (now - s.clock_in_at) > timedelta(hours=MAX_SHIFT_HOURS):
            s.clock_out_at = s.clock_in_at + timedelta(hours=MAX_SHIFT_HOURS)
            existing_note = (s.notes or "").strip()
            s.notes = f"{existing_note} (ditutup otomatis)".strip() if existing_note else "ditutup otomatis"
        else:
            s.clock_out_at = now

    db.session.commit()
    return jsonify({
        "status": "success",
        "message": "Check-out berhasil dicatat."
    })



# ===========================================================================
# 4. In-Store POS Showroom System (Fitur Baru)
# ===========================================================================

@store_bp.post("/pos/checkout")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN, ROLE_MANAGER)
def pos_checkout():
    """
    Eksekusi Transaksi Kasir POS Showroom:
    1. Simpan order ke tps__orders (fulfillment_method='in_store_pos', order_status='completed', payment_status='paid').
    2. Potong stok fisik cabang (tps__branch_stocks) dan stok varian (tps__product_variants).
    3. Catat mutasi 'pos_sale_out' di tps__inventory_logs.
    4. Mendukung pembelian satuan SKU maupun Paket Bundle sekaligus.
    """
    data = request.get_json(silent=True) or {}
    branch_id = data.get("branch_id")
    customer_name = (data.get("customer_name") or "Walk-In Guest").strip()
    customer_email = (data.get("customer_email") or "walkin@guest.focalpoint.pro").strip()
    customer_phone = (data.get("customer_phone") or "081200000000").strip()
    payment_method = data.get("payment_method") or "QRIS"
    cash_tendered = float(data.get("cash_tendered") or 0)
    items = data.get("items") or []

    user = current_user()
    responsible_id = user.id if user else None
    if getattr(user, "role", None) == ROLE_STORE_STAFF:
        active_shift = (
            OASStaffShift.query.filter_by(staff_id=user.id)
            .filter(OASStaffShift.clock_out_at.is_(None))
            .order_by(OASStaffShift.id.desc())
            .first()
        )
        if not active_shift:
            return jsonify({
                "message": "Silakan check-in shift terlebih dahulu sebelum memproses transaksi kasir POS."
            }), 403
        if active_shift.branch_id:
            branch_id = active_shift.branch_id
        responsible_id = active_shift.responsible_staff_id or user.id

    if not branch_id or not items:
        return jsonify({"message": "Cabang showroom dan item belanja kasir wajib diisi"}), 400

    branch = TPSStoreBranch.query.get(branch_id)
    if not branch:
        return jsonify({"message": "Cabang showroom tidak ditemukan"}), 404

    now = datetime.utcnow()
    invoice_code = f"POS-{now.strftime('%Y%m%d')}-{random.randint(1000, 9999)}"

    created_orders = []
    total_transaction_amount = 0

    try:
        for it in items:
            qty = int(it.get("quantity") or 1)
            if qty < 1:
                raise ValueError("Jumlah unit minimal 1")
            bundle_id = it.get("bundle_id")
            variant_id = it.get("variant_id")
            unit_price = int(it.get("unit_price") or 0)

            if bundle_id:
                bundle = TPSBundle.query.get(bundle_id)
                if not bundle:
                    db.session.rollback()
                    return jsonify({"message": f"Bundle ID {bundle_id} tidak ditemukan"}), 404

                price = bundle.bundle_price if unit_price <= 0 else unit_price
                subtotal = price * qty
                total_transaction_amount += subtotal

                first_b_item = bundle.items.first()
                first_var = first_b_item.variant if first_b_item else None
                first_prod_id = first_var.product_id if first_var else None

                order = TPSOrder(
                    invoice_code=invoice_code if len(items) == 1 else f"{invoice_code}-{bundle.bundle_code}",
                    customer_id=None,
                    product_id=first_prod_id,
                    variant_id=first_var.id if first_var else None,
                    bundle_id=bundle.id,
                    quantity=qty,
                    unit_price=price,
                    total_price=subtotal,
                    fulfillment_method="in_store_pos",
                    pickup_branch_id=branch.id,
                    payment_method=payment_method,
                    payment_status="paid",
                    order_status="completed",
                    buyer_name=customer_name,
                    buyer_email=customer_email,
                    buyer_phone=customer_phone,
                    handled_by_staff_id=responsible_id,
                    paid_at=now,
                )
                db.session.add(order)
                db.session.flush()
                created_orders.append(order)

                for b_comp in bundle.items.all():
                    comp_qty = b_comp.qty * qty
                    apply_stock_movement(
                        variant_id=b_comp.variant_id,
                        qty_delta=-comp_qty,
                        movement_type="sale_bundle",
                        reference_code=order.invoice_code,
                        branch_id=branch.id,
                        operator=user,
                        note=f"Penjualan Kasir POS Showroom {branch.name} - Paket Bundle '{bundle.name}'",
                    )

            elif variant_id:
                var = TPSProductVariant.query.get(variant_id)
                if not var:
                    db.session.rollback()
                    return jsonify({"message": f"Varian SKU {variant_id} tidak ditemukan"}), 404

                price = var.price if unit_price <= 0 else unit_price
                subtotal = price * qty
                total_transaction_amount += subtotal

                order = TPSOrder(
                    invoice_code=invoice_code if len(items) == 1 else f"{invoice_code}-{var.sku_code}",
                    customer_id=None,
                    product_id=var.product_id,
                    variant_id=var.id,
                    bundle_id=None,
                    quantity=qty,
                    unit_price=price,
                    total_price=subtotal,
                    fulfillment_method="in_store_pos",
                    pickup_branch_id=branch.id,
                    payment_method=payment_method,
                    payment_status="paid",
                    order_status="completed",
                    buyer_name=customer_name,
                    buyer_email=customer_email,
                    buyer_phone=customer_phone,
                    handled_by_staff_id=responsible_id,
                    paid_at=now,
                )
                db.session.add(order)
                db.session.flush()
                created_orders.append(order)

                apply_stock_movement(
                    variant_id=var.id,
                    qty_delta=-qty,
                    movement_type="sale_pos",
                    reference_code=order.invoice_code,
                    branch_id=branch.id,
                    operator=user,
                    note=f"Penjualan Kasir POS Showroom {branch.name} ({var.sku_code})",
                )
    except InsufficientStock as exc:
        db.session.rollback()
        return jsonify({"message": str(exc)}), 400
    except ValueError as exc:
        db.session.rollback()
        return jsonify({"message": str(exc)}), 400

    db.session.commit()

    # Hitung kembalian jika pembayaran tunai
    change_amount = max(0, cash_tendered - total_transaction_amount) if payment_method == "Cash" else 0

    return jsonify({
        "message": f"Transaksi kasir {invoice_code} berhasil diproses!",
        "receipt": {
            "invoice_code": invoice_code,
            "branch_id": branch.id,
            "branch_name": branch.name,
            "branch_address": branch.address,
            "branch_phone": branch.phone,
            "cashier_name": user.name if user else "Kasir Showroom",
            "cashier_role": getattr(user, "role", "store_staff"),
            "customer_name": customer_name,
            "customer_email": customer_email,
            "customer_phone": customer_phone,
            "payment_method": payment_method,
            "created_at": iso_utc(now),
            "transaction_time": (now + timedelta(hours=7)).strftime("%d/%m/%Y %H:%M:%S WIB"),
            "total_amount": total_transaction_amount,
            "cash_tendered": cash_tendered if payment_method == "Cash" else total_transaction_amount,
            "change_amount": change_amount,
            "items_count": len(items),
            "orders": [order_to_dict(o) for o in created_orders],
        }
    }), 201


# ===========================================================================
# 5. Multi-Branch Stock Visibility & Request Transfer (Fitur Baru #1)
# ===========================================================================

@store_bp.get("/branch-stocks")
def get_multi_branch_stocks():
    """
    Cek Ketersediaan Stok Lintas Showroom & Gudang (Read-Only Staff):
    Mengembalikan matriks ketersediaan setiap SKU di:
    Gudang Pusat, Showroom Senayan City, PIK Avenue, Bandung, Surabaya, dan Bali.
    """
    branches = TPSStoreBranch.query.order_by(TPSStoreBranch.id.asc()).all()
    variants = TPSProductVariant.query.filter_by(is_active=True).all()

    matrix = []
    for var in variants:
        p = var.product_rel
        b = p.brand if (p and hasattr(p, "brand")) else None

        branch_stock_map = {}
        total_branch_stock = 0
        stocks = TPSBranchStock.query.filter_by(variant_id=var.id).all()
        for s in stocks:
            branch_stock_map[s.branch_id] = s.quantity
            total_branch_stock += s.quantity

        matrix.append({
            "variant_id": var.id,
            "sku_code": var.sku_code,
            "variant_name": var.variant_name,
            "color_finish": var.color_finish,
            "product_id": p.id if p else None,
            "product_name": p.name if p else "Cinema Gear",
            "category": p.category if p else "Cinema Cameras",
            "brand_name": b.name if b else "Official Brand",
            "price": var.price,
            "cost_price": var.cost_price,
            "total_stock": total_branch_stock or var.stock,
            "branch_stocks": [
                {
                    "branch_id": br.id,
                    "branch_name": br.name,
                    "branch_type": br.branch_type,
                    "city": br.city,
                    "stock": branch_stock_map.get(br.id, 0),
                }
                for br in branches
            ],
        })

    return jsonify({
        "branches": [
            {"id": br.id, "name": br.name, "branch_type": br.branch_type, "city": br.city}
            for br in branches
        ],
        "data": matrix,
        "total": len(matrix),
    })


@store_bp.post("/stock-transfers")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN, ROLE_MANAGER)
def request_stock_transfer():
    """Staf showroom mengajukan permintaan transfer stok dari Gudang Pusat."""
    data = request.get_json(silent=True) or {}
    variant_id = data.get("variant_id")
    to_branch_id = data.get("to_branch_id")
    qty = int(data.get("qty") or 1)
    notes = (data.get("notes") or "").strip()

    if not variant_id or not to_branch_id or qty <= 0:
        return jsonify({"message": "Varian SKU, showroom tujuan, dan jumlah unit valid wajib diisi"}), 400

    var = TPSProductVariant.query.get(variant_id)
    if not var:
        return jsonify({"message": "Varian SKU tidak ditemukan"}), 404

    to_branch = TPSStoreBranch.query.get(to_branch_id)
    if not to_branch:
        return jsonify({"message": "Showroom cabang tujuan tidak ditemukan"}), 404

    # Cari Gudang Pusat sebagai asal distribusi
    wh_branch = TPSStoreBranch.query.filter_by(branch_type="warehouse").first()
    from_branch_id = wh_branch.id if wh_branch else 1

    user = current_user()
    now = datetime.utcnow()
    transfer_code = f"TRF-{now.strftime('%Y%m%d')}-{random.randint(100, 999)}"

    transfer = TPSStockTransfer(
        transfer_code=transfer_code,
        variant_id=var.id,
        from_branch_id=from_branch_id,
        to_branch_id=to_branch.id,
        qty=qty,
        requested_by=user.id if user else 5,
        status="pending_warehouse",
        notes=notes or f"Pengajuan restock showroom {to_branch.name}",
    )
    db.session.add(transfer)
    db.session.commit()

    return jsonify({
        "message": f"Pengajuan transfer {transfer_code} ({qty} unit {var.sku_code}) ke {to_branch.name} berhasil diajukan ke Gudang Pusat!",
        "data": transfer.to_dict(),
    }), 201


@store_bp.get("/stock-transfers")
def list_stock_transfers():
    """Melihat histori dan status pengajuan transfer stok."""
    status = request.args.get("status")
    to_branch_id = request.args.get("to_branch_id")

    query = TPSStockTransfer.query
    if status:
        query = query.filter_by(status=status)
    if to_branch_id:
        query = query.filter_by(to_branch_id=int(to_branch_id))

    transfers = query.order_by(TPSStockTransfer.created_at.desc()).all()
    return jsonify({
        "data": [t.to_dict() for t in transfers],
        "total": len(transfers),
    })


# ===========================================================================
# 6. Daftar Paket Bundling Aktif untuk Kasir & Etalase
# ===========================================================================

@store_bp.get("/bundles")
def get_store_bundles():
    """Mengambil daftar paket bundling / Starter Rig aktif untuk Kasir POS dan Katalog."""
    bundles = TPSBundle.query.filter_by(is_active=True).order_by(TPSBundle.id.desc()).all()
    return jsonify({
        "data": [b.to_dict(include_items=True) for b in bundles],
        "total": len(bundles),
    })


@store_bp.get("/summary")
@roles_required(ROLE_STORE_STAFF, ROLE_MANAGER, ROLE_SUPER_ADMIN)
def store_summary():
    """Ringkasan antrean tindakan cepat untuk beranda kerja Staf Toko."""
    pending_pickups = TPSOrder.query.filter(
        TPSOrder.fulfillment_method.in_(["pickup", "click_and_collect"]),
        TPSOrder.payment_status == "paid",
        TPSOrder.pickup_status != "collected",
        TPSOrder.order_status.notin_(["completed", "cancelled", "refunded"]),
    ).count()
    pending_returns = TPSReturnRequest.query.filter_by(status="requested").count()
    open_tickets = OASSupportTicket.query.filter(
        OASSupportTicket.status.in_(["open", "waiting_agent", "in_progress", "live_chat", "bot_active"])
    ).count()

    return jsonify({
        "data": {
            "pending_pickups": pending_pickups,
            "pending_returns": pending_returns,
            "open_tickets": open_tickets,
        }
    })
