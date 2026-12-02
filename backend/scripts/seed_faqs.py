r"""
Seed 2 FAQ pelanggan (Pusat Bantuan). Idempoten (berdasarkan teks pertanyaan), ada --dry-run.

  .\venv\Scripts\python.exe scripts\seed_faqs.py --dry-run
  .\venv\Scripts\python.exe scripts\seed_faqs.py
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import create_app
from app.extensions import db
from app.models.models import KMSCategory, KMSFAQ

FAQS = [
    (
        "Bagaimana cara mengambil pesanan Click & Collect di showroom?",
        "Pilih Click & Collect saat checkout dan tentukan showroom pengambilan. Setelah pembayaran lunas, Anda menerima "
        "kode pickup pada halaman konfirmasi dan di Pesanan Saya. Tunjukkan kode tersebut kepada staf showroom; staf akan "
        "memverifikasinya lalu menyerahkan barang. Pesanan berstatus selesai setelah barang diserahkan.",
    ),
    (
        "Bagaimana cara mengajukan retur atau klaim garansi?",
        "Buka Pesanan Saya, pilih pesanan yang dimaksud, lalu ajukan retur dalam 7 hari setelah barang diterima. Untuk "
        "kendala teknis, gunakan dulu Gear Troubleshooter di menu Cek Masalah Gear; hasil diagnosis dapat dilampirkan pada "
        "pengajuan. Produk bergaransi resmi 12 bulan dari merek.",
    ),
]

ap = argparse.ArgumentParser()
ap.add_argument("--dry-run", action="store_true")
args = ap.parse_args()
app = create_app()
with app.app_context():
    cat = KMSCategory.query.filter_by(name="Panduan Layanan & Garansi Cinema").first()
    for q, a in FAQS:
        if KMSFAQ.query.filter_by(question=q).first():
            print(f"[LEWAT] {q}")
            continue
        print(f"[{'DRY' if args.dry_run else 'TAMBAH'}] {q}")
        if not args.dry_run:
            db.session.add(KMSFAQ(category_id=cat.id if cat else None, question=q, answer=a, is_active=True))
    if not args.dry_run:
        db.session.commit()
    print("Selesai.")
