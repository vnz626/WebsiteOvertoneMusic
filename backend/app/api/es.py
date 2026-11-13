"""
Subsistem ke-6: ES (Expert System / Sistem Pakar) API
File: backend/app/api/es.py

Mesin inferensi forward chaining (multi-tahap, working memory, fakta antara)
+ Certainty Factor, dipakai oleh dua konsumen:
  1. Gear Troubleshooter (pelanggan)          -> /api/es/troubleshoot/*
  2. Diagnosa Kelayakan Garansi RMA (teknisi) -> /api/es/diagnose-rma

Logika inferensi ada di `app/services/es_engine.py`; basis pengetahuan awal
ada di `app/services/es_knowledge_base.py`.
"""

from datetime import datetime
import re
import uuid

from flask import Blueprint, jsonify, request
from flask_jwt_extended import verify_jwt_in_request
from sqlalchemy import func

from ..extensions import db
from ..models.models import (
    ESSymptomFact,
    ESRule,
    ESConclusion,
    ESConsultation,
    TPSReturnRequest,
    TPSInventoryLog,
    TPSCustomer,
    KMSArticle,
)
from ..security import (
    current_user,
    roles_required,
    ROLE_SUPER_ADMIN,
    ROLE_MANAGER,
    ROLE_STORE_STAFF,
    ROLE_WAREHOUSE_STAFF,
)
from ..audit import log_action
from ..services import es_engine
from ..services.es_knowledge_base import HYPOTHESIS_LABELS, DOMAIN_TS, DOMAIN_RMA

es_bp = Blueprint("es", __name__)

RMA_ROLES = (ROLE_STORE_STAFF, ROLE_WAREHOUSE_STAFF, ROLE_SUPER_ADMIN)
PUBLIC_FACT_DOMAINS = {DOMAIN_TS}
MAX_FOLLOWUP_QUESTIONS = 8
FACT_CODE_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,49}$")

RMA_VERDICTS = {
    "MANUAL_INSPECTION_REQUIRED": "Perlu inspeksi manual teknisi senior",
    "REJECTED_USER_FAULT": "Klaim garansi ditolak (kelalaian pengguna)",
    "APPROVED_WARRANTY_DEFECT": "Klaim garansi disetujui (cacat produksi)",
    "PAID_SERVICE_OFFER": "Tawarkan servis berbayar (garansi habis)",
}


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
    """
    Katalog fakta input. Domain gear_troubleshoot publik; domain lain (rma_diagnostic)
    hanya untuk staf teknisi.
    """
    domain = request.args.get("domain") or DOMAIN_TS
    if domain not in PUBLIC_FACT_DOMAINS:
        try:
            verify_jwt_in_request()
        except Exception:
            return jsonify({"message": "Login staf diperlukan untuk domain ini"}), 401
        user = current_user()
        if user is None:
            return jsonify({"message": "Sesi tidak valid, silakan login ulang"}), 401
        if user.role not in RMA_ROLES:
            return jsonify({"message": "Akses ditolak untuk domain ini"}), 403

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
        else "Gejala yang dijawab belum cukup untuk menyimpulkan penyebab. Hubungi Live Concierge."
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
        "created_at": consult.created_at.isoformat() if consult.created_at else None,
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


# ============================================================================
# 3. DIAGNOSA KELAYAKAN GARANSI RMA (TEKNISI)
# ============================================================================

def _add_months(dt, months):
    month = dt.month - 1 + months
    year = dt.year + month // 12
    month = month % 12 + 1
    day = min(dt.day, [31, 29 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 28,
                       31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1])
    return dt.replace(year=year, month=month, day=day)


def _rma_auto_facts(return_req, serial_verified_manually=False):
    """
    Isi fakta administratif A_* dari data TPS:
      - masa garansi: tanggal bayar/order + warranty_months produk vs tanggal klaim
      - serial: log inventaris penjualan dengan reference_id = invoice dan serial tercatat
    """
    facts, info = {}, {}
    order = return_req.order if return_req else None
    if order is None:
        return facts, {"warranty": None, "serial": None}

    product = order.product
    months = int(getattr(product, "warranty_months", None) or 12)
    purchased = order.paid_at or order.created_at
    claimed = return_req.created_at or datetime.utcnow()
    if purchased:
        end = _add_months(purchased, months)
        active = claimed <= end
        facts["A_MASA_GARANSI_AKTIF" if active else "A_MASA_GARANSI_HABIS"] = 1.0
        info["warranty"] = {
            "purchased_at": purchased.isoformat(),
            "warranty_months": months,
            "warranty_end": end.isoformat(),
            "is_active": active,
        }
    else:
        info["warranty"] = None

    serial_log = (
        TPSInventoryLog.query.filter(
            TPSInventoryLog.reference_id == order.invoice_code,
            TPSInventoryLog.serial_number.isnot(None),
        ).first()
        if order.invoice_code else None
    )
    if serial_log:
        facts["A_SERIAL_COCOK_INVOICE"] = 1.0
        info["serial"] = {"source": "inventory_log", "serial_number": serial_log.serial_number}
    elif serial_verified_manually:
        facts["A_SERIAL_COCOK_INVOICE"] = 1.0
        info["serial"] = {"source": "manual", "serial_number": None}
    else:
        info["serial"] = {"source": None, "serial_number": None}
    return facts, info


def _rma_policy(wm):
    """Kebijakan keputusan akhir RMA setelah inferensi (tanpa angka karangan)."""
    t = es_engine.THRESHOLD
    if wm.get("D_RMA_MANUAL", 0) >= t:
        return "MANUAL_INSPECTION_REQUIRED", "D_RMA_MANUAL"
    if wm.get("D_RMA_REJECT", 0) >= 0.5:
        return "REJECTED_USER_FAULT", "D_RMA_REJECT"
    if wm.get("D_RMA_APPROVE", 0) >= 0.6:
        return "APPROVED_WARRANTY_DEFECT", "D_RMA_APPROVE"
    if wm.get("D_PAID_SERVICE", 0) >= t:
        return "PAID_SERVICE_OFFER", "D_PAID_SERVICE"
    return "MANUAL_INSPECTION_REQUIRED", None


@es_bp.get("/rma/context/<int:return_id>")
@roles_required(*RMA_ROLES)
def rma_context(return_id):
    """Data pendukung modal diagnosa: fakta A_* otomatis + hasil troubleshoot pelanggan."""
    return_req = TPSReturnRequest.query.get_or_404(return_id)
    auto_facts, auto_info = _rma_auto_facts(return_req)
    troubleshoot = None
    if return_req.es_session_code:
        consult = ESConsultation.query.filter_by(
            session_code=return_req.es_session_code, domain=DOMAIN_TS).first()
        if consult:
            troubleshoot = _session_summary(consult)
    return jsonify({
        "success": True,
        "auto_facts": auto_facts,
        "auto_info": auto_info,
        "troubleshoot_session": troubleshoot,
    })


@es_bp.post("/diagnose-rma")
@roles_required(*RMA_ROLES)
def diagnose_rma():
    """
    Body: {return_request_id, observations: {O_*: cf}, serial_verified_manually,
           technician_notes, execute_action}
    Fakta A_* tidak diterima dari klien; selalu dihitung dari data order & serial.
    `execute_action` hanya menerapkan vonis approve/reject ke klaim berstatus `requested`,
    dan hanya dikirim UI setelah teknisi menekan tombol konfirmasi.
    """
    data = request.get_json(silent=True) or {}
    user = current_user()
    return_req = (
        TPSReturnRequest.query.get(data["return_request_id"])
        if data.get("return_request_id") else None
    )
    if data.get("return_request_id") and return_req is None:
        return jsonify({"success": False, "message": "Klaim retur tidak ditemukan"}), 404

    observation_codes = {
        f.fact_code for f in ESSymptomFact.query.filter_by(domain=DOMAIN_RMA).all()
        if f.fact_code.startswith("O_")
    }
    raw_obs = data.get("observations")
    if raw_obs is None and isinstance(data.get("symptoms"), dict):
        raw_obs = data["symptoms"]
    observations, err = _parse_answers(raw_obs or {}, observation_codes)
    if err:
        return jsonify({"success": False, "message": err}), 400

    auto_facts, auto_info = _rma_auto_facts(return_req, bool(data.get("serial_verified_manually")))
    facts = {**observations, **auto_facts}

    rules = _active_rules(DOMAIN_RMA)
    result = es_engine.infer(rules, facts)
    wm = result["working_memory"]
    verdict, deciding_code = _rma_policy(wm)

    labels = _labels()
    conclusions = {c.code: c for c in ESConclusion.query.filter_by(domain=DOMAIN_RMA).all()}
    deciding = conclusions.get(deciding_code) if deciding_code else None
    expert_advice = (
        deciding.description if deciding
        else "Observasi belum cukup untuk menyimpulkan kelayakan garansi. Lakukan inspeksi manual."
    )
    deciding_cf = wm.get(deciding_code) if deciding_code else None

    technician_notes = (data.get("technician_notes") or "").strip()
    execute_action = bool(data.get("execute_action"))
    session_code = _new_session_code("ES-RMA")

    executed = False
    execution_message = None
    if execute_action:
        if return_req is None:
            return jsonify({"success": False, "message": "return_request_id wajib untuk menerapkan vonis"}), 400
        if verdict not in ("APPROVED_WARRANTY_DEFECT", "REJECTED_USER_FAULT"):
            return jsonify({
                "success": False,
                "message": f"Vonis '{RMA_VERDICTS[verdict]}' tidak mengubah status klaim. Lakukan tindak lanjut manual.",
            }), 400
        if return_req.status != "requested":
            return jsonify({
                "success": False,
                "message": f"Klaim sudah diproses sebelumnya (status: {return_req.status})",
            }), 400
        from .returns import apply_return_review
        note = f"[Diagnosa ES {session_code}] {RMA_VERDICTS[verdict]}. {expert_advice}"
        if technician_notes:
            note += f" Catatan teknisi: {technician_notes}"
        execution_message = apply_return_review(
            return_req,
            "approve" if verdict == "APPROVED_WARRANTY_DEFECT" else "reject",
            note,
            user,
            audit_action="ES_RMA_VERDICT_CONFIRMED",
        )
        executed = True

    sop = deciding.kms_article if deciding and deciding.kms_article else \
        KMSArticle.query.filter_by(sop_code="SOP-RMA-001").first()
    kms_sop_ref = (
        {"id": sop.id, "sop_code": sop.sop_code, "title": sop.title, "excerpt": sop.excerpt}
        if sop else None
    )

    db.session.add(ESConsultation(
        session_code=session_code,
        domain=DOMAIN_RMA,
        actor_role=user.role,
        actor_id=user.id,
        reference_type="return_request" if return_req else None,
        reference_id=return_req.id if return_req else None,
        input_facts_json={"observations": observations, "auto_facts": auto_facts,
                          "technician_notes": technician_notes},
        matched_rules_json=result["trace"],
        final_verdict=verdict,
        confidence_score=deciding_cf or 0.0,
        expert_advice=expert_advice,
        recommended_payload_json={
            "diagnoses": [[c, v] for c, v in result["diagnoses"]],
            "deciding_conclusion": deciding_code,
            "is_executed": executed,
        },
    ))
    db.session.commit()

    return jsonify({
        "success": True,
        "session_code": session_code,
        "verdict": verdict,
        "verdict_label": RMA_VERDICTS[verdict],
        "deciding_conclusion": (
            _conclusion_payload(deciding_code, deciding_cf, conclusions, result["trace"], labels)
            if deciding_code else None
        ),
        "deciding_cf": deciding_cf,
        "expert_advice": expert_advice,
        "diagnoses": [
            {"code": c, "label": labels.get(c, c), "cf": v} for c, v in result["diagnoses"]
        ],
        "hypotheses": [
            {"code": c, "label": labels.get(c, c), "cf": v} for c, v in result["hypotheses"]
        ],
        "auto_facts": auto_facts,
        "auto_info": auto_info,
        "trace": _label_trace(result["trace"], labels),
        "kms_sop_reference": kms_sop_ref,
        "can_execute": verdict in ("APPROVED_WARRANTY_DEFECT", "REJECTED_USER_FAULT")
        and return_req is not None and return_req.status == "requested",
        "is_executed_to_db": executed,
        "execution_message": execution_message,
    })


# ============================================================================
# 4. BASIS ATURAN (SUPER ADMIN)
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
    """Daftar seluruh aturan IF-THEN beserta relasi KMS."""
    domain = request.args.get("domain")
    query = ESRule.query
    if domain:
        query = query.filter_by(domain=domain)
    rules = query.order_by(ESRule.domain, ESRule.priority.desc(), ESRule.rule_code).all()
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
    domain = data.get("domain")
    if domain not in (DOMAIN_TS, DOMAIN_RMA):
        return jsonify({"success": False, "message": f"domain harus {DOMAIN_TS} atau {DOMAIN_RMA}"}), 400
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
# 5. ANALITIK ES (MIS DASHBOARD)
# ============================================================================

@es_bp.get("/analytics")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def get_analytics():
    """Ringkasan performa Sistem Pakar untuk MIS Dashboard."""
    total = ESConsultation.query.count()
    concluded_q = ESConsultation.query.filter(
        ESConsultation.final_verdict != "INCONCLUSIVE",
        ESConsultation.confidence_score > 0,
    )
    concluded = concluded_q.count()
    avg_conf = db.session.query(func.avg(ESConsultation.confidence_score)).filter(
        ESConsultation.final_verdict != "INCONCLUSIVE",
        ESConsultation.confidence_score > 0,
    ).scalar()

    domain_counts = db.session.query(
        ESConsultation.domain, func.count(ESConsultation.id)
    ).group_by(ESConsultation.domain).all()

    return jsonify({
        "success": True,
        "total_consultations": total,
        "concluded_consultations": concluded,
        "inconclusive_consultations": total - concluded,
        "active_rules_count": ESRule.query.filter_by(is_active=True).count(),
        "technical_facts_count": ESSymptomFact.query.count(),
        "conclusions_count": ESConclusion.query.count(),
        "average_confidence_pct": round(float(avg_conf) * 100, 1) if avg_conf is not None else None,
        "domain_distribution": {d: c for d, c in domain_counts},
    })
