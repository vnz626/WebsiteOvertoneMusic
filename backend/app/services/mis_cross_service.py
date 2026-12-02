"""Layanan agregasi MIS lintas subsistem (TPS, OAS, KMS, DSS, ES).

Prinsip:
- Hanya membaca data (read-only), tidak pernah memodifikasi tabel atau skema.
- Aman jika tabel OAS opsional belum dimigrasi (`available: False`, bukan `0` menyesatkan).
- Menggunakan rentang tanggal WIB dan membandingkan terhadap periode sebelumnya bila data ada.
"""

from __future__ import annotations

import calendar
from datetime import date, datetime, time, timedelta
from typing import Any

from sqlalchemy import func, inspect, or_

from ..extensions import db
from ..mis_service import _resolve_order_unit_cogs
from ..constants import normalize_fulfillment_method
from ..serializers import iso_utc
from ..models.models import (
    DSSCriterion,
    DSSAHPActiveMeta,
    DSSAHPRater,
    DSSSession,
    ESConclusion,
    ESConsultation,
    ESRule,
    KMSArticle,
    KMSArticleFeedback,
    KMSSopAcknowledgement,
    OASNotificationOutbox,
    OASStaff,
    OASStaffShift,
    OASSupportMessage,
    OASSupportTicket,
    TPSOrder,
    TPSPurchaseOrder,
    TPSStoreBranch,
)
from ..models.oas_models import (
    OASDocument,
    OASLeaveRequest,
    OASMemo,
    OASMemoRead,
    OASShiftSchedule,
    OASTask,
)

WIB_OFFSET = timedelta(hours=7)
VALID_PERIODS = ("7d", "30d", "this_month", "last_month")
ROLE_LABELS = {
    "super_admin": "Super Admin",
    "manager": "Manajer",
    "finance": "Finance",
    "warehouse_staff": "Staf Gudang",
    "store_staff": "Staf Toko",
    "executive": "Eksekutif",
}
LEAVE_TYPE_LABELS = {
    "izin": "Izin",
    "sakit": "Sakit",
    "cuti": "Cuti",
}
OPEN_TICKET_STATUSES = ("bot_active", "waiting_agent", "live_chat", "open", "in_progress")
RESOLVED_TICKET_STATUSES = ("resolved", "closed")
DOMAIN_TS = "troubleshooter"


def _today_wib() -> date:
    return (datetime.utcnow() + WIB_OFFSET).date()


def _wib_bounds_to_utc(start_d: date, end_d_inclusive: date) -> tuple[datetime, datetime]:
    start_utc = datetime.combine(start_d, time.min) - WIB_OFFSET
    end_utc = datetime.combine(end_d_inclusive + timedelta(days=1), time.min) - WIB_OFFSET
    return start_utc, end_utc


def _shift_month(year: int, month: int, delta_months: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + delta_months
    return total // 12, (total % 12) + 1


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


def resolve_period(period_key: str | None) -> dict[str, Any]:
    key = (period_key or "this_month").strip().lower()
    if key not in VALID_PERIODS:
        key = "this_month"

    today = _today_wib()

    if key == "7d":
        end_d = today
        start_d = today - timedelta(days=6)
        prev_end_d = start_d - timedelta(days=1)
        prev_start_d = prev_end_d - timedelta(days=6)
        label = "7 Hari Terakhir"
        prev_label = "7 hari sebelumnya"
        month_str = None
    elif key == "30d":
        end_d = today
        start_d = today - timedelta(days=29)
        prev_end_d = start_d - timedelta(days=1)
        prev_start_d = prev_end_d - timedelta(days=29)
        label = "30 Hari Terakhir"
        prev_label = "30 hari sebelumnya"
        month_str = None
    elif key == "last_month":
        py, pm = _shift_month(today.year, today.month, -1)
        start_d, end_d = _month_bounds(py, pm)
        ppy, ppm = _shift_month(py, pm, -1)
        prev_start_d, prev_end_d = _month_bounds(ppy, ppm)
        label = "Bulan Lalu"
        prev_label = "2 bulan lalu"
        month_str = f"{py:04d}-{pm:02d}"
    else:  # this_month
        start_d = today.replace(day=1)
        end_d = today
        py, pm = _shift_month(today.year, today.month, -1)
        prev_start_d, prev_end_d = _month_bounds(py, pm)
        label = "Bulan Ini"
        prev_label = "Bulan lalu"
        month_str = f"{today.year:04d}-{today.month:02d}"

    start_utc, end_utc = _wib_bounds_to_utc(start_d, end_d)
    prev_start_utc, prev_end_utc = _wib_bounds_to_utc(prev_start_d, prev_end_d)

    return {
        "key": key,
        "label": label,
        "prev_label": prev_label,
        "start_date": start_d,
        "end_date": end_d,
        "prev_start_date": prev_start_d,
        "prev_end_date": prev_end_d,
        "start_utc": start_utc,
        "end_utc": end_utc,
        "prev_start_utc": prev_start_utc,
        "prev_end_utc": prev_end_utc,
        "month_str": month_str,
    }


def _table_exists(table_name: str) -> bool:
    try:
        return bool(inspect(db.engine).has_table(table_name))
    except Exception:
        return False


def _calc_delta(current: float | int | None, previous: float | int | None) -> float | None:
    if current is None or previous is None:
        return None
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


def _normalize_role(role: str | None) -> str:
    raw = (role or "").strip().lower()
    aliases = {
        "admin": "super_admin",
        "owner": "super_admin",
        "management": "manager",
        "warehouse": "warehouse_staff",
        "promoter": "store_staff",
        "staff": "store_staff",
    }
    return aliases.get(raw, raw)


def _role_matches(staff_role: str | None, target_role: str | None) -> bool:
    if not target_role or target_role == "all":
        return True
    s_norm = _normalize_role(staff_role)
    t_norm = _normalize_role(target_role)
    return s_norm == t_norm or (staff_role or "").strip().lower() == target_role.strip().lower()


def _compute_tps_window(start_utc: datetime, end_utc: datetime) -> dict[str, Any]:
    orders = TPSOrder.query.filter(
        TPSOrder.payment_status == "paid",
        TPSOrder.order_status != "cancelled",
        TPSOrder.created_at >= start_utc,
        TPSOrder.created_at < end_utc,
    ).all()

    total_revenue = 0
    total_cogs = 0
    total_units = 0
    channels: dict[str, dict[str, Any]] = {}
    branches: dict[int | None, dict[str, Any]] = {}

    for o in orders:
        rev = int(o.total_price or 0)
        qty = int(o.quantity or 1)
        unit_cogs = _resolve_order_unit_cogs(o)
        cogs = unit_cogs * qty if unit_cogs > 0 else round(rev * 0.78)
        total_revenue += rev
        total_cogs += cogs
        total_units += qty

        ch_key = normalize_fulfillment_method(o.fulfillment_method)
        ch_entry = channels.setdefault(ch_key, {"key": ch_key, "revenue": 0, "orders": 0, "units": 0})
        ch_entry["revenue"] += rev
        ch_entry["orders"] += 1
        ch_entry["units"] += qty

        b_id = o.pickup_branch_id
        if b_id is not None:
            b_entry = branches.setdefault(
                b_id,
                {
                    "branch_id": b_id,
                    "revenue": 0,
                    "pos_revenue": 0,
                    "pickup_revenue": 0,
                    "cogs": 0,
                    "orders": 0,
                    "units": 0,
                },
            )
            b_entry["revenue"] += rev
            if ch_key == "in_store_pos":
                b_entry["pos_revenue"] += rev
            elif ch_key == "pickup":
                b_entry["pickup_revenue"] += rev
            b_entry["cogs"] += cogs
            b_entry["orders"] += 1
            b_entry["units"] += qty

    gross_profit = max(0, total_revenue - total_cogs)
    margin_pct = round((gross_profit / total_revenue) * 100.0, 1) if total_revenue > 0 else None

    branch_objs = {b.id: b for b in TPSStoreBranch.query.all()} if _table_exists("tps__store_branches") else {}
    branch_rows = []
    for b_id, item in branches.items():
        rev = item["revenue"]
        margin = max(0, rev - item["cogs"])
        b_obj = branch_objs.get(b_id)
        branch_rows.append({
            "branch_id": b_id,
            "name": b_obj.name if b_obj else f"Cabang #{b_id}",
            "city": b_obj.city if b_obj else "-",
            "pos_revenue": item["pos_revenue"],
            "pickup_revenue": item["pickup_revenue"],
            "revenue": rev,
            "total_revenue": rev,
            "margin": margin,
            "margin_pct": round((margin / rev) * 100.0, 1) if rev > 0 else 0.0,
            "total_orders": item["orders"],
            "total_units": item["units"],
        })
    branch_rows.sort(key=lambda r: r["revenue"], reverse=True)

    return {
        "total_gross_revenue": total_revenue,
        "total_net_revenue": gross_profit,
        "total_cogs": total_cogs,
        "total_units_sold": total_units,
        "total_orders": len(orders),
        "gross_margin_pct": margin_pct,
        "channel_breakdown": list(channels.values()),
        "branch_breakdown": branch_rows,
    }


def build_tps_payload(period_info: dict[str, Any]) -> dict[str, Any]:
    if not _table_exists("tps__orders"):
        return {"available": False, "empty_reason": "Tabel transaksi TPS belum tersedia."}

    cur = _compute_tps_window(period_info["start_utc"], period_info["end_utc"])
    prev = _compute_tps_window(period_info["prev_start_utc"], period_info["prev_end_utc"])
    return {
        "available": True,
        "summary": {
            "total_gross_revenue": cur["total_gross_revenue"],
            "total_net_revenue": cur["total_net_revenue"],
            "total_cogs": cur["total_cogs"],
            "total_units_sold": cur["total_units_sold"],
            "total_orders": cur["total_orders"],
            "gross_margin_pct": cur["gross_margin_pct"],
            "revenue_delta_pct": _calc_delta(cur["total_gross_revenue"], prev["total_gross_revenue"]),
            "orders_delta_pct": _calc_delta(cur["total_orders"], prev["total_orders"]),
            "units_delta_pct": _calc_delta(cur["total_units_sold"], prev["total_units_sold"]),
        },
        "channel_breakdown": cur["channel_breakdown"],
        "branch_breakdown": cur["branch_breakdown"],
    }


def _overlap_days(req_start: date, req_end: date, win_start: date, win_end: date) -> int:
    start = max(req_start, win_start)
    end = min(req_end, win_end)
    if end < start:
        return 0
    return (end - start).days + 1


def build_oas_payload(period_info: dict[str, Any]) -> dict[str, Any]:
    start_d = period_info["start_date"]
    end_d = period_info["end_date"]
    prev_start_d = period_info["prev_start_date"]
    prev_end_d = period_info["prev_end_date"]
    start_utc = period_info["start_utc"]
    end_utc = period_info["end_utc"]
    prev_start_utc = period_info["prev_start_utc"]
    prev_end_utc = period_info["prev_end_utc"]

    # 1. Staf aktif per role
    staff_available = _table_exists("oas__staff")
    staff_by_role = []
    total_active_staff = None
    if staff_available:
        rows = (
            db.session.query(OASStaff.role, func.count(OASStaff.id))
            .filter(OASStaff.is_active.is_(True))
            .group_by(OASStaff.role)
            .all()
        )
        total_active_staff = sum(int(c or 0) for _, c in rows)
        for role_key, cnt in sorted(rows, key=lambda r: int(r[1] or 0), reverse=True):
            staff_by_role.append({
                "role": role_key,
                "label": ROLE_LABELS.get(role_key, role_key.replace("_", " ").title()),
                "count": int(cnt or 0),
            })

    # 2. Shift terjadwal vs hadir
    sched_available = _table_exists("oas__shift_schedules")
    shifts_available = _table_exists("oas__staff_shifts")
    scheduled_count = None
    attended_count = None
    attendance_rate_pct = None
    daily_shift_chart: list[dict[str, Any]] = []

    day_map: dict[date, dict[str, Any]] = {}
    cursor = start_d
    while cursor <= end_d:
        day_map[cursor] = {
            "date": cursor.isoformat(),
            "label": f"{cursor.day:02d}/{cursor.month:02d}",
            "terjadwal": 0,
            "hadir": 0,
        }
        cursor += timedelta(days=1)

    if sched_available:
        sched_rows = OASShiftSchedule.query.filter(
            OASShiftSchedule.work_date >= start_d,
            OASShiftSchedule.work_date <= end_d,
            OASShiftSchedule.status == "scheduled",
        ).all()
        scheduled_count = len(sched_rows)
        for r in sched_rows:
            if r.work_date in day_map:
                day_map[r.work_date]["terjadwal"] += 1

    if shifts_available:
        shift_rows = OASStaffShift.query.filter(
            OASStaffShift.clock_in_at >= start_utc,
            OASStaffShift.clock_in_at < end_utc,
        ).all()
        attended_count = len(shift_rows)
        for s in shift_rows:
            d_wib = (s.clock_in_at + WIB_OFFSET).date()
            if d_wib in day_map:
                day_map[d_wib]["hadir"] += 1

    if scheduled_count and scheduled_count > 0 and attended_count is not None:
        attendance_rate_pct = round((attended_count / scheduled_count) * 100.0, 1)

    if sched_available or shifts_available:
        # Jika rentang 30 hari terlalu rapat untuk bar chart harian, ambil hingga 14 hari terakhir atau tetap tampilkan
        daily_shift_chart = list(day_map.values())[-14:]

    # 3. Pengajuan izin / sakit / cuti
    leaves_available = _table_exists("oas__leave_requests")
    leaves_data: dict[str, Any] = {"available": False}
    if leaves_available:
        overlapping = OASLeaveRequest.query.filter(
            OASLeaveRequest.start_date <= end_d,
            OASLeaveRequest.end_date >= start_d,
        ).all()
        pending_cnt = sum(1 for r in overlapping if r.status == "pending")
        approved_cnt = sum(1 for r in overlapping if r.status == "approved")
        rejected_cnt = sum(1 for r in overlapping if r.status == "rejected")

        type_stats = {
            k: {"type": k, "label": v, "requests": 0, "days": 0}
            for k, v in LEAVE_TYPE_LABELS.items()
        }
        total_absent_days = 0
        for r in overlapping:
            t_key = (r.leave_type or "izin").lower()
            entry = type_stats.setdefault(
                t_key,
                {"type": t_key, "label": t_key.title(), "requests": 0, "days": 0},
            )
            entry["requests"] += 1
            if r.status == "approved":
                days = _overlap_days(r.start_date, r.end_date, start_d, end_d)
                entry["days"] += days
                total_absent_days += days

        prev_overlapping = OASLeaveRequest.query.filter(
            OASLeaveRequest.start_date <= prev_end_d,
            OASLeaveRequest.end_date >= prev_start_d,
            OASLeaveRequest.status == "approved",
        ).all()
        prev_absent_days = sum(
            _overlap_days(r.start_date, r.end_date, prev_start_d, prev_end_d)
            for r in prev_overlapping
        )
        leaves_data = {
            "available": True,
            "total_requests": len(overlapping),
            "pending": pending_cnt,
            "approved": approved_cnt,
            "rejected": rejected_cnt,
            "total_absent_days": total_absent_days,
            "prev_absent_days": prev_absent_days,
            "delta_absent_pct": _calc_delta(total_absent_days, prev_absent_days),
            "by_type": list(type_stats.values()),
        }

    # 4. Tiket bantuan masuk, terbuka, dan rata-rata waktu respons
    tickets_available = _table_exists("oas__support_tickets") and _table_exists("oas__support_messages")
    tickets_data: dict[str, Any] = {"available": False}
    if tickets_available:
        incoming_tickets = OASSupportTicket.query.filter(
            OASSupportTicket.created_at >= start_utc,
            OASSupportTicket.created_at < end_utc,
        ).all()
        prev_incoming = OASSupportTicket.query.filter(
            OASSupportTicket.created_at >= prev_start_utc,
            OASSupportTicket.created_at < prev_end_utc,
        ).count()
        open_count = OASSupportTicket.query.filter(
            OASSupportTicket.status.in_(OPEN_TICKET_STATUSES)
        ).count()
        resolved_period = sum(1 for t in incoming_tickets if t.status in RESOLVED_TICKET_STATUSES)

        avg_resp_minutes = None
        if incoming_tickets:
            t_ids = [t.id for t in incoming_tickets]
            first_replies = dict(
                db.session.query(
                    OASSupportMessage.ticket_id,
                    func.min(OASSupportMessage.created_at),
                )
                .filter(
                    OASSupportMessage.ticket_id.in_(t_ids),
                    OASSupportMessage.sender_type == "staff",
                )
                .group_by(OASSupportMessage.ticket_id)
                .all()
            )
            diffs = []
            for t in incoming_tickets:
                rep_at = first_replies.get(t.id)
                if rep_at and rep_at >= t.created_at:
                    diffs.append((rep_at - t.created_at).total_seconds() / 60.0)
            if diffs:
                avg_resp_minutes = round(sum(diffs) / len(diffs), 1)

        tickets_data = {
            "available": True,
            "incoming": len(incoming_tickets),
            "prev_incoming": prev_incoming,
            "delta_pct": _calc_delta(len(incoming_tickets), prev_incoming),
            "open_count": open_count,
            "resolved_in_period": resolved_period,
            "avg_response_minutes": avg_resp_minutes,
        }

    # 5. Notifikasi terkirim vs gagal
    notif_available = _table_exists("oas__notification_outbox")
    notif_data: dict[str, Any] = {"available": False}
    if notif_available:
        notif_rows = (
            db.session.query(OASNotificationOutbox.status, func.count(OASNotificationOutbox.id))
            .filter(
                OASNotificationOutbox.created_at >= start_utc,
                OASNotificationOutbox.created_at < end_utc,
            )
            .group_by(OASNotificationOutbox.status)
            .all()
        )
        counts = {st: int(cnt or 0) for st, cnt in notif_rows}
        sent = counts.get("sent", 0)
        failed = counts.get("failed", 0)
        pending = counts.get("pending", 0)
        total_done = sent + failed
        notif_data = {
            "available": True,
            "sent": sent,
            "failed": failed,
            "pending": pending,
            "total": sent + failed + pending,
            "delivery_rate_pct": round((sent / total_done) * 100.0, 1) if total_done > 0 else None,
        }

    # 6. Memo & Tugas
    memos_available = _table_exists("oas__memos")
    memo_reads_available = _table_exists("oas__memo_reads")
    memos_data: dict[str, Any] = {"available": False}
    if memos_available:
        memo_count = OASMemo.query.filter(
            OASMemo.created_at >= start_utc,
            OASMemo.created_at < end_utc,
        ).count()
        reads_count = None
        if memo_reads_available:
            reads_count = OASMemoRead.query.filter(
                OASMemoRead.read_at >= start_utc,
                OASMemoRead.read_at < end_utc,
            ).count()
        memos_data = {
            "available": True,
            "published": memo_count,
            "reads_count": reads_count,
        }

    tasks_available = _table_exists("oas__tasks")
    tasks_data: dict[str, Any] = {"available": False}
    if tasks_available:
        period_tasks = OASTask.query.filter(
            or_(
                OASTask.created_at.between(start_utc, end_utc),
                OASTask.due_at.between(start_utc, end_utc),
            )
        ).all()
        done_cnt = sum(1 for t in period_tasks if t.status == "done")
        open_cnt = sum(1 for t in period_tasks if t.status in ("todo", "in_progress"))
        overdue_cnt = sum(1 for t in period_tasks if t.is_overdue)
        tasks_data = {
            "available": True,
            "total": len(period_tasks),
            "done": done_cnt,
            "open": open_cnt,
            "overdue": overdue_cnt,
        }

    # 7. Dokumen yang dibuat
    docs_available = _table_exists("oas__documents")
    docs_data: dict[str, Any] = {"available": False}
    if docs_available:
        created_docs = OASDocument.query.filter(
            OASDocument.created_at >= start_utc,
            OASDocument.created_at < end_utc,
        ).count()
        prev_docs = OASDocument.query.filter(
            OASDocument.created_at >= prev_start_utc,
            OASDocument.created_at < prev_end_utc,
        ).count()
        docs_data = {
            "available": True,
            "created": created_docs,
            "prev_created": prev_docs,
            "delta_pct": _calc_delta(created_docs, prev_docs),
            "total_all": OASDocument.query.count(),
        }

    return {
        "staff": {
            "available": staff_available,
            "total_active": total_active_staff,
            "by_role": staff_by_role,
        },
        "shifts": {
            "available": sched_available or shifts_available,
            "schedules_available": sched_available,
            "attendance_available": shifts_available,
            "scheduled": scheduled_count,
            "attended": attended_count,
            "attendance_rate_pct": attendance_rate_pct,
            "daily_series": daily_shift_chart,
        },
        "leaves": leaves_data,
        "tickets": tickets_data,
        "notifications": notif_data,
        "memos": memos_data,
        "tasks": tasks_data,
        "documents": docs_data,
    }


def build_kms_payload(period_info: dict[str, Any]) -> dict[str, Any]:
    if not _table_exists("kms__articles"):
        return {"available": False, "empty_reason": "Tabel KMS belum tersedia."}

    start_utc = period_info["start_utc"]
    end_utc = period_info["end_utc"]

    published_all = KMSArticle.query.filter(KMSArticle.is_published.is_(True)).all()
    pub_articles = [a for a in published_all if a.audience_type == "customer"]
    pub_sops = [a for a in published_all if a.audience_type == "internal"]
    created_in_period = sum(
        1 for a in published_all if a.created_at and start_utc <= a.created_at < end_utc
    )

    # Kepatuhan SOP menggunakan logika persentase konfirmasi versi aktif
    compliance_data: dict[str, Any] = {"available": False}
    if _table_exists("kms__sop_acknowledgements") and _table_exists("oas__staff"):
        active_staff = OASStaff.query.filter(OASStaff.is_active.is_(True)).all()
        acks = KMSSopAcknowledgement.query.all()
        ack_pairs = {(a.staff_id, a.article_id, a.article_version) for a in acks}

        total_required = 0
        total_ack = 0
        by_sop = []
        for sop in pub_sops:
            eligible = [s for s in active_staff if _role_matches(s.role, sop.target_role)]
            req_cnt = len(eligible)
            ack_cnt = sum(1 for s in eligible if (s.id, sop.id, sop.version) in ack_pairs)
            total_required += req_cnt
            total_ack += ack_cnt
            by_sop.append({
                "article_id": sop.id,
                "sop_code": sop.sop_code or f"SOP-{sop.id}",
                "title": sop.title,
                "target_role": ROLE_LABELS.get(_normalize_role(sop.target_role), sop.target_role),
                "version": sop.version,
                "acknowledged": ack_cnt,
                "required": req_cnt,
                "compliance_pct": round((ack_cnt / req_cnt) * 100.0, 1) if req_cnt > 0 else None,
            })

        compliance_data = {
            "available": len(pub_sops) > 0 and len(active_staff) > 0,
            "compliance_pct": round((total_ack / total_required) * 100.0, 1) if total_required > 0 else None,
            "total_acknowledged": total_ack,
            "total_required": total_required,
            "by_sop": by_sop[:8],
        }

    # Umpan balik membantu (periode dulu; bila periode kosong, agregat artikel tetap disediakan dengan keterangan jelas)
    feedback_available = _table_exists("kms__article_feedback")
    period_fb_rows = []
    if feedback_available:
        period_fb_rows = KMSArticleFeedback.query.filter(
            KMSArticleFeedback.created_at >= start_utc,
            KMSArticleFeedback.created_at < end_utc,
        ).all()

    fb_by_art: dict[int, dict[str, int]] = {}
    for fb in period_fb_rows:
        item = fb_by_art.setdefault(fb.article_id, {"helpful": 0, "not_helpful": 0})
        if fb.is_helpful:
            item["helpful"] += 1
        else:
            item["not_helpful"] += 1

    using_period_fb = len(period_fb_rows) > 0
    if using_period_fb:
        helpful_total = sum(1 for fb in period_fb_rows if fb.is_helpful)
        not_helpful_total = len(period_fb_rows) - helpful_total
        scope_label = period_info["label"]
    else:
        helpful_total = sum(int(a.helpful_count or 0) for a in published_all)
        not_helpful_total = sum(int(a.not_helpful_count or 0) for a in published_all)
        scope_label = "Kumulatif artikel terbit (periode ini belum ada suara baru)"

    total_votes = helpful_total + not_helpful_total
    helpful_pct = round((helpful_total / total_votes) * 100.0, 1) if total_votes > 0 else None

    ranked_articles = []
    for a in published_all:
        if using_period_fb and a.id in fb_by_art:
            h_cnt = fb_by_art[a.id]["helpful"]
            nh_cnt = fb_by_art[a.id]["not_helpful"]
        else:
            h_cnt = int(a.helpful_count or 0)
            nh_cnt = int(a.not_helpful_count or 0)
        tot = h_cnt + nh_cnt
        ranked_articles.append({
            "id": a.id,
            "title": a.title,
            "audience_type": "SOP Internal" if a.audience_type == "internal" else "Artikel Publik",
            "target_role": "Publik" if a.audience_type == "customer" else ROLE_LABELS.get(_normalize_role(a.target_role), a.target_role),
            "helpful_count": h_cnt,
            "not_helpful_count": nh_cnt,
            "helpful_pct": round((h_cnt / tot) * 100.0, 1) if tot > 0 else None,
            "view_count": int(a.view_count or 0),
            "updated_at": iso_utc(a.updated_at),
        })

    ranked_articles.sort(key=lambda x: (x["helpful_count"], x["view_count"]), reverse=True)
    top_articles = [a for a in ranked_articles if (a["helpful_count"] + a["not_helpful_count"]) > 0][:10]
    if not top_articles:
        top_articles = ranked_articles[:8]

    return {
        "available": True,
        "published": {
            "articles_count": len(pub_articles),
            "sops_count": len(pub_sops),
            "total": len(published_all),
            "created_in_period": created_in_period,
        },
        "compliance": compliance_data,
        "feedback": {
            "available": total_votes > 0,
            "using_period": using_period_fb,
            "scope_label": scope_label,
            "helpful": helpful_total,
            "not_helpful": not_helpful_total,
            "total_votes": total_votes,
            "helpful_pct": helpful_pct,
        },
        "top_article": top_articles[0] if top_articles else None,
        "top_articles": top_articles,
    }


def build_dss_payload(period_info: dict[str, Any]) -> dict[str, Any]:
    start_utc = period_info["start_utc"]
    end_utc = period_info["end_utc"]
    prev_start_utc = period_info["prev_start_utc"]
    prev_end_utc = period_info["prev_end_utc"]

    sessions_available = _table_exists("dss__sessions")
    criteria_available = _table_exists("dss__criteria")
    po_available = _table_exists("tps__purchase_orders")

    sim_total = None
    prev_sim_total = None
    recent_sessions = []
    if sessions_available:
        sessions = (
            DSSSession.query.filter(
                DSSSession.created_at >= start_utc,
                DSSSession.created_at < end_utc,
            )
            .order_by(DSSSession.created_at.desc())
            .all()
        )
        sim_total = len(sessions)
        prev_sim_total = DSSSession.query.filter(
            DSSSession.created_at >= prev_start_utc,
            DSSSession.created_at < prev_end_utc,
        ).count()
        for s in sessions[:8]:
            recent_sessions.append({
                "id": s.id,
                "session_code": s.session_code,
                "budget_limit": int(s.budget_limit or 0),
                "total_allocated_cost": int(s.total_allocated_cost or 0),
                "rater_count": int(s.rater_count or 1),
                "status": s.status,
                "created_at": iso_utc(s.created_at),
            })

    po_count = None
    prev_po_count = None
    po_total_cost = None
    dss_pos = []
    if po_available:
        dss_filter = or_(
            TPSPurchaseOrder.notes.ilike("%Auto-generated via DSS%"),
            TPSPurchaseOrder.notes.ilike("%DSS-%"),
        )
        pos = (
            TPSPurchaseOrder.query.filter(
                dss_filter,
                TPSPurchaseOrder.created_at >= start_utc,
                TPSPurchaseOrder.created_at < end_utc,
            )
            .order_by(TPSPurchaseOrder.created_at.desc())
            .all()
        )
        prev_po_count = TPSPurchaseOrder.query.filter(
            dss_filter,
            TPSPurchaseOrder.created_at >= prev_start_utc,
            TPSPurchaseOrder.created_at < prev_end_utc,
        ).count()
        po_count = len(pos)
        po_total_cost = sum(int(p.total_cost or 0) for p in pos)
        for p in pos[:10]:
            dss_pos.append({
                "id": p.id,
                "po_number": p.po_number,
                "product_name": p.product.name if p.product else "-",
                "supplier_name": p.supplier.name if p.supplier else "-",
                "quantity": int(p.quantity or 0),
                "total_cost": int(p.total_cost or 0),
                "status": p.status,
                "created_at": iso_utc(p.created_at),
            })

    criteria_items = []
    active_rater_count = None
    submitted_rater_count = None
    consistency_ratio = None
    applied_at = None
    if criteria_available:
        for c in DSSCriterion.query.order_by(DSSCriterion.weight.desc()).all():
            w = float(c.weight or 0.0)
            criteria_items.append({
                "id": c.id,
                "code": c.code,
                "name": c.name,
                "attribute_type": c.attribute_type,
                "weight": round(w, 4),
                "weight_pct": round(w * 100.0, 1),
            })

    if _table_exists("dss__ahp_active_meta"):
        meta_row = DSSAHPActiveMeta.query.order_by(DSSAHPActiveMeta.id.desc()).first()
        if meta_row:
            active_rater_count = int(meta_row.rater_count or 0)
            consistency_ratio = round(float(meta_row.consistency_ratio), 4) if meta_row.consistency_ratio is not None else None
            applied_at = iso_utc(meta_row.applied_at)

    if _table_exists("dss__ahp_raters"):
        submitted_rater_count = DSSAHPRater.query.filter(DSSAHPRater.status == "submitted").count()
        if active_rater_count is None:
            in_matrix = DSSAHPRater.query.filter(DSSAHPRater.in_active_matrix.is_(True)).count()
            active_rater_count = in_matrix if in_matrix > 0 else submitted_rater_count

    return {
        "available": sessions_available or criteria_available,
        "simulations": {
            "available": sessions_available,
            "total": sim_total,
            "prev_total": prev_sim_total,
            "delta_pct": _calc_delta(sim_total, prev_sim_total),
            "recent": recent_sessions,
        },
        "po_from_dss": {
            "available": po_available,
            "count": po_count,
            "prev_count": prev_po_count,
            "delta_pct": _calc_delta(po_count, prev_po_count),
            "total_cost": po_total_cost,
            "items": dss_pos,
        },
        "criteria": {
            "available": criteria_available,
            "count": len(criteria_items),
            "active_rater_count": active_rater_count,
            "submitted_rater_count": submitted_rater_count,
            "consistency_ratio": consistency_ratio,
            "applied_at": applied_at,
            "items": criteria_items,
        },
    }


def build_es_payload(period_info: dict[str, Any]) -> dict[str, Any]:
    if not _table_exists("es__consultations"):
        return {"available": False, "empty_reason": "Tabel konsultasi Sistem Pakar belum tersedia."}

    start_utc = period_info["start_utc"]
    end_utc = period_info["end_utc"]
    prev_start_utc = period_info["prev_start_utc"]
    prev_end_utc = period_info["prev_end_utc"]

    consults = ESConsultation.query.filter(
        ESConsultation.domain == DOMAIN_TS,
        ESConsultation.created_at >= start_utc,
        ESConsultation.created_at < end_utc,
    ).all()
    prev_total = ESConsultation.query.filter(
        ESConsultation.domain == DOMAIN_TS,
        ESConsultation.created_at >= prev_start_utc,
        ESConsultation.created_at < prev_end_utc,
    ).count()

    concluded = [c for c in consults if c.final_verdict != "INCONCLUSIVE" and (c.confidence_score or 0) > 0]
    prev_concluded_avg = (
        db.session.query(func.avg(ESConsultation.confidence_score))
        .filter(
            ESConsultation.domain == DOMAIN_TS,
            ESConsultation.created_at >= prev_start_utc,
            ESConsultation.created_at < prev_end_utc,
            ESConsultation.final_verdict != "INCONCLUSIVE",
            ESConsultation.confidence_score > 0,
        )
        .scalar()
    )
    prev_avg_cf_pct = round(float(prev_concluded_avg) * 100.0, 1) if prev_concluded_avg is not None else None

    avg_top_cf_pct = None
    if concluded:
        avg_top_cf_pct = round(
            (sum(float(c.confidence_score or 0) for c in concluded) / len(concluded)) * 100.0,
            1,
        )

    conclusion_meta = {}
    if _table_exists("es__conclusions"):
        for con in ESConclusion.query.filter(ESConclusion.domain == DOMAIN_TS).all():
            conclusion_meta[con.code] = {
                "title": con.title,
                "action_type": con.action_type,
            }

    diag_agg: dict[str, dict[str, Any]] = {}
    for c in concluded:
        code = c.final_verdict
        meta = conclusion_meta.get(code, {})
        entry = diag_agg.setdefault(
            code,
            {
                "code": code,
                "title": meta.get("title") or code,
                "action_type": meta.get("action_type") or "-",
                "count": 0,
                "cf_sum": 0.0,
            },
        )
        entry["count"] += 1
        entry["cf_sum"] += float(c.confidence_score or 0)

    concluded_count = len(concluded)
    diag_rows = []
    for item in diag_agg.values():
        cnt = item["count"]
        diag_rows.append({
            "code": item["code"],
            "title": item["title"],
            "action_type": item["action_type"],
            "count": cnt,
            "avg_cf_pct": round((item["cf_sum"] / cnt) * 100.0, 1) if cnt > 0 else None,
            "share_pct": round((cnt / concluded_count) * 100.0, 1) if concluded_count > 0 else 0.0,
        })
    diag_rows.sort(key=lambda r: r["count"], reverse=True)

    # Tren harian konsultasi dalam periode (maks 14 hari terakhir)
    day_buckets: dict[date, dict[str, Any]] = {}
    cursor = period_info["start_date"]
    while cursor <= period_info["end_date"]:
        day_buckets[cursor] = {
            "date": cursor.isoformat(),
            "label": f"{cursor.day:02d}/{cursor.month:02d}",
            "total": 0,
            "terdiagnosis": 0,
        }
        cursor += timedelta(days=1)

    for c in consults:
        d_wib = (c.created_at + WIB_OFFSET).date()
        if d_wib in day_buckets:
            day_buckets[d_wib]["total"] += 1
            if c.final_verdict != "INCONCLUSIVE" and (c.confidence_score or 0) > 0:
                day_buckets[d_wib]["terdiagnosis"] += 1

    active_rules_count = (
        ESRule.query.filter_by(domain=DOMAIN_TS, is_active=True).count()
        if _table_exists("es__rules")
        else None
    )

    return {
        "available": True,
        "consultations": {
            "total": len(consults),
            "concluded": concluded_count,
            "inconclusive": len(consults) - concluded_count,
            "prev_total": prev_total,
            "delta_pct": _calc_delta(len(consults), prev_total),
            "avg_top_cf_pct": avg_top_cf_pct,
            "prev_avg_cf_pct": prev_avg_cf_pct,
            "active_rules_count": active_rules_count,
        },
        "top_diagnosis": diag_rows[0] if diag_rows else None,
        "diagnoses": diag_rows[:10],
        "daily_series": list(day_buckets.values())[-14:],
    }


def build_summary_payload(period_info: dict[str, Any], role: str) -> dict[str, Any]:
    is_finance = _normalize_role(role) == "finance"
    tps = build_tps_payload(period_info)

    rows = [
        {
            "code": "tps",
            "name": "Penjualan (TPS)",
            "submenu": "tps",
            "allowed": True,
            "available": tps.get("available", False),
            "status": "Aktif" if tps.get("available") else "Belum tersedia",
            "status_tone": "success" if tps.get("available") else "muted",
            "metrics": (
                [
                    {
                        "label": "Omset Lunas",
                        "value": tps["summary"]["total_gross_revenue"],
                        "type": "currency",
                        "delta_pct": tps["summary"]["revenue_delta_pct"],
                    },
                    {
                        "label": "Pesanan Lunas",
                        "value": tps["summary"]["total_orders"],
                        "type": "number",
                        "suffix": " order",
                        "delta_pct": tps["summary"]["orders_delta_pct"],
                    },
                ]
                if tps.get("available")
                else []
            ),
            "detail_to": "/manager/po",
            "detail_roles": ["manager", "super_admin"],
        }
    ]

    if is_finance:
        return {
            "finance_restricted": True,
            "rows": rows,
            "kpis": {
                "omset": tps["summary"]["total_gross_revenue"] if tps.get("available") else None,
                "omset_delta_pct": tps["summary"]["revenue_delta_pct"] if tps.get("available") else None,
                "laba_kotor": tps["summary"]["total_net_revenue"] if tps.get("available") else None,
                "margin_pct": tps["summary"]["gross_margin_pct"] if tps.get("available") else None,
                "pesanan": tps["summary"]["total_orders"] if tps.get("available") else None,
                "unit_terjual": tps["summary"]["total_units_sold"] if tps.get("available") else None,
            },
            "channel_chart": tps.get("channel_breakdown", []),
            "branch_chart": (tps.get("branch_breakdown") or [])[:6],
        }

    oas = build_oas_payload(period_info)
    kms = build_kms_payload(period_info)
    dss = build_dss_payload(period_info)
    es = build_es_payload(period_info)

    rows.extend([
        {
            "code": "oas",
            "name": "Operasional (OAS)",
            "submenu": "oas",
            "allowed": True,
            "available": bool(oas["staff"]["available"] or oas["tickets"]["available"]),
            "status": (
                f"{oas['tickets']['open_count']} tiket buka"
                if oas["tickets"].get("available")
                else "Sebagian data kosong"
            ),
            "status_tone": (
                "warning"
                if oas["tickets"].get("available") and oas["tickets"]["open_count"] > 0
                else "info"
            ),
            "metrics": [
                {
                    "label": "Staf Aktif",
                    "value": oas["staff"]["total_active"],
                    "type": "number",
                    "suffix": " staf",
                },
                {
                    "label": "Tiket Terbuka",
                    "value": oas["tickets"]["open_count"] if oas["tickets"].get("available") else None,
                    "type": "number",
                    "suffix": " tiket",
                },
            ],
            "detail_to": "/store/tickets",
            "detail_roles": ["manager", "super_admin", "store_staff"],
        },
        {
            "code": "kms",
            "name": "Pengetahuan (KMS)",
            "submenu": "kms",
            "allowed": True,
            "available": kms.get("available", False),
            "status": (
                f"Kepatuhan {kms['compliance']['compliance_pct']}%"
                if kms.get("available") and kms["compliance"].get("compliance_pct") is not None
                else "Aktif"
            ),
            "status_tone": "success" if kms.get("available") else "muted",
            "metrics": (
                [
                    {
                        "label": "Konten Terbit",
                        "value": kms["published"]["total"],
                        "type": "number",
                        "suffix": " konten",
                    },
                    {
                        "label": "Kepatuhan SOP",
                        "value": kms["compliance"].get("compliance_pct"),
                        "type": "percent",
                    },
                ]
                if kms.get("available")
                else []
            ),
            "detail_to": "/admin/kms",
            "detail_roles": ["manager", "super_admin"],
        },
        {
            "code": "dss",
            "name": "Keputusan (DSS)",
            "submenu": "dss",
            "allowed": True,
            "available": dss.get("available", False),
            "status": (
                f"{dss['criteria']['active_rater_count']} penilai AHP"
                if dss["criteria"].get("active_rater_count") is not None
                else "Aktif"
            ),
            "status_tone": "info" if dss.get("available") else "muted",
            "metrics": [
                {
                    "label": "Simulasi DSS",
                    "value": dss["simulations"]["total"],
                    "type": "number",
                    "suffix": " sesi",
                    "delta_pct": dss["simulations"]["delta_pct"],
                },
                {
                    "label": "PO dari DSS",
                    "value": dss["po_from_dss"]["count"],
                    "type": "number",
                    "suffix": " PO",
                    "delta_pct": dss["po_from_dss"]["delta_pct"],
                },
            ],
            "detail_to": "/manager/dss",
            "detail_roles": ["manager", "super_admin"],
        },
        {
            "code": "es",
            "name": "Pakar (ES)",
            "submenu": "es",
            "allowed": True,
            "available": es.get("available", False),
            "status": (
                f"CF {es['consultations']['avg_top_cf_pct']}%"
                if es.get("available") and es["consultations"].get("avg_top_cf_pct") is not None
                else ("Aktif" if es.get("available") else "Belum tersedia")
            ),
            "status_tone": "primary" if es.get("available") else "muted",
            "metrics": (
                [
                    {
                        "label": "Konsultasi",
                        "value": es["consultations"]["total"],
                        "type": "number",
                        "suffix": " sesi",
                        "delta_pct": es["consultations"]["delta_pct"],
                    },
                    {
                        "label": "Rata-rata CF",
                        "value": es["consultations"]["avg_top_cf_pct"],
                        "type": "percent",
                    },
                ]
                if es.get("available")
                else []
            ),
            "detail_to": "/admin/es-rules",
            "detail_roles": ["super_admin"],
        },
    ])

    activity_chart = [
        {"subsistem": "TPS (Order)", "periode_ini": tps["summary"]["total_orders"] if tps.get("available") else 0},
        {"subsistem": "OAS (Tiket Masuk)", "periode_ini": oas["tickets"]["incoming"] if oas["tickets"].get("available") else 0},
        {"subsistem": "KMS (Konten Terbit)", "periode_ini": kms["published"]["total"] if kms.get("available") else 0},
        {"subsistem": "DSS (Simulasi)", "periode_ini": dss["simulations"]["total"] or 0},
        {"subsistem": "ES (Konsultasi)", "periode_ini": es["consultations"]["total"] if es.get("available") else 0},
    ]

    return {
        "finance_restricted": False,
        "rows": rows,
        "kpis": {
            "omset": tps["summary"]["total_gross_revenue"] if tps.get("available") else None,
            "omset_delta_pct": tps["summary"]["revenue_delta_pct"] if tps.get("available") else None,
            "tiket_terbuka": oas["tickets"]["open_count"] if oas["tickets"].get("available") else None,
            "kepatuhan_sop_pct": kms["compliance"].get("compliance_pct") if kms.get("available") else None,
            "simulasi_dss": dss["simulations"]["total"],
            "konsultasi_es": es["consultations"]["total"] if es.get("available") else None,
        },
        "channel_chart": tps.get("channel_breakdown", []),
        "activity_chart": activity_chart,
    }


def get_cross_subsystem_report(subsystem: str, period_key: str | None, user_role: str) -> dict[str, Any]:
    norm_sub = (subsystem or "").strip().lower()
    if norm_sub == "ringkasan":
        norm_sub = "summary"

    period_info = resolve_period(period_key)

    if norm_sub == "summary":
        payload = build_summary_payload(period_info, user_role)
    elif norm_sub == "tps":
        payload = build_tps_payload(period_info)
    elif norm_sub == "oas":
        payload = build_oas_payload(period_info)
    elif norm_sub == "kms":
        payload = build_kms_payload(period_info)
    elif norm_sub == "dss":
        payload = build_dss_payload(period_info)
    elif norm_sub == "es":
        payload = build_es_payload(period_info)
    else:
        raise ValueError(f"Subsistem tidak dikenal: {subsystem}")

    return {
        "subsystem": norm_sub,
        "period": {
            "key": period_info["key"],
            "label": period_info["label"],
            "prev_label": period_info["prev_label"],
            "start_date": period_info["start_date"].isoformat(),
            "end_date": period_info["end_date"].isoformat(),
            "month_str": period_info["month_str"],
        },
        "data": payload,
    }
