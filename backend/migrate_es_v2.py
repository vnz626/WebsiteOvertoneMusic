"""
Migrasi Subsistem ES v2 untuk database yang sudah berjalan (tanpa reset data lain).

Yang dilakukan:
  1. es__symptoms_facts : tambah question_text, is_entry, audience; hapus weight
  2. es__rules          : tambah priority
  3. es__conclusions    : buat tabel baru
  4. tps__return_requests: tambah es_session_code
  5. Ganti seluruh basis pengetahuan ES (fakta/rule/kesimpulan/konsultasi lama)
     dengan basis pengetahuan baru + artikel KMS troubleshooting.

Aman dijalankan berulang. Backup database terlebih dahulu.
Jalankan: venv\\Scripts\\python.exe migrate_es_v2.py
"""

from sqlalchemy import text

from app import create_app
from app.extensions import db


def _column_exists(table, column):
    return db.session.execute(text(
        "SELECT COUNT(*) FROM information_schema.COLUMNS "
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c"
    ), {"t": table, "c": column}).scalar() > 0


def _add_column(table, column, ddl):
    if not _column_exists(table, column):
        db.session.execute(text(f"ALTER TABLE `{table}` ADD COLUMN {ddl}"))
        print(f"  + {table}.{column}")


def _drop_column(table, column):
    if _column_exists(table, column):
        db.session.execute(text(f"ALTER TABLE `{table}` DROP COLUMN `{column}`"))
        print(f"  - {table}.{column}")


def migrate():
    app = create_app()
    with app.app_context():
        print("[1/3] Menyesuaikan skema tabel ES...")
        _add_column("es__symptoms_facts", "question_text", "question_text VARCHAR(255) NULL AFTER label")
        _add_column("es__symptoms_facts", "is_entry", "is_entry TINYINT(1) NOT NULL DEFAULT 0 AFTER question_text")
        _add_column("es__symptoms_facts", "audience", "audience VARCHAR(20) NOT NULL DEFAULT 'customer' AFTER is_entry")
        _drop_column("es__symptoms_facts", "weight")
        _add_column("es__rules", "priority", "priority INT NOT NULL DEFAULT 0 AFTER certainty_factor")
        _add_column("tps__return_requests", "es_session_code", "es_session_code VARCHAR(60) NULL AFTER refund_amount")
        db.session.commit()

        print("[2/3] Membuat tabel baru yang belum ada (es__conclusions)...")
        from app.models.models import ESConclusion  # noqa: F401  (registrasi model)
        db.create_all(bind_key=None)

        print("[3/3] Mengganti basis pengetahuan ES...")
        from app.services.es_knowledge_base import seed_es_knowledge_base
        seed_es_knowledge_base(db)
        print("Selesai.")


if __name__ == "__main__":
    migrate()
