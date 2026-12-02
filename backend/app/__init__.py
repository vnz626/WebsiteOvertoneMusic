import logging
import os

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS

from .extensions import db, jwt

log = logging.getLogger(__name__)


def create_app():
    app = Flask(__name__)
    app.config.from_object("app.config.Config")

    # CORS: frontend Vite jalan di origin berbeda (localhost:5173, 5174, dll).
    allowed_origins = list(app.config.get("CORS_ORIGINS", [])) + [
        r"^http://localhost(:\d+)?$",
        r"^http://127\.0\.0\.1(:\d+)?$",
    ]
    CORS(
        app,
        resources={
            r"/api/*": {"origins": allowed_origins},
            r"/uploads/*": {"origins": allowed_origins},
        },
        supports_credentials=True,
    )

    db.init_app(app)
    jwt.init_app(app)

    # Model harus di-import sebelum create_all supaya tabelnya terdaftar.
    from .models import models      # noqa: F401  – tabel utama ticketing
    from .models import mis_models  # noqa: F401  – tabel MIS summary
    from .models import oas_models  # noqa: F401  - tabel otomasi kantor

    from .api.admin import admin_bp
    from .api.auth import auth_bp
    from .api.products import products_bp
    from .api.finance import finance_bp
    from .api.notifications import notifications_bp
    from .api.orders import orders_bp
    from .api.uploads import uploads_bp
    from .api.kms import kms_bp
    from .api.wishlist import wishlist_bp
    from .api.po import po_bp
    from .api.warehouse import warehouse_bp
    from .api.store import store_bp
    # MIS blueprints
    from .api.mis_dashboard import mis_dashboard_bp
    from .api.mis_revenue   import mis_revenue_bp
    from .api.mis_events    import mis_events_bp
    from .api.mis_tickets   import mis_tickets_bp
    # DSS blueprint
    from .api.dss import dss_bp
    # Clearance Promo & Deadstock Simulator blueprint
    from .api.clearance import clearance_bp
    # Returns & RMA blueprint (Fitur 1.5)
    from .api.returns import returns_bp
    # Manager blueprint (Katalog, Vendor, Bundles & Shifts)
    from .api.manager import manager_bp
    # ES blueprint (Subsistem ke-6: Expert System / Sistem Pakar)
    from .api.es import es_bp
    # EIS (Subsistem ke-7: Executive Information System)
    from .api.eis import eis_bp
    # OAS - otomasi kantor
    from .api.oas_approvals import oas_approvals_bp
    from .api.oas_documents import oas_documents_bp
    from .api.oas_leave import oas_leave_bp
    from .api.oas_memos import oas_memos_bp
    from .api.oas_schedules import oas_schedules_bp
    from .api.oas_tasks import oas_tasks_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(products_bp, url_prefix="/api/products")
    app.register_blueprint(orders_bp, url_prefix="/api/orders")
    app.register_blueprint(returns_bp, url_prefix="/api/returns")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")
    app.register_blueprint(manager_bp, url_prefix="/api/manager")
    app.register_blueprint(finance_bp, url_prefix="/api/finance")
    app.register_blueprint(notifications_bp, url_prefix="/api/notifications")
    app.register_blueprint(uploads_bp, url_prefix="/api/uploads")
    app.register_blueprint(kms_bp, url_prefix="/api/kms")
    app.register_blueprint(wishlist_bp, url_prefix="/api/wishlist")
    app.register_blueprint(po_bp, url_prefix="/api/po")
    app.register_blueprint(warehouse_bp, url_prefix="/api/warehouse")
    app.register_blueprint(store_bp, url_prefix="/api/store")
    app.register_blueprint(clearance_bp, url_prefix="/api/clearance")
    # MIS module – prefix /api/mis
    app.register_blueprint(mis_dashboard_bp, url_prefix="/api/mis/dashboard")
    app.register_blueprint(mis_revenue_bp,   url_prefix="/api/mis/revenue")
    app.register_blueprint(mis_events_bp,    url_prefix="/api/mis/events")
    app.register_blueprint(mis_tickets_bp,   url_prefix="/api/mis/tickets")
    # DSS module – prefix /api/dss
    app.register_blueprint(dss_bp, url_prefix="/api/dss")
    # ES module (Subsistem ke-6: Expert System) – prefix /api/es
    app.register_blueprint(es_bp, url_prefix="/api/es")
    # EIS – prefix /api/eis (role executive & super_admin)
    app.register_blueprint(eis_bp, url_prefix="/api/eis")
    # OAS - prefix /api/oas
    app.register_blueprint(oas_approvals_bp, url_prefix="/api/oas/approvals")
    app.register_blueprint(oas_documents_bp, url_prefix="/api/oas/documents")
    app.register_blueprint(oas_leave_bp, url_prefix="/api/oas/leave")
    app.register_blueprint(oas_memos_bp, url_prefix="/api/oas/memos")
    app.register_blueprint(oas_schedules_bp, url_prefix="/api/oas/schedules")
    app.register_blueprint(oas_tasks_bp, url_prefix="/api/oas/tasks")

    _init_mis_scheduler(app)
    _init_eis_scheduler(app)
    _init_oas_scheduler(app)

    # File yang di-upload (bukti bayar, poster) disajikan lewat /uploads/<nama-file>,
    # sengaja tanpa prefix /api supaya bisa langsung dipakai di <img src>.
    @app.get("/uploads/<path:filename>")
    def serve_upload(filename):
        return send_from_directory(app.config["UPLOAD_DIR"], filename)

    _register_error_handlers(app)
    _register_jwt_handlers(app)
    _register_cli(app)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok"})

    return app


def _register_error_handlers(app):
    """Selalu balas JSON, jangan halaman HTML — frontend-nya React."""

    @app.errorhandler(404)
    def not_found(_e):
        return jsonify({"message": "Endpoint tidak ditemukan"}), 404

    @app.errorhandler(405)
    def method_not_allowed(_e):
        return jsonify({"message": "Method tidak diizinkan"}), 405

    @app.errorhandler(500)
    def server_error(_e):
        db.session.rollback()
        return jsonify({"message": "Terjadi kesalahan di server"}), 500


def _register_jwt_handlers(app):
    @jwt.unauthorized_loader
    def missing_token(reason):
        return jsonify({"message": "Token tidak ditemukan", "detail": reason}), 401

    @jwt.invalid_token_loader
    def invalid_token(reason):
        return jsonify({"message": "Token tidak valid", "detail": reason}), 401

    @jwt.expired_token_loader
    def expired_token(_header, _payload):
        return jsonify({"message": "Sesi habis, silakan login ulang"}), 401


def _register_cli(app):
    @app.cli.command("init-db")
    def init_db():
        """Buat semua tabel: `flask --app run.py init-db`"""
        db.create_all(bind_key=None)  # hanya DB utama; tabel EIS dibuat oleh init_eis_db.py
        print("Tabel berhasil dibuat (termasuk tabel MIS).")

    @app.cli.command("seed")
    def seed_cmd():
        """Isi data master & demo Overtone Store: `flask --app run.py seed`"""
        from init_overtone_db import init_database
        init_database()

    @app.cli.command("mis-sync")
    def mis_sync_cmd():
        """Jalankan sinkronisasi MIS secara manual: `flask --app run.py mis-sync`"""
        from . import mis_service
        result = mis_service.run_full_sync()
        print("MIS sync selesai:", result)

    @app.cli.command("dss-seed")
    def dss_seed_cmd():
        """Isi data master DSS: `flask --app run.py dss-seed`"""
        from init_overtone_db import init_database
        init_database()


def _is_reloader_parent(app):
    """
    True bila proses ini hanyalah induk reloader Werkzeug (debug). Proses anak (WERKZEUG_RUN_MAIN=true)
    yang menjalankan aplikasi, jadi scheduler hanya boleh dimulai di sana, supaya job tidak berjalan dua kali.
    `python run.py` memanggil create_app() sebelum app.run(debug=True), sehingga app.debug belum diset;
    karena itu deteksi juga memakai nama skrip yang dijalankan.
    """
    if os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        return False
    if app.debug:
        return True
    import sys
    return os.path.basename(sys.argv[0] if sys.argv else "") == "run.py"


def _init_eis_scheduler(app):
    """ETL EIS harian pukul 01:00 WIB: ETL incremental -> hitung KPI -> scan alert -> kirim notifikasi."""
    if os.environ.get("EIS_SCHEDULER_ENABLED", "true").lower() == "false":
        log.info("[EIS] Scheduler dinonaktifkan lewat EIS_SCHEDULER_ENABLED=false.")
        return
    if _is_reloader_parent(app):
        return
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        from apscheduler.triggers.cron import CronTrigger
    except ImportError:
        log.warning("APScheduler tidak ditemukan – scheduler EIS dinonaktifkan.")
        return

    def _eis_daily_job():
        with app.app_context():
            try:
                from datetime import date
                from .services import eis_alerts, eis_etl, eis_kpi, eis_notify

                current = date.today().replace(day=1)
                eis_etl.incremental(days_back=1, triggered_by="scheduler")
                # bulan lalu ikut dihitung: penting pada tanggal 1 saat bulan baru saja ditutup
                eis_kpi.compute_kpis("monthly", eis_kpi.shift_period("monthly", current, -1), triggered_by="scheduler")
                eis_kpi.compute_kpis("monthly", current, triggered_by="scheduler")
                new_alerts = eis_alerts.scan(triggered_by="scheduler")
                sent = eis_notify.dispatch_pending()
                log.info("[EIS] Job harian selesai: %s alert baru, %s notifikasi terkirim.", len(new_alerts), sent)
            except Exception:  # pylint: disable=broad-except
                log.exception("[EIS] Job harian gagal")

    scheduler = BackgroundScheduler(daemon=True)
    scheduler.add_job(
        _eis_daily_job,
        CronTrigger(hour=1, minute=0, timezone="Asia/Jakarta"),
        id="eis_daily",
        replace_existing=True,
    )
    scheduler.start()
    app.extensions["eis_scheduler"] = scheduler
    log.warning("[EIS] Scheduler aktif (pid %s) - job harian 01:00 WIB.", os.getpid())


def _init_oas_scheduler(app):
    """Periksa tugas lewat batas waktu setiap 30 menit (juga diperiksa saat daftar tugas dibuka)."""
    if _is_reloader_parent(app):
        return
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        from apscheduler.triggers.interval import IntervalTrigger
    except ImportError:
        log.warning("APScheduler tidak ditemukan - pemeriksaan tugas terjadwal dinonaktifkan.")
        return

    def _overdue_job():
        with app.app_context():
            try:
                from .api.oas_tasks import check_overdue_tasks
                check_overdue_tasks()
            except Exception:  # pylint: disable=broad-except
                log.exception("[OAS] Pemeriksaan tugas lewat batas gagal")

    scheduler = BackgroundScheduler(daemon=True)
    scheduler.add_job(_overdue_job, IntervalTrigger(minutes=30), id="oas_overdue", replace_existing=True)
    scheduler.start()
    app.extensions["oas_scheduler"] = scheduler


def _init_mis_scheduler(app):
    """Jadwalkan sinkronisasi MIS setiap hari pukul 00:30 (tengah malam).

    Menggunakan APScheduler. Jika paket tidak tersedia, fitur ini dilewati
    dengan pesan peringatan agar tidak mengganggu server utama.
    """
    if _is_reloader_parent(app):
        return
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        from apscheduler.triggers.cron import CronTrigger
    except ImportError:
        log.warning(
            "APScheduler tidak ditemukan – sinkronisasi MIS terjadwal dinonaktifkan. "
            "Install dengan: pip install apscheduler"
        )
        return

    def _daily_sync_job():
        with app.app_context():
            try:
                from . import mis_service
                mis_service.run_full_sync()
                log.info("[MIS] Sinkronisasi harian selesai.")
            except Exception as exc:  # pylint: disable=broad-except
                log.error("[MIS] Sinkronisasi harian gagal: %s", exc)

    scheduler = BackgroundScheduler(daemon=True)
    # Jalankan setiap hari pukul 00:30 server time
    scheduler.add_job(
        _daily_sync_job,
        CronTrigger(hour=0, minute=30),
        id="mis_daily_sync",
        replace_existing=True,
    )
    scheduler.start()
    log.info("[MIS] Scheduler aktif – sinkronisasi harian dijadwalkan pukul 00:30.")
