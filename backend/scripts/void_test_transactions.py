r"""
Batalkan order uji tanpa DELETE: status order -> cancelled, pembayaran -> refunded,
stok dikembalikan lewat apply_stock_movement (tipe return_restock). Idempoten.

Penggunaan:
  .\venv\Scripts\python.exe scripts\void_test_transactions.py --dry-run
  .\venv\Scripts\python.exe scripts\void_test_transactions.py
  .\venv\Scripts\python.exe scripts\void_test_transactions.py --invoice FP-XXXX
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app
from app.extensions import db
from app.models.models import TPSInventoryLog, TPSOrder
from app.services.inventory_service import apply_stock_movement

DEFAULT_INVOICES = ["FP-20261202-EF3850"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--invoice", action="append", help="kode invoice yang dibatalkan (boleh berulang)")
    args = ap.parse_args()
    invoices = args.invoice or DEFAULT_INVOICES

    app = create_app()
    with app.app_context():
        for code in invoices:
            o = TPSOrder.query.filter_by(invoice_code=code).first()
            if not o:
                print(f"[LEWAT] {code}: tidak ditemukan")
                continue
            already_restocked = TPSInventoryLog.query.filter_by(
                reference_id=code, change_type="return_restock"
            ).first()
            if o.order_status == "cancelled" and already_restocked:
                print(f"[LEWAT] {code}: sudah dibatalkan & stok sudah dikembalikan")
                continue
            print(
                f"[{'DRY' if args.dry_run else 'UBAH'}] {code}: status {o.order_status}/{o.payment_status} "
                f"-> cancelled/refunded; stok varian {o.variant_id} +{o.quantity}"
            )
            if args.dry_run:
                continue
            o.order_status = "cancelled"
            if o.payment_status == "paid":
                o.payment_status = "refunded"
            if o.variant_id and not already_restocked:
                apply_stock_movement(
                    variant_id=o.variant_id,
                    qty_delta=o.quantity,
                    movement_type="return_restock",
                    reference_code=code,
                    branch_id=o.pickup_branch_id,
                    note=f"Pembatalan order uji gladi. Invoice: {code}",
                )
            db.session.commit()
        print("Selesai.")


if __name__ == "__main__":
    main()
