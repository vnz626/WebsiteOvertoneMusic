# Arahan Pemolesan: Fitur, Data & UI/UX

> Proyek: **Focalpoint.pro / Ticksy V4** · Mata kuliah: Manajemen Sistem Informasi
> Prasyarat: `EIS_TAHAP2_ARAHAN.md` dan `PEROMBAKAN_UX_FITUR.md` (3 tahap) sudah selesai. Hasil cek terakhir: build lolos, fitur yang dipangkas sudah hilang, beranda/footer/halaman internal sudah dirombak.
> Tujuan dokumen ini: **memoles**, bukan merombak lagi. Fitur dan halaman yang sudah ada dibuat lebih konsisten, lebih jujur datanya, dan lebih enak dipakai.

---

## 0. Ringkasan

| Tahap | Fokus | Hasil yang terlihat |
|---|---|---|
| **Tahap 1** | Data & fitur | Stok berkurang saat terjual, angka antar-modul sama, foto produk tidak lagi salah, varian & spesifikasi produk masuk akal, PDF invoice tidak error |
| **Tahap 2** | UI/UX sisi publik | Navigasi terasa rapi (scroll ke atas, judul tab per halaman), pencarian dengan saran, katalog & detail produk lebih informatif, checkout & lacak pesanan lebih jelas |
| **Tahap 3** | UI/UX internal, performa, demo | Semua halaman internal seragam (tabel, waktu WIB, ukuran teks), aplikasi lebih ringan, ada naskah demo untuk sidang |

Kerjakan **berurutan**. Setiap tahap punya checklist dan master prompt sendiri.

### Kondisi saat ini (hasil uji 1 Desember 2026)

| Temuan | Bukti |
|---|---|
| Stok tidak pernah berkurang | 90 dari 91 produk stoknya tepat 25 (1 produk 50), padahal sudah ada 22 unit terjual. Log mutasi stok kosong |
| Foto produk salah | 91 produk hanya memakai 14 foto Unsplash. Kategori Monitor di beranda menampilkan **foto jam dinding** |
| Varian tidak masuk akal | Body kamera Sony FX3 punya varian "Matte Black"; nama varian mengulang nama produk lengkap |
| Spesifikasi & deskripsi tipis | Spesifikasi 1 baris dipisah titik koma; deskripsi ±70 karakter. Padahal ada `backend/data_produk_toko_kamera.md` (31 KB) |
| PDF invoice | `GET /api/orders/<invoice>/invoice` → error 500 |
| Akun demo | Semua akun masih `@overtone.id` |
| Navigasi | Pindah halaman tidak scroll ke atas; judul tab browser sama di semua halaman |
| Performa | Bundle JS 1,3 MB satu file (tanpa code-splitting); foto kota PNG ±1 MB per file |
| Konsistensi visual | 284 pemakaian teks 9–11 px; 791 hex mentah (`#0F1B2D`, `#E8622C`, `#3A4A63`) di luar token |
| Console | Warning `fetchPriority` di `Hero.jsx`; warning future flag React Router v7 |

### Larangan (semua tahap)

- **Jangan** menjalankan `init_overtone_db.py`. Perubahan data hanya lewat script di `backend/scripts/` yang **idempoten** dan punya `--dry-run`.
- **Jangan** `DROP TABLE`. `DELETE` hanya boleh untuk baris yang dibuat script itu sendiri.
- **Jangan** mengubah skema `focalpoint_eis` atau perilaku halaman EIS.
- **Jangan** mengganti font, palet, atau token desain. Boleh **menambah** token turunan (lihat 3.2).
- **Keamanan di luar cakupan** (proyek ini hanya untuk demo). Jangan menghabiskan waktu di sana, tapi juga jangan membuat celah baru.
- Copy UI tetap Bahasa Indonesia, ringkas, tanpa klaim yang tidak dijalankan sistem.

---

# TAHAP 1 — Data & Fitur

## 1.1 Stok yang konsisten (paling penting untuk MSI)

Sistem informasi terintegrasi dinilai dari **angka yang sama di semua modul**. Saat ini penjualan tidak mengurangi stok, sehingga Gudang, DSS, MIS, dan EIS saling bertentangan.

**a. Satu fungsi untuk semua pergerakan stok**

Buat `backend/app/services/inventory_service.py`:

```python
def apply_stock_movement(variant_id, qty_delta, movement_type, reference_code,
                         branch_id=None, operator=None, note=None) -> TPSInventoryLog
```

- `qty_delta` negatif untuk barang keluar, positif untuk barang masuk.
- `movement_type` ∈ `sale_online`, `sale_pos`, `sale_bundle`, `return_restock`, `po_receive`, `transfer_out`, `transfer_in`, `adjustment`.
- Mengunci baris varian (`with_for_update()`), menolak bila stok jadi negatif (raise `InsufficientStock`), memperbarui stok varian **dan** stok cabang bila `branch_id` diisi, lalu menulis satu baris log mutasi.
- **Idempoten per referensi:** bila sudah ada log dengan `reference_code` + `movement_type` + `variant_id` yang sama, jangan dobel.

Ganti semua pengurangan/penambahan stok manual agar memanggil fungsi ini:
- order online saat lunas (`orders.py`, termasuk produk tanpa varian; hapus pola `max(0, stock - qty)`),
- POS & bundle (`store.py`; bundle memotong stok setiap komponen),
- retur yang diterima gudang (`returns.py` / `warehouse.py`),
- PO diterima (`po.py`),
- transfer stok (`store.py` / `warehouse.py`),
- penyesuaian manual di Kartu Stok.

**b. Backfill data lama** — `backend/scripts/backfill_stock_movements.py`:
1. Untuk setiap order berstatus lunas/selesai yang belum punya log mutasi, panggil `apply_stock_movement(..., reference_code=invoice_code)`.
2. Sama untuk transaksi POS dan PO yang sudah diterima.
3. Cetak ringkasan: jumlah log dibuat, varian yang stoknya berubah, varian yang akan negatif (dilaporkan, **tidak** dipaksa).

**c. Variasi stok demo** — `backend/scripts/diversify_demo_stock.py`:

Stok seragam 25 membuat kriteria "Kekritisan Stok" di DSS tidak berarti dan alert stok menipis tidak pernah muncul. Script ini membuat sebaran yang realistis dan **dapat diulang** (seed random tetap):
- ±10% SKU stok 0–3 (perlu restock),
- ±20% SKU 4–10,
- sisanya 11–40, cenderung lebih banyak untuk aksesori murah dan lebih sedikit untuk kamera mahal.
- Setiap perubahan dicatat sebagai `adjustment` dengan catatan "Penyesuaian data demo".
- Jalankan **setelah** backfill (b).

**d. Rekonsiliasi.** Setelah a–c, jalankan `python verify_eis_db.py` lalu Refresh Data di EIS. Angka omset dan unit terjual di Finance, MIS, dan EIS harus sama untuk bulan yang sama.

## 1.2 Status & metode pemenuhan yang konsisten

Saat audit ditemukan: order "Ekspedisi" berstatus `READY_FOR_PICKUP`; Finance menghitung Click & Collect = 0, sedangkan MIS = 7; halaman Serah-Terima toko kosong.

- Buat satu sumber kebenaran enum:
  - backend `app/constants.py`: `FULFILLMENT_METHODS = ("delivery", "pickup")`, `ORDER_STATUSES` dan transisi yang sah per metode.
  - frontend `src/utils/orderStatus.js`: label, warna badge, urutan timeline.
- Semua halaman (Pesanan Saya, Lacak, Serah-Terima, Pengiriman & Resi, Buku Besar Finance, MIS) memakai konstanta yang sama untuk filter dan label.
- Script `backend/scripts/normalize_order_status.py` (`--dry-run`): perbaiki order yang status-nya tidak cocok dengan metodenya. Contoh: `delivery` + `READY_FOR_PICKUP` → `SHIPPED` bila ada resi, `PROCESSING` bila belum.

## 1.3 Refund hanya dari retur yang disetujui

Halaman Pencairan Dana Retur saat ini menampilkan **semua** pesanan lunas sebagai "menunggu refund".
- `GET /api/finance/refunds` hanya mengembalikan klaim retur dengan status siap refund (sudah diverifikasi toko **dan** diterima gudang).
- `POST` proses refund menolak (409) bila klaim belum di status itu.
- Kartu KPI "Permintaan menunggu" menghitung klaim, bukan pesanan.

## 1.4 Foto produk

Prinsip: **foto yang salah lebih merusak kepercayaan daripada tanpa foto.**

1. Komponen `src/components/ui/ProductImage.jsx`:
   - menampilkan `image_url` bila ada,
   - fallback ke **placeholder kategori**: kotak `bg-surface-muted` dengan ikon lucide kategori (dari `categoryIcons.js`) + nama brand kecil,
   - menangani `onError`, memasang `loading="lazy"`, `width/height` tetap (tanpa layout shift), dan `alt` = nama produk.
   - Pakai di **semua** tempat foto produk: kartu, detail, keranjang checkout, pesanan, POS, katalog internal, DSS, bundling.
2. Folder foto lokal `frontend/public/products/`. Nama file = SKU (mis. `SONY-FX3-BODY.webp`), maksimal 1200 px sisi panjang, WebP.
3. Script `backend/scripts/assign_product_images.py` (`--dry-run`):
   - untuk setiap varian/produk, bila ada file `public/products/<SKU>.webp` → set `image_url = /products/<SKU>.webp`,
   - bila tidak ada → **kosongkan** URL Unsplash (biar placeholder yang tampil),
   - cetak daftar SKU yang belum punya foto. Daftar ini diserahkan ke pemilik proyek untuk diisi foto asli.
4. Form Master Katalog: ganti input teks URL gambar dengan **unggah file** (endpoint `/api/uploads` yang sudah ada) + pratinjau.
5. Tile kategori di beranda: pakai foto produk pertama yang **punya foto lokal** di kategori itu; bila tidak ada, pakai placeholder kategori versi besar.

## 1.5 Varian, spesifikasi, deskripsi

**Varian** — script `backend/scripts/clean_variant_names.py` (`--dry-run`):
- `variant_name` dipersingkat jadi pembeda saja: "Body Only", "Creator Kit + FE 24-70mm GM II", "Standard". Hapus nama produk yang terulang.
- `color_finish` hanya diisi bila memang warna (Black, Silver, Space Gray); selain itu `NULL`.
- Produk yang hanya punya 1 varian: varian bernama "Standard", dan di halaman produk pemilih varian **disembunyikan**.
- Ulasan yang menyebut varian tak dikenal → kosongkan `variant_name` ulasan.

**Spesifikasi terstruktur:**
- Backend: `product_to_dict(detail=True)` menambah `specs_list`, hasil parse `specifications` yang dipisah `;` menjadi `[{label, value}]`. Pola "Label: nilai" dipecah; selain itu `label = null`. Field lama tetap dikirim.
- Frontend detail produk: tampilkan sebagai tabel dua kolom (label kiri abu, nilai kanan).

**Deskripsi:**
- Script `backend/scripts/enrich_product_copy.py` membaca `backend/data_produk_toko_kamera.md` (sudah ada) dan mengisi deskripsi & spesifikasi yang lebih lengkap untuk produk yang cocok (berdasarkan nama/SKU).
- Gaya bahasa: faktual, 2–4 kalimat, tanpa superlatif ("terbaik", "revolusioner"). Produk yang tidak ada di file itu dibiarkan.

## 1.6 Sisa kecil

| Item | Tindakan |
|---|---|
| PDF invoice error 500 | Reproduksi dengan login pemilik order, baca traceback, perbaiki (kemungkinan field yang sudah diganti nama atau brand lama di `documents.py`). Header PDF memakai brand **Focalpoint.pro** |
| Akun demo `@overtone.id` | Perluas `cleanup_demo_content.py`: email staf & pelanggan demo jadi `@focalpoint.pro` (username tetap). Perbarui tombol demo di `Login.jsx`/`InternalLogin.jsx`, README, dan dokumen arahan yang mencantumkan akun |
| Invoice lama `INV-OVERTONE-…` | **Dibiarkan** (nomor dokumen historis tidak diubah). Catat di README bahwa invoice baru berawalan `FP-` |
| Komentar kode menyebut Overtone/instrumen musik | Bersihkan (`MisKpiCard.jsx`, `MisEventTable.jsx`, dll.). Regex pembersih nama cabang lama di `ShowroomStrip.jsx` & `ExecutiveDrilldown.jsx` dihapus bila data sudah bersih |

### Checklist Tahap 1

- [ ] Beli 1 produk (checkout simulasi) → stok varian turun 1, ada baris baru di Log Mutasi Stok, kartu stok gudang ikut berubah.
- [ ] Transaksi POS 1 bundle → stok tiap komponen turun; stok cabang ikut turun.
- [ ] Membeli melebihi stok ditolak dengan pesan jelas.
- [ ] `backfill_stock_movements.py` dijalankan 2× → jumlah log tidak bertambah di run kedua.
- [ ] Sebaran stok bervariasi; Kartu Stok menampilkan beberapa item "stok menipis"; DSS menghasilkan peringkat yang berbeda dari sebelumnya.
- [ ] Omset & unit bulan ini sama di Finance, MIS, dan EIS (setelah Refresh Data).
- [ ] Order ekspedisi tidak ada yang berstatus siap diambil; halaman Serah-Terima menampilkan order pickup; Buku Besar Finance menghitung Click & Collect dengan benar.
- [ ] Pencairan Dana Retur hanya berisi klaim retur yang sudah diterima gudang.
- [ ] Tidak ada foto yang salah kategori; produk tanpa foto menampilkan placeholder; unggah foto dari Master Katalog berhasil.
- [ ] Halaman Sony FX3: varian "Body Only" & "Creator Kit…", spesifikasi tampil sebagai tabel.
- [ ] PDF invoice terunduh tanpa error, ber-brand Focalpoint.pro.
- [ ] Login demo memakai `@focalpoint.pro` dan semua akun bisa masuk.
- [ ] `npm run build` lolos, `python run.py` jalan; alur checkout, POS, PO, retur, DSS, EIS tetap berfungsi.

### Master Prompt — Tahap 1

```
Kamu adalah senior full-stack web developer (Flask + SQLAlchemy + React/Vite/Tailwind) sekaligus senior UI/UX designer e-commerce dengan pengalaman lebih dari 10 tahun membangun toko online kamera/elektronik dan sistem ritel multi-cabang (POS, gudang, laporan manajemen). Kamu teliti soal integritas data: satu sumber kebenaran, transaksi atomik, script migrasi yang idempoten. Kamu membaca kode dulu, mengubah seperlunya, dan memverifikasi setiap perubahan.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi. Toko perlengkapan kamera sinema dengan 7 subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS). Backend Flask (MySQL: overtone_store & focalpoint_eis), frontend React 18 + Vite + Tailwind + Recharts. Perombakan (3 tahap) sudah selesai.

TUGAS TAHAP 1: Kerjakan bagian "TAHAP 1 — Data & Fitur" (1.1 sampai 1.6) di PEMOLESAN_FITUR_UIUX.md, lalu checklist Tahap 1. Baca Ringkasan, Kondisi saat ini, dan Larangan dulu. Jangan mengerjakan Tahap 2/3.

BATASAN:
1. JANGAN menjalankan init_overtone_db.py. Perubahan data hanya lewat script di backend/scripts/ yang idempoten dan punya --dry-run. Jalankan --dry-run dulu, tampilkan ringkasannya, baru jalankan sungguhan. Sarankan backup phpMyAdmin sebelum script pertama.
2. JANGAN DROP TABLE; JANGAN ubah skema focalpoint_eis. Bila butuh kolom baru di database utama, jelaskan alasannya dan buat ALTER yang idempoten di script terpisah.
3. Semua perubahan stok WAJIB lewat inventory_service.apply_stock_movement (1.1a). Cari dengan grep semua tempat yang mengubah stok dan pastikan tidak ada yang terlewat.
4. Keamanan di luar cakupan (proyek demo), tapi jangan membuat celah baru.
5. Copy UI Bahasa Indonesia, faktual, tanpa superlatif.

URUTAN KERJA:
1. Audit: grep semua penulisan stok (stock, remaining_quota, branch stock), semua nilai status/fulfillment order, dan sumber foto produk. Catat temuan.
2. 1.1a inventory_service + ganti semua pemanggil → uji checkout & POS.
3. 1.1b backfill → 1.1c diversify → 1.1d rekonsiliasi (verify_eis_db.py + Refresh Data EIS).
4. 1.2 status konsisten → 1.3 refund.
5. 1.4 foto (komponen ProductImage, script, unggah file) → 1.5 varian/spesifikasi/deskripsi → 1.6 sisa kecil.
6. Jalankan checklist Tahap 1, perbaiki yang gagal.
7. Laporkan (Bahasa Indonesia): file dibuat/diubah, output --dry-run tiap script, daftar SKU yang belum punya foto asli, angka rekonsiliasi Finance/MIS/EIS, hasil checklist (centang/silang + alasan), hal yang belum selesai.
```

---

# TAHAP 2 — UI/UX Sisi Publik

Referensi pola tetap **focusnusantara.com**: produk dulu, navigasi jelas, info praktis (harga, stok, lokasi).

## 2.1 Navigasi dasar

- **Scroll ke atas saat pindah halaman:** komponen `ScrollToTop` di `App.jsx` (scroll ke 0 saat `pathname` berubah; jangan saat hanya query berubah, mis. filter katalog; hormati anchor `#`).
- **Judul tab per halaman:** hook `useDocumentTitle(title)`. Format: `"<Judul Halaman> — Focalpoint.pro"`. Detail produk: `"<Nama Produk> — Focalpoint.pro"`. Internal: `"<Nama menu> · Ruang Kerja"`.
- **Meta:** perbarui `<meta name="description">` per halaman utama (beranda, katalog, detail produk, showroom, bantuan).
- **Halaman 404:** kotak pencarian + tautan Katalog, Showroom, Bantuan.
- Warning console: `fetchPriority` → atribut `fetchpriority` (huruf kecil) di `Hero.jsx`; tambahkan future flag React Router (`v7_startTransition`, `v7_relativeSplatPath`).

## 2.2 Pencarian dengan saran

- Kotak pencarian header: setelah 2 karakter (debounce 250 ms), tampilkan dropdown maksimal 6 saran: foto kecil, nama, harga. Plus baris terakhir "Lihat semua hasil untuk '…'".
- Backend: `GET /api/products?q=…&limit=6` (pastikan pencarian mencakup nama, brand, SKU, kategori).
- Keyboard: panah atas/bawah, Enter, Esc. `role="combobox"` + `aria-expanded` + `aria-activedescendant`.
- Mobile: pencarian membuka panel layar penuh.

## 2.3 Katalog

- Pakai **paginasi server** (`page`, `limit=24`, `sort`) dari API. Jangan lagi memuat semua produk lalu menyaring di browser. Semua filter tersimpan di URL.
- Bar atas: jumlah hasil ("91 produk"), pilihan urutan (Terbaru, Terlaris, Harga terendah, Harga tertinggi), dan **chip filter aktif** yang bisa dihapus satu per satu + "Hapus semua".
- Mobile: filter dibuka lewat tombol "Filter (n)" ke drawer bawah; tombol "Tampilkan n produk" di bawah drawer.
- Hapus sisa teks "Stok: n unit" (`Catalog.jsx` ±baris 955). Status stok cukup "Stok terbatas" (≤ 3) atau "Habis".
- Kosong: pesan + saran (hapus filter, lihat kategori lain).

## 2.4 Detail produk

- Galeri: `ProductImage` besar + thumbnail (bila hanya 1 foto, tanpa thumbnail).
- **Kotak beli lengket** (sticky) di desktop: harga, pemilih varian (disembunyikan bila 1 varian), jumlah, tombol Beli Sekarang + Simpan ke Wishlist. Di mobile: bar bawah tetap berisi harga + tombol Beli.
- Ganti "Tersedia (25 unit)" dengan status ketersediaan (Tersedia / Stok terbatas / Habis).
- **Ketersediaan per showroom** dari data stok cabang: "Tersedia di Senayan City, PIK Avenue · Habis di Bali". Ini memperlihatkan integrasi TPS multi-cabang.
- Spesifikasi sebagai tabel (dari 1.5); deskripsi dari 1.5.
- Ulasan: ringkasan rating hanya bila ada ulasan; form ulasan hanya untuk pelanggan yang login.
- Bagian "Produk terkait" (kategori sama, 4 produk).
- Breadcrumb: Beranda / Kategori / Produk.

## 2.5 Checkout & setelahnya

- **Langkah jelas:** 1 Pengiriman (pilih Kirim / Ambil di Showroom) → 2 Pembayaran → 3 Konfirmasi. Indikator langkah di atas.
- Ringkasan pesanan di kanan (desktop) / di atas (mobile): foto, nama, varian, jumlah, subtotal, ongkir, total.
- Metode pembayaran ditulis jujur: **"Pembayaran Simulasi (Demo)"** dengan keterangan satu baris. Hapus klaim QRIS/VA/E-Wallet di halaman produk bila memang belum ada.
- Validasi form inline (pesan di bawah field, bukan hanya toast). Format nomor HP Indonesia.
- **Halaman sukses:** nomor invoice, ringkasan, langkah berikutnya. Untuk pickup: **kode pickup besar + QR code** (paket `qrcode.react`) dan alamat + jam showroom. Tombol "Lihat Pesanan" dan "Unduh Invoice".
- **Lacak pesanan / Pesanan saya:** timeline vertikal dengan ikon per status (dari `orderStatus.js`), tanggal-jam WIB, nomor resi bisa disalin.

## 2.6 Bantuan & kebijakan

- Pastikan `/help?info=tentang-kami|syarat-ketentuan|kebijakan-retur|privasi` benar-benar berisi teks: ringkas, faktual, sesuai fitur yang ada (retur 7 hari lewat halaman Retur, garansi 12 bulan, pickup di 5 cabang).
- Halaman Bantuan: kartu "Cek masalah gear" (Troubleshooter), FAQ, artikel, form tiket.

## 2.7 Login & registrasi (tetap demo)

- Panel login demo dibiarkan, tapi dirapikan:
  - jadi akordeon "Akun demo" (tertutup default),
  - akun dikelompokkan: Pelanggan · Staf Toko · Gudang · Finance · Manager · Owner (EIS) · Super Admin,
  - email baru `@focalpoint.pro`.
- Validasi inline, tombol tampilkan/sembunyikan password, pesan error yang jelas ("Email atau password salah").

## 2.8 Detail visual publik

- **Kontras oranye:** tambahkan token `accent-strong` (sekitar `#C2410C`, kontras ≥ 4,5:1 dengan putih) di `theme.css` + `tailwind.config.js`. Pakai untuk teks oranye kecil (harga promo, link, badge diskon); `accent` lama tetap untuk tombol besar dan elemen dekoratif.
- Ganti hex mentah di halaman publik (`#0F1B2D` → `ink`, `#E8622C` → `accent`, `#3A4A63` → `ink-secondary`, dst.).
- Teks minimal 12 px (kecuali label mikro yang memang dekoratif).
- Gambar non-hero: `loading="lazy"`. Hero: `fetchpriority="high"` + ukuran eksplisit.
- Status hover/focus konsisten: `focus-visible:ring-2 ring-accent ring-offset-2` pada semua elemen interaktif.

### Checklist Tahap 2

- [ ] Dari tengah katalog klik produk → halaman detail terbuka dari atas.
- [ ] Judul tab berubah sesuai halaman (beranda, katalog, detail produk, checkout, internal).
- [ ] Ketik "fx3" di header → saran muncul; navigasi keyboard berfungsi.
- [ ] Katalog: 24 produk per halaman, URL menyimpan filter/urutan/halaman, chip filter bisa dihapus.
- [ ] Detail produk: kotak beli sticky, ketersediaan per showroom, spesifikasi tabel, produk terkait.
- [ ] Checkout: 3 langkah, validasi inline, halaman sukses dengan QR untuk pickup.
- [ ] Lacak pesanan menampilkan timeline WIB.
- [ ] Halaman kebijakan berisi teks.
- [ ] Mobile 375 px: filter drawer, bar beli bawah, pencarian layar penuh.
- [ ] Tidak ada warning `fetchPriority`/future flag di console.
- [ ] Lighthouse aksesibilitas beranda & detail produk ≥ 90.

### Master Prompt — Tahap 2

```
Kamu adalah senior UI/UX designer e-commerce sekaligus senior frontend engineer (React 18 + Vite + Tailwind) dengan pengalaman lebih dari 10 tahun merancang toko online kamera/elektronik. Kamu peduli pada detail yang membuat situs terasa "jadi": navigasi yang tidak membingungkan, pencarian yang cepat, halaman produk yang informatif, checkout yang tenang, aksesibilitas, dan copy yang jujur. Kamu membaca kode dulu, mengubah seperlunya, dan menguji di desktop & mobile.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi. Toko perlengkapan kamera sinema. Gaya visual (Inter Tight + Plus Jakarta Sans, navy/oranye, token theme.css) sudah final dan dipertahankan. Tahap 1 pemolesan (data & fitur) sudah selesai.

TUGAS TAHAP 2: Kerjakan bagian "TAHAP 2 — UI/UX Sisi Publik" (2.1 sampai 2.8) di PEMOLESAN_FITUR_UIUX.md, lalu checklist Tahap 2. Referensi pola: focusnusantara.com (tiru pola, bukan gaya visual).

BATASAN:
1. Jangan mengganti font/palet/token; boleh menambah token accent-strong (2.8).
2. Pakai komponen yang ada (ProductCard, ProductImage, Button, Modal, Drawer, Skeleton, EmptyState, toast). Komponen baru hanya bila perlu, letakkan di components/.
3. Perubahan API harus kompatibel dengan pemanggil lama.
4. Copy Bahasa Indonesia, ringkas, tanpa klaim yang tidak dijalankan sistem. Metode bayar ditulis "Pembayaran Simulasi (Demo)".
5. Aksesibilitas: label form, focus-visible, navigasi keyboard untuk combobox/menu/drawer, kontras AA.
6. Keamanan di luar cakupan (demo), tapi jangan membuat celah baru.
7. Uji di 1440×900 dan 375×812. `npm run build` harus lolos.

URUTAN KERJA:
1. 2.1 navigasi dasar → 2.8 token & kontras (supaya halaman berikutnya langsung memakai token).
2. 2.2 pencarian → 2.3 katalog → 2.4 detail produk → 2.5 checkout & lacak → 2.6 bantuan → 2.7 login.
3. Jalankan checklist Tahap 2 (termasuk Lighthouse), perbaiki yang gagal.
4. Laporkan: file dibuat/diubah, screenshot/uraian sebelum-sesudah tiap halaman (desktop & mobile), skor Lighthouse, hasil checklist, hal yang belum selesai.
```

---

# TAHAP 3 — UI/UX Internal, Performa & Naskah Demo

## 3.1 Seragamkan halaman internal yang belum dirombak

Perombakan Tahap 3 sebelumnya menyentuh Katalog, DSS, Supplier, Bundling, PO, Audit Log, dan Shift. Terapkan aturan yang sama (`PageHeader`, `DataTable` + paginasi 25, `RowActions`, `Drawer`, pill hanya untuk status, satu tombol utama) ke halaman berikut:

| Modul | Halaman |
|---|---|
| Finance | Laporan Laba Rugi (`finance/Dashboard.jsx`), Pencairan Dana Retur, Buku Besar Transaksi, `FinanceReports.jsx` |
| Gudang | Kartu Stok (`Inventory.jsx`), Transfer Stok, Pengiriman & Resi, Penerimaan Retur, Log Mutasi Stok |
| Toko | Cek Stok, Serah-Terima Click & Collect, Verifikasi Retur, Tiket Bantuan |
| Lain | Notifikasi (`Inbox.jsx`), Portal SOP, Manajemen Staf |

**Kasir POS** diperlakukan khusus. Tata letaknya dua kolom:
- kiri: pencarian + grid produk ringkas,
- kanan: keranjang lengket dengan total besar dan tombol Bayar.

Shortcut keyboard: `/` untuk cari, `Enter` untuk tambah produk pertama hasil pencarian. Jangan memakai `DataTable` di POS.

## 3.2 Konsistensi visual internal

- **Waktu WIB di mana-mana.** `src/utils/format.js`: `formatDateTime(iso)` → "1 Des 2026, 23.07 WIB". `formatRelative(iso)` → "5 menit lalu" (tooltip berisi waktu lengkap). Backend yang menyimpan UTC naif → anggap UTC lalu konversi ke `Asia/Jakarta` di frontend.
- **Ukuran teks:** sapu 284 pemakaian `text-[9px]/[10px]/[11px]`. Teks isi minimal 12 px; 11 px hanya untuk header kolom tabel & label mikro uppercase.
- **Hex mentah → token** (sisa dari 791 pemakaian). Hasil `grep -rhoE "#(0F1B2D|E8622C|3A4A63)" src | wc -l` harus mendekati 0 (kecuali file cetak PDF/print).
- **Angka:** format Rupiah konsisten (`formatRupiah`), rata kanan, `tabular-nums`. Persentase 1 desimal.
- **State standar** di setiap halaman: skeleton saat memuat, `EmptyState` dengan aksi yang relevan, pesan error + "Coba lagi".
- **Tombol aksi:** status loading saat memproses; aksi yang tidak bisa dibatalkan memakai `ConfirmDialog`; toast sukses singkat.
- **Tabel lebar di layar kecil:** scroll horizontal dengan kolom pertama sticky.
- **Fokus & keyboard:** Esc menutup Modal/Drawer, fokus kembali ke pemicu; `focus-visible` ring konsisten.

## 3.3 Beranda kerja per role

Saat login, setiap role mendarat di halaman yang langsung berguna. Halaman pertama itu memuat **kartu "Perlu tindakan"** (maksimal 4, masing-masing angka + tautan) di atas kontennya:

| Role | Halaman pertama | Kartu "Perlu tindakan" |
|---|---|---|
| Staf toko | Kasir POS | Pickup menunggu, klaim retur baru, tiket bantuan terbuka |
| Gudang | Kartu Stok | Stok menipis, pesanan perlu dipacking, retur menunggu diterima, PO siap diterima |
| Finance | Laporan Laba Rugi | PO menunggu bayar, refund menunggu |
| Manager | Dashboard MIS | PO menunggu persetujuan, SKU prioritas restock (DSS) |
| Owner | Ringkasan Eksekutif | (sudah ada panel "Butuh Perhatian") |

Data dari endpoint yang sudah ada. Bila perlu satu endpoint ringkasan per role (`GET /api/<modul>/summary`), buat yang ringan (hanya COUNT).

## 3.4 Cetak dokumen

- Template cetak invoice & PO (`printInvoice.js`, `printPurchaseOrder.js`, `documents.py`):
  - brand Focalpoint.pro, alamat cabang dari data,
  - nomor halaman,
  - tanpa warna latar besar (hemat tinta),
  - tabel item rapi,
  - total di kanan.
- Uji cetak ke PDF dari browser.

## 3.5 Performa

- **Code-splitting:** `React.lazy` + `Suspense` per route. Minimal semua halaman internal (`pages/admin`, `manager`, `finance`, `warehouse`, `store`, `dss`, `MIS`, `executive`) jadi chunk terpisah. Fallback memakai skeleton halaman.
- `vite.config.js`: `build.rollupOptions.output.manualChunks` untuk `recharts` dan `react-dom`/`react-router-dom` (vendor).
- **Target:** chunk awal untuk pengunjung publik < 400 KB (sebelum gzip). Warning ukuran chunk Vite hilang.
- **Gambar statis:** konversi `public/cities/*.png` (±1 MB per file), gambar hero, dan aset besar lain ke WebP (target < 200 KB per file). Sediakan `srcset` 2 ukuran untuk hero.
- **Font:** muat hanya ketebalan yang dipakai (cek `index.html`/CSS). Tambah `preconnect` ke Google Fonts dan `font-display: swap`.
- **API:** halaman internal yang memuat seluruh data sekaligus (cek Kartu Stok, Log Mutasi, Transaksi) diganti paginasi server.

## 3.6 Naskah demo untuk sidang

Buat `DEMO_SKENARIO.md` di root proyek (bukan kode):

1. **Persiapan (5 menit sebelum demo):**
   - XAMPP MySQL,
   - `python run.py`, `npm run dev`,
   - Refresh Data di EIS,
   - akun demo yang dipakai.
2. **Alur demo per subsistem** (±1–2 menit masing-masing). Setiap langkah: akun, halaman, klik apa, apa yang ditunjukkan, dan **kalimat penjelas MSI** (mengapa ini termasuk TPS/OAS/…).
   - **TPS:** pelanggan membeli produk (pickup) → stok turun & log mutasi → staf toko menyerahkan barang dengan kode pickup.
   - **OAS:** check-in staf, notifikasi, audit log.
   - **KMS:** artikel bantuan publik + SOP dengan konfirmasi baca & matriks kepatuhan.
   - **ES:** Troubleshooter dari sisi pelanggan; tunjukkan rule yang menyala.
   - **MIS:** laporan penjualan & laba kotor per cabang/kanal.
   - **DSS:** bobot AHP + CR, ranking TOPSIS, buat draft PO; buka "Lihat Perhitungan".
   - **EIS:** scorecard vs target, drill-down ke cabang underperform, alert → tindak lanjut, ubah target.
3. **Benang merah integrasi:** satu transaksi diikuti dari TPS → stok → MIS → EIS (angka yang sama di tiap modul).
4. **Pertanyaan penguji yang mungkin + jawaban singkat**, misalnya:
   - asal bobot AHP,
   - mengapa EIS punya database sendiri,
   - beda MIS vs EIS,
   - kenapa ES hanya satu,
   - data mana yang sintetis.
5. **Rencana cadangan:** bila API mati, bila data kosong (perintah `init_eis_db.py --demo-history`, script backfill).

Setiap langkah di naskah **diuji langsung** di aplikasi; tulis hasil yang benar-benar muncul.

### Checklist Tahap 3

- [ ] Semua halaman di tabel 3.1 memakai `PageHeader` + `DataTable` (kecuali POS), paginasi, dan state standar.
- [ ] POS: dua kolom, keranjang sticky, shortcut `/` berfungsi.
- [ ] Semua waktu internal tampil WIB.
- [ ] `grep` teks 9–10 px di halaman internal ≈ 0; hex mentah ≈ 0 di luar file cetak.
- [ ] Setiap role mendarat di halaman pertamanya dengan kartu "Perlu tindakan" yang angkanya benar.
- [ ] Invoice & PO tercetak rapi ber-brand Focalpoint.pro.
- [ ] `npm run build`: tidak ada warning ukuran chunk; chunk awal publik < 400 KB.
- [ ] Gambar statis besar sudah WebP < 200 KB.
- [ ] `DEMO_SKENARIO.md` ada, dan seluruh alurnya sudah dicoba ujung ke ujung tanpa error.
- [ ] Regresi: checklist Tahap 1 & 2 masih lolos.

### Master Prompt — Tahap 3

```
Kamu adalah senior UI/UX designer untuk dashboard operasional & aplikasi back-office ritel sekaligus senior full-stack engineer (Flask + React/Vite/Tailwind) dengan pengalaman lebih dari 10 tahun. Kamu ahli membuat sistem internal yang tenang dan efisien: tabel padat tapi mudah dipindai, satu aksi utama per layar, status yang jelas, waktu lokal yang benar, dan performa yang ringan. Kamu juga berpengalaman menyiapkan demo produk untuk presentasi akademik/bisnis. Kamu membaca kode dulu, mengubah seperlunya, dan memverifikasi setiap perubahan.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi dengan 7 subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS). Komponen bersama DataTable, RowActions, PageHeader, Drawer sudah ada dari perombakan sebelumnya. Tahap 1 (data & fitur) dan Tahap 2 (UI/UX publik) pemolesan sudah selesai.

TUGAS TAHAP 3: Kerjakan bagian "TAHAP 3 — UI/UX Internal, Performa & Naskah Demo" (3.1 sampai 3.6) di PEMOLESAN_FITUR_UIUX.md, lalu checklist Tahap 3.

BATASAN:
1. Jangan mengganti font/palet/token; pakai komponen bersama yang sudah ada sebelum membuat yang baru.
2. Jangan mengubah logika bisnis/perhitungan (AHP-TOPSIS, KPI EIS, guardrail, alur PO/retur). Yang berubah: tampilan, struktur informasi, format, performa.
3. Jangan mengubah skema focalpoint_eis; jangan menjalankan init_overtone_db.py.
4. Keamanan di luar cakupan (demo), tapi jangan membuat celah baru.
5. Code-splitting tidak boleh merusak route mana pun: setelah selesai, buka setiap menu di sidebar setiap role.
6. Naskah demo (3.6) harus ditulis dari hasil yang BENAR-BENAR muncul saat kamu mencobanya, bukan perkiraan.

URUTAN KERJA:
1. 3.2 util format & token (dipakai semua halaman) → 3.1 halaman per modul (Finance → Gudang → Toko → lain-lain → POS).
2. 3.3 beranda kerja per role → 3.4 cetak dokumen.
3. 3.5 performa; catat ukuran bundle sebelum & sesudah.
4. 3.6 DEMO_SKENARIO.md: jalankan seluruh alur ujung ke ujung, lalu tulis.
5. Jalankan checklist Tahap 3 + regresi Tahap 1 & 2, perbaiki yang gagal.
6. Laporkan: file dibuat/diubah, ukuran bundle & gambar sebelum/sesudah, daftar halaman yang diseragamkan, hasil checklist, hal yang belum selesai.
```

---

## Di luar cakupan (catatan untuk masa depan)

- **Keamanan** (lacak pesanan, endpoint tanpa login, HPP di API publik, ongkir dari klien, dsb.). Sengaja tidak dikerjakan karena proyek ini hanya untuk demo. Catat di README sebagai "Batasan & pekerjaan lanjutan".
- **Keranjang belanja multi-produk.** Butuh tabel item pesanan baru dan perubahan alur order/stok/laporan. Terlalu besar untuk tahap pemolesan.
- **Pembayaran nyata** (payment gateway) dan **notifikasi WhatsApp/email nyata.**
