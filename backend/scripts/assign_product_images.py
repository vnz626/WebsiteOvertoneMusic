"""Script pemetaan foto produk lokal dari `frontend/public/products/` (Tahap 1 — Bagian 1.4).

Aturan:
- Memindai file `.webp`, `.jpg`, `.jpeg`, `.png` di `frontend/public/products/`.
- Jika ada `<SKU>.webp` (atau prefix SKU), set `image_url = /products/<filename>`.
- Jika tidak ada foto lokal dan saat ini masih memakai URL Unsplash/eksternal yang tidak valid,
  kosongkan `image_url = None` agar frontend menampilkan placeholder kategori.
- Foto hasil unggahan admin (`/uploads/...`) dipertahankan jika file fisiknya ada atau dibiarkan aman.
- Mencetak daftar SKU yang belum memiliki foto asli.
- Idempoten & mendukung `--dry-run`.
"""

import argparse
import os
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO_ROOT = os.path.abspath(os.path.join(BACKEND_DIR, ".."))
PUBLIC_PRODUCTS_DIR = os.path.join(REPO_ROOT, "frontend", "public", "products")

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import TPSBundle, TPSProduct


ALLOWED_EXTS = (".webp", ".jpg", ".jpeg", ".png")


def _index_local_files() -> dict[str, str]:
    """Kembalikan map {stem_upper: filename} memprioritaskan .webp."""
    mapping: dict[str, str] = {}
    if not os.path.isdir(PUBLIC_PRODUCTS_DIR):
        return mapping
    files = sorted(os.listdir(PUBLIC_PRODUCTS_DIR))
    # Prioritaskan webp dulu
    for ext in ALLOWED_EXTS:
        for fn in files:
            low = fn.lower()
            if low.endswith(ext):
                stem = os.path.splitext(fn)[0].strip().upper()
                if stem and stem not in mapping:
                    mapping[stem] = fn
    return mapping


def run_assign(dry_run: bool = False) -> None:
    app = create_app()
    local_map = _index_local_files()
    assigned = []
    cleared_external = []
    missing_photos = []

    with app.app_context():
        products = TPSProduct.query.order_by(TPSProduct.id.asc()).all()
        for p in products:
            matched_file = None
            candidate_keys = []
            if p.sku_prefix:
                candidate_keys.append(p.sku_prefix.strip().upper())
            for v in p.variants:
                if v.sku_code:
                    candidate_keys.append(v.sku_code.strip().upper())

            for key in candidate_keys:
                if key in local_map:
                    matched_file = local_map[key]
                    break

            if matched_file:
                new_url = f"/products/{matched_file}"
                if p.image_url != new_url:
                    assigned.append((p.id, p.name, candidate_keys[0] if candidate_keys else "-", p.image_url, new_url))
                    p.image_url = new_url
            else:
                curr = (p.image_url or "").strip()
                is_local_upload = curr.startswith("/uploads/")
                is_local_product = curr.startswith("/products/") and os.path.isfile(
                    os.path.join(REPO_ROOT, "frontend", "public", curr.lstrip("/"))
                )
                if not is_local_upload and not is_local_product:
                    if curr:
                        cleared_external.append((p.id, p.name, curr))
                        p.image_url = None
                    first_sku = (
                        p.variants[0].sku_code
                        if p.variants
                        else (p.sku_prefix or f"PROD-{p.id}")
                    )
                    missing_photos.append((first_sku, p.category, p.name))

        bundles_assigned = []
        bundles_cleared = []
        bundles_dir = os.path.join(PUBLIC_PRODUCTS_DIR, "bundles")
        bundle_map = {}
        if os.path.isdir(bundles_dir):
            for ext in ALLOWED_EXTS:
                for fn in sorted(os.listdir(bundles_dir)):
                    if fn.lower().endswith(ext):
                        stem = os.path.splitext(fn)[0].strip().upper()
                        if stem and stem not in bundle_map:
                            bundle_map[stem] = fn

        for b in TPSBundle.query.order_by(TPSBundle.id.asc()).all():
            b_code = (b.bundle_code or "").strip().upper()
            b_fn = bundle_map.get(b_code)
            if b_fn:
                new_b_url = f"/products/bundles/{b_fn}"
                if b.image_url != new_b_url:
                    bundles_assigned.append((b_code, b.name, new_b_url))
                    b.image_url = new_b_url
                continue
            b_curr = (b.image_url or "").strip()
            is_local_upload = b_curr.startswith("/uploads/")
            is_local_product = b_curr.startswith("/products/") and os.path.isfile(
                os.path.join(REPO_ROOT, "frontend", "public", b_curr.lstrip("/"))
            )
            if b_curr and not is_local_upload and not is_local_product:
                bundles_cleared.append((b.bundle_code, b.name, b_curr))
                b.image_url = None

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Pemetaan foto produk berhasil disimpan.")

        print("Ringkasan Assign Product Images:")
        print(f"  - File lokal di public/products : {len(local_map)}")
        print(f"  - Di-assign ke foto lokal       : {len(assigned)}")
        print(f"  - Bundle di-assign ke lokal     : {len(bundles_assigned)}")
        print(f"  - URL eksternal produk dihapus  : {len(cleared_external)}")
        print(f"  - URL eksternal bundle dihapus  : {len(bundles_cleared)}")
        print(f"  - SKU belum punya foto lokal    : {len(missing_photos)}")
        for sku, cat, name in missing_photos:
            print(f"      * {sku} | {cat} | {name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Assign foto produk lokal & bersihkan URL Unsplash")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa commit")
    args = parser.parse_args()
    run_assign(dry_run=args.dry_run)
