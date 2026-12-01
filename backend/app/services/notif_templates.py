"""
Kompilasi template Email HTML dan WhatsApp teks untuk siklus notifikasi pesanan Focalpoint.pro.
Triggers:
- order_created
- payment_confirmed
- packed
- shipped (dengan nomor resi)
- ready_for_pickup (dengan pickup code)
- picked_up
- refund_processed
"""


def render_whatsapp_template(template_key: str, payload: dict) -> str:
    """Render pesan WhatsApp teks berbasis payload."""
    invoice = payload.get("invoice_code", "-")
    buyer_name = payload.get("buyer_name", "Pelanggan")
    product_name = payload.get("product_name", "Produk Kamera")
    total_price = payload.get("total_price_formatted", "Rp 0")

    if template_key == "order_created":
        return (
            f"Halo {buyer_name},\n\n"
            f"Pesanan Anda di *Focalpoint.pro* berhasil dibuat.\n"
            f"No. Invoice: *{invoice}*\n"
            f"Produk: {product_name}\n"
            f"Total Tagihan: *{total_price}*\n\n"
            f"Silakan selesaikan pembayaran agar pesanan Anda dapat segera diproses.\n"
            f"Lacak pesanan: {payload.get('tracking_url', 'http://localhost:5173/track')}\n\n"
            f"Salam,\nTim Focalpoint.pro"
        )
    elif template_key == "payment_confirmed":
        return (
            f"Halo {buyer_name},\n\n"
            f"Pembayaran untuk invoice *{invoice}* telah berhasil dikonfirmasi.\n"
            f"Pesanan: {product_name}\n\n"
            f"Tim gudang sedang menyiapkan unit sebelum pengiriman atau pengambilan.\n"
            f"Lacak status: {payload.get('tracking_url', 'http://localhost:5173/track')}\n\n"
            f"Terima kasih."
        )
    elif template_key == "packed":
        return (
            f"Halo {buyer_name},\n\n"
            f"Pesanan *{invoice}* telah selesai dikemas dan siap diserahkan ke ekspedisi.\n"
            f"Kami akan mengirimkan nomor resi begitu paket dipickup kurir."
        )
    elif template_key == "shipped":
        courier = payload.get("courier", "JNE / J&T")
        tracking_number = payload.get("tracking_number", "-")
        return (
            f"Halo {buyer_name},\n\n"
            f"Pesanan Anda *{invoice}* telah dikirim.\n"
            f"Ekspedisi: *{courier}*\n"
            f"Nomor Resi: *{tracking_number}*\n\n"
            f"Lacak pengiriman di portal kami:\n"
            f"{payload.get('tracking_url', 'http://localhost:5173/track')}"
        )
    elif template_key == "ready_for_pickup":
        pickup_code = payload.get("pickup_code", "-")
        branch_name = payload.get("branch_name", "Showroom Utama")
        branch_address = payload.get("branch_address", "")
        return (
            f"Halo {buyer_name},\n\n"
            f"Pesanan Click & Collect *{invoice}* sudah siap diambil.\n\n"
            f"Lokasi Pengambilan: *{branch_name}*\n"
            f"{branch_address}\n\n"
            f"*Kode Pengambilan*: *{pickup_code}*\n\n"
            f"Tunjukkan pesan ini kepada staf showroom saat pengambilan."
        )
    elif template_key == "picked_up":
        return (
            f"Halo {buyer_name},\n\n"
            f"Pesanan *{invoice}* telah berhasil diambil di showroom.\n\n"
            f"Simpan invoice ini sebagai bukti pembelian untuk layanan garansi 12 bulan."
        )
    elif template_key == "refund_processed":
        refund_amount = payload.get("refund_amount_formatted", total_price)
        return (
            f"Halo {buyer_name},\n\n"
            f"Dana pengembalian untuk invoice *{invoice}* sebesar *{refund_amount}* telah diproses oleh tim Finance.\n"
            f"Ref ID: {payload.get('refund_ref', '-')}\n"
            f"Dana akan masuk ke metode pembayaran asal sesuai estimasi bank/gateway Anda."
        )
    elif template_key == "eis_alert":
        return (
            f"Peringatan EIS ({payload.get('severity', '-')})\n\n"
            f"{payload.get('message', '-')}\n\n"
            f"Cakupan: {payload.get('scope_label', '-')}\n"
            f"Periode: {payload.get('period', '-')}\n"
            f"Kode: {payload.get('alert_code', '-')}\n\n"
            f"Tindak lanjuti di: {payload.get('link', 'http://localhost:5173/executive/alerts')}\n\n"
            f"Focalpoint.pro · Executive Information System"
        )
    else:
        return f"Update pesanan {invoice}: {payload.get('message', 'Status pesanan Anda telah diperbarui.')}"


def render_email_template(template_key: str, payload: dict) -> tuple:
    """Render subject dan body HTML email berbasis payload."""
    invoice = payload.get("invoice_code", "-")
    buyer_name = payload.get("buyer_name", "Pelanggan")
    product_name = payload.get("product_name", "Produk Kamera")
    total_price = payload.get("total_price_formatted", "Rp 0")
    tracking_url = payload.get("tracking_url", f"http://localhost:5173/orders/{invoice}")

    subjects = {
        "order_created": f"Pesanan Diterima: {invoice} - Focalpoint.pro",
        "payment_confirmed": f"Pembayaran Dikonfirmasi: {invoice} - Pesanan Diproses",
        "packed": f"Pesanan Siap Dikirim: {invoice} - Focalpoint.pro",
        "shipped": f"Pesanan Dalam Pengiriman: {invoice} - Nomor Resi Tersedia",
        "ready_for_pickup": f"Pesanan Siap Diambil di Showroom: {invoice} - Kode Pengambilan",
        "picked_up": f"Pesanan Telah Diambil: {invoice} - Focalpoint.pro",
        "refund_processed": f"Pengembalian Dana Berhasil: {invoice} - Focalpoint.pro Finance",
    }
    subject = subjects.get(template_key, f"Update Pesanan {invoice} - Focalpoint.pro")

    content_html = ""
    if template_key == "order_created":
        content_html = f"""
        <p>Terima kasih telah berbelanja di <strong>Focalpoint.pro</strong>. Pesanan Anda telah dibuat dengan rincian:</p>
        <div style="background-color: #f8fafc; border-left: 4px solid #E8622C; padding: 16px; margin: 20px 0; border-radius: 4px;">
            <p style="margin: 4px 0;"><strong>Invoice:</strong> {invoice}</p>
            <p style="margin: 4px 0;"><strong>Produk:</strong> {product_name}</p>
            <p style="margin: 4px 0;"><strong>Total Pembayaran:</strong> <span style="color: #E8622C; font-weight: bold;">{total_price}</span></p>
        </div>
        <p>Selesaikan pembayaran Anda agar pesanan segera disiapkan.</p>
        """
    elif template_key == "payment_confirmed":
        content_html = f"""
        <div style="background-color: #ecfdf5; border: 1px solid #10b981; border-radius: 6px; padding: 14px; margin-bottom: 20px; color: #065f46;">
            <strong>Pembayaran Berhasil Dikonfirmasi</strong>
        </div>
        <p>Pembayaran untuk pesanan <strong>{invoice}</strong> telah diterima. Unit sedang disiapkan sebelum dikirim atau diserahkan di showroom.</p>
        """
    elif template_key == "shipped":
        courier = payload.get("courier", "JNE Express")
        tracking_number = payload.get("tracking_number", "-")
        content_html = f"""
        <p>Pesanan Anda sedang dalam perjalanan menuju alamat tujuan.</p>
        <div style="background-color: #f8fafc; border-left: 4px solid #3b82f6; padding: 16px; margin: 20px 0; border-radius: 4px;">
            <p style="margin: 4px 0;"><strong>Kurir / Ekspedisi:</strong> {courier}</p>
            <p style="margin: 4px 0;"><strong>Nomor Resi:</strong> <code style="font-size: 16px; font-weight: bold; background: #e2e8f0; padding: 2px 6px; border-radius: 3px;">{tracking_number}</code></p>
        </div>
        """
    elif template_key == "ready_for_pickup":
        pickup_code = payload.get("pickup_code", "-")
        branch_name = payload.get("branch_name", "Showroom Utama")
        branch_address = payload.get("branch_address", "")
        content_html = f"""
        <p>Pesanan Anda sudah siap diambil langsung di showroom.</p>
        <div style="background-color: #fefce8; border: 1px solid #eab308; padding: 18px; margin: 20px 0; border-radius: 6px; text-align: center;">
            <div style="font-size: 13px; color: #854d0e; text-transform: uppercase; letter-spacing: 1px; font-weight: 600;">Kode Pengambilan</div>
            <div style="font-size: 28px; font-weight: 800; color: #713f12; letter-spacing: 3px; margin: 8px 0;">{pickup_code}</div>
            <p style="margin: 0; font-size: 13px; color: #a16207;">Tunjukkan kode ini kepada staf showroom saat pengambilan barang.</p>
        </div>
        <p><strong>Lokasi Showroom:</strong><br/>{branch_name}<br/><span style="color: #64748b;">{branch_address}</span></p>
        """
    elif template_key == "refund_processed":
        refund_amount = payload.get("refund_amount_formatted", total_price)
        content_html = f"""
        <p>Tim Finance Focalpoint.pro telah menyelesaikan pengembalian dana untuk invoice <strong>{invoice}</strong>.</p>
        <div style="background-color: #f8fafc; padding: 16px; margin: 20px 0; border-radius: 6px;">
            <p style="margin: 4px 0;"><strong>Jumlah Refund:</strong> {refund_amount}</p>
            <p style="margin: 4px 0;"><strong>Nomor Referensi:</strong> {payload.get('refund_ref', '-')}</p>
        </div>
        """
    else:
        content_html = f"<p>{payload.get('message', 'Status pesanan Anda telah diperbarui.')}</p>"

    html_email = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
        <title>{subject}</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; margin: 0; padding: 30px 15px; color: #1e293b;">
        <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.06); border: 1px solid #e2e8f0;">
            <div style="background-color: #0F1B2D; padding: 24px 30px; text-align: left; border-bottom: 2px solid #E8622C;">
                <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">Focalpoint<span style="color: #E8622C;">.pro</span></h1>
                <p style="color: #cbd5e1; margin: 4px 0 0 0; font-size: 12px;">Kamera Sinema, Lensa, Lighting &amp; Broadcast</p>
            </div>
            <div style="padding: 30px;">
                <h2 style="font-size: 18px; margin-top: 0; color: #0f172a;">Halo {buyer_name},</h2>
                {content_html}
                <div style="margin-top: 30px; text-align: center;">
                    <a href="{tracking_url}" style="display: inline-block; background-color: #E8622C; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px;">Lacak Pesanan Anda</a>
                </div>
            </div>
            <div style="background-color: #f8fafc; padding: 20px 30px; text-align: center; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">
                <p style="margin: 0 0 4px 0;">Butuh bantuan? Kunjungi halaman Bantuan atau hubungi showroom resmi kami.</p>
                <p style="margin: 0;">&copy; 2026 Focalpoint.pro. Seluruh hak cipta dilindungi.</p>
            </div>
        </div>
    </body>
    </html>
    """
    return subject, html_email
