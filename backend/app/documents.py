"""
Generator dokumen PDF Invoice Resmi Focalpoint.pro (tata letak hemat tinta).
Memakai `reportlab` (layout PDF) + `qrcode` (QR verifikasi invoice).
"""
import io
from datetime import timedelta

try:
    import qrcode
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader, simpleSplit
    from reportlab.pdfgen import canvas

    PDF_AVAILABLE = True
except ImportError:  # pragma: no cover - lingkungan tanpa reportlab/qrcode
    PDF_AVAILABLE = False

from .constants import FULFILLMENT_LABELS, normalize_fulfillment_method


NAVY = "#0F1B2D"
ACCENT = "#E8622C"
INK = "#0F1B2D"
MUTED = "#475569"
LINE = "#CBD5E1"
SOFT = "#F8FAFC"

PAYMENT_STATUS_STYLES = {
    "paid": ("LUNAS", "#F0FDF4", "#166534"),
    "refunded": ("REFUNDED", "#FEF2F2", "#B91C1C"),
    "cancelled": ("DIBATALKAN", "#FEF2F2", "#B91C1C"),
    "pending": ("MENUNGGU", "#FFFBEB", "#92400E"),
}

BULAN = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
]


def _hex(value: str):
    return colors.HexColor(value)


def _rupiah(amount) -> str:
    return f"Rp {int(amount or 0):,}".replace(",", ".")


def _tanggal_wib(d) -> str:
    if not d:
        return "-"
    # Datetime naive di DB disimpan UTC -> konversi ke WIB (UTC+7)
    if getattr(d, "tzinfo", None) is None:
        wib = d + timedelta(hours=7)
    else:
        wib = d + timedelta(hours=7) - (d.utcoffset() or timedelta(0))
    return f"{wib.day} {BULAN[wib.month - 1]} {wib.year}, {wib.hour:02d}.{wib.minute:02d} WIB"


def _fit(c, text, font, size, max_w) -> str:
    text = str(text or "-")
    if c.stringWidth(text, font, size) <= max_w:
        return text
    while text and c.stringWidth(text + "...", font, size) > max_w:
        text = text[:-1]
    return text.rstrip() + "..."


def _wrap(c, text, font, size, max_w, max_lines):
    lines = simpleSplit(str(text or "-"), font, size, max_w) or ["-"]
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = _fit(c, lines[-1] + "...", font, size, max_w)
    return lines


def _qr_image(data: str, fill=NAVY):
    qr = qrcode.QRCode(border=1, box_size=8, error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color=fill, back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return ImageReader(buf)


def build_invoice_pdf(order, _unused=None) -> bytes:
    """Bangun invoice PDF A4 satu halaman hemat tinta ber-brand Focalpoint.pro dari objek TPSOrder."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"Invoice {order.invoice_code}")
    c.setAuthor("Focalpoint.pro")

    width, height = A4
    left, right = 18 * mm, width - 18 * mm
    content_w = right - left

    pay_status = (getattr(order, "payment_status", None) or "pending").lower()
    status_text, status_bg, status_fg = PAYMENT_STATUS_STYLES.get(
        pay_status, ("MENUNGGU", "#FFFBEB", "#92400E")
    )

    norm_method = normalize_fulfillment_method(getattr(order, "fulfillment_method", "delivery"))
    method_label = FULFILLMENT_LABELS.get(norm_method, "Ekspedisi")
    payment_method = str(getattr(order, "payment_method", None) or "Focalpoint Pay")

    qty = int(getattr(order, "quantity", 1) or 1)
    shipping_cost = int(getattr(order, "shipping_cost", 0) or 0)
    total_price = int(getattr(order, "total_price", 0) or 0)
    items_subtotal = max(0, total_price - shipping_cost)
    unit_price = int(getattr(order, "unit_price", 0) or (items_subtotal // qty if qty else items_subtotal))

    prod_name = (
        order.bundle.name
        if getattr(order, "bundle", None)
        else (order.product.name if getattr(order, "product", None) else "Peralatan Sinematografi")
    )
    variant_label = (
        f"Kode Paket: {order.bundle.bundle_code}"
        if getattr(order, "bundle", None)
        else (
            f"{order.variant.variant_name} ({order.variant.sku_code})"
            if getattr(order, "variant", None)
            else "-"
        )
    )

    branch_obj = getattr(order, "pickup_branch", None)
    branch_name = branch_obj.name if branch_obj else "PT Focalpoint Retail Nusantara (Pusat)"
    branch_addr = (
        branch_obj.address
        if branch_obj and getattr(branch_obj, "address", None)
        else "Senayan City Mall Lt. 3, Jl. Asia Afrika No. 19, Jakarta Pusat 10270"
    )
    branch_phone = (
        branch_obj.phone if branch_obj and getattr(branch_obj, "phone", None) else "(021) 7278-1001"
    )

    # --- Top hairline accent (ink-saving white header) ---
    c.setFillColor(_hex(ACCENT))
    c.rect(0, height - 2.5 * mm, width, 2.5 * mm, fill=1, stroke=0)

    top_y = height - 16 * mm
    c.setFillColor(_hex(NAVY))
    c.setFont("Helvetica-Bold", 19)
    c.drawString(left, top_y, "Focalpoint.pro")
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 8.5)
    c.drawString(left, top_y - 5.5 * mm, "PT Focalpoint Retail Nusantara — Kamera Sinema & Broadcast")
    c.drawString(
        left,
        top_y - 10 * mm,
        _fit(c, f"{branch_name} | {branch_addr}", "Helvetica", 8.2, content_w * 0.62),
    )
    c.drawString(left, top_y - 14.2 * mm, f"Email: billing@focalpoint.pro | Telp: {branch_phone}")

    c.setFillColor(_hex(NAVY))
    c.setFont("Helvetica-Bold", 18)
    c.drawRightString(right, top_y, "E-INVOICE RESMI")
    c.setFillColor(_hex(ACCENT))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawRightString(right, top_y - 6 * mm, f"No. {order.invoice_code}")

    header_rule_y = top_y - 19 * mm
    c.setStrokeColor(_hex(NAVY))
    c.setLineWidth(1.2)
    c.line(left, header_rule_y, right, header_rule_y)

    # --- Strip ringkasan (3 kolom, latar putih/garis tipis) ---
    strip_h = 17 * mm
    strip_y = header_rule_y - 21 * mm
    c.setFillColor(colors.white)
    c.setStrokeColor(_hex(LINE))
    c.setLineWidth(0.7)
    c.roundRect(left, strip_y, content_w, strip_h, 2 * mm, fill=1, stroke=1)

    col_w = content_w / 3
    strip_cols = [
        ("TANGGAL TERBIT (WIB)", _tanggal_wib(getattr(order, "paid_at", None) or getattr(order, "created_at", None))),
        ("PEMBAYARAN & KANAL", f"{payment_method} | {method_label}"),
        ("STATUS", None),
    ]
    for i, (lbl, val) in enumerate(strip_cols):
        cx = left + i * col_w + 4.5 * mm
        if i:
            c.setStrokeColor(_hex(LINE))
            c.line(left + i * col_w, strip_y + 2.5 * mm, left + i * col_w, strip_y + strip_h - 2.5 * mm)
        c.setFillColor(_hex(MUTED))
        c.setFont("Helvetica-Bold", 7.2)
        c.drawString(cx, strip_y + 11.2 * mm, lbl)
        if val is None:
            pw = c.stringWidth(status_text, "Helvetica-Bold", 8.2) + 7 * mm
            c.setFillColor(_hex(status_bg))
            c.setStrokeColor(_hex(status_fg))
            c.setLineWidth(0.5)
            c.roundRect(cx, strip_y + 3 * mm, pw, 5.8 * mm, 1.5 * mm, fill=1, stroke=1)
            c.setFillColor(_hex(status_fg))
            c.setFont("Helvetica-Bold", 8.2)
            c.drawString(cx + 3.5 * mm, strip_y + 4.8 * mm, status_text)
        else:
            c.setFillColor(_hex(INK))
            c.setFont("Helvetica-Bold", 9)
            c.drawString(cx, strip_y + 4.5 * mm, _fit(c, val, "Helvetica-Bold", 9, col_w - 9 * mm))

    # --- Informasi Pembeli & Pemenuhan ---
    y = strip_y - 11 * mm
    half = content_w / 2
    right_col_x = left + half + 6 * mm
    for x, title in ((left, "DITAGIHKAN KEPADA"), (right_col_x, "DETAIL PEMENUHAN")):
        c.setFillColor(_hex(ACCENT))
        c.rect(x, y - 0.5 * mm, 1.2 * mm, 4 * mm, fill=1, stroke=0)
        c.setFillColor(_hex(MUTED))
        c.setFont("Helvetica-Bold", 8)
        c.drawString(x + 3.5 * mm, y, title)

    by = y - 6.5 * mm
    c.setFillColor(_hex(INK))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(left, by, _fit(c, order.buyer_name, "Helvetica-Bold", 10.5, half - 8 * mm))
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 9)
    c.drawString(left, by - 5 * mm, _fit(c, order.buyer_email, "Helvetica", 9, half - 8 * mm))
    c.drawString(left, by - 10 * mm, str(order.buyer_phone or "-"))

    fy = y - 6.5 * mm
    fw = right - right_col_x
    if norm_method in ("pickup", "in_store_pos"):
        code_txt = f"Kode Pickup: {order.pickup_code}" if getattr(order, "pickup_code", None) else method_label
        detail_lines = [branch_name, branch_addr, code_txt]
    else:
        courier = order.shipping_courier or "Ekspedisi"
        resi = f"Resi: {order.tracking_number}" if getattr(order, "tracking_number", None) else "Resi: Menunggu proses kirim"
        addr = order.shipping_address or "-"
        detail_lines = [f"Kurir: {courier} ({resi})", addr]

    c.setFillColor(_hex(INK))
    c.setFont("Helvetica-Bold", 9.8)
    c.drawString(right_col_x, fy, _fit(c, detail_lines[0], "Helvetica-Bold", 9.8, fw))
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 8.6)
    ey = fy - 5 * mm
    for line in detail_lines[1:]:
        for wrapped in _wrap(c, line, "Helvetica", 8.6, fw, 2):
            c.drawString(right_col_x, ey, wrapped)
            ey -= 4.4 * mm

    # --- Tabel Item (header hemat tinta: latar SOFT + garis NAVY atas & bawah) ---
    ty = min(by - 12 * mm, ey) - 9 * mm
    th = 8.5 * mm
    c.setFillColor(_hex(SOFT))
    c.rect(left, ty - th, content_w, th, fill=1, stroke=0)
    c.setStrokeColor(_hex(NAVY))
    c.setLineWidth(1.0)
    c.line(left, ty, right, ty)
    c.line(left, ty - th, right, ty - th)

    c.setFillColor(_hex(NAVY))
    c.setFont("Helvetica-Bold", 8.2)
    hy = ty - th / 2 - 1 * mm
    c.drawString(left + 3 * mm, hy, "PRODUK / VARIAN")
    c.drawRightString(left + 114 * mm, hy, "HARGA SATUAN")
    c.drawCentredString(left + 131 * mm, hy, "QTY")
    c.drawRightString(right - 3 * mm, hy, "SUBTOTAL")

    ry = ty - th - 8 * mm
    c.setFillColor(_hex(INK))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(left + 3 * mm, ry, _fit(c, prod_name, "Helvetica-Bold", 10, 84 * mm))
    c.setFont("Helvetica", 8.5)
    c.setFillColor(_hex(MUTED))
    c.drawString(left + 3 * mm, ry - 4.8 * mm, _fit(c, variant_label, "Helvetica", 8.5, 84 * mm))

    c.setFillColor(_hex(INK))
    c.setFont("Helvetica", 9.5)
    c.drawRightString(left + 114 * mm, ry - 2 * mm, _rupiah(unit_price))
    c.drawCentredString(left + 131 * mm, ry - 2 * mm, str(qty))
    c.setFont("Helvetica-Bold", 9.5)
    c.drawRightString(right - 3 * mm, ry - 2 * mm, _rupiah(items_subtotal))

    line_y = ry - 10 * mm
    c.setStrokeColor(_hex(LINE))
    c.setLineWidth(0.7)
    c.line(left, line_y, right, line_y)

    # --- Ringkasan Total (kanan, kotak SOFT hemat tinta) ---
    sx = left + content_w * 0.56
    sw = content_w * 0.44
    sy = line_y - 8 * mm
    summary_rows = [("Subtotal Barang", _rupiah(items_subtotal))]
    if shipping_cost > 0:
        summary_rows.append(("Ongkos Kirim", _rupiah(shipping_cost)))
    for lbl, val in summary_rows:
        c.setFillColor(_hex(MUTED))
        c.setFont("Helvetica", 9)
        c.drawString(sx + 4 * mm, sy, lbl)
        c.setFillColor(_hex(INK))
        c.setFont("Helvetica-Bold", 9)
        c.drawRightString(right - 4 * mm, sy, val)
        sy -= 6 * mm

    total_h = 16 * mm
    total_y = sy - total_h + 2 * mm
    c.setFillColor(_hex(SOFT))
    c.setStrokeColor(_hex(NAVY))
    c.setLineWidth(1.0)
    c.roundRect(sx, total_y, sw, total_h, 2 * mm, fill=1, stroke=1)
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(sx + 4 * mm, total_y + total_h - 5.5 * mm, "TOTAL PEMBAYARAN")
    c.setFillColor(_hex(ACCENT))
    c.setFont("Helvetica-Bold", 14)
    c.drawRightString(right - 4 * mm, total_y + 4 * mm, _rupiah(total_price))

    # --- Catatan Kiri ---
    bw = content_w * 0.52
    box_top = line_y - 4 * mm
    box_h = box_top - total_y
    c.setFillColor(colors.white)
    c.setStrokeColor(_hex(LINE))
    c.setLineWidth(0.7)
    c.roundRect(left, total_y, bw, box_h, 2 * mm, fill=1, stroke=1)
    c.setFillColor(_hex(INK))
    c.setFont("Helvetica-Bold", 9)
    c.drawString(left + 4 * mm, box_top - 6.5 * mm, "Catatan Transaksi")
    if pay_status == "paid":
        paid_str = _tanggal_wib(getattr(order, "paid_at", None) or getattr(order, "created_at", None))
        msg = f"Pembayaran lunas tercatat pada {paid_str}. Garansi resmi berlaku 12 bulan sejak tanggal pembelian."
    elif pay_status == "refunded":
        msg = "Dana transaksi ini telah dikembalikan (refund) oleh tim Finance Focalpoint.pro."
    else:
        msg = "Transaksi menunggu konfirmasi pembayaran sebelum unit diproses oleh gudang atau showroom."
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 8.2)
    my = box_top - 12 * mm
    for line in simpleSplit(msg, "Helvetica", 8.2, bw - 8 * mm)[:3]:
        c.drawString(left + 4 * mm, my, line)
        my -= 4.2 * mm

    # --- Footer + QR + Nomor Halaman ---
    qr_size = 22 * mm
    fy_footer = 24 * mm
    c.setStrokeColor(_hex(LINE))
    c.line(left, fy_footer + qr_size + 5 * mm, right, fy_footer + qr_size + 5 * mm)
    c.setFillColor(_hex(INK))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(left, fy_footer + 14 * mm, "Terima kasih telah bertransaksi di Focalpoint.pro.")
    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 8.5)
    c.drawString(left, fy_footer + 8.5 * mm, "Dokumen ini diterbitkan secara elektronik oleh sistem Focalpoint.pro.")
    c.drawString(left, fy_footer + 4 * mm, "Lacak pesanan atau ajukan garansi dengan nomor invoice ini.")

    c.drawImage(_qr_image(order.invoice_code, fill=NAVY), right - qr_size, fy_footer, qr_size, qr_size)
    c.setFont("Helvetica", 7)
    c.drawCentredString(right - qr_size / 2, fy_footer - 3.5 * mm, "QR Verifikasi Invoice")

    c.setFillColor(_hex(MUTED))
    c.setFont("Helvetica", 7.5)
    c.drawString(left, 10 * mm, f"Focalpoint.pro  |  Invoice {order.invoice_code}")
    c.drawRightString(right, 10 * mm, "Halaman 1 / 1")

    c.showPage()
    c.save()
    return buf.getvalue()


build_ticket_pdf = build_invoice_pdf
