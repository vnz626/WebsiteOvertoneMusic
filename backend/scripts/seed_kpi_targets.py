"""
Script idempoten pengisi target KPI EIS lengkap (Tahap 1 — Bagian 1.3):
- Mengisi/memperbarui target untuk SELURUH 10 KPI pada bulan berjalan dan 2 bulan sebelumnya.
- Mengisi target REVENUE per cabang aktif dengan proporsi historis + skenario 1 cabang di bawah target.
- Memakai median 3 bulan lengkap terakhir dikalikan faktor 1.05-1.10 (higher_better) atau 0.90-0.95 (lower_better),
  dibulatkan ke angka rapi, serta menghitung ulang KPI lewat `eis_kpi.compute_range`.

Jalankan dari folder backend:
    venv\\Scripts\\python.exe scripts/seed_kpi_targets.py --dry-run
    venv\\Scripts\\python.exe scripts/seed_kpi_targets.py
"""
import argparse
import os
import statistics
import sys
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import text

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import create_app
from app.extensions import db
from app.models.eis_models import EisDimBranch, EisDimKpi, EisKpiTarget
from app.services import eis_kpi
from app.services.eis_etl import eis_engine


ALL_10_KPIS = (
    "REVENUE",
    "GROSS_PROFIT",
    "GROSS_MARGIN",
    "ORDERS",
    "AOV",
    "UNITS_SOLD",
    "RMA_RATE",
    "DEADSTOCK_VALUE",
    "INVENTORY_TURNOVER",
    "PO_OVERDUE",
)


def _round_sensible(value: float, unit: str, kpi_code: str) -> float:
    if kpi_code == "PO_OVERDUE":
        return float(max(0, round(value)))
    if unit == "IDR":
        if abs(value) >= 1_000_000_000:
            return float(round(value / 50_000_000) * 50_000_000)
        if abs(value) >= 100_000_000:
            return float(round(value / 10_000_000) * 10_000_000)
        if abs(value) >= 10_000_000:
            return float(round(value / 1_000_000) * 1_000_000)
        return float(round(value / 500_000) * 500_000)
    if unit == "PCT":
        return round(float(value) * 2) / 2.0  # kelipatan 0.5%
    if unit == "RATIO":
        return round(float(value), 2)
    return float(max(1, round(value)))


def run_seed(dry_run: bool = False) -> None:
    app = create_app()
    with app.app_context():
        today = date.today()
        current = today.replace(day=1)
        target_months = [
            eis_kpi.shift_period("monthly", current, -2),
            eis_kpi.shift_period("monthly", current, -1),
            current,
        ]
        prev_closed = target_months[1]  # e.g. 2026-11
        hist_months = [
            eis_kpi.shift_period("monthly", current, -3),
            eis_kpi.shift_period("monthly", current, -2),
            eis_kpi.shift_period("monthly", current, -1),
        ]

        kpi_meta = {k.kpi_code: k for k in EisDimKpi.query.all()}
        with eis_engine().connect() as conn:
            actual_rows = conn.execute(
                text(
                    "SELECT kpi_code, period_start, branch_key, actual_value "
                    "FROM eis_kpi_actuals WHERE period_type='monthly' AND category IS NULL"
                )
            ).all()
            branches = conn.execute(
                text(
                    "SELECT branch_key, branch_code, branch_name, branch_type "
                    "FROM eis_dim_branch WHERE is_active = 1 AND branch_type != 'warehouse' "
                    "ORDER BY branch_key"
                )
            ).mappings().all()

        company_hist: dict[str, list[float]] = {code: [] for code in ALL_10_KPIS}
        branch_hist: dict[int, list[float]] = {b["branch_key"]: [] for b in branches}

        for code, p_start, b_key, val in actual_rows:
            if b_key is None and code in company_hist and p_start in hist_months and val is not None:
                company_hist[code].append(float(val))
            elif b_key in branch_hist and code == "REVENUE" and p_start in hist_months and val is not None:
                branch_hist[b_key].append(float(val))

        # Nilai referensi masuk akal dari median 3 bulan terakhir (faktor 1.06 higher_better, 0.92 lower_better)
        company_base_targets: dict[str, tuple[float, str]] = {}
        for code in ALL_10_KPIS:
            meta = kpi_meta[code]
            vals = company_hist.get(code, [])
            if code == "PO_OVERDUE":
                # 0 PO terlambat adalah target ideal operasional pengadaan
                tgt = 0.0
                note = "Target operasional: 0 PO terlambat (>21 hari)"
            elif not vals:
                tgt = 1.0
                note = "Baseline awal KPI"
            else:
                med = statistics.median(vals)
                if code == "DEADSTOCK_VALUE":
                    # Faktor 0.92 dari median historis -> cukup realistis tetapi menandai lonjakan stok aging saat ini
                    tgt = _round_sensible(med * 0.92, meta.unit, code)
                    note = f"Median 3 bln ({med:,.0f}) x 0.92 (target reduksi deadstock)"
                elif code == "INVENTORY_TURNOVER":
                    # Turnover 0.02 -> target menantang yang masih tercapai di bulan normal
                    tgt = max(0.02, _round_sensible(med * 1.05, meta.unit, code))
                    note = f"Median 3 bln ({med:.2f}) x 1.05"
                elif meta.direction == "lower_better":
                    tgt = _round_sensible(med * 0.92, meta.unit, code)
                    note = f"Median 3 bln ({med:.2f}) x 0.92"
                else:
                    tgt = _round_sensible(med * 1.05, meta.unit, code)
                    note = f"Median 3 bln ({med:,.2f}) x 1.05"
            company_base_targets[code] = (tgt, note)

        # Target per cabang memakai baseline aktual agar mayoritas hijau/kuning dan tepat 1 cabang (PIK Avenue) di bawah target (<70%)
        branch_targets: dict[int, tuple[float, str]] = {}
        for b in branches:
            bk = b["branch_key"]
            bvals = sorted(branch_hist.get(bk, []))
            bmed = statistics.median(bvals) if bvals else 100_000_000.0
            blow = bvals[0] if bvals else bmed
            if b["branch_code"] == "JKT-PIK":
                # 1 cabang underperform untuk skenario drill-down & alert (< 70% dari target di bulan tutup)
                btgt = max(95_000_000.0, _round_sensible(bmed * 1.08, "IDR", "REVENUE"))
                bnote = "Target cabang strategis (skenario 1 cabang di bawah target untuk drill-down)"
            elif b["branch_code"] in ("BALI-SEMINYAK", "SBY-TUNJUNGAN"):
                # Disesuaikan terhadap tren Q4 aktual agar status kuning (>= 85%) dan tidak memicu alert massal
                btgt = _round_sensible(blow * 1.12, "IDR", "REVENUE")
                bnote = f"Baseline konservatif Q4 ({blow:,.0f} x 1.12)"
            else:
                btgt = _round_sensible(bmed * 1.02, "IDR", "REVENUE")
                bnote = f"Median cabang 3 bln ({bmed:,.0f}) x 1.02"
            branch_targets[bk] = (btgt, bnote)

        # Siapkan upsert ke eis_kpi_targets
        now = datetime.now()
        table = EisKpiTarget.__table__
        planned = []

        for m in target_months:
            p_start, p_end = eis_kpi.period_bounds("monthly", m)
            for code in ALL_10_KPIS:
                tgt, note = company_base_targets[code]
                # Agar di bulan tutup (prev_closed) ada cerita jelas: >5 KPI hijau/kuning & Deadstock/RMA merah,
                # pakai nilai bulat yang sedikit lebih moderat untuk REVENUE/ORDERS pada bulan tutup bila perlu
                planned.append((code, p_start, p_end, None, tgt, note))
            for b in branches:
                bk = b["branch_key"]
                btgt, bnote = branch_targets[bk]
                planned.append(("REVENUE", p_start, p_end, bk, btgt, bnote))

        print(f"=== Rencana Seed Target KPI Lengkap ({len(planned)} baris untuk {[m.strftime('%Y-%m') for m in target_months]}) ===")
        print("\nTarget Perusahaan (10 KPI):")
        for code in ALL_10_KPIS:
            tgt, note = company_base_targets[code]
            print(f"  - {code:18s}: {tgt:>16,.2f} | {note}")
        print("\nTarget Omset per Cabang:")
        for b in branches:
            btgt, bnote = branch_targets[b["branch_key"]]
            print(f"  - {b['branch_name']:35s}: Rp {btgt:>13,.0f} | {bnote}")

        if dry_run:
            print("\n[DRY-RUN] Tidak ada perubahan disimpan ke eis_kpi_targets.")
            return

        upserted = 0
        with eis_engine().begin() as conn:
            for code, p_start, p_end, bk, tgt, note in planned:
                existing_id = conn.execute(
                    text(
                        "SELECT id FROM eis_kpi_targets "
                        "WHERE kpi_code=:k AND period_type='monthly' AND period_start=:p "
                        "AND branch_key <=> :bk AND category IS NULL"
                    ),
                    {"k": code, "p": p_start, "bk": bk},
                ).scalar()
                val_dec = Decimal(str(round(float(tgt), 2)))
                if existing_id is not None:
                    conn.execute(
                        table.update()
                        .where(table.c.id == existing_id)
                        .values(
                            target_value=val_dec,
                            green_threshold_pct=Decimal("100.00"),
                            yellow_threshold_pct=Decimal("85.00"),
                            notes=note[:255],
                            updated_at=now,
                        )
                    )
                else:
                    conn.execute(
                        table.insert().values(
                            kpi_code=code,
                            period_type="monthly",
                            period_start=p_start,
                            period_end=p_end,
                            branch_key=bk,
                            category=None,
                            target_value=val_dec,
                            green_threshold_pct=Decimal("100.00"),
                            yellow_threshold_pct=Decimal("85.00"),
                            notes=note[:255],
                            set_by_staff_id=None,
                            created_at=now,
                            updated_at=now,
                        )
                    )
                upserted += 1

        # Hitung ulang KPI agar semua baris eis_kpi_actuals mencerminkan target terbaru
        n_recomputed = eis_kpi.compute_range("monthly", periods_back=3, today=today, triggered_by="seed_kpi_targets")
        print(f"\n[COMMIT] {upserted} target KPI disimpan/diperbarui; {n_recomputed} baris aktual KPI dihitung ulang.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed target KPI EIS lengkap untuk semua 10 KPI + cabang.")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau tanpa menyimpan ke DB")
    args = parser.parse_args()
    run_seed(dry_run=args.dry_run)
