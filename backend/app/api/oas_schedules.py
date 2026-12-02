"""
API OAS - Penjadwalan shift staf toko dan kalender.

  GET    /api/oas/schedules/week?start=&branch_id=  - kalender mingguan (manager)
  POST   /api/oas/schedules                         - buat jadwal
  PUT    /api/oas/schedules/<id>                    - ubah jadwal
  DELETE /api/oas/schedules/<id>                    - hapus jadwal
  GET    /api/oas/schedules/mine?start=             - "Jadwal Saya"

Jadwal hanya untuk staf toko, sejalan dengan absensi yang juga khusus staf toko.
"""
from datetime import timedelta

from flask import Blueprint, jsonify, request

from ..audit import log_action
from ..extensions import db
from ..models.models import OASStaff, TPSStoreBranch
from ..models.oas_models import OASLeaveRequest, OASShiftSchedule
from ..notifications import notify
from ..security import ROLE_MANAGER, ROLE_STORE_STAFF, ROLE_SUPER_ADMIN, current_user, roles_required
from .oas_common import format_date_id, parse_date, parse_time, to_int, today_wib, week_start

oas_schedules_bp = Blueprint("oas_schedules", __name__)


def _week(args):
    start = week_start(parse_date(args.get("start")) or today_wib())
    return start, [start + timedelta(days=i) for i in range(7)]


def _approved_leaves(start, end, staff_ids):
    if not staff_ids:
        return []
    rows = OASLeaveRequest.query.filter(
        OASLeaveRequest.staff_id.in_(staff_ids),
        OASLeaveRequest.status == "approved",
        OASLeaveRequest.start_date <= end,
        OASLeaveRequest.end_date >= start,
    ).all()
    return [{"staff_id": r.staff_id, "type": r.leave_type, "start_date": r.start_date.isoformat(),
             "end_date": r.end_date.isoformat()} for r in rows]


@oas_schedules_bp.get("/week")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def week_calendar():
    start, days = _week(request.args)
    branch_id = to_int(request.args.get("branch_id"))
    staff = OASStaff.query.filter_by(role=ROLE_STORE_STAFF, is_active=True).order_by(OASStaff.name).all()
    query = OASShiftSchedule.query.filter(OASShiftSchedule.work_date.between(days[0], days[-1]))
    if branch_id:
        query = query.filter(OASShiftSchedule.branch_id == branch_id)
    schedules = query.order_by(OASShiftSchedule.work_date, OASShiftSchedule.start_time).all()
    branches = (
        TPSStoreBranch.query.filter(TPSStoreBranch.is_active.is_(True), TPSStoreBranch.branch_type != "warehouse")
        .order_by(TPSStoreBranch.id).all()
    )
    return jsonify({
        "start": start.isoformat(),
        "days": [d.isoformat() for d in days],
        "staff": [{"id": s.id, "name": s.name, "branch_id": s.branch_id} for s in staff],
        "branches": [{"id": b.id, "name": b.name} for b in branches],
        "schedules": [s.to_dict() for s in schedules],
        "leaves": _approved_leaves(days[0], days[-1], [s.id for s in staff]),
    })


@oas_schedules_bp.get("/mine")
@roles_required(ROLE_STORE_STAFF, ROLE_SUPER_ADMIN)
def my_schedule():
    user = current_user()
    start, days = _week(request.args)
    rows = (
        OASShiftSchedule.query.filter(OASShiftSchedule.staff_id == user.id,
                                      OASShiftSchedule.work_date.between(days[0], days[-1]))
        .order_by(OASShiftSchedule.work_date, OASShiftSchedule.start_time).all()
    )
    return jsonify({
        "start": start.isoformat(),
        "days": [d.isoformat() for d in days],
        "schedules": [s.to_dict() for s in rows],
        "leaves": _approved_leaves(days[0], days[-1], [user.id]),
    })


def _validate(data, current=None):
    """Kembalikan (nilai, None) atau (None, (pesan, kode))."""
    staff_id = to_int(data.get("staff_id")) or (current.staff_id if current else None)
    branch_id = to_int(data.get("branch_id")) or (current.branch_id if current else None)
    work_date = parse_date(data.get("work_date")) or (current.work_date if current else None)
    start = parse_time(data.get("start_time")) or (current.start_time if current else None)
    end = parse_time(data.get("end_time")) or (current.end_time if current else None)
    note = str(data.get("note", current.note if current else "") or "").strip()[:255] or None

    if not (staff_id and branch_id and work_date) or start is None or end is None:
        return None, ("Staf, cabang, tanggal, jam mulai, dan jam selesai wajib diisi.", 400)
    if end <= start:
        return None, ("Jam selesai harus setelah jam mulai.", 400)

    # kunci baris staf agar dua jadwal bersamaan tidak lolos cek bentrok
    staff = OASStaff.query.filter_by(id=staff_id).with_for_update().first()
    if not staff or not staff.is_active or staff.role != ROLE_STORE_STAFF:
        return None, ("Jadwal hanya untuk staf toko yang aktif.", 400)
    branch = TPSStoreBranch.query.get(branch_id)
    if not branch or not branch.is_active or branch.branch_type == "warehouse":
        return None, ("Cabang showroom tidak valid.", 400)

    query = OASShiftSchedule.query.filter(
        OASShiftSchedule.staff_id == staff_id,
        OASShiftSchedule.work_date == work_date,
        OASShiftSchedule.start_time < end,
        OASShiftSchedule.end_time > start,
    )
    if current:
        query = query.filter(OASShiftSchedule.id != current.id)
    clash = query.first()
    if clash:
        return None, (f"Bentrok dengan jadwal {clash.start_time:%H:%M}-{clash.end_time:%H:%M} "
                      f"di {clash.branch.name if clash.branch else 'cabang lain'}.", 409)
    leave = OASLeaveRequest.query.filter(
        OASLeaveRequest.staff_id == staff_id, OASLeaveRequest.status == "approved",
        OASLeaveRequest.start_date <= work_date, OASLeaveRequest.end_date >= work_date,
    ).first()
    if leave:
        return None, (f"{staff.name} memiliki {leave.leave_type} yang disetujui pada tanggal tersebut.", 409)

    return {"staff_id": staff_id, "branch_id": branch_id, "work_date": work_date,
            "start_time": start, "end_time": end, "note": note}, None


def _notify_schedule(schedule, verb):
    notify(
        recipient=schedule.staff, type="schedule",
        title=f"Jadwal shift {verb}",
        body=f"{format_date_id(schedule.work_date)}, {schedule.start_time:%H:%M}-{schedule.end_time:%H:%M} WIB "
             f"di {schedule.branch.name if schedule.branch else '-'}.",
        link="/oas/jadwal-saya",
    )


@oas_schedules_bp.post("")
@oas_schedules_bp.post("/")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def create_schedule():
    values, error = _validate(request.get_json(silent=True) or {})
    if error:
        db.session.rollback()
        return jsonify({"message": error[0]}), error[1]
    schedule = OASShiftSchedule(created_by=current_user().id, status="scheduled", **values)
    db.session.add(schedule)
    db.session.commit()
    log_action("CREATE_SHIFT_SCHEDULE", "shift_schedule", schedule.id, after=schedule.to_dict())
    _notify_schedule(schedule, "dibuat")
    return jsonify({"message": "Jadwal disimpan.", "data": schedule.to_dict()}), 201


@oas_schedules_bp.put("/<int:schedule_id>")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def update_schedule(schedule_id):
    schedule = OASShiftSchedule.query.get(schedule_id)
    if not schedule:
        return jsonify({"message": "Jadwal tidak ditemukan."}), 404
    if schedule.status == "izin":
        return jsonify({"message": "Jadwal bertanda izin tidak dapat diubah."}), 400
    before = schedule.to_dict()
    previous_staff = schedule.staff
    values, error = _validate(request.get_json(silent=True) or {}, current=schedule)
    if error:
        db.session.rollback()
        return jsonify({"message": error[0]}), error[1]
    for key, value in values.items():
        setattr(schedule, key, value)
    db.session.commit()
    db.session.refresh(schedule)
    log_action("UPDATE_SHIFT_SCHEDULE", "shift_schedule", schedule.id, before=before, after=schedule.to_dict())
    if previous_staff and previous_staff.id != schedule.staff_id:
        notify(recipient=previous_staff, type="schedule", title="Jadwal shift dialihkan",
               body=f"Jadwal {before['work_date']} dialihkan ke staf lain.", link="/oas/jadwal-saya")
    _notify_schedule(schedule, "diubah")
    return jsonify({"message": "Jadwal diperbarui.", "data": schedule.to_dict()})


@oas_schedules_bp.delete("/<int:schedule_id>")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def delete_schedule(schedule_id):
    schedule = OASShiftSchedule.query.get(schedule_id)
    if not schedule:
        return jsonify({"message": "Jadwal tidak ditemukan."}), 404
    if schedule.status == "izin":
        return jsonify({"message": "Jadwal bertanda izin disimpan sebagai riwayat dan tidak dapat dihapus."}), 400
    before = schedule.to_dict()
    staff = schedule.staff
    db.session.delete(schedule)
    db.session.commit()
    log_action("DELETE_SHIFT_SCHEDULE", "shift_schedule", schedule_id, before=before)
    if staff:
        notify(recipient=staff, type="schedule", title="Jadwal shift dihapus",
               body=f"Jadwal {before['work_date']} {before['start_time']}-{before['end_time']} dihapus.",
               link="/oas/jadwal-saya")
    return jsonify({"message": "Jadwal dihapus."})
