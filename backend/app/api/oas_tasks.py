"""
API OAS - Penugasan.

  GET   /api/oas/tasks/mine         - tugas saya
  GET   /api/oas/tasks/managed      - tugas yang saya berikan (manager)
  GET   /api/oas/tasks/assignees    - pilihan penerima tugas
  POST  /api/oas/tasks              - beri tugas
  PUT   /api/oas/tasks/<id>         - ubah tugas
  PATCH /api/oas/tasks/<id>/status  - todo / in_progress / done
"""
import logging
from datetime import datetime

from flask import Blueprint, jsonify, request

from ..audit import log_action
from ..extensions import db
from ..models.models import OASStaff
from ..models.oas_models import TASK_STATUSES, OASTask
from ..notifications import notify
from ..security import (
    INTERNAL_ROLES,
    ROLE_EXECUTIVE,
    ROLE_MANAGER,
    ROLE_SUPER_ADMIN,
    current_user,
    roles_required,
)
from .oas_common import parse_wib_datetime, to_int

log = logging.getLogger(__name__)
oas_tasks_bp = Blueprint("oas_tasks", __name__)

ASSIGNEE_ROLES = tuple(r for r in INTERNAL_ROLES if r not in (ROLE_EXECUTIVE, ROLE_SUPER_ADMIN))


def check_overdue_tasks() -> int:
    """Beri tahu penerima dan pemberi tugas sekali saat batas waktu terlewati."""
    now = datetime.utcnow()
    rows = OASTask.query.filter(
        OASTask.status != "done", OASTask.due_at < now, OASTask.overdue_notified_at.is_(None)
    ).all()
    sent = 0
    for task in rows:
        # klaim dulu agar permintaan bersamaan tidak mengirim notifikasi ganda
        claimed = OASTask.query.filter(OASTask.id == task.id, OASTask.overdue_notified_at.is_(None)).update(
            {"overdue_notified_at": now}, synchronize_session=False
        )
        db.session.commit()
        if not claimed:
            continue
        sent += 1
        assignee_name = task.assignee.name if task.assignee else "staf"
        for person, body in (
            (task.assignee, f"Tugas \"{task.title}\" sudah melewati batas waktu."),
            (task.assigner, f"Tugas \"{task.title}\" untuk {assignee_name} melewati batas waktu."),
        ):
            if person:
                notify(recipient=person, type="task_overdue", title="Tugas lewat batas", body=body,
                       link="/oas/tugas", dedupe_key=f"task-{task.id}-overdue-{person.id}")
    return sent


def _listing(query):
    try:
        check_overdue_tasks()
    except Exception:  # pylint: disable=broad-except
        db.session.rollback()
        log.exception("Gagal memeriksa tugas lewat batas")
    rows = query.order_by(OASTask.status == "done", OASTask.due_at).limit(200).all()
    return jsonify({"data": [t.to_dict() for t in rows]})


@oas_tasks_bp.get("/mine")
@roles_required(*ASSIGNEE_ROLES)
def my_tasks():
    return _listing(OASTask.query.filter_by(assignee_id=current_user().id))


@oas_tasks_bp.get("/managed")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def managed_tasks():
    user = current_user()
    query = OASTask.query
    if user.role == ROLE_MANAGER:
        query = query.filter_by(assigned_by=user.id)
    return _listing(query)


@oas_tasks_bp.get("/assignees")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def assignees():
    rows = (
        OASStaff.query.filter(OASStaff.is_active.is_(True), OASStaff.role.in_(ASSIGNEE_ROLES),
                              OASStaff.id != current_user().id)
        .order_by(OASStaff.name).all()
    )
    return jsonify({"data": [{"id": s.id, "name": s.name, "role": s.role} for s in rows]})


def _validate(data):
    title = str(data.get("title") or "").strip()
    description = str(data.get("description") or "").strip()[:3000] or None
    assignee = OASStaff.query.get(to_int(data.get("assignee_id")) or 0)
    due_at = parse_wib_datetime(data.get("due_at"))
    if not title or len(title) > 200:
        return None, "Judul tugas wajib diisi (maksimal 200 karakter)."
    if not assignee or not assignee.is_active or assignee.role not in ASSIGNEE_ROLES:
        return None, "Penerima tugas tidak valid."
    if assignee.id == current_user().id:
        return None, "Tugas tidak dapat diberikan kepada diri sendiri."
    if not due_at:
        return None, "Batas waktu wajib diisi."
    return {"title": title, "description": description, "assignee_id": assignee.id, "due_at": due_at}, None


def _owns(user, task):
    return user.role == ROLE_SUPER_ADMIN or (user.role == ROLE_MANAGER and task.assigned_by == user.id)


def _audit_view(task):
    return {"title": task.title, "assignee_id": task.assignee_id, "due_at": task.due_at.isoformat(),
            "status": task.status}


@oas_tasks_bp.post("")
@oas_tasks_bp.post("/")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def create_task():
    values, error = _validate(request.get_json(silent=True) or {})
    if error:
        return jsonify({"message": error}), 400
    if values["due_at"] <= datetime.utcnow():
        return jsonify({"message": "Batas waktu harus di masa depan."}), 400
    task = OASTask(assigned_by=current_user().id, status="todo", **values)
    db.session.add(task)
    db.session.commit()
    log_action("CREATE_TASK", "task", task.id, after=_audit_view(task))
    notify(recipient=task.assignee, type="task", title="Tugas baru", body=task.title, link="/oas/tugas",
           dedupe_key=f"task-{task.id}-new")
    return jsonify({"message": "Tugas diberikan.", "data": task.to_dict()}), 201


@oas_tasks_bp.put("/<int:task_id>")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def update_task(task_id):
    task = OASTask.query.get(task_id)
    if not task or not _owns(current_user(), task):
        return jsonify({"message": "Tugas tidak ditemukan."}), 404
    values, error = _validate(request.get_json(silent=True) or {})
    if error:
        return jsonify({"message": error}), 400
    before = _audit_view(task)
    if values["due_at"] != task.due_at or values["assignee_id"] != task.assignee_id:
        task.overdue_notified_at = None
    for key, value in values.items():
        setattr(task, key, value)
    db.session.commit()
    db.session.refresh(task)
    log_action("UPDATE_TASK", "task", task.id, before=before, after=_audit_view(task))
    notify(recipient=task.assignee, type="task", title="Tugas diperbarui", body=task.title, link="/oas/tugas")
    return jsonify({"message": "Tugas diperbarui.", "data": task.to_dict()})


@oas_tasks_bp.patch("/<int:task_id>/status")
@roles_required(*INTERNAL_ROLES)
def set_status(task_id):
    user = current_user()
    task = OASTask.query.get(task_id)
    if not task or not (task.assignee_id == user.id or _owns(user, task)):
        return jsonify({"message": "Tugas tidak ditemukan."}), 404
    status = str((request.get_json(silent=True) or {}).get("status") or "")
    if status not in TASK_STATUSES:
        return jsonify({"message": "Status tidak valid."}), 400
    if status == task.status:
        return jsonify({"message": "Status tidak berubah.", "data": task.to_dict()})
    before = task.status
    task.status = status
    task.completed_at = datetime.utcnow() if status == "done" else None
    db.session.commit()
    log_action("UPDATE_TASK_STATUS", "task", task.id, before={"status": before}, after={"status": status})
    if status == "done" and task.assigner and task.assigned_by != user.id:
        notify(recipient=task.assigner, type="task", title="Tugas selesai",
               body=f"{user.name} menyelesaikan \"{task.title}\".", link="/oas/tugas")
    return jsonify({"message": "Status tugas diperbarui.", "data": task.to_dict()})
