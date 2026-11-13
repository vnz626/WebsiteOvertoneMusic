"""
Inference engine Sistem Pakar (Subsistem ke-6: ES).

Forward chaining sungguhan dengan working memory + Certainty Factor (MYCIN):
  - Working memory (WM): dict kode_fakta -> CF.
  - Prefix fakta: G_/O_/A_ = input (gejala, observasi, administratif),
    H_ = hipotesis antara (hasil rule, bisa memicu rule lain), D_ = diagnosis akhir.
  - Siklus match -> fire -> tambah ke WM diulang sampai fixpoint; tiap rule menyala sekali.
  - Premis AND: min(CF). Premis OR: max(CF yang aktif). CF hasil = CF_premis x CF_rule.
  - Dua rule yang menyimpulkan fakta yang SAMA digabung: CF_lama + CF_baru x (1 - CF_lama).
    CF antar-kesimpulan yang berbeda tidak pernah digabung.
  - Fakta dianggap aktif jika CF >= THRESHOLD.
  - Setiap penembakan rule dicatat di `trace` (explanation facility).

Modul ini tidak bergantung pada Flask/SQLAlchemy sehingga bisa diuji langsung:
rule boleh berupa objek ORM `ESRule` maupun dict dengan kunci yang sama.
"""

THRESHOLD = 0.2

# Skala jawaban pengguna -> CF_user
ANSWER_SCALE = {
    "pasti": 1.0,
    "hampir_pasti": 0.8,
    "kemungkinan_besar": 0.6,
    "mungkin": 0.4,
    "tidak": 0.0,
}


def _get(rule, key, default=None):
    if isinstance(rule, dict):
        return rule.get(key, default)
    return getattr(rule, key, default)


def normalize_conditions(conditions):
    """Seragamkan premis menjadi {"all": [...]} / {"any": [...]} / gabungan keduanya."""
    if not conditions:
        return {}
    if isinstance(conditions, list):
        return {"all": list(conditions)}
    if isinstance(conditions, dict):
        out = {}
        if conditions.get("all"):
            out["all"] = list(conditions["all"])
        if conditions.get("any"):
            out["any"] = list(conditions["any"])
        return out
    return {}


def flatten(conditions):
    """Daftar kode fakta yang disebut dalam premis (urutan dipertahankan, tanpa duplikat)."""
    cond = normalize_conditions(conditions)
    seen, out = set(), []
    for key in ("any", "all"):
        for f in cond.get(key, []):
            if f not in seen:
                seen.add(f)
                out.append(f)
    return out


def premise_cf(conditions, wm, threshold=THRESHOLD):
    """
    CF premis terhadap working memory. 0 berarti premis tidak terpenuhi.
    Mendukung {"all": [...]}, {"any": [...]}, list, maupun kombinasi
    {"any": [...], "all": [...]} = ANY(...) AND semua fakta di "all".
    """
    cond = normalize_conditions(conditions)
    if not cond:
        return 0.0
    parts = []
    if "any" in cond:
        vals = [wm[f] for f in cond["any"] if wm.get(f, 0) >= threshold]
        if not vals:
            return 0.0
        parts.append(max(vals))
    if "all" in cond:
        vals = [wm.get(f, 0) for f in cond["all"]]
        if not vals or min(vals) < threshold:
            return 0.0
        parts.append(min(vals))
    return min(parts) if parts else 0.0


def combine(old, new):
    """Kombinasi dua CF positif untuk fakta yang sama (MYCIN)."""
    return old + new * (1 - old)


def infer(rules, initial_facts, threshold=THRESHOLD):
    """
    Jalankan forward chaining sampai fixpoint.

    rules: iterable ESRule/dict (sudah difilter aktif & domain).
    initial_facts: {kode_fakta: cf_user}; nilai < threshold diabaikan.

    Return dict:
      working_memory: semua fakta (termasuk yang < threshold hasil inferensi)
      trace: list langkah penembakan rule, berurutan
      diagnoses: [(kode D_*, cf)] dengan cf >= threshold, terurut menurun
      hypotheses: [(kode H_*, cf)] dengan cf >= threshold
      fired_rules: list rule_code yang menyala
    """
    wm = {}
    for code, cf in (initial_facts or {}).items():
        try:
            cf = float(cf)
        except (TypeError, ValueError):
            continue
        if cf >= threshold:
            wm[code] = round(min(cf, 1.0), 4)

    ordered = sorted(
        list(rules),
        key=lambda r: (-(_get(r, "priority") or 0), _get(r, "rule_code") or ""),
    )
    fired, trace = set(), []
    changed = True
    while changed:
        changed = False
        for r in ordered:
            rid = _get(r, "id") or _get(r, "rule_code")
            if rid in fired:
                continue
            conditions = _get(r, "conditions_json")
            p_cf = premise_cf(conditions, wm, threshold)
            if p_cf <= 0:
                continue
            rule_cf = float(_get(r, "certainty_factor") or 0)
            out_cf = round(p_cf * rule_cf, 4)
            target = _get(r, "conclusion_verdict")
            before = wm.get(target)
            wm[target] = out_cf if before is None else round(combine(before, out_cf), 4)
            fired.add(rid)
            changed = True
            trace.append({
                "step": len(trace) + 1,
                "rule_code": _get(r, "rule_code"),
                "rule_title": _get(r, "title"),
                "premises": {f: wm.get(f) for f in flatten(conditions)},
                "premise_cf": round(p_cf, 4),
                "rule_cf": rule_cf,
                "concludes": target,
                "cf_rule_output": out_cf,
                "cf_before": before,
                "cf_after": wm[target],
                "combined": before is not None,
            })
            # Setelah satu rule menyala, ulangi dari rule prioritas tertinggi
            # agar resolusi konflik berbasis prioritas tetap berlaku.
            break

    def active(prefix):
        return sorted(
            [(k, v) for k, v in wm.items() if k.startswith(prefix) and v >= threshold],
            key=lambda x: x[1],
            reverse=True,
        )

    return {
        "working_memory": wm,
        "trace": trace,
        "diagnoses": active("D_"),
        "hypotheses": active("H_"),
        "fired_rules": [t["rule_code"] for t in trace],
    }


def _is_input_fact(code):
    return not code.startswith(("H_", "D_"))


def next_question(rules, answered, wm, fact_catalog, threshold=THRESHOLD):
    """
    Pertanyaan adaptif: pilih fakta input yang belum ditanyakan dan paling sering
    muncul di rule yang premisnya sudah sebagian terpenuhi oleh WM.

    answered: himpunan kode fakta yang sudah ditanyakan (termasuk dijawab "tidak").
    fact_catalog: {kode: objek/dict fakta} — hanya fakta yang ada di katalog yang ditanyakan.
    Return kode fakta, atau None jika tidak ada pertanyaan relevan lagi.
    """
    score = {}
    rule_list = list(rules)
    for r in rule_list:
        conditions = _get(r, "conditions_json")
        target = _get(r, "conclusion_verdict")
        if wm.get(target, 0) >= threshold and target.startswith("D_"):
            continue  # diagnosis ini sudah terbentuk
        prem = flatten(conditions)
        if not any(wm.get(f, 0) >= threshold for f in prem):
            continue
        for f in prem:
            if f in answered or not _is_input_fact(f) or f not in fact_catalog:
                continue
            score[f] = score.get(f, 0) + 1
    if not score:
        return None
    # Skor tertinggi; seri -> urutan katalog agar deterministik
    order = {code: i for i, code in enumerate(fact_catalog)}
    return sorted(score, key=lambda f: (-score[f], order.get(f, 10**6)))[0]


def explain_path(trace, target):
    """Rangkai jejak penalaran yang berujung ke `target` (untuk teks ringkas di UI)."""
    by_target = {}
    for t in trace:
        by_target.setdefault(t["concludes"], []).append(t)
    lines, visited = [], set()

    def walk(code):
        if code in visited:
            return
        visited.add(code)
        for t in by_target.get(code, []):
            for prem in t["premises"]:
                walk(prem)
            prem_txt = " & ".join(
                f"{p} ({v:.2f})" for p, v in t["premises"].items() if v is not None
            )
            lines.append(f"{prem_txt} -> {t['rule_code']} -> {code} ({t['cf_after']:.2f})")

    walk(target)
    return lines
