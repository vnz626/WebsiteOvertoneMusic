"""
Backfill data histori DEMO untuk EIS (flag `--demo-history` di init_eis_db.py).

Data seed di overtone_store hanya berisi beberapa puluh order, jadi tidak cukup untuk menampilkan
tren, perbandingan bulan lalu, atau capaian target. Backfill ini mengisi 12 bulan ke belakang
LANGSUNG ke tabel fakta EIS (penjualan, retur, snapshot stok akhir bulan). Semua baris diberi
`is_synthetic = 1`. Hasilnya deterministik (random.Random(42)).

Aturan:
- Basis diambil dari rata-rata harian data ASLI per cabang x kategori (dicampur 50/50 dengan rata-rata
  per cabang agar cabang yang kebetulan belum punya order tetap wajar; bila data asli kosong dipakai angka dasar).
- Variasi: musiman (Des/Lebaran naik, Feb turun), pertumbuhan 2%/bulan, noise acak +-15%,
  akhir pekan lebih ramai untuk showroom.
- SKU sintetis dipilih dari pita harga tengah tiap kategori (mengurangi variansi karena volume data kecil).
- Skenario demo yang sengaja dibuat: 1 cabang underperform 3 bulan terakhir (showroom dengan omset asli terkecil) dan
  1 kategori yang marginnya turun karena diskon (Cinema & Prime Lenses).
- Rentang tanggal sintetis: (a) 1 bulan ke-12 s/d sehari sebelum order asli pertama, dan
  (b) sehari setelah order asli terakhir s/d kemarin. Keduanya tidak tumpang tindih dengan data asli.
  Bagian (b) tidak disebut di dokumen arahan: data seed berhenti beberapa hari sebelum hari ini,
  sehingga tanpa itu bulan berjalan hampir kosong dan seluruh scorecard bulan berjalan merah.
- Retur sintetis dihasilkan dari penjualan sintetis (probabilitas per kategori), dan snapshot stok
  sintetis akhir bulan diturunkan dari snapshot stok asli hari ini.
"""

import math
import random
from datetime import date, datetime, timedelta

from sqlalchemy import text

from ..extensions import db
from ..models.eis_models import (
    EisFactInventorySnapshot,
    EisFactReturnsDaily,
    EisFactSalesDaily,
)
from .eis_etl import aging_bucket, eis_engine, etl_run, to_date_key
from .eis_kpi import shift_period

MARGIN_DROP_CATEGORY = "Cinema & Prime Lenses"

SEASON = {1: 0.95, 2: 0.85, 3: 1.25, 4: 1.00, 5: 1.00, 6: 1.05,
          7: 1.00, 8: 1.00, 9: 1.00, 10: 1.00, 11: 1.08, 12: 1.30}
GROWTH_PER_MONTH = 0.02
SHIPPING_FLAT = 150_000  # sama dengan ongkir di data order asli
# faktor cabang underperform: 2 bulan lalu, bulan lalu, bulan berjalan
UNDERPERFORM_FACTORS = (0.80, 0.55, 0.35)
# pengali harga (diskon) kategori margin turun: 2 bulan lalu, bulan lalu, bulan berjalan
MARGIN_DROP_PRICE_MULT = (0.98, 0.94, 0.86)

DEFAULT_DAILY_BASE = {"flagship": 5_000_000, "showroom": 3_000_000, "online": 4_000_000}
WEEKDAY_FACTOR, WEEKEND_FACTOR = 0.875, 1.31  # rata-rata mingguan = 1,0


def _month_index(d, current):
    """Selisih bulan: 0 = bulan berjalan, 1 = bulan lalu, dst."""
    return (current.year - d.year) * 12 + (current.month - d.month)


def _chunks(seq, n=1000):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def backfill_demo_history(today=None, triggered_by="init_script", seed=42):
    """Hapus lalu bangun ulang seluruh baris sintetis. Return dict ringkasan jumlah baris."""
    today = today or date.today()
    yesterday = today - timedelta(days=1)
    current = today.replace(day=1)
    window_start = shift_period("monthly", current, -12)
    rng = random.Random(seed)

    with etl_run("demo_backfill", triggered_by, window_start, yesterday) as run:
        eng = eis_engine()
        sales_t, ret_t, inv_t = (EisFactSalesDaily.__table__, EisFactReturnsDaily.__table__,
                                 EisFactInventorySnapshot.__table__)
        with eng.begin() as conn:
            for t in (sales_t, ret_t, inv_t):
                conn.execute(t.delete().where(t.c.is_synthetic == True))  # noqa: E712

        with eng.connect() as conn:
            branches = conn.execute(text(
                "SELECT branch_key, branch_code, branch_type FROM eis_dim_branch "
                "WHERE is_active = 1 AND branch_type <> 'warehouse' ORDER BY branch_key")).all()
            products = conn.execute(text(
                "SELECT product_key, category, current_price, current_cost_price FROM eis_dim_product "
                "WHERE item_type = 'variant' AND is_active = 1 ORDER BY product_key")).all()
            real = conn.execute(text(
                "SELECT MIN(date_key), MAX(date_key) FROM eis_fact_sales_daily WHERE is_synthetic = 0")).one()
            real_by_branch = {r[0]: float(r[1]) for r in conn.execute(text(
                "SELECT branch_key, SUM(gross_revenue) FROM eis_fact_sales_daily "
                "WHERE is_synthetic = 0 GROUP BY branch_key"))}
            real_by_cat = {r[0]: float(r[1]) for r in conn.execute(text(
                "SELECT d.category, SUM(f.gross_revenue) FROM eis_fact_sales_daily f "
                "JOIN eis_dim_product d ON d.product_key = f.product_key "
                "WHERE f.is_synthetic = 0 GROUP BY d.category"))}
            inv_rows = conn.execute(text(
                "SELECT i.branch_key, i.product_key, i.qty_on_hand, i.aging_days, i.date_key, d.current_cost_price "
                "FROM eis_fact_inventory_snapshot i JOIN eis_dim_product d ON d.product_key = i.product_key "
                "WHERE i.is_synthetic = 0 AND i.date_key = (SELECT MAX(date_key) FROM eis_fact_inventory_snapshot "
                "WHERE is_synthetic = 0)")).all()

        if not branches or not products:
            raise RuntimeError("Dimensi cabang/produk kosong. Jalankan ETL (full_load) sebelum backfill.")

        # Volume data asli kecil (puluhan order/bulan), jadi satu order mahal bisa menggeser omset cabang
        # puluhan persen. Agar tren demo tidak didominasi satu order, SKU sintetis dipilih dari pita harga
        # tengah (kuartil 2-3) tiap kategori.
        by_cat = {}
        for pk, cat, price, cost in sorted(products, key=lambda p: (p[1], p[2], p[0])):
            by_cat.setdefault(cat, []).append((pk, int(price), int(cost)))
        categories = sorted(by_cat)
        for c in categories:
            n = len(by_cat[c])
            lo, hi = n // 4, max(n // 4 + 1, (3 * n) // 4)
            by_cat[c] = by_cat[c][lo:hi]
        avg_price = {c: sum(p[1] for p in by_cat[c]) / len(by_cat[c]) for c in categories}

        # ---- rentang tanggal sintetis ----
        first_real = datetime.strptime(str(real[0]), "%Y%m%d").date() if real[0] else None
        last_real = datetime.strptime(str(real[1]), "%Y%m%d").date() if real[1] else None
        date_ranges = []
        pre_end = (first_real - timedelta(days=1)) if first_real else yesterday
        if pre_end >= window_start:
            date_ranges.append((window_start, min(pre_end, yesterday)))
        if last_real and last_real < yesterday:
            date_ranges.append((last_real + timedelta(days=1), yesterday))

        # ---- basis harian per cabang & share kategori ----
        days_real = ((last_real - first_real).days + 1) if first_real else 0
        total_real = sum(real_by_branch.values())
        n_br = len(branches)
        base_branch, branch_meta = {}, {}
        for bk, code, btype in branches:
            if days_real and total_real > 0:
                own = real_by_branch.get(bk, 0.0) / days_real
                even = total_real / days_real / n_br
                base_branch[bk] = 0.5 * own + 0.5 * even
            else:
                base_branch[bk] = float(DEFAULT_DAILY_BASE.get(btype, 3_000_000))
            branch_meta[bk] = (code, btype)
        cat_total = sum(real_by_cat.get(c, 0.0) for c in categories)
        share = {c: (0.7 * real_by_cat.get(c, 0.0) / cat_total if cat_total > 0 else 0.0) + 0.3 / len(categories)
                 for c in categories}

        # Cabang underperform dipilih dari data: showroom/flagship dengan omset ASLI terkecil, supaya
        # order asli (yang tidak boleh diubah) tidak menutupi skenario. Seri dengan key terkecil menang.
        physical = [bk for bk, (_, t) in branch_meta.items() if t in ("showroom", "flagship")]
        under_bk = min(physical, key=lambda bk: (real_by_branch.get(bk, 0.0), bk)) if physical else None
        drop_cat = MARGIN_DROP_CATEGORY if MARGIN_DROP_CATEGORY in by_cat else categories[min(1, len(categories) - 1)]

        def under_factor(bk, d):
            if bk != under_bk:
                return 1.0
            idx = _month_index(d, current)
            return UNDERPERFORM_FACTORS[2 - idx] if 0 <= idx <= 2 else 1.0

        def price_mult(cat, d):
            if cat != drop_cat:
                return 1.0
            idx = _month_index(d, current)
            return MARGIN_DROP_PRICE_MULT[2 - idx] if 0 <= idx <= 2 else 1.0

        # ---- penjualan & retur sintetis ----
        carry = {(bk, c): rng.random() for bk, _, _ in branches for c in categories}
        ret_rate = {c: rng.uniform(0.012, 0.025) for c in categories}
        ret_carry = {c: rng.random() for c in categories}
        sales, returns = {}, {}
        now = datetime.now()

        for start, end in date_ranges:
            d = start
            while d <= end:
                idx = _month_index(d, current)
                level = (1 + GROWTH_PER_MONTH) ** (-idx) * SEASON[d.month]
                weekend = d.weekday() >= 5
                for bk, code, btype in branches:
                    wk = 1.0 if btype == "online" else (WEEKEND_FACTOR if weekend else WEEKDAY_FACTOR)
                    noise = rng.uniform(0.85, 1.15)
                    for c in categories:
                        expected_rev = base_branch[bk] * share[c] * level * wk * noise * under_factor(bk, d)
                        carry[(bk, c)] += expected_rev / avg_price[c]
                        units = int(math.floor(carry[(bk, c)]))
                        carry[(bk, c)] -= units
                        while units > 0:
                            qty = 2 if (units >= 2 and rng.random() < 0.08) else 1
                            units -= qty
                            pk, price, cost = rng.choice(by_cat[c])
                            channel = "delivery" if btype == "online" else (
                                "in_store_pos" if rng.random() < 0.6 else "pickup")
                            revenue = int(round(price * qty * price_mult(c, d)))
                            cogs = cost * qty
                            key = (to_date_key(d), bk, pk, channel)
                            row = sales.setdefault(key, {
                                "date_key": key[0], "branch_key": bk, "product_key": pk, "channel": channel,
                                "orders_count": 0, "units_sold": 0, "gross_revenue": 0, "shipping_revenue": 0,
                                "cogs": 0, "gross_profit": 0, "is_synthetic": True, "loaded_at": now,
                            })
                            row["orders_count"] += 1
                            row["units_sold"] += qty
                            row["gross_revenue"] += revenue
                            row["shipping_revenue"] += SHIPPING_FLAT if channel == "delivery" else 0
                            row["cogs"] += cogs
                            row["gross_profit"] += revenue - cogs

                            # retur dihasilkan dari unit yang terjual (probabilitas per kategori)
                            ret_carry[c] += ret_rate[c] * qty
                            if ret_carry[c] >= 1:
                                ret_carry[c] -= 1
                                rd = d + timedelta(days=rng.randint(2, 6))
                                if rd <= yesterday:
                                    outcome = rng.random()
                                    approved = outcome < 0.65
                                    rejected = 0.65 <= outcome < 0.85
                                    rkey = (to_date_key(rd), bk, pk)
                                    rrow = returns.setdefault(rkey, {
                                        "date_key": rkey[0], "branch_key": bk, "product_key": pk,
                                        "returns_requested": 0, "returns_approved": 0, "returns_rejected": 0,
                                        "defect_returns": 0, "refund_amount": 0,
                                        "is_synthetic": True, "loaded_at": now,
                                    })
                                    rrow["returns_requested"] += 1
                                    rrow["returns_approved"] += 1 if approved else 0
                                    rrow["returns_rejected"] += 1 if rejected else 0
                                    rrow["defect_returns"] += 1 if rng.random() < 0.55 else 0
                                    rrow["refund_amount"] += revenue if approved else 0
                d += timedelta(days=1)

        # ---- snapshot stok akhir bulan (12 bulan lalu .. bulan lalu) dari snapshot asli hari ini ----
        inventory = []
        if inv_rows:
            legacy = {pk: rng.random() < 0.06 for pk in sorted({r[1] for r in inv_rows})}
            age_cache = {}
            for m in range(12, 0, -1):
                month_start = shift_period("monthly", current, -m)
                snap = shift_period("monthly", month_start, 1) - timedelta(days=1)  # akhir bulan
                if snap < window_start or snap > yesterday:
                    continue
                trend = 1.0 - 0.01 * m
                for bk, pk, qty, aging_today, real_key, cost in inv_rows:
                    ck = (pk, snap)
                    if ck not in age_cache:
                        stock_in = datetime.strptime(str(real_key), "%Y%m%d").date() - timedelta(days=int(aging_today))
                        age = (snap - stock_in).days
                        if age < 0:  # stok varian ini belum tercatat pada tanggal itu: anggap batch lama/baru
                            age = rng.randint(95, 220) if legacy[pk] else rng.randint(3, 45)
                        age_cache[ck] = age
                    age = age_cache[ck]
                    q = max(1, int(round(int(qty) * (trend + rng.uniform(-0.12, 0.12)))))
                    inventory.append({
                        "date_key": to_date_key(snap), "branch_key": bk, "product_key": pk,
                        "qty_on_hand": q, "stock_value_cost": q * int(cost), "aging_days": age,
                        "aging_bucket": aging_bucket(age), "is_synthetic": True, "loaded_at": now,
                    })

        sales_rows, return_rows = list(sales.values()), list(returns.values())
        with eng.begin() as conn:
            for table, rows in ((sales_t, sales_rows), (ret_t, return_rows), (inv_t, inventory)):
                for part in _chunks(rows):
                    conn.execute(table.insert(), part)

        total = len(sales_rows) + len(return_rows) + len(inventory)
        run["extracted"] = run["loaded"] = total
    return {
        "sales_rows": len(sales_rows), "returns_rows": len(return_rows), "inventory_rows": len(inventory),
        "date_ranges": [(a.isoformat(), b.isoformat()) for a, b in date_ranges],
        "underperform_branch_key": under_bk, "margin_drop_category": drop_cat,
    }
