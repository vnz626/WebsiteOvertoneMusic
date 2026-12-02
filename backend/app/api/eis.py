"""
API EIS (Executive Information System) — prefix /api/eis.

Fitur:
  1. KPI Scorecard vs Target  -> /overview, /kpi/<code>/trend, /targets
  2. Drill-down bertingkat    -> /drilldown (company > branch > category > brand > product)
  3. Exception reporting      -> /alerts, /alert-rules
  Pendukung                   -> /meta, /etl/run, /etl/runs

Aturan:
- Semua endpoint hanya untuk role executive & super_admin.
- Status, capaian, prorata, dan change_pct TIDAK dihitung ulang di sini: dibaca dari eis_kpi_actuals
  (hasil services/eis_kpi.py). Drill-down hanya menjumlahkan tabel fakta; rasio dihitung setelah SUM.
- Query berupa agregat SQL dengan parameter ter-bind; kolom GROUP BY dipilih dari whitelist.
- EIS hanya MEMBACA overtone_store; penulisan hanya ke focalpoint_eis, notifikasi/outbox, dan audit log.
"""

import re
import time
from datetime import date, datetime, timedelta
from decimal import Decimal
from urllib.parse import urlencode

from flask import Blueprint, jsonify, request
from sqlalchemy import bindparam, text

from ..audit import log_action
from ..models.eis_models import EisAlert, EisAlertRule, EisKpiTarget
from ..security import ROLE_EXECUTIVE, ROLE_SUPER_ADMIN, current_user, roles_required
from ..serializers import iso_utc
from ..services import eis_alerts, eis_etl, eis_kpi, eis_notify
from ..services.eis_etl import eis_engine, to_date_key
from ..services.eis_kpi import ACCUMULATIVE_KPIS, period_bounds, period_progress, shift_period

eis_bp = Blueprint("eis", __name__)

EIS_ROLES = (ROLE_EXECUTIVE, ROLE_SUPER_ADMIN)
PERIOD_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
COMPANY_LABEL = "Seluruh perusahaan"

DRILL_LEVELS = ("company", "branch", "category", "brand", "product")
DRILL_METRICS = ("REVENUE", "GROSS_PROFIT", "GROSS_MARGIN", "ORDERS", "UNITS_SOLD", "AOV", "RMA_RATE", "DEADSTOCK_VALUE")
ADDITIVE_METRICS = ("REVENUE", "GROSS_PROFIT", "ORDERS", "UNITS_SOLD", "DEADSTOCK_VALUE")

# Whitelist kolom per level: (ekspresi GROUP BY, ekspresi label). Tidak pernah diambil dari input.
LEVEL_SQL = {
    "company": (None, None),
    "branch": ("f.branch_key", "MAX(b.branch_name)"),
    "category": ("p.category", "p.category"),
    "brand": ("p.brand_name", "p.brand_name"),
    # nama produk + varian; bila nama varian sudah memuat nama produk, jangan diulang
    "product": ("p.product_key",
                "MAX(CASE WHEN p.variant_name IS NULL THEN p.product_name "
                "WHEN LOCATE(p.product_name, p.variant_name) = 1 THEN p.variant_name "
                "ELSE CONCAT(p.product_name, ' — ', p.variant_name) END)"),
}
# Filter dari level di atasnya: nama parameter -> (level asal, kondisi SQL)
LEVEL_FILTERS = {
    "branch_key": ("branch", "f.branch_key = :bk"),
    "category": ("category", "p.category = :cat"),
    "brand": ("brand", "p.brand_name = :brand"),
}
LOCK_MESSAGE = "Target periode yang sudah ditutup tidak dapat diubah"
SEVERITY_ORDER = "FIELD(a.severity, 'critical', 'warning', 'info')"


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


@eis_bp.errorhandler(ApiError)
def _api_error(err):
    return jsonify({"message": err.message}), err.status


# ============================================================================
# UTILITAS
# ============================================================================

def _num(v):
    if v is None:
        return None
    if isinstance(v, Decimal):
        f = float(v)
        return int(f) if f.is_integer() else f
    return v


def _ym(d):
    return d.strftime("%Y-%m")


def _month_start(period_str):
    if not period_str or not PERIOD_RE.match(period_str):
        raise ApiError(400, "Format periode harus YYYY-MM")
    y, m = period_str.split("-")
    return date(int(y), int(m), 1)


def _conn():
    return eis_engine().connect()


def _default_period(conn):
    """
    Bulan berjalan; bila belum punya baris eis_kpi_actuals ATAU belum punya satu hari lengkap pun
    (tanggal 1: data baru lengkap s/d kemarin), pakai periode terakhir yang memiliki data.
    """
    today = date.today()
    current = today.replace(day=1)
    has_current = conn.execute(text(
        "SELECT 1 FROM eis_kpi_actuals WHERE period_type='monthly' AND period_start=:p LIMIT 1"),
        {"p": current}).first()
    if has_current and period_progress("monthly", current, today)[1] > 0:
        return current
    latest = conn.execute(text(
        "SELECT MAX(period_start) FROM eis_kpi_actuals WHERE period_type='monthly' AND period_start < :p"),
        {"p": current}).scalar()
    return latest or current


def _resolve_period(conn):
    raw = request.args.get("period")
    return _month_start(raw) if raw else _default_period(conn)


def _has_synthetic(conn, start, end):
    return bool(conn.execute(text(
        "SELECT EXISTS(SELECT 1 FROM eis_fact_sales_daily WHERE is_synthetic = 1 "
        "AND date_key BETWEEN :a AND :b)"), {"a": to_date_key(start), "b": to_date_key(end)}).scalar())


def _kpi_catalog(conn, active_only=True):
    sql = "SELECT * FROM eis_dim_kpi" + (" WHERE is_active = 1" if active_only else "") + " ORDER BY display_order"
    return {r["kpi_code"]: dict(r) for r in conn.execute(text(sql)).mappings()}


def _kpi_meta(k):
    return {
        "kpi_code": k["kpi_code"], "kpi_name": k["kpi_name"], "unit": k["unit"], "direction": k["direction"],
        "perspective": k["perspective"], "description": k["description"], "formula": k["formula"],
        "supports_branch": bool(k["supports_branch"]), "supports_category": bool(k["supports_category"]),
        "display_order": k["display_order"],
    }


def _is_good_change(direction, change):
    if change is None:
        return None
    return change > 0 if direction == "higher_better" else change < 0


def _staff_names(ids):
    """Nama staf dari database utama dalam satu query IN (...)."""
    ids = sorted({i for i in ids if i})
    if not ids:
        return {}
    from ..models.models import OASStaff
    return {s.id: s.name for s in OASStaff.query.filter(OASStaff.id.in_(ids)).all()}


def _actor_id():
    user = current_user()
    return user.id if user else None


def _last_etl(conn):
    r = conn.execute(text(
        "SELECT run_code, job_name, status, started_at, finished_at FROM eis_etl_runs "
        "WHERE job_name IN ('full_load', 'incremental') ORDER BY id DESC LIMIT 1")).mappings().first()
    if not r:
        return None
    return {
        "run_code": r["run_code"], "job_name": r["job_name"], "status": r["status"],
        "started_at": iso_utc(r["started_at"]),
        "finished_at": iso_utc(r["finished_at"]),
    }


# ============================================================================
# ALERT: format & URL drill-down
# ============================================================================

def _drilldown_url(ref, kpi_code, period_start):
    if not isinstance(ref, dict):
        return None
    metric = ref.get("kpi") or kpi_code
    if metric not in DRILL_METRICS:
        return None
    period = ref.get("period") or (_ym(period_start) if period_start else None)
    params = {"metric": metric}
    if period:
        params["period"] = period
    level = ref.get("level")
    if level == "company":
        params["level"] = "branch"
    elif level == "branch" and ref.get("branch_key") is not None:
        params.update({"level": "category", "branch_key": ref["branch_key"]})
    elif level == "category" and ref.get("category"):
        params.update({"level": "brand", "category": ref["category"]})
    else:
        return None
    return "/executive/drilldown?" + urlencode(params)


_ALERT_SELECT = (
    "SELECT a.*, r.rule_code, r.rule_name, r.metric AS rule_metric, k.unit AS kpi_unit "
    "FROM eis_alerts a JOIN eis_alert_rules r ON r.id = a.rule_id "
    "LEFT JOIN eis_dim_kpi k ON k.kpi_code = a.kpi_code "
)


def _alert_rows_to_json(rows):
    rows = [dict(r) for r in rows]
    names = _staff_names(r["acknowledged_by_staff_id"] for r in rows)
    out = []
    for r in rows:
        ref = r.get("drilldown_ref")
        if isinstance(ref, str):
            import json
            try:
                ref = json.loads(ref)
            except ValueError:
                ref = None
        out.append({
            "id": r["id"], "alert_code": r["alert_code"], "severity": r["severity"], "status": r["status"],
            "rule_code": r["rule_code"], "rule_name": r["rule_name"],
            "scope_level": r["scope_level"], "scope_label": r["scope_label"], "kpi_code": r["kpi_code"],
            # tambahan di luar kontrak: dipakai UI untuk memformat nilai & ambang
            "metric": r["rule_metric"], "unit": r["kpi_unit"],
            "period": _ym(r["period_start"]) if r["period_start"] else None,
            "metric_value": _num(r["metric_value"]), "threshold_value": _num(r["threshold_value"]),
            "message": r["message"],
            "detected_at": iso_utc(r["detected_at"]),
            "acknowledged_by_name": names.get(r["acknowledged_by_staff_id"]),
            "acknowledged_at": iso_utc(r["acknowledged_at"]),
            "resolved_at": iso_utc(r["resolved_at"]),
            "notified_at": iso_utc(r["notified_at"]),
            "drilldown_url": _drilldown_url(ref, r["kpi_code"], r["period_start"]),
        })
    return out


# ============================================================================
# GET /meta
# ============================================================================

@eis_bp.get("/meta")
@roles_required(*EIS_ROLES)
def meta():
    with _conn() as conn:
        kpis = [_kpi_meta(k) for k in _kpi_catalog(conn).values()]
        branches = [dict(r) for r in conn.execute(text(
            "SELECT branch_key, branch_code, branch_name, city, branch_type FROM eis_dim_branch "
            "WHERE is_active = 1 AND branch_type <> 'warehouse' "
            "ORDER BY branch_type = 'online', branch_key")).mappings()]
        categories = [r[0] for r in conn.execute(text(
            "SELECT DISTINCT category FROM eis_dim_product ORDER BY category"))]
        brands = [r[0] for r in conn.execute(text(
            "SELECT DISTINCT brand_name FROM eis_dim_product ORDER BY brand_name"))]
        periods = [_ym(r[0]) for r in conn.execute(text(
            "SELECT DISTINCT period_start FROM eis_kpi_actuals WHERE period_type='monthly' "
            "ORDER BY period_start DESC"))]
        default_period = _ym(_default_period(conn))
    return jsonify({
        "kpis": kpis, "branches": branches, "categories": categories, "brands": brands,
        "periods": periods, "default_period": default_period,
        "drilldown_metrics": list(DRILL_METRICS),
        "today": date.today().isoformat(),
    })


# ============================================================================
# GET /overview  (Fitur 1 + ringkasan Fitur 3)
# ============================================================================

@eis_bp.get("/overview")
@roles_required(*EIS_ROLES)
def overview():
    with _conn() as conn:
        p_start = _resolve_period(conn)
        _, p_end = period_bounds("monthly", p_start)
        is_ptd, elapsed, total = period_progress("monthly", p_start)
        rows = conn.execute(text(
            "SELECT a.*, k.kpi_name, k.unit, k.direction, k.description, k.formula, k.display_order "
            "FROM eis_kpi_actuals a JOIN eis_dim_kpi k ON k.kpi_code = a.kpi_code AND k.is_active = 1 "
            "WHERE a.period_type = 'monthly' AND a.period_start = :p "
            "AND a.branch_key IS NULL AND a.category IS NULL ORDER BY k.display_order"),
            {"p": p_start}).mappings().all()

        kpis = []
        for r in rows:
            target = _num(r["target_value"])
            accumulative = r["kpi_code"] in ACCUMULATIVE_KPIS
            change = _num(r["change_pct"])
            kpis.append({
                "kpi_code": r["kpi_code"], "kpi_name": r["kpi_name"], "unit": r["unit"],
                "direction": r["direction"], "description": r["description"], "formula": r["formula"],
                "actual": _num(r["actual_value"]), "target": target,
                # hanya untuk tampilan; status tetap dari eis_kpi_actuals
                "target_prorated": (round(target * elapsed / total, 2)
                                    if (target is not None and is_ptd and accumulative) else None),
                "achievement_pct": _num(r["achievement_pct"]), "status": r["status"],
                "prev_value": _num(r["prev_period_value"]), "change_pct": change,
                "change_basis": "like_for_like" if (is_ptd and accumulative) else "full_period",
                "is_good_change": _is_good_change(r["direction"], change),
                "is_period_to_date": bool(r["is_period_to_date"]),
            })

        counts = {"critical": 0, "warning": 0, "info": 0}
        for sev, n in conn.execute(text(
                "SELECT severity, COUNT(*) FROM eis_alerts WHERE status = 'open' GROUP BY severity")):
            counts[sev] = int(n)
        top = conn.execute(text(_ALERT_SELECT + "WHERE a.status = 'open' "
                                f"ORDER BY {SEVERITY_ORDER}, a.detected_at DESC LIMIT 5")).mappings().all()
        rec_row = conn.execute(text(
            "SELECT "
            "COALESCE(SUM(CASE WHEN is_synthetic = 0 THEN gross_revenue ELSE 0 END), 0) AS real_revenue, "
            "COALESCE(SUM(CASE WHEN is_synthetic = 1 THEN gross_revenue ELSE 0 END), 0) AS synthetic_revenue, "
            "COALESCE(SUM(gross_revenue), 0) AS total_revenue "
            "FROM eis_fact_sales_daily WHERE date_key BETWEEN :a AND :b"),
            {"a": to_date_key(p_start), "b": to_date_key(p_end)}).mappings().first()
        payload = {
            "period": _ym(p_start), "period_start": p_start.isoformat(), "period_end": p_end.isoformat(),
            "is_period_to_date": is_ptd, "days_elapsed": elapsed, "days_total": total,
            "kpis": kpis,
            "alerts": {"open": counts, "top": _alert_rows_to_json(top)},
            "reconciliation": {
                "real_revenue": _num(rec_row["real_revenue"]) if rec_row else 0,
                "synthetic_revenue": _num(rec_row["synthetic_revenue"]) if rec_row else 0,
                "total_revenue": _num(rec_row["total_revenue"]) if rec_row else 0,
            },
            "has_synthetic": _has_synthetic(conn, p_start, p_end),
            "last_etl": _last_etl(conn),
        }
    return jsonify(payload)


# ============================================================================
# GET /kpi/<kpi_code>/trend
# ============================================================================

def _scope_params(kpi, conn):
    """Validasi branch_key/category terhadap kemampuan KPI. Return (branch_key, category, label)."""
    bk_raw, cat = request.args.get("branch_key"), request.args.get("category") or None
    bk = None
    if bk_raw not in (None, ""):
        if not kpi["supports_branch"]:
            raise ApiError(400, f"KPI {kpi['kpi_code']} tidak mendukung rincian per cabang")
        try:
            bk = int(bk_raw)
        except ValueError:
            raise ApiError(400, "branch_key harus berupa angka")
    if cat and not kpi["supports_category"]:
        raise ApiError(400, f"KPI {kpi['kpi_code']} tidak mendukung rincian per kategori")
    if bk is not None and cat:
        raise ApiError(400, "Pilih salah satu: branch_key atau category")
    label = COMPANY_LABEL
    if bk is not None:
        label = conn.execute(text("SELECT branch_name FROM eis_dim_branch WHERE branch_key = :b"), {"b": bk}).scalar()
        if label is None:
            raise ApiError(400, "Cabang tidak ditemukan")
    elif cat:
        label = cat
    return bk, cat, label


@eis_bp.get("/kpi/<string:kpi_code>/trend")
@roles_required(*EIS_ROLES)
def kpi_trend(kpi_code):
    try:
        months = int(request.args.get("months", 12))
    except ValueError:
        raise ApiError(400, "months harus berupa angka")
    if not 3 <= months <= 24:
        raise ApiError(400, "months harus di antara 3 dan 24")

    with _conn() as conn:
        catalog = _kpi_catalog(conn, active_only=False)
        kpi = catalog.get(kpi_code)
        if kpi is None:
            raise ApiError(404, f"KPI {kpi_code} tidak dikenal")
        end = _resolve_period(conn)
        start = shift_period("monthly", end, -(months - 1))
        bk, cat, label = _scope_params(kpi, conn)
        rows = conn.execute(text(
            "SELECT period_start, actual_value, target_value, achievement_pct, status, is_period_to_date "
            "FROM eis_kpi_actuals WHERE kpi_code = :k AND period_type = 'monthly' "
            "AND period_start BETWEEN :s AND :e AND branch_key <=> :bk AND category <=> :cat"),
            {"k": kpi_code, "s": start, "e": end, "bk": bk, "cat": cat}).mappings().all()
        by_month = {r["period_start"]: r for r in rows}
        points = []
        for i in range(months):
            m = shift_period("monthly", start, i)
            r = by_month.get(m)
            points.append({
                "period": _ym(m),
                "actual": _num(r["actual_value"]) if r else None,
                "target": _num(r["target_value"]) if r else None,
                "achievement_pct": _num(r["achievement_pct"]) if r else None,
                "status": r["status"] if r else None,
                "is_period_to_date": bool(r["is_period_to_date"]) if r else False,
            })
        has_syn = _has_synthetic(conn, start, period_bounds("monthly", end)[1])
    return jsonify({
        "kpi": {k: kpi[k] for k in ("kpi_code", "kpi_name", "unit", "direction")},
        "scope": {"branch_key": bk, "category": cat, "label": label},
        "points": points, "has_synthetic": has_syn,
    })


# ============================================================================
# GET /drilldown  (Fitur 2)
# ============================================================================

def _drill_filters(level):
    """Ambil filter dari level DI ATAS `level` saja (filter lain diabaikan). Return (sql, params, used)."""
    idx = DRILL_LEVELS.index(level)
    clauses, params, used = [], {}, {}
    raw_bk = request.args.get("branch_key")
    if raw_bk not in (None, "") and DRILL_LEVELS.index("branch") < idx:
        try:
            params["bk"] = int(raw_bk)
        except ValueError:
            raise ApiError(400, "branch_key harus berupa angka")
        clauses.append(LEVEL_FILTERS["branch_key"][1])
        used["branch_key"] = params["bk"]
    cat = request.args.get("category")
    if cat and DRILL_LEVELS.index("category") < idx:
        params["cat"] = cat
        clauses.append(LEVEL_FILTERS["category"][1])
        used["category"] = cat
    brand = request.args.get("brand")
    if brand and DRILL_LEVELS.index("brand") < idx:
        params["brand"] = brand
        clauses.append(LEVEL_FILTERS["brand"][1])
        used["brand"] = brand
    return "".join(f" AND {c}" for c in clauses), params, used


def _aggregate(conn, metric, a, b, level, where, params):
    """
    Agregat dasar per kunci level untuk rentang tanggal [a, b].
    Return dict key -> {"label", "sku", "rev", "gp", "orders", "units", "returns", "dead"}.
    """
    group, label = LEVEL_SQL[level]
    key_sel = f"{group} AS k, {label} AS lbl" if group else "'ALL' AS k, :company AS lbl"
    sku_sel = ", MAX(p.sku_code) AS sku" if level == "product" else ", NULL AS sku"
    group_by = f" GROUP BY {group}" if group else ""
    base_from = (" JOIN eis_dim_product p ON p.product_key = f.product_key"
                 " JOIN eis_dim_branch b ON b.branch_key = f.branch_key")
    p = dict(params, a=to_date_key(a), b=to_date_key(b), company=COMPANY_LABEL)
    out = {}

    def slot(row):
        k = row["k"]
        d = out.setdefault(k, {"label": row["lbl"], "sku": row["sku"], "rev": 0, "gp": 0, "orders": 0,
                               "units": 0, "returns": 0, "dead": 0})
        return d

    if metric == "DEADSTOCK_VALUE":
        sdate = conn.execute(text("SELECT MAX(date_key) FROM eis_fact_inventory_snapshot "
                                  "WHERE date_key BETWEEN :a AND :b"), p).scalar()
        if not sdate:
            return out, None
        p["s"] = sdate
        for row in conn.execute(text(
                f"SELECT {key_sel}{sku_sel}, COALESCE(SUM(CASE WHEN f.aging_bucket = 'deadstock' "
                f"THEN f.stock_value_cost ELSE 0 END), 0) AS dead "
                f"FROM eis_fact_inventory_snapshot f{base_from} WHERE f.date_key = :s{where}{group_by}"), p).mappings():
            slot(row)["dead"] = int(row["dead"] or 0)
        return out, sdate

    if a > b:  # rentang kosong (mis. like-for-like pada tanggal 1)
        return out, None
    for row in conn.execute(text(
            f"SELECT {key_sel}{sku_sel}, COALESCE(SUM(f.gross_revenue),0) AS rev, COALESCE(SUM(f.gross_profit),0) AS gp, "
            f"COALESCE(SUM(f.orders_count),0) AS orders, COALESCE(SUM(f.units_sold),0) AS units "
            f"FROM eis_fact_sales_daily f{base_from} WHERE f.date_key BETWEEN :a AND :b{where}{group_by}"), p).mappings():
        d = slot(row)
        d.update(rev=int(row["rev"]), gp=int(row["gp"]), orders=int(row["orders"]), units=int(row["units"]))
    if metric == "RMA_RATE":
        for row in conn.execute(text(
                f"SELECT {key_sel}{sku_sel}, COALESCE(SUM(f.returns_requested),0) AS ret "
                f"FROM eis_fact_returns_daily f{base_from} WHERE f.date_key BETWEEN :a AND :b{where}{group_by}"),
                p).mappings():
            slot(row)["returns"] = int(row["ret"])
    return out, None


def _metric_value(metric, d):
    if d is None:
        return None
    if metric == "REVENUE":
        return d["rev"]
    if metric == "GROSS_PROFIT":
        return d["gp"]
    if metric == "ORDERS":
        return d["orders"]
    if metric == "UNITS_SOLD":
        return d["units"]
    if metric == "GROSS_MARGIN":
        return round(d["gp"] / d["rev"] * 100, 2) if d["rev"] else None
    if metric == "AOV":
        return round(d["rev"] / d["orders"], 2) if d["orders"] else None
    if metric == "RMA_RATE":
        return round(d["returns"] / d["units"] * 100, 2) if d["units"] else None
    if metric == "DEADSTOCK_VALUE":
        return d["dead"]
    return None


def _change(cur, prev):
    if cur is None or prev in (None, 0):
        return None
    return round((cur - prev) / abs(prev) * 100, 2)


@eis_bp.get("/drilldown")
@roles_required(*EIS_ROLES)
def drilldown():
    metric = request.args.get("metric", "REVENUE")
    level = request.args.get("level", "branch")
    if metric not in DRILL_METRICS:
        raise ApiError(400, f"metric harus salah satu dari: {', '.join(DRILL_METRICS)}")
    if level not in DRILL_LEVELS:
        raise ApiError(400, f"level harus salah satu dari: {', '.join(DRILL_LEVELS)}")

    with _conn() as conn:
        p_start = _resolve_period(conn)
        _, p_end = period_bounds("monthly", p_start)
        is_ptd, elapsed, _total = period_progress("monthly", p_start)
        prev_start = shift_period("monthly", p_start, -1)
        prev_end = p_start - timedelta(days=1)
        like_for_like = is_ptd and metric != "DEADSTOCK_VALUE"
        if like_for_like:
            prev_end = min(prev_end, prev_start + timedelta(days=elapsed - 1))

        where, params, used = _drill_filters(level)
        rows_cur, _ = _aggregate(conn, metric, p_start, p_end, level, where, params)
        rows_prev, _ = _aggregate(conn, metric, prev_start, prev_end, level, where, params)
        tot_cur, _ = _aggregate(conn, metric, p_start, p_end, "company", where, params)
        tot_prev, _ = _aggregate(conn, metric, prev_start, prev_end, "company", where, params)
        total = _metric_value(metric, tot_cur.get("ALL"))
        prev_total = _metric_value(metric, tot_prev.get("ALL"))

        catalog = _kpi_catalog(conn, active_only=False)
        kmeta = catalog.get(metric, {})

        # target & status: dibaca dari eis_kpi_actuals bila scope-nya cocok persis
        targets = {}
        if level == "branch" and not used:
            for r in conn.execute(text(
                    "SELECT branch_key AS k, target_value, achievement_pct, status FROM eis_kpi_actuals "
                    "WHERE kpi_code = :m AND period_type='monthly' AND period_start = :p "
                    "AND branch_key IS NOT NULL AND category IS NULL"), {"m": metric, "p": p_start}).mappings():
                targets[r["k"]] = r
        elif level == "category" and "branch_key" not in used:
            for r in conn.execute(text(
                    "SELECT category AS k, target_value, achievement_pct, status FROM eis_kpi_actuals "
                    "WHERE kpi_code = :m AND period_type='monthly' AND period_start = :p "
                    "AND branch_key IS NULL AND category IS NOT NULL"), {"m": metric, "p": p_start}).mappings():
                targets[r["k"]] = r

        breadcrumb = [{"level": "company", "label": COMPANY_LABEL, "params": {}, "target_level": "branch"}]
        crumb_params = {}
        if "branch_key" in used:
            crumb_params = {"branch_key": used["branch_key"]}
            name = conn.execute(text("SELECT branch_name FROM eis_dim_branch WHERE branch_key = :b"),
                                {"b": used["branch_key"]}).scalar()
            breadcrumb.append({"level": "branch", "label": name or f"Cabang {used['branch_key']}",
                               "params": dict(crumb_params), "target_level": "category"})
        if "category" in used:
            crumb_params = dict(crumb_params, category=used["category"])
            breadcrumb.append({"level": "category", "label": used["category"],
                               "params": dict(crumb_params), "target_level": "brand"})
        if "brand" in used:
            crumb_params = dict(crumb_params, brand=used["brand"])
            breadcrumb.append({"level": "brand", "label": used["brand"],
                               "params": dict(crumb_params), "target_level": "product"})

        additive = metric in ADDITIVE_METRICS
        next_level = DRILL_LEVELS[DRILL_LEVELS.index(level) + 1] if level != "product" else None
        out_rows = []
        for key, d in rows_cur.items():
            value = _metric_value(metric, d)
            if value is None:
                continue
            prev = _metric_value(metric, rows_prev.get(key))
            t = targets.get(key)
            out_rows.append({
                "key": _num(key), "label": d["label"], "sku": d["sku"], "value": _num(value),
                "share_pct": round(value / total * 100, 2) if (additive and total) else None,
                "prev_value": _num(prev), "change_pct": _change(value, prev),
                "target": _num(t["target_value"]) if t else None,
                "achievement_pct": _num(t["achievement_pct"]) if t else None,
                "status": t["status"] if t else "no_target",
                "can_drill": level != "product",
            })
        out_rows.sort(key=lambda r: (r["value"] is None, -(r["value"] or 0)))

        payload = {
            "metric": metric,
            "metric_meta": {"kpi_name": kmeta.get("kpi_name", metric), "unit": kmeta.get("unit"),
                            "direction": kmeta.get("direction"), "additive": additive},
            "period": _ym(p_start), "is_period_to_date": is_ptd, "days_elapsed": elapsed,
            "prev_basis": "like_for_like" if like_for_like else "full_period",
            "level": level, "next_level": next_level, "filters": used, "breadcrumb": breadcrumb,
            "total": _num(total), "prev_total": _num(prev_total), "change_pct": _change(total, prev_total),
            "rows": out_rows,
            "has_synthetic": _has_synthetic(conn, p_start, p_end),
        }
    return jsonify(payload)


# ============================================================================
# TARGET KPI
# ============================================================================

def _editable_from():
    """Periode paling awal yang masih boleh diubah: bulan lalu."""
    return shift_period("monthly", date.today().replace(day=1), -1)


def _target_json(conn, target_id):
    r = conn.execute(text(
        "SELECT t.*, b.branch_name, a.actual_value, a.achievement_pct, a.status AS actual_status "
        "FROM eis_kpi_targets t LEFT JOIN eis_dim_branch b ON b.branch_key = t.branch_key "
        "LEFT JOIN eis_kpi_actuals a ON a.kpi_code = t.kpi_code AND a.period_type = t.period_type "
        "AND a.period_start = t.period_start AND a.branch_key <=> t.branch_key AND a.category <=> t.category "
        "WHERE t.id = :id"), {"id": target_id}).mappings().first()
    return _target_row(r) if r else None


def _target_row(r):
    return {
        "id": r["id"], "kpi_code": r["kpi_code"], "period": _ym(r["period_start"]),
        "branch_key": r["branch_key"], "branch_name": r["branch_name"], "category": r["category"],
        "target_value": _num(r["target_value"]),
        "green_threshold_pct": _num(r["green_threshold_pct"]), "yellow_threshold_pct": _num(r["yellow_threshold_pct"]),
        "notes": r["notes"], "updated_at": iso_utc(r["updated_at"]),
        "actual": _num(r["actual_value"]), "achievement_pct": _num(r["achievement_pct"]),
        "status": r["actual_status"],
        "locked": r["period_start"] < _editable_from(),
    }


@eis_bp.get("/targets")
@roles_required(*EIS_ROLES)
def list_targets():
    current = date.today().replace(day=1)
    p_from = _month_start(request.args["from"]) if request.args.get("from") else shift_period("monthly", current, -3)
    p_to = _month_start(request.args["to"]) if request.args.get("to") else shift_period("monthly", current, 2)
    scope = request.args.get("scope", "company")
    if scope not in ("company", "branch"):
        raise ApiError(400, "scope harus company atau branch")
    scope_sql = ("t.branch_key IS NULL AND t.category IS NULL" if scope == "company"
                 else "t.branch_key IS NOT NULL AND t.kpi_code = 'REVENUE'")
    with _conn() as conn:
        rows = conn.execute(text(
            "SELECT t.*, b.branch_name, a.actual_value, a.achievement_pct, a.status AS actual_status "
            "FROM eis_kpi_targets t LEFT JOIN eis_dim_branch b ON b.branch_key = t.branch_key "
            "LEFT JOIN eis_kpi_actuals a ON a.kpi_code = t.kpi_code AND a.period_type = t.period_type "
            "AND a.period_start = t.period_start AND a.branch_key <=> t.branch_key AND a.category <=> t.category "
            f"WHERE t.period_type = 'monthly' AND t.period_start BETWEEN :f AND :t AND {scope_sql} "
            "ORDER BY t.kpi_code, t.branch_key, t.period_start"), {"f": p_from, "t": p_to}).mappings().all()
        # aktual tanpa target (agar grid tetap bisa menampilkan nilai aktual)
        actual_sql = ("a.branch_key IS NULL AND a.category IS NULL" if scope == "company"
                      else "a.branch_key IS NOT NULL AND a.category IS NULL AND a.kpi_code = 'REVENUE'")
        actuals = [{
            "kpi_code": r["kpi_code"], "period": _ym(r["period_start"]), "branch_key": r["branch_key"],
            "actual": _num(r["actual_value"]), "status": r["status"],
        } for r in conn.execute(text(
            "SELECT kpi_code, period_start, branch_key, actual_value, status FROM eis_kpi_actuals a "
            f"WHERE a.period_type = 'monthly' AND a.period_start BETWEEN :f AND :t AND {actual_sql}"),
            {"f": p_from, "t": p_to}).mappings()]
    periods = []
    m = p_from
    while m <= p_to:
        periods.append(_ym(m))
        m = shift_period("monthly", m, 1)
    return jsonify({
        "data": [_target_row(r) for r in rows], "actuals": actuals, "periods": periods,
        "editable_from": _ym(_editable_from()), "scope": scope,
    })


def _validate_target_values(body, existing=None):
    def number(name, default=None):
        v = body.get(name, default)
        if v is None:
            return None
        try:
            return float(v)
        except (TypeError, ValueError):
            raise ApiError(400, f"{name} harus berupa angka")

    target_value = number("target_value", _num(existing["target_value"]) if existing else None)
    green = number("green_threshold_pct", _num(existing["green_threshold_pct"]) if existing else 100)
    yellow = number("yellow_threshold_pct", _num(existing["yellow_threshold_pct"]) if existing else 85)
    if target_value is None or target_value <= 0:
        raise ApiError(400, "target_value wajib diisi dan harus lebih dari 0")
    if not (0 < yellow <= green <= 200):
        raise ApiError(400, "Ambang harus memenuhi 0 < kuning ≤ hijau ≤ 200")
    notes = body.get("notes", existing["notes"] if existing else None)
    if notes is not None:
        notes = str(notes)[:255]
    return target_value, green, yellow, notes


def _recompute(period_start):
    if period_start <= date.today():
        eis_kpi.compute_kpis("monthly", period_start, triggered_by="manual")


@eis_bp.post("/targets")
@roles_required(*EIS_ROLES)
def create_target():
    body = request.get_json(silent=True) or {}
    p_start = _month_start(body.get("period"))
    if p_start < _editable_from():
        raise ApiError(423, LOCK_MESSAGE)
    with _conn() as conn:
        kpi = _kpi_catalog(conn).get(body.get("kpi_code"))
        if kpi is None:
            raise ApiError(400, "kpi_code tidak dikenal atau tidak aktif")
        bk = body.get("branch_key")
        cat = body.get("category") or None
        if bk is not None:
            if not kpi["supports_branch"]:
                raise ApiError(400, f"KPI {kpi['kpi_code']} tidak mendukung target per cabang")
            if not conn.execute(text("SELECT 1 FROM eis_dim_branch WHERE branch_key = :b"), {"b": bk}).first():
                raise ApiError(400, "Cabang tidak ditemukan")
        if cat is not None:
            if not kpi["supports_category"]:
                raise ApiError(400, f"KPI {kpi['kpi_code']} tidak mendukung target per kategori")
            if not conn.execute(text("SELECT 1 FROM eis_dim_product WHERE category = :c LIMIT 1"), {"c": cat}).first():
                raise ApiError(400, "Kategori tidak ditemukan")
        if bk is not None and cat is not None:
            raise ApiError(400, "Pilih salah satu: branch_key atau category")
        target_value, green, yellow, notes = _validate_target_values(body)
        # duplikat scope dicek manual: UNIQUE MySQL tidak menganggap NULL sama
        if conn.execute(text(
                "SELECT 1 FROM eis_kpi_targets WHERE kpi_code = :k AND period_type = 'monthly' "
                "AND period_start = :p AND branch_key <=> :bk AND category <=> :cat"),
                {"k": kpi["kpi_code"], "p": p_start, "bk": bk, "cat": cat}).first():
            raise ApiError(409, "Target untuk KPI, periode, dan cakupan ini sudah ada")

    now = datetime.now()
    _, p_end = period_bounds("monthly", p_start)
    with eis_engine().begin() as conn:
        res = conn.execute(EisKpiTarget.__table__.insert().values(
            kpi_code=kpi["kpi_code"], period_type="monthly", period_start=p_start, period_end=p_end,
            branch_key=bk, category=cat, target_value=target_value, green_threshold_pct=green,
            yellow_threshold_pct=yellow, notes=notes, set_by_staff_id=_actor_id(), created_at=now, updated_at=now,
        ))
        new_id = res.inserted_primary_key[0]
    _recompute(p_start)
    with _conn() as conn:
        data = _target_json(conn, new_id)
    log_action("EIS_SET_TARGET", "eis_kpi_target", new_id, before=None, after=data)
    return jsonify({"message": "Target disimpan", "data": data}), 201


def _load_target(conn, target_id):
    r = conn.execute(text("SELECT * FROM eis_kpi_targets WHERE id = :id"), {"id": target_id}).mappings().first()
    if r is None:
        raise ApiError(404, "Target tidak ditemukan")
    if r["period_start"] < _editable_from():
        raise ApiError(423, LOCK_MESSAGE)
    return r


@eis_bp.put("/targets/<int:target_id>")
@roles_required(*EIS_ROLES)
def update_target(target_id):
    body = request.get_json(silent=True) or {}
    with _conn() as conn:
        existing = _load_target(conn, target_id)
        before = _target_json(conn, target_id)
    target_value, green, yellow, notes = _validate_target_values(body, existing)
    table = EisKpiTarget.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.update().where(table.c.id == target_id).values(
            target_value=target_value, green_threshold_pct=green, yellow_threshold_pct=yellow,
            notes=notes, set_by_staff_id=_actor_id(), updated_at=datetime.now(),
        ))
    _recompute(existing["period_start"])
    with _conn() as conn:
        data = _target_json(conn, target_id)
    log_action("EIS_SET_TARGET", "eis_kpi_target", target_id, before=before, after=data)
    return jsonify({"message": "Target diperbarui", "data": data})


@eis_bp.delete("/targets/<int:target_id>")
@roles_required(*EIS_ROLES)
def delete_target(target_id):
    with _conn() as conn:
        existing = _load_target(conn, target_id)
        before = _target_json(conn, target_id)
    table = EisKpiTarget.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.delete().where(table.c.id == target_id))
    _recompute(existing["period_start"])
    log_action("EIS_DELETE_TARGET", "eis_kpi_target", target_id, before=before, after=None)
    return jsonify({"message": "Target dihapus", "data": {"id": target_id}})


# ============================================================================
# ALERT & ATURAN (Fitur 3)
# ============================================================================

@eis_bp.get("/alerts")
@roles_required(*EIS_ROLES)
def list_alerts():
    status = request.args.get("status")
    severity = request.args.get("severity")
    try:
        limit = max(1, min(200, int(request.args.get("limit", 50))))
    except ValueError:
        raise ApiError(400, "limit harus berupa angka")
    clauses, params = [], {"n": limit}
    if status and status != "all":
        if status not in ("open", "acknowledged", "resolved"):
            raise ApiError(400, "status harus open, acknowledged, resolved, atau all")
        clauses.append("a.status = :st")
        params["st"] = status
    if severity:
        if severity not in ("info", "warning", "critical"):
            raise ApiError(400, "severity harus info, warning, atau critical")
        clauses.append("a.severity = :sev")
        params["sev"] = severity
    where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
    with _conn() as conn:
        rows = conn.execute(text(_ALERT_SELECT + where +
                                 f" ORDER BY {SEVERITY_ORDER}, a.detected_at DESC LIMIT :n"), params).mappings().all()
        counts = {"open": 0, "acknowledged": 0, "resolved": 0}
        for st, n in conn.execute(text("SELECT status, COUNT(*) FROM eis_alerts GROUP BY status")):
            counts[st] = int(n)
    return jsonify({"data": _alert_rows_to_json(rows), "counts": counts})


def _alert_or_404(conn, alert_id):
    r = conn.execute(text(_ALERT_SELECT + "WHERE a.id = :id"), {"id": alert_id}).mappings().first()
    if r is None:
        raise ApiError(404, "Alert tidak ditemukan")
    return r


def _transition(alert_id, target):
    with _conn() as conn:
        r = _alert_or_404(conn, alert_id)
    allowed = {"acknowledged": ("open",), "resolved": ("open", "acknowledged")}[target]
    if r["status"] not in allowed:
        raise ApiError(409, f"Alert berstatus '{r['status']}' tidak bisa diubah menjadi '{target}'")
    now, actor = datetime.now(), _actor_id()
    values = {"status": target}
    if target == "acknowledged" or r["acknowledged_at"] is None:
        values.update(acknowledged_by_staff_id=actor, acknowledged_at=now)
    if target == "resolved":
        values["resolved_at"] = now
    table = EisAlert.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.update().where(table.c.id == alert_id).values(**values))
    with _conn() as conn:
        data = _alert_rows_to_json([_alert_or_404(conn, alert_id)])[0]
    log_action("EIS_ACK_ALERT" if target == "acknowledged" else "EIS_RESOLVE_ALERT", "eis_alert", alert_id,
               before={"status": r["status"]}, after={"status": target, "alert_code": r["alert_code"]})
    return data


@eis_bp.post("/alerts/<int:alert_id>/acknowledge")
@roles_required(*EIS_ROLES)
def acknowledge_alert(alert_id):
    return jsonify({"message": "Alert ditandai diketahui", "data": _transition(alert_id, "acknowledged")})


@eis_bp.post("/alerts/<int:alert_id>/resolve")
@roles_required(*EIS_ROLES)
def resolve_alert(alert_id):
    return jsonify({"message": "Alert diselesaikan", "data": _transition(alert_id, "resolved")})


def _rule_json(r):
    channels = r["notify_channels"]
    if isinstance(channels, str):
        import json
        try:
            channels = json.loads(channels)
        except ValueError:
            channels = []
    return {
        "id": r["id"], "rule_code": r["rule_code"], "rule_name": r["rule_name"], "kpi_code": r["kpi_code"],
        "kpi_name": r.get("kpi_name"), "unit": r.get("unit"), "metric": r["metric"], "operator": r["operator"],
        "threshold_value": _num(r["threshold_value"]), "scope_level": r["scope_level"],
        "period_type": r["period_type"], "severity": r["severity"], "notify_channels": channels or [],
        "cooldown_hours": r["cooldown_hours"], "message_template": r["message_template"],
        "is_active": bool(r["is_active"]),
        "updated_at": iso_utc(r["updated_at"]),
    }


_RULE_SELECT = ("SELECT r.*, k.kpi_name, k.unit FROM eis_alert_rules r "
                "LEFT JOIN eis_dim_kpi k ON k.kpi_code = r.kpi_code ")


@eis_bp.get("/alert-rules")
@roles_required(*EIS_ROLES)
def list_alert_rules():
    with _conn() as conn:
        rows = conn.execute(text(_RULE_SELECT + "ORDER BY r.id")).mappings().all()
    return jsonify({"data": [_rule_json(dict(r)) for r in rows]})


@eis_bp.put("/alert-rules/<int:rule_id>")
@roles_required(*EIS_ROLES)
def update_alert_rule(rule_id):
    body = request.get_json(silent=True) or {}
    with _conn() as conn:
        r = conn.execute(text(_RULE_SELECT + "WHERE r.id = :id"), {"id": rule_id}).mappings().first()
    if r is None:
        raise ApiError(404, "Aturan tidak ditemukan")
    before = _rule_json(dict(r))
    values = {}
    if "threshold_value" in body:
        try:
            values["threshold_value"] = Decimal(str(float(body["threshold_value"])))
        except (TypeError, ValueError):
            raise ApiError(400, "threshold_value harus berupa angka")
    if "is_active" in body:
        if not isinstance(body["is_active"], bool):
            raise ApiError(400, "is_active harus true/false")
        values["is_active"] = body["is_active"]
    if "severity" in body:
        if body["severity"] not in ("info", "warning", "critical"):
            raise ApiError(400, "severity harus info, warning, atau critical")
        values["severity"] = body["severity"]
    if "cooldown_hours" in body:
        try:
            cd = int(body["cooldown_hours"])
        except (TypeError, ValueError):
            raise ApiError(400, "cooldown_hours harus berupa bilangan bulat")
        if not 1 <= cd <= 720:
            raise ApiError(400, "cooldown_hours harus di antara 1 dan 720")
        values["cooldown_hours"] = cd
    if "notify_channels" in body:
        ch = body["notify_channels"]
        if not isinstance(ch, list) or not set(ch) <= {"in_app", "whatsapp"}:
            raise ApiError(400, "notify_channels hanya boleh berisi 'in_app' dan/atau 'whatsapp'")
        values["notify_channels"] = sorted(set(ch), key=["in_app", "whatsapp"].index)
    if not values:
        raise ApiError(400, "Tidak ada field yang bisa diubah")
    values["updated_at"] = datetime.now()
    table = EisAlertRule.__table__
    with eis_engine().begin() as conn:
        conn.execute(table.update().where(table.c.id == rule_id).values(**values))
    with _conn() as conn:
        after = _rule_json(dict(conn.execute(text(_RULE_SELECT + "WHERE r.id = :id"), {"id": rule_id}).mappings().first()))
    log_action("EIS_UPDATE_ALERT_RULE", "eis_alert_rule", rule_id, before=before, after=after)
    return jsonify({"message": "Aturan diperbarui", "data": after})


# ============================================================================
# ETL MANUAL ("Refresh Data")
# ============================================================================

@eis_bp.post("/etl/run")
@roles_required(*EIS_ROLES)
def run_etl():
    with _conn() as conn:
        running = conn.execute(text(
            "SELECT run_code FROM eis_etl_runs WHERE status = 'running' AND started_at >= :t LIMIT 1"),
            {"t": datetime.now() - timedelta(minutes=10)}).first()
    if running:
        raise ApiError(409, "ETL sedang berjalan")
    t0 = time.monotonic()
    today = date.today()
    current = today.replace(day=1)
    try:
        # Full load (bukan incremental): volume data operasional masih kecil, dan full load menjamin
        # rekonsiliasi dengan overtone_store bila ada order lama yang berubah status.
        run = eis_etl.full_load(triggered_by="manual")
        kpi_rows = eis_kpi.compute_kpis("monthly", shift_period("monthly", current, -1), triggered_by="manual")
        kpi_rows += eis_kpi.compute_kpis("monthly", current, triggered_by="manual")
        new_alerts = eis_alerts.scan(triggered_by="manual")
        notified = eis_notify.dispatch_pending()
    except Exception as exc:  # noqa: BLE001 - detail tercatat di eis_etl_runs
        return jsonify({"message": f"Refresh data gagal: {str(exc)[:200]}"}), 500
    return jsonify({
        "rows_loaded": run["loaded"], "kpi_rows": kpi_rows, "new_alerts": len(new_alerts),
        "notified": notified, "duration_ms": int((time.monotonic() - t0) * 1000),
    })


@eis_bp.get("/etl/runs")
@roles_required(*EIS_ROLES)
def etl_runs():
    try:
        limit = max(1, min(50, int(request.args.get("limit", 10))))
    except ValueError:
        raise ApiError(400, "limit harus berupa angka")
    with _conn() as conn:
        rows = conn.execute(text(
            "SELECT run_code, job_name, triggered_by, status, rows_loaded, started_at, finished_at, error_message "
            "FROM eis_etl_runs ORDER BY id DESC LIMIT :n"), {"n": limit}).mappings().all()
    return jsonify({"data": [{
        **{k: r[k] for k in ("run_code", "job_name", "triggered_by", "status", "rows_loaded", "error_message")},
        "started_at": iso_utc(r["started_at"]),
        "finished_at": iso_utc(r["finished_at"]),
    } for r in rows]})
