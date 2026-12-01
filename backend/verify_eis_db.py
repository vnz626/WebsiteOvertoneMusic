"""
verify_eis_db.py: verifikasi database `focalpoint_eis` (query V1-V10 di EIS_ARAHAN.md §1.7).

Hanya MEMBACA. Mencetak hasil tiap query dalam tabel dan ringkasan checklist Tahap 1.
Exit code 0 bila semua pemeriksaan otomatis lolos, 1 bila ada yang gagal.

    python verify_eis_db.py
"""

import os
import sys
from datetime import date, datetime, timedelta

from sqlalchemy import text

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

EXPECTED_TABLES = 13


def rp(v):
    return "-" if v is None else "Rp {:,.0f}".format(float(v)).replace(",", ".")


def num(v, nd=2):
    if v is None:
        return "-"
    f = float(v)
    return f"{f:,.0f}".replace(",", ".") if f.is_integer() else f"{f:,.{nd}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def show(title, columns, rows, fmt=None):
    """Cetak tabel sederhana. `fmt` = list fungsi format per kolom (opsional)."""
    print(f"\n--- {title}")
    if not rows:
        print("    (tidak ada baris)")
        return
    fmt = fmt or [str] * len(columns)
    body = [[(fmt[i](v) if v is not None else "-") for i, v in enumerate(r)] for r in rows]
    widths = [max(len(str(c)), *(len(str(b[i])) for b in body)) for i, c in enumerate(columns)]
    print("    " + " | ".join(str(c).ljust(widths[i]) for i, c in enumerate(columns)))
    print("    " + "-+-".join("-" * w for w in widths))
    for b in body:
        print("    " + " | ".join(str(v).ljust(widths[i]) for i, v in enumerate(b)))


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Verifikasi database focalpoint_eis (V1-V10).")
    parser.add_argument("--period", help="periode acuan YYYY-MM (default: bulan berjalan, atau bulan lalu bila belum ada penjualan)")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    from app import create_app
    from app.extensions import db

    app = create_app()
    checks = []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), detail))

    with app.app_context():
        eis = db.engines["eis"].connect()
        src = db.engine.connect()
        q = lambda sql, **p: eis.execute(text(sql), p).all()  # noqa: E731
        # Periode acuan: --period YYYY-MM, atau periode acuan; bila periode acuan belum punya penjualan
        # (mis. tanggal 1, data baru lengkap s/d kemarin) pakai bulan lalu.
        month_start = date.today().replace(day=1)
        if args.period:
            month_start = datetime.strptime(args.period, "%Y-%m").date()
        elif not q("SELECT 1 FROM eis_fact_sales_daily WHERE date_key >= :k LIMIT 1", k=int(month_start.strftime("%Y%m%d"))):
            month_start = (month_start - timedelta(days=1)).replace(day=1)
        ym = month_start.strftime("%Y-%m")

        n_tables = q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()")[0][0]
        print(f"Database EIS: {eis.execute(text('SELECT DATABASE()')).scalar()} | tabel: {n_tables} | periode acuan: {ym}")
        check(f"Database focalpoint_eis berisi {EXPECTED_TABLES} tabel", n_tables == EXPECTED_TABLES, f"ditemukan {n_tables}")

        # V1
        v1 = q("""SELECT SUM(gross_revenue), SUM(gross_profit),
                         ROUND(SUM(gross_profit)/NULLIF(SUM(gross_revenue),0)*100,2)
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  WHERE d.year_month = :ym""", ym=ym)
        show("V1. Drill level 0: perusahaan, periode acuan", ["omset", "laba kotor", "margin %"], v1, [rp, rp, num])
        check("V1 menghasilkan data", v1 and v1[0][0] is not None)

        # V2
        v2 = q("""SELECT b.branch_key, b.branch_name, SUM(f.gross_revenue) revenue
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  JOIN eis_dim_branch b ON b.branch_key=f.branch_key
                  WHERE d.year_month = :ym GROUP BY b.branch_key, b.branch_name ORDER BY revenue DESC""", ym=ym)
        show("V2. Drill level 1: per cabang (termasuk ONLINE)", ["branch_key", "cabang", "omset"], v2, [str, str, rp])
        check("V2 menghasilkan data", bool(v2))
        online = q("SELECT COUNT(*) FROM eis_fact_sales_daily f JOIN eis_dim_branch b ON b.branch_key=f.branch_key "
                   "WHERE b.branch_code='ONLINE'")[0][0]
        check("V2 memuat cabang ONLINE (omset pengiriman tidak hilang)", online > 0 and any("Online" in r[1] for r in v2),
              f"{online} baris fakta ONLINE")

        # V3-V5: ikuti jalur teratas
        branch_key = v2[0][0] if v2 else None
        branch_name = v2[0][1] if v2 else "-"
        v3 = q("""SELECT p.category, SUM(f.gross_revenue) revenue
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  JOIN eis_dim_product p ON p.product_key=f.product_key
                  WHERE d.year_month=:ym AND f.branch_key=:b GROUP BY p.category ORDER BY revenue DESC""",
               ym=ym, b=branch_key)
        show(f"V3. Drill level 2: cabang '{branch_name}' per kategori", ["kategori", "omset"], v3, [str, rp])
        category = v3[0][0] if v3 else None
        v4 = q("""SELECT p.brand_name, SUM(f.gross_revenue) revenue
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  JOIN eis_dim_product p ON p.product_key=f.product_key
                  WHERE d.year_month=:ym AND f.branch_key=:b AND p.category=:c
                  GROUP BY p.brand_name ORDER BY revenue DESC""", ym=ym, b=branch_key, c=category)
        show(f"V4. Drill level 3: cabang '{branch_name}', kategori '{category}' per brand", ["brand", "omset"], v4, [str, rp])
        brand = v4[0][0] if v4 else None
        v5 = q("""SELECT p.sku_code, p.product_name, SUM(f.units_sold) unit, SUM(f.gross_revenue) revenue
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  JOIN eis_dim_product p ON p.product_key=f.product_key
                  WHERE d.year_month=:ym AND f.branch_key=:b AND p.category=:c AND p.brand_name=:br
                  GROUP BY p.product_key, p.sku_code, p.product_name ORDER BY revenue DESC""",
               ym=ym, b=branch_key, c=category, br=brand)
        show(f"V5. Drill level 4: ... brand '{brand}' per SKU", ["sku", "produk", "unit", "omset"], v5, [str, str, str, rp])
        check("V3-V5 menghasilkan data", bool(v3) and bool(v4) and bool(v5))
        tot = float(q("SELECT COALESCE(SUM(f.gross_revenue),0) FROM eis_fact_sales_daily f JOIN eis_dim_date d "
                      "ON d.date_key=f.date_key WHERE d.year_month=:ym AND f.branch_key=:b", ym=ym, b=branch_key)[0][0])
        check("V3: total kategori = total cabang (konsisten antar level)",
              abs(sum(float(r[1]) for r in v3) - tot) < 1, f"{rp(sum(float(r[1]) for r in v3))} vs {rp(tot)}")

        # V6
        v6 = q("""SELECT d.year_month, SUM(f.gross_revenue) revenue,
                         ROUND(SUM(f.gross_profit)/NULLIF(SUM(f.gross_revenue),0)*100,1) margin,
                         MAX(f.is_synthetic) AS ada_simulasi
                  FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
                  GROUP BY d.year_month ORDER BY d.year_month DESC LIMIT 13""")
        show("V6. Drill waktu: tren omset per bulan (ada_simulasi=1 bila memuat data simulasi)",
             ["bulan", "omset", "margin %", "ada_simulasi"], v6, [str, rp, num, str])
        check("V6 menghasilkan tren >= 12 bulan", len(v6) >= 12, f"{len(v6)} bulan")

        # V7
        v7 = q("""SELECT k.kpi_name, a.actual_value, a.target_value, a.achievement_pct, a.status, a.change_pct, k.unit
                  FROM eis_kpi_actuals a JOIN eis_dim_kpi k ON k.kpi_code=a.kpi_code
                  WHERE a.period_type='monthly' AND a.period_start=:ms AND a.branch_key IS NULL AND a.category IS NULL
                  ORDER BY k.display_order""", ms=month_start)
        show("V7. Scorecard perusahaan, periode acuan (prorata untuk KPI akumulatif)",
             ["KPI", "aktual", "target penuh", "capaian %", "status", "perubahan %"],
             [r[:6] for r in v7], [str, num, num, num, str, num])
        statuses = {r[4] for r in v7}
        check("V7 menghasilkan scorecard perusahaan", bool(v7))
        statuses_all = {r[0] for r in q("""SELECT DISTINCT status FROM eis_kpi_actuals WHERE period_type='monthly'
                                           AND period_start=:ms""", ms=month_start)}
        check("V7 memuat status hijau, kuning, dan merah (semua cakupan periode acuan)",
              {"green", "yellow", "red"} <= statuses_all,
              f"level perusahaan: {sorted(statuses)} | semua cakupan: {sorted(statuses_all)}")

        # V8
        v8 = q("""SELECT b.branch_name, a.actual_value, a.target_value, a.achievement_pct, a.status
                  FROM eis_kpi_actuals a JOIN eis_dim_branch b ON b.branch_key=a.branch_key
                  WHERE a.kpi_code='REVENUE' AND a.period_type='monthly' AND a.period_start=:ms AND a.category IS NULL
                  ORDER BY a.achievement_pct""", ms=month_start)
        show("V8. Scorecard REVENUE per cabang, periode acuan", ["cabang", "aktual", "target penuh", "capaian %", "status"],
             v8, [str, rp, rp, num, str])
        check("V8 menghasilkan scorecard per cabang", bool(v8))

        # V9
        v9 = q("""SELECT severity, scope_label, message, detected_at FROM eis_alerts WHERE status='open'
                  ORDER BY FIELD(severity,'critical','warning','info'), detected_at DESC""")
        show("V9. Alert terbuka", ["severity", "scope", "pesan", "terdeteksi"], v9)
        check("V9 menghasilkan alert terbuka", bool(v9))

        # V10
        s = src.execute(text("""SELECT COUNT(*), COALESCE(SUM(quantity),0), COALESCE(SUM(total_price - shipping_cost),0),
                                       COALESCE(SUM(shipping_cost),0), COALESCE(SUM(total_price),0)
                                FROM tps__orders WHERE payment_status='paid' AND order_status<>'cancelled'""")).one()
        e = q("""SELECT COALESCE(SUM(orders_count),0), COALESCE(SUM(units_sold),0), COALESCE(SUM(gross_revenue),0),
                        COALESCE(SUM(shipping_revenue),0) FROM eis_fact_sales_daily WHERE is_synthetic = 0""")[0]
        gross_paid = src.execute(text("SELECT COALESCE(SUM(total_price),0) FROM tps__orders WHERE payment_status='paid'")).scalar()
        rows10 = [
            ("jumlah order", s[0], e[0]),
            ("unit terjual", s[1], e[1]),
            ("omset tanpa ongkir (total_price - shipping_cost)", s[2], e[2]),
            ("ongkir", s[3], e[3]),
            ("omset + ongkir (total_price)", s[4], float(e[2]) + float(e[3])),
        ]
        show("V10. Rekonsiliasi: overtone_store (order paid, bukan cancelled) vs EIS non-sintetis",
             ["metrik", "overtone_store", "EIS", "selisih"],
             [(n, a, b, float(a) - float(b)) for n, a, b in rows10], [str, num, num, num])
        diff = max(abs(float(a) - float(b)) for _, a, b in rows10)
        check("V10 selisih rekonsiliasi = 0", diff == 0, f"selisih maksimum {diff}")
        print(f"    (info) total total_price semua order berstatus paid termasuk cancelled: {rp(gross_paid)}")

        # info tambahan
        show("Info: baris fakta nyata vs simulasi", ["tabel", "nyata", "simulasi"], [
            (t, *q(f"SELECT COALESCE(SUM(is_synthetic=0),0), COALESCE(SUM(is_synthetic=1),0) FROM {t}")[0])
            for t in ("eis_fact_sales_daily", "eis_fact_returns_daily", "eis_fact_inventory_snapshot")
        ])

        eis.close()
        src.close()

    print("\n=== Hasil pemeriksaan otomatis ===")
    for name, ok, detail in checks:
        print(f"  [{'LOLOS' if ok else 'GAGAL'}] {name}" + (f"  ({detail})" if detail else ""))
    failed = [c for c in checks if not c[1]]
    print(f"\n{len(checks) - len(failed)}/{len(checks)} pemeriksaan lolos.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
