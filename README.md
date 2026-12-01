<div align="center">

<!-- Animated Cinema Viewfinder Banner -->
<img src="assets/focalpoint-banner-animated.svg" alt="Focalpoint.pro Omnichannel Retail ERP" width="100%" />

<br/>

<!-- Realtime Animated Typing Headline -->
<a href="https://git.io/typing-svg">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=19&duration=3200&pause=1100&color=E8622C&center=true&vCenter=true&width=780&lines=Focalpoint.pro+%E2%80%94+Omnichannel+Retail+ERP+Cinema+%26+Broadcast+Gear;7+Enterprise+Subsystems%3A+TPS+%C2%B7+OAS+%C2%B7+KMS+%C2%B7+MIS+%C2%B7+DSS+%C2%B7+ES+%C2%B7+EIS;Forward+Chaining+%26+Certainty+Factor+Gear+Troubleshooter+%26+RMA+Expert+System;Dual-Scope+KMS+%26+Internal+Staff+SOP+Compliance+Matrix;Hybrid+AHP-TOPSIS+Smart+Restock+Decision+Support+System;Showroom+POS+Kasir%2C+Click+%26+Collect+%26+Serial+Number+Tracking;End-to-End+RMA+Warranty+Claims+%26+Deadstock+Clearance+Simulator" alt="Focalpoint.pro Typing Animation" />
</a>

<p align="center">
  <img src="https://img.shields.io/badge/Release-v4.0.0--Pro-E8622C?style=for-the-badge&logo=target&logoColor=white" alt="Release v4.0.0" />
  <img src="https://img.shields.io/badge/Frontend-React_18_+_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/Styling-Tailwind_CSS-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Backend-Python_Flask_REST_API-4B8BBE?style=for-the-badge&logo=python&logoColor=white" alt="Python Flask" />
  <img src="https://img.shields.io/badge/Database-MySQL-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL" />
  <img src="https://img.shields.io/badge/Decision_Engine-Hybrid_AHP--TOPSIS-A855F7?style=for-the-badge&logo=graphql&logoColor=white" alt="AHP-TOPSIS" />
  <img src="https://img.shields.io/badge/Expert_Engine-Forward_Chaining_%26_CF-10B981?style=for-the-badge&logo=probot&logoColor=white" alt="Forward Chaining & CF" />
</p>

</div>

---

## 🎬 Tentang Focalpoint.pro

**Focalpoint.pro** adalah sistem **Omnichannel Retail ERP (Enterprise Resource Planning)** dan platform e-commerce terpadu untuk industri peralatan sinematografi, kamera bioskop, lensa *prime cine*, stabilizer 4-axis, tata cahaya studio, dan perangkat audio *broadcast* profesional.

Sistem ini mengintegrasikan seluruh mata rantai operasional ritel kamera:
1. **Pengadaan Resmi (B2B Purchase Order)** dari distributor prinsipal (Sony Cinema Line, RED Digital Cinema, Canon Professional, ARRI, DJI Enterprise, Aputure, RØDE, Atomos).
2. **Manajemen Inventaris Fisik & Nomor Seri**: Pelacakan nomor seri unik sensor (*Camera Body S/N*) dan optik (*Lens S/N*).
3. **Showroom Experience & Click & Collect**: Serah-terima unit langsung di fasilitas *Studio Camera Test Bay* dan pengujian *10-Point Sensor Calibration & Cleanroom QC*.
4. **Kasir Showroom POS**: Transaksi offline dengan auto-deduct komponen paket rig/bundling dan cetak struk transaksi resmi.
5. **Simulasi Likuidasi Deadstock**: Analisis *aging inventory* berkawal batas margin aman (*Margin Guardrail*).
6. **Notifikasi Terpadu (WhatsApp & In-App Bell)** dengan antrean *Outbox Asinkron* yang tahan gangguan koneksi.
7. **Sistem Pendukung Keputusan Pengadaan (Smart Restock DSS)** berbasis algoritma ilmiah *Hybrid AHP-TOPSIS*.
8. **Sistem Pakar (Expert System - ES)**: Gear Troubleshooter untuk pelanggan dan Diagnosa Kelayakan Garansi RMA untuk teknisi, berbasis *forward chaining* multi-tahap dan *Certainty Factor (CF)*.
9. **Executive Information System (EIS)**: scorecard KPI vs target, drill-down, dan peringatan dini untuk pimpinan, di database data mart terpisah.

---

## 🏛️ Arsitektur 7 Subsistem Enterprise

Arsitektur basis data relasional dikelompokkan secara terstruktur ke dalam 7 subsistem enterprise:

| Subsistem | Tabel Database Fisik | Ruang Lingkup & Tanggung Jawab Operasional |
|:---|:---|:---|
| **TPS (Transaction Processing System)** | `tps__products`, `tps__product_variants`, `tps__bundles`, `tps__customers`, `tps__orders`, `tps__order_status_history`, `tps__store_branches`, `tps__purchase_orders`, `tps__inventory_logs`, `tps__branch_stocks`, `tps__stock_transfers`, `tps__return_requests`, `tps__wishlists` | Katalog hardware, varian SKU sensor/mount, checkout omnichannel, kasir Showroom POS, reservasi Click & Collect, pengiriman hardcase ber-asuransi (JNE Trucking), riwayat timeline pesanan, dan siklus klaim garansi retur (RMA). |
| **OAS (Office Automation System)** | `oas__staff`, `oas__announcements`, `oas__notifications`, `oas__notification_outbox`, `oas__support_tickets`, `oas__support_messages`, `oas__system_settings`, `oas__audit_logs`, `oas__staff_shifts` | Manajemen staf & RBAC, drawer hamburger internal, antrean outbox pengiriman notifikasi WhatsApp & Email, live concierge chat handover, presensi shift staf toko, dan catatan audit trail append-only seluruh aksi sensitif. |
| **KMS (Knowledge Management System)** | `kms__brands_suppliers`, `kms__categories`, `kms__articles`, `kms__article_feedback`, `kms__faqs`, `kms__sop_acknowledgements` | **Dual-Scope KMS**: Memisahkan panduan teknis publik (*Filmmaker Knowledge Base*) dengan *Standard Operating Procedures* rahasia internal staf (*SOP Divisi*), persistensi konfirmasi pemahaman, dan **Matriks Kepatuhan Staf (Compliance Matrix)**. |
| **MIS (Management Information System)** | `mis__daily_metrics`, `mis__executive_reports`, `mis__product_performance`, `mis__sales_summary` | Analitik omset, perbandingan Harga Pokok Penjualan (HPP/COGS), margin laba kotor, serta modul **Deadstock Aging & Clearance Promo Simulator** berkawal batas margin aman (*Margin Guardrail*). |
| **DSS (Decision Support System)** | `dss__criteria`, `dss__subcriteria_ranges`, `dss__ahp_matrices`, `dss__sessions`, `dss__topsis_results` | Sistem pendukung keputusan prioritas restock cinema hardware menggunakan algoritma **Hybrid AHP (Analytic Hierarchy Process)** untuk pembobotan 5 kriteria multi-dimensi dan **TOPSIS** untuk perangkingan preferensi varian dengan optimasi kuota pagu anggaran PO. |
| **ES (Expert System / Sistem Pakar)** | `es__symptoms_facts`, `es__rules`, `es__conclusions`, `es__consultations` | Mesin inferensi forward chaining (multi-tahap, working memory, fakta antara) + Certainty Factor: Gear Troubleshooter untuk pelanggan dan Diagnosa Kelayakan Garansi RMA untuk teknisi. |
| **EIS (Executive Information System)** | database **`focalpoint_eis`**: `eis_dim_*` (date, branch, product, kpi), `eis_fact_*` (sales, inventory, returns, purchase), `eis_kpi_targets`, `eis_kpi_actuals`, `eis_alert_rules`, `eis_alerts`, `eis_etl_runs` | Informasi pimpinan: scorecard KPI vs target, drill-down bertingkat, dan peringatan dini (*exception reporting*) untuk Owner/Direktur. |

### 🗄️ Dua Database: OLTP + Data Mart EIS

Database utama `overtone_store` dipakai untuk transaksi harian (OLTP). EIS memakai database kedua **`focalpoint_eis`** (data mart, *star schema*: 4 dimensi, 4 fakta, 2 tabel KPI, 2 tabel peringatan, 1 log ETL) yang diisi lewat proses ETL.

```
┌──────────────────────┐   ETL (sync)    ┌──────────────────────────────┐
│ overtone_store (OLTP)│ ──────────────▶ │ focalpoint_eis (Data Mart)   │
│ tps__orders          │  extract        │ eis_dim_*   (dimensi)        │
│ tps__product_variants│  transform      │ eis_fact_*  (fakta agregat)  │
│ tps__store_branches  │  load           │ eis_kpi_*   (target & hasil) │
│ tps__return_requests │                 │ eis_alert*  (exception)      │
│ tps__purchase_orders │                 │ eis_etl_runs (log ETL)       │
└──────────────────────┘                 └──────────────────────────────┘
        ▲ ditulis oleh TPS/OAS/...                 ▲ hanya dibaca EIS
```

- Tidak ada foreign key lintas database; relasi disimpan sebagai `source_*_id`.
- EIS hanya **membaca** `overtone_store`. Selain `focalpoint_eis`, ia hanya menulis notifikasi, outbox WhatsApp, dan audit log.
- Job otomatis **01:00 WIB**: ETL incremental → hitung KPI → pindai peringatan → kirim notifikasi (matikan dengan `EIS_SCHEDULER_ENABLED=false`).

### ⚖️ MIS vs EIS

| Aspek | MIS | EIS |
|---|---|---|
| Pengguna | Manajer operasional | Owner / direktur |
| Pertanyaan | "Apa yang terjadi?" (laporan periodik) | "Apakah target tercapai? Di mana masalahnya?" |
| Data | Database operasional + tabel ringkasan MIS | Data mart terpisah (star schema) hasil ETL |
| Ciri | Laporan rinci, tabel | Scorecard vs target, drill-down, exception reporting |
| Interaksi | Membaca laporan | Menetapkan target, menindaklanjuti peringatan |

---

## ⚡ Fitur Utama Berdasarkan Modul

### 1. Etalase Publik & Pengalaman Belanja Filmmaker (TPS)
- **Katalog Terstruktur & Visual Modern**: Tampilan etalase responsif dengan bilah navigasi kaca (*frosted glass bar*), kartu gear transparan dengan stage showcase 1:1, filter accordion, dan pengalih grid/list.
- **Brand Partner Marquee**: Ticker berjalan logo-logo prinsipal distributor kamera sinema internasional (Sony Cinema Line, RED, Canon Pro, DJI, Aputure, RØDE, Atomos, Sennheiser, ARRI, Blackmagic Design).
- **Showcase Kamera Flagship & Rig Bundling**: Paket rakitan siap syuting (*Run & Gun Indie Kit, Commercial 6K Narrative Kit, Broadcast Audio Kit*) dengan pengurangan stok multi-komponen otomatis.
- **Dual Fulfillment Option**:
  - *Click & Collect*: Mengambil pesanan di showroom resmi terdekat dengan verifikasi kode unik *Pickup Pass* dan fasilitas gratis uji di *Studio Camera Test Bay*.
  - *Pengiriman Ekspedisi*: Proteksi packing hardcase kayu anti-statis berasuransi dengan nomor resi kurir real-time.
- **Cetak Dokumen Resmi E-Invoice PDF**: Dilengkapi kop surat resmi, stempel lunas, rincian nomor seri fisik (*Camera Body S/N & Lens S/N*), serta sertifikasi kelulusan *10-Point Sensor Calibration QC*.
- **Portal Pelacakan Pesanan & Status Stepper (`/track`)**: Akses mandiri pelacakan status pesanan dengan visual stepper 5-tahap bernode bercahaya (dapat diakses tamu tanpa login via Invoice + Email / WhatsApp).
- **Rig Builder (`/rig-builder`)**: Fitur katalog untuk merakit kamera, lensa, gimbal, lighting, audio, dan monitor sesuai anggaran, lalu memeriksa kecocokan mount, coverage sensor, dan beban gimbal. Berbasis heuristik spesifikasi katalog (bukan sistem pakar).
- **Portal Klaim Retur & Garansi RMA Mandiri (`/returns`)**: Pelanggan dapat mengajukan klaim garansi hardware sinema (*sensor defect, optical issue, electronic failure, gimbal drift*) disertai unggah foto bukti kerusakan.
- **Wishlist Cinema Gear (`/wishlist`)**: Menyimpan gear impian dan memantau ketersediaan stok fisik per cabang secara real-time.
- **Direktori 5 Showroom Resmi (`/offline-stores`)**: Informasi 5 cabang showroom (Jakarta, Tangerang, Bandung, Surabaya, Bali) dengan jam operasional, navigasi Google Maps, dan tautan direct WhatsApp.
- **Floating Concierge & Live Support Widget**: Konsultasi langsung spesifikasi peralatan dan status pesanan instan di seluruh halaman melalui widget live concierge.
- **1-Click Quick Demo Login**: Tombol akses cepat di halaman login untuk menguji berbagai peran (Super Admin, Manager, Finance, Warehouse, Store Staff, Customer) tanpa mengetik manual.

### 2. Showroom POS & Konsol Toko (`/store/*`)
- **Showroom POS Kasir (`/store/pos`)**: Kasir kasir cepat untuk pelanggan walk-in maupun member terdaftar, mendukung pembayaran Tunai (dengan hitung kembalian otomatis) atau QRIS, cetak struk resmi, dan auto-deduct inventaris toko.
- **Live Concierge Chat (`/store/support`)**: Konsol chat langsung staf toko untuk menerima handover pertanyaan teknis dari widget filmmaker di katalog.
- **Pemeriksaan & Serah Terima Click & Collect (`/store/pickups`)**: Validasi *Pickup Pass* saat pelanggan tiba di showroom.
- **Presensi Shift Kerja (`/store/attendance`)**: Gate pencatatan shift staf toko (pagi/siang) dan log aktivitas test bay.

### 3. Dual-Scope KMS & Matriks Kepatuhan Staf
- **Isolasi Penuh Dokumen**: Endpoint publik `GET /api/kms/articles` terisolasi ketat dari dokumen SOP internal pegawai.
- **Distribusi SOP Berbasis Peran**: Staf otomatis menerima SOP divisinya masing-masing (`target_role`) ditambah SOP umum perusahaan (`all_internal`).
- **Audit Pemahaman Database (`kms__sop_acknowledgements`)**: Staf menandai dokumen sebagai dipahami. Kenaikan versi SOP otomatis mereset status baca dan mewajibkan baca ulang (*Outdated SOP alert*).
- **Panel Matriks Kepatuhan Staf (`/admin/kms?tab=compliance`)**: Memantau persentase kepatuhan membaca tiap personel staf dan tingkat kepatuhan per dokumen instruksi kerja.

### 4. Deadstock Aging & Clearance Promo Simulator (MIS × Finance × TPS)
- **Aging Bucket Klasifikasi**: 🟢 *Fresh (<30 hari)*, 🟡 *Moderate (31-60 hari)*, 🟠 *Slow-Moving (61-90 hari)*, dan 🔴 *Deadstock (>90 hari)*.
- **Metrik Modal Beku**: Evaluasi modal beku berdasarkan HPP, biaya simpan kelembapan *dry cabinet* (1.5%/bulan), dan proyeksi pemulihan kas (*Cash Recovery*).
- **Margin Guardrail Anti-Rugi**:
  - 🟢 `SAFE_PROFIT`: Di atas margin kotor aman.
  - 🟡 `BREAK_EVEN`: Tepat pada batas modal (margin ≤ 5%).
  - 🔴 `BELOW_COGS_DANGER`: Peringatan sistem bahwa harga simulasi di bawah harga modal pengadaan.
- **Eksekusi 1-Klik ke Katalog Publik**: Menerapkan diskon clearance berharga coret ke etalase atau memulihkan harga normal.

### 5. Modul Gudang & Rantai Pasok (`/warehouse/*`)
- **Kartu Stok & Manajemen Nomor Seri**: Pelacakan nomor seri sensor (*Body S/N*) dan lensa (*Lens S/N*) di `tps__inventory_logs`.
- **Pengadaan Restock (Purchase Order)**: Pembuatan PO pengadaan barang baru ke prinsipal distributor resmi.
- **Penerimaan Fisik Retur & Restock (`/warehouse/returns`)**: Verifikasi barang retur, pengujian sensor *dead pixel test*, dan pemulihan mutasi stok fisik.
- **Mutasi Antar-Cabang (`/warehouse/transfers`)**: Alur transfer barang antar Central Distribution Center Cikarang dengan showroom-showroom daerah.

### 6. Sistem Pendukung Keputusan / Smart Restock DSS (Hybrid AHP-TOPSIS)
- **5 Kriteria Multi-Dimensi (C1–C5)**:
  1. *C1: Penjualan Historis* (kecepatan perputaran unit).
  2. *C2: Margin Keuntungan Kotor* (selisih harga jual terhadap HPP).
  3. *C3: Lead Time Supplier* (waktu pengiriman distributor internasional).
  4. *C4: Ketersediaan Stok Fisik* (rasio pencegahan stock-out).
  5. *C5: Minat Filmmaker / Demand* (metrik Wishlist dan pageviews).
- **Matriks Saaty 5x5 (AHP)**: Perhitungan bobot prioritas kriteria dengan uji konsistensi (*Consistency Ratio / CR ≤ 0.10*).
- **Perangkingan Preferensi TOPSIS**: Perhitungan solusi ideal positif ($A^+$) dan negatif ($A^-$), jarak Euclidean ($D^+$ & $D^-$), serta koefisien kedekatan ($V_i$).
- **Optimasi Kuota Pagu Anggaran**: Menyaring rekomendasi produk dalam batas anggaran (*Within Budget* vs *Budget Exceeded*) dan tombol konversi otomatis menjadi Purchase Order resmi.

### 7. Sistem Pakar: Gear Troubleshooter & Diagnosa Kelayakan Garansi (Expert System - ES)
- **Inference engine forward chaining sungguhan** (`backend/app/services/es_engine.py`): working memory berisi fakta beserta CF; siklus *match → fire → tambah ke WM* diulang sampai fixpoint, setiap rule menyala sekali, dan rule berprioritas lebih tinggi dievaluasi lebih dulu (resolusi konflik).
- **Tiga lapis fakta**: `G_*`/`O_*`/`A_*` (gejala pelanggan, observasi teknisi, data administratif) → `H_*` (hipotesis antara yang memicu rule lain) → `D_*` (diagnosis akhir dengan solusi di `es__conclusions`).
- **Certainty Factor (MYCIN)**: premis AND = `min(CF)`, premis OR = `max(CF)`, `CF_hasil = CF_premis × CF_rule`. Dua rule yang menyimpulkan fakta yang **sama** digabung dengan $CF_{lama} + CF_{baru} \cdot (1 - CF_{lama})$; CF antar-kesimpulan berbeda tidak pernah digabung. Fakta aktif jika CF ≥ 0.2. Jika tidak ada diagnosis terbentuk, sistem mengembalikan `INCONCLUSIVE` tanpa angka keyakinan karangan.
- **Explanation facility**: setiap penembakan rule dicatat sebagai jejak penalaran (premis, CF premis × CF rule, kesimpulan) dan ditampilkan sebagai "Bagaimana sistem menyimpulkan ini?".
- **Gear Troubleshooter pelanggan (`/troubleshoot`)**: pilih keluhan utama → pertanyaan lanjutan adaptif (maks. 8) dijawab dengan skala keyakinan *Pasti / Hampir pasti / Kemungkinan besar / Mungkin / Tidak* → diagnosis terurut CF dengan langkah solusi, artikel KMS publik, dan tombol aksi (*Masalah teratasi?*, servis di showroom, atau **Ajukan Klaim Garansi** yang melampirkan kode sesi ke `/returns`). Basis pengetahuan awal: 46 gejala, 31 rule, 23 diagnosis, 8 artikel KMS.
- **Diagnosa Kelayakan Garansi RMA (`/store/returns` & `/warehouse/returns`)**: teknisi mengisi observasi netral (tanpa vonis di label) dengan skala keyakinan; masa garansi dan kecocokan nomor seri diisi otomatis dari data order & log serial TPS. 15 rule menghasilkan vonis *Setujui / Tolak / Servis berbayar / Inspeksi manual*. Hasil Troubleshooter pelanggan ikut ditampilkan, dan vonis hanya diterapkan ke klaim setelah teknisi mengonfirmasi.
- **Manajemen basis aturan (`/admin/kms?tab=es_rules`)**: super admin menambah rule (premis boleh berupa fakta `H_*` hasil rule lain), mengatur CF (0 < CF ≤ 1) dan prioritas, serta mengaktifkan/menonaktifkan rule. Premis divalidasi terhadap katalog fakta.
- **Keamanan**: endpoint aturan hanya untuk super admin, diagnosa RMA hanya untuk staf toko/gudang/super admin, analitik untuk super admin & manager; Troubleshooter publik.

```
Contoh rantai inferensi (Troubleshooter)
G_MATI_SAAT_REKAM (1.00) & G_BODY_PANAS (0.80) ──TS-01 (0.80)──▶ H_THERMAL (0.64)
H_THERMAL (0.64) & G_REKAM_4K_HFR (1.00)       ──TS-02 (0.85)──▶ D_OVERHEAT_SETTING (0.54)

Contoh rantai inferensi (RMA)
O_LDI_BERUBAH (0.80) ──RMA-03──▶ H_KONTAK_CAIRAN (0.72) ──RMA-10──▶ H_KELALAIAN (0.68) ──RMA-13──▶ D_RMA_REJECT (0.65)
O_GARIS_PIXEL_LURUS  ──RMA-01──▶ H_CACAT_SENSOR ──RMA-11──▶ H_CACAT_PRODUKSI ─┬─ + A_MASA_GARANSI_AKTIF + A_SERIAL_COCOK_INVOICE ──RMA-12──▶ D_RMA_APPROVE
                                                                              └─ + H_KELALAIAN ──RMA-15 (prioritas 20)──▶ D_RMA_MANUAL
```

### 8. Pusat Notifikasi Terpadu & Outbox Multi-Channel (WhatsApp + Email)
- **Asynchronous Decoupled Outbox (`oas__notification_outbox`)**: Operasional checkout dan perubahan status pesanan tidak pernah terhambat oleh koneksi eksternal.
- **Worker Mandiri**: Dilengkapi logika retry otomatis hingga 3 kali dan logging error lengkap.
- **Lencana Lonceng Interaktif (`NotificationBell.jsx`)**: Polling otomatis notifikasi internal staf dan filmmaker dengan pemilahan kategori visual.

### 9. Executive Information System (EIS) — `/executive`
- **Ringkasan Eksekutif**: scorecard KPI vs target (hijau/kuning/merah dengan teks), prorata untuk periode berjalan, perubahan vs periode pembanding, tren 12 bulan, dan panel *Butuh Perhatian*.
- **Drill-down** (`/executive/drilldown`): perusahaan → cabang (termasuk kanal ONLINE) → kategori → brand → SKU untuk omset, laba, margin, order, unit, AOV, rasio retur, dan deadstock. State tersimpan di URL.
- **Peringatan** (`/executive/alerts`): *exception reporting* berbasis aturan (ambang, tingkat, jeda ulang, kanal lonceng/WhatsApp), tandai diketahui/selesai dengan jejak audit.
- **Target KPI** (`/executive/targets`): target bulanan perusahaan dan omset per cabang; menyimpan target langsung menghitung ulang status. Periode yang sudah ditutup (lebih lama dari bulan lalu) terkunci.
- Data histori demo ditandai jelas dengan label **"Termasuk data simulasi"**.
- Sidebar ruang kerja internal dikelompokkan per subsistem: **TPS · OAS · KMS · MIS · DSS · ES · EIS**.

---

## 👥 Akun Demo untuk Pengujian Sistem

Database seeder master (`backend/init_overtone_db.py`) telah menyediakan akun demo siap pakai:

| Peran (Role) | Email / Username Login | Password | Akses Halaman Utama |
|:---|:---|:---|:---|
| **Super Administrator** | `admin@overtone.id` (atau `admin`) | `password123` | `/admin/dashboard`, `/admin/users`, `/admin/kms`, `/admin/audit-logs` |
| **General Manager** | `manager@overtone.id` (atau `manager`) | `password123` | `/admin/mis`, `/manager/dss`, `/manager/clearance`, `/manager/bundles`, `/manager/catalog`, `/manager/po` |
| **Finance Controller** | `finance@overtone.id` (atau `finance`) | `password123` | `/finance/dashboard`, `/finance/clearance`, `/finance/po`, `/finance/refunds`, `/finance/transactions` |
| **Warehouse Lead** | `warehouse@overtone.id` (atau `warehouse`) | `password123` | `/warehouse/inventory`, `/warehouse/dss`, `/warehouse/po`, `/warehouse/orders`, `/warehouse/returns` |
| **Store Showroom Staff** | `store@overtone.id` (atau `store`) | `password123` | `/store/pos`, `/store/support`, `/store/returns`, `/store/pickups`, `/store/attendance` |
| **Owner / Executive (EIS)** | `owner@overtone.id` (atau `owner`) | `password123` | `/executive`, `/executive/drilldown`, `/executive/alerts`, `/executive/targets` |
| **Filmmaker / Customer** | `customer@overtone.id` (atau `customer`) | `password123` | `/`, `/catalog`, `/products/:id`, `/checkout`, `/orders`, `/track` |
| **Tamu (Guest Track)** | *(Tanpa Login)* | *(Tanpa Login)* | `/track` (Pelacakan pesanan publik via Invoice + Email / No. WhatsApp) |

> [!NOTE]
> Portal masuk staf internal dapat diakses melalui `/internal/portal`, sedangkan filmmaker/pelanggan umum masuk melalui `/login`.

---

## 🚀 Panduan Instalasi & Menjalankan Sistem

### 1. Prasyarat Lingkungan
- **MySQL Server**: Tersedia melalui XAMPP atau instalasi MySQL lokal (Port default: `3306`).
- **Python**: Versi 3.10+ (Direkomendasikan menggunakan Virtualenv di `backend/venv`).
- **Node.js**: Versi 18.x atau lebih tinggi (disertai `npm`).

### 2. Setup Database & Backend (Flask REST API)
Buka terminal dan jalankan langkah berikut:
```bash
cd backend

# 1. Buat dan aktifkan virtual environment Python
python -m venv venv

# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Windows (Command Prompt):
.\venv\Scripts\activate.bat
# Linux / macOS:
source venv/bin/activate

# 2. Install dependensi modul Python
pip install -r requirements.txt

# 3. Jalankan Script Seeder Master (Membangun DB overtone_store & 28+ tabel sinema)
python init_overtone_db.py

# (Opsional) Database yang sudah berjalan: migrasi basis pengetahuan ES v2 tanpa reset data lain
python migrate_es_v2.py

# Database kedua untuk EIS (focalpoint_eis). Tidak menghapus apa pun di overtone_store.
# Pertama kali (dengan histori simulasi 12 bulan untuk demo):
python init_eis_db.py --demo-history
# Ulang dari nol, hanya database EIS:
python init_eis_db.py --reset --demo-history
# Verifikasi query drill-down/scorecard/alert & rekonsiliasi:
python verify_eis_db.py

# Uji inference engine ES
python -m unittest tests.test_es_engine -v

# 4. Jalankan server API backend Flask
python run.py
```
> Server backend akan aktif di: `http://127.0.0.1:5000`

### 3. Setup Frontend (React 18 + Vite + Tailwind CSS)
Buka terminal baru di folder proyek:
```bash
cd frontend

# 1. Install seluruh paket dependensi Node.js
npm install

# 2. Jalankan development server
npm run dev
```
> Aplikasi web frontend akan aktif di: `http://localhost:5173`

---

## 📁 Struktur Direktori Proyek

```
Ticksy V4/
├── assets/
│   └── focalpoint-banner-animated.svg # Animated SVG Banner untuk GitHub README
├── backend/
│   ├── app/
│   │   ├── api/                       # REST API (admin, auth, clearance, dss, finance, kms, manager, orders, returns, store, warehouse)
│   │   ├── models/                    # Definisi model ORM 5 subsistem (OAS, KMS, TPS, MIS, DSS)
│   │   ├── providers/                 # WhatsApp API provider & mock simulator
│   │   ├── services/                  # Outbox worker, template email/WA, es_engine (inferensi ES) & es_knowledge_base
│   │   ├── audit.py                   # Append-only audit logger ke oas__audit_logs
│   │   ├── notifications.py           # Multi-channel notification engine
│   │   ├── extensions.py              # SQLAlchemy, JWTManager, Mail
│   │   └── security.py                # RBAC schema & token validation
│   ├── init_overtone_db.py            # Master Seeder Script: Database overtone_store & 28+ tabel
│   ├── init_eis_db.py                 # Inisialisasi data mart focalpoint_eis (ETL, KPI, target, alert)
│   ├── verify_eis_db.py               # Verifikasi query V1–V10 & rekonsiliasi EIS
│   ├── migrate_es_v2.py               # Migrasi skema & basis pengetahuan ES v2 untuk DB yang sudah ada
│   ├── tests/test_es_engine.py        # Uji unit inference engine (chaining, CF, ambang, konflik RMA)
│   ├── requirements.txt               # Dependensi backend Python
│   └── run.py                         # Server entry point
│
├── frontend/
│   ├── public/
│   │   └── hero/                      # Asset Hero foto set & frame
│   ├── src/
│   │   ├── auth/                      # AuthContext, Token Storage & ProtectedRoute
│   │   ├── components/
│   │   │   ├── hero/                  # Hero, HeroContent, HeroNavbar, hero.css
│   │   │   ├── home/                  # BrandTicker infinite marquee, Editorial
│   │   │   ├── kms/                   # QuickSopWidget divisi staf
│   │   │   ├── es/                    # EsRmaDiagnosticModal, EsShared (skala CF & jejak penalaran)
│   │   │   ├── layout/                # Footer, InternalLayout (Off-Canvas Drawer)
│   │   │   ├── support/               # FloatingConciergeWidget (Live Support & KMS Auto-Responder)
│   │   │   └── ui/                    # Badge, Card, Button, Modal, ConfirmDialog, Toast
│   │   ├── pages/
│   │   │   ├── admin/                 # AuditLogs, UserManagement, ProductApproval, KmsManager
│   │   │   ├── clearance/             # DeadstockClearanceSimulator
│   │   │   ├── customer/              # Home, Catalog, ProductDetail, Checkout, MyOrders, Showrooms, CustomerReturns, GearTroubleshooter, RigBuilder
│   │   │   ├── dss/                   # SmartRestockDSS: Hybrid AHP-TOPSIS
│   │   │   ├── finance/               # FinanceReports (P&L PDF), FinancePoPayments, FinanceRefunds, FinanceTransactions
│   │   │   ├── internal/              # InternalSopPortal (SOP reader & acknowledge)
│   │   │   ├── manager/               # ManagerBundles, ManagerCatalog, ManagerSuppliers, PoApproval, MISDashboard
│   │   │   ├── store/                 # ShowroomPOS, SupportHelpdesk, StoreReturns, ClickAndCollect, StaffAttendanceGate
│   │   │   └── warehouse/             # Inventory (S/N tracking), PurchaseOrders, DeliveryOrders, WarehouseReturns, Transfers
│   │   ├── utils/
│   │   │   ├── printInvoice.js        # Generator Cetak PDF E-Invoice Resmi Pelanggan (S/N & Sensor QC)
│   │   │   └── printPurchaseOrder.js  # Generator Cetak PDF B2B Purchase Order Supplier
│   │   ├── styles/                    # globals.css & theme.css
│   │   ├── App.jsx                    # Routing aplikasi
│   │   └── main.jsx                   # React DOM Entry Point
│   ├── package.json                   # Dependensi Node.js frontend
│   └── vite.config.js                 # Konfigurasi bundler Vite
│
├── .gitignore                         # Git exclusion (.agents/, design rules, caches, env)
└── README.md                          # Dokumentasi komprehensif sistem Focalpoint.pro
```
