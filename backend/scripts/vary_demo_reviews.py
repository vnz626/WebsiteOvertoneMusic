"""
Script idempoten untuk memvariasikan rating & ulasan produk fiktif (Tahap 1 — Bagian 1.6).

Aturan:
- Hanya mengubah baris `tps__product_reviews` milik pelanggan fiktif (`@focalpoint.pro` atau 5 akun demo).
- Distribusi target (~26 ulasan): ~60% 5*, ~25% 4*, ~10% 3*, ~5% 2*.
- Seed acak tetap agar deterministik & idempoten; mendukung `--dry-run`.

Jalankan dari folder backend:
    venv\\Scripts\\python.exe scripts/vary_demo_reviews.py --dry-run
    venv\\Scripts\\python.exe scripts/vary_demo_reviews.py
"""
import argparse
import os
import random
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models.models import TPSCustomer, TPSProduct, TPSProductReview

SEED = 202612

# Komentar natural Bahasa Indonesia per rentang bintang & kategori (fiktif, konstruktif pada produk, tanpa superlatif)
COMMENTS_BY_RATING = {
    2: {
        "Cinema & Mirrorless Cameras": [
            "Saat merekam 4K frame rate tinggi di luar ruangan yang terik, bodi kamera terasa cukup cepat hangat setelah 35 menit. Struktur menunya juga agak padat sehingga butuh waktu penyesuaian di awal.",
            "Daya tahan baterai bawaan terasa pas-pasan untuk pengambilan gambar seharian sehingga wajib menyiapkan baterai cadangan. Pengaturan tombol custom juga masih terasa membingungkan bagi pengguna baru.",
        ],
        "Cinema & Prime Lenses": [
            "Bobot lensa cukup terasa saat dipasang berjam-jam di gimbal ringan, sehingga perlu penyeimbangan ulang. Cincin fokus terasa agak kesat saat dipakai di suhu ruang ber-AC dingin.",
        ],
        "Gimbals & Camera Stabilizers": [
            "Proses kalibrasi keseimbangan awal memakan waktu lebih lama ketika kamera dipasangi mikrofon dan kabel HDMI tambahan. Tas bawaannya terasa sempit bila rig tidak dilepas.",
        ],
        "Studio & Cinema Lighting": [
            "Kipas pendingin masih terdengar tipis saat dipakai pada ruangan hening dengan mikrofon kondensor dekat objek. Kabel adaptor dayanya terasa agak kaku saat digulung.",
        ],
        "Wireless & Broadcast Audio": [
            "Klip pengait bodi pemancar terasa agak longgar pada kain kemeja tipis sehingga perlu penempatan hati-hati. Kabel TRS bawaan juga tergolong pendek untuk beberapa dudukan rig.",
        ],
        "Monitors & Field Recorders": [
            "Layar cukup reflektif di bawah sinar matahari langsung jika tidak memakai sunhood tambahan. Paket penjualan belum menyertakan baterai NP-F dan kabel HDMI lock.",
        ],
    },
    3: {
        "Cinema & Mirrorless Cameras": [
            "Hasil warna dan detail gambar tergolong baik, namun baterai bawaan cepat turun saat perekaman video panjang. Layar lipatnya juga masih terasa kecil untuk memantau fokus manual tanpa monitor luar.",
            "Kualitas rekaman internal sudah memadai untuk produksi kecil, hanya saja bodi tanpa kipas eksternal menghangat di ruangan minim sirkulasi. Aksesori pengisi daya ganda harus dibeli terpisah.",
        ],
        "Cinema & Prime Lenses": [
            "Ketajaman di bukaan terbesar cukup baik, tetapi fokus bernapas (focus breathing) masih terlihat saat perpindahan jarak jauh ke dekat. Pouch lensa bawaannya terasa tipis.",
        ],
        "Gimbals & Camera Stabilizers": [
            "Motor stabilisasi cukup kuat menahan bodi mirrorless, namun menu layar kecilnya agak lambat merespons saat kondisi tangan memakai sarung tangan.",
        ],
        "Studio & Cinema Lighting": [
            "Intensitas cahaya merata, tetapi reflektor standar bawaan menghasilkan sudut sebar yang agak keras jika tidak ditambah diffuser. Tombol putar pengaturannya terasa sedikit goyang.",
        ],
        "Wireless & Broadcast Audio": [
            "Jarak transmisi stabil di ruang terbuka, tetapi di lokasi penuh sinyal Wi-Fi padat kadang muncul gangguan sesaat. Aksesori windscreen bulu belum terpasang kuat bila tertiup angin kencang.",
        ],
        "Monitors & Field Recorders": [
            "Waveform dan false color berfungsi baik, hanya konsumsi dayanya cukup boros saat kecerahan layar disetel penuh di luar ruang.",
        ],
    },
    4: {
        "Cinema & Mirrorless Cameras": [
            "Autofokus akurat mengikuti subjek bergerak dan warna skin tone mudah disesuaikan di pascaproduksi. Satu catatannya adalah menu pengaturan codec cukup dalam sehingga perlu disimpan ke custom dial.",
            "Kualitas dynamic range membantu di kondisi pencahayaan kontras tinggi dan port audio sudah lengkap. Posisi pintu kartu memori terasa agak sempit saat kamera terpasang pada baseplate.",
        ],
        "Cinema & Prime Lenses": [
            "Ketajaman dari tengah hingga tepi frame konsisten dan ring fokus terasa presisi untuk penarikan fokus manual. Ukurannya sedikit panjang sehingga perlu penyesuaian di tas kamera.",
            "Konstruksi bodi logam kokoh dan bokeh terlihat rapi di berbagai bukaan. Beratnya membuat penggunaan handheld lama lebih nyaman memakai top handle.",
        ],
        "Gimbals & Camera Stabilizers": [
            "Pergeseran sumbu terasa halus dan kunci aksis otomatis mempercepat jeda antar adegan. Aplikasi pendampingnya sesekali perlu disambungkan ulang saat berpindah mode vertikal.",
        ],
        "Studio & Cinema Lighting": [
            "Keluaran cahaya stabil tanpa kedip dan kontrol temperatur warna akurat saat dipadukan dengan lampu set lain. Adaptor kontrolernya sedikit berat bila digantung di stand ringan.",
        ],
        "Wireless & Broadcast Audio": [
            "Rekaman cadangan 32-bit float internal membantu menyelamatkan suara saat terjadi lonjakan volume tak terduga. Layar unit penerima cukup jelas meski ukuran teks statusnya agak kecil.",
        ],
        "Monitors & Field Recorders": [
            "Monitoring fokus terbantu dengan fitur peaking dan LUT preview yang responsif. Bodi aluminiumnya menghangat setelah dipakai lebih dari dua jam terus-menerus.",
        ],
    },
    5: {
        "Cinema & Mirrorless Cameras": [
            "Performa low-light bersih hingga ISO tinggi dan manajemen panas bodi berjalan stabil selama syuting wawancara berjam-jam. Ergonomi tombol rekam mudah dijangkau dengan rig bahu.",
            "Perekaman 10-bit 4:2:2 memberi ruang koreksi warna yang luas untuk kebutuhan produksi komersial. Kelengkapan port monitor dan audio langsung siap dipakai di lapangan.",
        ],
        "Cinema & Prime Lenses": [
            "Reproduksi warna selaras antar jajaran seri lensa sehingga proses penyamaan warna di editing lebih cepat. Putaran cincin iris tanpa klik halus untuk transisi eksposur.",
        ],
        "Gimbals & Camera Stabilizers": [
            "Mampu menjaga kestabilan kamera sinema ringkas plus lensa zoom standar dengan minim getaran saat adegan berjalan cepat. Baterai gagang bertahan cukup untuk satu hari produksi penuh.",
        ],
        "Studio & Cinema Lighting": [
            "Temperatur warna konsisten sepanjang sesi syuting dan sistem penguncian Bowens kokoh menahan softbox berukuran besar. Kontrol jarak jauh via aplikasi responsif.",
        ],
        "Wireless & Broadcast Audio": [
            "Sinyal suara jernih tanpa noise latar berlebih saat merekam dialog di ruang kerja. Casing pengisi daya menjaga seluruh unit tetap siap pakai dalam satu tempat.",
        ],
        "Monitors & Field Recorders": [
            "Akurasi warna layar membantu memverifikasi eksposur di set sebelum masuk ke penyuntingan. Perekaman langsung ke SSD berjalan lancar tanpa frame drop.",
        ],
    },
}


def run_vary(dry_run: bool = False) -> None:
    app = create_app()
    rng = random.Random(SEED)

    with app.app_context():
        reviews = (
            TPSProductReview.query.join(TPSCustomer, TPSProductReview.customer_id == TPSCustomer.id)
            .join(TPSProduct, TPSProductReview.product_id == TPSProduct.id)
            .order_by(TPSProductReview.id.asc())
            .all()
        )
        n = len(reviews)
        if n == 0:
            print("Tidak ada ulasan untuk divariasikan.")
            return

        # Target distribusi ~60% (5*), ~25% (4*), ~10% (3*), ~5% (2*)
        n2 = max(1, round(n * 0.05))
        n3 = max(2, round(n * 0.10))
        n4 = max(5, round(n * 0.25))
        n5 = max(1, n - (n2 + n3 + n4))
        pool = [5] * n5 + [4] * n4 + [3] * n3 + [2] * n2
        pool = pool[:n]
        while len(pool) < n:
            pool.append(5)

        indices = list(range(n))
        rng.shuffle(indices)

        changes = []
        cat_counters: dict[tuple[int, str], int] = {}

        for slot_idx, rev_idx in enumerate(indices):
            rev = reviews[rev_idx]
            cust = rev.customer
            prod = rev.product
            # Pastikan hanya pelanggan fiktif (bukan email personal nyata di luar demo)
            email = (cust.email or "").lower()
            if not (email.endswith("@focalpoint.pro") or email.endswith("@overtone.id") or cust.id <= 10):
                continue

            new_rating = pool[slot_idx]
            cat = prod.category if prod else "Cinema & Mirrorless Cameras"
            options = COMMENTS_BY_RATING[new_rating].get(cat) or next(iter(COMMENTS_BY_RATING[new_rating].values()))
            c_idx = cat_counters.get((new_rating, cat), 0)
            cat_counters[(new_rating, cat)] = c_idx + 1
            new_comment = options[c_idx % len(options)]

            if rev.rating != new_rating or rev.comment != new_comment:
                changes.append((rev.id, prod.name if prod else "-", rev.rating, new_rating, new_comment))
                rev.rating = new_rating
                rev.comment = new_comment

        counts = {r: sum(1 for rv in reviews if rv.rating == r) for r in (5, 4, 3, 2, 1)}
        print(f"Total ulasan diproses: {n} | Perubahan: {len(changes)}")
        print(
            "Distribusi rating sesudah: "
            + ", ".join(f"{k}*={v} ({v/n*100:.1f}%)" for k, v in counts.items() if v > 0)
        )
        for rid, pname, old_r, new_r, cmt in changes[:10]:
            print(f"  - #{rid} [{pname}] {old_r}* -> {new_r}*: {cmt[:72]}...")
        if len(changes) > 10:
            print(f"  ... dan {len(changes) - 10} ulasan lainnya.")

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Perubahan ulasan di-rollback.")
            return

        db.session.commit()
        print("[COMMIT] Variasi rating dan ulasan berhasil disimpan.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Variasikan rating & komentar ulasan demo (2*-5*).")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau tanpa menyimpan ke DB")
    args = parser.parse_args()
    run_vary(dry_run=args.dry_run)
