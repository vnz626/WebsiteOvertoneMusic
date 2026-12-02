r"""
Seed idempoten notifikasi per-role dari catatan DB riil (tanpa transaksi uji baru).

Memastikan setiap role internal (manager, finance, warehouse_staff, store_staff)
memiliki 1-3 notifikasi relevan untuk demo/responsi menggunakan dedupe_key.

Penggunaan:
  .\venv\Scripts\python.exe scripts\seed_demo_notifications.py --dry-run
  .\venv\Scripts\python.exe scripts\seed_demo_notifications.py
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import create_app
from app.models.models import (
    OASNotification,
    OASStaff,
    OASSupportTicket,
    TPSOrder,
    TPSProductVariant,
    TPSPurchaseOrder,
    TPSReturnRequest,
)
from app.notifications import (
    notify_live_chat_queue,
    notify_low_stock,
    notify_po_pending_approval,
    notify_role,
)


def build_plan():
    events = []

    # 1. PO submitted -> manager
    submitted_pos = (
        TPSPurchaseOrder.query.filter_by(status="submitted")
        .order_by(TPSPurchaseOrder.id.desc())
        .limit(2)
        .all()
    )
    for po in submitted_pos:
        events.append({
            "kind": "po_submitted",
            "roles": ["manager"],
            "title": f"PO Menunggu Approval: {po.po_number}",
            "dedupe": f"po-{po.id}-pending",
            "fn": lambda p=po: notify_po_pending_approval(p.id, p.po_number, float(p.total_cost or 0)),
        })

    # 2. PO approved -> finance & warehouse_staff
    approved_pos = (
        TPSPurchaseOrder.query.filter_by(status="approved")
        .order_by(TPSPurchaseOrder.id.desc())
        .limit(2)
        .all()
    )
    for po in approved_pos:
        amt = f"Rp {int(po.total_cost or 0):,}".replace(",", ".")
        events.append({
            "kind": "po_approved_finance",
            "roles": ["finance"],
            "title": f"PO Siap Dibayar: {po.po_number}",
            "dedupe": f"po-{po.id}-ready-pay",
            "fn": lambda p=po, a=amt: notify_role(
                role="finance",
                type="po_approval",
                title=f"PO Siap Dibayar: {p.po_number}",
                body=f"Purchase order {p.po_number} senilai {a} menunggu pelunasan tagihan supplier.",
                link="/finance/po",
                dedupe_key=f"po-{p.id}-ready-pay",
            ),
        })
        events.append({
            "kind": "po_approved_wh",
            "roles": ["warehouse_staff"],
            "title": f"PO Disetujui Manager: {po.po_number}",
            "dedupe": f"po-{po.id}-approved-wh",
            "fn": lambda p=po, a=amt: notify_role(
                role="warehouse_staff",
                type="po_approval",
                title=f"PO Disetujui Manager: {p.po_number}",
                body=f"Purchase order {p.po_number} senilai {a} telah disetujui Manager dan diteruskan ke Finance.",
                link="/warehouse/po",
                dedupe_key=f"po-{p.id}-approved-wh",
            ),
        })

    # 3. Stok kritis (<= 3 unit) -> warehouse_staff & manager (maks 1 varian)
    low_variants = (
        TPSProductVariant.query.filter(
            TPSProductVariant.is_active.is_(True),
            TPSProductVariant.stock <= 3,
        )
        .order_by(TPSProductVariant.stock.asc(), TPSProductVariant.id.asc())
        .limit(1)
        .all()
    )
    for var in low_variants:
        pname = var.product_rel.name if getattr(var, "product_rel", None) else var.variant_name
        events.append({
            "kind": "low_stock",
            "roles": ["warehouse_staff", "manager"],
            "title": f"Peringatan Stok Menipis: {var.sku_code} (sisa {var.stock})",
            "dedupe": f"stock-variant-{var.id}-low",
            "fn": lambda v=var, n=pname: notify_low_stock(v.id, v.sku_code, n, v.stock, threshold=3),
        })

    # 4. Order pickup lunas terbaru -> store_staff (maks 2)
    pickup_orders = (
        TPSOrder.query.filter(
            TPSOrder.payment_status == "paid",
            TPSOrder.order_status != "cancelled",
            TPSOrder.fulfillment_method.in_(["pickup", "click_and_collect"]),
        )
        .order_by(TPSOrder.id.desc())
        .limit(2)
        .all()
    )
    for o in pickup_orders:
        pname = o.product.name if o.product else "Cinema Gear"
        bname = o.pickup_branch.name if o.pickup_branch else "Showroom"
        events.append({
            "kind": "order_pickup",
            "roles": ["store_staff"],
            "title": f"Pesanan Pickup Lunas: {o.invoice_code}",
            "dedupe": f"order-pickup-{o.id}",
            "fn": lambda ord_obj=o, pn=pname, bn=bname: notify_role(
                role="store_staff",
                type="order",
                title=f"Pesanan Pickup Lunas: {ord_obj.invoice_code}",
                body=f"{ord_obj.buyer_name} — {pn} siap dilayani di {bn} (kode: {ord_obj.pickup_code or '-'}).",
                link="/store/pickups",
                dedupe_key=f"order-pickup-{ord_obj.id}",
            ),
        })

    # 5. Order delivery lunas terbaru -> warehouse_staff (maks 1)
    delivery_orders = (
        TPSOrder.query.filter(
            TPSOrder.payment_status == "paid",
            TPSOrder.order_status != "cancelled",
            TPSOrder.fulfillment_method == "delivery",
        )
        .order_by(TPSOrder.id.desc())
        .limit(1)
        .all()
    )
    for o in delivery_orders:
        pname = o.product.name if o.product else "Cinema Gear"
        events.append({
            "kind": "order_delivery",
            "roles": ["warehouse_staff"],
            "title": f"Pesanan Ekspedisi Lunas: {o.invoice_code}",
            "dedupe": f"order-delivery-{o.id}",
            "fn": lambda ord_obj=o, pn=pname: notify_role(
                role="warehouse_staff",
                type="order",
                title=f"Pesanan Ekspedisi Lunas: {ord_obj.invoice_code}",
                body=f"{ord_obj.buyer_name} — {pn} ({ord_obj.shipping_courier or 'Ekspedisi'}) siap diproses.",
                link="/warehouse/orders",
                dedupe_key=f"order-delivery-{ord_obj.id}",
            ),
        })

    # 6. Tiket bantuan terbuka -> store_staff (maks 1)
    open_ticket = (
        OASSupportTicket.query.filter(OASSupportTicket.status.in_(["open", "waiting_agent"]))
        .order_by(OASSupportTicket.id.desc())
        .first()
    )
    if open_ticket:
        events.append({
            "kind": "support_ticket",
            "roles": ["store_staff"],
            "title": f"Tiket Bantuan Baru: {open_ticket.ticket_number}",
            "dedupe": f"ticket-{open_ticket.id}-waiting",
            "fn": lambda tk=open_ticket: notify_live_chat_queue(tk.id, tk.ticket_number, "Pelanggan"),
        })

    # 7. Retur received -> finance (maks 1)
    rec_ret = (
        TPSReturnRequest.query.filter_by(status="received")
        .order_by(TPSReturnRequest.id.desc())
        .first()
    )
    if rec_ret and rec_ret.order:
        amt = f"Rp {int(rec_ret.order.total_price or 0):,}".replace(",", ".")
        events.append({
            "kind": "return_received",
            "roles": ["finance"],
            "title": f"Barang Retur Diterima: {rec_ret.return_number}",
            "dedupe": f"ret-{rec_ret.id}-fin-ready",
            "fn": lambda r=rec_ret, a=amt: notify_role(
                role="finance",
                type="refund",
                title=f"Barang Retur Diterima: {r.return_number}",
                body=f"Fisik barang untuk {r.order.invoice_code} senilai {a} siap diproses refund.",
                link="/finance/refunds",
                dedupe_key=f"ret-{r.id}-fin-ready",
            ),
        })

    return events


def main():
    parser = argparse.ArgumentParser(description="Seed notifikasi per-role dari data riil")
    parser.add_argument("--dry-run", action="store_true", help="Tampilkan rencana tanpa menulis ke DB")
    args = parser.parse_args()

    app = create_app()
    with app.app_context():
        plan = build_plan()
        print(f"Rencana event notifikasi riil: {len(plan)} event")
        for idx, ev in enumerate(plan, 1):
            print(f"  {idx}. [{','.join(ev['roles'])}] {ev['title']} (dedupe={ev['dedupe']})")

        if args.dry_run:
            print("[DRY-RUN] Tidak ada perubahan ditulis ke DB.")
            return

        for ev in plan:
            ev["fn"]()

        print("\nRingkasan jumlah notifikasi aktif per role:")
        for role_name in ("manager", "finance", "warehouse_staff", "store_staff"):
            staff_list = OASStaff.query.filter_by(role=role_name, is_active=True).all()
            for st in staff_list:
                cnt = OASNotification.query.filter_by(
                    recipient_type="staff", recipient_id=st.id
                ).count()
                print(f"  - {role_name} ({st.username}): {cnt} notifikasi")


if __name__ == "__main__":
    main()
