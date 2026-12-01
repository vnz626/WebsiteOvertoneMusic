# Arahan Perombakan: Pangkas Fitur, Beranda, Footer & Kepadatan Halaman Internal

> Proyek: **Focalpoint.pro / Ticksy V4** · Mata kuliah: Manajemen Sistem Informasi
> Prasyarat: `EIS_TAHAP2_ARAHAN.md` sudah selesai (EIS + sidebar per subsistem).
> Gaya visual (font Inter Tight + Plus Jakarta Sans, palet navy/oranye, token `theme.css`) **tetap**. Yang dirombak adalah **isi, struktur, dan jumlah fitur**.

---

## 0. Ringkasan

| Tahap | Isi | Bagian | Dampak |
|---|---|---|---|
| **Tahap 1** | Pangkas fitur overengineered + hapus kode mati | 1 | Lebih sedikit kode untuk dijelaskan & dirawat; tiap subsistem tetap punya ≥ 1 fitur inti |
| **Tahap 2** | Sisi publik: beranda, header, footer, kartu produk + bersih-bersih konten & data demo | 2, 3, 5 | Produk terlihat di layar pertama; konten jujur dari data nyata; tanpa nama orang sungguhan & sisa brand lama |
| **Tahap 3** | Sisi internal: kepadatan halaman + dokumentasi | 4, 7 | Tabel datar + paginasi; halaman Katalog 20.285 px → ±1 layar; README siap presentasi |

Kerjakan **berurutan**. Setiap tahap punya checklist dan master prompt sendiri; jalankan tahap berikutnya hanya setelah checklist tahap sebelumnya lolos. Nomor bagian (1.x, 2.x, …) tetap dipakai sebagai rujukan silang.

### Prinsip

1. **Setiap subsistem tetap punya minimal satu fitur inti yang solid.** Fitur kedua atau ketiga yang setengah jadi lebih baik dihapus.
2. **Hanya tampilkan yang benar dan bisa dibuktikan.** Harga, stok, alamat, jam buka, dan kebijakan. Tidak ada klaim teknis yang tidak dijalankan sistem.
3. **Produk dulu, kata-kata belakangan.** Referensi: focusnusantara.com (header pencarian, banner promo pendek, strip keunggulan satu baris, kategori bergambar, deretan produk).
4. **Data dulu, dekorasi belakangan.** Di halaman internal: tabel datar, satu tombol utama per halaman, pill hanya untuk status.

### Larangan (berlaku di semua tahap)

- **Jangan** menjalankan `init_overtone_db.py` (menghapus semua tabel).
- **Jangan** `DROP TABLE` atau menghapus data. Fitur yang dipangkas cukup dilepas dari UI, route, dan API. Tabelnya dibiarkan, karena tetap muncul di ERD/README.
- **Jangan** mengubah skema `focalpoint_eis` dan perilaku halaman EIS.
- **Jangan** mengganti font, palet, atau token desain.
- Setiap perubahan data demo lewat **script migrasi idempoten** (bukan reset).

---

---

# TAHAP 1 — Pangkas Fitur & Bersihkan Kode

## 1. Pangkas Fitur & Kode Mati

### 1.1 Keputusan per subsistem

| Subsistem | Fitur inti (DIPERTAHANKAN) | Dipangkas / disederhanakan |
|---|---|---|
| **TPS** | Katalog & detail produk, checkout, pesanan saya, lacak pesanan, retur pelanggan, POS, Click & Collect, gudang (stok, transfer, PO, pengiriman, retur, log), bundling | **Rig Builder dihapus.** Wishlist **diperbaiki** (1.3). Simulator Clearance **digabung** ke Master Katalog (1.6). Approval produk: lihat 1.8 |
| **OAS** | Manajemen staf & hak akses, absensi shift (clock-in/out), pusat notifikasi + outbox, audit log | **Live chat + Floating Concierge dihapus**, diganti tiket bantuan sederhana (1.4). **Mode shift dihapus** (1.5). Halaman "Ringkasan Sistem" admin dihapus (1.8) |
| **KMS** | Artikel bantuan publik, SOP internal + konfirmasi baca + matriks kepatuhan | Tab "Basis Aturan Pakar" **dipindah** ke halaman ES sendiri (1.7). `QuickSopWidget` dihapus |
| **MIS** | Dashboard MIS (manajer) + Laporan Laba Rugi (finance) | Hapus angka hardcode (1.9). Simulator Clearance keluar dari MIS |
| **DSS** | Smart Restock AHP-TOPSIS + buat draft PO | **Disederhanakan** di Tahap 3 (4.4). Route duplikat `/warehouse/dss` dihapus. Badge "ES: Reliable" dihapus |
| **ES** | **Gear Troubleshooter** (pelanggan) + kelola rule-nya | **Diagnosa Garansi RMA dihapus** (1.2) |
| **EIS** | 4 halaman EIS | Tidak berubah (kecuali aturan alert dipindah ke tab, 4.7) |

### 1.2 ES: hapus Diagnosa Garansi RMA

Alasan: dua sistem pakar dengan dua basis rule membingungkan saat presentasi. Troubleshooter berdiri sendiri, mudah didemokan, dan sudah terhubung ke KMS & retur.

- Frontend:
  - hapus `components/es/EsRmaDiagnosticModal.jsx` beserta pemakaiannya di `pages/store/StoreReturns.jsx` dan `pages/warehouse/WarehouseReturns.jsx`.
  - Verifikasi retur di toko diganti **checklist manual**: unit lengkap, segel/nomor seri cocok, kerusakan sesuai keluhan, masih masa garansi (dihitung otomatis dari tanggal order). Plus catatan teknisi. Tombol: Setujui / Tolak.
  - Bila klaim punya `es_session_code` dari Troubleshooter pelanggan, tampilkan ringkasan diagnosisnya **read-only** (tetap memperlihatkan integrasi ES → TPS).
- Backend:
  - hapus endpoint `GET /api/es/rma/context/<id>` dan `POST /api/es/diagnose-rma` beserta helper `_rma_auto_facts`, `_rma_policy`.
  - Rule domain RMA **dinonaktifkan** (`is_active = 0` lewat script), bukan dihapus.
  - Hilangkan opsi domain RMA dari form kelola rule.
- MIS Dashboard: panel ES hanya menghitung sesi Troubleshooter.
- README: bagian ES hanya Troubleshooter.

### 1.3 TPS: perbaiki Wishlist (bukan hapus)

Saat ini tombol "Simpan ke Wishlist" selalu gagal: `POST /users/saved-events` tidak ada.
- Backend: endpoint baru di `api/products.py` atau file baru `api/wishlist.py`, prefix `/api/wishlist`, `@roles_required(ROLE_USER)`:
  - `GET /` → daftar produk (`product_to_dict` ringkas),
  - `POST /` body `{product_id}`,
  - `DELETE /<product_id>`.
  - Tabel `tps__wishlists` (sudah ada).
- Frontend: `ProductDetail.jsx`, `Wishlist.jsx`, dan menu akun memakai endpoint baru. Route `/wishlist`; `/saved-events` dihapus.
- Setelah itu hapus `api/saved_tiers.py` dan registrasinya.

### 1.4 OAS: ganti live chat dengan tiket bantuan sederhana

Yang dihapus:
- `components/support/FloatingConciergeWidget.jsx` (+ `concierge_avatar.jpg` 788 KB),
- `pages/store/SupportHelpdesk.jsx`,
- route `/store/support`, `/store/helpdesk`, `/store/live-chat`,
- `api/support.py` beserta registrasinya.

Termasuk endpoint yang sekarang terbuka tanpa login dan error 500 (`/support/chat/<id>`, `/support/upload`, `/support/quick-tracker`, `/support/my-recent-orders`).

Penggantinya:
- **Halaman `/help`** (sudah ada, `Knowledge.jsx`) mendapat bagian bawah **"Masih butuh bantuan?"**:
  - tombol WhatsApp per cabang (link `https://wa.me/...`),
  - form tiket: nama, email/WhatsApp, nomor invoice (opsional), pesan.
  - Kirim ke `POST /api/kms/support` yang sudah ada. Perluas agar menerima `name`, `contact`, `invoice_code` (disimpan di awal isi pesan; **tanpa** ubah skema). Tambahkan validasi panjang pesan dan rate limit sederhana per IP.
- **Halaman staf "Tiket Bantuan"** (OAS), path `/store/tickets`: tabel tiket (nomor, subjek, kontak, status, tanggal) + detail di drawer + ubah status (open → in_progress → resolved). Balasan dilakukan lewat WhatsApp/email di luar sistem; staf cukup mencatat catatan internal. Endpoint `GET/PATCH /api/store/tickets` (`@roles_required` staf toko, manager, super_admin).
- Troubleshooter: tombol "Hubungi staf" yang dulu membuka widget → arahkan ke `/help#bantuan`.

### 1.5 OAS: absensi tanpa mode shift

- Hapus pilihan mode **Kasir Offline / Online CS** dan menu yang berubah-ubah berdasarkan mode. Menu staf toko selalu sama: POS, Click & Collect, Cek Stok, Verifikasi Retur, Tiket Bantuan, SOP, Notifikasi.
- `StaffAttendanceGate` tidak lagi memblokir seluruh layar. Ganti dengan banner di atas konten: "Anda belum check-in hari ini" + tombol **Check-in** (pilih cabang).
- Header: tampilkan cabang + jam check-in + tombol Check-out.
- Backend: `/store/shift/switch-mode` dihapus; kolom `shift_mode` diisi default `offline_store`.
- Tambahkan **auto clock-out**: shift aktif yang lewat 14 jam ditutup otomatis saat staf yang sama check-in berikutnya. Durasi dibatasi 14 jam, dengan catatan "ditutup otomatis".

### 1.6 Simulator Clearance → digabung ke Master Katalog

Alasan: tumpang tindih dengan DSS (simulasi), MIS (laporan), dan EIS (KPI deadstock); dan memuat metrik karangan (`× 1.18`).
- Hapus `pages/clearance/DeadstockClearanceSimulator.jsx`, route `/manager/clearance` dan `/finance/clearance`, serta item menu.
- **Pertahankan** API `api/clearance.py` yang menerapkan/membatalkan harga clearance + guardrail HPP.
- Master Katalog mendapat:
  - filter **Umur stok** (Semua / Slow-moving / Deadstock) + kolom "Umur stok" (badge bucket),
  - aksi baris **"Atur harga clearance"** → modal: harga normal, HPP, slider diskon, harga promo, margin per unit, peringatan bila margin < batas minimum. Tombol Terapkan / Batalkan clearance.
- README: clearance kini fitur harga di TPS; deadstock dipantau di EIS (KPI `DEADSTOCK_VALUE`).

### 1.7 ES & KMS: pisahkan halaman

- Ekstrak tab "Basis Aturan Pakar" dari `pages/admin/KmsManager.jsx` ke `pages/admin/EsRuleManager.jsx`, route `/admin/es-rules`. Menu sidebar grup **ES** menunjuk ke sini.
- `KmsManager.jsx` hanya berisi: Artikel · Kategori · Kepatuhan SOP.

### 1.8 Halaman yatim & duplikat

| Item | Tindakan |
|---|---|
| `/admin/dashboard` (Ringkasan Sistem, 6 angka duplikat MIS) | Hapus halaman & route. `homeForRole("super_admin")` → `/admin/users` |
| `/admin/products`, `/admin/events` (ProductApproval, tidak ada di menu) | Cek `ManagerCatalog`: bila produk baru langsung `published`, **hapus** halaman & route. Bila produk baru `pending`, tambahkan ke menu Manager (grup TPS) |
| `/store` (StoreDashboard), `/warehouse` & `/dashboard/warehouse` (WarehouseDashboard) — tidak ada di menu | Hapus halaman. Redirect `/store` → `/store/pos`, `/warehouse` → `/warehouse/inventory` |
| `/warehouse/dss` | Hapus (DSS milik Manager). Warehouse mengajukan PO lewat `/warehouse/po` |
| `/manager/mis` (duplikat `/admin/mis`), `/finance/laporan`, `/finance/pnl` (duplikat `/finance/dashboard`) | Jadikan `<Navigate replace>` ke path utama |
| Route lama sistem tiket: `/events`, `/events/:id`, `/tickets`, `/saved-events`, `/catalog`, `/offline-store`, `/rig-advisor`, `/advisor` | Hapus. Pertahankan `/products`, `/products/:id`, `/orders`, `/wishlist`, `/offline-stores` |
| Fallback `.catch(() => api.get("/events..."))` di Home, Catalog, ProductDetail, Checkout | Hapus. Hapus juga `events_bp` di `api/products.py` |

### 1.9 MIS: hapus angka karangan

Di `pages/MIS/Dashboard.jsx`:
- badge `+14.5%` (±baris 156) → hitung dari data periode sebelumnya, atau hapus badge.
- kalimat "Kasir Offline Store mendominasi 42.5%" (±baris 295) → hasilkan dari `channel_breakdown` (kanal dengan persentase terbesar), atau hapus.
- data cadangan `channelBreakdown` (±baris 86) → `[]` + empty state.
- label grafik "Margin Bersih" → "Laba Kotor".

### 1.10 Kode mati (hapus)

```
frontend/src/components/home/HeroCarousel.jsx
frontend/src/components/home/BrandTicker.jsx          (dihapus di Tahap 2)
frontend/src/components/home/Editorial.jsx            (dihapus di Tahap 2)
frontend/src/components/layout/CitySelector.jsx
frontend/src/utils/useMeta.js
frontend/src/components/layout/Sidebar.jsx
frontend/src/components/layout/ThemeToggle.jsx
frontend/src/components/kms/QuickSopWidget.jsx
frontend/src/pages/store/StoreCatalog.jsx             (diimpor App.jsx tapi tidak dirender)
frontend/src/pages/manager/ManagerShifts.jsx          (diimpor App.jsx tapi tidak dirender)
frontend/src/pages/manager/CommissionSettings.jsx
frontend/src/pages/manager/ProductAnalytics.jsx       (stub 89 byte)
frontend/src/pages/customer/RigBuilder.jsx            (+ backend/app/api/rig_builder.py & registrasinya)
```
Sebelum menghapus, pastikan tidak ada import tersisa (`grep -r "NamaKomponen" src`). Lalu `npm run build` harus lolos.

### Checklist Tahap 1

#### Build & regresi
- [ ] `npm run build` lolos tanpa error; tidak ada import ke file yang dihapus.
- [ ] `python run.py` jalan; tidak ada blueprint yang hilang selain yang sengaja dihapus.
- [ ] Alur utama masih berjalan: cari → detail → checkout → pesanan saya → lacak; POS; Click & Collect; PO (ajukan → setujui → bayar → terima); retur (ajukan → verifikasi checklist → terima gudang → refund); Troubleshooter; SOP + konfirmasi baca; MIS; DSS → draft PO; EIS.

#### Setiap subsistem masih punya fitur inti
- [ ] **TPS:** checkout, POS, gudang. **OAS:** staf, shift, notifikasi, audit log, tiket bantuan. **KMS:** artikel publik + SOP. **MIS:** dashboard + laba rugi. **DSS:** AHP-TOPSIS. **ES:** Troubleshooter + kelola rule. **EIS:** 4 halaman.
- [ ] Sidebar tiap role: tidak ada link mati (404) dan tidak ada grup kosong.

- [ ] Wishlist: simpan & hapus berhasil dari halaman produk dan halaman Wishlist.
- [ ] Form tiket di `/help` terkirim; tiket muncul di halaman Tiket Bantuan staf dan statusnya bisa diubah.
- [ ] Endpoint `/api/support/*`, `/api/rig/*`, `/api/es/diagnose-rma` mengembalikan 404.
- [ ] Staf toko: menu tidak berubah-ubah; banner check-in tampil bila belum check-in.
- [ ] Master Katalog: filter umur stok + modal "Atur harga clearance" berfungsi; guardrail HPP menolak harga di bawah batas.
- [ ] MIS Dashboard: tidak ada lagi angka +14.5% / 42.5% hardcode.

### Master Prompt — Tahap 1

```
Kamu adalah senior full-stack web developer (Flask + SQLAlchemy + React/Vite/Tailwind) sekaligus senior UI/UX designer e-commerce dengan pengalaman lebih dari 10 tahun membangun toko online kamera/elektronik dan dashboard operasional ritel. Kamu terbiasa memangkas fitur yang overengineered, menulis copy yang jujur dan ringkas, dan merancang tabel admin yang padat informasi tanpa melelahkan mata. Kamu bekerja hati-hati: membaca kode dulu, mengubah seperlunya, dan memverifikasi setiap perubahan.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi. Toko perlengkapan kamera sinema dengan 7 subsistem: TPS, OAS, KMS, MIS, DSS, ES, EIS. Backend Flask (2 database MySQL: overtone_store & focalpoint_eis), frontend React 18 + Vite + Tailwind + Recharts. EIS Tahap 2 dan sidebar per subsistem sudah selesai.

BATASAN UMUM (semua tahap):
- Setiap subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS) HARUS tetap punya minimal satu fitur inti yang berfungsi.
- JANGAN menjalankan init_overtone_db.py. JANGAN DROP TABLE atau DELETE data.
- JANGAN mengubah skema focalpoint_eis atau perilaku halaman EIS.
- JANGAN mengganti font, palet warna, atau token desain di theme.css.
- Copy UI: Bahasa Indonesia, ringkas, tanpa klaim yang tidak dijalankan sistem (daftar frasa terlarang di bagian 2.6).
- Endpoint baru wajib punya @roles_required yang sesuai.
- Kerjakan HANYA cakupan tahap ini. Setelah selesai, `npm run build` harus lolos dan `python run.py` harus jalan.

TUGAS TAHAP 1: Kerjakan bagian 1 ("Pangkas Fitur & Kode Mati") di PEROMBAKAN_UX_FITUR.md, lalu checklist Tahap 1. Baca bagian Ringkasan, Prinsip, Larangan, dan bagian 1 seluruhnya sebelum menulis kode. Jangan mengerjakan beranda/footer (Tahap 2) maupun perombakan tabel internal (Tahap 3).

BATASAN KHUSUS TAHAP 1:
1. Fitur yang dipangkas cukup dilepas dari UI, route, dan API; tabelnya dibiarkan.
2. Sebelum menghapus file, pastikan tidak ada import tersisa (grep).
3. Halaman baru di tahap ini (Tiket Bantuan staf, EsRuleManager, modal clearance di Katalog) cukup memakai komponen yang sudah ada; rapikan tampilannya nanti di Tahap 3.
4. Endpoint publik form tiket wajib validasi input + rate limit sederhana per IP.
5. BrandTicker.jsx dan Editorial.jsx JANGAN dihapus dulu (dipakai beranda sampai Tahap 2).

URUTAN KERJA:
1. Audit singkat: baca file yang disebut bagian 1. Catat perbedaan dokumen vs kode (termasuk status produk baru di ManagerCatalog untuk keputusan 1.8).
2. Kerjakan 1.2 → 1.10 berurutan; build setelah setiap subbagian besar.
3. Perbarui internalNav.js (menu yang dihapus/ditambah).
4. Jalankan checklist Tahap 1, perbaiki yang gagal.
5. Laporkan (Bahasa Indonesia): file dihapus/dibuat/diubah, keputusan saat dokumen & kode berbeda, hasil checklist (centang/silang + alasan), hal yang belum selesai.
```

---

# TAHAP 2 — Sisi Publik: Beranda, Header, Footer & Konten

## 2. Beranda & Header

### 2.1 Masalah saat ini

| Bagian | Masalah |
|---|---|
| Hero (`components/hero/*`) | Tinggi 900 px = 1 layar penuh. Belum ada produk sebelum scroll |
| `BrandTicker` | Marquee kota kantor pusat merek (TOKYO, JP · IRVINE, USA). Tidak membantu belanja; data Aputure bertentangan dengan data supplier |
| "Rilisan & Gear Produksi Pilihan" | Hanya `products.slice(0, 8)`, bukan kurasi. Angka cadangan "91 Unit" di-hardcode |
| Kategori | Ikon generik + deskripsi jargon ("Dual Native ISO & Super35") |
| `Editorial` (852 px) | Klaim yang tidak dijalankan sistem: "cleanroom bebas debu mikro", "10-point sensor calibration", "aperture f/22", "packing kayu anti-statis", "Asuransi 100%". Ada 3 kartu bernomor, 3 badge, 2 CTA, teks miring di setiap kalimat |
| Paket Rig | Tidak pernah tampil (bug cek `d.status === "success"`) |
| Navbar | 7 menu + CTA "Lihat Katalog" (duplikat). Pencarian hanya di hero beranda; tidak ada di halaman lain |
| Mobile | Menu akun disembunyikan < 1024 px; drawer tanpa Profil/Wishlist/Notifikasi/Keluar |

### 2.2 Struktur baru beranda

Urutan dari atas ke bawah (gaya visual tetap):

| # | Section | Isi | Sumber data |
|---|---|---|---|
| 1 | **Hero ringkas** | Gambar "window to the set" dipertahankan, tinggi `min(560px, 62vh)` desktop, `420px` mobile. Isi: 1 judul Bahasa Indonesia (≤ 6 kata), 1 kalimat, kotak pencarian, chip kategori. Parallax mouse boleh dipertahankan | statis |
| 2 | **Strip keunggulan** | Satu baris, 4 item ikon + teks pendek, hanya yang benar: "Garansi resmi 12 bulan" · "Ambil di 5 showroom" · "Retur 7 hari" · "Lacak pesanan online". Mobile: scroll horizontal. **Menggantikan `Editorial` & `BrandTicker`** | statis (cocokkan dengan kebijakan nyata) |
| 3 | **Belanja per kategori** | 6 kartu: foto produk (gambar produk pertama kategori itu), nama kategori, "{n} produk". Tanpa deskripsi | `/api/products/meta` + hitung per kategori |
| 4 | **Promo Clearance** | Deretan produk dengan harga coret & persen diskon nyata. Sembunyikan section bila kosong | `/api/products?clearance=1&limit=8` |
| 5 | **Paket Rig** | 3 kartu bundling: foto, nama, isi paket (maks. 3 baris), harga normal coret, harga paket, "Hemat Rp…". CTA "Lihat isi paket" → modal detail. "Tersedia di showroom" bila checkout bundle belum didukung | `/api/store/bundles` (perbaiki bug) |
| 6 | **Terbaru** | Deretan 8 produk | `/api/products?sort=newest&limit=8` |
| 7 | **Terlaris** | Deretan 8 produk | `/api/products?sort=best_selling&limit=8` |
| 8 | **Kunjungi Showroom** | Kiri: 2 kalimat + tombol "Lihat lokasi". Kanan: daftar 5 cabang (nama, kota, jam buka) | data cabang |

Deretan produk (`ProductRail`): judul kiri + "Lihat semua →" kanan (link ke `/products` dengan filter yang sama). Grid 4 kolom desktop, scroll horizontal di mobile.

### 2.3 Kartu produk

- Tampilkan: foto, brand, nama (2 baris), harga (coret bila clearance), satu badge maksimal (Diskon -x% / Stok terbatas / Habis).
- **Hapus pill "Stok: 25"**. Pelanggan cukup melihat "Stok terbatas" bila ≤ 3, atau "Habis".
- Rating hanya bila `review_count > 0` (backend jangan lagi mengirim 5.0 untuk produk tanpa ulasan; kirim `null`).
- **Foto:** hapus fallback Unsplash (foto yang salah lebih merusak kepercayaan daripada tanpa foto). Bila `image_url` kosong atau gagal dimuat → placeholder netral berisi ikon kategori. Catat di README bahwa foto produk asli perlu diisi.

### 2.4 Backend pendukung (`api/products.py`)

Tambahkan query param ke `GET /api/products` tanpa merusak pemanggil lama:
- `limit` (1–100) dan `page` → respons tambah `total`, `page`, `pages`.
- `sort`: `newest` (default) · `price_asc` · `price_desc` · `best_selling` (Σ `quantity` order `payment_status='paid'`, subquery agregat).
- `clearance=1` → hanya produk yang punya varian `is_clearance_active`.
- Hitung rating & jumlah ulasan dengan **satu query agregat** (GROUP BY `product_id`), bukan query per produk.

### 2.5 Header (`components/hero/HeroNavbar.jsx`)

- Kiri: logo. Tengah: **kotak pencarian** di semua halaman publik (di beranda boleh tampil setelah hero terlewati). Kanan: Masuk / menu akun.
- Menu: **Kategori ▾** (6 kategori) · Showroom · Lacak Pesanan · Bantuan. Hapus "Beranda" (logo sudah ke beranda), "Rig Builder", "Troubleshooter" (masuk ke halaman Bantuan sebagai kartu "Cek masalah gear"), dan CTA "Lihat Katalog".
- **Mobile drawer:** tambahkan Profil, Pesanan Saya, Wishlist, Notifikasi, **Keluar** (bug saat ini: pengguna HP tidak bisa logout). Tambahkan focus trap & tutup saat pindah route.

### 2.6 Aturan copywriting (berlaku di seluruh halaman publik)

- **Satu bahasa: Indonesia.** Istilah teknis produk boleh (Full-Frame, gimbal), kalimat jangan campur ("Gear Produksi Pilihan" → "Produk Pilihan").
- Hanya tulis klaim yang benar dan dijalankan sistem. Kata/frasa yang **dihapus** dari UI: "cleanroom", "10-point", "anti-statis", "asuransi 100%", "distributor resmi …", "terverifikasi" (kecuali memang diverifikasi), "kurasi", "standar industri".
- Tanpa teks miring dekoratif, tanpa label UPPERCASE kecil di atas setiap judul.
- Judul ≤ 6 kata; deskripsi section ≤ 1 kalimat atau tidak ada.

## 3. Footer (`components/layout/Footer.jsx`)

Hapus:
- "Portal Ruang Kerja Staf (OAS)" (±baris 37). Staf masuk lewat `/internal/portal` yang di-bookmark; halaman login pelanggan tidak menautkannya.
- "SISTEM RITEL & INVENTARIS TERPADU (TPS · OAS · KMS · MIS · DSS)" (±baris 170). Arsitektur sistem tempatnya di README & slide, bukan di depan pelanggan.
- Paragraf "Distributor resmi Sony, RED, Canon…" dan badge "100% CINEMA GEAR ORISINAL…".

Struktur baru (4 kolom desktop, akordeon di mobile):

| Kolom | Isi |
|---|---|
| **Focalpoint.pro** | 1 kalimat deskripsi toko, ikon media sosial |
| **Lokasi Toko** | 5 cabang: nama + kota + jam buka (link ke `/offline-stores`) |
| **Layanan Pelanggan** | WhatsApp (nomor per cabang atau satu nomor pusat), email, Lacak Pesanan, Bantuan |
| **Informasi** | Tentang Kami, Syarat & Ketentuan, Kebijakan Retur & Garansi, Kebijakan Privasi |

Baris bawah: logo metode pembayaran (teks bila tidak ada aset) + © 2026 Focalpoint.pro.

Halaman Syarat & Ketentuan, Kebijakan Retur & Garansi, dan Privasi boleh berupa artikel KMS publik (kategori "Kebijakan"), sehingga tidak perlu halaman baru.

## 5. Konten & Data Demo

Buat `backend/scripts/cleanup_demo_content.py`: idempoten, bisa diulang, dengan flag `--dry-run` yang mencetak rencana perubahan. Script ini **hanya UPDATE**, tidak DELETE. Jalankan setelah backup phpMyAdmin.

| Target | Perubahan |
|---|---|
| Nama orang sungguhan di `tps__customers.name`, `tps__orders.buyer_name` (mis. Joko Anwar, Yandy Laurens, Angga Dwimas Sasongko, Timo Tjahjanto, Fajar Nugros) | Ganti dengan nama fiktif yang konsisten (pemetaan tetap di script). Cari juga di teks `tps__product_reviews` |
| Isi ulasan yang menyebut "Overtone" | Ganti "Overtone" → "Focalpoint" |
| `tps__store_branches.name` "Overtone Pro Cinema Store — …" | "Focalpoint.pro — Senayan City" dst. |
| Artikel KMS / SOP yang menyebut "Overtone Music Store", "musisi", "instrumen musik" | Ganti ke konteks kamera/sinema |
| Default `payment_method` "Swee Lee Pay" (model) & awalan invoice `SWL-` (`orders.py`) | "Focalpoint Pay (Simulasi)" dan awalan `FP-` untuk invoice **baru** (invoice lama tidak diubah) |
| Variant review yang tidak ada (mis. "Sony FX3 (Director Rig)") | Kosongkan `variant_name` ulasan bila tidak cocok dengan varian produk |

Teks UI yang di-hardcode:
- `grep -ri "overtone\|swee lee\|musisi\|instrumen musik" frontend/src backend/app` → ganti semua yang tampil ke pengguna.
- Sesuaikan juga `init_overtone_db.py` (data seed saja, **jangan dijalankan**) agar reset di masa depan konsisten.

### Checklist Tahap 2

#### Beranda, header, footer
- [ ] Desktop 1440×900: baris produk pertama terlihat tanpa scroll (atau maksimal 1 scroll pendek).
- [ ] Tidak ada lagi teks: cleanroom, 10-point, anti-statis, asuransi 100%, distributor resmi, TPS·OAS·KMS, Portal Ruang Kerja Staf.
- [ ] Paket Rig tampil; Promo Clearance tampil (atau tersembunyi bila kosong); Terbaru & Terlaris berbeda isinya.
- [ ] Pencarian ada di header semua halaman publik.
- [ ] Mobile 375 px: drawer punya Profil, Pesanan, Wishlist, Notifikasi, Keluar; logout berhasil.
- [ ] Produk tanpa foto menampilkan placeholder kategori, bukan foto acak.

#### Data demo
- [ ] `cleanup_demo_content.py --dry-run` menampilkan rencana; dijalankan 2× hasilnya sama.
- [ ] Pencarian nama sutradara asli di UI publik & internal tidak menemukan hasil.
- [ ] Tidak ada teks "Overtone"/"Swee Lee" yang tampil ke pengguna.

#### Regresi
- [ ] `npm run build` lolos; alur cari → detail → checkout → pesanan saya → lacak masih berjalan.

### Master Prompt — Tahap 2

```
Kamu adalah senior full-stack web developer (Flask + SQLAlchemy + React/Vite/Tailwind) sekaligus senior UI/UX designer e-commerce dengan pengalaman lebih dari 10 tahun membangun toko online kamera/elektronik dan dashboard operasional ritel. Kamu terbiasa memangkas fitur yang overengineered, menulis copy yang jujur dan ringkas, dan merancang tabel admin yang padat informasi tanpa melelahkan mata. Kamu bekerja hati-hati: membaca kode dulu, mengubah seperlunya, dan memverifikasi setiap perubahan.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi. Toko perlengkapan kamera sinema dengan 7 subsistem: TPS, OAS, KMS, MIS, DSS, ES, EIS. Backend Flask (2 database MySQL: overtone_store & focalpoint_eis), frontend React 18 + Vite + Tailwind + Recharts. EIS Tahap 2 dan sidebar per subsistem sudah selesai.

BATASAN UMUM (semua tahap):
- Setiap subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS) HARUS tetap punya minimal satu fitur inti yang berfungsi.
- JANGAN menjalankan init_overtone_db.py. JANGAN DROP TABLE atau DELETE data.
- JANGAN mengubah skema focalpoint_eis atau perilaku halaman EIS.
- JANGAN mengganti font, palet warna, atau token desain di theme.css.
- Copy UI: Bahasa Indonesia, ringkas, tanpa klaim yang tidak dijalankan sistem (daftar frasa terlarang di bagian 2.6).
- Endpoint baru wajib punya @roles_required yang sesuai.
- Kerjakan HANYA cakupan tahap ini. Setelah selesai, `npm run build` harus lolos dan `python run.py` harus jalan.

KONTEKS: Tahap 1 perombakan (pangkas fitur & kode mati) sudah selesai.

TUGAS TAHAP 2: Kerjakan bagian 2 (Beranda & Header), bagian 3 (Footer), dan bagian 5 (Konten & Data Demo) di PEROMBAKAN_UX_FITUR.md, lalu checklist Tahap 2. Baca Ringkasan, Prinsip, Larangan, dan bagian 2, 3, 5 seluruhnya sebelum menulis kode. Jangan mengerjakan halaman internal (Tahap 3).

BATASAN KHUSUS TAHAP 2:
1. Referensi pola: focusnusantara.com (header pencarian, banner pendek, strip keunggulan satu baris, kategori bergambar, deretan produk). Tiru POLA-nya, bukan gaya visualnya; gaya visual Focalpoint tetap.
2. Semua konten beranda berasal dari data nyata (API). Section yang datanya kosong disembunyikan, bukan diisi angka cadangan.
3. Perubahan GET /api/products harus kompatibel dengan pemanggil lama; daftar produk memakai agregat SQL (tanpa query per produk) dan paginasi.
4. Hapus fallback foto Unsplash; pakai placeholder kategori.
5. Script cleanup_demo_content.py hanya UPDATE, idempoten, punya --dry-run. Jalankan --dry-run dulu dan tampilkan rencananya sebelum menjalankan sungguhan.
6. Uji di viewport 1440×900 dan 375×812.

URUTAN KERJA:
1. Backend API produk (2.4) + perbaikan bug bundles.
2. Komponen beranda (Hero ringkas, TrustStrip, CategoryTiles, ProductRail, ShowroomStrip) dan kartu produk (2.3); hapus BrandTicker & Editorial.
3. Header + drawer mobile (2.5), lalu footer (bagian 3).
4. Sapu copy seluruh halaman publik sesuai 2.6.
5. Bagian 5: grep teks hardcode, lalu script cleanup (--dry-run → jalankan).
6. Jalankan checklist Tahap 2, perbaiki yang gagal.
7. Laporkan: file dibuat/diubah, screenshot atau uraian beranda baru (desktop & mobile), output --dry-run script, hasil checklist, hal yang belum selesai.
```

---

# TAHAP 3 — Sisi Internal: Kepadatan Halaman & Dokumentasi

## 4. Kepadatan Halaman Internal

### 4.1 Hasil ukur saat ini

| Halaman | Tinggi | Tombol | Pill | Masalah |
|---|---|---|---|---|
| Master Katalog | 20.285 px | 369 | 275 | 91 kartu produk, masing-masing punya header tabel sendiri + 3 tombol + CTA oranye "Tambah SKU Varian" |
| Smart Restock DSS | 13.554 px | 27 | 284 | 14 kolom; nama produk muncul 3× per baris; SKU terpecah 5 baris; jarak D⁺/D⁻ mentah; 96 checkbox |
| Simulator Clearance | 11.359 px | 105 | 96 | Menampilkan 92 SKU termasuk "FAST MOVING" (sudah digabung ke Katalog di Tahap 1) |
| Merek & Supplier | 3.260 px | 58 | — | Grid kartu untuk 27 merek |
| KMS Manager | 1.738 px | 64 | 54 | 4 modul dalam 1 halaman (sudah dipecah di Tahap 1) |

### 4.2 Aturan global halaman internal

1. **Header halaman:** judul polos (≤ 4 kata, mis. "Persetujuan PO", bukan "Otorisasi & Persetujuan Purchase Order (PO)") + maksimal 1 kalimat fungsional. Hapus subjudul bergaya pemasaran.
2. **Satu tombol utama** (oranye) per halaman, di kanan header. Aksi lain memakai `variant="secondary"` / `ghost`.
3. **Kartu KPI:** halaman input/CRUD (Katalog, Supplier, Bundling, Staf, PO) **tanpa** kartu KPI. Halaman laporan maksimal 4 kartu, tanpa teks keterangan di bawah angka ("Append-only records", "Value bagi filmmaker", "Sejak 00:00 UTC" dihapus).
4. **Pill/badge hanya untuk status** (Lunas, Disetujui, Deadstock, Aktif). Angka (stok, margin, jumlah) ditulis biasa, rata kanan, `tabular-nums`.
5. **Tabel:**
   - maksimal 7 kolom,
   - satu kolom utama berisi nama (tebal) + baris kedua kecil (SKU/brand),
   - paginasi 25 baris,
   - pencarian & filter di atas tabel,
   - aksi baris lewat menu **⋯** (kecuali 1 aksi paling sering),
   - detail lewat drawer/modal, bukan diperluas di tabel.
6. **Ukuran teks minimal 12 px.** Kurangi label UPPERCASE `tracking-wider` 10–11 px; pakai hanya untuk header kolom tabel.
7. **Default yang masuk akal:** filter awal menampilkan yang perlu ditindak, bukan semua data.

### 4.3 Komponen bersama (baru)

- `components/ui/DataTable.jsx`: props `columns`, `rows`, `loading`, `emptyState`, `page`, `pageSize`, `total`, `onPageChange`, `onRowClick`. Header sticky, zebra halus, rata kanan untuk kolom angka.
- `components/ui/RowActions.jsx`: tombol ⋯ + menu (aksesibel: `aria-haspopup`, navigasi panah, Esc).
- `components/ui/PageHeader.jsx`: judul, deskripsi opsional, slot aksi. `DashboardLayout` boleh dipakai ulang bila sudah setara.
- `components/ui/Drawer.jsx`: panel kanan untuk detail/edit.

### 4.4 Spesifikasi per halaman

**Master Katalog (`pages/manager/ManagerCatalog.jsx`)**
- Satu `DataTable` datar, 1 baris = 1 SKU varian. Kolom:
  1. Produk (nama + SKU · brand),
  2. Kategori,
  3. HPP,
  4. Harga jual,
  5. Margin,
  6. Stok,
  7. Umur stok (badge bucket).
- Filter: pencarian, brand, kategori, umur stok, status aktif. Paginasi 25.
- Klik baris → Drawer detail produk: info model, daftar varian, tombol Tambah Varian, Edit Model, Nonaktifkan.
- Aksi ⋯: Atur harga, Atur clearance (1.6), Nonaktifkan.
- Tombol utama header: **Tambah Produk**.
- Hapus kartu KPI (Valuasi COGS dll. sudah ada di EIS/MIS).

**Smart Restock DSS (`pages/dss/SmartRestockDSS.jsx`)**: satu halaman, tiga bagian:
1. **Bobot Kriteria:** 5 bobot + CR + status konsistensi. Tombol "Ubah matriks" membuka modal perbandingan berpasangan.
2. **Hasil Perangkingan:** `DataTable` **20 teratas** (tombol "Tampilkan semua"), kolom:
   1. Rank,
   2. Produk (nama + SKU),
   3. Stok,
   4. Terjual,
   5. Margin,
   6. Skor (bar kecil + angka),
   7. Saran restock.

   Input **Plafon anggaran** di atas tabel; baris di luar kuota diberi warna redup. Checkbox pilih → tombol utama **Buat Draft PO ({n} SKU · Rp …)**.
3. **Lihat Perhitungan** (bisa dilipat, tertutup default): matriks keputusan, normalisasi, terbobot, solusi ideal, jarak D⁺/D⁻. Bagian ini untuk menjelaskan metode saat sidang.

Dihapus: tab Riwayat Sesi, ekspor CSV, badge "ES: Reliable", nama varian yang mengulang nama produk.

**Merek & Supplier (`pages/manager/ManagerSuppliers.jsx`)**: `DataTable` kolom Merek, Negara, Kontak (email), Telepon, Jumlah model, Status. Klik baris → Drawer edit. Tombol utama: **Tambah Merek**.

**Paket Bundling (`pages/manager/ManagerBundles.jsx`)**:
- hapus 4 kartu KPI (Total Paket, Rata-rata Hemat, Margin Guardrail, Multi-Deduction),
- daftar paket sebagai tabel: kode, nama, isi (n item), harga normal, harga paket, margin %, status. Klik → Drawer.

**Persetujuan PO / Pembayaran PO / Pengajuan PO**:
- status PO selalu punya label (tidak ada "-"),
- tombol aksi hanya muncul bila status mengizinkan (mis. "Periksa & Otorisasi" hanya untuk status menunggu persetujuan).

**Audit Log (`pages/admin/AuditLogs.jsx`)**:
- satu baris filter (pencarian + aksi + role), paginasi 25,
- "Diff State" dibuka di Drawer,
- kartu KPI dikurangi jadi 2 (Total log, Aksi sensitif hari ini),
- waktu ditampilkan **WIB**, bukan UTC.

**Rekap Shift (`pages/manager/StaffShiftRecap.jsx`)**:
- kolom: Staf, Cabang, Masuk, Keluar, Durasi, Status,
- durasi > 14 jam ditandai "Tidak check-out" (badge peringatan), bukan dijumlahkan ke total jam.

**Tiket Bantuan & KMS Manager**: ikuti aturan global (4.2).

### 4.5 MIS Dashboard

- Maksimal 4 kartu KPI di atas.
- Di bawahnya 2 grafik (tren omset & laba kotor; komposisi kanal), 1 tabel performa cabang.
- Panel ES dipersingkat menjadi 1 kartu kecil, atau dipindah ke halaman ES.

### 4.6 Sidebar

- Item menu yang dihapus di Tahap 1 (bila masih tersisa) dikeluarkan dari `internalNav.js`.
- Tambahkan: "Tiket Bantuan" (OAS, staf toko), "Basis Aturan Pakar" → `/admin/es-rules` (ES).
- Pastikan setiap role masih punya menu dan setiap grup subsistem masih punya minimal 1 item di role yang relevan (lihat 6.2).

### 4.7 EIS

- Halaman Peringatan: daftar alert di tab "Peringatan", tabel aturan di tab "Aturan". Isinya tidak berubah, hanya dipisah.

## 7. Untuk Laporan / Presentasi

Tambahkan bagian **"Perombakan & Penyederhanaan"** di README:
- tabel fitur yang dihapus/digabung + alasannya (diambil dari 1.1),
- prinsip "satu fitur inti per subsistem",
- before/after beranda (screenshot) dan ukuran halaman Katalog (20.285 px → ±1.800 px).

Penguji menghargai keputusan desain yang bisa dijelaskan, bukan jumlah fitur.

### Checklist Tahap 3

#### Halaman internal
- [ ] Master Katalog ≤ 2 layar tinggi pada 25 baris; satu tombol utama; tidak ada header tabel berulang.
- [ ] DSS menampilkan 20 baris default, 7 kolom; "Lihat Perhitungan" tertutup default dan bisa dibuka.
- [ ] Tidak ada pill untuk angka biasa di Katalog, DSS, Supplier, Bundling.
- [ ] Audit log & rekap shift menampilkan waktu WIB; shift > 14 jam ditandai.

- [ ] Komponen `DataTable`, `RowActions`, `PageHeader`, `Drawer` dipakai di semua halaman yang disentuh.
- [ ] Halaman Peringatan EIS punya tab "Peringatan" dan "Aturan".
- [ ] README memuat bagian "Perombakan & Penyederhanaan" dengan ukuran sebelum/sesudah.

#### Regresi
- [ ] Ulangi checklist "Build & regresi" dan "Setiap subsistem masih punya fitur inti" dari Tahap 1.

### Master Prompt — Tahap 3

```
Kamu adalah senior full-stack web developer (Flask + SQLAlchemy + React/Vite/Tailwind) sekaligus senior UI/UX designer e-commerce dengan pengalaman lebih dari 10 tahun membangun toko online kamera/elektronik dan dashboard operasional ritel. Kamu terbiasa memangkas fitur yang overengineered, menulis copy yang jujur dan ringkas, dan merancang tabel admin yang padat informasi tanpa melelahkan mata. Kamu bekerja hati-hati: membaca kode dulu, mengubah seperlunya, dan memverifikasi setiap perubahan.

PROYEK: Focalpoint.pro (folder "Ticksy V4"), proyek mata kuliah Manajemen Sistem Informasi. Toko perlengkapan kamera sinema dengan 7 subsistem: TPS, OAS, KMS, MIS, DSS, ES, EIS. Backend Flask (2 database MySQL: overtone_store & focalpoint_eis), frontend React 18 + Vite + Tailwind + Recharts. EIS Tahap 2 dan sidebar per subsistem sudah selesai.

BATASAN UMUM (semua tahap):
- Setiap subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS) HARUS tetap punya minimal satu fitur inti yang berfungsi.
- JANGAN menjalankan init_overtone_db.py. JANGAN DROP TABLE atau DELETE data.
- JANGAN mengubah skema focalpoint_eis atau perilaku halaman EIS.
- JANGAN mengganti font, palet warna, atau token desain di theme.css.
- Copy UI: Bahasa Indonesia, ringkas, tanpa klaim yang tidak dijalankan sistem (daftar frasa terlarang di bagian 2.6).
- Endpoint baru wajib punya @roles_required yang sesuai.
- Kerjakan HANYA cakupan tahap ini. Setelah selesai, `npm run build` harus lolos dan `python run.py` harus jalan.

KONTEKS: Tahap 1 (pangkas fitur) dan Tahap 2 (beranda, footer, konten) perombakan sudah selesai.

TUGAS TAHAP 3: Kerjakan bagian 4 (Kepadatan Halaman Internal) dan bagian 7 (Laporan/Presentasi) di PEROMBAKAN_UX_FITUR.md, lalu checklist Tahap 3. Baca Ringkasan, Prinsip, Larangan, dan bagian 4 & 7 seluruhnya sebelum menulis kode.

BATASAN KHUSUS TAHAP 3:
1. Ikuti aturan global 4.2 di SEMUA halaman internal yang disentuh (judul polos, satu tombol utama, pill hanya untuk status, tabel ≤ 7 kolom + paginasi 25, teks ≥ 12 px).
2. Buat komponen bersama (4.3) dulu, lalu pakai di setiap halaman; jangan membuat tabel ad-hoc baru.
3. Jangan mengubah logika bisnis/perhitungan (AHP-TOPSIS, guardrail clearance, alur PO); yang berubah tampilan & struktur informasi. Bila butuh field tambahan dari API, tambahkan tanpa memecah respons lama.
4. Bagian "Lihat Perhitungan" DSS wajib tetap ada (untuk menjelaskan metode saat sidang).
5. Ukur sebelum & sesudah: tinggi halaman (px) dan jumlah tombol untuk Katalog, DSS, Supplier, Bundling.

URUTAN KERJA:
1. Catat ukuran "sebelum" halaman di tabel 4.1.
2. Komponen bersama: DataTable, RowActions, PageHeader, Drawer.
3. Halaman: Katalog → DSS → Supplier → Bundling → PO (3 halaman) → Audit Log → Rekap Shift → Tiket Bantuan & KMS Manager → MIS Dashboard (4.5) → tab Aturan di EIS Peringatan (4.7) → sidebar (4.6).
4. README bagian 7 (tabel fitur dihapus/digabung + alasan, before/after).
5. Jalankan checklist Tahap 3 DAN checklist regresi Tahap 1, perbaiki yang gagal.
6. Laporkan: file dibuat/diubah, ukuran sebelum/sesudah, hasil checklist, hal yang belum selesai.
```
