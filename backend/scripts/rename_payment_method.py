r"""
Ganti label metode pembayaran lama 'Pembayaran Simulasi (Demo)' / 'Focalpoint Pay (Simulasi)'
menjadi 'Transfer Bank (Virtual Account)'. Idempoten.

  .\venv\Scripts\python.exe scripts\rename_payment_method.py --dry-run
  .\venv\Scripts\python.exe scripts\rename_payment_method.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app
from app.extensions import db
from app.models.models import TPSOrder

OLD = ("Pembayaran Simulasi (Demo)", "Focalpoint Pay (Simulasi)")
NEW = "Transfer Bank (Virtual Account)"

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()
app = create_app()
with app.app_context():
    rows = TPSOrder.query.filter(TPSOrder.payment_method.in_(OLD)).all()
    for o in rows:
        print(f"[{'DRY' if args.dry_run else 'UBAH'}] {o.invoice_code}: {o.payment_method} -> {NEW}")
        if not args.dry_run:
            o.payment_method = NEW
    if not args.dry_run:
        db.session.commit()
    print(f"Selesai ({len(rows)} baris).")
