"""Layanan terpusat dan atomik untuk semua pergerakan stok produk dan cabang."""

from datetime import datetime
from typing import Optional

from sqlalchemy import event
from sqlalchemy.orm import Session

from ..constants import STOCK_MOVEMENT_TYPES
from ..extensions import db
from ..models.models import (
    OASStaff,
    TPSBranchStock,
    TPSInventoryLog,
    TPSProductVariant,
    TPSStoreBranch,
)


class InsufficientStock(ValueError):
    """Dilempar ketika stok varian atau cabang tidak mencukupi untuk dikurangi."""


def _resolve_operator_id(operator) -> Optional[int]:
    if operator is None:
        return None
    if isinstance(operator, OASStaff):
        return operator.id
    if isinstance(operator, int):
        return operator
    return None


def _get_warehouse_branch_id() -> Optional[int]:
    wh = TPSStoreBranch.query.filter_by(branch_type="warehouse").order_by(TPSStoreBranch.id.asc()).first()
    if wh:
        return wh.id
    first = TPSStoreBranch.query.order_by(TPSStoreBranch.id.asc()).first()
    return first.id if first else None


def _sync_branch_stock_for_global_movement(
    variant_id: int,
    qty_delta: int,
    branch_id: Optional[int],
    strict_branch: bool,
    variant_label: str,
) -> None:
    """Selaraskan `tps__branch_stocks` saat stok varian global berubah."""
    if qty_delta < 0:
        need = abs(qty_delta)
        if branch_id is not None:
            target_bs = (
                TPSBranchStock.query.filter_by(variant_id=variant_id, branch_id=branch_id)
                .with_for_update()
                .first()
            )
            avail = target_bs.quantity if target_bs else 0
            if strict_branch and avail < need:
                raise InsufficientStock(
                    f"Stok cabang untuk {variant_label} hanya tersisa {avail} unit, diminta {need} unit"
                )
            if target_bs and target_bs.quantity > 0:
                take = min(target_bs.quantity, need)
                target_bs.quantity -= take
                target_bs.updated_at = datetime.utcnow()
                need -= take

        if need > 0:
            # Kurangi sisa dari gudang pusat dulu, lalu cabang dengan stok terbesar
            wh_id = _get_warehouse_branch_id()
            all_bs = (
                TPSBranchStock.query.filter_by(variant_id=variant_id)
                .order_by(TPSBranchStock.quantity.desc())
                .with_for_update()
                .all()
            )
            ordered = sorted(all_bs, key=lambda b: (0 if b.branch_id == wh_id else 1, -b.quantity))
            for bs in ordered:
                if need <= 0:
                    break
                if bs.quantity <= 0:
                    continue
                take = min(bs.quantity, need)
                bs.quantity -= take
                bs.updated_at = datetime.utcnow()
                need -= take
    else:
        target_branch_id = branch_id if branch_id is not None else _get_warehouse_branch_id()
        if target_branch_id is None:
            return
        bs = (
            TPSBranchStock.query.filter_by(variant_id=variant_id, branch_id=target_branch_id)
            .with_for_update()
            .first()
        )
        if bs:
            bs.quantity += qty_delta
            bs.updated_at = datetime.utcnow()
        else:
            bs = TPSBranchStock(
                variant_id=variant_id,
                branch_id=target_branch_id,
                quantity=qty_delta,
                updated_at=datetime.utcnow(),
            )
            db.session.add(bs)


def apply_stock_movement(
    variant_id: int,
    qty_delta: int,
    movement_type: str,
    reference_code: str,
    branch_id: Optional[int] = None,
    operator=None,
    note: Optional[str] = None,
    serial_number: Optional[str] = None,
    strict_branch: bool = False,
) -> TPSInventoryLog:
    """
    Satu pintu atomik untuk seluruh perubahan stok + pencatatan log mutasi.

    Idempoten per kombinasi (reference_code, movement_type, variant_id).
    """
    if movement_type not in STOCK_MOVEMENT_TYPES:
        raise ValueError(f"Tipe mutasi stok tidak dikenal: {movement_type}")

    delta = int(qty_delta)
    if delta == 0:
        raise ValueError("qty_delta tidak boleh 0")

    ref = (reference_code or "").strip()
    if not ref:
        raise ValueError("reference_code wajib diisi untuk mutasi stok")

    existing = TPSInventoryLog.query.filter_by(
        reference_id=ref,
        change_type=movement_type,
        variant_id=variant_id,
    ).first()
    if existing:
        return existing

    variant = (
        TPSProductVariant.query.filter_by(id=variant_id)
        .with_for_update()
        .first()
    )
    if not variant:
        raise ValueError(f"Varian SKU ID {variant_id} tidak ditemukan")

    variant_label = f"{variant.variant_name} ({variant.sku_code})"
    logged_by = _resolve_operator_id(operator)

    if movement_type in ("transfer_out", "transfer_in"):
        if branch_id is None:
            raise ValueError(f"branch_id wajib diisi untuk mutasi {movement_type}")
        b_stock = (
            TPSBranchStock.query.filter_by(variant_id=variant_id, branch_id=branch_id)
            .with_for_update()
            .first()
        )
        if movement_type == "transfer_out":
            if delta > 0:
                delta = -delta
            avail = b_stock.quantity if b_stock else 0
            if avail < abs(delta):
                raise InsufficientStock(
                    f"Stok cabang untuk {variant_label} tidak mencukupi (tersedia {avail} unit, diminta {abs(delta)} unit)"
                )
            stock_before = b_stock.quantity
            b_stock.quantity += delta
            b_stock.updated_at = datetime.utcnow()
            stock_after = b_stock.quantity
        else:
            if delta < 0:
                delta = abs(delta)
            if not b_stock:
                b_stock = TPSBranchStock(variant_id=variant_id, branch_id=branch_id, quantity=0)
                db.session.add(b_stock)
                db.session.flush()
            stock_before = b_stock.quantity
            b_stock.quantity += delta
            b_stock.updated_at = datetime.utcnow()
            stock_after = b_stock.quantity
    else:
        stock_before = int(variant.stock or 0)
        stock_after = stock_before + delta
        if stock_after < 0:
            raise InsufficientStock(
                f"Stok {variant_label} hanya tersisa {stock_before} unit, diminta {abs(delta)} unit"
            )
        variant.stock = stock_after
        variant.updated_at = datetime.utcnow()

        _sync_branch_stock_for_global_movement(
            variant_id=variant.id,
            qty_delta=delta,
            branch_id=branch_id,
            strict_branch=strict_branch,
            variant_label=variant_label,
        )

    log = TPSInventoryLog(
        variant_id=variant.id,
        branch_id=branch_id,
        change_type=movement_type,
        quantity_change=delta,
        stock_before=stock_before,
        stock_after=stock_after,
        serial_number=(serial_number[:100] if serial_number else None),
        notes=note,
        reference_id=ref[:100],
        logged_by=logged_by,
    )
    db.session.add(log)
    db.session.flush()

    if movement_type not in ("transfer_out", "transfer_in") and delta < 0 and stock_after <= 3:
        prod_name = variant.product_rel.name if getattr(variant, "product_rel", None) else variant.variant_name
        queue = db.session.info.setdefault("_pending_low_stock", [])
        queue.append((variant.id, variant.sku_code, prod_name or variant.variant_name, stock_after))

    return log


@event.listens_for(Session, "after_commit")
def _queue_low_stock_notifications(session: Session):
    # Di after_commit session tidak boleh menjalankan SQL; kirim setelah transaksi selesai.
    pending = session.info.pop("_pending_low_stock", None)
    if pending:
        session.info["_ready_low_stock"] = pending


@event.listens_for(Session, "after_transaction_end")
def _dispatch_low_stock_notifications(session: Session, transaction):
    if transaction.parent is not None:
        return
    pending = session.info.pop("_ready_low_stock", None)
    if not pending:
        return
    # Dedupe dalam satu transaksi lalu kirim ke warehouse_staff & manager
    from ..notifications import notify_low_stock

    seen = {}
    for vid, sku, prod_name, cur_stock in pending:
        seen[vid] = (sku, prod_name, cur_stock)
    for vid, (sku, prod_name, cur_stock) in seen.items():
        notify_low_stock(
            variant_id=vid,
            sku=sku,
            product_name=prod_name,
            current_stock=cur_stock,
            threshold=3,
        )


@event.listens_for(Session, "after_rollback")
def _clear_low_stock_notifications(session: Session):
    session.info.pop("_pending_low_stock", None)
