"""
Wishlist Pembeli API (/api/wishlist)
Menggantikan endpoint lama saved_tiers (`/users/saved-events`).
Menggunakan tabel fisik `tps__wishlists`.
"""
from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models.models import TPSWishlist, TPSProduct, TPSCustomer
from ..security import roles_required, ROLE_USER, current_user
from ..serializers import product_to_dict

wishlist_bp = Blueprint("wishlist", __name__)


@wishlist_bp.get("")
@wishlist_bp.get("/")
@roles_required(ROLE_USER)
def get_wishlist():
    """Daftar produk di wishlist pelanggan."""
    user = current_user()
    if not isinstance(user, TPSCustomer):
        return jsonify({"message": "Wishlist hanya tersedia untuk akun pembeli"}), 403

    rows = (
        TPSWishlist.query.filter_by(customer_id=user.id)
        .order_by(TPSWishlist.created_at.desc())
        .all()
    )
    items = [
        product_to_dict(w.product, detail=False)
        for w in rows
        if w.product and w.product.status == "published"
    ]
    return jsonify({"data": items, "total": len(items)})


@wishlist_bp.post("")
@wishlist_bp.post("/")
@roles_required(ROLE_USER)
def add_to_wishlist():
    """Menambahkan produk ke wishlist pelanggan. Body JSON: {product_id}."""
    user = current_user()
    if not isinstance(user, TPSCustomer):
        return jsonify({"message": "Wishlist hanya tersedia untuk akun pembeli"}), 403

    data = request.get_json(silent=True) or {}
    raw_pid = data.get("product_id")
    try:
        product_id = int(raw_pid)
    except (TypeError, ValueError):
        return jsonify({"message": "product_id wajib berupa angka"}), 400

    product = TPSProduct.query.get(product_id)
    if not product or product.status != "published":
        return jsonify({"message": "Produk tidak ditemukan"}), 404

    existing = TPSWishlist.query.filter_by(customer_id=user.id, product_id=product.id).first()
    if existing:
        return jsonify({
            "message": "Produk sudah ada di wishlist",
            "product_id": product.id,
        }), 200

    db.session.add(TPSWishlist(customer_id=user.id, product_id=product.id))
    db.session.commit()
    return jsonify({
        "message": "Produk disimpan ke wishlist",
        "product_id": product.id,
    }), 201


@wishlist_bp.delete("/<int:product_id>")
@roles_required(ROLE_USER)
def remove_from_wishlist(product_id):
    """Menghapus produk dari wishlist pelanggan."""
    user = current_user()
    if not isinstance(user, TPSCustomer):
        return jsonify({"message": "Wishlist hanya tersedia untuk akun pembeli"}), 403

    row = TPSWishlist.query.filter_by(customer_id=user.id, product_id=product_id).first()
    if row:
        db.session.delete(row)
        db.session.commit()
    return jsonify({
        "message": "Produk dihapus dari wishlist",
        "product_id": product_id,
    })
