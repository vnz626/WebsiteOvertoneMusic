# Naskah Demo Sidang — Focalpoint.pro

Dokumen panduan demo langsung (*live demo*) sistem informasi ritel omnichannel **Focalpoint.pro** (kamera sinema, lensa, & perangkat produksi) untuk presentasi mata kuliah **Manajemen Sistem Informasi (MSI)**. Seluruh angka, kode rute, dan hasil pada naskah ini berasal dari pengujian langsung (*end-to-end*) terhadap aplikasi dan database aktif.

---

## 1. Persiapan (5 Menit Sebelum Demo)

1. **Nyalakan MySQL (XAMPP)**
   - Pastikan service MySQL berjalan di port `3306` (`focalpoint_db` untuk operasional & `focalpoint_eis` untuk data warehouse eksekutif).
   - Cek cepat: `.\xampp\mysql\bin\mysqladmin.exe -u root ping` atau buka XAMPP Control Panel → **Start MySQL**.
2. **Jalankan Backend (Flask)**
   ```powershell
   cd backend
   .\venv\Scripts\python.exe run.py
   ```
   Backend berjalan di `http://127.0.0.1:5000`.
3. **Jalankan Frontend (Vite + React)**
   ```powershell
   npm --prefix frontend run dev
   ```
   Frontend berjalan di `http://127.0.0.1:5173`.
4. **Refresh Data EIS sebelum penguji datang**
   - Buka `http://127.0.0.1:5173/internal/portal`, login sebagai **Owner / Executive (`owner@focalpoint.pro` / `password123`)**.
   - Pada `/executive`, klik tombol **Refresh Data** (`POST /api/eis/etl/run`) agar ringkasan *data warehouse* mutakhir sinkron dengan transaksi TPS terbaru (durasi normal ±350 ms).
5. **Daftar Akun Demo (Password semua akun: `password123`)**

   | Role | Email Login | Username | Halaman Mendarat |
   |---|---|---|---|
   | Pelanggan (Publik) | `customer@focalpoint.pro` | — | `/` & `/products` |
   | Operational Staff (Toko) | `store@focalpoint.pro` | `store` | `/store/pos` |
   | Warehouse Lead | `warehouse@focalpoint.pro` | `warehouse` | `/warehouse/inventory` |
   | Finance Controller | `finance@focalpoint.pro` | `finance` | `/finance/dashboard` |
   | General Manager | `manager@focalpoint.pro` | `manager` | `/admin/mis` |
   | Super Admin | `admin@focalpoint.pro` | `admin` | `/admin/users` |
   | Owner / Executive (EIS) | `owner@focalpoint.pro` | `owner` | `/executive` |

---

## 2. Alur Demo Per Subsistem (±1–2 Menit Per Subsistem)

### 2.1 TPS — Transaction Processing System (Omnichannel Checkout & Click & Collect)
- **Akun:** `customer@focalpoint.pro` → lalu `store@focalpoint.pro`
- **Halaman:** `/products` → `/checkout` → `/store/pickups` & `/warehouse/logs`
- **Langkah & Klik:**
  1. Buka `/products`, pilih **Sony FX3 Cinema Line Full-Frame Camera** (varian *Body Only + XLR Handle Unit*, SKU `SONY-FX3-BODY`, harga `Rp 63.999.000`). Catat stok saat ini (mis. `5 unit`).
  2. Klik **Beli Sekarang**, masuk ke `/checkout`, pilih pemenuhan **Click & Collect (Ambil di Showroom)** pada cabang **Focalpoint.pro — Senayan City**, isi data pembeli, lalu klik **Bayar & Buat Pesanan** (`POST /api/orders`).
  3. Catat **Nomor Invoice** (contoh hasil uji: `FP-20261202-FC3CB9`) dan **Kode Pickup** (`PICKUP-1EDA6277`). Klik **Cetak E-Invoice / Unduh PDF** (`GET /api/orders/<invoice>/invoice` menghasilkan PDF ±5,9 KB bertata letak hemat tinta).
  4. Pindah ke tab staf toko (`store@focalpoint.pro`) → buka **Click & Collect** (`/store/pickups`), masukkan kode pickup, klik **Verifikasi** (`POST /api/store/pickups/verify`), lalu klik **Serahkan Barang** (`POST /api/store/pickups/<id>/handover`).
  5. Buka **Log Mutasi Stok** (`/warehouse/logs` atau lihat di Kartu Stok) untuk menunjukkan stok `SONY-FX3-BODY` berkurang otomatis `-1` (`5 → 4`) disertai log mutasi `sale_online`.
- **Hasil Nyata Teramati:** Pesanan berstatus `completed`, stok berkurang atomik tanpa *race condition*, log mutasi `InventoryLog` tercatat (`qty: -1`), dan invoice PDF A4 terunduh valid (`%PDF-1.4`).
- **Kalimat Penjelas MSI:** *"Ini adalah **Transaction Processing System (TPS)** karena sistem mencatat transaksi bisnis harian secara real-time dan atomik—pembayaran, pemotongan stok fisik, pembuatan kode ambil, hingga rekam jejak mutasi gudang pada level operasional paling dasar."*

---

### 2.2 OAS — Office Automation System (Shift Staf, Notifikasi & Audit Log)
- **Akun:** `store@focalpoint.pro` → `admin@focalpoint.pro`
- **Halaman:** `/store/pos` (Check-in Shift), `/internal/notifications`, `/admin/audit-logs`
- **Langkah & Klik:**
  1. Login sebagai `store@focalpoint.pro`. Di halaman `/store/pos`, buka gate/widget **Shift Kasir**, pilih *Shift Pagi*, masukkan kas awal `Rp 1.500.000`, lalu klik **Check-in Shift** (`POST /api/store/shift/clock-in`).
  2. Klik ikon **Lonceng Notifikasi** di header kanan atau buka `/internal/notifications` untuk melihat kotak masuk notifikasi operasional real-time dengan stempel waktu WIB (`formatRelative` & `formatDateTime`).
  3. Login sebagai `admin@focalpoint.pro`, buka **Audit Log** (`/admin/audit-logs`) untuk memantau jejak aktivitas staf (`LOGIN_STAFF_SUCCESS`, serah-terima barang, hingga perubahan target).
- **Hasil Nyata Teramati:** Check-in mengembalikan `201 Berhasil check-in di Focalpoint.pro — Senayan City` dan menambah rekap di `/manager/shifts`; pusat notifikasi dan audit log tampil terstruktur dengan filter pencarian & waktu WIB.
- **Kalimat Penjelas MSI:** *"Ini merupakan **Office Automation System (OAS)** karena menggantikan koordinasi dan administrasi manual kantor (absensi shift kasir, penyebaran notifikasi tugas lintas divisi, dan pencatatan jejak audit pegawai) menjadi alur kerja digital terotomatisasi."*

---

### 2.3 KMS — Knowledge Management System (Bantuan Pelanggan & SOP Kepatuhan Internal)
- **Akun:** Publik (`/help`), `store@focalpoint.pro` (`/store/sop`), `admin@focalpoint.pro` (`/admin/kms`)
- **Halaman:** `/help` → `/store/sop` → `/admin/kms`
- **Langkah & Klik:**
  1. Buka `/help` sebagai pelanggan untuk melihat 10 artikel pengetahuan kamera publik (contoh: *"Kamera Mati Saat Merekam: Overheat & Masalah Baterai"*).
  2. Masuk sebagai `store@focalpoint.pro`, buka **SOP Kerja** (`/store/sop`). Pilih dokumen `SOP-GEN-001`, klik **Baca SOP** (terbuka di *Drawer* pembaca), lalu klik **Tandai Telah Dibaca & Dipahami** (`POST /api/kms/internal-sops/<id>/acknowledge`).
  3. Masuk sebagai `admin@focalpoint.pro`, buka **KMS & SOP** (`/admin/kms`), lalu buka tab **Matriks Kepatuhan SOP** (`/api/kms/admin/sop-compliance`) untuk menunjukkan persentase staf yang sudah menandatangani versi SOP terbaru.
- **Hasil Nyata Teramati:** Portal menampilkan 4 SOP internal dan 10 artikel publik; konfirmasi `SOP-GEN-001 (v1)` tercatat permanen ke database dengan timestamp WIB.
- **Kalimat Penjelas MSI:** *"Ini adalah **Knowledge Management System (KMS)** karena mendokumentasikan, mendistribusikan, dan menjaga pengetahuan eksplisit perusahaan—baik pengetahuan purnajual untuk pelanggan maupun prosedur kerja baku (SOP) dengan kontrol versi dan pelacakan kepatuhan staf."*

---

### 2.4 ES — Expert System (Gear Troubleshooter Berbasis Forward Chaining & Certainty Factor)
- **Akun:** Pelanggan / Publik (tanpa wajib login) + `admin@focalpoint.pro`
- **Halaman:** `/troubleshoot` → `/admin/es-rules`
- **Langkah & Klik:**
  1. Buka `/troubleshoot`, pilih keluhan awal **"Kamera mati sendiri saat merekam"** (`G_MATI_SAAT_REKAM`, skala *Yakin 1.0*).
  2. Pada pertanyaan lanjutan adaptif, jawab *Yakin (1.0)* untuk **"Body sangat panas"** (`G_BODY_PANAS`) dan **"Merekam 4K 60p/120p"** (`G_REKAM_4K_HFR`).
  3. Klik **Lihat Hasil Diagnosis** (`POST /api/es/troubleshoot/result`), lalu buka bagian **Jejak Penalaran (Inference Trace)**.
  4. Tunjukkan pula `/admin/es-rules` (akun `admin@focalpoint.pro`) di mana 31 rule aktif `IF-THEN` dikelola.
- **Hasil Nyata Teramati:**
  - Status: `DIAGNOSED` (kode sesi contoh: `ES-TS-3B3141B137`).
  - Rule yang menyala berantai (*Forward Chaining*):
    - Langkah 1: Rule `TS-01` (*Mati saat rekam + body panas*, CF rule `0.80`) → menyimpulkan hipotesis `H_THERMAL` (`CF = 0.80`).
    - Langkah 2: Rule `TS-02` (*Thermal + mode rekam berat*, CF rule `0.85`) menggunakan `H_THERMAL` + `G_REKAM_4K_HFR` → menyimpulkan diagnosis akhir **`D_OVERHEAT_SETTING` (*Overheat karena mode rekam berat*)** dengan **CF gabungan `0.68`**.
- **Kalimat Penjelas MSI:** *"Ini merupakan **Expert System (ES)** karena meniru penalaran teknisi kamera ahli menggunakan basis aturan IF-THEN (31 aturan), inferensi maju (forward chaining), dan penghitungan tingkat keyakinan (Certainty Factor) hingga menghasilkan diagnosis plus rekomendasi artikel KMS terkait."*

---

### 2.5 MIS — Management Information System (Laporan Penjualan & Laba Kotor Teragregasi)
- **Akun:** `manager@focalpoint.pro` atau `finance@focalpoint.pro`
- **Halaman:** `/admin/mis` & `/finance/dashboard`
- **Langkah & Klik:**
  1. Login sebagai `manager@focalpoint.pro`, sistem langsung mendarat di **Dashboard MIS** (`/admin/mis`) yang memuat kartu **Perlu Tindakan** (PO menunggu persetujuan & SKU prioritas restock).
  2. Amati ringkasan **Total Pendapatan**, **Laba Kotor (Gross Profit)**, dan **Margin Kotor (%)**, lalu gulir ke grafik **Tren Pendapatan & Tiket/Penjualan** serta tabel performa produk (klik satu produk untuk membuka `/admin/mis/products/:id`).
  3. Buka juga akun `finance@focalpoint.pro` → `/finance/dashboard` untuk melihat laporan **Pendapatan vs HPP & Laba Kotor** per kanal.
- **Hasil Nyata Teramati (pasca-transaksi TPS uji):**
  - Total Revenue: `Rp 1.265.716.000`
  - Total HPP (COGS): `Rp 1.010.147.060`
  - Laba Kotor (Gross Profit): `Rp 255.568.940` (`20,19%` margin kotor, dari `28` pesanan lunas & `30` unit terjual).
- **Kalimat Penjelas MSI:** *"Ini adalah **Management Information System (MIS)** karena merangkum ribuan baris data transaksional TPS menjadi laporan periodik terstruktur (omset, HPP, margin kotor, dan performa produk) bagi manajer menengah untuk pengendalian operasional harian."*

---

### 2.6 DSS — Decision Support System (Prioritas Restock AHP–TOPSIS & Draft PO)
- **Akun:** `manager@focalpoint.pro`
- **Halaman:** `/manager/dss`
- **Langkah & Klik:**
  1. Buka **Smart Restock (DSS)** (`/manager/dss`).
  2. Pada tab **Konfigurasi Bobot AHP**, tunjukkan 5 kriteria beserta bobot eigen dan **Consistency Ratio (`CR = 0.00 <= 0.10`, Konsisten)**:
     - `C1` Sisa Stok (`0.30`), `C2` Volume Penjualan (`0.25`), `C3` Margin Kontribusi (`0.20`), `C4` Kecepatan Permintaan (`0.15`), `C5` Biaya Modal/COGS (`0.10`).
  3. Masukkan **Batas Anggaran Pengadaan** `150000000` (`Rp 150.000.000`), klik **Jalankan Simulasi TOPSIS** (`POST /api/dss/run-simulation`).
  4. Buka tab **Lihat Perhitungan (Audit Matriks)** untuk menunjukkan matriks keputusan mentah $X$, ternormalisasi terbobot $Y$, serta solusi ideal positif $A^+$ dan negatif $A^-$.
  5. Klik **Buat Draft PO Otomatis** (`POST /api/dss/sessions/<id>/generate-po`) untuk menghasilkan draft Purchase Order ke sistem pengadaan.
- **Hasil Nyata Teramati (sesi `DSS-202612-B85D`):**
  - Peringkat #1: `SONY-FX3-BODY` (*Sony FX3*, skor preferensi `0.9254`, rekomendasi `11 unit`, melebihi sisa kuota anggaran tunggal `Rp 150 jt` sehingga `is_within_budget = False`).
  - Peringkat #2: `RODE-WIRELESS-PRO-WIRELESS-M-STD` (*Rode Wireless PRO*, skor `0.3783`, `4 unit`, **Masuk Anggaran PO**).
  - Peringkat #3: `SENNHEISER-MKH-416-SHOTGUN-M-STD` (*Sennheiser MKH 416*, skor `0.2936`, `3 unit`, **Masuk Anggaran PO**).
  - Ideal Positif $A^+$ = `[0.0, 0.21878, 0.02092, 0.06007, 0.00045]`; Ideal Negatif $A^-$ = `[0.05713, 0.0, 0.01661, 0.00501, 0.04458]`.
  - Klik Generate PO menghasilkan **6 Draft PO** langsung ke modul Procurement Manager/Warehouse.
- **Kalimat Penjelas MSI:** *"Ini adalah **Decision Support System (DSS)** karena membantu manajer menyelesaikan masalah keputusan semi-terstruktur (memilih SKU mana yang paling mendesak di-restock dalam batasan anggaran modal terbatas) dengan memadukan pemodelan multikriteria AHP dan perankingan TOPSIS yang hasilnya transparan dapat diaudit."*

---

### 2.7 EIS — Executive Information System (Scorecard Strategis, Drill-Down, Alert & Target)
- **Akun:** `owner@focalpoint.pro`
- **Halaman:** `/executive` → `/executive/drilldown` → `/executive/alerts` → `/executive/targets`
- **Langkah & Klik:**
  1. Login sebagai `owner@focalpoint.pro`, mendarat di **Ringkasan Eksekutif** (`/executive`). Tunjukkan kartu KPI dengan status lampu lalu lintas (*Hijau / Kuning / Merah*), panel **Butuh Perhatian**, dan banner sumber data.
  2. Klik **Refresh Data** untuk menjalankan ETL sinkronisasi (`POST /api/eis/etl/run`).
  3. Ubah periode ke `2026-11` (periode penuh 1 bulan), lalu klik nilai **Omset Penjualan (REVENUE)** untuk melakukan **Drill-Down** ke `/executive/drilldown?metric=REVENUE&level=branch&period=2026-11`. Tunjukkan perbandingan kinerja tiap cabang vs target.
  4. Buka **Peringatan Dini (Alerts)** (`/executive/alerts`), pilih salah satu alert kritis/terbuka, lalu lakukan tindak lanjut (**Tandai Ditinjau / Selesai**).
  5. Buka **Target KPI** (`/executive/targets`), tunjukkan periode historis terkunci (`< 2026-11` bertanda gembok) dan ubah satu nilai target pada periode editable (`>= 2026-11`) untuk melihat penyimpanan *inline* dan penghitungan ulang status otomatis.
- **Hasil Nyata Teramati:**
  - ETL Refresh selesai dalam `348 ms` (`rows_loaded = 502`, `kpi_rows = 186`).
  - Scorecard `2026-11`: `REVENUE` `Rp 692.166.000` vs target `Rp 838.300.000` (`82,57%` — **Merah**); `RMA_RATE` `4,08%` vs maks `2,4%` (**Merah**); `DEADSTOCK_VALUE` `Rp 7,194 M` (**Merah**); `ORDERS` `49` vs `43` (`113,95%` — **Hijau**).
  - Drill-down cabang `2026-11` menemukan cabang *underperform*: **PIK Avenue** (`Rp 58.539.000`, capaian `50,16%` — Merah), **Seminyak Bali** (`Rp 80.440.000`, `52,03%` — Merah), dan **Tunjungan Plaza 6** (`Rp 76.740.000`, `54,93%` — Merah), kontras dengan kanal **Online** (`Rp 262.078.000`, `110,72%` — Hijau).
  - Terdapat `12` alert berstatus *open*; target periode editable (`>= 2026-11`) berhasil diperbarui melalui `PUT /api/eis/targets/<id>`.
- **Kalimat Penjelas MSI:** *"Ini adalah **Executive Information System (EIS)** karena menyajikan ringkasan kinerja perusahaan jangka strategis dalam satu layar yang dapat digali ke bawah (drill-down) hingga akar masalah cabang/produk, disertai deteksi anomali otomatis (exception reporting/alert) dari basis data analitik terpisah untuk level direksi/pemilik."*

---

## 3. Benang Merah Integrasi (Satu Transaksi Lintas Modul)

Untuk membuktikan bahwa ketujuh subsistem terintegrasi penuh (bukan aplikasi terpisah yang statis), tunjukkan alur **satu transaksi yang sama persis**:

| Tahap | Modul | Aksi / Endpoint | Angka / Status Nyata (Hasil Uji Langsung) |
|---|---|---|---|
| **1. Input Transaksi** | **TPS** | Pelanggan membeli 1× Sony FX3 Body (`SONY-FX3-BODY`) metode *Click & Collect* (`POST /api/orders`) | Invoice **`FP-20261202-FC3CB9`**, Nilai **`+Rp 63.999.000`**, Kode Pickup `PICKUP-1EDA6277` |
| **2. Mutasi Stok & Penyerahan** | **TPS + Gudang/Toko** | Pemotongan stok atomik & serah-terima showroom (`POST /api/store/pickups/<id>/handover`) | Stok varian `SONY-FX3-BODY` turun **`5 → 4` (`-1`)**; `InventoryLog #324` (`sale_online`, `-1`); status pesanan `completed` |
| **3. Agregasi Manajerial** | **MIS** | Manajer / Finance membuka `/admin/mis` (`GET /api/mis/dashboard/summary`) | Total Revenue naik persis **`+Rp 63.999.000`** (dari `Rp 1.201.717.000` → **`Rp 1.265.716.000`**) |
| **4. Konsolidasi Eksekutif** | **EIS** | Owner menekan **Refresh Data** (`POST /api/eis/etl/run`) di `/executive` (`2026-12`) | KPI `REVENUE` periode `2026-12` naik persis **`+Rp 63.999.000`** (dari `Rp 447.993.000` → **`Rp 511.992.000`**) |

> **Poin kunci untuk penguji:** Kenaikan omset di **TPS**, **MIS**, dan **EIS** identik hingga rupiah terakhir (`+Rp 63.999.000`) setelah ETL dijalankan.

---

## 4. Antisipasi Pertanyaan Penguji & Jawaban Singkat

1. **Dari mana asal bobot kriteria AHP di modul DSS?**
   - Bobot dihitung dari matriks perbandingan berpasangan 5 kriteria (`C1` Stok, `C2` Penjualan, `C3` Margin, `C4` Demand, `C5` Harga Modal) oleh Manager melalui tab *Konfigurasi Bobot AHP*. Sistem menghitung eigen vector dan wajib memvalidasi **Consistency Ratio (`CR <= 0.10`)** agar penilaian subjektif manajer tetap konsisten secara matematis sebelum dipakai TOPSIS.
2. **Mengapa EIS memiliki database terpisah (`focalpoint_eis`)?**
   - Mengikuti arsitektur OLTP vs OLAP: database utama (`focalpoint_db`) dioptimalkan untuk transaksi tulis cepat (*TPS*), sedangkan `focalpoint_eis` menyimpan skema bintang/ringkasan agregasi (*fact/dimension tables*) hasil proses ETL sehingga query *drill-down* eksekutif berat tidak mengunci atau melambatkan transaksi kasir/checkout.
3. **Apa beda mendasar MIS dan EIS di aplikasi ini?**
   - **MIS** berfokus pada pelaporan manajerial operasional saat ini (daftar produk terlaris, stok per varian, laba kotor & HPP harian untuk General Manager & Finance). **EIS** berorientasi keputusan strategis eksekutif/owner: membandingkan capaian KPI perusahaan terhadap **Target bulanan**, menampilkan **alert pengecualian (merah/kuning)**, tren historis 12 bulan, dan **drill-down** cabang/kategori/produk.
4. **Mengapa Expert System (ES) hanya satu modul/domain?**
   - Ruang lingkup domain masalah paling bernilai tinggi pada ritel kamera adalah **Gear Troubleshooter** purnajual (diagnosis kendala teknis kamera seperti *overheat*, baterai, kartu memori, fokus, dan gimbal). Basis pengetahuannya dibuat *data-driven* (31 rule di tabel database) sehingga admin dapat menambah domain atau rule baru tanpa mengubah kode mesin inferensi.
5. **Data mana yang sintetis vs data transaksi operasional nyata?**
   - Data katalog produk (91 SKU kamera/lensa/aksesoris), akun pengguna, rule ES, SOP KMS, serta seluruh transaksi order/retur/PO yang dibuat saat demo adalah **data operasional nyata** di `focalpoint_db`. Data historis bulanan EIS masa lalu (*12 bulan sebelum operasional berjalan*) menggunakan **data simulasi sintetis berpenanda (`is_synthetic = 1`, seed 42)** agar grafik tren & analisis *Year-over-Year/MoM* pada EIS dapat didemonstrasikan; aplikasi menampilkan banner penanda eksplisit whenever periode yang dilihat mengandung data sintetis.

---

## 5. Rencana Cadangan (Contingency Plan)

- **Jika Vite dev server bermasalah (`npm run dev` gagal):**
  - Gunakan hasil build statis yang sudah terkompilasi atau jalankan ulang `npm --prefix frontend run build` dan sajikan via `npm --prefix frontend run preview -- --port 5173`.
- **Jika API Backend tidak merespons atau port 5000 terkunci:**
  - Cek apakah proses Python lama masih memegang port 5000 (`Stop-Process -Name python -Force`), pastikan service **MySQL (port 3306)** aktif di XAMPP, lalu jalankan kembali `.\venv\Scripts\python.exe run.py` dari folder `backend/`.
- **Jika data EIS kosong atau grafik tren 12 bulan tidak tampil:**
  - Jalankan inisialisasi & backfill histori sintetis khusus database EIS (tidak menyentuh `focalpoint_db` operasional):
    ```powershell
    cd backend
    .\venv\Scripts\python.exe init_eis_db.py --demo-history
    ```
  - Jika perlu mengulang database EIS dari awal:
    ```powershell
    .\venv\Scripts\python.exe init_eis_db.py --reset --demo-history
    ```
  - Verifikasi integritas tabel EIS dengan:
    ```powershell
    .\venv\Scripts\python.exe verify_eis_db.py
    ```
- **Jika koneksi internet kampus/lokasi sidang lambat:**
  - Seluruh gambar katalog dan aset statis (`cities/*.webp`, `hero/*.webp`) disimpan lokal di `frontend/public/` (< 200 KB per berkas) dan bundle JS sudah di-split per route; hanya font Google Fonts yang fallback otomatis ke `system-ui, sans-serif` bila offline.
