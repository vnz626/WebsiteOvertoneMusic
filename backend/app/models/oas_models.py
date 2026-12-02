"""
Model OAS - otomasi kantor: pengajuan izin, jadwal shift, dokumen otomatis, memo, dan tugas.

Tabel baru dibuat lewat `scripts/migrate_oas_automation.py` (idempoten).
"""
from datetime import datetime

from ..extensions import db
from ..serializers import iso_utc

LEAVE_STATUSES = ("pending", "approved", "rejected", "cancelled")
SCHEDULE_STATUSES = ("scheduled", "izin")
TASK_STATUSES = ("todo", "in_progress", "done")
MEMO_PRIORITIES = ("normal", "penting", "mendesak")


class OASLeaveRequest(db.Model):
    """Pengajuan sakit, izin, atau cuti oleh staf."""
    __tablename__ = "oas__leave_requests"

    id = db.Column(db.Integer, primary_key=True)
    staff_id = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False, index=True)
    leave_type = db.Column("type", db.String(10), nullable=False)  # sakit / izin / cuti
    start_date = db.Column(db.Date, nullable=False)
    end_date = db.Column(db.Date, nullable=False)
    reason = db.Column(db.Text, nullable=False)
    attachment_url = db.Column(db.String(255), nullable=True)
    status = db.Column(db.Enum(*LEAVE_STATUSES, name="oas_leave_status_enum"), default="pending", nullable=False, index=True)
    reviewed_by = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = db.Column(db.DateTime, nullable=True)
    review_note = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    staff = db.relationship("OASStaff", foreign_keys=[staff_id], lazy=True)
    reviewer = db.relationship("OASStaff", foreign_keys=[reviewed_by], lazy=True)

    @property
    def total_days(self):
        return (self.end_date - self.start_date).days + 1

    def to_dict(self):
        return {
            "id": self.id,
            "staff_id": self.staff_id,
            "staff_name": self.staff.name if self.staff else None,
            "staff_role": self.staff.role if self.staff else None,
            "type": self.leave_type,
            "start_date": self.start_date.isoformat(),
            "end_date": self.end_date.isoformat(),
            "total_days": self.total_days,
            "reason": self.reason,
            "attachment_url": self.attachment_url,
            "status": self.status,
            "reviewer_name": self.reviewer.name if self.reviewer else None,
            "reviewed_at": iso_utc(self.reviewed_at),
            "review_note": self.review_note,
            "created_at": iso_utc(self.created_at),
        }


class OASShiftSchedule(db.Model):
    """Rencana jadwal shift (berbeda dari oas__staff_shifts yang mencatat absensi aktual)."""
    __tablename__ = "oas__shift_schedules"

    id = db.Column(db.Integer, primary_key=True)
    staff_id = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False)
    branch_id = db.Column(db.Integer, db.ForeignKey("tps__store_branches.id", ondelete="CASCADE"), nullable=False)
    work_date = db.Column(db.Date, nullable=False)
    start_time = db.Column(db.Time, nullable=False)  # jam dinding WIB
    end_time = db.Column(db.Time, nullable=False)
    status = db.Column(db.Enum(*SCHEDULE_STATUSES, name="oas_schedule_status_enum"), default="scheduled", nullable=False)
    leave_request_id = db.Column(db.Integer, db.ForeignKey("oas__leave_requests.id", ondelete="SET NULL"), nullable=True)
    note = db.Column(db.String(255), nullable=True)
    created_by = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        db.Index("idx_schedule_staff_date", "staff_id", "work_date"),
        db.Index("idx_schedule_date_branch", "work_date", "branch_id"),
    )

    staff = db.relationship("OASStaff", foreign_keys=[staff_id], lazy=True)
    branch = db.relationship("TPSStoreBranch", foreign_keys=[branch_id], lazy=True)
    leave_request = db.relationship("OASLeaveRequest", foreign_keys=[leave_request_id], lazy=True)

    def to_dict(self):
        return {
            "id": self.id,
            "staff_id": self.staff_id,
            "staff_name": self.staff.name if self.staff else None,
            "branch_id": self.branch_id,
            "branch_name": self.branch.name if self.branch else None,
            "work_date": self.work_date.isoformat(),
            "start_time": self.start_time.strftime("%H:%M"),
            "end_time": self.end_time.strftime("%H:%M"),
            "status": self.status,
            "leave_type": self.leave_request.leave_type if self.leave_request else None,
            "note": self.note,
        }


class OASDocument(db.Model):
    """Riwayat dokumen PDF yang diterbitkan sistem."""
    __tablename__ = "oas__documents"

    id = db.Column(db.Integer, primary_key=True)
    doc_type = db.Column(db.String(30), nullable=False, index=True)
    reference = db.Column(db.String(100), nullable=False)
    ref_id = db.Column(db.String(100), nullable=False)  # parameter untuk mencetak ulang
    created_by = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)

    creator = db.relationship("OASStaff", foreign_keys=[created_by], lazy=True)

    def to_dict(self):
        return {
            "id": self.id,
            "doc_type": self.doc_type,
            "reference": self.reference,
            "ref_id": self.ref_id,
            "created_by_name": self.creator.name if self.creator else None,
            "created_at": iso_utc(self.created_at),
        }


class OASMemo(db.Model):
    """Memo internal dari manager ke role tertentu."""
    __tablename__ = "oas__memos"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    content = db.Column(db.Text, nullable=False)
    target_role = db.Column(db.String(30), default="all", nullable=False)
    priority = db.Column(db.Enum(*MEMO_PRIORITIES, name="oas_memo_priority_enum"), default="normal", nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False, index=True)

    author = db.relationship("OASStaff", foreign_keys=[created_by], lazy=True)
    reads = db.relationship("OASMemoRead", backref="memo", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "content": self.content,
            "target_role": self.target_role,
            "priority": self.priority,
            "author_name": self.author.name if self.author else None,
            "created_at": iso_utc(self.created_at),
        }


class OASMemoRead(db.Model):
    __tablename__ = "oas__memo_reads"

    id = db.Column(db.Integer, primary_key=True)
    memo_id = db.Column(db.Integer, db.ForeignKey("oas__memos.id", ondelete="CASCADE"), nullable=False)
    staff_id = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False, index=True)
    read_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    __table_args__ = (db.UniqueConstraint("memo_id", "staff_id", name="uq_memo_staff"),)

    staff = db.relationship("OASStaff", foreign_keys=[staff_id], lazy=True)


class OASTask(db.Model):
    """Tugas yang diberikan manager kepada staf."""
    __tablename__ = "oas__tasks"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=True)
    assignee_id = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by = db.Column(db.Integer, db.ForeignKey("oas__staff.id", ondelete="CASCADE"), nullable=False, index=True)
    due_at = db.Column(db.DateTime, nullable=False, index=True)  # UTC
    status = db.Column(db.Enum(*TASK_STATUSES, name="oas_task_status_enum"), default="todo", nullable=False)
    completed_at = db.Column(db.DateTime, nullable=True)
    overdue_notified_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    assignee = db.relationship("OASStaff", foreign_keys=[assignee_id], lazy=True)
    assigner = db.relationship("OASStaff", foreign_keys=[assigned_by], lazy=True)

    @property
    def is_overdue(self):
        if self.status == "done":
            return bool(self.completed_at and self.completed_at > self.due_at)
        return datetime.utcnow() > self.due_at

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "assignee_id": self.assignee_id,
            "assignee_name": self.assignee.name if self.assignee else None,
            "assigned_by_name": self.assigner.name if self.assigner else None,
            "due_at": iso_utc(self.due_at),
            "status": self.status,
            "completed_at": iso_utc(self.completed_at),
            "is_overdue": self.is_overdue,
            "created_at": iso_utc(self.created_at),
        }
