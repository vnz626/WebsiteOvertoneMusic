r"""
Tambah fakta, kesimpulan, dan rule Gear Troubleshooter v3 ke database yang sudah berjalan.
Hanya menambah yang belum ada (berdasarkan kode); tidak menghapus/mengubah data lain,
dan riwayat konsultasi tetap utuh. Idempoten, mendukung --dry-run.

  .\venv\Scripts\python.exe scripts\add_es_rules_v3.py --dry-run
  .\venv\Scripts\python.exe scripts\add_es_rules_v3.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app
from app.extensions import db
from app.models.models import ESConclusion, ESRule, ESSymptomFact, KMSArticle
from app.services import es_engine
from app.services.es_knowledge_base import HYPOTHESIS_LABELS, _action_type_for
from app.services.es_knowledge_base_v3 import (
    CONCLUSIONS_V3,
    DOMAIN,
    TS_FACTS_V3,
    TS_RULES_V3,
)

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()
tag = "DRY" if args.dry_run else "TAMBAH"

app = create_app()
with app.app_context():
    n_f = n_c = n_r = 0
    for code, category, label, question, is_entry in TS_FACTS_V3:
        if ESSymptomFact.query.filter_by(fact_code=code, domain=DOMAIN).first():
            continue
        n_f += 1
        print(f"[{tag}] fakta   {code}")
        if not args.dry_run:
            db.session.add(ESSymptomFact(fact_code=code, domain=DOMAIN, category=category, label=label,
                                         question_text=question, is_entry=is_entry, audience="customer"))
    articles = {a.slug: a for a in KMSArticle.query.filter(KMSArticle.slug.like("ts-%")).all()}
    for code, domain, title, desc, action, steps, art_key in CONCLUSIONS_V3:
        if ESConclusion.query.filter_by(code=code, domain=domain).first():
            continue
        n_c += 1
        print(f"[{tag}] kesimpulan {code}")
        if not args.dry_run:
            art = articles.get(art_key) if art_key else None
            db.session.add(ESConclusion(code=code, domain=domain, title=title, description=desc,
                                        action_type=action, solution_steps=steps,
                                        kms_article_id=art.id if art else None))
    # artikel KMS yang dipakai tiap kesimpulan (untuk menautkan rule)
    concl_art = {c[0]: articles.get(c[6]) for c in CONCLUSIONS_V3 if c[6]}
    for code, title, cond, concl, cf, prio in TS_RULES_V3:
        if ESRule.query.filter_by(rule_code=code, domain=DOMAIN).first():
            continue
        n_r += 1
        print(f"[{tag}] rule    {code}: {title} -> {concl} ({cf})")
        if not args.dry_run:
            label = HYPOTHESIS_LABELS.get(concl) or next((c[2] for c in CONCLUSIONS_V3 if c[0] == concl), None)
            if label is None:
                existing = ESConclusion.query.filter_by(code=concl, domain=DOMAIN).first()
                label = existing.title if existing else concl
            art = concl_art.get(concl)
            if art is None:
                old = ESRule.query.filter_by(conclusion_verdict=concl, domain=DOMAIN).first()
                art_id = old.kms_article_id if old else None
            else:
                art_id = art.id
            db.session.add(ESRule(
                rule_code=code, domain=DOMAIN, title=title, conditions_json=cond,
                conclusion_verdict=concl, action_type=_action_type_for(concl),
                explanation=f"JIKA {' & '.join(es_engine.flatten(cond))} MAKA {concl} ({label}).",
                certainty_factor=cf, priority=prio, kms_article_id=art_id, is_active=True))
    if not args.dry_run:
        db.session.commit()
    print(f"Selesai: {n_f} fakta, {n_c} kesimpulan, {n_r} rule {'akan ditambah' if args.dry_run else 'ditambah'}.")
