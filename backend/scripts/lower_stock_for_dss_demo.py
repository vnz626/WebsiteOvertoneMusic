r"""
Turunkan stok beberapa SKU terlaris agar DSS punya saran restock bernilai > 0 saat demo.
Penyesuaian lewat apply_stock_movement (tipe adjustment) + log mutasi. Idempoten.

Penggunaan:
  .\venv\Scripts\python.exe scripts\lower_stock_for_dss_demo.py --dry-run
  .\venv\Scripts\python.exe scripts\lower_stock_for_dss_demo.py
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app
from app.extensions import db
from app.models.models import TPSProductVariant
from app.services.inventory_service import apply_stock_movement

# SKU terlaris 90 hari terakhir -> stok target (kritis)
TARGETS = {
    "RODE-WIRELESS-PRO-WIRELESS-M-STD": 0,
    "CANON-EOS-C70-CINEMA-CAMERA-STD": 0,
    "SENNHEISER-MKH-416-SHOTGUN-M-STD": 0,
    "DJI-RS-4-PRO-GIMBAL-STABILIZ-STD": 0,
    "SONY-FE-24-70MM-F-2-8-GM-II-STD": 0,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    app = create_app()
    with app.app_context():
        for sku, target in TARGETS.items():
            v = TPSProductVariant.query.filter_by(sku_code=sku).first()
            if not v:
                print(f"[LEWAT] {sku}: tidak ditemukan")
                continue
            current = int(v.stock or 0)
            if current <= target:
                print(f"[LEWAT] {sku}: stok {current} sudah <= {target}")
                continue
            delta = target - current
            print(f"[{'DRY' if args.dry_run else 'UBAH'}] {sku}: stok {current} -> {target} ({delta})")
            if args.dry_run:
                continue
            apply_stock_movement(
                variant_id=v.id,
                qty_delta=delta,
                movement_type="adjustment",
                reference_code=f"DEMO-DSS-LOW-{sku}"[:60],
                note="Penyesuaian stok demo DSS (stok kritis agar ada saran restock)",
            )
            db.session.commit()
        print("Selesai.")


if __name__ == "__main__":
    main()
