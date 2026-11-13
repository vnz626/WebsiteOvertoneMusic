"""
Uji inference engine ES (forward chaining + Certainty Factor).
Tidak membutuhkan database: rule diambil dari basis pengetahuan dalam bentuk dict.

Jalankan dari folder backend:
    venv\\Scripts\\python.exe -m unittest tests.test_es_engine -v
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services import es_engine  # noqa: E402
from app.services.es_knowledge_base import TS_RULES, RMA_RULES  # noqa: E402


def as_rules(spec):
    return [
        {
            "id": i,
            "rule_code": code,
            "title": title,
            "conditions_json": cond,
            "conclusion_verdict": concl,
            "certainty_factor": cf,
            "priority": prio,
        }
        for i, (code, title, cond, concl, cf, prio) in enumerate(spec, start=1)
    ]


TS = as_rules(TS_RULES)
RMA = as_rules(RMA_RULES)
A_OK = {"A_MASA_GARANSI_AKTIF": 1.0, "A_SERIAL_COCOK_INVOICE": 1.0}


def rma_policy(wm):
    """Salinan kebijakan keputusan di api/es.py::_rma_policy."""
    if wm.get("D_RMA_MANUAL", 0) >= es_engine.THRESHOLD:
        return "MANUAL_INSPECTION_REQUIRED"
    if wm.get("D_RMA_REJECT", 0) >= 0.5:
        return "REJECTED_USER_FAULT"
    if wm.get("D_RMA_APPROVE", 0) >= 0.6:
        return "APPROVED_WARRANTY_DEFECT"
    if wm.get("D_PAID_SERVICE", 0) >= es_engine.THRESHOLD:
        return "PAID_SERVICE_OFFER"
    return "MANUAL_INSPECTION_REQUIRED"


class TestEngine(unittest.TestCase):
    def test_chaining_two_levels(self):
        r = es_engine.infer(TS, {"G_MATI_SAAT_REKAM": 1.0, "G_BODY_PANAS": 0.8, "G_REKAM_4K_HFR": 1.0})
        wm = r["working_memory"]
        self.assertAlmostEqual(wm["H_THERMAL"], 0.64, places=4)
        self.assertAlmostEqual(wm["D_OVERHEAT_SETTING"], 0.544, places=4)
        self.assertEqual(r["diagnoses"][0][0], "D_OVERHEAT_SETTING")
        self.assertEqual(r["fired_rules"], ["TS-01", "TS-02"])

    def test_combine_cf_same_fact(self):
        r = es_engine.infer(RMA, {"O_LDI_BERUBAH": 1.0, "O_KOROSI_KONEKTOR": 1.0})
        self.assertAlmostEqual(r["working_memory"]["H_KONTAK_CAIRAN"], 0.98, places=4)
        combined = [t for t in r["trace"] if t["concludes"] == "H_KONTAK_CAIRAN" and t["combined"]]
        self.assertEqual(len(combined), 1)

    def test_below_threshold_not_shown(self):
        facts = {"G_GAMBAR_FLICKER": 0.4, "G_LAMPU_LED_ATAU_NEON": 0.4}
        r = es_engine.infer(TS, facts)
        self.assertAlmostEqual(r["working_memory"]["H_FLICKER_CAHAYA"], 0.34, places=4)

        r = es_engine.infer(TS, {**facts, "G_SHUTTER_TIDAK_SESUAI": 0.2})
        self.assertAlmostEqual(r["working_memory"]["D_SHUTTER_TIDAK_SINKRON"], 0.18, places=4)
        self.assertEqual(r["diagnoses"], [])

    def test_rma_conflict_manual(self):
        r = es_engine.infer(RMA, {"O_GARIS_PIXEL_LURUS": 1.0, "O_LDI_BERUBAH": 1.0, **A_OK})
        self.assertIn("D_RMA_MANUAL", r["working_memory"])
        self.assertEqual(rma_policy(r["working_memory"]), "MANUAL_INSPECTION_REQUIRED")

    def test_rma_approve(self):
        r = es_engine.infer(RMA, {"O_GARIS_PIXEL_LURUS": 1.0, **A_OK})
        self.assertEqual(rma_policy(r["working_memory"]), "APPROVED_WARRANTY_DEFECT")

    def test_rma_reject(self):
        r = es_engine.infer(RMA, {"O_LDI_BERUBAH": 0.8, **A_OK})
        self.assertEqual(rma_policy(r["working_memory"]), "REJECTED_USER_FAULT")

    def test_rma_paid_service(self):
        r = es_engine.infer(RMA, {"O_PORT_TIDAK_ADA_SINYAL": 1.0, "A_MASA_GARANSI_HABIS": 1.0})
        self.assertEqual(rma_policy(r["working_memory"]), "PAID_SERVICE_OFFER")

    def test_no_rule_fires_inconclusive(self):
        r = es_engine.infer(TS, {"G_AUDIO_DESIS": 1.0})
        self.assertEqual(r["trace"], [])
        self.assertEqual(r["diagnoses"], [])

    def test_rule_fires_once(self):
        facts = {"G_MATI_SAAT_REKAM": 1.0, "G_BODY_PANAS": 1.0, "G_REKAM_4K_HFR": 1.0,
                 "G_SUHU_LINGKUNGAN_TINGGI": 1.0, "G_BATERAI_CEPAT_HABIS": 1.0, "G_BATERAI_NON_ORI": 1.0}
        r = es_engine.infer(TS, facts)
        codes = [t["rule_code"] for t in r["trace"]]
        self.assertEqual(len(codes), len(set(codes)))
        again = es_engine.infer(TS, r["working_memory"])
        self.assertEqual(len([t for t in again["trace"] if t["rule_code"] == "TS-01"]), 1)

    def test_any_and_all_combined_premise(self):
        r = es_engine.infer(TS, {"G_ERROR_LENSA": 0.8, "G_KONTAK_LENSA_KOTOR": 1.0})
        self.assertAlmostEqual(r["working_memory"]["D_BERSIHKAN_KONTAK"], 0.68, places=4)
        r = es_engine.infer(TS, {"G_ERROR_LENSA": 1.0})
        self.assertNotIn("D_BERSIHKAN_KONTAK", r["working_memory"])

    def test_zero_answers_ignored(self):
        r = es_engine.infer(TS, {"G_MATI_SAAT_REKAM": 1.0, "G_BODY_PANAS": 0.0})
        self.assertNotIn("G_BODY_PANAS", r["working_memory"])
        self.assertEqual(r["trace"], [])

    def test_next_question_adaptive(self):
        catalog = {code: {"fact_code": code} for code in [
            "G_MATI_SAAT_REKAM", "G_BODY_PANAS", "G_BATERAI_CEPAT_HABIS", "G_REKAM_4K_HFR"]}
        answers = {"G_MATI_SAAT_REKAM": 1.0}
        wm = es_engine.infer(TS, answers)["working_memory"]
        q = es_engine.next_question(TS, set(answers), wm, catalog)
        self.assertIn(q, ("G_BODY_PANAS", "G_BATERAI_CEPAT_HABIS"))
        # Gejala yang tidak terkait premis yang sudah aktif tidak ditanyakan
        self.assertNotEqual(q, "G_REKAM_4K_HFR")

    def test_next_question_none_when_nothing_relevant(self):
        catalog = {"G_AUDIO_DESIS": {}, "G_GAIN_KAMERA_TINGGI": {}}
        answers = {"G_AUDIO_DESIS": 1.0, "G_GAIN_KAMERA_TINGGI": 0.0}
        wm = es_engine.infer(TS, answers)["working_memory"]
        self.assertIsNone(es_engine.next_question(TS, set(answers), wm, catalog))

    def test_priority_order_in_trace(self):
        r = es_engine.infer(RMA, {"O_GARIS_PIXEL_LURUS": 1.0, "O_LDI_BERUBAH": 1.0, **A_OK})
        order = [t["rule_code"] for t in r["trace"]]
        # Saat RMA-15 (prioritas 20) dan RMA-12 (prioritas 0) sama-sama siap
        # (setelah H_CACAT_PRODUKSI terbentuk), RMA-15 dievaluasi lebih dulu.
        self.assertLess(order.index("RMA-11"), order.index("RMA-15"))
        self.assertLess(order.index("RMA-15"), order.index("RMA-12"))
        # RMA-10 (prioritas 5) menyala sebelum RMA-11 (prioritas 0) yang siap bersamaan
        self.assertLess(order.index("RMA-10"), order.index("RMA-11"))

    def test_explain_path(self):
        r = es_engine.infer(TS, {"G_MATI_SAAT_REKAM": 1.0, "G_BODY_PANAS": 0.8, "G_REKAM_4K_HFR": 1.0})
        lines = es_engine.explain_path(r["trace"], "D_OVERHEAT_SETTING")
        self.assertEqual(len(lines), 2)
        self.assertIn("TS-01", lines[0])
        self.assertIn("TS-02", lines[1])


class TestKnowledgeBase(unittest.TestCase):
    def test_every_premise_is_known(self):
        from app.services.es_knowledge_base import TS_FACTS, RMA_FACTS
        for rules, facts in ((TS_RULES, TS_FACTS), (RMA_RULES, RMA_FACTS)):
            known = {f[0] for f in facts} | {r[3] for r in rules}
            for code, _t, cond, _c, cf, _p in rules:
                self.assertTrue(0 < cf <= 1, code)
                for f in es_engine.flatten(cond):
                    self.assertIn(f, known, f"{code}: {f}")

    def test_every_diagnosis_has_conclusion(self):
        from app.services.es_knowledge_base import CONCLUSIONS
        codes = {c[0] for c in CONCLUSIONS}
        for rules in (TS_RULES, RMA_RULES):
            for r in rules:
                if r[3].startswith("D_"):
                    self.assertIn(r[3], codes)


if __name__ == "__main__":
    unittest.main()
