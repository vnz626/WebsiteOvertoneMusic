r"""
Kode karyawan untuk check-in kasir/presensi. Idempoten, ada --dry-run.
  1. oas__staff.employee_code (VARCHAR(10), unik, nullable)
  2. oas__staff_shifts.responsible_staff_id (FK ke oas__staff, nullable)
  3. mengisi kode untuk akun yang belum punya (tidak menimpa kode yang sudah ada)

  .\venv\Scripts\python.exe scripts\migrate_employee_codes.py --dry-run
  .\venv\Scripts\python.exe scripts\migrate_employee_codes.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import inspect, text

from app import create_app
from app.extensions import db
from app.models.models import OASStaff

# email -> kode karyawan (format F001); hanya staf toko, karena absensi hanya untuk mereka
CODES = {
    "store@focalpoint.pro": "F005",
    "store2@focalpoint.pro": "F006",
}

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()

app = create_app()
with app.app_context():
    insp = inspect(db.engine)

    def step(label, sql):
        if args.dry_run:
            print(f"[DRY] {label}")
        else:
            with db.engine.begin() as conn:
                conn.execute(text(sql))
            print(f"[UBAH] {label}")

    staff_cols = {c["name"] for c in insp.get_columns("oas__staff")}
    if "employee_code" not in staff_cols:
        step("tambah oas__staff.employee_code (unik)",
             "ALTER TABLE oas__staff ADD COLUMN employee_code VARCHAR(10) NULL, "
             "ADD UNIQUE INDEX uq_oas_staff_employee_code (employee_code)")
    else:
        print("[LEWAT] oas__staff.employee_code sudah ada")

    shift_cols = {c["name"] for c in insp.get_columns("oas__staff_shifts")}
    if "responsible_staff_id" not in shift_cols:
        step("tambah oas__staff_shifts.responsible_staff_id (FK)",
             "ALTER TABLE oas__staff_shifts ADD COLUMN responsible_staff_id INT NULL, "
             "ADD CONSTRAINT fk_shift_responsible FOREIGN KEY (responsible_staff_id) "
             "REFERENCES oas__staff(id) ON DELETE SET NULL")
    else:
        print("[LEWAT] oas__staff_shifts.responsible_staff_id sudah ada")

    # kode angka lama (format sebelumnya) dikosongkan agar diisi ulang dengan format F001
    if "employee_code" in staff_cols or not args.dry_run:
        old_codes = [x for x in OASStaff.query.filter(OASStaff.employee_code.isnot(None)).all()
                     if not x.employee_code.startswith("F")]
        for x in old_codes:
            new_code = CODES.get(x.email.lower())
            if not new_code:
                n = max([int(c[1:]) for c in CODES.values()]
                        + [int(o.employee_code[1:]) for o in OASStaff.query.filter(OASStaff.employee_code.like("F%")).all()])
                new_code = f"F{n + 1:03d}"
            print(f"[{'DRY' if args.dry_run else 'UBAH'}] {x.name}: kode lama -> {new_code}")
            if not args.dry_run:
                x.employee_code = new_code
                db.session.commit()

    if args.dry_run and "employee_code" not in staff_cols:
        for email, code in CODES.items():
            print(f"[DRY] isi kode {email} -> {code}")
    else:
        for email, code in CODES.items():
            staff = OASStaff.query.filter(db.func.lower(OASStaff.email) == email).first()
            if not staff:
                print(f"[LEWAT] akun {email} tidak ada")
            elif staff.employee_code:
                print(f"[LEWAT] {staff.name} sudah punya kode")
            elif OASStaff.query.filter_by(employee_code=code).first():
                print(f"[LEWAT] kode {code} sudah dipakai akun lain")
            elif args.dry_run:
                print(f"[DRY] {staff.name} -> {code}")
            else:
                staff.employee_code = code
                db.session.commit()
                print(f"[ISI] {staff.name} -> {code}")
    print("Selesai.")
