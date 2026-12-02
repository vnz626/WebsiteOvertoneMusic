<div align="center">

<img src="assets/focalpoint-banner-animated.svg" alt="Focalpoint.pro — Omnichannel Retail ERP" width="100%" />

# Focalpoint.pro

**Omnichannel Retail ERP dan E-Commerce Perlengkapan Sinematografi & Broadcast**

<p>
  <img src="https://img.shields.io/badge/React-18.3-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 18.3" />
  <img src="https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 5.4" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 3.4" />
  <img src="https://img.shields.io/badge/Flask-3.0-0F172A?style=flat-square&logo=flask&logoColor=white" alt="Flask 3.0" />
  <img src="https://img.shields.io/badge/MySQL-8.0-4479A1?style=flat-square&logo=mysql&logoColor=white" alt="MySQL" />
  <img src="https://img.shields.io/badge/Recharts-3.10-E8622C?style=flat-square" alt="Recharts 3.10" />
</p>

[Ringkasan](#ringkasan-sistem) · [Arsitektur](#arsitektur) · [Subsistem](#subsistem-enterprise) · [Mulai Cepat](#mulai-cepat) · [Akun Demo](#akun-demo) · [Perombakan](#perombakan--penyederhanaan) · [Struktur Proyek](#struktur-proyek)

</div>

---

## Ringkasan Sistem

**Focalpoint.pro** adalah aplikasi web **Omnichannel Retail ERP** dan etalase e-commerce untuk operasional ritel peralatan sinematografi, kamera digital, lensa cine, stabilizer, tata cahaya, dan audio broadcast. Platform ini menyatukan kanal belanja pelanggan, kasir showroom (*Showroom POS*), manajemen gudang bernomor seri, pengadaan B2B (*Purchase Order*), pusat pengetahuan dual-scope, pelaporan laba rugi, pendukung keputusan restock (*AHP-TOPSIS*), sistem pakar diagnosis perangkat (*Forward Chaining + Certainty Factor*), serta sistem informasi eksekutif pada data mart terpisah.

Backend dibangun di atas **Flask REST API** dengan kontrol akses berbasis peran (**JWT + RBAC** untuk 7 peran) dan dua skema MySQL terpisah (`overtone_store` untuk transaksi operasional dan `focalpoint_eis` untuk data mart eksekutif). Frontend menggunakan **React 18**, **Vite**, dan **Tailwind CSS** dengan pemisahan tata letak antara etalase publik dan ruang kerja internal berdasarkan 7 subsistem enterprise (**TPS, OAS, KMS, MIS, DSS, ES, EIS**).

### Tech Stack

| Lapisan | Teknologi | Versi (Kode Aktual) | Peran Utama |
|---|---|---|---|
| **Frontend** | React, React Router DOM, Vite | `18.3.1` / `6.27.0` / `5.4.10` | SPA publik & workspace internal 7 subsistem |
| **UI & Visualisasi** | Tailwind CSS, Lucide React, Recharts, Framer Motion | `3.4.14` / `0.454.0` / `3.10.1` / `11.11.9` | Komponen UI seragam, grafik MIS/EIS, transisi |
| **HTTP & Pemindaian** | Axios, `html5-qrcode` | `1.7.7` / `2.3.8` | Klien API JWT & verifikasi kode Click & Collect |
| **Backend API** | Flask, Flask-SQLAlchemy, Flask-JWT-Extended, Flask-CORS | `3.0.3` / `3.1.1` / `4.6.0` / `4.0.1` | REST API, ORM, autentikasi & otorisasi peran |
| **Database & Driver** | MySQL, PyMySQL, Cryptography | `PyMySQL 1.1.1` | OLTP `overtone_store` & Data Mart `focalpoint_eis` |
| **Penjadwal & Dokumen** | APScheduler, ReportLab, `qrcode`, Pillow | `3.10.4` / `4.2.5` / `7.4.2` | ETL harian EIS (01:00 WIB) & generator dokumen |

---

## Arsitektur

Sistem memisahkan beban kerja transaksional harian (**OLTP**) dari beban kerja analitik pimpinan (**OLAP / Data Mart**). Tidak ada *foreign key* lintas database; keterkaitan entitas di `focalpoint_eis` disimpan melalui `source_*_id`.

```mermaid
flowchart LR
    Client["Frontend SPA (React 18 + Vite)"] -->|HTTP JSON + JWT| API["Flask REST API (RBAC)"]
    API -->|Tulis / Baca Harian| OLTP[("overtone_store — OLTP (TPS, OAS, KMS, MIS, DSS, ES)")]
    API -->|Baca Scorecard & Alert| EIS[("focalpoint_eis — Star Schema Data Mart")]
    OLTP -->|APScheduler 01:00 WIB / Sync Manual| ETL["EIS ETL Pipeline + Alert Scanner"]
    ETL -->|Load Dimensi & Fakta| EIS
    API --> Outbox["Outbox Worker (WhatsApp / Email, 3x Retry)"]
    API --> Audit["Audit Logger (oas__audit_logs)"]
```

- **Isolasi ETL**: EIS hanya membaca tabel operasional `overtone_store`, memproses dimensi (`eis_dim_*`) dan fakta agregat (`eis_fact_*`) ke `focalpoint_eis`, lalu mengevaluasi rule peringatan (`eis_alert_rules`). Penjadwal otomatis 01:00 WIB dapat dinonaktifkan melalui `EIS_SCHEDULER_ENABLED=false`.
- **MIS vs. EIS**:

| Aspek | MIS (`/admin/mis`, `/finance/dashboard`) | EIS (`/executive/*`) |
|---|---|---|
| **Pengguna** | Manajer Operasional & Finance Controller | Owner / Direktur Eksekutif |
| **Fokus Pertanyaan** | *"Apa yang terjadi?"* (laporan periodik & L/R) | *"Apakah target tercapai? Di mana penyimpangannya?"* |
| **Sumber Data** | Database operasional + tabel ringkasan `mis__*` | Data mart terpisah `focalpoint_eis` (*star schema*) |
| **Interaksi Utama** | Membaca grafik omset, L/R, performa cabang | Scorecard vs target, drill-down 5 level, peringatan, penetapan target KPI |

- **Definisi Omset Terpadu (Finance P&L = MIS = EIS)**: Di ketiga subsistem, **Omset Penjualan** didefinisikan seragam sebagai pendapatan bersih barang **tanpa ongkos kirim** (`SUM(total_price - shipping_cost)`) dari seluruh transaksi lunas dan tidak dibatalkan (`payment_status = 'paid'` dan `order_status <> 'cancelled'`), dikelompokkan menurut tanggal pelunasan (`COALESCE(paid_at, created_at)`). Ringkasan Eksekutif EIS menampilkan kotak **Rekonsiliasi** yang memisahkan omset transaksi riil (`is_synthetic = 0`) agar identik angka-demi-angka dengan Laporan Laba Rugi Finance (`/finance/dashboard`) dan Dashboard MIS bulanan (`/admin/mis`), di samping data simulasi historis (`is_synthetic = 1`).

---

## Subsistem Enterprise

Workspace internal dikelompokkan per subsistem pada sidebar untuk 6 peran staf (ditambah etalase dan portal pelanggan).

| Subsistem | Fitur Inti yang Berjalan | Tabel Database Utama |
|---|---|---|
| **TPS** *(Transaction Processing System)* | Katalog publik & Master Katalog internal (+ clearance HPP guardrail), keranjang & checkout, lacak pesanan tamu (`/track`), wishlist (`/wishlist`), Showroom POS kasir, Click & Collect, stok & nomor seri gudang, Purchase Order (pengajuan → approval → bayar → terima), retur & klaim RMA, bundling | `tps__products`, `tps__product_variants`, `tps__bundles`, `tps__customers`, `tps__orders`, `tps__order_status_history`, `tps__store_branches`, `tps__branch_stocks`, `tps__stock_transfers`, `tps__purchase_orders`, `tps__inventory_logs`, `tps__return_requests`, `tps__wishlists` |
| **OAS** *(Office Automation System)* | Manajemen staf & RBAC, absensi check-in/check-out shift (WIB + deteksi lupa check-out >14 jam), pusat notifikasi + outbox asinkron (3× retry), audit trail append-only (`WIB`), tiket bantuan (`/help` → `/store/tickets`) | `oas__staff`, `oas__staff_shifts`, `oas__notifications`, `oas__notification_outbox`, `oas__support_tickets`, `oas__support_messages`, `oas__audit_logs`, `oas__announcements`, `oas__system_settings` |
| **KMS** *(Knowledge Management System)* | Artikel bantuan publik terisolasi (`/help`), SOP internal bertarget peran + versi + konfirmasi baca, Matriks Kepatuhan Staf, manajemen merek & supplier (`/manager/suppliers`) | `kms__categories`, `kms__articles`, `kms__article_feedback`, `kms__faqs`, `kms__sop_acknowledgements`, `kms__brands_suppliers` |
| **MIS** *(Management Information System)* | Dashboard MIS manajer (4 KPI, tren omset vs laba kotor, komposisi kanal, performa cabang, ringkasan ES), laporan Laba Rugi (P&L) & transaksi finance | `mis__daily_metrics`, `mis__executive_reports`, `mis__product_performance`, `mis__sales_summary` |
| **DSS** *(Decision Support System)* | Smart Restock berbasis **Hybrid AHP-TOPSIS** (5 kriteria, uji konsistensi CR ≤ 0,10, pagu anggaran, konversi item terpilih menjadi Draft PO, panel *"Lihat Perhitungan"* dapat dilipat) | `dss__criteria`, `dss__subcriteria_ranges`, `dss__ahp_matrices`, `dss__sessions`, `dss__topsis_results` |
| **ES** *(Expert System)* | **Gear Troubleshooter** pelanggan (`/troubleshoot`) dengan *forward chaining* multi-tahap + *Certainty Factor* dan penjelasan penalaran; pengelolaan basis aturan IF-THEN di `/admin/es-rules`; ringkasan diagnosis read-only pada verifikasi retur toko | `es__symptoms_facts`, `es__rules`, `es__conclusions`, `es__consultations` |
| **EIS** *(Executive Information System)* | Ringkasan eksekutif (scorecard KPI + prorata periode berjalan), drill-down 5 tingkat tersimpan di URL, peringatan dini & aturan alert (tab terpisah), pengelolaan target KPI dengan penguncian periode lama | Database `focalpoint_eis`: `eis_dim_*`, `eis_fact_*`, `eis_kpi_targets`, `eis_kpi_actuals`, `eis_alert_rules`, `eis_alerts`, `eis_etl_runs` |

### Sorotan Teknis per Modul

<details>
<summary><strong>1. Smart Restock DSS — Hybrid AHP-TOPSIS (`/manager/dss`)</strong></summary>

1. **Kriteria Multi-Dimensi (`C1`–`C5`)**:
   - `C1`: Kekritisan Stok Gudang (*Remaining Stock*, `cost`)
   - `C2`: Kecepatan Penjualan (*Sales Velocity*, `benefit`)
   - `C3`: Margin Keuntungan Kotor (*Gross Margin %*, `benefit`)
   - `C4`: Minat Pasar & Wishlist Filmmaker (*Market Demand*, `benefit`)
   - `C5`: Beban Modal Pengadaan (*Unit COGS*, `cost`)
2. **Pembobotan AHP & Matriks 5×5 (Skala Saaty 1–9)**:
   - *Sumber penilaian*: **asumsi tim berdasarkan prioritas operasional toko** (stok kritis dan kecepatan jual diprioritaskan di atas beban modal).

   | Kriteria | C1 | C2 | C3 | C4 | C5 | Bobot (*Eigenvector*) |
   |---|---:|---:|---:|---:|---:|---:|
   | **C1** | 1,000 | 2,000 | 2,000 | 2,000 | 3,000 | **33,95%** (`0,33948`) |
   | **C2** | 0,500 | 1,000 | 2,000 | 2,000 | 2,000 | **23,97%** (`0,23974`) |
   | **C3** | 0,500 | 0,500 | 1,000 | 2,000 | 2,000 | **18,42%** (`0,18418`) |
   | **C4** | 0,500 | 0,500 | 0,500 | 1,000 | 2,000 | **14,08%** (`0,14085`) |
   | **C5** | 0,333 | 0,500 | 0,500 | 0,500 | 1,000 | **9,58%** (`0,09575`) |

   - **Langkah perhitungan konsistensi**: normalisasi kolom matriks $A$ $\rightarrow$ rata-rata baris menjadi *eigenvector* $w$ $\rightarrow$ $\lambda_{\max} = \frac{1}{n}\sum \frac{(Aw)_i}{w_i} = 5{,}14680$ $\rightarrow$ $CI = \frac{\lambda_{\max} - n}{n - 1} = \frac{5{,}14680 - 5}{4} = 0{,}03670$ $\rightarrow$ dengan *Random Index* $RI_{n=5} = 1{,}12$, diperoleh **$CR = \frac{0{,}03670}{1{,}12} = 0{,}03277 \le 0{,}10$** (**Konsisten**).
3. **Perangkingan TOPSIS & Saran Restock**:
   - Normalisasi matriks keputusan $X \rightarrow R$, pembobotan $Y = w \cdot R$, penentuan solusi ideal positif ($A^+$) & negatif ($A^-$), jarak Euclidean ($D^+$, $D^-$), serta skor kedekatan ($V_i = \frac{D^-}{D^+ + D^-}$).
   - **Konstanta & rumus saran kuantitas restock**: histori penjualan **`90` hari**, *lead time* pemasok **`14` hari**, dan *safety stock* **`7` hari**:
     $$\text{kebutuhan} = \max\left(0,\ \left\lceil \frac{\text{penjualan 90 hari}}{90} \times (14 + 7) \right\rceil - \text{stok saat ini}\right)$$
   - SKU tanpa penjualan 90 hari terakhir tetap diranking oleh TOPSIS, namun diberi saran `0` (*"Tidak disarankan: belum ada penjualan"*) dan dikecualikan dari pembuatan **Draft PO**. Seluruh langkah matematis beserta matriks AHP tersedia pada bagian **Lihat Perhitungan** (dilipat secara default).

</details>

<details>
<summary><strong>2. Expert System — Gear Troubleshooter (`/troubleshoot` & `/admin/es-rules`)</strong></summary>

- **Mesin Inferensi (`backend/app/services/es_engine.py`)**: Forward chaining berbasis *working memory* (*match → fire → update WM* hingga *fixpoint*), resolusi konflik berdasarkan prioritas aturan, dan jaminan setiap aturan hanya menyala sekali.
- **Taksonomi Fakta 3 Lapis**: Gejala awal (`G_*`) → Hipotesis antara (`H_*`) → Diagnosis akhir (`D_*`).
- **Certainty Factor (MYCIN)**: Premis `AND` mengambil `min(CF)`, premis `OR` mengambil `max(CF)`, hasil `CF_premis × CF_rule`. Dua aturan dengan kesimpulan **sama** digabung dengan $CF_{lama} + CF_{baru} \cdot (1 - CF_{lama})$. Ambang aktivasi `CF ≥ 0.2`; bila tidak ada diagnosis memenuhi ambang, hasil dikembalikan sebagai `INCONCLUSIVE`.
- **Alur Terhubung**: Hasil Troubleshooter dapat ditindaklanjuti ke artikel KMS terkait atau diteruskan ke pengajuan retur (`/returns`) beserta kode sesinya untuk dibaca tim toko di `/store/returns`.

</details>

<details>
<summary><strong>3. Executive Information System (`/executive/*`)</strong></summary>

- **Ringkasan (`/executive`)**: Scorecard KPI vs target (indikator teks & status warna), perhitungan prorata untuk bulan berjalan, perbandingan periode sebelumnya, dan tren 12 bulan.
- **Drill-down (`/executive/drilldown`)**: Penelusuran berjenjang *Perusahaan → Cabang (termasuk kanal ONLINE) → Kategori → Merek → SKU* dengan state tersimpan di URL query string.
- **Peringatan (`/executive/alerts`)**: Tab **Peringatan** (tandai diketahui/selesai dengan jejak audit) dan tab **Aturan** (`?view=rules`) untuk konfigurasi ambang batas dan kanal notifikasi.
- **Target KPI (`/executive/targets`)**: Penetapan target bulanan perusahaan dan cabang; penyimpanan target memicu evaluasi ulang status KPI, sementara periode tertutup terkunci otomatis.

</details>

---

## Mulai Cepat

### Prasyarat
- **MySQL 8.0+ / MariaDB** (misalnya via XAMPP pada port `3306`)
- **Python 3.10+**
- **Node.js 18+** & **npm**

### Variabel Lingkungan

Konfigurasi backend dibaca oleh `backend/app/config.py` dari `backend/.env` (lihat `backend/.env.example`), dan frontend dari `frontend/.env`.

| Berkas | Variabel | Default | Keterangan |
|---|---|---|---|
| `backend/.env` | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` | `localhost`, `3306`, `root`, `""` | Koneksi server MySQL |
| `backend/.env` | `DB_NAME`, `EIS_DB_NAME` | `overtone_store`, `focalpoint_eis` | Database OLTP & data mart EIS |
| `backend/.env` | `JWT_SECRET_KEY`, `SECRET_KEY` | dev defaults | Kunci penandatanganan JWT & sesi Flask |
| `backend/.env` | `CORS_ORIGINS` | `http://localhost:5173,...` | Origin frontend yang diizinkan |
| `backend/.env` | `MAIL_SUPPRESS_SEND` | `true` | `true` mencatat email ke log server tanpa SMTP asli |
| `backend/.env` | `EIS_SCHEDULER_ENABLED` | aktif (`true`) | Set `false` untuk mematikan job ETL harian 01:00 WIB |
| `frontend/.env` | `VITE_API_BASE_URL` | `http://localhost:5000/api` | Base URL endpoint REST API |

### 1. Setup Backend & Database

```bash
cd backend

# Buat dan aktifkan virtual environment
python -m venv venv
# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Linux / macOS:
source venv/bin/activate

# Pasang dependensi Python
pip install -r requirements.txt

# Inisialisasi database OLTP (overtone_store) & data demo
python init_overtone_db.py

# Opsional: migrasi basis pengetahuan ES v2 pada database yang sudah berjalan
python migrate_es_v2.py

# Inisialisasi database kedua untuk EIS (focalpoint_eis) beserta histori simulasi 12 bulan
python init_eis_db.py --demo-history

# Jalankan server Flask REST API (http://127.0.0.1:5000)
python run.py
```

> [!TIP]
> Gunakan `python init_eis_db.py --reset --demo-history` bila hanya ingin mengulang database `focalpoint_eis` tanpa menyentuh data operasional di `overtone_store`.

### 2. Setup Frontend

Buka terminal baru dari akar proyek:

```bash
cd frontend
npm install
npm run dev
```

Aplikasi web dapat diakses di `http://localhost:5173`.

### 3. Pengujian & Verifikasi Build

```bash
# Uji unit mesin inferensi Expert System (chaining, CF, ambang, konflik)
cd backend
python -m unittest tests.test_es_engine -v

# Verifikasi query scorecard, drill-down, alert & rekonsiliasi EIS
python verify_eis_db.py

# Verifikasi build produksi frontend
cd ../frontend
npm run build
```

---

## Akun Demo

Database seeder (`backend/init_overtone_db.py`) menyediakan akun siap uji per peran dengan password standar `password123`.

| Peran | Email / Username | Password | Rute Utama |
|---|---|---|---|
| **Super Administrator** | `admin@focalpoint.pro` / `admin` | `password123` | `/admin/users`, `/admin/kms`, `/admin/es-rules`, `/admin/audit-logs` |
| **General Manager** | `manager@focalpoint.pro` / `manager` | `password123` | `/admin/mis`, `/manager/dss`, `/manager/catalog`, `/manager/bundles`, `/manager/po` |
| **Finance Controller** | `finance@focalpoint.pro` / `finance` | `password123` | `/finance/dashboard`, `/finance/po`, `/finance/refunds`, `/finance/transactions` |
| **Warehouse Lead** | `warehouse@focalpoint.pro` / `warehouse` | `password123` | `/warehouse/inventory`, `/warehouse/po`, `/warehouse/orders`, `/warehouse/returns` |
| **Store Showroom Staff** | `store@focalpoint.pro` / `store` | `password123` | `/store/pos`, `/store/tickets`, `/store/returns`, `/store/pickups` |
| **Owner / Executive (EIS)** | `owner@focalpoint.pro` / `owner` | `password123` | `/executive`, `/executive/drilldown`, `/executive/alerts`, `/executive/targets` |
| **Filmmaker / Customer** | `customer@focalpoint.pro` / `customer` | `password123` | `/`, `/products`, `/checkout`, `/orders`, `/wishlist`, `/track`, `/troubleshoot` |
| **Tamu (Guest Track)** | *(Tanpa Login)* | — | `/track` (Invoice + Email / No. WhatsApp) |

> [!NOTE]
> Staf internal masuk melalui `/internal/portal`, sedangkan pelanggan umum masuk melalui `/login` (keduanya mendukung tombol *1-Click Demo Login*). Data invoice historis demo tetap menggunakan awalan `INV-OVERTONE-…`, sedangkan transaksi baru berawalan `FP-`.

---

## Perombakan & Penyederhanaan

Proyek melalui tiga tahap perombakan dengan prinsip **"satu fitur inti yang solid per subsistem"**, memangkas fitur yang *overengineered*, memperbaiki bug interaksi, serta menurunkan kepadatan halaman internal.

### Keputusan per Subsistem (Dipertahankan vs. Dipangkas)

| Subsistem | Fitur Inti Dipertahankan | Dipangkas / Disederhanakan | Alasan Desain |
|---|---|---|---|
| **TPS** | Katalog & Master Katalog, checkout, lacak pesanan, retur pelanggan, POS, Click & Collect, gudang, bundling | **Rig Builder** dihapus; **Wishlist** (`/api/wishlist`) diperbaiki; **Simulator Clearance** digabung ke Master Katalog; alur approval produk diringkas | Rig Builder tidak terhubung ke checkout dan memecah fokus belanja; clearance lebih alami dikelola langsung pada baris SKU di Master Katalog |
| **OAS** | Manajemen staf & RBAC, absensi shift, notifikasi + outbox, audit log, tiket bantuan | **Live Chat & Floating Concierge** diganti form tiket + WhatsApp cabang di `/help`; **Mode shift** disatukan; **Ringkasan Sistem** admin dihapus | Menghapus endpoint terbuka tanpa autentikasi dan mengganti obrolan sinkron dengan tiket terstruktur (`/store/tickets`) |
| **KMS** | Artikel bantuan publik, SOP internal + konfirmasi baca + matriks kepatuhan, daftar merek & supplier | Tab **Basis Aturan Pakar** dipindahkan ke halaman ES terpisah (`/admin/es-rules`); `QuickSopWidget` dihapus | Memisahkan domain ES dari KMS agar batas antar subsistem konsisten pada navigasi |
| **MIS** | Dashboard MIS (manajer) + Laporan Laba Rugi (finance) | Angka pertumbuhan statis (`+14.5%`) dihapus; Dashboard MIS dipadatkan menjadi 4 KPI, 2 grafik, 1 tabel cabang, dan 1 kartu ES | Menampilkan hanya metrik hasil kalkulasi nyata dari transaksi tanpa duplikasi tabel |
| **DSS** | Smart Restock AHP-TOPSIS + konversi Draft PO | Tab **Riwayat Sesi**, ekspor CSV, dan badge *"ES: Reliable"* dihapus; tabel dibatasi **20 baris default** dan *"Lihat Perhitungan"* dilipat default | Menghilangkan pengulangan nama produk 3× per baris dan ratusan badge visual tanpa mengurangi transparansi rumus AHP-TOPSIS |
| **ES** | **Gear Troubleshooter** pelanggan (`/troubleshoot`) + pengelola aturan (`/admin/es-rules`) | **Diagnosa Garansi RMA** dinonaktifkan (`is_active = 0`), diganti checklist manual di `/store/returns` + tampilan read-only diagnosis Troubleshooter | Menghindari tumpang tindih dua basis aturan berbeda dan menghubungkan Troubleshooter langsung ke KMS serta alur retur |
| **EIS** | 4 halaman EIS (`Ringkasan`, `Drill-down`, `Peringatan`, `Target KPI`) | Bagian aturan peringatan dipisahkan menjadi tab **Aturan** di samping tab **Peringatan** (`/executive/alerts?view=rules`) | Mempertahankan integritas skema `focalpoint_eis` dan ETL sekaligus merapikan tata letak halaman |

### Perbandingan Sebelum & Sesudah

#### 1. Sisi Publik (Beranda, Header & Footer)
- **Sebelum**: Hero setinggi viewport penuh (`900 px`) mendorong katalog ke bawah lipatan layar; komponen *BrandTicker* & *Editorial* memuat klaim layanan yang tidak dijalankan backend; bug kondisi respons (`d.status === "success"`) menyembunyikan rail Paket Rig; drawer seluler tidak memiliki tombol keluar.
- **Sesudah**: Hero ringkas (`min(560px, 62vh)` desktop, `420px` mobile) menampilkan strip layanan dan kartu kategori pada layar awal; rail **Promo Clearance**, **Paket Rig**, **Terbaru**, dan **Terlaris** terisi dari API nyata; kolom pencarian tersedia di seluruh header publik; drawer mobile memuat Profil, Pesanan Saya, Wishlist, Notifikasi, dan Keluar; footer disederhanakan menjadi 4 kolom.

#### 2. Kepadatan Halaman Internal
Tabel internal diseragamkan menggunakan komponen bersama (`PageHeader`, `DataTable`, `RowActions`, `Drawer`) dengan paginasi 25 baris, maksimal 7 kolom, teks minimal `12 px`, status memakai `Badge` (angka menggunakan `tabular-nums` rata kanan), serta peninjauan detail melalui panel geser (`Drawer`).

| Halaman | Sebelum (Baseline Audit) | Sesudah (Struktur Terbaru) |
|---|---|---|
| **Master Katalog** (`/manager/catalog`) | `20.285 px` tinggi, 91 kartu bertumpuk + header tabel berulang, 369 tombol, 275 pill, 4 kartu KPI | 1 `DataTable` datar (7 kolom + aksi `⋯`, paginasi **25 baris/halaman**), tanpa kartu KPI, 1 tombol utama **Tambah Produk**, detail varian & clearance di `Drawer`/modal |
| **Smart Restock DSS** (`/manager/dss`) | `13.554 px` tinggi, 14 kolom, nama produk berulang 3×, 284 pill, jarak $D^+/D^-$ selalu terbuka, 96 checkbox | 1 halaman terfokus: 5 bobot + CR (modal matriks), default **20 baris teratas** (7 kolom + checkbox) dengan plafon anggaran & 1 tombol utama **Buat Draft PO**, **Lihat Perhitungan** dilipat default |
| **Merek & Supplier** (`/manager/suppliers`) | `3.260 px` tinggi, grid kartu 27 merek, 58 tombol | 1 `DataTable` datar 6 kolom + aksi `⋯`, paginasi 25 baris, form tambah/ubah via `Drawer` |
| **Paket Bundling** (`/manager/bundles`) | 4 kartu KPI + grid kartu besar | Tanpa kartu KPI, 1 `DataTable` datar 7 kolom + aksi `⋯`, paginasi 25 baris, detail & guardrail margin di `Drawer` |
| **Alur PO** *(Approval, Pembayaran, Gudang)* | Kartu KPI di tiap halaman, status kosong (`"-"`), tombol aksi tampil di semua baris | Tanpa kartu KPI, helper status konsisten (`poStatus.js`), aksi terbatas pada status yang valid, filter default ke item perlu tindakan, detail di `Drawer` |
| **Audit Log & Rekap Shift** | 4 KPI di Audit Log, timestamp UTC, modal diff, mode Online CS tercampur | 2 KPI ringkas di Audit Log, Diff State di `Drawer`; waktu **WIB** seragam; shift `> 14 jam` ditandai *Tidak check-out* dan dikeluarkan dari total jam |

---

## Struktur Proyek

```text
Ticksy V4/
├── assets/
│   └── focalpoint-banner-animated.svg      # Banner SVG untuk README repositori
├── backend/
│   ├── app/
│   │   ├── api/                            # 22 modul REST API (admin, auth, clearance, dss, eis, es, finance, kms, manager, mis_*, notifications, orders, po, products, returns, store, uploads, warehouse, wishlist)
│   │   ├── models/                         # Model ORM (models.py, mis_models.py, eis_models.py)
│   │   ├── providers/                      # Integrasi WhatsApp API & mock simulator
│   │   ├── services/                       # Outbox worker, template notifikasi, es_engine, es_knowledge_base, layanan ETL/KPI/Alert EIS
│   │   ├── audit.py                        # Append-only audit logger (oas__audit_logs)
│   │   ├── config.py                       # Konfigurasi multi-bind MySQL, JWT, CORS, mail
│   │   ├── documents.py                    # Utilitas pembuatan dokumen PDF
│   │   ├── extensions.py                   # Inisialisasi SQLAlchemy & JWTManager
│   │   ├── mis_service.py                  # Agregasi metrik MIS
│   │   ├── notifications.py                # Engine notifikasi internal & outbox
│   │   ├── security.py                     # Dekorator RBAC & validasi token
│   │   └── serializers.py                  # Serializer payload API
│   ├── tests/test_es_engine.py             # Unit test mesin inferensi ES (17 skenario)
│   ├── init_overtone_db.py                 # Seeder utama database overtone_store
│   ├── init_eis_db.py                      # Seeder & builder data mart focalpoint_eis
│   ├── migrate_es_v2.py                    # Migrasi basis pengetahuan ES v2 tanpa reset DB
│   ├── verify_eis_db.py                    # Verifikasi query V1–V10 & rekonsiliasi EIS
│   ├── verify_database_integrity.py        # Pemeriksaan integritas tabel OLTP
│   ├── requirements.txt                    # Dependensi Python backend
│   └── run.py                              # Entry point server Flask
├── frontend/
│   ├── public/hero/                        # Aset gambar & frame showcase beranda
│   ├── src/
│   │   ├── auth/                           # AuthContext, tokenStorage & ProtectedRoute
│   │   ├── components/
│   │   │   ├── es/                         # Skala CF & jejak penalaran ES
│   │   │   ├── hero/                       # Hero, HeroContent, HeroNavbar, hero.css
│   │   │   ├── home/                       # TrustStrip, CategoryTiles, ProductRail, BundleShowcase, ShowroomStrip
│   │   │   ├── kms/                        # Komponen artikel & SOP KMS
│   │   │   ├── layout/                     # Header, Footer, InternalLayout, NotificationBell, internalNav.js
│   │   │   ├── profile/                    # ProfileModal
│   │   │   ├── support/                    # Komponen dukungan pelanggan
│   │   │   └── ui/                         # Primitif UI (Badge, Button, Card, ConfirmDialog, DataTable, Drawer, EmptyState, Modal, PageHeader, RowActions, Skeleton, ToastProvider)
│   │   ├── pages/
│   │   │   ├── admin/                      # AuditLogs, UserManagement, KmsManager, EsRuleManager
│   │   │   ├── customer/                   # Home, Catalog, ProductDetail, Checkout, MyOrders, OrderTracking, Wishlist, Showrooms, CustomerReturns, GearTroubleshooter, Knowledge
│   │   │   ├── dss/                        # SmartRestockDSS (Hybrid AHP-TOPSIS)
│   │   │   ├── executive/                  # ExecutiveOverview, ExecutiveDrilldown, ExecutiveAlerts, ExecutiveTargets, eis_api.js
│   │   │   ├── finance/                    # FinanceReports (P&L), FinancePoPayments, FinanceRefunds, FinanceTransactions
│   │   │   ├── internal/                   # InternalSopPortal
│   │   │   ├── manager/                    # ManagerCatalog, ManagerSuppliers, ManagerBundles, PoApproval, StaffShiftRecap
│   │   │   ├── MIS/                        # Dashboard, MisRevenueChart, ProductAnalytics, mis_api.js
│   │   │   ├── notifications/              # Inbox notifikasi internal
│   │   │   ├── store/                      # ShowroomPOS, StoreTickets, StoreReturns, ClickAndCollect, StoreStockLookup, StaffAttendanceGate
│   │   │   └── warehouse/                  # Inventory, InventoryLogs, PurchaseOrders, DeliveryOrders, WarehouseReturns, Transfers
│   │   ├── styles/                         # globals.css & theme.css
│   │   ├── utils/                          # format.js, poStatus.js, printInvoice.js, printPurchaseOrder.js
│   │   ├── App.jsx                         # Definisi rute publik & internal
│   │   └── main.jsx                        # Entry point React DOM
│   ├── package.json                        # Dependensi Node.js & skrip Vite
│   └── vite.config.js                      # Konfigurasi bundler Vite
├── PEROMBAKAN_UX_FITUR.md                  # Spesifikasi & catatan audit 3 tahap perombakan UX
├── .gitignore                              # Pengecualian file lokal, env, dan cache
└── README.md                               # Dokumentasi repositori Focalpoint.pro
```
