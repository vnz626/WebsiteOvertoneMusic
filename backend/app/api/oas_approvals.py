"""
API OAS - Pusat Persetujuan (workflow inbox).

  GET /api/oas/approvals        - item yang menunggu tindakan role pengguna saat ini
  GET /api/oas/approvals/count  - jumlah item (lencana sidebar)

Hanya mengumpulkan data; tindakan tetap dilakukan di halaman asal.
"""
from datetime import datetime

from flask import Blueprint, jsonify

from ..constants import LEAVE_TYPE_LABELS
from ..models.models import OASStaff, OASSupportMessage, OASSupportTicket, TPSPurchaseOrder, TPSReturnRequest
from ..models.oas_models import OASLeaveRequest
from ..security import (
    ROLE_FINANCE,
    ROLE_MANAGER,
    ROLE_STORE_STAFF,
    ROLE_SUPER_ADMIN,
    ROLE_WAREHOUSE_STAFF,
    current_user,
    roles_required,
)
from ..serializers import iso_utc
from .oas_common import format_date_id

oas_approvals_bp = Blueprint("oas_approvals", __name__)

APPROVAL_ROLES = (ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_FINANCE, ROLE_WAREHOUSE_STAFF, ROLE_STORE_STAFF)
OPEN_TICKET_STATUSES = ("waiting_agent", "live_chat", "open", "in_progress")


def _item(kind, label, reference, summary, since, link):
    age = (datetime.utcnow() - since).total_seconds() / 3600 if since else 0
    return {"kind": kind, "kind_label": label, "reference": reference, "summary": summary,
            "since": iso_utc(since), "age_hours": round(max(0, age), 1), "link": link}


def _pending_po():
    for po in TPSPurchaseOrder.query.filter_by(status="submitted").all():
        total = f"{int(po.total_cost or 0):,}".replace(",", ".")
        name = po.product.name if po.product else "Produk"
        yield _item("po", "Persetujuan PO", po.po_number, f"{name}, {po.quantity} unit, Rp {total}",
                    po.created_at, "/manager/po")


def _pending_leave(user):
    query = OASLeaveRequest.query.join(OASStaff, OASLeaveRequest.staff_id == OASStaff.id).filter(
        OASLeaveRequest.status == "pending", OASLeaveRequest.staff_id != user.id
    )
    # manager memutuskan pengajuan non-manager; pengajuan manager menunggu super_admin
    if user.role == ROLE_MANAGER:
        query = query.filter(OASStaff.role != ROLE_MANAGER)
    else:
        query = query.filter(OASStaff.role == ROLE_MANAGER)
    for leave in query.all():
        yield _item(
            "leave", "Pengajuan izin", f"IZN-{leave.id:04d}",
            f"{LEAVE_TYPE_LABELS.get(leave.leave_type, leave.leave_type)} {leave.staff.name}, "
            f"{format_date_id(leave.start_date)} ({leave.total_days} hari)",
            leave.created_at, "/oas/persetujuan-izin",
        )


def _returns(status, kind, label, link, since_attr):
    for ret in TPSReturnRequest.query.filter_by(status=status).all():
        invoice = ret.order.invoice_code if ret.order else "-"
        yield _item(kind, label, ret.return_number, f"Invoice {invoice}",
                    getattr(ret, since_attr) or ret.created_at, link)


def _unanswered_tickets():
    for ticket in OASSupportTicket.query.filter(OASSupportTicket.status.in_(OPEN_TICKET_STATUSES)).all():
        last = (
            OASSupportMessage.query.filter(
                OASSupportMessage.ticket_id == ticket.id,
                OASSupportMessage.sender_type.in_(["staff", "customer"]),
                ~OASSupportMessage.message.like("[Catatan internal]%"),
            )
            .order_by(OASSupportMessage.created_at.desc(), OASSupportMessage.id.desc())
            .first()
        )
        if last and last.sender_type == "staff":
            continue
        yield _item("ticket", "Tiket belum dibalas", ticket.ticket_number, ticket.subject,
                    last.created_at if last else ticket.created_at, "/store/tickets")


def collect_approvals(user) -> list:
    items = []
    role = user.role
    if role == ROLE_MANAGER:
        items += _pending_po()
    if role in (ROLE_MANAGER, ROLE_SUPER_ADMIN):
        items += _pending_leave(user)
    if role in (ROLE_STORE_STAFF, ROLE_MANAGER):
        items += _returns("requested", "return_review", "Retur menunggu review", "/store/returns", "created_at")
    if role == ROLE_WAREHOUSE_STAFF:
        items += _returns("approved", "return_receive", "Retur menunggu diterima", "/warehouse/returns", "reviewed_at")
    if role == ROLE_FINANCE:
        items += _returns("received", "refund", "Refund menunggu diproses", "/finance/refunds", "received_at")
    if role == ROLE_STORE_STAFF:
        items += _unanswered_tickets()
    items.sort(key=lambda x: x["age_hours"], reverse=True)
    return items


@oas_approvals_bp.get("")
@oas_approvals_bp.get("/")
@roles_required(*APPROVAL_ROLES)
def list_approvals():
    items = collect_approvals(current_user())
    return jsonify({"data": items, "total": len(items)})


@oas_approvals_bp.get("/count")
@roles_required(*APPROVAL_ROLES)
def count_approvals():
    return jsonify({"total": len(collect_approvals(current_user()))})
