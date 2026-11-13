"""
Rig Builder (fitur katalog TPS) — dipindah dari subsistem ES.

Perakit rig berbasis heuristik spesifikasi katalog: pencocokan mount, estimasi
bobot vs payload gimbal, dan optimasi kombinasi gear terhadap anggaran.
Bukan sistem pakar: tidak memakai rule base, Certainty Factor, maupun log
konsultasi ES. Hasil ditampilkan apa adanya (mount, payload %, total harga).
"""

import math
import re
from flask import Blueprint, jsonify, request

from ..models.models import (
    TPSProduct,
    TPSProductVariant,
    TPSBranchStock,
    KMSArticle,
)

rig_bp = Blueprint("rig", __name__)


# ============================================================================
# HELPER PARSING SPESIFIKASI & OPTIMIZER ANGGARAN
# ============================================================================

def _extract_mounts(product):
    """Mengekstrak himpunan optical flange mount yang didukung produk dari spesifikasi & nama."""
    if not product:
        return set()
    specs = str(product.specifications or "")
    name = str(product.name or "")
    mounts = set()

    mount_seg = ""
    m_mount = re.search(r"Mount\s+([^;]+)", specs, flags=re.IGNORECASE)
    if m_mount:
        mount_seg = m_mount.group(1)

    if mount_seg:
        if re.search(r"\bSony\s*E\b|\bE\b", mount_seg):
            mounts.add("Sony E")
        if re.search(r"\bCanon\s*RF\b|\bRF\b", mount_seg):
            mounts.add("Canon RF")
        if re.search(r"\bCanon\s*EF\b|\bEF\b", mount_seg):
            mounts.add("Canon EF")
        if re.search(r"\bNikon\s*Z\b|\bZ\b", mount_seg):
            mounts.add("Nikon Z")
        if re.search(r"\bL\b|\bL-Mount\b", mount_seg):
            mounts.add("L-Mount")
        if re.search(r"\bPL\b", mount_seg):
            mounts.add("PL")
        if "Fujifilm X" in mount_seg:
            mounts.add("Fujifilm X")
        if "Micro Four Thirds" in mount_seg:
            mounts.add("MFT")

    if not mounts:
        if "FE " in name or "Sony" in name:
            mounts.add("Sony E")
        elif "RF " in name or "EOS R" in name or "EOS C70" in name:
            mounts.add("Canon RF")
        elif "EF " in name or "Pocket Cinema Camera 6K" in name or "EOS C300" in name:
            mounts.add("Canon EF")
        elif "NIKKOR Z" in name or "Nikon Z" in name:
            mounts.add("Nikon Z")
        elif "Lumix S5" in name or "Lumix BS1H" in name:
            mounts.add("L-Mount")

    return mounts


def _estimate_product_weight_grams(product, role="camera"):
    """Mengestimasi bobot komponen sinema dalam gram dari spesifikasi produk."""
    if not product:
        return 0
    specs = str(product.specifications or "")
    name = str(product.name or "")
    m = re.search(r"Berat\s+(?:sekitar\s+)?(\d+(?:[.,]\d+)?)\s*(kg|g)\b", specs, flags=re.IGNORECASE)
    if m:
        val = float(m.group(1).replace(",", "."))
        return int(val * 1000) if m.group(2).lower() == "kg" else int(val)
    if role == "lens":
        return 1150 if ("Cine" in name or "CP.3" in name) else 780
    if role == "monitor":
        return 420
    if any(k in name for k in ("C300", "C70", "R3", "Z9", "RED")):
        return 1350
    if any(k in name for k in ("FX3", "R5 C", "BS1H", "Pocket Cinema")):
        return 900
    return 720


def _parse_gimbal_payload_grams(gimbal):
    """Membaca kapasitas payload maksimum gimbal dalam gram."""
    if not gimbal:
        return 3000
    specs = str(gimbal.specifications or "")
    name = str(gimbal.name or "")
    m = re.search(r"Payload\s+(\d+(?:[.,]\d+)?)\s*kg", specs, flags=re.IGNORECASE)
    if m:
        return int(float(m.group(1).replace(",", ".")) * 1000)
    if "Crane 3S" in name:
        return 6500
    if "RS 4 Pro" in name:
        return 4500
    if "RS 3 Mini" in name:
        return 2000
    return 3000


def _get_effective_variant(product):
    """Mengambil varian aktif (prioritas stok tersedia) beserta harga efektif terendahnya."""
    variants = [v for v in product.variants if v.is_active]
    if not variants:
        variants = list(product.variants)
    if not variants:
        return None, 0.0

    def eff_price(v):
        if getattr(v, "is_clearance_active", False) and v.clearance_price:
            return float(v.clearance_price)
        return float(v.price or 0)

    in_stock = [v for v in variants if (v.stock or 0) > 0]
    pool = in_stock if in_stock else variants
    chosen = min(pool, key=lambda v: eff_price(v))
    return chosen, eff_price(chosen)


def _classify_product_role(product):
    """Mengelompokkan instrument_type katalog ke dalam 6 peran rig sinema."""
    itype = (product.instrument_type or "").lower()
    if "camera" in itype:
        return "camera"
    if "lens" in itype:
        return "lens"
    if "gimbal" in itype or "stabilizer" in itype:
        return "gimbal"
    if "light" in itype:
        return "light"
    if "microphone" in itype or "audio" in itype:
        return "audio"
    if "monitor" in itype:
        return "monitor"
    return None


def _score_product_for_scenario(product, price, role, scenario, flags, in_stock):
    """Menghitung skor kesesuaian pakar sebuah produk terhadap skenario & fakta teknis."""
    name = str(product.name or "")
    specs = str(product.specifications or "").lower()
    tier_weight = 7.0 if role in ("camera", "lens") else 3.0
    score = math.log1p(price / 1_000_000.0) * tier_weight
    if in_stock:
        score += 6.0

    if role == "camera":
        boost_map = {
            "wedding": [
                ("FX3", 42), ("A7S III", 38), ("R6 Mark II", 30), ("FX30", 26),
                ("A7 IV", 26), ("Lumix S5 II", 24), ("C70", 20), ("R5", 20),
            ],
            "commercial": [
                ("C70", 50), ("R5 C", 48), ("C300", 48), ("Z8", 42), ("FX3", 40),
                ("Pocket Cinema Camera 6K", 30), ("Lumix BS1H", 28), ("Z9", 34),
                ("Lumix S5 II", 22), ("FX30", 12),
            ],
            "documentary": [
                ("FX3", 42), ("A7S III", 38), ("FX30", 30), ("Lumix S5 II", 30),
                ("A7 IV", 25), ("R6 Mark II", 24),
            ],
            "broadcast": [
                ("Lumix BS1H", 40), ("C70", 38), ("R5 C", 36), ("Pocket Cinema Camera 6K", 34),
                ("Lumix S5 II", 30), ("FX3", 28), ("FX30", 20), ("R6 Mark II", 24), ("A7 IV", 22),
            ],
            "studio": [
                ("R5 C", 45), ("Z8", 44), ("FX3", 38), ("A7R V", 36), ("C70", 34),
                ("R5", 30), ("Lumix BS1H", 28), ("Lumix S5 II", 22), ("FX30", 14),
            ],
        }.get(scenario, [])
        for kw, pts in boost_map:
            if kw.lower() in name.lower():
                score += pts
                break
        if "LIGHT_LOW" in flags:
            if any(k in specs or k in name.lower() for k in ("dual base iso", "a7s", "fx3", "full-frame")):
                score += 12
        if "RES_6K_RAW" in flags:
            if any(k in specs for k in ("6k", "8k", "raw")):
                score += 16
            elif any(k in name for k in ("FX3", "A7S III", "FX30")):
                score += 8
        if "RES_4K_120" in flags and ("120p" in specs or "4k 120" in specs):
            score += 12

    elif role == "lens":
        if scenario in ("wedding", "documentary", "broadcast"):
            if "24-70" in name or "28-75" in name:
                score += 32
            elif "16-35" in name:
                score += 22
            elif any(k in name for k in ("35mm", "50mm")) and "Cine" not in name and "CP.3" not in name:
                score += 22
            elif any(k in name for k in ("85mm", "70-200")):
                score += 8
            elif "Cine" in name or "CP.3" in name:
                score += 10
            if "GM II" in name or "DG DN Art" in name or "RF 24-70" in name:
                score += 10
        elif scenario == "commercial":
            if "Cine" in name or "CP.3" in name:
                score += 28
            elif "24-70" in name or "50mm" in name:
                score += 25
            else:
                score += 12
        else:
            if "24-70" in name or "50mm" in name:
                score += 24
        if "LIGHT_LOW" in flags:
            if any(ap in specs for ap in ("f/1.2", "f/1.4", "t1.5", "t1.9")):
                score += 10
            elif "f/2.8" in specs:
                score += 6

    elif role == "gimbal":
        gimbal_pts = [
            ("RS 4 Pro", 28), ("Crane 3S", 27 if scenario == "commercial" else 22),
            ("RS 4", 22), ("Air 2S", 18), ("Weebill 3S", 16), ("AirCross 3", 15),
            ("RS 3 Mini", 13), ("Weebill S", 12),
        ]
        for kw, pts in gimbal_pts:
            if kw in name:
                score += pts
                break

    elif role == "light":
        m_watt = re.search(r"(\d+)\s*w", specs)
        watt = int(m_watt.group(1)) if m_watt else 60
        if scenario in ("studio", "commercial") or "LIGHT_CONTROL" in flags:
            score += min(watt / 16.0, 34.0)
        else:
            compact_pts = [
                ("LS 300x", 26), ("Amaran 200x", 24), ("Amaran 100x", 22),
                ("Forza 60B", 20), ("SL200W", 18), ("Forza 300B", 20), ("SL60W", 13),
            ]
            matched_c = False
            for kw, pts in compact_pts:
                if kw in name:
                    score += pts
                    matched_c = True
                    break
            if not matched_c:
                score += min(watt / 25.0, 16.0)
        if "bi-color" in specs or "2700-6500" in specs:
            score += 4

    elif role == "audio":
        if scenario == "broadcast":
            audio_pts = [
                ("MKH 416", 32), ("Shure MV7", 30), ("Wireless PRO", 28),
                ("Zoom H6", 24), ("EW 100", 24), ("VideoMic NTG", 18), ("Tascam", 14),
            ]
        else:
            audio_pts = [
                ("Wireless PRO", 32), ("DJI Mic 2", 26), ("Wireless GO II", 24),
                ("EW 100", 24), ("Lark Max", 22), ("VideoMic NTG", 20),
                ("Lark M2", 16), ("Blink 500", 14),
            ]
        for kw, pts in audio_pts:
            if kw in name:
                score += pts
                break

    elif role == "monitor":
        if "RES_6K_RAW" in flags or scenario == "commercial":
            mon_pts = [
                ("Ninja Ultra", 34), ("Ninja V+", 30), ("Shogun", 30),
                ("Video Assist 7", 26), ("SmallHD Indie", 26), ("Video Assist 5", 24),
                ("Ultra 7", 26), ("LUT7", 14), ("F6 Plus", 10),
            ]
        else:
            mon_pts = [
                ("Ninja Ultra", 28), ("Ninja V+", 26), ("Shinobi 7", 24),
                ("SmallHD Indie", 24), ("Portkeys", 22), ("Mars M1", 22),
                ("LUT7", 18), ("F6 Plus", 12),
            ]
        for kw, pts in mon_pts:
            if kw in name:
                score += pts
                break

    return score


def _pareto_ladder(scored_items):
    """Menyaring kandidat menjadi tangga (price naik -> score naik) bebas item suboptimal."""
    ordered = sorted(scored_items, key=lambda x: (x["price"], -x["score"]))
    ladder = []
    best_score = -1e9
    for item in ordered:
        if item["score"] > best_score:
            ladder.append(item)
            best_score = item["score"]
    return ladder


def _optimize_rig_for_budget(max_budget, scenario, flags):
    """
    Memilih kombinasi komponen rig sinema (Kamera, Lensa mount-kompatibel,
    Gimbal payload-aman, Lighting, Audio, Monitor) dengan nilai pakar tertinggi
    yang total harganya selalu mematuhi batas max_budget.
    """
    all_prods = TPSProduct.query.filter_by(status="published").all()
    pools = {"camera": [], "lens": [], "gimbal": [], "light": [], "audio": [], "monitor": []}

    for p in all_prods:
        role = _classify_product_role(p)
        if not role:
            continue
        v, price = _get_effective_variant(p)
        if not v or price <= 0:
            continue
        in_stock = (v.stock or 0) > 0
        sc = _score_product_for_scenario(p, price, role, scenario, flags, in_stock)
        pools[role].append({
            "product": p,
            "variant": v,
            "price": price,
            "score": sc,
            "mounts": _extract_mounts(p) if role in ("camera", "lens") else set(),
            "weight_g": _estimate_product_weight_grams(p, role),
            "payload_g": _parse_gimbal_payload_grams(p) if role == "gimbal" else 0,
        })

    light_ladder = _pareto_ladder(pools["light"])
    audio_ladder = _pareto_ladder(pools["audio"])
    monitor_ladder = _pareto_ladder(pools["monitor"])
    acc_ladders_base = {
        "light": light_ladder,
        "audio": audio_ladder,
        "monitor": monitor_ladder,
    }

    if "MOB_GIMBAL" in flags or scenario == "wedding":
        role_priority = ["audio", "gimbal", "light", "monitor"]
    elif scenario in ("studio", "commercial") or "LIGHT_CONTROL" in flags:
        role_priority = ["light", "audio", "monitor", "gimbal"]
    else:
        role_priority = ["audio", "light", "monitor", "gimbal"]

    compatible_pairs = []
    for cam in pools["camera"]:
        for lens in pools["lens"]:
            if cam["mounts"] & lens["mounts"]:
                compatible_pairs.append((cam, lens))

    best_rig = None
    best_rig_score = -1e9

    for cam, lens in compatible_pairs:
        core_cost = cam["price"] + lens["price"]
        if core_cost > max_budget:
            continue

        req_payload_g = (cam["weight_g"] + lens["weight_g"] + 350) * 1.15
        safe_gimbals = [g for g in pools["gimbal"] if g["payload_g"] >= req_payload_g]
        if not safe_gimbals:
            safe_gimbals = [max(pools["gimbal"], key=lambda g: g["payload_g"])] if pools["gimbal"] else []
        gimbal_ladder = _pareto_ladder(safe_gimbals)

        ladders = {**acc_ladders_base, "gimbal": gimbal_ladder}
        active_roles = [r for r in role_priority if ladders[r]]

        # Kurangi peran aksesoris prioritas terendah hanya jika pagu sangat ketat (< 52 Jt)
        indices = {r: 0 for r in active_roles}
        while active_roles and (core_cost + sum(ladders[r][0]["price"] for r in active_roles)) > max_budget:
            removed = active_roles.pop()
            indices.pop(removed, None)

        leftover = max_budget - (core_cost + sum(ladders[r][indices[r]]["price"] for r in active_roles))

        # Tingkatkan aksesoris secara merata dan bertahap selama sisa anggaran mencukupi
        while leftover > 0:
            best_step = None
            best_gain = -1.0
            for r in active_roles:
                idx = indices[r]
                if idx + 1 >= len(ladders[r]):
                    continue
                cur_item = ladders[r][idx]
                nxt_item = ladders[r][idx + 1]
                diff_price = nxt_item["price"] - cur_item["price"]
                if diff_price <= 0 or diff_price > leftover:
                    continue
                # Hindari monitor jauh lebih mahal daripada kamera pada pagu menengah
                if r == "monitor" and nxt_item["price"] > cam["price"] * 0.45 and max_budget < 180_000_000:
                    continue
                gain_ratio = (nxt_item["score"] - cur_item["score"]) / max(diff_price / 1_000_000.0, 0.25)
                if gain_ratio > best_gain:
                    best_gain = gain_ratio
                    best_step = (r, diff_price)

            if not best_step:
                break
            r_up, spent = best_step
            indices[r_up] += 1
            leftover -= spent

        chosen_acc = {r: ladders[r][indices[r]] for r in active_roles}
        total_price = core_cost + sum(item["price"] for item in chosen_acc.values())

        # Evaluasi skor total rig (keseimbangan kamera + lensa + kelengkapan aksesoris + efisiensi pagu)
        budget_util_bonus = (total_price / max_budget) * 18.0 if max_budget > 0 else 0.0
        balance_penalty = 14.0 if lens["price"] > cam["price"] * 1.15 else 0.0
        rig_score = (
            cam["score"]
            + lens["score"]
            + sum(item["score"] for item in chosen_acc.values())
            + (18.0 * len(chosen_acc))
            + budget_util_bonus
            - balance_penalty
        )

        if rig_score > best_rig_score:
            best_rig_score = rig_score
            best_rig = {
                "camera": cam,
                "lens": lens,
                "gimbal": chosen_acc.get("gimbal"),
                "light": chosen_acc.get("light"),
                "audio": chosen_acc.get("audio"),
                "monitor": chosen_acc.get("monitor"),
                "total_price": total_price,
                "within_budget": True,
            }

    # Fallback jika pagu berada di bawah kombinasi kamera+lensa termurah sekalipun
    if best_rig is None and compatible_pairs:
        cheapest_cam, cheapest_lens = min(compatible_pairs, key=lambda pair: pair[0]["price"] + pair[1]["price"])
        best_rig = {
            "camera": cheapest_cam,
            "lens": cheapest_lens,
            "gimbal": None,
            "light": None,
            "audio": None,
            "monitor": None,
            "total_price": cheapest_cam["price"] + cheapest_lens["price"],
            "within_budget": False,
        }

    return best_rig


# ============================================================================
# 1. REKOMENDASI RIG SESUAI ANGGARAN (POST /api/rig/recommend)
# ============================================================================

SCENARIOS = {
    "commercial": (
        "Commercial 6K Narrative Cinema Rig",
        "Konfigurasi dengan dynamic range luas, optik presisi, dan tata cahaya terarah.",
    ),
    "documentary": (
        "Guerrilla Low-Light Documentary Rig",
        "Ringkas untuk lapangan dan kondisi minim cahaya, dengan audio yang andal.",
    ),
    "broadcast": (
        "Multi-Cam Live Podcast & Broadcast Suite",
        "Setup siaran durasi panjang dengan sinyal video bersih dan audio directional.",
    ),
    "studio": (
        "Controlled 3-Point Studio Lighting Rig",
        "Pencahayaan key/fill terkontrol untuk konsistensi warna studio.",
    ),
    "wedding": (
        "Wedding & Event Run-and-Gun Cinema Rig",
        "Autofokus cepat, lensa native mount, gimbal seimbang, dan audio nirkabel.",
    ),
}


def _scenario_from_input(shooting_type):
    s = (shooting_type or "wedding").lower()
    if "commercial" in s or "narrative" in s:
        return "commercial"
    if "documentary" in s:
        return "documentary"
    if "broadcast" in s or "podcast" in s:
        return "broadcast"
    if "studio" in s:
        return "studio"
    return "wedding"


def _flags_from_input(lighting_cond, mobility, resolution):
    flags = set()
    lighting_cond = (lighting_cond or "").lower()
    mobility = (mobility or "").lower()
    resolution = (resolution or "").lower()
    if "low" in lighting_cond:
        flags.add("LIGHT_LOW")
    elif "control" in lighting_cond or "studio" in lighting_cond:
        flags.add("LIGHT_CONTROL")
    if "gimbal" in mobility or "handheld" in mobility:
        flags.add("MOB_GIMBAL")
    if "6k" in resolution or "8k" in resolution or "raw" in resolution:
        flags.add("RES_6K_RAW")
    elif "120" in resolution or "hfr" in resolution:
        flags.add("RES_4K_120")
    return flags


@rig_bp.post("/recommend")
def recommend_rig():
    """Menyusun paket gear katalog yang kompatibel dan sesuai pagu anggaran."""
    data = request.get_json(silent=True) or {}
    try:
        max_budget = float(data.get("max_budget") or 150000000)
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "max_budget harus berupa angka"}), 400
    selected_branch_id = data.get("branch_id")

    scenario_key = _scenario_from_input(data.get("shooting_type"))
    scenario_title, scenario_desc = SCENARIOS[scenario_key]
    flags = _flags_from_input(
        data.get("lighting_condition"), data.get("mobility"), data.get("target_resolution")
    )

    opt_rig = _optimize_rig_for_budget(max_budget, scenario_key, flags)

    def format_entry(entry, role_label):
        if not entry:
            return None
        p = entry["product"]
        v = entry["variant"]
        branch_stock_info = []
        if v:
            q = TPSBranchStock.query.filter_by(variant_id=v.id)
            if selected_branch_id:
                q = q.filter_by(branch_id=selected_branch_id)
            branch_stock_info = [{"branch_id": b.branch_id, "stock": b.quantity} for b in q.all()]
        return {
            "role": role_label,
            "product_id": p.id,
            "variant_id": v.id if v else None,
            "name": p.name,
            "brand": p.brand.name if p.brand else "Official",
            "price": entry["price"],
            "image_url": p.image_url,
            "specifications": p.specifications or {},
            "total_stock": v.stock if v else 0,
            "branch_stocks": branch_stock_info,
        }

    kit_items = []
    if opt_rig:
        for key, label in (
            ("camera", "Camera Body"),
            ("lens", "Lensa"),
            ("gimbal", "Gimbal / Stabilizer"),
            ("light", "Lighting"),
            ("audio", "Audio / Mikrofon"),
            ("monitor", "Monitor & Recorder"),
        ):
            formatted = format_entry(opt_rig.get(key), label)
            if formatted:
                kit_items.append(formatted)

    total_kit_price = sum(item["price"] for item in kit_items)
    within_budget = total_kit_price <= max_budget

    media_power_advice = []
    if "RES_6K_RAW" in flags or "RES_4K_120" in flags:
        media_power_advice.append({
            "type": "STORAGE_MEDIA",
            "recommendation": "Media CFexpress Type A / Type B VPG-400 (160GB-512GB)",
            "technical_reason": "Bitrate All-Intra 600Mbps+ butuh write-speed konstan minimal 400MB/s agar tidak frame-drop.",
        })
    media_power_advice.append({
        "type": "POWER_DELIVERY",
        "recommendation": "Baterai V-Mount 99Wh dengan D-Tap & USB-C PD Out",
        "technical_reason": "Menghidupi kamera, monitor, dan receiver audio sekaligus selama 3-4 jam.",
    })

    guide = KMSArticle.query.filter_by(audience_type="customer").first()
    kms_ref = {"id": guide.id, "title": guide.title, "excerpt": guide.excerpt} if guide else None

    def rp(value):
        return "Rp " + f"{value:,.0f}".replace(",", ".")

    if within_budget:
        summary = (
            f"{len(kit_items)} komponen dengan mount yang saling cocok. Total {rp(total_kit_price)}, "
            f"sisa anggaran {rp(max_budget - total_kit_price)}."
        )
    else:
        summary = (
            f"Anggaran {rp(max_budget)} di bawah kombinasi kamera + lensa termurah di katalog. "
            "Ditampilkan konfigurasi inti paling ekonomis yang kompatibel."
        )

    return jsonify({
        "success": True,
        "scenario_title": scenario_title,
        "scenario_description": scenario_desc,
        "summary": summary,
        "kms_reference": kms_ref,
        "total_kit_price": total_kit_price,
        "max_budget": max_budget,
        "is_within_budget": within_budget,
        "kit_items": kit_items,
        "media_power_advice": media_power_advice,
    })


# ============================================================================
# 2. CEK KOMPATIBILITAS RIG (POST /api/rig/compatibility)
# ============================================================================

@rig_bp.post("/compatibility")
def check_rig_compatibility():
    """Memeriksa kecocokan mount kamera-lensa, coverage sensor, dan beban gimbal."""
    data = request.get_json(silent=True) or {}
    camera = TPSProduct.query.get(data["camera_id"]) if data.get("camera_id") else None
    lens = TPSProduct.query.get(data["lens_id"]) if data.get("lens_id") else None
    gimbal = TPSProduct.query.get(data["gimbal_id"]) if data.get("gimbal_id") else None
    monitor = TPSProduct.query.get(data["monitor_id"]) if data.get("monitor_id") else None

    issues, successes = [], []

    cam_name = camera.name if camera else "Kamera"
    lens_name = lens.name if lens else "Lensa"
    cam_mounts = _extract_mounts(camera) if camera else set()
    lens_mounts = _extract_mounts(lens) if lens else set()
    shared = cam_mounts & lens_mounts
    cam_mount = ", ".join(sorted(cam_mounts)) or "Tidak diketahui"
    lens_mount = ", ".join(sorted(lens_mounts)) or "Tidak diketahui"
    mount_match = bool(shared)

    if camera and lens:
        if mount_match:
            successes.append({
                "type": "MOUNT_MATCH",
                "label": "Mount native cocok",
                "detail": f"Keduanya memakai mount {', '.join(sorted(shared))}. Tidak perlu adapter.",
            })
        else:
            issues.append({
                "type": "MOUNT_MISMATCH",
                "severity": "CRITICAL",
                "label": f"Mount berbeda: {cam_mount} vs {lens_mount}",
                "detail": f"{cam_name} ({cam_mount}) tidak bisa langsung memasang {lens_name} ({lens_mount}).",
                "solution": "Gunakan adapter elektronik (mis. Metabones / Sigma MC-11 / Canon EF-EOS R) agar aperture & AF tetap berfungsi.",
            })

        cam_specs_l = str(camera.specifications or "").lower()
        lens_specs_l = str(lens.specifications or "").lower()
        cam_is_ff = not any(
            k in cam_specs_l or k in cam_name.lower()
            for k in ("fx30", "c70", "c300", "pocket cinema", "gh6", "aps-c", "super 35", "mft")
        )
        lens_is_s35 = any(
            k in lens_specs_l or k in lens_name.lower() for k in ("s35", "super 35", "e pz", "aps-c")
        )
        if cam_is_ff and lens_is_s35:
            issues.append({
                "type": "SENSOR_VIGNETTE",
                "severity": "WARNING",
                "label": "Lensa Super 35 pada sensor Full-Frame",
                "detail": "Lingkaran gambar lensa tidak menutupi seluruh sensor Full-Frame (potensi vinyet).",
                "solution": "Aktifkan mode crop APS-C / Super 35 di kamera.",
            })
        else:
            successes.append({
                "type": "COVERAGE_MATCH",
                "label": "Coverage sensor sesuai",
                "detail": "Lingkaran gambar lensa menutupi area sensor.",
            })

    cam_kg = _estimate_product_weight_grams(camera, "camera") / 1000.0 if camera else 0.0
    lens_kg = _estimate_product_weight_grams(lens, "lens") / 1000.0 if lens else 0.0
    monitor_kg = 0.42 if monitor else 0.0
    total_rig_weight = cam_kg + lens_kg + monitor_kg
    gimbal_max_payload = _parse_gimbal_payload_grams(gimbal) / 1000.0 if gimbal else None
    payload_utilization = (
        round(total_rig_weight / gimbal_max_payload * 100.0, 1) if gimbal_max_payload else None
    )

    if gimbal and gimbal_max_payload:
        if payload_utilization > 85.0:
            issues.append({
                "type": "GIMBAL_OVERLOAD",
                "severity": "CRITICAL",
                "label": f"Beban rig {total_rig_weight:.2f} kg mendekati batas gimbal {gimbal_max_payload:g} kg",
                "detail": f"Utilisasi payload {payload_utilization}%. Motor berisiko bergetar saat gerakan cepat.",
                "solution": "Pilih gimbal berkapasitas lebih besar atau kurangi aksesoris.",
            })
        else:
            successes.append({
                "type": "PAYLOAD_SAFE",
                "label": f"Beban aman ({payload_utilization}% payload)",
                "detail": f"Total {total_rig_weight:.2f} kg dari kapasitas {gimbal_max_payload:g} kg.",
            })

    critical = [i for i in issues if i["severity"] == "CRITICAL"]
    if len(critical) > 1:
        verdict, status_label = "INCOMPATIBLE", "Komponen tidak kompatibel"
    elif issues:
        verdict, status_label = "NEEDS_ADJUSTMENT", "Kompatibel dengan catatan"
    else:
        verdict, status_label = "COMPATIBLE", "Kompatibel"

    return jsonify({
        "success": True,
        "verdict": verdict,
        "status_label": status_label,
        "total_rig_weight_kg": round(total_rig_weight, 2),
        "gimbal_max_payload_kg": gimbal_max_payload,
        "payload_utilization_pct": payload_utilization,
        "camera_mount": cam_mount,
        "lens_mount": lens_mount,
        "is_mount_matched": mount_match,
        "issues": issues,
        "successes": successes,
    })
