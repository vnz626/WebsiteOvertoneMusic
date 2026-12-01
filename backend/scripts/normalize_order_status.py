"""Script normalisasi status order dan metode pemenuhan `tps__orders` (Tahap 1 — Bagian 1.2).

Aturan ketat:
- Idempoten: menjalankan berkali-kali menghasilkan 0 perubahan tambahan.
- Mendukung `--dry-run`.
"""

import argparse
import os
import sys
import uuid

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.constants import normalize_fulfillment_method
from app.extensions import db
from app.models.models import TPSOrder


def run_normalize(dry_run: bool = False) -> None:
    app = create_app()
    changes = []

    with app.app_context():
        orders = TPSOrder.query.order_by(TPSOrder.id.asc()).all()
        for o in orders:
            norm_method = normalize_fulfillment_method(o.fulfillment_method)
            if norm_method != o.fulfillment_method:
                changes.append((o.invoice_code, "fulfillment_method", o.fulfillment_method, norm_method))
                o.fulfillment_method = norm_method

            curr_status = (o.order_status or "").strip()

            if norm_method == "delivery":
                if curr_status in ("", "ready_for_pickup"):
                    new_status = "shipped" if (o.tracking_number or "").strip() else "processing"
                    changes.append((o.invoice_code, "order_status", curr_status, new_status))
                    o.order_status = new_status
                if o.pickup_status != "pending":
                    changes.append((o.invoice_code, "pickup_status", o.pickup_status, "pending"))
                    o.pickup_status = "pending"

            elif norm_method == "pickup":
                if curr_status == "":
                    if o.pickup_status == "collected":
                        new_status = "completed"
                    elif o.payment_status == "paid":
                        new_status = "ready_for_pickup"
                    else:
                        new_status = "processing"
                    changes.append((o.invoice_code, "order_status", curr_status, new_status))
                    o.order_status = new_status

                if o.payment_status == "paid" and o.order_status == "ready_for_pickup":
                    if o.pickup_status != "ready":
                        changes.append((o.invoice_code, "pickup_status", o.pickup_status, "ready"))
                        o.pickup_status = "ready"
                    if not (o.pickup_code or "").strip():
                        new_code = "PICKUP-" + uuid.uuid4().hex[:8].upper()
                        changes.append((o.invoice_code, "pickup_code", o.pickup_code, new_code))
                        o.pickup_code = new_code

            elif norm_method == "in_store_pos":
                if curr_status == "" and o.payment_status == "paid":
                    changes.append((o.invoice_code, "order_status", curr_status, "completed"))
                    o.order_status = "completed"

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Normalisasi status order berhasil disimpan.")

        print(f"Ringkasan Normalisasi Order ({len(changes)} field berubah):")
        for inv, col, old_v, new_v in changes:
            print(f"  * {inv} | {col}: {old_v!r} -> {new_v!r}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Normalisasi status order Focalpoint.pro")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa commit")
    args = parser.parse_args()
    run_normalize(dry_run=args.dry_run)
