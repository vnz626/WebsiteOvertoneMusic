"""
API OAS - Pengajuan izin, sakit, dan cuti (alur kerja otomatis).

  GET  /api/oas/leave/mine           - riwayat pengajuan sendiri + saldo cuti
  POST /api/oas/leave/mine           - buat pengajuan
  POST /api/oas/leave/<id>/cancel    - batalkan selama masih pending
  GET  /api/oas/leave/review         - antrean persetujuan (manager / super_admin)
  POST /api/oas/leave/<id>/review    - setujui / tolak
"""
import re
from datetime import date, datetime, timedelta

from flask import Blueprint, jsonify, request

from ..audit import log_action
from ..constants import (
    ANNUAL_LEAVE_QUOTA,
    LEAVE_BACKDATE_MAX_DAYS,
    LEAVE_MAX_RANGE_DAYS,
    LEAVE_REQUESTER_ROLES,
    LEAVE_TYPES,
    LEAVE_TYPE_LABELS,
    MIN_BRANCH_STAFF,
    SICK_ATTACHMENT_REQUIRED_OVER_DAYS,
)
from ..extensions import db
from ..models.models import OASStaff, TPSStoreBranch
from ..models.oas_models import OASLeaveRequest, OASShiftSchedule
from ..notifications import notify, notify_role
from ..security import ROLE_MANAGER, ROLE_STORE_STAFF, ROLE_SUPER_ADMIN, current_user, roles_required
from .oas_common import format_date_id, parse_date, today_wib

oas_leave_bp = Blueprint("oas_leave", __name__)

ACTIVE_STATUSES = ("pending", "approved")
# hanya berkas hasil unggahan sistem sendiri
ATTACHMENT_RE = re.compile(r"^/uploads/[a-f0-9]{32}\.(jpg|jpeg|png|webp|pdf)$")


def _days_in_year(start: date, end: date, year: int) -> int:
    lo = max(start, date(year, 1, 1))
    hi = min(end, date(year, 12, 31))
    return max(0, (hi - lo).days + 1)


def leave_balance(staff_id: int, year: int) -> dict:
    rows = OASLeaveRequest.query.filter(
        OASLeaveRequest.staff_id == staff_id,
        OASLeaveRequest.leave_type == "cuti",
        OASLeaveRequest.status.in_(ACTIVE_STATUSES),
        OASLeaveRequest.start_date <= date(year, 12, 31),
        OASLeaveRequest.end_date >= date(year, 1, 1),
    ).all()
    used = sum(_days_in_year(r.start_date, r.end_date, year) for r in rows if r.status == "approved")
    pending = sum(_days_in_year(r.start_date, r.end_date, year) for r in rows if r.status == "pending")
    return {"year": year, "quota": ANNUAL_LEAVE_QUOTA, "used": used, "pending": pending,
            "remaining": max(0, ANNUAL_LEAVE_QUOTA - used)}


def can_review(reviewer, leave) -> bool:
    """Pengajuan milik manager hanya disetujui super_admin; tidak ada yang menyetujui miliknya sendiri."""
    if not reviewer or reviewer.id == leave.staff_id:
        return False
    if reviewer.role == ROLE_SUPER_ADMIN:
        return True
    return reviewer.role == ROLE_MANAGER and leave.staff.role != ROLE_MANAGER


def _bad(message, code=400):
    db.session.rollback()
    return jsonify({"message": message}), code


@oas_leave_bp.get("/mine")
@roles_required(*LEAVE_REQUESTER_ROLES)
def my_leaves():
    user = current_user()
    rows = (
        OASLeaveRequest.query.filter_by(staff_id=user.id)
        .order_by(OASLeaveRequest.created_at.desc())
        .all()
    )
    return jsonify({"data": [r.to_dict() for r in rows], "balance": leave_balance(user.id, today_wib().year)})


@oas_leave_bp.post("/mine")
@roles_required(*LEAVE_REQUESTER_ROLES)
def create_leave():
    user = current_user()
    data = request.get_json(silent=True) or {}
    leave_type = str(data.get("type") or "").strip().lower()
    start = parse_date(data.get("start_date"))
    end = parse_date(data.get("end_date"))
    reason = str(data.get("reason") or "").strip()
    attachment = str(data.get("attachment_url") or "").strip() or None

    if leave_type not in LEAVE_TYPES:
        return _bad("Jenis pengajuan harus sakit, izin, atau cuti.")
    if not start or not end:
        return _bad("Tanggal mulai dan selesai wajib diisi.")
    if end < start:
        return _bad("Tanggal selesai tidak boleh sebelum tanggal mulai.")
    days = (end - start).days + 1
    if days > LEAVE_MAX_RANGE_DAYS:
        return _bad(f"Satu pengajuan maksimal {LEAVE_MAX_RANGE_DAYS} hari.")
    if not reason:
        return _bad("Alasan wajib diisi.")
    if len(reason) > 1000:
        return _bad("Alasan maksimal 1000 karakter.")

    today = today_wib()
    if start < today:
        if leave_type == "cuti":
            return _bad("Cuti tidak dapat diajukan untuk tanggal yang sudah lewat.")
        if (today - start).days > LEAVE_BACKDATE_MAX_DAYS:
            return _bad(f"Tanggal lampau hanya boleh sampai {LEAVE_BACKDATE_MAX_DAYS} hari ke belakang.")

    if attachment and not ATTACHMENT_RE.match(attachment):
        return _bad("Lampiran harus diunggah lewat formulir.")
    if leave_type == "sakit" and days > SICK_ATTACHMENT_REQUIRED_OVER_DAYS and not attachment:
        return _bad(f"Sakit lebih dari {SICK_ATTACHMENT_REQUIRED_OVER_DAYS} hari wajib melampirkan surat keterangan.")

    # kunci baris staf agar dua pengajuan bersamaan tidak lolos cek tumpang tindih
    db.session.query(OASStaff.id).filter(OASStaff.id == user.id).with_for_update().first()
    clash = OASLeaveRequest.query.filter(
        OASLeaveRequest.staff_id == user.id,
        OASLeaveRequest.status.in_(ACTIVE_STATUSES),
        OASLeaveRequest.start_date <= end,
        OASLeaveRequest.end_date >= start,
    ).first()
    if clash:
        return _bad("Rentang tanggal tumpang tindih dengan pengajuan Anda yang masih aktif.", 409)

    if leave_type == "cuti":
        for year in range(start.year, end.year + 1):
            balance = leave_balance(user.id, year)
            available = max(0, balance["remaining"] - balance["pending"])
            requested = _days_in_year(start, end, year)
            if requested > available:
                return _bad(f"Saldo cuti {year} tidak cukup: tersedia {available} hari, diajukan {requested} hari.")

    leave = OASLeaveRequest(
        staff_id=user.id, leave_type=leave_type, start_date=start, end_date=end,
        reason=reason, attachment_url=attachment, status="pending",
    )
    db.session.add(leave)
    db.session.commit()

    log_action("CREATE_LEAVE_REQUEST", "leave_request", leave.id,
               after={"type": leave_type, "start_date": start.isoformat(), "end_date": end.isoformat()})
    notify_role(
        role=ROLE_SUPER_ADMIN if user.role == ROLE_MANAGER else ROLE_MANAGER,
        type="leave_request",
        title=f"Pengajuan {LEAVE_TYPE_LABELS[leave_type]}: {user.name}",
        body=f"{user.name} mengajukan {leave_type} {format_date_id(start)} sampai {format_date_id(end)}.",
        link="/oas/persetujuan-izin",
        dedupe_key=f"leave-{leave.id}-pending",
    )
    return jsonify({"message": "Pengajuan dikirim dan menunggu persetujuan.", "data": leave.to_dict()}), 201


@oas_leave_bp.post("/<int:leave_id>/cancel")
@roles_required(*LEAVE_REQUESTER_ROLES)
def cancel_leave(leave_id):
    user = current_user()
    leave = OASLeaveRequest.query.filter_by(id=leave_id).with_for_update().first()
    if not leave or leave.staff_id != user.id:
        return _bad("Pengajuan tidak ditemukan.", 404)
    if leave.status != "pending":
        return _bad("Hanya pengajuan yang masih menunggu yang dapat dibatalkan.")
    leave.status = "cancelled"
    db.session.commit()
    log_action("CANCEL_LEAVE_REQUEST", "leave_request", leave.id,
               before={"status": "pending"}, after={"status": "cancelled"})
    return jsonify({"message": "Pengajuan dibatalkan.", "data": leave.to_dict()})


@oas_leave_bp.get("/review")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def review_queue():
    user = current_user()
    status = (request.args.get("status") or "pending").strip().lower()
    query = OASLeaveRequest.query.join(OASStaff, OASLeaveRequest.staff_id == OASStaff.id).filter(
        OASLeaveRequest.staff_id != user.id
    )
    if user.role == ROLE_MANAGER:
        query = query.filter(OASStaff.role != ROLE_MANAGER)
    if status != "all":
        query = query.filter(OASLeaveRequest.status == status)
    rows = query.order_by(OASLeaveRequest.created_at.desc()).limit(200).all()
    data = []
    for r in rows:
        item = r.to_dict()
        item["can_review"] = r.status == "pending" and can_review(user, r)
        if r.leave_type == "cuti":
            item["balance"] = leave_balance(r.staff_id, r.start_date.year)
        data.append(item)
    return jsonify({"data": data, "total": len(data)})


def _understaffed_dates(leave) -> list:
    """Tanggal dalam rentang izin saat staf cabang yang tersedia kurang dari MIN_BRANCH_STAFF.

    Cabang yang diperiksa: cabang induk pengaju dan cabang pada jadwalnya di rentang itu.
    Tersedia = staf yang dijadwalkan di cabang pada tanggal itu; bila belum ada jadwal sama sekali,
    dipakai staf aktif dengan cabang induk tersebut. Staf yang izinnya disetujui tidak dihitung.
    """
    own = OASShiftSchedule.query.filter(
        OASShiftSchedule.staff_id == leave.staff_id,
        OASShiftSchedule.work_date.between(leave.start_date, leave.end_date),
    ).all()
    shortages = []
    day = leave.start_date
    while day <= leave.end_date:
        branch_ids = {s.branch_id for s in own if s.work_date == day}
        if leave.staff.branch_id:
            branch_ids.add(leave.staff.branch_id)
        away = set()
        if branch_ids:
            away = {
                r.staff_id for r in OASLeaveRequest.query.filter(
                    OASLeaveRequest.status == "approved",
                    OASLeaveRequest.start_date <= day,
                    OASLeaveRequest.end_date >= day,
                ).all()
            }
        for branch_id in sorted(branch_ids):
            branch = TPSStoreBranch.query.get(branch_id)
            if not branch:
                continue
            # staf toko tidak bertugas di gudang
            if branch.branch_type == "warehouse" and leave.staff.role == ROLE_STORE_STAFF:
                continue
            planned = OASShiftSchedule.query.filter_by(branch_id=branch_id, work_date=day).all()
            if planned:
                present = {s.staff_id for s in planned}
            else:
                present = {s.id for s in OASStaff.query.filter_by(branch_id=branch_id, is_active=True).all()}
            available = len(present - away)
            if available < MIN_BRANCH_STAFF:
                shortages.append((day, branch, available))
        day += timedelta(days=1)
    return shortages


@oas_leave_bp.post("/<int:leave_id>/review")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def review_leave(leave_id):
    user = current_user()
    data = request.get_json(silent=True) or {}
    action = str(data.get("action") or "").strip().lower()
    note = str(data.get("note") or "").strip()[:1000]
    if action not in ("approve", "reject"):
        return _bad("Aksi harus approve atau reject.")
    if action == "reject" and not note:
        return _bad("Catatan wajib diisi saat menolak.")

    leave = OASLeaveRequest.query.filter_by(id=leave_id).with_for_update().first()
    if not leave:
        return _bad("Pengajuan tidak ditemukan.", 404)
    if not can_review(user, leave):
        return _bad("Anda tidak berwenang memutuskan pengajuan ini.", 403)
    if leave.status != "pending":
        return _bad("Pengajuan sudah diproses sebelumnya.")

    if action == "approve" and leave.leave_type == "cuti":
        for year in range(leave.start_date.year, leave.end_date.year + 1):
            if _days_in_year(leave.start_date, leave.end_date, year) > leave_balance(leave.staff_id, year)["remaining"]:
                return _bad(f"Saldo cuti {year} pengaju tidak mencukupi.")

    leave.status = "approved" if action == "approve" else "rejected"
    leave.reviewed_by = user.id
    leave.reviewed_at = datetime.utcnow()
    leave.review_note = note or None

    marked = 0
    if leave.status == "approved":
        # jadwal tidak dihapus, hanya ditandai agar tetap tampil di kalender
        for schedule in OASShiftSchedule.query.filter(
            OASShiftSchedule.staff_id == leave.staff_id,
            OASShiftSchedule.work_date.between(leave.start_date, leave.end_date),
        ).all():
            schedule.status = "izin"
            schedule.leave_request_id = leave.id
            marked += 1
    db.session.commit()

    label = LEAVE_TYPE_LABELS[leave.leave_type]
    period = f"{format_date_id(leave.start_date)} sampai {format_date_id(leave.end_date)}"
    decision = "disetujui" if leave.status == "approved" else "ditolak"
    log_action("APPROVE_LEAVE_REQUEST" if leave.status == "approved" else "REJECT_LEAVE_REQUEST",
               "leave_request", leave.id, before={"status": "pending"},
               after={"status": leave.status, "marked_schedules": marked, "note": note or None})
    notify(
        recipient=leave.staff, type="leave_decision",
        title=f"Pengajuan {label} {decision}",
        body=f"Pengajuan {leave.leave_type} {period} {decision} oleh {user.name}." + (f" Catatan: {note}" if note else ""),
        link="/oas/pengajuan", dedupe_key=f"leave-{leave.id}-{leave.status}",
    )

    shortages = _understaffed_dates(leave) if leave.status == "approved" else []
    if shortages:
        lines = "; ".join(f"{format_date_id(d)} di {b.name} ({n} orang)" for d, b, n in shortages[:7])
        if len(shortages) > 7:
            lines += f"; dan {len(shortages) - 7} lainnya"
        notify_role(
            role=ROLE_MANAGER, type="staffing_alert",
            title="Staf cabang kurang dari batas minimum",
            body=f"Setelah {leave.leave_type} {leave.staff.name} disetujui: {lines}.",
            link="/oas/jadwal", dedupe_key=f"leave-{leave.id}-understaffed",
        )

    message = f"Pengajuan {decision}."
    if marked:
        message += f" {marked} jadwal shift ditandai izin."
    if shortages:
        message += " Peringatan kekurangan staf dikirim ke manager."
    return jsonify({"message": message, "data": leave.to_dict()})
