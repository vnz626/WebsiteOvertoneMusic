r"""
Migrasi idempoten untuk OAS otomasi kantor: membuat tabel baru bila belum ada.
Tidak mengubah tabel lain dan tidak mengisi data.

  .\venv\Scripts\python.exe scripts\migrate_oas_automation.py --dry-run
  .\venv\Scripts\python.exe scripts\migrate_oas_automation.py
"""
import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("EIS_SCHEDULER_ENABLED", "false")

from sqlalchemy import inspect

from app import create_app
from app.extensions import db
from app.models.oas_models import (
    OASDocument,
    OASLeaveRequest,
    OASMemo,
    OASMemoRead,
    OASShiftSchedule,
    OASTask,
)

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()

app = create_app()
with app.app_context():
    insp = inspect(db.engine)
    # urutan mengikuti ketergantungan foreign key
    for model in (OASLeaveRequest, OASShiftSchedule, OASDocument, OASMemo, OASMemoRead, OASTask):
        name = model.__tablename__
        if insp.has_table(name):
            print(f"[LEWAT] tabel {name} sudah ada")
        elif args.dry_run:
            print(f"[DRY] buat tabel {name}")
        else:
            model.__table__.create(db.engine, checkfirst=True)
            print(f"[BUAT] tabel {name}")
    print("Selesai.")
