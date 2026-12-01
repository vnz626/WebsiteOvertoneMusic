"""
Script migrasi idempoten untuk menonaktifkan rule ES domain `rma_diagnostic`
tanpa menghapus data atau menjatuhkan tabel (`is_active = 0`).

Jalankan dari folder backend:
    venv\\Scripts\\python.exe scripts/deactivate_rma_rules.py
"""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models.models import ESRule


def main():
    app = create_app()
    with app.app_context():
        active_before = ESRule.query.filter_by(domain="rma_diagnostic", is_active=True).count()
        total_rma = ESRule.query.filter_by(domain="rma_diagnostic").count()
        print(f"Sebelum update: {active_before}/{total_rma} rule rma_diagnostic aktif.")

        if active_before > 0:
            updated = ESRule.query.filter_by(domain="rma_diagnostic", is_active=True).update(
                {"is_active": False}, synchronize_session=False
            )
            db.session.commit()
            print(f"Dinonaktifkan: {updated} rule rma_diagnostic (is_active = 0).")
        else:
            print("Tidak ada perubahan diperlukan (sudah nonaktif semua).")

        active_after = ESRule.query.filter_by(domain="rma_diagnostic", is_active=True).count()
        print(f"Sesudah update: {active_after}/{total_rma} rule rma_diagnostic aktif.")


if __name__ == "__main__":
    main()
