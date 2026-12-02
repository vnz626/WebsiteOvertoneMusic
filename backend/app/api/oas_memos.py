"""
API OAS - Memo internal.

  GET  /api/oas/memos            - memo yang ditujukan kepada saya
  POST /api/oas/memos/<id>/read  - tandai sudah baca
  GET  /api/oas/memos/sent       - memo yang dibuat + daftar sudah/belum baca (manager)
  POST /api/oas/memos            - buat memo (manager)
"""
from flask import Blueprint, jsonify, request

from ..audit import log_action
from ..extensions import db
from ..models.models import OASStaff
from ..models.oas_models import MEMO_PRIORITIES, OASMemo, OASMemoRead
from ..notifications import notify
from ..security import INTERNAL_ROLES, ROLE_MANAGER, ROLE_SUPER_ADMIN, current_user, roles_required
from ..serializers import iso_utc

oas_memos_bp = Blueprint("oas_memos", __name__)


def _targets(memo):
    query = OASStaff.query.filter(OASStaff.is_active.is_(True), OASStaff.id != memo.created_by)
    if memo.target_role != "all":
        query = query.filter(OASStaff.role == memo.target_role)
    return query.order_by(OASStaff.name).all()


def _is_target(user, memo):
    return user.id != memo.created_by and memo.target_role in ("all", user.role)


@oas_memos_bp.get("")
@oas_memos_bp.get("/")
@roles_required(*INTERNAL_ROLES)
def inbox():
    user = current_user()
    memos = (
        OASMemo.query.filter(OASMemo.target_role.in_(["all", user.role]), OASMemo.created_by != user.id)
        .order_by(OASMemo.created_at.desc()).limit(100).all()
    )
    reads = {r.memo_id: r.read_at for r in OASMemoRead.query.filter_by(staff_id=user.id).all()}
    return jsonify({"data": [{**m.to_dict(), "read_at": iso_utc(reads.get(m.id))} for m in memos]})


@oas_memos_bp.post("/<int:memo_id>/read")
@roles_required(*INTERNAL_ROLES)
def mark_read(memo_id):
    user = current_user()
    memo = OASMemo.query.get(memo_id)
    if not memo or not _is_target(user, memo):
        return jsonify({"message": "Memo tidak ditemukan."}), 404
    if not OASMemoRead.query.filter_by(memo_id=memo.id, staff_id=user.id).first():
        db.session.add(OASMemoRead(memo_id=memo.id, staff_id=user.id))
        db.session.commit()
    return jsonify({"message": "Memo ditandai sudah dibaca."})


@oas_memos_bp.get("/sent")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def sent():
    user = current_user()
    query = OASMemo.query
    if user.role == ROLE_MANAGER:
        query = query.filter_by(created_by=user.id)
    data = []
    for memo in query.order_by(OASMemo.created_at.desc()).limit(100).all():
        read_ids = {r.staff_id for r in memo.reads}
        read = [{"name": r.staff.name, "role": r.staff.role, "read_at": iso_utc(r.read_at)}
                for r in memo.reads if r.staff]
        unread = [{"name": s.name, "role": s.role} for s in _targets(memo) if s.id not in read_ids]
        data.append({**memo.to_dict(), "read": read, "unread": unread})
    return jsonify({"data": data})


@oas_memos_bp.post("")
@oas_memos_bp.post("/")
@roles_required(ROLE_MANAGER, ROLE_SUPER_ADMIN)
def create_memo():
    data = request.get_json(silent=True) or {}
    title = str(data.get("title") or "").strip()
    content = str(data.get("content") or "").strip()
    target = str(data.get("target_role") or "all").strip()
    priority = str(data.get("priority") or "normal").strip()
    if not title or not content:
        return jsonify({"message": "Judul dan isi memo wajib diisi."}), 400
    if len(title) > 200 or len(content) > 5000:
        return jsonify({"message": "Judul maksimal 200 karakter dan isi maksimal 5000 karakter."}), 400
    if target != "all" and target not in INTERNAL_ROLES:
        return jsonify({"message": "Target role tidak valid."}), 400
    if priority not in MEMO_PRIORITIES:
        return jsonify({"message": "Prioritas tidak valid."}), 400

    memo = OASMemo(title=title, content=content, target_role=target, priority=priority,
                   created_by=current_user().id)
    db.session.add(memo)
    db.session.commit()
    log_action("CREATE_MEMO", "memo", memo.id, after={"title": title, "target_role": target, "priority": priority})
    for staff in _targets(memo):
        notify(recipient=staff, type="memo", title=f"Memo baru: {title}"[:150],
               body=content[:300], link="/oas/memo", dedupe_key=f"memo-{memo.id}-{staff.id}")
    return jsonify({"message": "Memo dikirim.", "data": memo.to_dict()}), 201
