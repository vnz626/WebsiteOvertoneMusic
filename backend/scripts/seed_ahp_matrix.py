"""
Script idempoten untuk mengisi matriks perbandingan berpasangan AHP 5x5 (Tahap 1 — Bagian 1.5).

Menggunakan skala Saaty 1-9 yang merepresentasikan penilaian prioritas operasional tim:
- C1 (Kekritisan Stok Gudang) vs C2..C5: 2, 2, 2, 3
- C2 (Kecepatan Penjualan)    vs C3..C5: 2, 2, 2
- C3 (Margin Kotor)           vs C4..C5: 2, 2
- C4 (Minat Pasar/Wishlist)   vs C5    : 2
Menghasilkan eigenvector (~34.0% / 24.0% / 18.4% / 14.1% / 9.6%) dengan CR = 0.03277 (dalam rentang 0.02-0.09).

Jalankan dari folder backend:
    venv\\Scripts\\python.exe scripts/seed_ahp_matrix.py --dry-run
    venv\\Scripts\\python.exe scripts/seed_ahp_matrix.py
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.api.dss import compute_ahp_weights
from app.extensions import db
from app.models.models import DSSAHPMatrix, DSSCriterion

UPPER_COMPARISONS = {
    ("C1", "C2"): 2.0,
    ("C1", "C3"): 2.0,
    ("C1", "C4"): 2.0,
    ("C1", "C5"): 3.0,
    ("C2", "C3"): 2.0,
    ("C2", "C4"): 2.0,
    ("C2", "C5"): 2.0,
    ("C3", "C4"): 2.0,
    ("C3", "C5"): 2.0,
    ("C4", "C5"): 2.0,
}


def run_seed(dry_run: bool = False) -> None:
    app = create_app()
    with app.app_context():
        criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
        if len(criteria) < 5:
            from app.seed_dss import seed_dss_subsystem

            seed_dss_subsystem()
            criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()

        crit_codes = [c.code for c in criteria]
        crit_map = {c.code: c for c in criteria}

        matrix_values = {}
        for c in crit_codes:
            matrix_values[(c, c)] = 1.0
        for (r_code, c_code), val in UPPER_COMPARISONS.items():
            matrix_values[(r_code, c_code)] = float(val)
            matrix_values[(c_code, r_code)] = 1.0 / float(val)

        calc = compute_ahp_weights(matrix_values, crit_codes)
        assert calc and calc["is_consistent"], f"AHP tidak konsisten: CR={calc and calc['cr']}"

        print("=== Matriks Perbandingan Berpasangan AHP 5x5 (Skala Saaty) ===")
        header = "       " + "  ".join(f"{c:>6s}" for c in crit_codes)
        print(header)
        for r_idx, r_code in enumerate(crit_codes):
            row_str = f"{r_code:6s} " + "  ".join(f"{calc['raw_matrix'][r_idx][c_idx]:6.3f}" for c_idx in range(len(crit_codes)))
            print(row_str)

        print("\nHasil Perhitungan AHP:")
        for i, code in enumerate(crit_codes):
            print(f"  - {code}: {calc['weights'][i] * 100:.2f}% (weight={calc['weights'][i]:.5f}) | {crit_map[code].name}")
        print(f"  - lambda_max = {calc['lambda_max']:.5f}")
        print(f"  - CI         = {calc['ci']:.5f}")
        print(f"  - RI         = {calc['ri']:.2f}")
        print(f"  - CR         = {calc['cr']:.5f} ({'KONSISTEN' if calc['is_consistent'] else 'INKONSISTEN'})")

        if dry_run:
            db.session.rollback()
            print("\n[DRY-RUN] Matriks & bobot AHP tidak disimpan ke database.")
            return

        for (r_code, c_code), val in matrix_values.items():
            row_c = crit_map[r_code]
            col_c = crit_map[c_code]
            cell = DSSAHPMatrix.query.filter_by(row_criterion_id=row_c.id, col_criterion_id=col_c.id).first()
            if cell is None:
                cell = DSSAHPMatrix(row_criterion_id=row_c.id, col_criterion_id=col_c.id, comparison_value=val)
                db.session.add(cell)
            else:
                cell.comparison_value = val

        for i, code in enumerate(crit_codes):
            crit_map[code].weight = calc["weights"][i]

        db.session.commit()
        print("\n[COMMIT] Matriks AHP 5x5 & bobot kriteria berhasil diperbarui.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed matriks perbandingan berpasangan AHP 5x5.")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau tanpa menyimpan ke DB")
    args = parser.parse_args()
    run_seed(dry_run=args.dry_run)
