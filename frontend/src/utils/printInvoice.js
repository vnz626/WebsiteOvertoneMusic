import toast from "react-hot-toast";
import { formatRupiah, formatDateTime } from "./format";

/**
 * Membuka jendela print browser dengan tata letak dokumen formal hemat tinta
 * Faktur Penjualan / E-Invoice Resmi Focalpoint.pro.
 */
export function printInvoice(order) {
  if (!order) return;

  const invoiceCode = order.invoice_code || "FP-INV-000";
  const dateStr = formatDateTime(order.paid_at || order.created_at || new Date().toISOString());
  const buyerName = order.buyer_name || order.customer?.name || "Pelanggan Focalpoint";
  const buyerEmail = order.buyer_email || order.customer?.email || "-";
  const buyerPhone = order.buyer_phone || order.customer?.phone || "-";
  const isPaid = order.payment_status === "paid";
  const isRefunded = order.order_status === "refunded";

  const isDelivery = order.fulfillment_method === "delivery";
  const pickupCode = order.pickup_code || order.ticket_code || "-";
  const branchName = order.pickup_branch?.name || order.branch?.name || "Focalpoint.pro — Kantor Pusat Jakarta";
  const branchAddress =
    order.pickup_branch?.address ||
    order.branch?.address ||
    "Senayan City Mall Lt. 3, Jl. Asia Afrika No. 19, Jakarta Pusat 10270";
  const branchPhone = order.pickup_branch?.phone || order.branch?.phone || "(021) 7278-1001";
  const courier = order.shipping_courier || "JNE Express (Pengiriman Terlindungi)";
  const resi = order.tracking_number || "Sedang Disiapkan Gudang";
  const address = order.shipping_address || "-";

  const productName = order.product?.name || order.bundle?.name || "Peralatan Kamera & Produksi";
  const brandName = order.product?.brand?.name || order.product?.organizer || "Focalpoint";
  const variantName = order.variant?.variant_name || order.tier_name || order.variant_name || "Standard";
  const skuCode = order.variant?.sku_code || order.bundle?.bundle_code || order.product?.sku_prefix || "-";
  const bodySerial = order.serial_number || `SN-${skuCode.replace(/[^A-Z0-9]/g, "")}-${invoiceCode.slice(-4)}`;
  const qty = order.quantity || 1;
  const totalPrice = Number(order.total_price || 0);
  const shippingCost = Number(order.shipping_cost || 0);
  const subtotal = Math.max(0, totalPrice - shippingCost);
  const unitPrice = qty > 0 ? Math.round(subtotal / qty) : subtotal;

  const printWindow = window.open("", "_blank", "width=850,height=1000");
  if (!printWindow) {
    toast.error("Pop-up diblokir oleh browser. Izinkan pop-up untuk mencetak E-Invoice PDF.");
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Invoice Resmi - ${invoiceCode} - Focalpoint.pro</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 18mm 18mm 18mm;
      @bottom-left { content: "Focalpoint.pro — E-Invoice Resmi"; font-size: 9px; color: #64748B; }
      @bottom-right { content: "Halaman " counter(page) " / " counter(pages); font-size: 9px; color: #64748B; }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #0F1B2D; background: #fff; margin: 0; padding: 16px; font-size: 12px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F1B2D; padding-bottom: 14px; margin-bottom: 18px; }
    .brand-title { font-size: 20px; font-weight: 800; letter-spacing: -0.4px; color: #0F1B2D; }
    .brand-dot { color: #E8622C; }
    .brand-sub { font-size: 10px; font-weight: 700; color: #475569; letter-spacing: 0.4px; margin-top: 2px; text-transform: uppercase; }
    .corp-info { font-size: 10.5px; color: #475569; margin-top: 5px; line-height: 1.4; }
    .doc-meta { text-align: right; }
    .doc-type { font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #0F1B2D; }
    .inv-number { font-family: monospace; font-size: 12.5px; font-weight: 700; color: #0F1B2D; margin-top: 2px; }
    .badge { display: inline-block; padding: 2px 9px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; margin-top: 6px; border: 1px solid #CBD5E1; background: #F8FAFC; }
    .badge-paid { color: #166534; border-color: #86EFAC; background: #F0FDF4; }
    .badge-refund { color: #991B1B; border-color: #FCA5A5; background: #FEF2F2; }
    .badge-pending { color: #92400E; border-color: #FCD34D; background: #FFFBEB; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; }
    .info-box { background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 6px; padding: 11px 13px; }
    .info-box h3 { margin: 0 0 8px 0; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #475569; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px; }
    .info-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 4px; font-size: 11px; }
    .info-label { color: #64748B; font-weight: 500; }
    .info-value { color: #0F1B2D; font-weight: 600; text-align: right; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-variant-numeric: tabular-nums; }
    th { background: #F8FAFC; color: #0F1B2D; border-top: 1.5px solid #0F1B2D; border-bottom: 1.5px solid #0F1B2D; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 800; }
    td { padding: 10px; border-bottom: 1px solid #E2E8F0; font-size: 11.5px; vertical-align: top; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .total-box { display: flex; justify-content: flex-end; margin-bottom: 18px; }
    .total-table { width: 320px; border: 1px solid #CBD5E1; border-radius: 6px; margin-bottom: 0; background: #F8FAFC; }
    .total-table td { padding: 6px 10px; border: none; font-variant-numeric: tabular-nums; }
    .total-grand { font-size: 14px; font-weight: 800; color: #0F1B2D; border-top: 1.5px solid #0F1B2D !important; padding-top: 8px !important; }
    .notes-box { border: 1px dashed #CBD5E1; border-radius: 6px; padding: 10px 12px; font-size: 10.5px; color: #475569; margin-bottom: 20px; line-height: 1.5; }
    .footer-stamps { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 8px; }
    .stamp-box { border: 1.5px solid #0F1B2D; color: #0F1B2D; padding: 6px 12px; border-radius: 4px; text-align: center; font-weight: 800; font-size: 9.5px; letter-spacing: 0.4px; text-transform: uppercase; display: inline-block; }
    .sign-box { text-align: right; font-size: 10.5px; color: #475569; }
    .sign-line { width: 170px; border-bottom: 1px solid #94A3B8; margin: 36px 0 6px auto; }
    .doc-footer { display: flex; justify-content: space-between; border-top: 1px solid #E2E8F0; margin-top: 20px; padding-top: 8px; font-size: 9.5px; color: #64748B; }
    .btn-print { background: #FFFFFF; color: #0F1B2D; border: 1.5px solid #0F1B2D; padding: 7px 14px; border-radius: 6px; font-weight: 700; font-size: 12px; cursor: pointer; margin-bottom: 14px; }
    .btn-print:hover { background: #F8FAFC; }
    @media print {
      .btn-print { display: none; }
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div style="text-align: right;">
    <button class="btn-print" onclick="window.print()">Cetak Invoice (Print / Save as PDF)</button>
  </div>

  <div class="header">
    <div>
      <div class="brand-title">Focalpoint<span class="brand-dot">.pro</span></div>
      <div class="brand-sub">PT Focalpoint Retail Nusantara — Kamera Sinema &amp; Broadcast</div>
      <div class="corp-info">
        <strong>Cabang / Unit Terbit:</strong> ${branchName}<br>
        ${branchAddress}<br>
        NPWP: 01.345.678.9-021.000 | Email: billing@focalpoint.pro | Telp: ${branchPhone}
      </div>
    </div>
    <div class="doc-meta">
      <div class="doc-type">E-INVOICE RESMI</div>
      <div class="inv-number">${invoiceCode}</div>
      <div style="font-size: 10.5px; color: #475569; margin-top: 2px;">Tanggal: ${dateStr}</div>
      <div>
        ${
          isRefunded
            ? '<span class="badge badge-refund">REFUND SELESAI</span>'
            : isPaid
            ? '<span class="badge badge-paid">LUNAS / PAID</span>'
            : '<span class="badge badge-pending">MENUNGGU PEMBAYARAN</span>'
        }
      </div>
    </div>
  </div>

  <div class="grid-2">
    <div class="info-box">
      <h3>Data Pembeli / Pelanggan</h3>
      <div class="info-row"><span class="info-label">Nama Pelanggan</span><span class="info-value">${buyerName}</span></div>
      <div class="info-row"><span class="info-label">Alamat Email</span><span class="info-value">${buyerEmail}</span></div>
      <div class="info-row"><span class="info-label">Nomor Kontak / HP</span><span class="info-value">${buyerPhone}</span></div>
      <div class="info-row"><span class="info-label">Metode Pembayaran</span><span class="info-value">${order.payment_method || "Focalpoint Payment Gateway"}</span></div>
    </div>

    <div class="info-box">
      <h3>Metode Pemenuhan (Fulfillment)</h3>
      ${
        isDelivery
          ? `
          <div class="info-row"><span class="info-label">Metode</span><span class="info-value">Ekspedisi Kurir (Logistik)</span></div>
          <div class="info-row"><span class="info-label">Kurir Pengiriman</span><span class="info-value">${courier}</span></div>
          <div class="info-row"><span class="info-label">Nomor Resi / AWB</span><span class="info-value" style="font-family: monospace;">${resi}</span></div>
          <div class="info-row"><span class="info-label">Alamat Pengiriman</span><span class="info-value" style="max-width: 210px;">${address}</span></div>
        `
          : `
          <div class="info-row"><span class="info-label">Metode</span><span class="info-value">${order.fulfillment_method === "in_store_pos" ? "Kasir Showroom (POS)" : "Click &amp; Collect Showroom"}</span></div>
          <div class="info-row"><span class="info-label">Cabang Showroom</span><span class="info-value">${branchName}</span></div>
          <div class="info-row"><span class="info-label">Alamat Showroom</span><span class="info-value" style="max-width: 210px;">${branchAddress}</span></div>
          <div class="info-row"><span class="info-label">Kode Ambil</span><span class="info-value" style="font-family: monospace; color: #E8622C; font-size: 12.5px;">${pickupCode}</span></div>
        `
      }
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 6%;" class="text-center">No</th>
        <th style="width: 44%;">Rincian Instrumen &amp; Varian SKU</th>
        <th style="width: 14%;" class="text-center">Brand</th>
        <th style="width: 14%;" class="text-right">Harga Satuan</th>
        <th style="width: 7%;" class="text-center">Qty</th>
        <th style="width: 15%;" class="text-right">Subtotal</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="text-center" style="font-weight: 700;">1</td>
        <td>
          <div style="font-weight: 700; color: #0F1B2D; font-size: 12.5px;">${productName}</div>
          <div style="font-size: 11px; color: #475569;">Varian: <strong>${variantName}</strong></div>
          <div style="font-size: 10px; font-family: monospace; color: #64748B; margin-top: 2px;">
            SKU: ${skuCode} &bull; Unit Ref: ${bodySerial}
          </div>
        </td>
        <td class="text-center" style="font-weight: 600;">${brandName}</td>
        <td class="text-right" style="font-family: monospace;">${formatRupiah(unitPrice)}</td>
        <td class="text-center" style="font-weight: 700;">${qty}</td>
        <td class="text-right" style="font-weight: 700; font-family: monospace;">${formatRupiah(subtotal)}</td>
      </tr>
    </tbody>
  </table>

  <div class="total-box">
    <table class="total-table">
      <tr>
        <td class="info-label">Subtotal Peralatan</td>
        <td class="text-right info-value">${formatRupiah(subtotal)}</td>
      </tr>
      <tr>
        <td class="info-label">Biaya Pengiriman</td>
        <td class="text-right info-value">${shippingCost > 0 ? formatRupiah(shippingCost) : "Rp 0 (Gratis)"}</td>
      </tr>
      <tr>
        <td class="info-label">PPN 11%</td>
        <td class="text-right info-value">Termasuk</td>
      </tr>
      <tr>
        <td class="total-grand">Total Pembayaran</td>
        <td class="text-right total-grand" style="color: #E8622C;">${formatRupiah(totalPrice)}</td>
      </tr>
    </table>
  </div>

  <div class="notes-box">
    <strong>Ketentuan Garansi &amp; Pengembalian Barang:</strong><br>
    1. Seluruh kamera sinema, lensa, dan perangkat produksi di Focalpoint.pro dilengkapi garansi resmi merek 12–24 bulan.<br>
    2. Pengajuan retur/kendala unit diterima maksimal <strong>7 hari</strong> setelah barang diterima melalui menu <em>Klaim Retur</em>.<br>
    3. Simpan invoice ini sebagai bukti transaksi resmi untuk pengambilan barang &amp; layanan purnajual cabang.
  </div>

  <div class="footer-stamps">
    <div>
      <div class="stamp-box">
        FOCALPOINT.PRO<br>
        DOKUMEN ELEKTRONIK SAH
      </div>
    </div>
    <div class="sign-box">
      <div>${dateStr}</div>
      <div>Bagian Keuangan Focalpoint.pro</div>
      <div class="sign-line"></div>
      <div style="font-weight: 700; color: #0F1B2D;">PT Focalpoint Retail Nusantara</div>
    </div>
  </div>

  <div class="doc-footer">
    <span>Focalpoint.pro &middot; Invoice ${invoiceCode}</span>
    <span>Halaman 1 / 1</span>
  </div>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
