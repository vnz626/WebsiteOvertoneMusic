"""
Script idempoten untuk membersihkan alert basi EIS (Tahap 1 — Bagian 1.4):
- Menutup (`status='resolved'`) alert yang masih memuat teks/nama merek lama ('Overtone').
- Opsional `--close-premature-ptd`: menutup alert `achievement_pct` bulan berjalan yang
  sempat muncul sebelum `MIN_DAYS_FOR_PTD_ALERTS` (7 hari).
- Tidak mengubah skema tabel `focalpoint_eis`.

Jalankan dari folder backend:
    venv\\Scripts\\python.exe scripts/close_stale_alerts.py --dry-run
    venv\\Scripts\\python.exe scripts/close_stale_alerts.py
"""
import argparse
import os
import sys
from datetime import date, datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models.eis_models import EisAlert
from app.services.eis_alerts import MIN_DAYS_FOR_PTD_ALERTS
from app.services.eis_kpi import period_progress


def run_cleanup(dry_run: bool = False, close_premature_ptd: bool = True) -> None:
    app = create_app()
    with app.app_context():
        today = date.today()
        cur_month = today.replace(day=1)
        _, elapsed, _ = period_progress("monthly", cur_month, today)
        now = datetime.now()

        open_alerts = EisAlert.query.filter(EisAlert.status != "resolved").order_by(EisAlert.id.asc()).all()
        to_resolve = []

        for a in open_alerts:
            msg_low = (a.message or "").lower()
            scope_low = (a.scope_label or "").lower()
            reason = None
            if "overtone" in msg_low or "overtone" in scope_low:
                reason = "Ditutup otomatis: data dimensi diperbarui (nama lama)"
            elif (
                close_premature_ptd
                and elapsed < MIN_DAYS_FOR_PTD_ALERTS
                and a.period_start == cur_month
                and a.rule is not None
                and a.rule.metric == "achievement_pct"
            ):
                reason = f"Ditutup otomatis: evaluasi PTD menunggu >= {MIN_DAYS_FOR_PTD_ALERTS} hari (baru {elapsed} hari)"

            if reason:
                to_resolve.append((a, reason))

        print(f"Alert terbuka saat ini : {len(open_alerts)}")
        print(f"Akan ditutup (resolved): {len(to_resolve)}")
        for a, reason in to_resolve:
            print(f"  - [{a.alert_code}] ({a.period_start or '-'}) {a.scope_label}: {a.message} => {reason}")

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Tidak ada perubahan disimpan ke focalpoint_eis.")
            return

        for a, _ in to_resolve:
            a.status = "resolved"
            a.resolved_at = now
        db.session.commit()
        print(f"[COMMIT] {len(to_resolve)} alert basi ditutup (resolved_at={now:%Y-%m-%d %H:%M:%S}).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Tutup alert EIS basi (nama lama / PTD terlalu dini).")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau tanpa menyimpan ke DB")
    parser.add_argument("--keep-premature-ptd", action="store_true", help="Hanya tutup alert bertuliskan Overtone")
    args = parser.parse_args()
    run_cleanup(dry_run=args.dry_run, close_premature_ptd=not args.keep_premature_ptd)
