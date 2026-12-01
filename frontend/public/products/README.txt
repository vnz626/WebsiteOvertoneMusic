Folder Foto Produk Lokal Focalpoint.pro
=======================================
Letakkan foto produk asli di folder ini dengan nama file mengikuti kode SKU atau sku_prefix produk:
  Contoh: SONY-FX3-BODY.webp

Panduan format:
- Format disarankan: .webp (didukung pula .jpg, .jpeg, .png)
- Resolusi maksimal: 1200 px pada sisi terpanjang
- Setelah menaruh foto di folder ini, jalankan:
    python backend/scripts/assign_product_images.py --dry-run
    python backend/scripts/assign_product_images.py
