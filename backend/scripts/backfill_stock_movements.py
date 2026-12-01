"""Script backfill mutasi stok historis ke `tps__inventory_logs` (Tahap 1 — Bagian 1.1b).

Aturan ketat:
- Idempoten per (reference_id, change_type, variant_id): menjalankan 2x menghasilkan 0 log baru.
- Mendukung `--dry-run` (rollback setelah ringkasan dicetak).
- Jika pengurangan historis membuat stok < 0, varian dilaporkan namun tidak dipaksa negatif.
"""

import argparse
import os
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import (
    TPSBundle,
    TPSInventoryLog,
    TPSOrder,
    TPSProductVariant,
    TPSPurchaseOrder,
)
from app.services.inventory_service import InsufficientStock, apply_stock_movement


def run_backfill(dry_run: bool = False) -> None:
    app = create_app()
    created_logs = []
    skipped_existing = 0
    would_negative = []
    changed_variants = {}

    with app.app_context():
        # 1. Backfill PO yang sudah berstatus 'received' lebih dahulu agar stok masuk terhitung
        received_pos = (
            TPSPurchaseOrder.query.filter_by(status="received")
            .order_by(TPSPurchaseOrder.created_at.asc())
            .all()
        )
        for po in received_pos:
            if not po.variant_id:
                continue
            exists = TPSInventoryLog.query.filter_by(
                reference_id=po.po_number,
                change_type="po_receive",
                variant_id=po.variant_id,
            ).first()
            if exists:
                skipped_existing += 1
                continue
            log = apply_stock_movement(
                variant_id=po.variant_id,
                qty_delta=po.quantity,
                movement_type="po_receive",
                reference_code=po.po_number,
                branch_id=po.destination_branch_id,
                operator=po.received_by,
                serial_number=f"BATCH-{po.po_number}",
                note=f"Backfill penerimaan PO {po.po_number}",
            )
            created_logs.append((log.reference_id, log.change_type, log.variant_id, log.quantity_change, log.stock_before, log.stock_after))
            changed_variants[log.variant_id] = (log.stock_before, log.stock_after)

        # 2. Backfill semua order lunas dan tidak dibatalkan (online & POS)
        paid_orders = (
            TPSOrder.query.filter(
                TPSOrder.payment_status == "paid",
                TPSOrder.order_status != "cancelled",
            )
            .order_by(TPSOrder.created_at.asc(), TPSOrder.id.asc())
            .all()
        )

        for o in paid_orders:
            if o.fulfillment_method == "in_store_pos" and o.bundle_id:
                bundle = TPSBundle.query.get(o.bundle_id)
                if not bundle:
                    continue
                for b_item in bundle.items.all():
                    qty = int(b_item.qty) * int(o.quantity or 1)
                    exists = TPSInventoryLog.query.filter_by(
                        reference_id=o.invoice_code,
                        change_type="sale_bundle",
                        variant_id=b_item.variant_id,
                    ).first()
                    if exists:
                        skipped_existing += 1
                        continue
                    try:
                        log = apply_stock_movement(
                            variant_id=b_item.variant_id,
                            qty_delta=-qty,
                            movement_type="sale_bundle",
                            reference_code=o.invoice_code,
                            branch_id=o.pickup_branch_id,
                            operator=o.handled_by_staff_id,
                            note=f"Backfill POS bundle {o.invoice_code}",
                        )
                        created_logs.append((log.reference_id, log.change_type, log.variant_id, log.quantity_change, log.stock_before, log.stock_after))
                        changed_variants.setdefault(log.variant_id, [log.stock_before, log.stock_after])
                        changed_variants[log.variant_id] = (
                            changed_variants[log.variant_id][0],
                            log.stock_after,
                        )
                    except InsufficientStock as exc:
                        would_negative.append((o.invoice_code, b_item.variant_id, str(exc)))
                continue

            variant_id = o.variant_id
            if not variant_id and o.product_id:
                first_v = (
                    TPSProductVariant.query.filter_by(product_id=o.product_id)
                    .order_by(TPSProductVariant.id.asc())
                    .first()
                )
                variant_id = first_v.id if first_v else None
            if not variant_id:
                continue

            m_type = "sale_pos" if o.fulfillment_method == "in_store_pos" else "sale_online"
            exists = TPSInventoryLog.query.filter_by(
                reference_id=o.invoice_code,
                change_type=m_type,
                variant_id=variant_id,
            ).first()
            if exists:
                skipped_existing += 1
                continue

            qty = int(o.quantity or 1)
            branch_id = o.pickup_branch_id if o.fulfillment_method in ("in_store_pos", "pickup", "click_and_collect") else None
            try:
                log = apply_stock_movement(
                    variant_id=variant_id,
                    qty_delta=-qty,
                    movement_type=m_type,
                    reference_code=o.invoice_code,
                    branch_id=branch_id,
                    operator=o.handled_by_staff_id,
                    note=f"Backfill penjualan ({o.fulfillment_method}) {o.invoice_code}",
                )
                created_logs.append((log.reference_id, log.change_type, log.variant_id, log.quantity_change, log.stock_before, log.stock_after))
                if log.variant_id not in changed_variants:
                    changed_variants[log.variant_id] = (log.stock_before, log.stock_after)
                else:
                    changed_variants[log.variant_id] = (changed_variants[log.variant_id][0], log.stock_after)
            except InsufficientStock as exc:
                would_negative.append((o.invoice_code, variant_id, str(exc)))

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Backfill mutasi stok berhasil disimpan.")

        print(f"Ringkasan Backfill Stock Movements:")
        print(f"  - Log baru dibuat : {len(created_logs)}")
        print(f"  - Sudah ada (skip): {skipped_existing}")
        print(f"  - Varian berubah  : {len(changed_variants)}")
        for vid, (sb, sa) in sorted(changed_variants.items()):
            v = TPSProductVariant.query.get(vid)
            sku = v.sku_code if v else f"ID-{vid}"
            print(f"      * {sku}: {sb} -> {sa}")
        print(f"  - Akan negatif    : {len(would_negative)}")
        for inv, vid, msg in would_negative:
            print(f"      ! {inv} (variant {vid}): {msg}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Backfill mutasi stok historis Focalpoint.pro")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa menyimpan ke database")
    args = parser.parse_args()
    run_backfill(dry_run=args.dry_run)
