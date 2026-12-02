r"""
Absensi/shift hanya untuk staf toko (role store_staff). Idempoten, ada --dry-run.
  1. menghapus baris oas__staff_shifts milik akun selain store_staff
  2. mengosongkan oas__staff.employee_code pada akun selain store_staff
  3. menghapus shift lama bermode online_cs (absensi hanya di toko)

  .\venv\Scripts\python.exe scripts\restrict_attendance_store_staff.py --dry-run
  .\venv\Scripts\python.exe scripts\restrict_attendance_store_staff.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app
from app.extensions import db
from app.models.models import OASStaff, OASStaffShift
from app.security import ROLE_STORE_STAFF

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()
tag = "DRY" if args.dry_run else "UBAH"

app = create_app()
with app.app_context():
    others = {s.id: s for s in OASStaff.query.filter(OASStaff.role != ROLE_STORE_STAFF).all()}

    online = OASStaffShift.query.filter_by(shift_mode="online_cs").order_by(OASStaffShift.id).all()
    for s in online:
        print(f"[{tag}] hapus shift online #{s.id} ({s.staff.name}, {s.clock_in_at:%Y-%m-%d})")
        if not args.dry_run:
            db.session.delete(s)
    if not args.dry_run:
        db.session.flush()

    shifts = OASStaffShift.query.filter(OASStaffShift.staff_id.in_(list(others))).all()
    for s in shifts:
        print(f"[{tag}] hapus shift #{s.id} ({others[s.staff_id].name})")
        if not args.dry_run:
            db.session.delete(s)

    coded = [s for s in others.values() if s.employee_code]
    for s in coded:
        print(f"[{tag}] kosongkan kode karyawan {s.name} ({s.role})")
        if not args.dry_run:
            s.employee_code = None

    if not args.dry_run:
        db.session.commit()
    print(f"Shift online: {len(online)}, shift non-staf-toko: {len(shifts)}, kode dikosongkan: {len(coded)}.")
