import toast from "react-hot-toast";
import { formatRupiah, formatDateTime } from "./format";

/**
 * Membuka jendela print browser dengan tata letak dokumen formal hemat tinta
 * Purchase Order (PO) B2B Resmi PT Focalpoint Retail Nusantara.
 */
export function printPurchaseOrder(po) {
  if (!po) return;

  const poNumber = po.po_number || `PO-FP-${po.id || "001"}`;
  const dateStr = formatDateTime(po.created_at || new Date().toISOString());
  const supplierName = po.supplier?.name || "Pemasok Resmi Peralatan Kamera";
  const supplierDesc = po.supplier?.description || "Distributor Kamera Sinema & Peralatan Produksi";
  const supplierEmail = po.supplier?.contact_email || "supply@distributor.com";
  const supplierPhone = po.supplier?.contact_phone || "+62-21-500-2800";
  const destBranch = po.destination_branch?.name || "Focalpoint.pro — Gudang Pusat";
  const destAddress =
    po.destination_branch?.address || "Senayan City Mall Lt. 3, Jl. Asia Afrika No. 19, Jakarta Pusat";
  const destPhone = po.destination_branch?.phone || "(021) 7278-1001";

  const productName = po.product?.name || "Peralatan Kamera & Produksi";
  const variantName = po.variant?.variant_name || "Standard Production SKU";
  const skuCode = po.variant?.sku_code || po.product?.sku_prefix || "SKU-FOCALPOINT";
  const qty = Number(po.quantity || 1);
  const unitCost = Number(po.unit_cost || 0);
  const totalCost = Number(po.total_cost || qty * unitCost);
  const effectiveUnitCost = qty > 0 && unitCost === 0 ? Math.round(totalCost / qty) : unitCost;

  const statusLabel =
    po.status === "received"
      ? "BARANG DITERIMA (RECEIVED)"
      : po.status === "paid"
      ? "LUNAS DIBAYAR FINANCE (PAID)"
      : po.status === "approved"
      ? "DISETUJUI MANAGER (APPROVED)"
      : "MENUNGGU PERSETUJUAN (SUBMITTED)";

  const badgeClass =
    po.status === "received"
      ? "badge-received"
      : po.status === "paid"
      ? "badge-paid"
      : po.status === "approved"
      ? "badge-approved"
      : "badge-submitted";

  const printWindow = window.open("", "_blank", "width=850,height=1000");
  if (!printWindow) {
    toast.error("Pop-up diblokir browser. Izinkan pop-up untuk mencetak dokumen Purchase Order PDF.");
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Purchase Order - ${poNumber} - Focalpoint.pro</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 18mm 18mm 18mm;
      @bottom-left { content: "Focalpoint.pro — Purchase Order Resmi"; font-size: 9px; color: #64748B; }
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
    .po-number { font-family: monospace; font-size: 13px; font-weight: 700; color: #E8622C; margin-top: 2px; }
    .badge { display: inline-block; padding: 2px 9px; border-radius: 4px; font-size: 10px; font-weight: 700; text-transform: uppercase; margin-top: 6px; border: 1px solid #CBD5E1; background: #F8FAFC; }
    .badge-approved { color: #1E40AF; border-color: #93C5FD; background: #EFF6FF; }
    .badge-paid { color: #166534; border-color: #86EFAC; background: #F0FDF4; }
    .badge-received { color: #5B21B6; border-color: #C4B5FD; background: #F5F3FF; }
    .badge-submitted { color: #92400E; border-color: #FCD34D; background: #FFFBEB; }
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
    .total-table { width: 340px; border: 1px solid #CBD5E1; border-radius: 6px; margin-bottom: 0; background: #F8FAFC; }
    .total-table td { padding: 6px 10px; border: none; font-variant-numeric: tabular-nums; }
    .total-grand { font-size: 14px; font-weight: 800; color: #0F1B2D; border-top: 1.5px solid #0F1B2D !important; padding-top: 8px !important; }
    .notes-box { border: 1px dashed #CBD5E1; border-radius: 6px; padding: 10px 12px; font-size: 10.5px; color: #475569; margin-bottom: 20px; line-height: 1.5; }
    .sign-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px; margin-top: 14px; text-align: center; }
    .sign-card { border: 1px solid #CBD5E1; border-radius: 6px; padding: 10px; background: #FFFFFF; }
    .sign-role { font-size: 9.5px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 32px; }
    .sign-name { font-weight: 700; font-size: 11.5px; color: #0F1B2D; border-top: 1px solid #94A3B8; padding-top: 4px; }
    .sign-dept { font-size: 10px; color: #64748B; }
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
    <button class="btn-print" onclick="window.print()">Cetak Dokumen PO (Print / Save as PDF)</button>
  </div>

  <div class="header">
    <div>
      <div class="brand-title">Focalpoint<span class="brand-dot">.pro</span></div>
      <div class="brand-sub">PT Focalpoint Retail Nusantara — Procurement &amp; Supply Chain</div>
      <div class="corp-info">
        <strong>Cabang Tujuan:</strong> ${destBranch}<br>
        ${destAddress}<br>
        NPWP: 01.345.678.9-021.000 | Email: procurement@focalpoint.pro | Telp: ${destPhone}
      </div>
    </div>
    <div class="doc-meta">
      <div class="doc-type">PURCHASE ORDER (PO)</div>
      <div class="po-number">${poNumber}</div>
      <div style="font-size: 10.5px; color: #475569; margin-top: 2px;">Tanggal Terbit: ${dateStr}</div>
      <div><span class="badge ${badgeClass}">${statusLabel}</span></div>
    </div>
  </div>

  <div class="grid-2">
    <div class="info-box">
      <h3>Vendor / Supplier Resmi</h3>
      <div class="info-row"><span class="info-label">Nama Vendor / Brand</span><span class="info-value">${supplierName}</span></div>
      <div class="info-row"><span class="info-label">Keterangan</span><span class="info-value">${supplierDesc}</span></div>
      <div class="info-row"><span class="info-label">Email Kontak</span><span class="info-value">${supplierEmail}</span></div>
      <div class="info-row"><span class="info-label">Nomor Telepon</span><span class="info-value">${supplierPhone}</span></div>
    </div>

    <div class="info-box">
      <h3>Tujuan Pengiriman Gudang / Cabang</h3>
      <div class="info-row"><span class="info-label">Lokasi Penerimaan</span><span class="info-value">${destBranch}</span></div>
      <div class="info-row"><span class="info-label">Alamat Cabang</span><span class="info-value" style="max-width: 215px;">${destAddress}</span></div>
      <div class="info-row"><span class="info-label">Metode Delivery</span><span class="info-value">Dedicated Cargo / Terproteksi</span></div>
      <div class="info-row"><span class="info-label">Syarat Pembayaran</span><span class="info-value">Net 30 / Transfer Finance</span></div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 6%;" class="text-center">No</th>
        <th style="width: 39%;">Deskripsi Instrumen &amp; Varian SKU</th>
        <th style="width: 15%;" class="text-center">Kode SKU</th>
        <th style="width: 15%;" class="text-right">Harga Beli/Unit</th>
        <th style="width: 8%;" class="text-center">Qty</th>
        <th style="width: 17%;" class="text-right">Total Nilai PO</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="text-center" style="font-weight: 700;">1</td>
        <td>
          <div style="font-weight: 700; color: #0F1B2D; font-size: 12.5px;">${productName}</div>
          <div style="font-size: 11px; color: #475569;">Varian: <strong>${variantName}</strong></div>
          <div style="font-size: 10px; color: #64748B; margin-top: 2px;">Principal: ${supplierName}</div>
        </td>
        <td class="text-center" style="font-family: monospace; font-weight: 600;">${skuCode}</td>
        <td class="text-right" style="font-family: monospace;">${formatRupiah(effectiveUnitCost)}</td>
        <td class="text-center" style="font-weight: 700;">${qty}</td>
        <td class="text-right" style="font-weight: 700; font-family: monospace;">${formatRupiah(totalCost)}</td>
      </tr>
    </tbody>
  </table>

  <div class="total-box">
    <table class="total-table">
      <tr>
        <td class="info-label">Subtotal Nilai Pengadaan</td>
        <td class="text-right info-value">${formatRupiah(totalCost)}</td>
      </tr>
      <tr>
        <td class="info-label">PPN 11%</td>
        <td class="text-right info-value" style="color: #64748B;">Sesuai Faktur Pajak Vendor</td>
      </tr>
      <tr>
        <td class="total-grand">Total Tagihan PO</td>
        <td class="text-right total-grand" style="color: #E8622C;">${formatRupiah(totalCost)}</td>
      </tr>
    </table>
  </div>

  <div class="notes-box">
    <strong>Instruksi &amp; Ketentuan Pengiriman Barang:</strong><br>
    1. Surat Jalan &amp; Faktur Tagihan asli wajib dilampirkan bersama unit fisik saat tiba di lokasi penerimaan.<br>
    2. Seluruh unit wajib menggunakan kemasan asli pabrikan lengkap dengan nomor seri terbaca jelas.<br>
    3. Penerimaan resmi (Goods Receipt) diakui setelah tim Gudang Focalpoint.pro menandatangani berita acara.<br>
    ${po.notes ? `4. Catatan Pengadaan: <em>${po.notes}</em>` : ""}
  </div>

  <div class="sign-grid">
    <div class="sign-card">
      <div class="sign-role">Diajukan Oleh (Requester)</div>
      <div class="sign-name">${po.requester_name || "Warehouse Lead"}</div>
      <div class="sign-dept">Warehouse &amp; Inventory</div>
    </div>
    <div class="sign-card">
      <div class="sign-role">Disetujui Oleh (Approver)</div>
      <div class="sign-name">${po.approver_name || "General Manager"}</div>
      <div class="sign-dept">Retail General Manager</div>
    </div>
    <div class="sign-card">
      <div class="sign-role">Pelunasan (Settlement)</div>
      <div class="sign-name">${po.payer_name || "Finance Controller"}</div>
      <div class="sign-dept">Finance &amp; Treasury</div>
    </div>
  </div>

  <div class="doc-footer">
    <span>Focalpoint.pro &middot; Purchase Order ${poNumber}</span>
    <span>Halaman 1 / 1</span>
  </div>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
