"""
Exception Reporting / Early Warning EIS (Fitur 3).

Membaca aturan di eis_alert_rules, membandingkannya dengan eis_kpi_actuals (dan snapshot PO),
lalu menulis pengecualian yang terdeteksi ke eis_alerts beserta `drilldown_ref`.

Pencegahan duplikat:
1. Alert yang belum `resolved` untuk (rule, scope, periode) yang sama tidak dibuat lagi.
2. Alert yang sama (rule + scope) tidak dibuat ulang selama `cooldown_hours`.

Pengiriman notifikasi (in-app / WhatsApp) dan penjadwalan adalah bagian Tahap 2;
`notified_at` dibiarkan kosong di sini.
"""

import operator
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import text

from ..extensions import db
from ..models.eis_models import EisAlert, EisAlertRule, EisDimBranch, EisDimKpi
from .eis_etl import eis_engine, etl_run, to_date_key
from .eis_kpi import period_progress, shift_period

OPERATORS = {"<": operator.lt, "<=": operator.le, ">": operator.gt, ">=": operator.ge}
MIN_DAYS_FOR_PTD_ALERTS = 7

# (kode, nama, kpi, metrik, operator, ambang, scope, periode, severity, channel, cooldown, template)
ALERT_RULE_SEEDS = [
    ("ALR-REV-BRANCH-RED", "Omset cabang jauh di bawah target", "REVENUE", "achievement_pct", "<", 70,
     "branch", "monthly", "critical", ["in_app", "whatsapp"], 24,
     "Capaian {kpi_name} {scope_label} ({period}) baru {value}% dari target (batas {threshold}%)"),
    ("ALR-REV-COMPANY-YELLOW", "Omset perusahaan di bawah target", "REVENUE", "achievement_pct", "<", 85,
     "company", "monthly", "warning", ["in_app"], 24,
     "Capaian {kpi_name} {scope_label} ({period}) baru {value}% dari target (batas {threshold}%)"),
    ("ALR-MARGIN-DROP", "Margin kotor turun tajam", "GROSS_MARGIN", "change_pct", "<", -5,
     "company,branch", "monthly", "warning", ["in_app"], 24,
     "{kpi_name} {scope_label} ({period}) berubah {value}% dibanding periode sebelumnya (batas {threshold}%)"),
    ("ALR-MARGIN-FLOOR", "Margin kategori di bawah batas minimum", "GROSS_MARGIN", "actual_value", "<", 15,
     "category", "monthly", "critical", ["in_app", "whatsapp"], 24,
     "{kpi_name} kategori {scope_label} ({period}) hanya {value} (batas minimum {threshold})"),
    ("ALR-RMA-SPIKE", "Lonjakan rasio klaim retur", "RMA_RATE", "actual_value", ">", 3,
     "category", "monthly", "warning", ["in_app"], 24,
     "{kpi_name} kategori {scope_label} ({period}) mencapai {value} (batas {threshold})"),
    ("ALR-DEADSTOCK-HIGH", "Nilai modal deadstock tinggi", "DEADSTOCK_VALUE", "actual_value", ">", 500000000,
     "company", "monthly", "warning", ["in_app"], 24,
     "{kpi_name} {scope_label} ({period}) mencapai {value} (batas {threshold})"),
    ("ALR-PO-OVERDUE", "PO pengadaan terlambat", None, "po_overdue_count", ">", 0,
     "supplier", "daily", "info", ["in_app"], 24,
     "{scope_label} memiliki {value} PO terlambat (batas {threshold})"),
]


def seed_alert_rules():
    """Tambahkan aturan awal yang belum ada. Aturan yang sudah ada (mungkin sudah diubah owner) tidak ditimpa."""
    existing = {r.rule_code for r in EisAlertRule.query.all()}
    added = 0
    for code, name, kpi, metric, op, threshold, scope, period, severity, channels, cooldown, template in ALERT_RULE_SEEDS:
        if code in existing:
            continue
        db.session.add(EisAlertRule(
            rule_code=code, rule_name=name, kpi_code=kpi, metric=metric, operator=op,
            threshold_value=Decimal(str(threshold)), scope_level=scope, period_type=period,
            severity=severity, notify_channels=channels, cooldown_hours=cooldown,
            message_template=template, is_active=True,
        ))
        added += 1
    db.session.commit()
    return added


def _format_value(rule, kpi, value):
    """Format angka untuk teks pesan: metrik persentase tanpa tanda % (template menambahkannya)."""
    v = float(value)
    if rule.metric in ("achievement_pct", "change_pct"):
        return f"{v:.1f}"
    unit = kpi.unit if kpi else "COUNT"
    if unit == "IDR":
        return "Rp " + f"{v:,.0f}".replace(",", ".")
    if unit == "PCT":
        return f"{v:.1f}%"
    return f"{v:,.0f}".replace(",", ".") if float(v).is_integer() else f"{v:.2f}"


def _format_threshold(rule, kpi):
    t = float(rule.threshold_value)
    if rule.metric in ("achievement_pct", "change_pct"):
        return f"{t:g}"
    unit = kpi.unit if kpi else "COUNT"
    if unit == "IDR":
        return "Rp " + f"{t:,.0f}".replace(",", ".")
    if unit == "PCT":
        return f"{t:g}%"
    return f"{t:g}"


def _next_alert_seq(day):
    prefix = f"EIS-ALT-{day:%Y%m%d}-"
    return db.session.query(EisAlert).filter(EisAlert.alert_code.like(prefix + "%")).count() + 1


def _candidates_for_rule(rule, month_start, today, branch_names, kpi):
    """Hasilkan kandidat alert (dict) untuk satu aturan."""
    cmp = OPERATORS[rule.operator]
    threshold = float(rule.threshold_value)
    levels = [s.strip() for s in rule.scope_level.split(",") if s.strip()]
    out = []
    period_label = month_start.strftime("%Y-%m")

    if rule.metric == "po_overdue_count":
        with eis_engine().connect() as conn:
            d = conn.execute(text("SELECT MAX(date_key) FROM eis_fact_purchase_snapshot WHERE date_key <= :t"),
                             {"t": to_date_key(today)}).scalar()
            rows = conn.execute(text(
                "SELECT source_supplier_id, supplier_name, po_overdue_count FROM eis_fact_purchase_snapshot "
                "WHERE date_key = :d"), {"d": d}).all() if d else []
        for supplier_id, supplier_name, overdue in rows:
            if cmp(float(overdue), threshold):
                out.append({
                    "scope_level": "supplier", "scope_key": str(supplier_id), "scope_label": supplier_name,
                    "value": float(overdue), "period_start": None,
                    "drilldown_ref": {"level": "supplier", "supplier_id": supplier_id, "metric": "PO_OVERDUE"},
                })
        return out

    if rule.period_type != "monthly" or not rule.kpi_code:
        return out  # KPI hanya dihitung bulanan di Tahap 1

    is_ptd, elapsed, _ = period_progress("monthly", month_start, today)
    if is_ptd and elapsed < MIN_DAYS_FOR_PTD_ALERTS and rule.metric == "achievement_pct":
        return out

    with eis_engine().connect() as conn:
        rows = conn.execute(text(
            "SELECT branch_key, category, achievement_pct, change_pct, actual_value FROM eis_kpi_actuals "
            "WHERE kpi_code = :k AND period_type = 'monthly' AND period_start = :p"),
            {"k": rule.kpi_code, "p": month_start}).all()

    for branch_key, category, achievement, change, actual in rows:
        if branch_key is None and category is None:
            level = "company"
        elif branch_key is not None and category is None:
            level = "branch"
        elif branch_key is None and category is not None:
            level = "category"
        else:
            continue
        if level not in levels:
            continue
        value = {"achievement_pct": achievement, "change_pct": change, "actual_value": actual}[rule.metric]
        if value is None or not cmp(float(value), threshold):
            continue
        ref = {"level": level, "kpi": rule.kpi_code, "period": period_label}
        if level == "company":
            scope_key, label = "ALL", "Seluruh perusahaan"
        elif level == "branch":
            scope_key, label = str(branch_key), branch_names.get(branch_key, f"Cabang {branch_key}")
            ref["branch_key"] = branch_key
        else:
            scope_key, label = category, category
            ref["category"] = category
        out.append({"scope_level": level, "scope_key": scope_key, "scope_label": label,
                    "value": float(value), "period_start": month_start, "drilldown_ref": ref})
    return out


def scan(today=None, triggered_by="manual"):
    """Pindai semua aturan aktif. Return list alert baru (dict ringkas)."""
    today = today or date.today()
    month_start = today.replace(day=1)
    now = datetime.now()
    db.session.commit()  # akhiri transaksi ORM lama agar aktual KPI terbaru terbaca
    db.session.expire_all()
    rules = EisAlertRule.query.filter_by(is_active=True).order_by(EisAlertRule.id).all()
    kpis = {k.kpi_code: k for k in EisDimKpi.query.all()}
    branch_names = {b.branch_key: b.branch_name for b in EisDimBranch.query.all()}

    _, elapsed_cur, _ = period_progress("monthly", month_start, today)
    prev_month = shift_period("monthly", month_start, -1)

    created, candidates_total = [], 0
    with etl_run("alert_scan", triggered_by, month_start, today) as run:
        seq = _next_alert_seq(today)
        for rule in rules:
            kpi = kpis.get(rule.kpi_code) if rule.kpi_code else None
            if rule.metric == "po_overdue_count":
                months = [month_start]
            elif elapsed_cur < MIN_DAYS_FOR_PTD_ALERTS and rule.metric == "achievement_pct":
                months = [prev_month]
            else:
                months = [month_start] if elapsed_cur > 0 else [month_start, prev_month]
            cands = [c for m in months for c in _candidates_for_rule(rule, m, today, branch_names, kpi)]
            for cand in cands:
                candidates_total += 1
                base = db.session.query(EisAlert).filter(
                    EisAlert.rule_id == rule.id, EisAlert.scope_key == cand["scope_key"],
                    EisAlert.scope_level == cand["scope_level"],
                )
                # 1) alert yang belum selesai untuk periode yang sama
                open_q = base.filter(EisAlert.status != "resolved")
                if cand["period_start"] is None:
                    open_q = open_q.filter(EisAlert.period_start.is_(None))
                else:
                    open_q = open_q.filter(EisAlert.period_start == cand["period_start"])
                if open_q.first() is not None:
                    continue
                # 2) cooldown
                if base.filter(EisAlert.detected_at >= now - timedelta(hours=rule.cooldown_hours)).first() is not None:
                    continue

                message = rule.message_template.format(
                    kpi_name=kpi.kpi_name if kpi else rule.rule_name,
                    scope_label=cand["scope_label"],
                    value=_format_value(rule, kpi, cand["value"]),
                    threshold=_format_threshold(rule, kpi),
                    period=(cand["period_start"] or month_start).strftime("%Y-%m"),
                )[:500]
                alert = EisAlert(
                    alert_code=f"EIS-ALT-{today:%Y%m%d}-{seq:04d}",
                    rule_id=rule.id, severity=rule.severity, scope_level=cand["scope_level"],
                    scope_key=cand["scope_key"], scope_label=cand["scope_label"][:150],
                    kpi_code=rule.kpi_code, period_start=cand["period_start"],
                    metric_value=Decimal(str(round(cand["value"], 2))), threshold_value=rule.threshold_value,
                    message=message, drilldown_ref=cand["drilldown_ref"], status="open", detected_at=now,
                )
                db.session.add(alert)
                seq += 1
                created.append({
                    "alert_code": alert.alert_code, "severity": alert.severity,
                    "scope_label": alert.scope_label, "message": message, "rule_code": rule.rule_code,
                })
        db.session.commit()
        run["extracted"], run["loaded"] = candidates_total, len(created)
    return created
