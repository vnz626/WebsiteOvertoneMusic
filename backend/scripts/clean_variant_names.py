"""Script pembersihan nama varian & color_finish (Tahap 1 — Bagian 1.5).

Aturan:
- Produk bervarian tunggal (1 varian): set `variant_name = "Standard"`.
- Produk multivarian (> 1 varian): persingkat `variant_name` menjadi pembeda saja (hapus nama produk berulang).
- `color_finish`: hanya pertahankan warna standar (`Black`, `Silver`, `Space Gray`, `White`, `Gray`);
  nilai lain (mis. `Matte Black`, `Creator Bundle`, `Pro Black`) diubah menjadi `NULL`.
- Ulasan (`TPSProductReview`) yang `variant_name`-nya tidak cocok dengan varian produk dikosongkan (`NULL`).
- Idempoten & mendukung `--dry-run`.
"""

import argparse
import os
import re
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import TPSProduct, TPSProductReview

ALLOWED_COLORS = {"Black", "Silver", "Space Gray", "White", "Gray"}


def _shorten_variant_name(product_name: str, raw_variant_name: str) -> str:
    vname = (raw_variant_name or "").strip()
    pname = (product_name or "").strip()
    if pname and vname.lower().startswith(pname.lower()):
        rest = vname[len(pname) :].strip()
        if rest.startswith("(") and rest.endswith(")"):
            rest = rest[1:-1].strip()
        if rest:
            return rest
    # Hapus pola "<nama produk> (...)" jika ada sisanya
    m = re.match(r"^.*\(([^)]+)\)\s*$", vname)
    if m and pname and pname.lower() in vname.lower():
        return m.group(1).strip()
    return vname or "Standard"


def run_clean_variants(dry_run: bool = False) -> None:
    app = create_app()
    variant_changes = []
    color_changes = []
    review_changes = []

    with app.app_context():
        products = TPSProduct.query.order_by(TPSProduct.id.asc()).all()
        for p in products:
            vars_list = list(p.variants)
            if len(vars_list) == 1:
                v = vars_list[0]
                if v.variant_name != "Standard":
                    variant_changes.append((v.sku_code, v.variant_name, "Standard"))
                    v.variant_name = "Standard"
            else:
                for v in vars_list:
                    new_vn = _shorten_variant_name(p.name, v.variant_name)
                    if new_vn != v.variant_name:
                        variant_changes.append((v.sku_code, v.variant_name, new_vn))
                        v.variant_name = new_vn

            for v in vars_list:
                curr_c = (v.color_finish or "").strip() or None
                new_c = curr_c if curr_c in ALLOWED_COLORS else None
                if new_c != v.color_finish:
                    color_changes.append((v.sku_code, v.color_finish, new_c))
                    v.color_finish = new_c

        db.session.flush()

        # Bersihkan variant_name ulasan yang tidak ada di produk terkait
        for rev in TPSProductReview.query.order_by(TPSProductReview.id.asc()).all():
            if not rev.variant_name:
                continue
            prod = TPSProduct.query.get(rev.product_id)
            valid_names = {v.variant_name for v in prod.variants} if prod else set()
            if rev.variant_name not in valid_names:
                review_changes.append((rev.id, rev.product_id, rev.variant_name, None))
                rev.variant_name = None

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Pembersihan nama varian & ulasan berhasil disimpan.")

        print("Ringkasan Clean Variant Names:")
        print(f"  - variant_name diubah : {len(variant_changes)}")
        for sku, old_v, new_v in variant_changes[:12]:
            print(f"      * {sku}: {old_v!r} -> {new_v!r}")
        if len(variant_changes) > 12:
            print(f"      ... dan {len(variant_changes) - 12} varian lainnya.")
        print(f"  - color_finish dibersihkan: {len(color_changes)}")
        print(f"  - ulasan variant_name NULL: {len(review_changes)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Bersihkan nama varian & color_finish")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa commit")
    args = parser.parse_args()
    run_clean_variants(dry_run=args.dry_run)
