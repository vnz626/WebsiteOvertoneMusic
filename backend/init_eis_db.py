"""
init_eis_db.py: inisialisasi DATABASE KEDUA `focalpoint_eis` untuk EIS (Executive Information System).

Script mandiri dan idempoten. TIDAK menyentuh isi `overtone_store`, kecuali penambahan role `executive`
dan akun demo `owner@overtone.id` (lihat ensure_executive_role()). Berbeda dengan init_overtone_db.py,
script ini tidak pernah menghapus tabel database utama.

Cara pakai (dari folder backend, venv aktif):
    python init_eis_db.py --demo-history          # pertama kali
    python init_eis_db.py --reset --demo-history  # ulang dari nol (hanya DB EIS)
    python init_eis_db.py                         # sinkron ulang tanpa data simulasi

Urutan kerja:
    1. CREATE DATABASE IF NOT EXISTS focalpoint_eis
    2. --reset: drop SEMUA tabel di focalpoint_eis saja
    3. create tabel (bind "eis") + role executive & akun owner di database utama
    4. seed dim_date, dim_kpi, alert_rules
    5. ETL penuh dari overtone_store
    6. --demo-history: backfill data sintetis 12 bulan (is_synthetic = 1)
    7. hitung KPI -> seed target (dari aktual) -> hitung KPI ulang agar status vs target terisi
    8. scan alert
    9. cetak ringkasan
"""

import argparse
import os
import sys

import pymysql
from sqlalchemy import text

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.config import DB_HOST, DB_NAME, DB_PASSWORD, DB_PORT, DB_USER, EIS_DB_NAME  # noqa: E402

OWNER_EMAIL = "owner@overtone.id"
STAFF_ROLE_ENUM = "ENUM('super_admin','manager','finance','warehouse_staff','store_staff','executive') NOT NULL"

EIS_TABLES = (
    "eis_dim_date", "eis_dim_branch", "eis_dim_product", "eis_dim_kpi",
    "eis_fact_sales_daily", "eis_fact_inventory_snapshot", "eis_fact_returns_daily", "eis_fact_purchase_snapshot",
    "eis_kpi_targets", "eis_kpi_actuals", "eis_alert_rules", "eis_alerts", "eis_etl_runs",
)


def _out(msg=""):
    print(msg, flush=True)


def ensure_database(reset=False):
    """Buat database focalpoint_eis bila belum ada. Dengan reset=True hanya tabel DI DALAM focalpoint_eis yang di-drop."""
    conn = pymysql.connect(
        host=DB_HOST, port=int(DB_PORT), user=DB_USER, password=DB_PASSWORD,
        autocommit=True, charset="utf8mb4",
    )
    try:
        cur = conn.cursor()
        cur.execute(
            f"CREATE DATABASE IF NOT EXISTS `{EIS_DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        )
        cur.execute(f"USE `{EIS_DB_NAME}`;")
        if reset:
            cur.execute("SET FOREIGN_KEY_CHECKS = 0;")
            cur.execute("SHOW TABLES;")
            for (tbl,) in cur.fetchall():
                cur.execute(f"DROP TABLE IF EXISTS `{tbl}`;")
            cur.execute("SET FOREIGN_KEY_CHECKS = 1;")
    finally:
        conn.close()


def ensure_executive_role():
    """
    Satu-satunya perubahan di overtone_store: tambah 'executive' ke enum oas__staff.role
    (tanpa reset) dan sisipkan akun demo owner@overtone.id bila belum ada. Return dict status.
    """
    from app.extensions import db
    from app.models.models import OASStaff

    status = {"enum_altered": False, "owner_created": False}
    col = db.session.execute(text("SHOW COLUMNS FROM oas__staff LIKE 'role'")).one()
    if "'executive'" not in str(col[1]):
        db.session.execute(text(f"ALTER TABLE oas__staff MODIFY role {STAFF_ROLE_ENUM}"))
        db.session.commit()
        status["enum_altered"] = True

    if OASStaff.query.filter_by(email=OWNER_EMAIL).first() is None and \
            OASStaff.query.filter_by(username="owner").first() is None:
        owner = OASStaff(
            name="Owner Focalpoint Pro", username="owner", email=OWNER_EMAIL,
            role="executive", phone="08111000600", is_active=True,
        )
        owner.set_password("password123")
        db.session.add(owner)
        db.session.commit()
        status["owner_created"] = True
    return status


def table_counts():
    from app.extensions import db

    counts = {}
    with db.engines["eis"].connect() as conn:
        for t in EIS_TABLES:
            counts[t] = conn.execute(text(f"SELECT COUNT(*) FROM `{t}`")).scalar()
    return counts


def main():
    parser = argparse.ArgumentParser(description="Inisialisasi database kedua focalpoint_eis (EIS).")
    parser.add_argument("--reset", action="store_true", help="drop semua tabel di focalpoint_eis lalu bangun ulang (DB utama tidak disentuh)")
    parser.add_argument("--demo-history", action="store_true", help="isi histori 12 bulan data simulasi (is_synthetic = 1)")
    args = parser.parse_args()

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    _out("=======================================================")
    _out(f"[EIS] Inisialisasi database kedua: {EIS_DB_NAME}  (database utama: {DB_NAME}, hanya dibaca)")
    _out("=======================================================")

    _out(f"[1/9] Memastikan database `{EIS_DB_NAME}` tersedia" + (" (mode --reset: drop tabel EIS)..." if args.reset else "..."))
    ensure_database(reset=args.reset)

    from app import create_app
    from app.extensions import db

    app = create_app()
    with app.app_context():
        from app.services import eis_alerts, eis_demo, eis_etl, eis_kpi

        _out("[2/9] Membuat 13 tabel EIS (bind 'eis')...")
        db.create_all(bind_key="eis")

        _out("[3/9] Role executive & akun owner di database utama (§1.8)...")
        st = ensure_executive_role()
        _out(f"      enum diubah: {st['enum_altered']} | akun {OWNER_EMAIL} dibuat: {st['owner_created']}")

        _out("[4/9] Seed dim_date, dim_kpi, alert_rules...")
        added_dates = eis_etl.ensure_dim_date()
        n_kpi = eis_kpi.seed_kpi_catalog()
        n_rules = eis_alerts.seed_alert_rules()
        _out(f"      dim_date +{added_dates} baris | katalog KPI {n_kpi} | aturan alert baru +{n_rules}")

        _out("[5/9] ETL penuh overtone_store -> focalpoint_eis...")
        run = eis_etl.full_load(triggered_by="init_script")
        _out(f"      diekstrak {run['extracted']} | dimuat {run['loaded']} baris fakta")

        if args.demo_history:
            _out("[6/9] Backfill data histori demo (is_synthetic = 1, random seed 42)...")
            info = eis_demo.backfill_demo_history(triggered_by="init_script")
            _out(f"      penjualan {info['sales_rows']} | retur {info['returns_rows']} | stok {info['inventory_rows']} baris")
            _out(f"      rentang sintetis: {info['date_ranges']}")
        else:
            _out("[6/9] Backfill demo dilewati (tambahkan --demo-history untuk mengisi histori simulasi).")

        _out("[7/9] Hitung KPI -> seed target -> hitung ulang KPI...")
        n_first = eis_kpi.compute_range("monthly", periods_back=12, triggered_by="init_script")
        n_targets = eis_kpi.seed_demo_targets()
        n_final = eis_kpi.compute_range("monthly", periods_back=12, triggered_by="init_script")
        _out(f"      baris KPI: {n_first} (tanpa target) -> {n_final} (dengan target) | target baru +{n_targets}")

        _out("[8/9] Scan exception reporting...")
        new_alerts = eis_alerts.scan(triggered_by="init_script")
        _out(f"      alert baru: {len(new_alerts)}")
        for a in new_alerts:
            _out(f"      - [{a['severity']:8}] {a['scope_label']}: {a['message']}")

        _out("[9/9] Ringkasan jumlah baris per tabel (focalpoint_eis):")
        for table, n in table_counts().items():
            _out(f"      {table:32} {n:>8}")
        _out("=======================================================")
        _out("[EIS] Selesai. Jalankan `python verify_eis_db.py` untuk verifikasi query V1-V10.")
        _out("=======================================================")


if __name__ == "__main__":
    main()
