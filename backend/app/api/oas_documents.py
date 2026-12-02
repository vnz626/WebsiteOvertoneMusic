"""
API OAS - Dokumen otomatis (PDF).

  GET /api/oas/documents/types                  - jenis dokumen yang boleh dicetak role ini
  GET /api/oas/documents/references?type=       - pilihan referensi
  GET /api/oas/documents/history                - riwayat dokumen yang diterbitkan
  GET /api/oas/documents/po/<id>                - Purchase Order
  GET /api/oas/documents/delivery/<invoice>     - Surat Jalan
  GET /api/oas/documents/handover/<invoice>     - Berita Acara Serah Terima
  GET /api/oas/documents/daily?date=YYYY-MM-DD  - Laporan Harian Operasional
  GET /api/oas/documents/leave/<id>             - Surat Izin/Keterangan
"""
import io

from flask import Blueprint, jsonify, request, send_file

from ..constants import FULFILLMENT_LABELS, LEAVE_TYPE_LABELS, ORDER_STATUS_LABELS, normalize_fulfillment_method
from ..documents import _rupiah, _tanggal_wib
from ..extensions import db
from ..models.models import (
    OASStaffShift,
    OASSupportTicket,
    TPSOrder,
    TPSProductVariant,
    TPSPurchaseOrder,
    TPSReturnRequest,
)
from ..models.oas_models import OASDocument, OASLeaveRequest
from ..oas_pdf import PDF_AVAILABLE, build_pdf, fields, grid, paragraph, signatures
from ..security import (
    ROLE_FINANCE,
    ROLE_MANAGER,
    ROLE_STORE_STAFF,
    ROLE_SUPER_ADMIN,
    ROLE_WAREHOUSE_STAFF,
    current_user,
    roles_required,
)
from .oas_common import format_date_id, parse_date, today_wib, wib_day_range

oas_documents_bp = Blueprint("oas_documents", __name__)

ANY_DOC_ROLE = (ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE, ROLE_WAREHOUSE_STAFF, ROLE_STORE_STAFF)
DOC_ROLES = {
    "po": (ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF, ROLE_FINANCE),
    "delivery": (ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF),
    "handover": (ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_STORE_STAFF),
    "daily": (ROLE_SUPER_ADMIN, ROLE_MANAGER),
    # surat izin: pemilik pengajuan selalu boleh; manager/super_admin boleh semua
    "leave": ANY_DOC_ROLE,
}
DOC_LABELS = {
    "po": "Purchase Order",
    "delivery": "Surat Jalan",
    "handover": "Berita Acara Serah Terima",
    "daily": "Laporan Harian Operasional",
    "leave": "Surat Izin/Keterangan",
}
PO_STATUS_LABELS = {"draft": "Draf", "submitted": "Menunggu persetujuan", "approved": "Disetujui",
                    "paid": "Dibayar", "received": "Diterima", "rejected": "Ditolak"}
LOW_STOCK_THRESHOLD = 3


def _error(message, code=400):
    return jsonify({"message": message}), code


def _send(doc_type, reference, ref_id, title, number, story):
    if not PDF_AVAILABLE:
        return _error("Pembuat PDF tidak tersedia di server.", 503)
    content = build_pdf(title, number, story)
    db.session.add(OASDocument(doc_type=doc_type, reference=reference, ref_id=str(ref_id),
                               created_by=current_user().id))
    db.session.commit()
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in reference)
    return send_file(io.BytesIO(content), mimetype="application/pdf", download_name=f"{doc_type}-{safe}.pdf")


def _item_name(order):
    if order.bundle:
        return order.bundle.name, f"Paket {order.bundle.bundle_code}"
    name = order.product.name if order.product else "Produk"
    variant = f"{order.variant.variant_name} ({order.variant.sku_code})" if order.variant else "-"
    return name, variant


def _leave_query_for(user):
    query = OASLeaveRequest.query.filter_by(status="approved")
    if user.role not in (ROLE_MANAGER, ROLE_SUPER_ADMIN):
        query = query.filter_by(staff_id=user.id)
    return query


# ---------------------------------------------------------------- daftar pilihan

@oas_documents_bp.get("/types")
@roles_required(*ANY_DOC_ROLE)
def document_types():
    role = current_user().role
    return jsonify({"data": [{"type": k, "label": DOC_LABELS[k]} for k, roles in DOC_ROLES.items() if role in roles]})


@oas_documents_bp.get("/references")
@roles_required(*ANY_DOC_ROLE)
def document_references():
    user = current_user()
    doc_type = request.args.get("type")
    if user.role not in DOC_ROLES.get(doc_type, ()):
        return _error("Jenis dokumen tidak tersedia untuk role Anda.", 403)

    options = []
    if doc_type == "po":
        for po in TPSPurchaseOrder.query.order_by(TPSPurchaseOrder.created_at.desc()).limit(100):
            options.append({"id": str(po.id), "label": f"{po.po_number} - {po.product.name if po.product else '-'}"})
    elif doc_type in ("delivery", "handover"):
        query = TPSOrder.query.filter(TPSOrder.payment_status == "paid", TPSOrder.order_status != "cancelled")
        if doc_type == "delivery":
            query = query.filter(TPSOrder.fulfillment_method == "delivery")
        else:
            query = query.filter(TPSOrder.fulfillment_method.in_(["pickup", "click_and_collect"]),
                                 TPSOrder.order_status == "completed")
        for order in query.order_by(TPSOrder.created_at.desc()).limit(100):
            options.append({"id": order.invoice_code, "label": f"{order.invoice_code} - {order.buyer_name}"})
    elif doc_type == "leave":
        for leave in _leave_query_for(user).order_by(OASLeaveRequest.start_date.desc()).limit(100):
            options.append({"id": str(leave.id),
                            "label": f"IZN-{leave.id:04d} - {leave.staff.name} - {format_date_id(leave.start_date)}"})
    return jsonify({"data": options})


@oas_documents_bp.get("/history")
@roles_required(*ANY_DOC_ROLE)
def document_history():
    user = current_user()
    query = OASDocument.query
    if user.role not in (ROLE_MANAGER, ROLE_SUPER_ADMIN):
        query = query.filter_by(created_by=user.id)
    rows = query.order_by(OASDocument.created_at.desc(), OASDocument.id.desc()).limit(100).all()
    return jsonify({"data": [{**r.to_dict(), "label": DOC_LABELS.get(r.doc_type, r.doc_type)} for r in rows]})


# ---------------------------------------------------------------- dokumen

@oas_documents_bp.get("/po/<int:po_id>")
@roles_required(*DOC_ROLES["po"])
def po_document(po_id):
    po = TPSPurchaseOrder.query.get(po_id)
    if not po:
        return _error("Purchase Order tidak ditemukan.", 404)

    def story(s):
        variant = f"{po.variant.variant_name} ({po.variant.sku_code})" if po.variant else "-"
        return [
            *fields([
                ("Pemasok", po.supplier.name if po.supplier else "-"),
                ("Tujuan", po.destination_branch.name if po.destination_branch else "Gudang pusat"),
                ("Tanggal pengajuan", _tanggal_wib(po.created_at)),
                ("Status", PO_STATUS_LABELS.get(po.status, po.status)),
                ("Diajukan oleh", po.requester.name if po.requester else "-"),
                ("Disetujui oleh", po.approver.name if po.approver else "Belum disetujui"),
                ("Catatan", po.notes),
            ], s),
            grid(["Produk", "Varian", "Qty", "Harga satuan", "Jumlah"],
                 [[po.product.name if po.product else "-", variant, po.quantity,
                   _rupiah(po.unit_cost), _rupiah(po.total_cost)]],
                 [54, 46, 14, 30, 30], s),
            signatures([("Pemohon", po.requester.name if po.requester else None),
                        ("Menyetujui", po.approver.name if po.approver else None),
                        ("Pemasok", None)], s),
        ]

    return _send("po", po.po_number, po.id, "Purchase Order", po.po_number, story)


@oas_documents_bp.get("/delivery/<invoice_code>")
@roles_required(*DOC_ROLES["delivery"])
def delivery_note(invoice_code):
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return _error("Pesanan tidak ditemukan.", 404)
    if normalize_fulfillment_method(order.fulfillment_method) != "delivery":
        return _error("Surat jalan hanya untuk pesanan ekspedisi.")
    if order.payment_status != "paid" or order.order_status == "cancelled":
        return _error("Surat jalan hanya untuk pesanan lunas yang tidak dibatalkan.")
    officer = current_user().name

    def story(s):
        name, variant = _item_name(order)
        return [
            *fields([
                ("Invoice", order.invoice_code),
                ("Penerima", order.buyer_name),
                ("Telepon", order.buyer_phone),
                ("Alamat kirim", order.shipping_address),
                ("Kurir", order.shipping_courier),
                ("Nomor resi", order.tracking_number or "Belum tersedia"),
                ("Status pesanan", ORDER_STATUS_LABELS.get(order.order_status, order.order_status)),
            ], s),
            grid(["Produk", "Varian", "Qty"], [[name, variant, order.quantity]], [90, 66, 18], s),
            signatures([("Petugas gudang", officer), ("Kurir", None), ("Penerima", order.buyer_name)], s),
        ]

    return _send("delivery", order.invoice_code, order.invoice_code, "Surat Jalan", f"SJ/{order.invoice_code}", story)


@oas_documents_bp.get("/handover/<invoice_code>")
@roles_required(*DOC_ROLES["handover"])
def handover_note(invoice_code):
    order = TPSOrder.query.filter_by(invoice_code=invoice_code).first()
    if not order:
        return _error("Pesanan tidak ditemukan.", 404)
    if normalize_fulfillment_method(order.fulfillment_method) != "pickup":
        return _error("Berita acara hanya untuk pesanan Click & Collect.")
    if order.order_status != "completed":
        return _error("Berita acara dapat dicetak setelah serah terima selesai.")

    def story(s):
        name, variant = _item_name(order)
        officer = order.handled_by_staff.name if order.handled_by_staff else None
        return [
            *fields([
                ("Invoice", order.invoice_code),
                ("Cabang serah terima", order.pickup_branch.name if order.pickup_branch else "-"),
                ("Pelanggan", order.buyer_name),
                ("Telepon", order.buyer_phone),
                ("Kode pickup", order.pickup_code),
            ], s),
            paragraph("Pada pesanan di atas, unit berikut telah diserahkan oleh petugas cabang dan diterima "
                      "oleh pelanggan sesuai pesanan.", s["body"]),
            paragraph(" ", s["body"]),
            grid(["Produk", "Varian", "Qty"], [[name, variant, order.quantity]], [90, 66, 18], s),
            signatures([("Petugas yang menyerahkan", officer), ("Penerima", order.buyer_name)], s),
        ]

    return _send("handover", order.invoice_code, order.invoice_code, "Berita Acara Serah Terima",
                 f"BAST/{order.invoice_code}", story)


@oas_documents_bp.get("/daily")
@roles_required(*DOC_ROLES["daily"])
def daily_report():
    raw = request.args.get("date")
    day = parse_date(raw) if raw else today_wib()
    if not day:
        return _error("Format tanggal harus YYYY-MM-DD.")
    if day > today_wib():
        return _error("Tanggal laporan tidak boleh di masa depan.")
    start, end = wib_day_range(day)

    def within(column):
        return (column >= start) & (column < end)

    orders = TPSOrder.query.filter(within(TPSOrder.created_at)).order_by(TPSOrder.created_at).all()
    valid = [o for o in orders if o.payment_status == "paid" and o.order_status != "cancelled"]
    omset = sum(int(o.total_price or 0) - int(o.shipping_cost or 0) for o in valid)
    low = (
        TPSProductVariant.query.filter(TPSProductVariant.is_active.is_(True),
                                       TPSProductVariant.stock <= LOW_STOCK_THRESHOLD)
        .order_by(TPSProductVariant.stock).all()
    )
    returns = TPSReturnRequest.query.filter(within(TPSReturnRequest.created_at)).all()
    tickets = OASSupportTicket.query.filter(within(OASSupportTicket.created_at)).all()
    shifts = OASStaffShift.query.filter(within(OASStaffShift.clock_in_at)).order_by(OASStaffShift.clock_in_at).all()
    leaves = OASLeaveRequest.query.filter(OASLeaveRequest.status == "approved",
                                          OASLeaveRequest.start_date <= day,
                                          OASLeaveRequest.end_date >= day).all()
    author = current_user().name

    def attendee(shift):
        person = shift.responsible or shift.staff
        return person.name if person else "-"

    def story(s):
        channels = {}
        for o in valid:
            row = channels.setdefault(normalize_fulfillment_method(o.fulfillment_method), [0, 0, 0])
            row[0] += 1
            row[1] += int(o.quantity or 0)
            row[2] += int(o.total_price or 0) - int(o.shipping_cost or 0)

        def section(title):
            return paragraph(title, s["section"])

        return [
            *fields([
                ("Tanggal laporan", format_date_id(day)),
                ("Pesanan masuk", f"{len(orders)} pesanan, {len(valid)} lunas"),
                ("Omset (tanpa ongkir)", _rupiah(omset)),
                ("Disusun oleh", author),
            ], s),
            section("Rekap pesanan lunas per kanal"),
            grid(["Kanal", "Pesanan", "Unit", "Omset"],
                 [[FULFILLMENT_LABELS.get(k, k), v[0], v[1], _rupiah(v[2])] for k, v in channels.items()],
                 [80, 24, 20, 50], s, "Tidak ada pesanan lunas."),
            section(f"Stok menipis (maksimal {LOW_STOCK_THRESHOLD} unit, kondisi saat dicetak)"),
            grid(["Produk", "SKU", "Stok"],
                 [[v.product_rel.name if v.product_rel else "-", v.sku_code, v.stock] for v in low[:40]],
                 [100, 58, 16], s, "Tidak ada stok menipis."),
            *([paragraph(f"Menampilkan 40 dari {len(low)} SKU.", s["muted"])] if len(low) > 40 else []),
            section("Pengajuan retur masuk"),
            grid(["Nomor", "Invoice", "Status"],
                 [[r.return_number, r.order.invoice_code if r.order else "-", r.status] for r in returns],
                 [58, 70, 46], s, "Tidak ada retur masuk."),
            section("Tiket bantuan masuk"),
            grid(["Nomor", "Subjek", "Status"], [[t.ticket_number, t.subject, t.status] for t in tickets],
                 [44, 100, 30], s, "Tidak ada tiket masuk."),
            section("Staf hadir (check-in)"),
            grid(["Penanggung jawab", "Cabang", "Masuk", "Keluar"],
                 [[attendee(sh), sh.branch.name if sh.branch else "-", _tanggal_wib(sh.clock_in_at),
                   _tanggal_wib(sh.clock_out_at) if sh.clock_out_at else "Belum check-out"] for sh in shifts],
                 [44, 52, 39, 39], s, "Belum ada check-in."),
            section("Staf izin, sakit, atau cuti"),
            grid(["Nama", "Jenis", "Sampai"],
                 [[l.staff.name, LEAVE_TYPE_LABELS.get(l.leave_type, l.leave_type), format_date_id(l.end_date)]
                  for l in leaves],
                 [90, 34, 50], s, "Tidak ada."),
            signatures([("Disusun oleh", author), ("Mengetahui", None)], s),
        ]

    return _send("daily", day.isoformat(), day.isoformat(), "Laporan Harian Operasional",
                 f"LHO/{day.isoformat()}", story)


@oas_documents_bp.get("/leave/<int:leave_id>")
@roles_required(*ANY_DOC_ROLE)
def leave_letter(leave_id):
    leave = _leave_query_for(current_user()).filter(OASLeaveRequest.id == leave_id).first()
    if not leave:
        return _error("Surat izin hanya tersedia untuk pengajuan disetujui yang berhak Anda akses.", 404)
    number = f"IZN-{leave.id:04d}/{leave.start_date.year}"

    def story(s):
        reviewer = leave.reviewer.name if leave.reviewer else None
        return [
            paragraph("Dengan ini diterangkan bahwa pegawai berikut diberikan persetujuan tidak masuk kerja.",
                      s["body"]),
            paragraph(" ", s["body"]),
            *fields([
                ("Nama", leave.staff.name),
                ("Peran", leave.staff.role.replace("_", " ")),
                ("Cabang", leave.staff.branch.name if leave.staff.branch else "-"),
                ("Jenis", LEAVE_TYPE_LABELS.get(leave.leave_type, leave.leave_type)),
                ("Periode", f"{format_date_id(leave.start_date)} sampai {format_date_id(leave.end_date)} "
                            f"({leave.total_days} hari)"),
                ("Alasan", leave.reason),
                ("Disetujui oleh", reviewer),
                ("Waktu persetujuan", _tanggal_wib(leave.reviewed_at)),
                ("Catatan", leave.review_note),
            ], s),
            signatures([("Pegawai", leave.staff.name), ("Menyetujui", reviewer)], s),
        ]

    return _send("leave", number, leave.id, "Surat Izin/Keterangan", number, story)
