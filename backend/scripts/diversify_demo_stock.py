"""Script diversifikasi stok demo agar realistis (Tahap 1 — Bagian 1.1c).

Sebaran deterministik (seed tetap):
- ~10% SKU -> 0-3 unit (kritis / stok menipis)
- ~20% SKU -> 4-10 unit (waspada)
- ~70% SKU -> 11-40 unit (produk lebih murah cenderung lebih banyak)

Idempoten: hanya memproses varian yang belum memiliki log `DEMO-STOCK-SEED-*`.
"""

import argparse
import os
import random
import sys
from datetime import datetime

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import (
    TPSBranchStock,
    TPSInventoryLog,
    TPSProductVariant,
    TPSStoreBranch,
)
from app.services.inventory_service import apply_stock_movement


def _sync_exact_branch_totals(variant: TPSProductVariant, rng: random.Random) -> None:
    """Distribusikan ulang `tps__branch_stocks` agar jumlah total per varian == `variant.stock`."""
    target = int(variant.stock or 0)
    branches = TPSStoreBranch.query.filter_by(is_active=True).order_by(TPSStoreBranch.id.asc()).all()
    if not branches:
        return

    wh = [b for b in branches if b.branch_type == "warehouse"]
    showrooms = [b for b in branches if b.branch_type != "warehouse"]

    alloc = {b.id: 0 for b in branches}
    if target > 0:
        if showrooms and target >= 4:
            wh_qty = max(1, int(round(target * 0.55)))
            rem = target - wh_qty
            if wh:
                alloc[wh[0].id] = wh_qty
            else:
                alloc[showrooms[0].id] += wh_qty
            # Sebar sisa ke showroom secara deterministik
            shuffled = list(showrooms)
            rng.shuffle(shuffled)
            idx = 0
            while rem > 0:
                b = shuffled[idx % len(shuffled)]
                alloc[b.id] += 1
                rem -= 1
                idx += 1
        elif wh:
            alloc[wh[0].id] = target
        else:
            alloc[branches[0].id] = target

    now = datetime.utcnow()
    for b in branches:
        bs = TPSBranchStock.query.filter_by(variant_id=variant.id, branch_id=b.id).first()
        if bs:
            bs.quantity = alloc[b.id]
            bs.updated_at = now
        else:
            db.session.add(
                TPSBranchStock(
                    variant_id=variant.id,
                    branch_id=b.id,
                    quantity=alloc[b.id],
                    updated_at=now,
                )
            )


def run_diversify(dry_run: bool = False) -> None:
    app = create_app()
    rng = random.Random(20261201)

    with app.app_context():
        variants = (
            TPSProductVariant.query.filter_by(is_active=True)
            .order_by(TPSProductVariant.sku_code.asc())
            .all()
        )
        n = len(variants)
        indices = list(range(n))
        rng.shuffle(indices)

        low_count = max(1, round(n * 0.10))
        mid_count = max(1, round(n * 0.20))

        low_set = set(indices[:low_count])
        mid_set = set(indices[low_count : low_count + mid_count])

        planned = []
        skipped_already = 0
        buckets = {"kritis_0_3": 0, "sedang_4_10": 0, "aman_11_40": 0}

        for idx, v in enumerate(variants):
            ref = f"DEMO-STOCK-SEED-{v.sku_code}"[:100]
            already = TPSInventoryLog.query.filter_by(
                reference_id=ref,
                change_type="adjustment",
                variant_id=v.id,
            ).first()
            if already:
                skipped_already += 1
                continue

            if idx in low_set:
                target = rng.randint(0, 3)
                buckets["kritis_0_3"] += 1
            elif idx in mid_set:
                target = rng.randint(4, 10)
                buckets["sedang_4_10"] += 1
            else:
                # Harga lebih murah cenderung stok lebih banyak
                price = int(v.price or 10_000_000)
                if price < 10_000_000:
                    target = rng.randint(20, 40)
                elif price < 35_000_000:
                    target = rng.randint(14, 30)
                else:
                    target = rng.randint(11, 20)
                buckets["aman_11_40"] += 1

            delta = target - int(v.stock or 0)
            if delta != 0:
                planned.append((v.sku_code, int(v.stock or 0), target, delta))
                apply_stock_movement(
                    variant_id=v.id,
                    qty_delta=delta,
                    movement_type="adjustment",
                    reference_code=ref,
                    branch_id=None,
                    operator=None,
                    note="Penyesuaian data demo",
                )
            else:
                # Tetap catat seed marker bila kebetulan sama? Jangan delta 0 karena service menolak 0;
                # cukup selaraskan cabang.
                pass

            _sync_exact_branch_totals(v, rng)

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Diversifikasi stok demo berhasil disimpan.")

        print("Ringkasan Diversifikasi Stok Demo:")
        print(f"  - Total varian aktif : {n}")
        print(f"  - Sudah di-seed      : {skipped_already}")
        print(f"  - Varian disesuaikan : {len(planned)}")
        print(f"  - Distribusi baru    : kritis(0-3)={buckets['kritis_0_3']}, sedang(4-10)={buckets['sedang_4_10']}, aman(11-40)={buckets['aman_11_40']}")
        for sku, sb, sa, d in planned[:15]:
            print(f"      * {sku}: {sb} -> {sa} (delta {d:+d})")
        if len(planned) > 15:
            print(f"      ... dan {len(planned) - 15} varian lainnya.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Diversifikasi stok demo Focalpoint.pro")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa menyimpan ke database")
    args = parser.parse_args()
    run_diversify(dry_run=args.dry_run)
