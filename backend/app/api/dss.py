"""
API Subsistem ke-5: DSS (Decision Support System)
Smart PO Restock Prioritization menggunakan Metode Hybrid AHP & TOPSIS.

Integrasi penuh:
- OAS (oas_staff: otorisasi manager & warehouse_staff, eksekutor sesi DSS)
- TPS (tps_product_variants, tps_products, tps_brands_suppliers, tps_orders, tps_wishlists, tps_purchase_orders)
- KMS (kms_brands_suppliers / tps_brands_suppliers)
- MIS (analisis performa produk & ranking restock)
"""
from datetime import datetime, timedelta
import math
import uuid

from flask import Blueprint, jsonify, request
from sqlalchemy import func

from ..extensions import db
from ..models.models import (
    OASStaff,
    TPSBrandSupplier,
    TPSOrder,
    TPSProduct,
    TPSProductVariant,
    TPSPurchaseOrder,
    TPSStoreBranch,
    TPSWishlist,
    DSSCriterion,
    DSSSubcriterionRange,
    DSSAHPActiveMeta,
    DSSAHPMatrix,
    DSSAHPRater,
    DSSAHPRaterValue,
    DSSSession,
    DSSTopsisResult,
)
from ..security import (
    ROLE_FINANCE,
    ROLE_MANAGER,
    ROLE_SUPER_ADMIN,
    ROLE_WAREHOUSE_STAFF,
    current_user,
    roles_required,
)

dss_bp = Blueprint("dss", __name__)

RI_MAP = {
    1: 0.0,
    2: 0.0,
    3: 0.58,
    4: 0.90,
    5: 1.12,
    6: 1.24,
    7: 1.32,
    8: 1.41,
    9: 1.45,
    10: 1.49,
}

RESTOCK_LOOKBACK_DAYS = 90
RESTOCK_LEAD_TIME_DAYS = 14
RESTOCK_SAFETY_STOCK_DAYS = 7
RESTOCK_PARAMS = {
    "lookback_days": RESTOCK_LOOKBACK_DAYS,
    "lead_time_days": RESTOCK_LEAD_TIME_DAYS,
    "safety_stock_days": RESTOCK_SAFETY_STOCK_DAYS,
}


def _generate_session_code():
    date_str = datetime.utcnow().strftime("%Y%m")
    unique_suffix = uuid.uuid4().hex[:4].upper()
    return f"DSS-{date_str}-{unique_suffix}"


def _generate_po_number():
    date_str = datetime.utcnow().strftime("%Y%m")
    unique_suffix = uuid.uuid4().hex[:5].upper()
    return f"PO-SWL-{date_str}-{unique_suffix}"


def compute_ahp_weights(matrix_values, criteria_codes):
    """
    Menghitung Bobot Prioritas (Eigenvector), Lambda Max, CI, dan CR dari matriks AHP n x n.
    matrix_values: dict dengan key (row_code, col_code) -> float
    criteria_codes: list kode kriteria berurutan, e.g. ['C1', 'C2', 'C3', 'C4', 'C5']
    """
    n = len(criteria_codes)
    if n == 0:
        return None

    # Bentuk matriks 2D
    matrix = []
    for r_idx, r_code in enumerate(criteria_codes):
        row = []
        for c_idx, c_code in enumerate(criteria_codes):
            val = matrix_values.get((r_code, c_code))
            if val is None or val <= 0:
                if r_idx == c_idx:
                    val = 1.0
                else:
                    reciprocal = matrix_values.get((c_code, r_code))
                    val = (1.0 / reciprocal) if reciprocal and reciprocal > 0 else 1.0
            row.append(float(val))
        matrix.append(row)

    # 1. Hitung jumlah kolom
    col_sums = [sum(matrix[r][c] for r in range(n)) for c in range(n)]

    # 2. Matriks Normalisasi
    norm_matrix = []
    for r in range(n):
        norm_row = [matrix[r][c] / col_sums[c] if col_sums[c] > 0 else 0.0 for c in range(n)]
        norm_matrix.append(norm_row)

    # 3. Eigenvector (Bobot Prioritas per kriteria)
    weights = [sum(norm_matrix[r][c] for c in range(n)) / n for r in range(n)]

    # 4. Weighted Sum Vector (Aw = A * w)
    Aw = [sum(matrix[r][c] * weights[c] for c in range(n)) for r in range(n)]

    # 5. Nilai Eigen Maksimum (Lambda Max)
    lambda_vec = [Aw[r] / weights[r] if weights[r] > 0 else n for r in range(n)]
    lambda_max = sum(lambda_vec) / n

    # 6. Consistency Index (CI) & Consistency Ratio (CR)
    ci = (lambda_max - n) / (n - 1) if n > 1 else 0.0
    ri = RI_MAP.get(n, 1.12)
    cr = ci / ri if ri > 0 else 0.0

    return {
        "n": n,
        "criteria_codes": criteria_codes,
        "raw_matrix": matrix,
        "col_sums": col_sums,
        "norm_matrix": norm_matrix,
        "weights": weights,
        "lambda_max": lambda_max,
        "ci": ci,
        "ri": ri,
        "cr": cr,
        "is_consistent": cr <= 0.10,
    }


def execute_topsis_calculation(budget_limit, title="Simulasi Pengadaan Cinema Gear", executed_by_id=None):
    """
    Mesin kalkulasi TOPSIS lengkap terintegrasi dengan database Overtone:
    - Menarik seluruh varian aktif dari tps_product_variants
    - Menghitung nilai riil C1 s/d C5
    - Normalisasi Euclidean & Terbobot
    - Menentukan Solusi Ideal A+ & A-
    - Menghitung Jarak D+ & D-
    - Menghitung Skor Preferensi V_i
    - Melakukan ranking & alokasi batas anggaran PO
    - Menyimpan ke dss_sessions & dss_topsis_results
    """
    # 1. Ambil 5 kriteria terdaftar
    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    if not criteria or len(criteria) < 5:
        # Fallback jika kriteria belum lengkap
        from ..seed_dss import seed_dss_subsystem
        seed_dss_subsystem()
        criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()

    crit_dict = {c.code: c for c in criteria}
    weights = [c.weight for c in criteria]
    attribute_types = [c.attribute_type for c in criteria]

    # Ambil matriks AHP untuk mencatat lambda_max, CI, CR saat sesi ini dijalankan
    ahp_cells = DSSAHPMatrix.query.all()
    matrix_values = {}
    for cell in ahp_cells:
        r_code = cell.row_criterion.code if cell.row_criterion else None
        c_code = cell.col_criterion.code if cell.col_criterion else None
        if r_code and c_code:
            matrix_values[(r_code, c_code)] = float(cell.comparison_value)

    ahp_calc = compute_ahp_weights(matrix_values, [c.code for c in criteria])

    # 2. Ambil seluruh varian instrumen aktif
    variants = (
        TPSProductVariant.query.filter_by(is_active=True)
        .join(TPSProduct, TPSProductVariant.product_id == TPSProduct.id)
        .order_by(TPSProductVariant.id.asc())
        .all()
    )

    if not variants:
        variants = TPSProductVariant.query.order_by(TPSProductVariant.id.asc()).all()

    # Hitung nilai riil kriteria C1 s/d C5 per varian
    cutoff_90d = datetime.utcnow() - timedelta(days=RESTOCK_LOOKBACK_DAYS)
    raw_data = []
    for v in variants:
        # C1: Remaining Stock (cost)
        stock_val = float(v.stock if v.stock is not None else 0)

        # C2: Sales Velocity (benefit) - Unit terjual pada pesanan berbayar
        sold_qty = (
            db.session.query(func.coalesce(func.sum(TPSOrder.quantity), 0))
            .filter(
                TPSOrder.variant_id == v.id,
                TPSOrder.payment_status == "paid",
            )
            .scalar()
        )
        sales_val = float(sold_qty or 0)

        sold_90d = (
            db.session.query(func.coalesce(func.sum(TPSOrder.quantity), 0))
            .filter(
                TPSOrder.variant_id == v.id,
                TPSOrder.payment_status == "paid",
                TPSOrder.created_at >= cutoff_90d,
            )
            .scalar()
        )
        sold_90d_val = float(sold_90d or 0)

        # C3: Gross Margin % (benefit) - (price - cost_price) / price * 100
        cost = float(v.cost_price or 0)
        price = float(v.price or 0)
        margin_pct = ((price - cost) / price * 100.0) if price > 0 else 0.0
        margin_val = max(0.0, float(margin_pct))

        # C4: Market Demand (benefit) - Wishlists count + Orders count
        wishlist_count = (
            TPSWishlist.query.filter_by(product_id=v.product_id).count()
        )
        order_count = (
            TPSOrder.query.filter_by(variant_id=v.id).count()
        )
        demand_val = float(wishlist_count + order_count)

        # C5: Unit COGS (cost) - cost_price per unit
        cogs_val = float(v.cost_price if v.cost_price and v.cost_price > 0 else price * 0.65)

        raw_data.append({
            "variant": v,
            "x": [stock_val, sales_val, margin_val, demand_val, cogs_val],
            "sold_90d": sold_90d_val,
        })

    m = len(raw_data)
    n = len(criteria)

    # 3. Matriks Keputusan Mentah X
    X = [item["x"] for item in raw_data]

    # 4. Normalisasi Euclidean R (r_ij = x_ij / sqrt(sum(x_kj^2)))
    col_denoms = []
    for j in range(n):
        sum_sq = sum(X[i][j] ** 2 for i in range(m))
        denom = math.sqrt(sum_sq) if sum_sq > 0 else 1.0
        col_denoms.append(denom)

    R = []
    for i in range(m):
        r_row = [X[i][j] / col_denoms[j] if col_denoms[j] > 0 else 0.0 for j in range(n)]
        R.append(r_row)

    # 5. Normalisasi Terbobot Y (y_ij = w_j * r_ij)
    Y = []
    for i in range(m):
        y_row = [R[i][j] * weights[j] for j in range(n)]
        Y.append(y_row)

    # 6. Solusi Ideal Positif (A+) dan Solusi Ideal Negatif (A-)
    A_plus = []
    A_minus = []
    for j in range(n):
        col_vals = [Y[i][j] for i in range(m)]
        attr = attribute_types[j]
        if attr == "benefit":
            A_plus.append(max(col_vals) if col_vals else 0.0)
            A_minus.append(min(col_vals) if col_vals else 0.0)
        else:  # cost
            A_plus.append(min(col_vals) if col_vals else 0.0)
            A_minus.append(max(col_vals) if col_vals else 0.0)

    # 7. Jarak Solusi Ideal D+ dan D-, serta Nilai Preferensi V_i
    calculated_items = []
    for i in range(m):
        d_plus_sq = sum((Y[i][j] - A_plus[j]) ** 2 for j in range(n))
        d_minus_sq = sum((Y[i][j] - A_minus[j]) ** 2 for j in range(n))

        d_plus = math.sqrt(d_plus_sq)
        d_minus = math.sqrt(d_minus_sq)

        sum_d = d_plus + d_minus
        v_i = (d_minus / sum_d) if sum_d > 0 else 0.0

        variant_obj = raw_data[i]["variant"]
        stock_now = max(0, int(raw_data[i]["x"][0]))
        sold_90d = raw_data[i]["sold_90d"]

        # Logika saran restock berbasis histori penjualan 90 hari, lead time 14 hari, & safety stock 7 hari:
        # kebutuhan = ceil((sold_90d / 90) * (14 + 7)) - stok_saat_ini, minimum 0.
        # SKU tanpa penjualan 90 hari menghasilkan saran 0 (tetap diranking, tidak ikut Draft PO).
        if sold_90d <= 0:
            rec_qty = 0
        else:
            avg_daily_sales = sold_90d / float(RESTOCK_LOOKBACK_DAYS)
            coverage_days = RESTOCK_LEAD_TIME_DAYS + RESTOCK_SAFETY_STOCK_DAYS
            target_stock = math.ceil(avg_daily_sales * coverage_days)
            rec_qty = max(0, target_stock - stock_now)

        cogs = float(variant_obj.cost_price or variant_obj.price * 0.65)
        est_cost = rec_qty * cogs if rec_qty > 0 else 0.0

        calculated_items.append({
            "variant": variant_obj,
            "raw": raw_data[i]["x"],
            "y": Y[i],
            "d_plus": d_plus,
            "d_minus": d_minus,
            "preference_score": v_i,
            "recommended_qty": rec_qty,
            "estimated_po_cost": est_cost,
        })

    # 8. Pengurutan Ranking Berdasarkan Skor V_i (Tertinggi = Rank #1)
    calculated_items.sort(key=lambda x: x["preference_score"], reverse=True)

    # 9. Alokasi Anggaran (Budget Allocation) dari Rank #1 ke Bawah
    running_budget = 0.0
    for idx, item in enumerate(calculated_items, start=1):
        item["rank_number"] = idx

        # Penentuan Tier Prioritas
        score = item["preference_score"]
        if score >= 0.60 or idx <= math.ceil(m * 0.3):
            item["priority_tier"] = "high_priority"
        elif score >= 0.40 or idx <= math.ceil(m * 0.7):
            item["priority_tier"] = "medium_priority"
        else:
            item["priority_tier"] = "low_priority"

        # Cek kuota anggaran (item dengan saran restock 0 tidak pernah masuk alokasi PO)
        if item["recommended_qty"] > 0 and running_budget + item["estimated_po_cost"] <= budget_limit:
            item["is_within_budget"] = True
            running_budget += item["estimated_po_cost"]
        else:
            item["is_within_budget"] = False

    # 10. Simpan Header ke dss_sessions
    session_code = _generate_session_code()
    session = DSSSession(
        session_code=session_code,
        executed_by=executed_by_id,
        title=title,
        budget_limit=budget_limit,
        total_allocated_cost=running_budget,
        lambda_max=ahp_calc["lambda_max"] if ahp_calc else None,
        consistency_index=ahp_calc["ci"] if ahp_calc else None,
        consistency_ratio=ahp_calc["cr"] if ahp_calc else None,
        rater_count=_active_rater_count(),
        status="simulated",
    )
    db.session.add(session)
    db.session.flush()

    # 11. Simpan Baris Detail ke dss_topsis_results
    for item in calculated_items:
        res = DSSTopsisResult(
            session_id=session.id,
            variant_id=item["variant"].id,
            raw_c1_stock=item["raw"][0],
            raw_c2_sales=item["raw"][1],
            raw_c3_margin=item["raw"][2],
            raw_c4_demand=item["raw"][3],
            raw_c5_cogs=item["raw"][4],
            norm_c1=item["y"][0],
            norm_c2=item["y"][1],
            norm_c3=item["y"][2],
            norm_c4=item["y"][3],
            norm_c5=item["y"][4],
            d_plus=item["d_plus"],
            d_minus=item["d_minus"],
            preference_score=item["preference_score"],
            rank_number=item["rank_number"],
            priority_tier=item["priority_tier"],
            recommended_restock_qty=item["recommended_qty"],
            estimated_po_cost=item["estimated_po_cost"],
            is_within_budget=item["is_within_budget"],
        )
        db.session.add(res)

    db.session.commit()
    return session


# ============================================================================
# ENDPOINTS REST API SUBSISTEM DSS
# ============================================================================

@dss_bp.get("/config")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF)
def get_dss_config():
    """Mengembalikan master kriteria, rentang subkriteria, dan matriks 5x5 AHP saat ini."""
    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    if not criteria or len(criteria) < 5:
        from ..seed_dss import seed_dss_subsystem
        seed_dss_subsystem()
        criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()

    crit_codes = [c.code for c in criteria]
    matrix_records = DSSAHPMatrix.query.all()

    matrix_map = {}
    for m in matrix_records:
        r_code = m.row_criterion.code if m.row_criterion else None
        c_code = m.col_criterion.code if m.col_criterion else None
        if r_code and c_code:
            matrix_map[(r_code, c_code)] = float(m.comparison_value)

    ahp_calc = compute_ahp_weights(matrix_map, crit_codes)

    # Format 5x5 grid untuk UI
    grid = []
    for r_code in crit_codes:
        row_vals = []
        for c_code in crit_codes:
            val = matrix_map.get((r_code, c_code), 1.0)
            row_vals.append({
                "row_code": r_code,
                "col_code": c_code,
                "value": round(val, 4),
            })
        grid.append(row_vals)

    return jsonify({
        "status": "success",
        "criteria": [c.to_dict() for c in criteria],
        "matrix_grid": grid,
        "restock_params": RESTOCK_PARAMS,
        "ahp_metrics": {
            "lambda_max": round(ahp_calc["lambda_max"], 4) if ahp_calc else 5.0,
            "consistency_index": round(ahp_calc["ci"], 5) if ahp_calc else 0.0,
            "random_index": ahp_calc["ri"] if ahp_calc else 1.12,
            "consistency_ratio": round(ahp_calc["cr"], 5) if ahp_calc else 0.0,
            "is_consistent": ahp_calc["is_consistent"] if ahp_calc else True,
            "rater_count": _active_rater_count(),
            "active_weights": _active_meta_dict(),
            "weights": {crit_codes[i]: round(ahp_calc["weights"][i], 4) for i in range(len(crit_codes))} if ahp_calc else {},
        },
    })


@dss_bp.post("/run-simulation")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF)
def run_simulation():
    """
    Menjalankan algoritma TOPSIS lengkap dengan alokasi batas anggaran pengadaan restock.
    Input: budget_limit (e.g. 150000000), title (opsional).
    Output: Hasil ranking TOPSIS, matriks X, R, Y, solusi ideal, jarak, dan status alokasi anggaran.
    """
    user = current_user()
    data = request.get_json(silent=True) or {}

    budget_limit = float(data.get("budget_limit") or 250_000_000.0)
    title = data.get("title") or f"Simulasi Pengadaan Cinema Gear - Rp {budget_limit:,.0f}"

    if budget_limit <= 0:
        return jsonify({"message": "Batas anggaran pengadaan harus bernilai positif"}), 400

    session = execute_topsis_calculation(
        budget_limit=budget_limit,
        title=title,
        executed_by_id=user.id if user else None,
    )

    session_data = session.to_dict(include_results=True)

    # Tambahkan matriks audit untuk tab 3 (Audit Perhitungan Step-by-Step)
    results = session_data.get("results", [])
    raw_matrix = []
    norm_matrix = []
    for r in results:
        raw_matrix.append({
            "variant_id": r["variant_id"],
            "sku_code": r["sku_code"],
            "product_name": r["product_name"],
            "values": [r["raw_c1_stock"], r["raw_c2_sales"], r["raw_c3_margin"], r["raw_c4_demand"], r["raw_c5_cogs"]],
        })
        norm_matrix.append({
            "variant_id": r["variant_id"],
            "sku_code": r["sku_code"],
            "product_name": r["product_name"],
            "values": [r["norm_c1"], r["norm_c2"], r["norm_c3"], r["norm_c4"], r["norm_c5"]],
        })

    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    ideal_positive = []
    ideal_negative = []
    for c_idx, c in enumerate(criteria):
        col_norm_vals = [r[f"norm_c{c_idx+1}"] for r in results]
        if c.attribute_type == "benefit":
            ideal_positive.append(max(col_norm_vals) if col_norm_vals else 0.0)
            ideal_negative.append(min(col_norm_vals) if col_norm_vals else 0.0)
        else:
            ideal_positive.append(min(col_norm_vals) if col_norm_vals else 0.0)
            ideal_negative.append(max(col_norm_vals) if col_norm_vals else 0.0)

    return jsonify({
        "status": "success",
        "message": f"Simulasi TOPSIS selesai dijalankan untuk {len(results)} varian instrumen",
        "session": session_data,
        "restock_params": RESTOCK_PARAMS,
        "audit": {
            "raw_decision_matrix": raw_matrix,
            "weighted_normalized_matrix": norm_matrix,
            "ideal_positive": [round(v, 5) for v in ideal_positive],
            "ideal_negative": [round(v, 5) for v in ideal_negative],
        },
    }), 201


@dss_bp.get("/sessions")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF)
def list_sessions():
    """Melihat histori sesi simulasi DSS yang tersimpan di dss_sessions."""
    sessions = DSSSession.query.order_by(DSSSession.created_at.desc()).all()
    return jsonify({
        "status": "success",
        "total": len(sessions),
        "data": [s.to_dict(include_results=False) for s in sessions],
    })


@dss_bp.get("/sessions/<int:session_id>")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF)
def get_session_detail(session_id):
    """Melihat detail lengkap satu sesi simulasi DSS beserta seluruh ranking TOPSIS-nya."""
    session = DSSSession.query.get(session_id)
    if not session:
        return jsonify({"message": "Sesi DSS tidak ditemukan"}), 404

    session_data = session.to_dict(include_results=True)
    results = session_data.get("results", [])

    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    ideal_positive = []
    ideal_negative = []
    for c_idx, c in enumerate(criteria):
        col_norm_vals = [r[f"norm_c{c_idx+1}"] for r in results]
        if c.attribute_type == "benefit":
            ideal_positive.append(max(col_norm_vals) if col_norm_vals else 0.0)
            ideal_negative.append(min(col_norm_vals) if col_norm_vals else 0.0)
        else:
            ideal_positive.append(min(col_norm_vals) if col_norm_vals else 0.0)
            ideal_negative.append(max(col_norm_vals) if col_norm_vals else 0.0)

    raw_matrix = []
    norm_matrix = []
    for r in results:
        raw_matrix.append({
            "variant_id": r["variant_id"],
            "sku_code": r["sku_code"],
            "product_name": r["product_name"],
            "values": [r["raw_c1_stock"], r["raw_c2_sales"], r["raw_c3_margin"], r["raw_c4_demand"], r["raw_c5_cogs"]],
        })
        norm_matrix.append({
            "variant_id": r["variant_id"],
            "sku_code": r["sku_code"],
            "product_name": r["product_name"],
            "values": [r["norm_c1"], r["norm_c2"], r["norm_c3"], r["norm_c4"], r["norm_c5"]],
        })

    return jsonify({
        "status": "success",
        "session": session_data,
        "restock_params": RESTOCK_PARAMS,
        "audit": {
            "raw_decision_matrix": raw_matrix,
            "weighted_normalized_matrix": norm_matrix,
            "ideal_positive": [round(v, 5) for v in ideal_positive],
            "ideal_negative": [round(v, 5) for v in ideal_negative],
        },
    })


@dss_bp.post("/sessions/<int:session_id>/generate-po")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER, ROLE_WAREHOUSE_STAFF)
def generate_po_from_session(session_id):
    """
    Mengambil item hasil TOPSIS pada sesi ini (khusus yang is_within_budget=True atau ID yang dipilih),
    mengelompokkannya per Brand/Supplier, dan otomatis membuat dokumen Purchase Order (PO) baru.
    Status sesi diperbarui menjadi 'po_generated'.
    """
    user = current_user()
    session = DSSSession.query.get(session_id)
    if not session:
        return jsonify({"message": "Sesi DSS tidak ditemukan"}), 404

    data = request.get_json(silent=True) or {}
    selected_variant_ids = data.get("variant_ids")  # opsional jika custom checklist

    query = session.topsis_results.filter(DSSTopsisResult.recommended_restock_qty > 0)
    if selected_variant_ids:
        query = query.filter(DSSTopsisResult.variant_id.in_(selected_variant_ids))
    else:
        # Default: hanya yang masuk kuota anggaran & punya saran restock > 0
        query = query.filter_by(is_within_budget=True)

    items_to_po = query.all()
    if not items_to_po:
        return jsonify({"message": "Tidak ada SKU dengan saran restock > 0 yang dapat dibuatkan Purchase Order"}), 400

    # Default warehouse branch tujuan
    first_branch = TPSStoreBranch.query.first()
    dest_branch_id = first_branch.id if first_branch else None

    created_pos = []
    for item in items_to_po:
        variant = item.variant
        if not variant:
            continue
        product = variant.product_rel
        if not product:
            continue

        supplier_id = product.brand_id
        if not supplier_id:
            supplier = TPSBrandSupplier.query.first()
            supplier_id = supplier.id if supplier else 1

        po_num = _generate_po_number()
        qty = item.recommended_restock_qty or 2
        unit_cost = int(round(float(variant.cost_price or variant.price * 0.65)))
        total_cost = qty * unit_cost

        po = TPSPurchaseOrder(
            po_number=po_num,
            supplier_id=supplier_id,
            product_id=product.id,
            variant_id=variant.id,
            quantity=qty,
            unit_cost=unit_cost,
            total_cost=total_cost,
            status="submitted",
            destination_branch_id=dest_branch_id,
            requested_by=user.id if user else 1,
            notes=f"Auto-generated via DSS {session.session_code} (Rank #{item.rank_number}, Score: {item.preference_score:.4f})",
        )
        db.session.add(po)
        created_pos.append(po)

    session.status = "po_generated"
    db.session.commit()

    return jsonify({
        "status": "success",
        "message": f"{len(created_pos)} Purchase Order berhasil diajukan dari Sesi DSS {session.session_code}",
        "total_po_created": len(created_pos),
        "po_numbers": [p.po_number for p in created_pos],
        "session_status": session.status,
    })


# ============================================================================
# Impor penilaian AHP multi-penilai (CSV)
# ============================================================================
import csv
import io
import json

AHP_CSV_HEADER = ["penilai", "peran", "kriteria_a", "kriteria_b", "nilai"]
AHP_MIN_VALUE = 1.0 / 9.0
AHP_MAX_VALUE = 9.0
AHP_CSV_MAX_BYTES = 1024 * 1024
AHP_CSV_MAX_ROWS = 5000


def _parse_ahp_value(raw):
    """'3', '0.333', '0,333', atau '1/3' -> float. Melempar ValueError dengan pesan Indonesia."""
    text = str(raw or "").strip().replace(",", ".")
    if not text:
        raise ValueError("nilai kosong")
    try:
        if "/" in text:
            num, den = text.split("/", 1)
            num, den = float(num), float(den)
            if den == 0:
                raise ZeroDivisionError
            val = num / den
        else:
            val = float(text)
    except ZeroDivisionError:
        raise ValueError("penyebut pecahan tidak boleh 0")
    except ValueError:
        raise ValueError(f'nilai "{raw}" bukan angka atau pecahan yang valid')
    if not math.isfinite(val):
        raise ValueError(f'nilai "{raw}" tidak valid')
    if val < AHP_MIN_VALUE - 0.001 or val > AHP_MAX_VALUE + 1e-9:
        raise ValueError(f'nilai "{raw}" di luar rentang 1/9 sampai 9')
    return val


def _read_ahp_csv_upload():
    """Ambil teks CSV dari multipart (field 'file'). Mengembalikan (text, error_response)."""
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return None, (jsonify({"message": "Berkas CSV belum dipilih."}), 400)
    raw = upload.read(AHP_CSV_MAX_BYTES + 1)
    if len(raw) > AHP_CSV_MAX_BYTES:
        return None, (jsonify({"message": "Ukuran berkas melebihi 1 MB."}), 400)
    try:
        return raw.decode("utf-8-sig"), None
    except UnicodeDecodeError:
        return raw.decode("latin-1"), None


def _combine_geometric(rater_matrices, codes):
    """Rata-rata geometrik per sel atas; sel bawah = kebalikan; diagonal 1."""
    values = {}
    for i, a in enumerate(codes):
        values[(a, a)] = 1.0
        for j in range(i + 1, len(codes)):
            b = codes[j]
            logs = [math.log(m[(a, b)]) for m in rater_matrices]
            g = math.exp(sum(logs) / len(logs))
            values[(a, b)] = g
            values[(b, a)] = 1.0 / g
    return values


def _ahp_metrics(calc, codes):
    return {
        "weights": {codes[i]: round(calc["weights"][i], 6) for i in range(len(codes))},
        "lambda_max": round(calc["lambda_max"], 4),
        "ci": round(calc["ci"], 5),
        "ri": calc["ri"],
        "cr": round(calc["cr"], 5),
        "is_consistent": calc["cr"] <= 0.10,
    }


def _matrix_grid(values, codes):
    return [[round(values[(a, b)], 4) for b in codes] for a in codes]


def _invalid(errors):
    return {"errors": errors, "raters": [], "combined": None, "included": []}


def _analyze_ahp_csv(text, codes, include_names=None):
    """
    Parse + validasi + hitung. Tidak menulis ke database.
    Mengembalikan dict: errors, raters, combined, included.
    """
    errors = []
    code_index = {c: i for i, c in enumerate(codes)}
    expected_pairs = [(codes[i], codes[j]) for i in range(len(codes)) for j in range(i + 1, len(codes))]

    sample = text[:2048]
    delimiter = ";" if sample.count(";") > sample.count(",") else ","
    rows = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    if not rows:
        return _invalid([{"row": 1, "message": "Berkas kosong."}])

    header = [h.strip().lower() for h in rows[0]]
    if header != AHP_CSV_HEADER:
        return _invalid([{"row": 1, "message": f"Header harus tepat: {','.join(AHP_CSV_HEADER)}."}])
    if len(rows) - 1 > AHP_CSV_MAX_ROWS:
        return _invalid([{"row": None, "message": f"Jumlah baris melebihi batas {AHP_CSV_MAX_ROWS}."}])

    groups = {}  # casefold(nama) -> {name, role, first_row, pairs{(a,b): (value,row)}}
    for line_no, row in enumerate(rows[1:], start=2):
        if not any(cell.strip() for cell in row):
            continue
        if len(row) != 5:
            errors.append({"row": line_no, "message": f"Jumlah kolom {len(row)}, seharusnya 5."})
            continue
        name, role, a, b, raw_val = [c.strip() for c in row]
        a, b = a.upper(), b.upper()
        if not name:
            errors.append({"row": line_no, "message": "Nama penilai kosong."})
            continue
        if len(name) > 150 or len(role) > 100:
            errors.append({"row": line_no, "message": "Nama (maks 150) atau peran (maks 100) terlalu panjang."})
            continue
        row_ok = True
        for code in (a, b):
            if code not in code_index:
                errors.append({"row": line_no, "message": f'Kode kriteria "{code}" tidak dikenal (gunakan {codes[0]}..{codes[-1]}).'})
                row_ok = False
        g = groups.setdefault(name.casefold(), {"name": name, "role": role, "first_row": line_no, "pairs": {}})
        if role and g["role"] and role != g["role"]:
            errors.append({"row": line_no, "message": f'Peran penilai "{name}" berbeda dari baris sebelumnya ("{g["role"]}" vs "{role}").'})
            row_ok = False
        elif role and not g["role"]:
            g["role"] = role
        if not row_ok:
            continue
        if a == b:
            errors.append({"row": line_no, "message": f"Pasangan {a}-{b} tidak valid (kriteria sama)."})
            continue
        if code_index[a] > code_index[b]:
            errors.append({"row": line_no, "message": f"Pasangan terbalik {a}-{b}: tulis {b},{a} dengan nilai kebalikannya (hanya pasangan i<j)."})
            continue
        try:
            val = _parse_ahp_value(raw_val)
        except ValueError as exc:
            errors.append({"row": line_no, "message": f"{a}-{b}: {exc}."})
            continue
        if (a, b) in g["pairs"]:
            errors.append({"row": line_no, "message": f"Pasangan {a}-{b} duplikat untuk penilai {name} (sudah ada di baris {g['pairs'][(a, b)][1]})."})
            continue
        g["pairs"][(a, b)] = (val, line_no)

    if not groups and not errors:
        errors.append({"row": None, "message": "Tidak ada baris data."})

    raters = []
    for g in groups.values():
        missing = [f"{a}-{b}" for (a, b) in expected_pairs if (a, b) not in g["pairs"]]
        if missing:
            errors.append({
                "row": g["first_row"],
                "message": f'Penilai "{g["name"]}" kurang {len(missing)} dari {len(expected_pairs)} pasangan: {", ".join(missing)}.',
            })
            continue
        values = {(c, c): 1.0 for c in codes}
        for (a, b), (val, _) in g["pairs"].items():
            values[(a, b)] = val
            values[(b, a)] = 1.0 / val
        raters.append({
            "name": g["name"],
            "role": g["role"],
            "values": values,
            "pairs": {k: v[0] for k, v in g["pairs"].items()},
            "calc": compute_ahp_weights(values, codes),
        })

    result = {"errors": errors, "raters": raters, "combined": None, "included": []}
    if errors:
        return result

    if include_names is None:
        included = [r for r in raters if r["calc"]["cr"] <= 0.10]
    else:
        wanted = {n.casefold() for n in include_names}
        included = [r for r in raters if r["name"].casefold() in wanted]
    result["included"] = included
    if included:
        cvals = _combine_geometric([r["values"] for r in included], codes)
        result["combined"] = {"values": cvals, "calc": compute_ahp_weights(cvals, codes)}
    return result


def _rater_payload(r, codes, existing_names):
    calc = r["calc"]
    return {
        "name": r["name"],
        "role": r["role"],
        "matrix": _matrix_grid(r["values"], codes),
        "weights": {codes[i]: round(calc["weights"][i], 6) for i in range(len(codes))},
        "lambda_max": round(calc["lambda_max"], 4),
        "ci": round(calc["ci"], 5),
        "cr": round(calc["cr"], 5),
        "is_consistent": calc["cr"] <= 0.10,
        "label": "Konsisten" if calc["cr"] <= 0.10 else "Tidak konsisten",
        "will_replace": r["name"].casefold() in existing_names,
    }


def _criteria_codes():
    criteria = DSSCriterion.query.order_by(DSSCriterion.code.asc()).all()
    return criteria, [c.code for c in criteria]


def _parse_include_field():
    """None = tidak dikirim (default); False = format salah; list = daftar nama."""
    raw = request.form.get("include")
    if raw is None or raw == "":
        return None
    try:
        data = json.loads(raw)
    except ValueError:
        return False
    if not isinstance(data, list) or not all(isinstance(x, str) for x in data):
        return False
    return data


def _active_rater_count():
    return DSSAHPRater.query.filter_by(in_active_matrix=True).count() or None


@dss_bp.post("/ahp/import/preview")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def preview_ahp_import():
    """Validasi & hitung CSV penilaian AHP tanpa menyimpan apa pun."""
    text, err = _read_ahp_csv_upload()
    if err:
        return err
    include = _parse_include_field()
    if include is False:
        return jsonify({"message": "Parameter include harus berupa daftar nama (JSON)."}), 400
    _, codes = _criteria_codes()
    analysis = _analyze_ahp_csv(text, codes, include)
    if analysis["errors"]:
        return jsonify({"status": "invalid", "valid": False, "errors": analysis["errors"]})

    existing = {n.casefold() for (n,) in db.session.query(DSSAHPRater.name).filter(DSSAHPRater.source == "csv").all()}
    combined = analysis["combined"]
    return jsonify({
        "status": "success",
        "valid": True,
        "criteria_codes": codes,
        "raters": [_rater_payload(r, codes, existing) for r in analysis["raters"]],
        "included": [r["name"] for r in analysis["included"]],
        "combined": {
            "matrix": _matrix_grid(combined["values"], codes),
            "metrics": _ahp_metrics(combined["calc"], codes),
            "rater_count": len(analysis["included"]),
        } if combined else None,
    })


@dss_bp.post("/ahp/import/commit")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def commit_ahp_import():
    """
    Simpan penilai dari CSV (source 'csv', status 'submitted').
    TIDAK mengubah bobot aktif; penerapan hanya lewat POST /ahp/aggregate.
    """
    user = current_user()
    text, err = _read_ahp_csv_upload()
    if err:
        return err
    include = _parse_include_field()
    if include is False:
        return jsonify({"message": "Parameter include harus berupa daftar nama (JSON)."}), 400
    criteria, codes = _criteria_codes()
    crit_map = {c.code: c for c in criteria}

    analysis = _analyze_ahp_csv(text, codes, include)
    if analysis["errors"]:
        return jsonify({"message": "CSV tidak valid; periksa pratinjau.", "errors": analysis["errors"]}), 422
    if include is not None:
        known = {r["name"].casefold() for r in analysis["raters"]}
        unknown = [n for n in include if n.casefold() not in known]
        if unknown:
            return jsonify({"message": f"Penilai tidak ada di berkas: {', '.join(unknown)}."}), 400
    included = analysis["included"]
    if not included:
        return jsonify({"message": "Tidak ada penilai yang disertakan (default hanya penilai konsisten, CR ≤ 0.10)."}), 422

    replaced = []
    try:
        for r in included:
            rater = DSSAHPRater.query.filter(
                func.lower(DSSAHPRater.name) == r["name"].lower(), DSSAHPRater.source == "csv"
            ).first()
            if rater:
                replaced.append(rater.name)
                DSSAHPRaterValue.query.filter_by(rater_id=rater.id).delete()
                rater.created_at = datetime.utcnow()
            else:
                rater = DSSAHPRater(name=r["name"], source="csv")
                db.session.add(rater)
            rater.role_label = r["role"] or None
            rater.created_by = user.id if user else None
            rater.status = "submitted"
            rater.updated_at = datetime.utcnow()
            db.session.flush()
            for (a, b), val in r["pairs"].items():
                db.session.add(DSSAHPRaterValue(
                    rater_id=rater.id,
                    row_criterion_id=crit_map[a].id,
                    col_criterion_id=crit_map[b].id,
                    comparison_value=val,
                ))
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise

    try:
        from ..audit import log_action
        log_action(
            "IMPORT_AHP_RATINGS", "dss_ahp",
            after={"source": "csv", "raters": [r["name"] for r in included], "replaced": replaced},
        )
    except Exception:
        pass

    return jsonify({
        "status": "success",
        "message": f"{len(included)} penilai dari CSV disimpan. Bobot aktif belum berubah; gunakan Gabungkan penilaian untuk menerapkan.",
        "saved": len(included),
        "replaced": replaced,
    })


ROLE_LABELS = {
    ROLE_SUPER_ADMIN: "Super Admin",
    ROLE_MANAGER: "Manager",
    ROLE_FINANCE: "Finance",
    ROLE_WAREHOUSE_STAFF: "Staf Gudang",
}
AHP_FORM_ROLES = (ROLE_MANAGER, ROLE_WAREHOUSE_STAFF, ROLE_FINANCE, ROLE_SUPER_ADMIN)


def _stored_rater_calc(rater, criteria, codes):
    """Matriks penuh milik satu penilai tersimpan (diagonal 1, bawah = kebalikan) + hasil compute_ahp_weights."""
    id_to_code = {c.id: c.code for c in criteria}
    values = {(c, c): 1.0 for c in codes}
    for v in rater.values:
        a, b = id_to_code.get(v.row_criterion_id), id_to_code.get(v.col_criterion_id)
        if a and b and float(v.comparison_value) > 0:
            values[(a, b)] = float(v.comparison_value)
            values[(b, a)] = 1.0 / float(v.comparison_value)
    return values, compute_ahp_weights(values, codes)


def _rater_result(rater, criteria, codes):
    """Ringkasan satu penilai tersimpan untuk respons API."""
    values, calc = _stored_rater_calc(rater, criteria, codes)
    consistent = bool(calc and calc["cr"] <= 0.10)
    return {
        "id": rater.id,
        "name": rater.name,
        "role_label": rater.role_label,
        "source": rater.source,
        "status": rater.status,
        "staff_id": rater.staff_id,
        "cr": round(calc["cr"], 5) if calc else None,
        "is_consistent": consistent,
        "eligible": consistent and rater.status == "submitted",
        "weights": {codes[i]: round(calc["weights"][i], 6) for i in range(len(codes))} if calc else {},
        "in_active_matrix": bool(rater.in_active_matrix),
        "created_by_name": rater.creator.name if rater.creator else None,
        "created_at": rater.created_at.isoformat() + "Z" if rater.created_at else None,
        "updated_at": rater.updated_at.isoformat() + "Z" if rater.updated_at else None,
    }, values, calc


def _active_meta_dict():
    meta = DSSAHPActiveMeta.query.order_by(DSSAHPActiveMeta.id.desc()).first()
    if not meta:
        return None
    return {
        "source": meta.source,
        "rater_count": meta.rater_count,
        "consistency_ratio": round(meta.consistency_ratio, 5) if meta.consistency_ratio is not None else None,
        "applied_by_name": meta.applier.name if meta.applier else None,
        "applied_at": meta.applied_at.isoformat() + "Z" if meta.applied_at else None,
    }


@dss_bp.get("/ahp/raters")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def list_ahp_raters():
    """Daftar penilai (sumber form/csv, status, CR, bobot per kriteria)."""
    criteria, codes = _criteria_codes()
    items = [
        _rater_result(rater, criteria, codes)[0]
        for rater in DSSAHPRater.query.order_by(DSSAHPRater.name.asc()).all()
    ]
    return jsonify({
        "status": "success",
        "raters": items,
        "active_rater_count": sum(1 for i in items if i["in_active_matrix"]),
        "active_weights": _active_meta_dict(),
    })


@dss_bp.get("/ahp/raters/<int:rater_id>/matrix")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def get_ahp_rater_matrix(rater_id):
    """Matriks 5x5 penuh milik satu penilai (hanya baca)."""
    rater = db.session.get(DSSAHPRater, rater_id)
    if not rater:
        return jsonify({"message": "Penilai tidak ditemukan."}), 404
    criteria, codes = _criteria_codes()
    info, values, calc = _rater_result(rater, criteria, codes)
    if not calc:
        return jsonify({"message": "Gagal menghitung matriks penilai."}), 400
    return jsonify({
        "status": "success",
        "id": rater.id,
        "name": rater.name,
        "role_label": rater.role_label,
        "source": rater.source,
        "rater_status": rater.status,
        "in_active_matrix": bool(rater.in_active_matrix),
        "criteria": [{"code": c.code, "name": c.name} for c in criteria],
        "matrix": _matrix_grid(values, codes),
        "weights": info["weights"],
        "lambda_max": round(calc["lambda_max"], 4),
        "ci": round(calc["ci"], 5),
        "cr": round(calc["cr"], 5),
        "is_consistent": info["is_consistent"],
    })


# ---------------------------------------------------------------------------
# Penilaian AHP milik akun sendiri (form internal)
# ---------------------------------------------------------------------------
def _my_payload(rater, user, criteria, codes):
    base = {
        "status": "success",
        "name": user.name,
        "role_label": ROLE_LABELS.get(user.role, user.role),
        "criteria": [{"code": c.code, "name": c.name} for c in criteria],
    }
    if not rater:
        return {**base, "exists": False, "rater_status": None}
    info, values, calc = _rater_result(rater, criteria, codes)
    comparisons = {f"{a}_{b}": values[(a, b)] for i, a in enumerate(codes) for b in codes[i + 1:]}
    return {
        **base,
        "exists": True,
        "rater_status": rater.status,
        "comparisons": comparisons,
        "weights": info["weights"],
        "lambda_max": round(calc["lambda_max"], 4),
        "ci": round(calc["ci"], 5),
        "cr": round(calc["cr"], 5),
        "is_consistent": info["is_consistent"],
        "updated_at": info["updated_at"],
    }


@dss_bp.get("/ahp/my")
@roles_required(*AHP_FORM_ROLES)
def get_my_ahp():
    """Penilaian AHP milik akun yang sedang login (kosong bila belum mengisi)."""
    user = current_user()
    criteria, codes = _criteria_codes()
    rater = DSSAHPRater.query.filter_by(staff_id=user.id).first()
    return jsonify(_my_payload(rater, user, criteria, codes))


@dss_bp.put("/ahp/my")
@roles_required(*AHP_FORM_ROLES)
def save_my_ahp():
    """
    Simpan 10 perbandingan milik akun sendiri sebagai draft atau submitted.
    Hanya menulis data penilaian; bobot aktif tidak berubah.
    """
    user = current_user()
    data = request.get_json(silent=True) or {}
    status = data.get("status", "draft")
    if status not in ("draft", "submitted"):
        return jsonify({"message": "Status harus draft atau submitted."}), 400
    comps = data.get("comparisons")
    if not isinstance(comps, dict):
        return jsonify({"message": "Data comparisons wajib berupa objek {C1_C2: nilai}."}), 400

    criteria, codes = _criteria_codes()
    crit_map = {c.code: c for c in criteria}
    pairs = {}
    missing = []
    for i, a in enumerate(codes):
        for b in codes[i + 1:]:
            key = f"{a}_{b}"
            if key not in comps:
                missing.append(f"{a}-{b}")
                continue
            try:
                pairs[(a, b)] = _parse_ahp_value(comps[key])
            except ValueError as exc:
                return jsonify({"message": f"{a}-{b}: {exc}."}), 400
    if missing:
        return jsonify({"message": f"Pasangan belum lengkap: {', '.join(missing)}."}), 400

    values = {(c, c): 1.0 for c in codes}
    for (a, b), val in pairs.items():
        values[(a, b)] = val
        values[(b, a)] = 1.0 / val
    calc = compute_ahp_weights(values, codes)
    if status == "submitted" and calc["cr"] > 0.10:
        return jsonify({
            "message": f"Penilaian tidak dapat dikirim: CR = {calc['cr']:.4f} (> 0.10). Perbaiki perbandingan hingga konsisten, atau simpan sebagai draft.",
            "cr": round(calc["cr"], 5),
            "weights": {codes[i]: round(calc["weights"][i], 6) for i in range(len(codes))},
        }), 422

    try:
        rater = DSSAHPRater.query.filter_by(staff_id=user.id).first()
        if rater:
            DSSAHPRaterValue.query.filter_by(rater_id=rater.id).delete()
        else:
            rater = DSSAHPRater(staff_id=user.id, source="form", created_by=user.id)
            db.session.add(rater)
        rater.name = user.name
        rater.role_label = ROLE_LABELS.get(user.role, user.role)
        rater.status = status
        rater.updated_at = datetime.utcnow()
        db.session.flush()
        for (a, b), val in pairs.items():
            db.session.add(DSSAHPRaterValue(
                rater_id=rater.id,
                row_criterion_id=crit_map[a].id,
                col_criterion_id=crit_map[b].id,
                comparison_value=val,
            ))
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise

    payload = _my_payload(rater, user, criteria, codes)
    payload["message"] = "Penilaian dikirim." if status == "submitted" else "Draft penilaian disimpan."
    return jsonify(payload)


# ---------------------------------------------------------------------------
# Penggabungan penilai -> bobot aktif (satu-satunya jalur yang mengubah bobot)
# ---------------------------------------------------------------------------
@dss_bp.post("/ahp/aggregate")
@roles_required(ROLE_SUPER_ADMIN, ROLE_MANAGER)
def aggregate_ahp():
    """
    Gabungkan penilai (rata-rata geometrik per sel) dari SATU sumber ('form' atau 'csv').
    Body: {source, include?: [rater_id], preview?: bool}. Default include = semua yang submitted & konsisten.
    preview=true hanya menghitung. Penerapan menulis dss__ahp_matrices, dss__criteria.weight, dan metadata.
    """
    user = current_user()
    data = request.get_json(silent=True) or {}
    source = data.get("source")
    if source not in ("form", "csv"):
        return jsonify({"message": "Sumber harus 'form' atau 'csv'."}), 400
    include = data.get("include")
    preview = bool(data.get("preview"))
    if include is not None and (not isinstance(include, list) or not all(isinstance(i, int) for i in include)):
        return jsonify({"message": "Parameter include harus berupa daftar id penilai."}), 400

    criteria, codes = _criteria_codes()
    crit_map = {c.code: c for c in criteria}
    pool = DSSAHPRater.query.filter_by(source=source, status="submitted").all()
    results = {}
    for rater in pool:
        info, values, calc = _rater_result(rater, criteria, codes)
        if info["is_consistent"]:
            results[rater.id] = (rater, values)

    if include is None:
        chosen_ids = sorted(results.keys())
    else:
        invalid = [i for i in include if i not in results]
        if invalid:
            return jsonify({
                "message": f"Penilai id {', '.join(map(str, invalid))} tidak memenuhi syarat (harus sumber {source}, berstatus submitted, dan CR ≤ 0.10).",
            }), 422
        chosen_ids = sorted(set(include))

    if not chosen_ids:
        if preview:
            return jsonify({"status": "success", "preview": True, "source": source, "rater_count": 0, "combined": None, "can_apply": False})
        return jsonify({"message": "Tidak ada penilai yang dapat digabung."}), 422

    chosen = [results[i] for i in chosen_ids]
    combined = _combine_geometric([v for _, v in chosen], codes)
    ccalc = compute_ahp_weights(combined, codes)
    metrics = _ahp_metrics(ccalc, codes)
    can_apply = ccalc["cr"] <= 0.10

    if preview:
        return jsonify({
            "status": "success",
            "preview": True,
            "source": source,
            "rater_count": len(chosen),
            "included": chosen_ids,
            "combined": {"matrix": _matrix_grid(combined, codes), "metrics": metrics},
            "can_apply": can_apply,
        })
    if not can_apply:
        return jsonify({
            "message": f"CR matriks gabungan {ccalc['cr']:.4f} > 0.10; tidak diterapkan.",
            "combined": {"metrics": metrics},
        }), 422

    before = {
        "weights": {c.code: round(float(c.weight or 0), 4) for c in criteria},
        "meta": _active_meta_dict(),
    }
    try:
        for a in codes:
            for b in codes:
                cell = DSSAHPMatrix.query.filter_by(
                    row_criterion_id=crit_map[a].id, col_criterion_id=crit_map[b].id
                ).first()
                val = combined[(a, b)]
                if cell:
                    cell.comparison_value = val
                    cell.updated_by = user.id if user else None
                else:
                    db.session.add(DSSAHPMatrix(
                        row_criterion_id=crit_map[a].id, col_criterion_id=crit_map[b].id,
                        comparison_value=val, updated_by=user.id if user else None,
                    ))
        for idx, code in enumerate(codes):
            crit_map[code].weight = ccalc["weights"][idx]
        DSSAHPRater.query.update({DSSAHPRater.in_active_matrix: False})
        for rater, _ in chosen:
            rater.in_active_matrix = True
        db.session.add(DSSAHPActiveMeta(
            source=source,
            rater_count=len(chosen),
            consistency_ratio=ccalc["cr"],
            applied_by=user.id if user else None,
        ))
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise

    try:
        from ..audit import log_action
        log_action(
            "APPLY_AHP_WEIGHTS", "dss_ahp",
            before=before,
            after={
                "source": source,
                "raters": [r.name for r, _ in chosen],
                "rater_count": len(chosen),
                "weights": metrics["weights"],
                "cr": metrics["cr"],
            },
        )
    except Exception:
        pass

    return jsonify({
        "status": "success",
        "message": f"Bobot AHP diterapkan dari {len(chosen)} penilai (sumber {source}, CR gabungan {ccalc['cr']:.4f}).",
        "rater_count": len(chosen),
        "ahp_metrics": metrics,
        "active_weights": _active_meta_dict(),
    })
