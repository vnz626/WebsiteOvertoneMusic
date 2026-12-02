r"""
Migrasi idempoten untuk impor AHP multi-penilai:
  - tabel dss__ahp_raters dan dss__ahp_rater_values (dibuat jika belum ada)
  - kolom dss__sessions.rater_count (nullable, ditambah jika belum ada)
Tidak mengubah dss__ahp_matrices maupun tabel yang dipakai TOPSIS.

  .\venv\Scripts\python.exe scripts\migrate_dss_ahp_raters.py --dry-run
  .\venv\Scripts\python.exe scripts\migrate_dss_ahp_raters.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import inspect, text

from app import create_app
from app.extensions import db
from app.models.models import DSSAHPActiveMeta, DSSAHPRater, DSSAHPRaterValue

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()

app = create_app()
with app.app_context():
    insp = inspect(db.engine)
    for model in (DSSAHPRater, DSSAHPRaterValue, DSSAHPActiveMeta):
        name = model.__tablename__
        if insp.has_table(name):
            print(f"[LEWAT] tabel {name} sudah ada")
        elif args.dry_run:
            print(f"[DRY] buat tabel {name}")
        else:
            model.__table__.create(db.engine, checkfirst=True)
            print(f"[BUAT] tabel {name}")

    cols = {c["name"] for c in insp.get_columns("dss__sessions")}
    if "rater_count" in cols:
        print("[LEWAT] kolom dss__sessions.rater_count sudah ada")
    elif args.dry_run:
        print("[DRY] tambah kolom dss__sessions.rater_count")
    else:
        with db.engine.begin() as conn:
            conn.execute(text("ALTER TABLE dss__sessions ADD COLUMN rater_count INT NULL"))
        print("[UBAH] kolom dss__sessions.rater_count ditambahkan")

    # --- penilaian form internal: kolom baru pada dss__ahp_raters ---
    def step(label, sql):
        if args.dry_run:
            print(f"[DRY] {label}")
        else:
            with db.engine.begin() as conn:
                conn.execute(text(sql))
            print(f"[UBAH] {label}")

    insp = inspect(db.engine)
    rater_cols = {c["name"] for c in insp.get_columns("dss__ahp_raters")}
    if "source" not in rater_cols:
        step("tambah kolom source", "ALTER TABLE dss__ahp_raters ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'csv'")
    if "status" not in rater_cols:
        step("tambah kolom status", "ALTER TABLE dss__ahp_raters ADD COLUMN status VARCHAR(12) NOT NULL DEFAULT 'submitted'")
    if "staff_id" not in rater_cols:
        step("tambah kolom staff_id (+FK, unik)", "ALTER TABLE dss__ahp_raters ADD COLUMN staff_id INT NULL, "
             "ADD UNIQUE INDEX uq_dss_ahp_raters_staff (staff_id), "
             "ADD CONSTRAINT fk_dss_ahp_raters_staff FOREIGN KEY (staff_id) REFERENCES oas__staff(id) ON DELETE SET NULL")
    if "updated_at" not in rater_cols:
        step("tambah kolom updated_at", "ALTER TABLE dss__ahp_raters ADD COLUMN updated_at DATETIME NULL")

    # nama tidak lagi unik (nama form berasal dari akun, bisa sama dengan nama CSV)
    for idx in insp.get_indexes("dss__ahp_raters"):
        if idx["column_names"] == ["name"] and idx.get("unique"):
            step(f"ubah indeks {idx['name']} menjadi non-unik",
                 f"ALTER TABLE dss__ahp_raters DROP INDEX `{idx['name']}`, ADD INDEX `{idx['name']}` (name)")
    print("Selesai.")
