r"""
Seed penilaian AHP (sumber 'form', status 'submitted') untuk tiap role yang boleh menilai:
manager, warehouse_staff, finance, super_admin - masing-masing 1 penilai, ditautkan ke satu akun aktif role tsb.

Hanya menulis dss__ahp_raters / dss__ahp_rater_values. TIDAK mengubah bobot aktif
(dss__ahp_matrices / dss__criteria.weight); penerapan lewat "Gabungkan penilaian" oleh manager.
Idempoten: akun yang sudah punya penilaian dilewati. Seluruh matriks wajib konsisten (CR <= 0.10).

  .\venv\Scripts\python.exe scripts\seed_ahp_raters.py --dry-run
  .\venv\Scripts\python.exe scripts\seed_ahp_raters.py
"""
import argparse
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app
from app.api.dss import ROLE_LABELS, compute_ahp_weights
from app.extensions import db
from app.models.models import DSSAHPRater, DSSAHPRaterValue, DSSCriterion, OASStaff

SAATY = [1, 2, 3, 4, 5, 6, 7, 8, 9] + [1 / n for n in range(2, 10)]

# Skor kepentingan relatif per kriteria (C1 stok kritis, C2 kecepatan jual, C3 margin, C4 minat pasar, C5 beban modal)
# sesuai sudut pandang tiap peran. Rasio skor dibulatkan ke skala Saaty terdekat.
ROLE_SCORES = {
    "manager": [6, 4, 8, 3, 2],
    "warehouse_staff": [9, 6, 2, 4, 3],
    "finance": [3, 4, 8, 2, 6],
    "super_admin": [5, 4, 3, 2, 1],
}


def nearest_saaty(ratio):
    return min(SAATY, key=lambda v: abs(math.log(v / ratio)))


ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()

app = create_app()
with app.app_context():
    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    codes = [c.code for c in criteria]
    for role, scores in ROLE_SCORES.items():
        staff = OASStaff.query.filter_by(role=role, is_active=True).order_by(OASStaff.id.asc()).first()
        if not staff:
            print(f"[LEWAT] tidak ada akun aktif role {role}")
            continue
        if DSSAHPRater.query.filter_by(staff_id=staff.id).first():
            print(f"[LEWAT] {staff.name} ({role}) sudah punya penilaian")
            continue

        pairs = {}
        values = {(c, c): 1.0 for c in codes}
        for i in range(len(codes)):
            for j in range(i + 1, len(codes)):
                v = round(nearest_saaty(scores[i] / scores[j]), 4)
                pairs[(codes[i], codes[j])] = v
                values[(codes[i], codes[j])] = v
                values[(codes[j], codes[i])] = 1.0 / v
        calc = compute_ahp_weights(values, codes)
        w = ", ".join(f"{c}={x * 100:.1f}%" for c, x in zip(codes, calc["weights"]))
        print(f"[{'DRY' if args.dry_run else 'BUAT'}] {staff.name} ({role}) CR={calc['cr']:.4f} -> {w}")
        if calc["cr"] > 0.10:
            print(f"   ! CR > 0.10, dilewati. Sesuaikan ROLE_SCORES[{role!r}].")
            continue
        if args.dry_run:
            continue
        rater = DSSAHPRater(
            name=staff.name,
            role_label=ROLE_LABELS.get(role, role),
            source="form",
            status="submitted",
            staff_id=staff.id,
            created_by=staff.id,
        )
        db.session.add(rater)
        db.session.flush()
        crit = {c.code: c for c in criteria}
        for (a, b), v in pairs.items():
            db.session.add(DSSAHPRaterValue(
                rater_id=rater.id,
                row_criterion_id=crit[a].id,
                col_criterion_id=crit[b].id,
                comparison_value=v,
            ))
        db.session.commit()
    print("Selesai.")
