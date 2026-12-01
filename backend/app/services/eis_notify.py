"""
Pengiriman notifikasi alert EIS (Tahap 2 §B.1).

Untuk setiap alert `open` yang belum pernah dikirim (`notified_at IS NULL`):
- channel `in_app`   -> notifikasi lonceng untuk semua staf aktif ber-role `executive`
                        (oas__notifications, lewat notifications.notify_role)
- channel `whatsapp` -> antrean oas__notification_outbox template `eis_alert` untuk tiap executive
                        aktif yang punya nomor telepon (lewat outbox_service.enqueue_notification)
Lalu `notified_at` diisi di database EIS.

EIS hanya MEMBACA overtone_store kecuali tabel notifikasi & outbox di atas.
"""

import logging
import os
from datetime import datetime

from sqlalchemy import text

from ..models.eis_models import EisAlert
from .eis_etl import eis_engine

log = logging.getLogger(__name__)

SEVERITY_LABELS = {"critical": "Kritis", "warning": "Peringatan", "info": "Info"}
DEFAULT_CHANNELS = ["in_app"]


def frontend_url(path):
    base = os.environ.get("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{base}{path}"


def dispatch_pending(limit=200):
    """Kirim alert yang belum dinotifikasi. Return jumlah alert yang terkirim."""
    from ..models.models import OASStaff
    from ..notifications import notify_role
    from .outbox_service import enqueue_notification

    with eis_engine().connect() as conn:
        pending = conn.execute(text(
            "SELECT a.id, a.alert_code, a.severity, a.scope_label, a.message, a.period_start, "
            "       r.rule_name, r.notify_channels "
            "FROM eis_alerts a JOIN eis_alert_rules r ON r.id = a.rule_id "
            "WHERE a.status = 'open' AND a.notified_at IS NULL "
            "ORDER BY FIELD(a.severity, 'critical', 'warning', 'info'), a.detected_at "
            "LIMIT :n"), {"n": limit}).mappings().all()
    if not pending:
        return 0

    executives_with_phone = [
        s for s in OASStaff.query.filter_by(role="executive", is_active=True).all() if (s.phone or "").strip()
    ]

    sent_ids = []
    for a in pending:
        channels = a["notify_channels"] or DEFAULT_CHANNELS
        if isinstance(channels, str):  # kolom JSON MariaDB bisa terbaca sebagai string
            import json
            try:
                channels = json.loads(channels)
            except ValueError:
                channels = DEFAULT_CHANNELS
        severity_label = SEVERITY_LABELS.get(a["severity"], a["severity"])
        link = f"/executive/alerts?focus={a['alert_code']}"
        try:
            if "in_app" in channels:
                notify_role(
                    "executive",
                    type="eis_alert",
                    title=f"EIS · {severity_label}: {a['rule_name']}",
                    body=a["message"],
                    link=link,
                    dedupe_key=a["alert_code"],
                )
            if "whatsapp" in channels:
                payload = {
                    "alert_code": a["alert_code"],
                    "severity": severity_label,
                    "rule_name": a["rule_name"],
                    "scope_label": a["scope_label"],
                    "message": a["message"],
                    "period": a["period_start"].strftime("%Y-%m") if a["period_start"] else "-",
                    "link": frontend_url(link),
                }
                for staff in executives_with_phone:
                    enqueue_notification("whatsapp", staff.phone.strip(), "eis_alert", payload)
            sent_ids.append(a["id"])
        except Exception:  # noqa: BLE001 - satu alert gagal tidak menghentikan yang lain
            log.exception("[EIS] Gagal mengirim notifikasi alert %s", a["alert_code"])

    if sent_ids:
        table = EisAlert.__table__
        with eis_engine().begin() as conn:
            conn.execute(table.update().where(table.c.id.in_(sent_ids)).values(notified_at=datetime.now()))
    return len(sent_ids)
