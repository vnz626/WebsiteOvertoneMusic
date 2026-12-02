"""
Katalog produk kamera & peralatan produksi Focalpoint.pro serta metadata master (Brands & Showroom Branches).
"""
import math
from flask import Blueprint, jsonify, request
from sqlalchemy import case, func

from ..extensions import db
from ..models.models import (
    TPSProduct,
    TPSBrandSupplier,
    TPSStoreBranch,
    TPSBranchStock,
    TPSProductVariant,
    TPSProductReview,
    TPSOrder,
)
from ..security import CINEMA_CATEGORIES, INSTRUMENT_CATEGORIES, INDONESIAN_CITIES
from ..serializers import product_to_dict, brand_to_dict, branch_to_dict, variant_to_dict

products_bp = Blueprint("products", __name__)

HOME_CATEGORIES = CINEMA_CATEGORIES[:6]


def _meta_handler():
    brands = TPSBrandSupplier.query.filter_by(is_active=True).order_by(TPSBrandSupplier.name.asc()).all()
    branches = TPSStoreBranch.query.filter_by(is_active=True).order_by(TPSStoreBranch.name.asc()).all()

    cat_rows = (
        db.session.query(TPSProduct.category, func.count(TPSProduct.id))
        .filter(TPSProduct.status == "published")
        .group_by(TPSProduct.category)
        .all()
    )
    count_map = {cat: int(cnt or 0) for cat, cnt in cat_rows}

    first_imgs = (
        db.session.query(TPSProduct.category, TPSProduct.image_url)
        .filter(
            TPSProduct.status == "published",
            TPSProduct.image_url.isnot(None),
            TPSProduct.image_url != "",
        )
        .order_by(TPSProduct.id.asc())
        .all()
    )
    img_map = {}
    for cat, img in first_imgs:
        if cat not in img_map and img and (img.startswith("/products/") or img.startswith("/uploads/")):
            img_map[cat] = img

    category_tiles = [
        {
            "name": cat_name,
            "count": count_map.get(cat_name, 0),
            "image_url": img_map.get(cat_name),
        }
        for cat_name in HOME_CATEGORIES
    ]

    return jsonify({
        "categories": INSTRUMENT_CATEGORIES,
        "category_tiles": category_tiles,
        "cities": INDONESIAN_CITIES,
        "brands": [brand_to_dict(b) for b in brands],
        "venues": [branch_to_dict(v) for v in branches],
        "branches": [branch_to_dict(v) for v in branches],
    })


def _brands_handler():
    brands = TPSBrandSupplier.query.filter_by(is_active=True).order_by(TPSBrandSupplier.name.asc()).all()
    return jsonify({"data": [brand_to_dict(b) for b in brands], "total": len(brands)})


def _branches_handler():
    branches = TPSStoreBranch.query.filter_by(is_active=True).order_by(TPSStoreBranch.name.asc()).all()
    return jsonify({"data": [branch_to_dict(b) for b in branches], "total": len(branches)})


def _list_products_handler():
    q = (request.args.get("q") or "").strip()
    category = (request.args.get("category") or "").strip()
    brand_id = request.args.get("brand_id")
    brand_param = (request.args.get("brand") or "").strip()
    instrument_type = request.args.get("instrument_type")
    clearance_param = (request.args.get("clearance") or "").strip().lower()
    availability_param = (request.args.get("availability") or "").strip().lower()
    raw_min_price = (request.args.get("min_price") or "").strip()
    raw_max_price = (request.args.get("max_price") or "").strip()
    sort_param = (request.args.get("sort") or "newest").strip().lower()
    raw_limit = request.args.get("limit")
    raw_page = request.args.get("page")

    query = TPSProduct.query.filter_by(status="published")

    if q:
        like = f"%{q}%"
        brand_q_ids = (
            db.session.query(TPSBrandSupplier.id)
            .filter(TPSBrandSupplier.name.ilike(like))
        )
        variant_q_pids = (
            db.session.query(TPSProductVariant.product_id)
            .filter(
                TPSProductVariant.is_active == True,
                (TPSProductVariant.sku_code.ilike(like)) | (TPSProductVariant.variant_name.ilike(like)),
            )
            .distinct()
        )
        query = query.filter(
            (TPSProduct.name.ilike(like))
            | (TPSProduct.sku_prefix.ilike(like))
            | (TPSProduct.instrument_type.ilike(like))
            | (TPSProduct.category.ilike(like))
            | (TPSProduct.brand_id.in_(brand_q_ids))
            | (TPSProduct.id.in_(variant_q_pids))
        )
    if category and category.lower() != "all":
        query = query.filter(func.lower(TPSProduct.category) == category.lower())
    if brand_id:
        try:
            query = query.filter_by(brand_id=int(brand_id))
        except (TypeError, ValueError):
            pass
    if brand_param:
        brand_names = [b.strip().lower() for b in brand_param.split(",") if b.strip()]
        if brand_names:
            matched_bids = (
                db.session.query(TPSBrandSupplier.id)
                .filter(func.lower(TPSBrandSupplier.name).in_(brand_names))
            )
            query = query.filter(TPSProduct.brand_id.in_(matched_bids))
    if instrument_type:
        query = query.filter_by(instrument_type=instrument_type)
    if clearance_param in ("1", "true", "yes"):
        clearance_pids = (
            db.session.query(TPSProductVariant.product_id)
            .filter(
                TPSProductVariant.is_active == True,
                TPSProductVariant.is_clearance_active == True,
            )
            .distinct()
        )
        query = query.filter(TPSProduct.id.in_(clearance_pids))
    if availability_param in ("in_stock", "out_of_stock"):
        in_stock_pids = (
            db.session.query(TPSProductVariant.product_id)
            .filter(TPSProductVariant.is_active == True)
            .group_by(TPSProductVariant.product_id)
            .having(func.coalesce(func.sum(TPSProductVariant.stock), 0) > 0)
        )
        if availability_param == "in_stock":
            query = query.filter(TPSProduct.id.in_(in_stock_pids))
        else:
            query = query.filter(~TPSProduct.id.in_(in_stock_pids))

    eff_price_expr = case(
        (
            (TPSProductVariant.is_clearance_active == True) & (TPSProductVariant.clearance_price.isnot(None)),
            TPSProductVariant.clearance_price,
        ),
        else_=TPSProductVariant.price,
    )

    if raw_min_price or raw_max_price:
        try:
            min_p = int(float(raw_min_price)) if raw_min_price else None
        except (TypeError, ValueError):
            min_p = None
        try:
            max_p = int(float(raw_max_price)) if raw_max_price else None
        except (TypeError, ValueError):
            max_p = None

        if min_p is not None or max_p is not None:
            p_q = (
                db.session.query(TPSProductVariant.product_id)
                .filter(TPSProductVariant.is_active == True)
                .group_by(TPSProductVariant.product_id)
            )
            if min_p is not None:
                p_q = p_q.having(func.min(eff_price_expr) >= min_p)
            if max_p is not None:
                p_q = p_q.having(func.min(eff_price_expr) <= max_p)
            query = query.filter(TPSProduct.id.in_(p_q))

    total = query.count()

    # Sorting
    if sort_param in ("price_asc", "price_desc"):
        price_subq = (
            db.session.query(
                TPSProductVariant.product_id.label("pid"),
                func.min(eff_price_expr).label("min_eff_price"),
            )
            .filter(TPSProductVariant.is_active == True)
            .group_by(TPSProductVariant.product_id)
            .subquery()
        )
        ordered_query = query.outerjoin(price_subq, TPSProduct.id == price_subq.c.pid)
        sort_col = func.coalesce(price_subq.c.min_eff_price, TPSProduct.price)
        ordered_query = ordered_query.order_by(
            sort_col.asc() if sort_param == "price_asc" else sort_col.desc(),
            TPSProduct.id.desc(),
        )
    elif sort_param == "best_selling":
        sales_subq = (
            db.session.query(
                TPSOrder.product_id.label("pid"),
                func.coalesce(func.sum(TPSOrder.quantity), 0).label("sold_qty"),
            )
            .filter(
                TPSOrder.payment_status == "paid",
                TPSOrder.order_status != "cancelled",
            )
            .group_by(TPSOrder.product_id)
            .subquery()
        )
        ordered_query = (
            query.outerjoin(sales_subq, TPSProduct.id == sales_subq.c.pid)
            .order_by(func.coalesce(sales_subq.c.sold_qty, 0).desc(), TPSProduct.id.asc())
        )
    else:
        ordered_query = query.order_by(TPSProduct.created_at.desc(), TPSProduct.id.desc())

    # Pagination
    limit = None
    page = 1
    pages = 1
    diversify = (request.args.get("diversify") or "").strip().lower() in ("1", "true", "yes")
    if diversify and sort_param == "newest" and raw_limit:
        try:
            limit = max(1, min(100, int(raw_limit)))
        except (TypeError, ValueError):
            limit = 8
        pages = max(1, math.ceil(total / limit)) if limit else 1
        all_newest = ordered_query.all()
        by_cat = {}
        for prod in all_newest:
            by_cat.setdefault(prod.category or "Lainnya", []).append(prod)
        # Round-robin antar kategori agar beranda menampilkan beragam gear
        cats = list(by_cat.keys())
        items = []
        idx = 0
        while len(items) < limit:
            added = False
            for cat_name in cats:
                bucket = by_cat[cat_name]
                if idx < len(bucket):
                    items.append(bucket[idx])
                    added = True
                    if len(items) >= limit:
                        break
            if not added:
                break
            idx += 1
    elif raw_limit is not None and str(raw_limit).strip() != "":
        try:
            limit = max(1, min(100, int(raw_limit)))
        except (TypeError, ValueError):
            limit = 24
        try:
            page = max(1, int(raw_page or 1))
        except (TypeError, ValueError):
            page = 1
        pages = max(1, math.ceil(total / limit))
        if page > pages:
            page = pages
        items = ordered_query.offset((page - 1) * limit).limit(limit).all()
    else:
        items = ordered_query.all()

    # Single aggregate query for reviews across all fetched products
    rating_map = {}
    if items:
        pids = [p.id for p in items]
        rev_rows = (
            db.session.query(
                TPSProductReview.product_id,
                func.count(TPSProductReview.id),
                func.avg(TPSProductReview.rating),
            )
            .filter(TPSProductReview.product_id.in_(pids))
            .group_by(TPSProductReview.product_id)
            .all()
        )
        rating_map = {pid: (avg, cnt) for pid, cnt, avg in rev_rows}

    return jsonify({
        "data": [product_to_dict(p, detail=False, rating_info=rating_map.get(p.id, (None, 0))) for p in items],
        "total": total,
        "page": page,
        "pages": pages,
        "limit": limit or total,
    })


def _detail_product_handler(product_id):
    product = TPSProduct.query.get(product_id)
    if not product or product.status != "published":
        return jsonify({"message": "Produk tidak ditemukan atau belum dipublikasikan"}), 404

    data = product_to_dict(product, detail=True)

    # Ketersediaan per cabang showroom (TPS multi-cabang)
    showrooms = (
        TPSStoreBranch.query.filter_by(is_active=True)
        .filter(TPSStoreBranch.branch_type != "warehouse")
        .order_by(TPSStoreBranch.id.asc())
        .all()
    )
    variant_ids = [v.id for v in (product.variants or []) if getattr(v, "is_active", True)]
    branch_map = {b.id: {} for b in showrooms}
    if variant_ids and showrooms:
        bs_rows = TPSBranchStock.query.filter(
            TPSBranchStock.variant_id.in_(variant_ids),
            TPSBranchStock.branch_id.in_([b.id for b in showrooms]),
        ).all()
        for row in bs_rows:
            branch_map.setdefault(row.branch_id, {})[str(row.variant_id)] = int(row.quantity or 0)

    data["branch_stocks"] = [
        {
            "branch_id": b.id,
            "branch_name": b.name,
            "short_name": b.name.replace("Focalpoint.pro — ", "").split(" (")[0].strip(),
            "city": b.city,
            "quantity": sum(branch_map.get(b.id, {}).values()),
            "by_variant": branch_map.get(b.id, {}),
        }
        for b in showrooms
    ]

    # Maksimal 4 produk terkait dari kategori yang sama
    related = (
        TPSProduct.query.filter(
            TPSProduct.status == "published",
            TPSProduct.category == product.category,
            TPSProduct.id != product.id,
        )
        .order_by(TPSProduct.id.asc())
        .limit(4)
        .all()
    )
    rel_ratings = {}
    if related:
        rel_pids = [r.id for r in related]
        rel_rows = (
            db.session.query(
                TPSProductReview.product_id,
                func.count(TPSProductReview.id),
                func.avg(TPSProductReview.rating),
            )
            .filter(TPSProductReview.product_id.in_(rel_pids))
            .group_by(TPSProductReview.product_id)
            .all()
        )
        rel_ratings = {pid: (avg, cnt) for pid, cnt, avg in rel_rows}

    data["related_products"] = [
        product_to_dict(rp, detail=False, rating_info=rel_ratings.get(rp.id, (None, 0)))
        for rp in related
    ]

    return jsonify({"data": data})


def _product_variants_handler(product_id):
    product = TPSProduct.query.get(product_id)
    if not product:
        return jsonify({"message": "Produk tidak ditemukan"}), 404
    variants = TPSProductVariant.query.filter_by(product_id=product.id, is_active=True).all()
    return jsonify({"data": [variant_to_dict(v) for v in variants], "total": len(variants)})


def _product_reviews_handler(product_id):
    product = TPSProduct.query.get(product_id)
    if not product:
        return jsonify({"message": "Produk tidak ditemukan"}), 404
    reviews = TPSProductReview.query.filter_by(product_id=product.id).order_by(TPSProductReview.created_at.desc()).all()
    count = len(reviews)
    avg = round(sum(r.rating for r in reviews) / count, 1) if count > 0 else None
    return jsonify({
        "data": [r.to_dict() for r in reviews],
        "avg_rating": avg,
        "review_count": count,
    })


def _create_review_handler(product_id):
    from flask_jwt_extended import verify_jwt_in_request
    from ..models.models import TPSCustomer
    from ..security import current_user

    product = TPSProduct.query.get(product_id)
    if not product:
        return jsonify({"message": "Produk tidak ditemukan"}), 404

    try:
        verify_jwt_in_request(optional=True)
    except Exception:
        pass
    user = current_user()
    if not user:
        user = TPSCustomer.query.first()

    data = request.get_json(silent=True) or {}
    rating = int(data.get("rating") or 5)
    title = (data.get("title") or "Ulasan Produk").strip()
    comment = (data.get("comment") or "").strip()
    variant_name = (data.get("variant_name") or "").strip() or None

    if not comment:
        return jsonify({"message": "Komentar ulasan wajib diisi"}), 400

    cust_id = getattr(user, "id", 1)
    past_order = TPSOrder.query.filter_by(customer_id=cust_id, product_id=product.id).first()
    is_verified = past_order is not None

    new_rev = TPSProductReview(
        product_id=product.id,
        customer_id=cust_id,
        order_id=past_order.id if past_order else None,
        variant_name=variant_name or (past_order.variant.variant_name if past_order and past_order.variant else None),
        rating=max(1, min(5, rating)),
        title=title,
        comment=comment,
        is_verified_purchase=is_verified,
    )
    db.session.add(new_rev)
    db.session.commit()

    return jsonify({
        "status": "success",
        "message": "Terima kasih! Ulasan Anda berhasil diterbitkan.",
        "data": new_rev.to_dict(),
    }), 201


products_bp.get("/meta")(_meta_handler)
products_bp.get("/brands")(_brands_handler)
products_bp.get("/venues")(_branches_handler)
products_bp.get("/branches")(_branches_handler)
products_bp.get("")(_list_products_handler)
products_bp.get("/")(_list_products_handler)
products_bp.get("/<int:product_id>")(_detail_product_handler)
products_bp.get("/<int:product_id>/variants")(_product_variants_handler)
products_bp.get("/<int:product_id>/tiers")(_product_variants_handler)
products_bp.get("/<int:product_id>/reviews")(_product_reviews_handler)
products_bp.post("/<int:product_id>/reviews")(_create_review_handler)
