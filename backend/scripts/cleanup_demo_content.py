"""Script pembersihan konten & data demo Focalpoint.pro (Tahap 2 — Bagian 5).

Aturan ketat:
- Hanya melakukan UPDATE (tidak pernah DELETE, DROP TABLE, atau INSERT).
- Idempoten: aman dijalankan berkali-kali; run kedua menghasilkan 0 perubahan.
- Mendukung flag `--dry-run` untuk mencetak rencana perubahan tanpa commit.
"""

import argparse
import os
import re
import sys

# Pastikan root backend ada di sys.path agar `from app import create_app` berhasil
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import (
    KMSArticle,
    KMSFaq,
    OASAnnouncement,
    OASStaff,
    OASSystemSetting,
    TPSCustomer,
    TPSOrder,
    TPSProductReview,
    TPSProductVariant,
    TPSPurchaseOrder,
    TPSStoreBranch,
)

# Pemetaan tetap nama asli ke nama fiktif yang konsisten
NAME_MAP = {
    "Joko Anwar Director": "Raka Pratama",
    "Joko Anwar": "Raka Pratama",
    "Angga Dwimas Sasongko": "Dimas Mahendra",
    "Fajar Nugros": "Fajar Santoso",
    "Yandy Laurens": "Yuda Wicaksono",
    "Timo Tjahjanto": "Tama Wijaya",
}

BRANCH_NAME_MAP = {
    "Overtone Central Distribution Center - Cikarang": "Focalpoint.pro — Gudang Pusat Cikarang",
    "Overtone Pro Cinema Store — Senayan City (Jakarta Pusat)": "Focalpoint.pro — Senayan City",
    "Overtone Pro Cinema Store — PIK Avenue (Jakarta Utara)": "Focalpoint.pro — PIK Avenue",
    "Overtone Pro Cinema Store — Dago (Bandung)": "Focalpoint.pro — Dago Bandung",
    "Overtone Pro Cinema Store — Tunjungan Plaza 6 (Surabaya)": "Focalpoint.pro — Tunjungan Plaza 6",
    "Overtone Pro Cinema Store — Seminyak (Bali)": "Focalpoint.pro — Seminyak Bali",
}

TEXT_REPLACEMENTS = [
    ("Joko Anwar Director", "Raka Pratama"),
    ("Joko Anwar", "Raka Pratama"),
    ("Angga Dwimas Sasongko", "Dimas Mahendra"),
    ("Fajar Nugros", "Fajar Santoso"),
    ("Yandy Laurens", "Yuda Wicaksono"),
    ("Timo Tjahjanto", "Tama Wijaya"),
    ("Overtone Pro Cinema Store - PT Overtone Retail Nusantara", "Focalpoint.pro — PT Focalpoint Retail Nusantara"),
    ("PT Overtone Retail Nusantara", "PT Focalpoint Retail Nusantara"),
    ("Overtone Pro Cinema & Broadcast Gear", "Focalpoint.pro"),
    ("Overtone Pro Cinema Store", "Focalpoint.pro"),
    ("Overtone Music Store", "Focalpoint.pro"),
    ("Overtone Offline Store", "Focalpoint.pro"),
    ("Overtone Cinema Retail", "Focalpoint.pro"),
    ("Overtone Store", "Focalpoint.pro"),
    (
        "QC kalibrasi sensor dari Overtone bersih tanpa setitik debu pun.",
        "Unit kamera diterima dalam kondisi baik dan siap digunakan.",
    ),
    ("Swee Lee Pay", "Focalpoint Pay (Simulasi)"),
    ("Swee Lee", "Focalpoint.pro"),
    ("QRIS Overtone", "QRIS Focalpoint"),
    ("Cleanroom Sensor Tech Bench", "Meja Uji Sensor Showroom"),
    ("Cleanroom Tech Bench", "Meja Uji Sensor Showroom"),
    ("Cleanroom Bench", "Meja Uji Showroom"),
    ("cleanroom/showroom/gudang", "showroom/gudang"),
    ("cleanroom class ISO 7", "ruang uji tertutup"),
    ("cleanroom test bench", "meja uji sensor"),
    ("Cleanroom Testing", "Uji Unit di Showroom"),
    ("10-Point Sensor Calibration & Firmware QC", "Pemeriksaan Kelengkapan & Firmware"),
    ("10-Point Sensor Calibration", "Pemeriksaan Sensor"),
    ("10-point sensor calibration & QC", "pemeriksaan kelengkapan unit"),
    ("Double Bubble Wrap Anti-Statis", "Bubble Wrap Pelindung"),
    ("garansi resmi distributor", "garansi resmi merek"),
    ("Garansi Resmi Distributor", "Garansi Resmi Merek"),
    ("Garansi resmi distributor", "Garansi resmi merek"),
    ("distributor resmi", "pemasok resmi"),
    ("Distributor Resmi", "Pemasok Resmi"),
]

REGEX_REPLACEMENTS = [
    (re.compile(r"\bCleanroom\b"), "Ruang Uji"),
    (re.compile(r"\bcleanroom\b"), "ruang uji"),
    (re.compile(r"\b10-point\b", re.IGNORECASE), "pemeriksaan"),
    (re.compile(r"\bAnti-Statis\b"), "Pelindung"),
    (re.compile(r"\banti-statis\b"), "pelindung"),
    (re.compile(r"\bInstrumen Musik\b"), "Peralatan Kamera"),
    (re.compile(r"\binstrumen musik\b"), "peralatan kamera"),
    (re.compile(r"\bMusisi\b"), "Pelanggan"),
    (re.compile(r"\bmusisi\b"), "pelanggan"),
    # Ganti "Overtone" yang bukan email (@overtone.id) atau nama DB (overtone_store)
    (re.compile(r"(?<![@.])\bOvertone\b(?!_store|\.id|\.test)", re.IGNORECASE), "Focalpoint"),
]


def clean_text(value):
    if value is None or not isinstance(value, str):
        return value
    updated = value
    for old, new in TEXT_REPLACEMENTS:
        updated = updated.replace(old, new)
    for pattern, repl in REGEX_REPLACEMENTS:
        updated = pattern.sub(repl, updated)
    return updated


def clean_branch_name(value):
    if not value:
        return value
    if value in BRANCH_NAME_MAP:
        return BRANCH_NAME_MAP[value]
    return clean_text(value)


def _migrate_email(value: str | None) -> str | None:
    if not value:
        return value
    s = value.strip()
    for suffix in ("@guest.overtone.id", "@overtone.id"):
        if s.lower().endswith(suffix):
            local = s[: -len(suffix)]
            new_suffix = "@guest.focalpoint.pro" if "guest" in suffix else "@focalpoint.pro"
            return f"{local}{new_suffix}"
    return value


def run_cleanup(dry_run=False):
    app = create_app()
    planned = []

    with app.app_context():
        # 0. oas__staff.email (@overtone.id -> @focalpoint.pro, username tetap)
        for st in OASStaff.query.order_by(OASStaff.id.asc()).all():
            new_email = _migrate_email(st.email)
            if new_email != st.email:
                planned.append(("oas__staff", st.id, "email", st.email, new_email))
                st.email = new_email

        # 1. tps__customers.name & email
        for c in TPSCustomer.query.order_by(TPSCustomer.id.asc()).all():
            new_name = NAME_MAP.get(c.name) or clean_text(c.name)
            if new_name != c.name:
                planned.append(("tps__customers", c.id, "name", c.name, new_name))
                c.name = new_name

            new_email = _migrate_email(c.email)
            if new_email != c.email:
                planned.append(("tps__customers", c.id, "email", c.email, new_email))
                c.email = new_email

        # 2. tps__orders.buyer_name, buyer_email & payment_method (invoice_code lama TIDAK diubah)
        for o in TPSOrder.query.order_by(TPSOrder.id.asc()).all():
            new_buyer = NAME_MAP.get(o.buyer_name) or clean_text(o.buyer_name)
            if new_buyer != o.buyer_name:
                planned.append(("tps__orders", o.id, "buyer_name", o.buyer_name, new_buyer))
                o.buyer_name = new_buyer

            new_b_email = _migrate_email(o.buyer_email)
            if new_b_email != o.buyer_email:
                planned.append(("tps__orders", o.id, "buyer_email", o.buyer_email, new_b_email))
                o.buyer_email = new_b_email

            new_pm = clean_text(o.payment_method)
            if new_pm != o.payment_method:
                planned.append(("tps__orders", o.id, "payment_method", o.payment_method, new_pm))
                o.payment_method = new_pm

        # 3. tps__store_branches.name
        for b in TPSStoreBranch.query.order_by(TPSStoreBranch.id.asc()).all():
            new_bname = clean_branch_name(b.name)
            if new_bname != b.name:
                planned.append(("tps__store_branches", b.id, "name", b.name, new_bname))
                b.name = new_bname

        # 4. tps__product_reviews: variant_name tidak cocok dikosongkan; bersihkan title/comment
        variants_by_product = {}
        for v in TPSProductVariant.query.all():
            variants_by_product.setdefault(v.product_id, set()).add(v.variant_name)

        for rev in TPSProductReview.query.order_by(TPSProductReview.id.asc()).all():
            valid_variants = variants_by_product.get(rev.product_id, set())
            if rev.variant_name and rev.variant_name not in valid_variants:
                planned.append(
                    ("tps__product_reviews", rev.id, "variant_name", rev.variant_name, None)
                )
                rev.variant_name = None

            new_title = clean_text(rev.title)
            if new_title != rev.title:
                planned.append(("tps__product_reviews", rev.id, "title", rev.title, new_title))
                rev.title = new_title

            new_comment = clean_text(rev.comment)
            if new_comment != rev.comment:
                planned.append(
                    ("tps__product_reviews", rev.id, "comment", rev.comment, new_comment)
                )
                rev.comment = new_comment

        # 5. kms__articles
        for art in KMSArticle.query.order_by(KMSArticle.id.asc()).all():
            for field in ("title", "excerpt", "content"):
                old_val = getattr(art, field)
                new_val = clean_text(old_val)
                if new_val != old_val:
                    planned.append(("kms__articles", art.id, field, old_val, new_val))
                    setattr(art, field, new_val)

        # 6. kms__faqs
        for faq in KMSFaq.query.order_by(KMSFaq.id.asc()).all():
            for field in ("question", "answer"):
                old_val = getattr(faq, field)
                new_val = clean_text(old_val)
                if new_val != old_val:
                    planned.append(("kms__faqs", faq.id, field, old_val, new_val))
                    setattr(faq, field, new_val)

        # 7. tps__purchase_orders.notes & oas__system_settings / oas__announcements
        for po in TPSPurchaseOrder.query.order_by(TPSPurchaseOrder.id.asc()).all():
            new_notes = clean_text(po.notes)
            if new_notes != po.notes:
                planned.append(("tps__purchase_orders", po.id, "notes", po.notes, new_notes))
                po.notes = new_notes

        for setting in OASSystemSetting.query.order_by(OASSystemSetting.id.asc()).all():
            new_val = clean_text(setting.setting_value)
            if new_val != setting.setting_value:
                planned.append(
                    ("oas__system_settings", setting.id, "setting_value", setting.setting_value, new_val)
                )
                setting.setting_value = new_val

        for ann in OASAnnouncement.query.order_by(OASAnnouncement.id.asc()).all():
            for field in ("title", "content"):
                old_val = getattr(ann, field)
                new_val = clean_text(old_val)
                if new_val != old_val:
                    planned.append(("oas__announcements", ann.id, field, old_val, new_val))
                    setattr(ann, field, new_val)

        mode = "DRY-RUN" if dry_run else "APPLY"
        print(f"[{mode}] Total perubahan terdeteksi: {len(planned)}")
        for table, row_id, col, old_val, new_val in planned:
            old_preview = (str(old_val)[:70] + "...") if old_val and len(str(old_val)) > 70 else old_val
            new_preview = (str(new_val)[:70] + "...") if new_val and len(str(new_val)) > 70 else new_val
            print(f"  - {table}#{row_id}.{col}: {old_preview!r} -> {new_preview!r}")

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Tidak ada perubahan yang disimpan ke database.")
        else:
            db.session.commit()
            print(f"[APPLY] {len(planned)} perubahan berhasil disimpan ke database.")

    return len(planned)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Bersihkan konten dan data demo Focalpoint.pro (UPDATE-only).")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Tampilkan rencana perubahan tanpa menyimpan ke database.",
    )
    args = parser.parse_args()
    run_cleanup(dry_run=args.dry_run)
