"""
Subsistem ke-6: ES (Expert System / Sistem Pakar) API
File: backend/app/api/es.py

Mesin inferensi forward chaining (multi-tahap, working memory, fakta antara)
+ Certainty Factor untuk Gear Troubleshooter pelanggan -> /api/es/troubleshoot/*

Logika inferensi ada di `app/services/es_engine.py`; basis pengetahuan awal
ada di `app/services/es_knowledge_base.py`.
"""

import re
import uuid

from flask import Blueprint, jsonify, request
from flask_jwt_extended import verify_jwt_in_request
from sqlalchemy import func

from ..extensions import db
from ..serializers import iso_utc
from ..models.models import (
    ESSymptomFact,
    ESRule,
    ESConclusion,
    ESConsultation,
    TPSCustomer,
)
from ..security import (
    current_user,
    roles_required,
    ROLE_SUPER_ADMIN,
    ROLE_MANAGER,
)
from ..audit import log_action
from ..services import es_engine
from ..services.es_knowledge_base import HYPOTHESIS_LABELS, DOMAIN_TS

es_bp = Blueprint("es", __name__)

PUBLIC_FACT_DOMAINS = {DOMAIN_TS}
MAX_FOLLOWUP_QUESTIONS = 8
FACT_CODE_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,49}$")


# ============================================================================
# HELPER
# ============================================================================

def _optional_actor():
    """Akun yang sedang login (jika ada token valid), tanpa mewajibkan login."""
    try:
        verify_jwt_in_request(optional=True)
    except Exception:
        return None
    return current_user()


def _active_rules(domain):
    return ESRule.query.filter_by(domain=domain, is_active=True).all()


def _labels():
    labels = dict(HYPOTHESIS_LABELS)
    for f in ESSymptomFact.query.all():
        labels[f.fact_code] = f.label
    for c in ESConclusion.query.all():
        labels[c.code] = c.title
    return labels


def _parse_answers(raw, allowed_codes):
    """Validasi {kode: cf}. Kode harus ada di katalog domain, cf 0..1."""
    if not isinstance(raw, dict):
        return None, "answers harus berupa objek {kode_fakta: cf}"
    answers = {}
    for code, cf in raw.items():
        if code not in allowed_codes:
            return None, f"Kode fakta tidak dikenal: {code}"
        try:
            cf = float(cf)
        except (TypeError, ValueError):
            return None, f"CF untuk {code} harus berupa angka"
        if not 0.0 <= cf <= 1.0:
            return None, f"CF untuk {code} harus di antara 0 dan 1"
        answers[code] = round(cf, 4)
    return answers, None


def _label_trace(trace, labels):
    out = []
    for t in trace:
        item = dict(t)
        item["concludes_label"] = labels.get(t["concludes"], t["concludes"])
        item["premises"] = [
            {"code": code, "label": labels.get(code, code), "cf": cf}
            for code, cf in t["premises"].items()
        ]
        out.append(item)
    return out


def _conclusion_payload(code, cf, conclusions, trace, labels, include_article_content=False):
    c = conclusions.get(code)
    data = c.to_dict() if c else {
        "code": code, "title": labels.get(code, code), "description": "",
        "action_type": None, "solution_steps": [], "kms_article": None,
    }
    if include_article_content and c and c.kms_article and c.kms_article.audience_type == "customer":
        data["kms_article"]["content"] = c.kms_article.content
    data["cf"] = cf
    data["cf_pct"] = round(cf * 100, 1)
    data["reasoning_path"] = es_engine.explain_path(trace, code)
    return data


def _new_session_code(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"


# ============================================================================
# 1. KATALOG FAKTA (GET /api/es/facts)
# ============================================================================

@es_bp.get("/facts")
def get_facts():
    """Katalog fakta input untuk domain Gear Troubleshooter."""
    domain = request.args.get("domain") or DOMAIN_TS
    if domain not in PUBLIC_FACT_DOMAINS:
        return jsonify({"success": False, "message": "Domain fakta tidak tersedia"}), 404

    facts = (
        ESSymptomFact.query.filter_by(domain=domain)
        .order_by(ESSymptomFact.category, ESSymptomFact.id)
        .all()
    )
    return jsonify({"success": True, "count": len(facts), "data": [f.to_dict() for f in facts]})


# ============================================================================
# 2. GEAR TROUBLESHOOTER (PELANGGAN)
# ============================================================================

def _ts_catalog():
    facts = (
        ESSymptomFact.query.filter_by(domain=DOMAIN_TS, audience="customer")
        .order_by(ESSymptomFact.id)
        .all()
    )
    return {f.fact_code: f for f in facts}


@es_bp.get("/troubleshoot/entries")
def troubleshoot_entries():
    """Daftar keluhan utama (fakta is_entry) untuk memulai troubleshoot."""
    facts = (
        ESSymptomFact.query.filter_by(domain=DOMAIN_TS, is_entry=True)
        .order_by(ESSymptomFact.id)
        .all()
    )
    return jsonify({
        "success": True,
        "answer_scale": es_engine.ANSWER_SCALE,
        "data": [f.to_dict() for f in facts],
    })


@es_bp.post("/troubleshoot/next")
def troubleshoot_next():
    """
    Body: {answers: {kode: cf}} — termasuk jawaban "tidak" (cf 0) agar tidak ditanya ulang.
    Jalankan inferensi lalu pilih pertanyaan lanjutan adaptif berikutnya.
    """
    data = request.get_json(silent=True) or {}
    catalog = _ts_catalog()
    answers, err = _parse_answers(data.get("answers") or {}, catalog)
    if err:
        return jsonify({"success": False, "message": err}), 400
    if not any(catalog[c].is_entry and cf >= es_engine.THRESHOLD for c, cf in answers.items()):
        return jsonify({"success": False, "message": "Pilih minimal satu keluhan utama"}), 400

    rules = _active_rules(DOMAIN_TS)
    result = es_engine.infer(rules, answers)
    followups = [c for c in answers if not catalog[c].is_entry]

    question = None
    if len(followups) < MAX_FOLLOWUP_QUESTIONS:
        code = es_engine.next_question(rules, set(answers), result["working_memory"], catalog)
        question = catalog[code].to_dict() if code else None

    return jsonify({
        "success": True,
        "done": question is None,
        "question": question,
        "asked_count": len(followups),
        "max_questions": MAX_FOLLOWUP_QUESTIONS,
        "provisional_diagnoses": len(result["diagnoses"]),
    })


@es_bp.post("/troubleshoot/result")
def troubleshoot_result():
    """Inferensi final, simpan konsultasi, dan kembalikan diagnosis + jejak penalaran."""
    data = request.get_json(silent=True) or {}
    catalog = _ts_catalog()
    answers, err = _parse_answers(data.get("answers") or {}, catalog)
    if err:
        return jsonify({"success": False, "message": err}), 400
    if not any(cf >= es_engine.THRESHOLD for cf in answers.values()):
        return jsonify({"success": False, "message": "Belum ada gejala yang dijawab"}), 400

    rules = _active_rules(DOMAIN_TS)
    result = es_engine.infer(rules, answers)
    labels = _labels()
    conclusions = {c.code: c for c in ESConclusion.query.filter_by(domain=DOMAIN_TS).all()}

    diagnoses = [
        _conclusion_payload(code, cf, conclusions, result["trace"], labels, include_article_content=True)
        for code, cf in result["diagnoses"]
    ]
    status = "DIAGNOSED" if diagnoses else "INCONCLUSIVE"
    top = diagnoses[0] if diagnoses else None

    actor = _optional_actor()
    session_code = _new_session_code("ES-TS")
    advice = (
        f"{top['title']}: {top['description']}" if top
        else "Gejala yang dijawab belum cukup untuk menyimpulkan penyebab. Hubungi tim kami melalui halaman Bantuan."
    )
    db.session.add(ESConsultation(
        session_code=session_code,
        domain=DOMAIN_TS,
        actor_role=getattr(actor, "role", None) or "guest",
        actor_id=actor.id if isinstance(actor, TPSCustomer) else None,
        input_facts_json=answers,
        matched_rules_json=result["trace"],
        final_verdict=top["code"] if top else "INCONCLUSIVE",
        confidence_score=top["cf"] if top else 0.0,
        expert_advice=advice,
        recommended_payload_json={
            "diagnoses": [[d["code"], d["cf"]] for d in diagnoses],
            "hypotheses": result["hypotheses"],
        },
    ))
    db.session.commit()

    return jsonify({
        "success": True,
        "session_code": session_code,
        "status": status,
        "diagnoses": diagnoses,
        "hypotheses": [
            {"code": c, "label": labels.get(c, c), "cf": cf} for c, cf in result["hypotheses"]
        ],
        "answers": [
            {"code": c, "label": labels.get(c, c), "cf": cf} for c, cf in answers.items()
        ],
        "trace": _label_trace(result["trace"], labels),
        "threshold": es_engine.THRESHOLD,
    })


def _session_summary(consult, labels=None):
    labels = labels or _labels()
    payload = consult.recommended_payload_json or {}
    diagnoses = payload.get("diagnoses") or []
    concl = {c.code: c for c in ESConclusion.query.filter(
        ESConclusion.code.in_([d[0] for d in diagnoses] or [""])).all()}
    return {
        "session_code": consult.session_code,
        "domain": consult.domain,
        "status": "INCONCLUSIVE" if consult.final_verdict == "INCONCLUSIVE" else "DIAGNOSED",
        "created_at": iso_utc(consult.created_at),
        "answers": [
            {"code": c, "label": labels.get(c, c), "cf": cf}
            for c, cf in (consult.input_facts_json or {}).items()
            if isinstance(consult.input_facts_json, dict)
        ],
        "diagnoses": [
            {
                "code": code,
                "title": labels.get(code, code),
                "cf": cf,
                "cf_pct": round(cf * 100, 1),
                "action_type": concl[code].action_type if code in concl else None,
            }
            for code, cf in diagnoses
        ],
        "trace": _label_trace(consult.matched_rules_json or [], labels),
    }


@es_bp.get("/troubleshoot/session/<string:session_code>")
def troubleshoot_session(session_code):
    """Ringkasan sesi troubleshoot (dilampirkan ke klaim garansi)."""
    consult = ESConsultation.query.filter_by(session_code=session_code, domain=DOMAIN_TS).first()
    if not consult:
        return jsonify({"success": False, "message": "Sesi tidak ditemukan"}), 404
    return jsonify({"success": True, "data": _session_summary(consult)})


def _customer_or_401():
    actor = _optional_actor()
    if not isinstance(actor, TPSCustomer):
        return None, (jsonify({"success": False, "message": "Masuk sebagai pelanggan untuk melihat riwayat diagnosis"}), 401)
    return actor, None


@es_bp.get("/troubleshoot/history")
def troubleshoot_history():
    """Riwayat diagnosis Gear Troubleshooter milik pelanggan yang sedang login."""
    actor, err = _customer_or_401()
    if err:
        return err
    labels = _labels()
    rows = (
        ESConsultation.query.filter_by(domain=DOMAIN_TS, actor_id=actor.id, actor_role=actor.role)
        .order_by(ESConsultation.created_at.desc())
        .limit(50)
        .all()
    )
    data = []
    for c in rows:
        diagnoses = (c.recommended_payload_json or {}).get("diagnoses") or []
        top = diagnoses[0] if diagnoses else None
        answers = c.input_facts_json if isinstance(c.input_facts_json, dict) else {}
        data.append({
            "session_code": c.session_code,
            "created_at": iso_utc(c.created_at),
            "status": "INCONCLUSIVE" if c.final_verdict == "INCONCLUSIVE" else "DIAGNOSED",
            "top_diagnosis": labels.get(top[0], top[0]) if top else None,
            "top_cf_pct": round(top[1] * 100, 1) if top else None,
            "symptoms": [labels.get(code, code) for code, cf in answers.items() if cf >= es_engine.THRESHOLD][:4],
        })
    return jsonify({"success": True, "data": data})


@es_bp.get("/troubleshoot/history/<string:session_code>")
def troubleshoot_history_detail(session_code):
    """Hasil lengkap satu diagnosis lama (bentuk sama dengan /troubleshoot/result)."""
    actor, err = _customer_or_401()
    if err:
        return err
    c = ESConsultation.query.filter_by(
        session_code=session_code, domain=DOMAIN_TS, actor_id=actor.id, actor_role=actor.role
    ).first()
    if not c:
        return jsonify({"success": False, "message": "Riwayat diagnosis tidak ditemukan"}), 404
    labels = _labels()
    payload = c.recommended_payload_json or {}
    trace = c.matched_rules_json or []
    conclusions = {x.code: x for x in ESConclusion.query.filter_by(domain=DOMAIN_TS).all()}
    diagnoses = [
        _conclusion_payload(code, cf, conclusions, trace, labels, include_article_content=True)
        for code, cf in (payload.get("diagnoses") or [])
    ]
    answers = c.input_facts_json if isinstance(c.input_facts_json, dict) else {}
    return jsonify({
        "success": True,
        "session_code": c.session_code,
        "created_at": iso_utc(c.created_at),
        "status": "INCONCLUSIVE" if c.final_verdict == "INCONCLUSIVE" else "DIAGNOSED",
        "diagnoses": diagnoses,
        "hypotheses": [{"code": h[0], "label": labels.get(h[0], h[0]), "cf": h[1]} for h in (payload.get("hypotheses") or [])],
        "answers": [{"code": k, "label": labels.get(k, k), "cf": v} for k, v in answers.items()],
        "trace": _label_trace(trace, labels),
        "threshold": es_engine.THRESHOLD,
    })


# ============================================================================
# 3. BASIS ATURAN (SUPER ADMIN)
# ============================================================================

def _validate_rule_payload(data, domain, exclude_rule_id=None, partial=False):
    """Validasi CF (0 < cf <= 1) dan referensi fakta di premis."""
    if "certainty_factor" in data or not partial:
        try:
            cf = float(data.get("certainty_factor", 0.9))
        except (TypeError, ValueError):
            return "certainty_factor harus berupa angka"
        if not 0 < cf <= 1:
            return "certainty_factor harus lebih dari 0 dan maksimal 1"

    if "priority" in data:
        try:
            int(data["priority"])
        except (TypeError, ValueError):
            return "priority harus berupa bilangan bulat"

    if "conclusion_verdict" in data or not partial:
        concl = (data.get("conclusion_verdict") or "").strip()
        if not FACT_CODE_RE.match(concl) or not concl.startswith(("H_", "D_")):
            return "conclusion_verdict harus berupa kode H_* (hipotesis) atau D_* (diagnosis)"

    if "conditions_json" in data or not partial:
        cond = es_engine.normalize_conditions(data.get("conditions_json"))
        codes = es_engine.flatten(cond)
        if not codes:
            return "conditions_json wajib berisi minimal satu fakta ({'all': [...]} / {'any': [...]})"
        known = {f.fact_code for f in ESSymptomFact.query.filter_by(domain=domain).all()}
        q = ESRule.query.filter_by(domain=domain)
        if exclude_rule_id:
            q = q.filter(ESRule.id != exclude_rule_id)
        known |= {r.conclusion_verdict for r in q.all()}
        unknown = [c for c in codes if c not in known]
        if unknown:
            return (
                "Fakta premis tidak dikenal: " + ", ".join(unknown)
                + ". Gunakan fakta di katalog domain ini atau kesimpulan rule lain."
            )
    return None


@es_bp.get("/rules")
@roles_required(ROLE_SUPER_ADMIN)
def get_rules():
    """Daftar seluruh aturan IF-THEN Gear Troubleshooter beserta relasi KMS."""
    domain = request.args.get("domain") or DOMAIN_TS
    if domain != DOMAIN_TS:
        return jsonify({"success": True, "count": 0, "labels": _labels(), "data": []})
    rules = ESRule.query.filter_by(domain=DOMAIN_TS).order_by(
        ESRule.priority.desc(), ESRule.rule_code
    ).all()
    return jsonify({
        "success": True,
        "count": len(rules),
        "labels": _labels(),
        "data": [r.to_dict() for r in rules],
    })


@es_bp.post("/rules")
@roles_required(ROLE_SUPER_ADMIN)
def create_rule():
    data = request.get_json(silent=True) or {}
    domain = data.get("domain") or DOMAIN_TS
    if domain != DOMAIN_TS:
        return jsonify({"success": False, "message": f"domain harus {DOMAIN_TS}"}), 400
    err = _validate_rule_payload(data, domain)
    if err:
        return jsonify({"success": False, "message": err}), 400

    rule_code = (data.get("rule_code") or f"RULE-{uuid.uuid4().hex[:6].upper()}").strip()
    if ESRule.query.filter_by(rule_code=rule_code).first():
        return jsonify({"success": False, "message": f"Kode rule {rule_code} sudah dipakai"}), 400

    concl = data["conclusion_verdict"].strip()
    conclusion = ESConclusion.query.filter_by(code=concl).first()
    rule = ESRule(
        rule_code=rule_code,
        domain=domain,
        title=(data.get("title") or rule_code).strip(),
        conditions_json=es_engine.normalize_conditions(data["conditions_json"]),
        conclusion_verdict=concl,
        action_type=conclusion.action_type if conclusion else "INFER_HYPOTHESIS",
        explanation=(data.get("explanation") or "").strip() or f"Rule {rule_code}",
        certainty_factor=float(data.get("certainty_factor", 0.9)),
        priority=int(data.get("priority", 0)),
        kms_article_id=data.get("kms_article_id"),
        is_active=bool(data.get("is_active", True)),
    )
    db.session.add(rule)
    db.session.commit()
    log_action(action="ES_RULE_CREATED", entity_type="es_rule", entity_id=str(rule.id),
               after=rule.to_dict())
    return jsonify({"success": True, "message": "Aturan pakar berhasil ditambahkan.", "data": rule.to_dict()}), 201


@es_bp.put("/rules/<int:rule_id>")
@roles_required(ROLE_SUPER_ADMIN)
def update_rule(rule_id):
    rule = ESRule.query.get_or_404(rule_id)
    data = request.get_json(silent=True) or {}
    err = _validate_rule_payload(data, rule.domain, exclude_rule_id=rule.id, partial=True)
    if err:
        return jsonify({"success": False, "message": err}), 400

    before = rule.to_dict()
    if "is_active" in data:
        rule.is_active = bool(data["is_active"])
    if "title" in data:
        rule.title = data["title"]
    if "explanation" in data:
        rule.explanation = data["explanation"]
    if "certainty_factor" in data:
        rule.certainty_factor = float(data["certainty_factor"])
    if "priority" in data:
        rule.priority = int(data["priority"])
    if "conditions_json" in data:
        rule.conditions_json = es_engine.normalize_conditions(data["conditions_json"])
    if "conclusion_verdict" in data:
        rule.conclusion_verdict = data["conclusion_verdict"].strip()
        conclusion = ESConclusion.query.filter_by(code=rule.conclusion_verdict).first()
        rule.action_type = conclusion.action_type if conclusion else "INFER_HYPOTHESIS"
    if "kms_article_id" in data:
        rule.kms_article_id = data["kms_article_id"]

    db.session.commit()
    log_action(action="ES_RULE_UPDATED", entity_type="es_rule", entity_id=str(rule.id),
               before=before, after=rule.to_dict())
    return jsonify({"success": True, "message": "Aturan pakar berhasil diperbarui.", "data": rule.to_dict()})


# ============================================================================
# 4. ANALITIK ES (MIS DASHBOARD)
# ============================================================================

@es_bp.get("/analytics")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def get_analytics():
    """Ringkasan performa Sistem Pakar (Gear Troubleshooter) untuk MIS Dashboard."""
    base_q = ESConsultation.query.filter_by(domain=DOMAIN_TS)
    total = base_q.count()
    concluded_q = base_q.filter(
        ESConsultation.final_verdict != "INCONCLUSIVE",
        ESConsultation.confidence_score > 0,
    )
    concluded = concluded_q.count()
    avg_conf = db.session.query(func.avg(ESConsultation.confidence_score)).filter(
        ESConsultation.domain == DOMAIN_TS,
        ESConsultation.final_verdict != "INCONCLUSIVE",
        ESConsultation.confidence_score > 0,
    ).scalar()

    return jsonify({
        "success": True,
        "total_consultations": total,
        "concluded_consultations": concluded,
        "inconclusive_consultations": total - concluded,
        "active_rules_count": ESRule.query.filter_by(domain=DOMAIN_TS, is_active=True).count(),
        "technical_facts_count": ESSymptomFact.query.filter_by(domain=DOMAIN_TS).count(),
        "conclusions_count": ESConclusion.query.filter_by(domain=DOMAIN_TS).count(),
        "average_confidence_pct": round(float(avg_conf) * 100, 1) if avg_conf is not None else None,
        "domain_distribution": {DOMAIN_TS: total},
    })
