# Arahan Implementasi Subsistem EIS (Executive Information System)

> Proyek: **Focalpoint.pro / Ticksy V4**
> Cakupan fitur: **(1) KPI Scorecard vs Target**, **(2) Drill-down bertingkat**, **(3) Exception Reporting / Early Warning**
> Syarat tugas: **minimal 2 database** → database utama `overtone_store` (sudah ada) + database baru **`focalpoint_eis`** khusus EIS.

Pengerjaan dibagi 2 tahap:

| Tahap | Isi | Target |
|---|---|---|
| **Tahap 1** | Database kedua `focalpoint_eis`: koneksi multi-database, tabel, data master, ETL awal, verifikasi query | **Hari ini** |
| **Tahap 2** | API EIS, scheduler, alert, role executive di UI, halaman frontend `/executive` | Berikutnya |

---

## 0. Konsep: Kenapa EIS Pakai Database Terpisah

Database utama (`overtone_store`) adalah **database operasional (OLTP)**: dioptimalkan untuk transaksi harian (checkout, POS, retur). EIS butuh **database analitik (data mart)** yang:

- berisi data **ringkasan/agregat**, bukan transaksi mentah → query dashboard eksekutif cepat;
- disusun dengan **star schema** (tabel fakta + tabel dimensi) → *drill-down* tinggal ganti `GROUP BY`;
- menyimpan **target KPI, hasil hitung KPI, aturan alert, dan histori alert** yang memang bukan urusan transaksi;
- diisi lewat proses **ETL** (Extract dari `overtone_store` → Transform → Load ke `focalpoint_eis`).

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

Aturan penting:
- **Tidak ada foreign key lintas database.** Relasi ke data utama disimpan sebagai `source_*_id` (angka biasa).
- EIS **tidak pernah menulis** ke `overtone_store`, kecuali satu perubahan kecil yang disengaja: penambahan role `executive` (§1.8).
- Prefix tabel EIS: `eis_` (database-nya sudah terpisah, jadi tidak perlu `eis__`).

---

# TAHAP 1 — Database Kedua `focalpoint_eis`

## 1.1 Sebelum mulai

1. `git add -A && git commit -m "snapshot sebelum EIS"`
2. Backup `overtone_store` lewat phpMyAdmin (Export).
3. ⚠️ **JANGAN menjalankan `init_overtone_db.py` lagi** kecuali memang mau reset. Script itu menghapus SEMUA tabel di `overtone_store` (baris ±412–418). Database EIS punya script sendiri (§1.6) yang **tidak menyentuh** database utama.

## 1.2 Konfigurasi multi-database (Flask-SQLAlchemy binds)

Flask-SQLAlchemy 3.1 (sudah ada di `requirements.txt`) mendukung banyak database lewat `SQLALCHEMY_BINDS`. Tidak perlu library baru.

**`backend/.env` dan `backend/.env.example`**, tambahkan:
```
EIS_DB_NAME=focalpoint_eis
```

**`backend/app/config.py`**, tambahkan setelah `DB_NAME`:
```python
EIS_DB_NAME = os.environ.get("EIS_DB_NAME", "focalpoint_eis")
```
dan di dalam `class Config`:
```python
SQLALCHEMY_BINDS = {
    "eis": os.environ.get(
        "EIS_DATABASE_URL",
        f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{EIS_DB_NAME}",
    ),
}
```

Semua model EIS memakai `__bind_key__ = "eis"`, sehingga otomatis tersimpan di `focalpoint_eis`. Model lama tanpa `__bind_key__` tetap ke `overtone_store`.

## 1.3 File baru

| File | Isi |
|---|---|
| `backend/app/models/eis_models.py` | Semua model EIS (§1.4), masing-masing `__bind_key__ = "eis"` |
| `backend/app/services/eis_etl.py` | Fungsi ETL: extract dari `overtone_store` → load ke `focalpoint_eis` (§1.5). Dipakai ulang oleh scheduler di Tahap 2 |
| `backend/app/services/eis_kpi.py` | Fungsi hitung KPI → isi `eis_kpi_actuals` (§1.5 langkah 6). Dipakai ulang di Tahap 2 |
| `backend/init_eis_db.py` | Script mandiri: buat database `focalpoint_eis`, buat tabel, seed master, jalankan ETL awal (§1.6) |
| `backend/verify_eis_db.py` | Script verifikasi query drill-down/scorecard/alert (§1.7) |

Daftarkan model di `backend/app/models/__init__.py` (import dari `.eis_models`) supaya ter-load oleh `create_app()`.

## 1.4 Skema tabel `focalpoint_eis`

Total **13 tabel**: 4 dimensi, 4 fakta, 2 KPI, 2 alert, 1 log ETL.

### A. Tabel Dimensi

**`eis_dim_date`**: kalender, dasar drill-down waktu (tahun → kuartal → bulan → minggu → hari)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `date_key` | INT PK | Format `YYYYMMDD`, mis. `20261120` |
| `full_date` | DATE UNIQUE | |
| `day` | TINYINT | 1–31 |
| `day_name` | VARCHAR(10) | Senin … Minggu |
| `week_of_year` | TINYINT | ISO week |
| `month` | TINYINT | 1–12 |
| `month_name` | VARCHAR(12) | Januari … Desember |
| `quarter` | TINYINT | 1–4 |
| `year` | SMALLINT | |
| `year_month` | CHAR(7) | `2026-11` (memudahkan GROUP BY bulanan) |
| `is_weekend` | BOOLEAN | |

Isi: 1 Jan **tahun lalu** s/d 31 Des **tahun depan** (±1.096 baris).

**`eis_dim_branch`**: cabang + kanal

| Kolom | Tipe | Keterangan |
|---|---|---|
| `branch_key` | INT PK AI | |
| `source_branch_id` | INT NULL UNIQUE | `tps__store_branches.id`; NULL untuk cabang virtual |
| `branch_code` | VARCHAR(30) UNIQUE | mis. `JKT-SENAYAN`, `ONLINE` |
| `branch_name` | VARCHAR(100) | |
| `city` | VARCHAR(100) | |
| `branch_type` | VARCHAR(20) | `showroom` / `flagship` / `warehouse` / `online` |
| `is_active` | BOOLEAN | |
| `synced_at` | DATETIME | |

> **Cabang virtual `ONLINE`** (wajib ada): order `fulfillment_method = "delivery"` tidak punya `pickup_branch_id`, jadi dimasukkan ke cabang `ONLINE`. Tanpa ini, omset pengiriman hilang dari drill-down per cabang.

**`eis_dim_product`**: produk/varian/bundle (level SKU)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `product_key` | INT PK AI | |
| `item_type` | VARCHAR(10) | `variant` / `bundle` |
| `source_variant_id` | INT NULL | `tps__product_variants.id` |
| `source_product_id` | INT NULL | `tps__products.id` |
| `source_bundle_id` | INT NULL | `tps__bundles.id` |
| `sku_code` | VARCHAR(100) | `sku_code` varian / `bundle_code` |
| `product_name` | VARCHAR(200) | |
| `variant_name` | VARCHAR(100) NULL | |
| `category` | VARCHAR(100) | `tps__products.category`; bundle → `"Rig Bundle"` |
| `instrument_type` | VARCHAR(100) | |
| `brand_name` | VARCHAR(100) | dari `kms__brands_suppliers.name`; bundle → `"Focalpoint Bundle"` |
| `source_brand_id` | INT NULL | |
| `current_cost_price` | BIGINT | snapshot HPP terkini |
| `current_price` | BIGINT | snapshot harga jual terkini |
| `is_active` | BOOLEAN | |
| `synced_at` | DATETIME | |

Unique: (`item_type`, `source_variant_id`, `source_bundle_id`). Index: `category`, `brand_name`.

**`eis_dim_kpi`**: katalog KPI

| Kolom | Tipe | Keterangan |
|---|---|---|
| `kpi_code` | VARCHAR(30) PK | mis. `REVENUE` |
| `kpi_name` | VARCHAR(100) | |
| `description` | TEXT | |
| `perspective` | VARCHAR(20) | `financial` / `customer` / `internal` (persiapan Balanced Scorecard) |
| `unit` | VARCHAR(10) | `IDR` / `PCT` / `COUNT` / `RATIO` |
| `direction` | VARCHAR(15) | `higher_better` / `lower_better` |
| `formula` | VARCHAR(255) | Rumus (teks dokumentasi) |
| `supports_branch` | BOOLEAN | Bisa di-drill per cabang? |
| `supports_category` | BOOLEAN | Bisa di-drill per kategori? |
| `display_order` | TINYINT | |
| `is_active` | BOOLEAN | |

### B. Tabel Fakta

**`eis_fact_sales_daily`**: inti EIS. **Grain: 1 baris = 1 hari × 1 cabang × 1 produk × 1 kanal**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `date_key` | INT | → `eis_dim_date` |
| `branch_key` | INT | → `eis_dim_branch` |
| `product_key` | INT | → `eis_dim_product` |
| `channel` | VARCHAR(20) | `delivery` / `pickup` / `click_and_collect` / `in_store_pos` (dari `fulfillment_method`) |
| `orders_count` | INT | |
| `units_sold` | INT | |
| `gross_revenue` | BIGINT | Σ `total_price` (tanpa ongkir) |
| `shipping_revenue` | BIGINT | Σ `shipping_cost` |
| `cogs` | BIGINT | Σ HPP |
| `gross_profit` | BIGINT | `gross_revenue − cogs` |
| `is_synthetic` | BOOLEAN | `1` = data demo histori (§1.6) |
| `loaded_at` | DATETIME | |

Unique: (`date_key`, `branch_key`, `product_key`, `channel`, `is_synthetic`). Index: (`date_key`, `branch_key`), (`product_key`).

**`eis_fact_inventory_snapshot`**: posisi stok harian (untuk nilai deadstock & perputaran stok). **Grain: 1 hari × 1 cabang × 1 varian**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `date_key` | INT | tanggal snapshot |
| `branch_key` | INT | dari `tps__branch_stocks`; stok varian tanpa rincian cabang → cabang gudang pusat |
| `product_key` | INT | |
| `qty_on_hand` | INT | |
| `stock_value_cost` | BIGINT | `qty × cost_price` |
| `aging_days` | INT | `snapshot_date − stock_in_date` varian |
| `aging_bucket` | VARCHAR(15) | `fresh` (≤30) / `moderate` (31–60) / `slow` (61–90) / `deadstock` (>90). **Sama dengan bucket di Deadstock Simulator** |
| `is_synthetic` | BOOLEAN | |
| `loaded_at` | DATETIME | |

Unique: (`date_key`, `branch_key`, `product_key`, `is_synthetic`).

**`eis_fact_returns_daily`**: klaim retur/garansi. **Grain: 1 hari × 1 cabang × 1 produk**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `date_key` | INT | dari `tps__return_requests.created_at` |
| `branch_key` | INT | cabang dari order asal |
| `product_key` | INT | |
| `returns_requested` | INT | |
| `returns_approved` | INT | status approved/received/refunded/completed (sesuaikan status yang ada) |
| `returns_rejected` | INT | |
| `defect_returns` | INT | `reason_code = defective_hardware` |
| `refund_amount` | BIGINT | Σ `refund_amount` |
| `is_synthetic` | BOOLEAN | |
| `loaded_at` | DATETIME | |

**`eis_fact_purchase_snapshot`**: posisi PO pengadaan (untuk alert PO terlambat). **Grain: 1 hari × 1 supplier**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `date_key` | INT | tanggal snapshot |
| `source_supplier_id` | INT | `kms__brands_suppliers.id` |
| `supplier_name` | VARCHAR(100) | |
| `po_open_count` | INT | status `submitted`/`approved`/`paid` |
| `po_open_value` | BIGINT | Σ `total_cost` PO terbuka |
| `po_overdue_count` | INT | PO `approved`/`paid` yang **belum `received`** dan umurnya > **21 hari** |
| `po_overdue_value` | BIGINT | |
| `loaded_at` | DATETIME | |

> `tps__purchase_orders` tidak punya kolom jatuh tempo, jadi "terlambat" didefinisikan sebagai > 21 hari sejak dibuat. Simpan angka 21 sebagai konstanta `PO_OVERDUE_DAYS` di `eis_etl.py`.

### C. Tabel KPI (Fitur 1: Scorecard vs Target)

**`eis_kpi_targets`**: target yang ditetapkan Owner

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | INT PK AI | |
| `kpi_code` | VARCHAR(30) | FK → `eis_dim_kpi` (FK di dalam DB EIS boleh) |
| `period_type` | VARCHAR(10) | `monthly` / `quarterly` / `yearly` |
| `period_start` | DATE | mis. `2026-11-01` |
| `period_end` | DATE | mis. `2026-11-30` |
| `branch_key` | INT NULL | NULL = target seluruh perusahaan |
| `category` | VARCHAR(100) NULL | NULL = semua kategori |
| `target_value` | DECIMAL(18,2) | |
| `green_threshold_pct` | DECIMAL(5,2) DEFAULT 100 | Capaian ≥ ini → hijau |
| `yellow_threshold_pct` | DECIMAL(5,2) DEFAULT 85 | Capaian ≥ ini → kuning; di bawahnya merah |
| `notes` | VARCHAR(255) NULL | |
| `set_by_staff_id` | INT NULL | `oas__staff.id` (tanpa FK) |
| `created_at`, `updated_at` | DATETIME | |

Unique: (`kpi_code`, `period_type`, `period_start`, `branch_key`, `category`).

**`eis_kpi_actuals`**: hasil hitung KPI (pre-computed, supaya dashboard ringan)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `kpi_code` | VARCHAR(30) | |
| `period_type` | VARCHAR(10) | |
| `period_start` | DATE | |
| `period_end` | DATE | |
| `branch_key` | INT NULL | NULL = level perusahaan |
| `category` | VARCHAR(100) NULL | NULL = semua kategori |
| `actual_value` | DECIMAL(18,2) | |
| `target_value` | DECIMAL(18,2) NULL | disalin dari `eis_kpi_targets` yang cocok |
| `achievement_pct` | DECIMAL(7,2) NULL | lihat rumus §1.5 |
| `status` | VARCHAR(10) | `green` / `yellow` / `red` / `no_target` |
| `prev_period_value` | DECIMAL(18,2) NULL | nilai periode sebelumnya |
| `change_pct` | DECIMAL(7,2) NULL | perubahan vs periode sebelumnya |
| `is_period_to_date` | BOOLEAN | `1` jika periode belum selesai (bulan berjalan) |
| `computed_at` | DATETIME | |

Unique: (`kpi_code`, `period_type`, `period_start`, `branch_key`, `category`).

### D. Tabel Exception Reporting (Fitur 3)

**`eis_alert_rules`**: aturan pengecualian

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | INT PK AI | |
| `rule_code` | VARCHAR(40) UNIQUE | |
| `rule_name` | VARCHAR(150) | |
| `kpi_code` | VARCHAR(30) NULL | KPI yang dipantau (NULL jika metrik khusus) |
| `metric` | VARCHAR(40) | `achievement_pct`, `change_pct`, `actual_value`, `po_overdue_count` |
| `operator` | VARCHAR(5) | `<`, `<=`, `>`, `>=` |
| `threshold_value` | DECIMAL(18,2) | |
| `scope_level` | VARCHAR(15) | `company` / `branch` / `category` / `supplier` |
| `period_type` | VARCHAR(10) | `monthly` / `daily` |
| `severity` | VARCHAR(10) | `info` / `warning` / `critical` |
| `notify_channels` | JSON | mis. `["in_app","whatsapp"]` (dipakai di Tahap 2) |
| `cooldown_hours` | INT DEFAULT 24 | jangan buat alert sama berulang dalam rentang ini |
| `message_template` | VARCHAR(255) | mis. `"Capaian {kpi_name} {scope_label} baru {value}% dari target"` |
| `is_active` | BOOLEAN | |
| `created_at`, `updated_at` | DATETIME | |

**`eis_alerts`**: histori pengecualian yang terdeteksi

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | BIGINT PK AI | |
| `alert_code` | VARCHAR(40) UNIQUE | mis. `EIS-ALT-20261120-0007` |
| `rule_id` | INT | FK → `eis_alert_rules` |
| `severity` | VARCHAR(10) | |
| `scope_level` | VARCHAR(15) | |
| `scope_key` | VARCHAR(100) | `branch_key` / nama kategori / `supplier_id` / `ALL` |
| `scope_label` | VARCHAR(150) | mis. `"Showroom Surabaya"` |
| `kpi_code` | VARCHAR(30) NULL | |
| `period_start` | DATE NULL | |
| `metric_value` | DECIMAL(18,2) | |
| `threshold_value` | DECIMAL(18,2) | |
| `message` | VARCHAR(500) | hasil render template |
| `drilldown_ref` | JSON | parameter untuk lompat ke drill-down, mis. `{"level":"branch","branch_key":3,"kpi":"REVENUE","period":"2026-11"}` |
| `status` | VARCHAR(15) | `open` / `acknowledged` / `resolved` |
| `detected_at` | DATETIME | |
| `acknowledged_by_staff_id` | INT NULL | |
| `acknowledged_at` | DATETIME NULL | |
| `resolved_at` | DATETIME NULL | |
| `notified_at` | DATETIME NULL | diisi Tahap 2 saat terkirim ke WA/in-app |

Index: (`status`, `severity`), (`rule_id`, `scope_key`, `detected_at`) untuk cek cooldown.

### E. Log ETL

**`eis_etl_runs`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | INT PK AI | |
| `run_code` | VARCHAR(40) UNIQUE | `ETL-20261120-235901` |
| `job_name` | VARCHAR(50) | `full_load` / `incremental` / `kpi_compute` / `alert_scan` / `demo_backfill` |
| `triggered_by` | VARCHAR(20) | `init_script` / `scheduler` / `manual` |
| `period_from`, `period_to` | DATE NULL | |
| `rows_extracted` | INT | |
| `rows_loaded` | INT | |
| `status` | VARCHAR(10) | `running` / `success` / `failed` |
| `error_message` | TEXT NULL | |
| `started_at`, `finished_at` | DATETIME | |

## 1.5 Logika ETL & Rumus KPI (`services/eis_etl.py`, `services/eis_kpi.py`)

### Langkah ETL

1. **Sync dimensi**
   - `eis_dim_branch` ← `tps__store_branches` (upsert by `source_branch_id`) + 1 baris virtual `ONLINE`.
   - `eis_dim_product` ← `tps__product_variants` JOIN `tps__products` JOIN `kms__brands_suppliers` (upsert by `source_variant_id`) + `tps__bundles` sebagai `item_type = 'bundle'`.
2. **Load `eis_fact_sales_daily`** dari `tps__orders`:
   - Filter: `payment_status = 'paid'` DAN `order_status != 'cancelled'`.
   - Tanggal: `DATE(COALESCE(paid_at, created_at))` → `date_key`.
   - Cabang: `fulfillment_method = 'delivery'` → `ONLINE`; selain itu → `pickup_branch_id`; jika NULL → `ONLINE`.
   - Produk: `bundle_id` terisi → produk bundle; selain itu → `variant_id` (jika NULL, pakai varian pertama dari `product_id`).
   - HPP: varian → `quantity × cost_price`; bundle → `quantity × tps__bundles.total_cogs`.
   - `gross_revenue = Σ total_price`, `shipping_revenue = Σ shipping_cost`.
   - Agregasikan per (`date_key`, `branch_key`, `product_key`, `channel`), lalu **upsert** (hapus dulu baris non-sintetis pada rentang tanggal yang di-load, lalu insert ulang). Proses ini idempoten, aman dijalankan berkali-kali.
3. **Load `eis_fact_returns_daily`** dari `tps__return_requests` JOIN `tps__orders` (untuk cabang & produk).
4. **Snapshot `eis_fact_inventory_snapshot`** untuk tanggal hari ini dari `tps__branch_stocks` (+ `tps__product_variants.stock_in_date` untuk aging).
5. **Snapshot `eis_fact_purchase_snapshot`** untuk hari ini dari `tps__purchase_orders` per supplier.
6. **Hitung KPI** (`eis_kpi.compute_kpis(period_type, period_start)`) untuk level perusahaan, per cabang (jika `supports_branch`), dan per kategori (jika `supports_category`), lalu upsert ke `eis_kpi_actuals`.
7. Catat setiap job ke `eis_etl_runs`.

### Katalog KPI awal (seed `eis_dim_kpi`)

| kpi_code | Nama | Unit | Arah | Rumus (dari data mart) | Cabang | Kategori |
|---|---|---|---|---|---|---|
| `REVENUE` | Omset Penjualan | IDR | higher | Σ `gross_revenue` | ✔ | ✔ |
| `GROSS_PROFIT` | Laba Kotor | IDR | higher | Σ `gross_profit` | ✔ | ✔ |
| `GROSS_MARGIN` | Margin Kotor | PCT | higher | Σ `gross_profit` / Σ `gross_revenue` × 100 | ✔ | ✔ |
| `ORDERS` | Jumlah Order | COUNT | higher | Σ `orders_count` | ✔ | ✔ |
| `AOV` | Rata-rata Nilai Order | IDR | higher | Σ `gross_revenue` / Σ `orders_count` | ✔ | ✗ |
| `UNITS_SOLD` | Unit Terjual | COUNT | higher | Σ `units_sold` | ✔ | ✔ |
| `RMA_RATE` | Rasio Klaim Retur | PCT | lower | Σ `returns_requested` / Σ `units_sold` × 100 | ✔ | ✔ |
| `DEADSTOCK_VALUE` | Nilai Modal Deadstock | IDR | lower | Σ `stock_value_cost` where `aging_bucket='deadstock'` (snapshot terakhir periode) | ✔ | ✔ |
| `INVENTORY_TURNOVER` | Perputaran Stok | RATIO | higher | Σ `cogs` periode / rata-rata Σ `stock_value_cost` snapshot periode | ✗ | ✔ |
| `PO_OVERDUE` | PO Terlambat | COUNT | lower | `po_overdue_count` snapshot terakhir | ✗ | ✗ |

### Rumus capaian & status

```
higher_better : achievement_pct = actual / target × 100
lower_better  : achievement_pct = target / actual × 100   (actual = 0 → 100)

status = green   jika achievement_pct ≥ green_threshold_pct  (default 100)
         yellow  jika achievement_pct ≥ yellow_threshold_pct (default 85)
         red     selain itu
         no_target jika tidak ada target yang cocok

Periode berjalan (is_period_to_date = 1):
  target dibandingkan secara prorata → target_prorata = target × (hari_berjalan / jumlah_hari_periode)
  (berlaku untuk KPI bertipe akumulasi: REVENUE, GROSS_PROFIT, ORDERS, UNITS_SOLD)

change_pct = (actual − prev_period_value) / prev_period_value × 100
```

Pencocokan target: cari baris `eis_kpi_targets` dengan `kpi_code`, `period_type`, `period_start` sama, dan `branch_key`/`category` sama persis. Jika tidak ada → `no_target`.

## 1.6 Script `init_eis_db.py`

Urutan kerja (semua idempoten):

1. `CREATE DATABASE IF NOT EXISTS focalpoint_eis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci` (pymysql, sama seperti pola di `init_overtone_db.py`).
2. Flag `--reset`: drop **hanya** tabel di `focalpoint_eis`. Tanpa flag, tabel yang sudah ada dibiarkan.
3. `create_app()` → `db.create_all(bind_key="eis")`.
4. Seed `eis_dim_date` (tahun lalu s/d tahun depan).
5. Seed `eis_dim_kpi` (10 KPI di atas).
6. Seed `eis_alert_rules` (§1.6.1).
7. Jalankan ETL penuh (`eis_etl.full_load()`).
8. Flag `--demo-history`: jalankan backfill sintetis (§1.6.2).
9. Seed `eis_kpi_targets` (§1.6.3).
10. Hitung KPI untuk 12 bulan terakhir + bulan berjalan (`compute_kpis`).
11. Jalankan scan alert sekali (`eis_alerts.scan()`; fungsinya boleh sederhana dulu, disempurnakan di Tahap 2) supaya tabel `eis_alerts` tidak kosong.
12. Cetak ringkasan jumlah baris per tabel.

Cara pakai:
```bash
cd backend
.\venv\Scripts\activate
python init_eis_db.py --demo-history          # pertama kali
python init_eis_db.py --reset --demo-history  # ulang dari nol (hanya DB EIS)
```

### 1.6.1 Seed aturan alert

| rule_code | Kondisi | Scope | Severity |
|---|---|---|---|
| `ALR-REV-BRANCH-RED` | `REVENUE` `achievement_pct` < 70 (bulanan, prorata) | branch | critical |
| `ALR-REV-COMPANY-YELLOW` | `REVENUE` `achievement_pct` < 85 | company | warning |
| `ALR-MARGIN-DROP` | `GROSS_MARGIN` `change_pct` < −5 | company & branch | warning |
| `ALR-MARGIN-FLOOR` | `GROSS_MARGIN` `actual_value` < 15 | category | critical |
| `ALR-RMA-SPIKE` | `RMA_RATE` `actual_value` > 3 | category | warning |
| `ALR-DEADSTOCK-HIGH` | `DEADSTOCK_VALUE` `actual_value` > 500.000.000 | company | warning |
| `ALR-PO-OVERDUE` | `po_overdue_count` > 0 | supplier | info |

### 1.6.2 Data histori demo (`--demo-history`)

Data seed di `overtone_store` hanya berisi beberapa puluh order, jadi tidak cukup untuk menampilkan tren, perbandingan bulan lalu, atau capaian target yang realistis. Backfill sintetis mengisi **12 bulan ke belakang** langsung ke tabel fakta EIS:

- Basis: rata-rata harian dari data asli per cabang × kategori (jika kosong, pakai angka dasar per cabang yang wajar).
- Variasi: musiman (Desember/Lebaran naik 20–40%, Februari turun), pertumbuhan ±2%/bulan, noise acak ±15%, akhir pekan lebih tinggi untuk showroom.
- Sengaja buat **1 cabang underperform** 2–3 bulan terakhir dan **1 kategori dengan margin turun**, supaya alert punya kasus nyata saat demo.
- Semua baris diberi `is_synthetic = 1`, dan tanggalnya **berhenti sebelum tanggal order asli pertama** agar tidak tumpang tindih.
- Gunakan `random.seed(42)` supaya hasilnya sama setiap kali dijalankan.

> Saat presentasi, jelaskan terus terang bahwa histori ini data simulasi. Di Tahap 2, UI menampilkan label "Termasuk data simulasi" bila periode mengandung `is_synthetic = 1`.

### 1.6.3 Seed target

- Target perusahaan bulanan untuk 12 bulan terakhir + bulan berjalan + 2 bulan ke depan, untuk KPI: `REVENUE`, `GROSS_MARGIN`, `ORDERS`, `RMA_RATE`, `DEADSTOCK_VALUE`.
- Target per cabang bulanan untuk `REVENUE` (proporsional terhadap kontribusi historis cabang × 1,10).
- Nilai target = rata-rata aktual 3 bulan sebelumnya × faktor pertumbuhan (1,05–1,10), sehingga capaiannya bervariasi (ada hijau, kuning, merah).

## 1.7 Verifikasi (`verify_eis_db.py`)

Script menjalankan query berikut terhadap bind `eis` dan mencetak hasilnya. **Tahap 1 dianggap selesai jika semua query ini menghasilkan data yang masuk akal.**

```sql
-- V1. Drill level 0 → perusahaan, bulan berjalan
SELECT SUM(gross_revenue) revenue, SUM(gross_profit) gp,
       ROUND(SUM(gross_profit)/NULLIF(SUM(gross_revenue),0)*100,2) margin
FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
WHERE d.year_month = DATE_FORMAT(CURDATE(),'%Y-%m');

-- V2. Drill level 1 → per cabang (termasuk ONLINE)
SELECT b.branch_name, SUM(f.gross_revenue) revenue
FROM eis_fact_sales_daily f
JOIN eis_dim_date d ON d.date_key=f.date_key
JOIN eis_dim_branch b ON b.branch_key=f.branch_key
WHERE d.year_month = DATE_FORMAT(CURDATE(),'%Y-%m')
GROUP BY b.branch_key ORDER BY revenue DESC;

-- V3. Drill level 2 → cabang X per kategori
-- V4. Drill level 3 → cabang X, kategori Y per brand
-- V5. Drill level 4 → cabang X, kategori Y, brand Z per SKU
--     (pola sama: tambah JOIN eis_dim_product + WHERE level sebelumnya + GROUP BY level berikutnya)

-- V6. Drill waktu: tren omset 12 bulan
SELECT d.year_month, SUM(f.gross_revenue) revenue
FROM eis_fact_sales_daily f JOIN eis_dim_date d ON d.date_key=f.date_key
GROUP BY d.year_month ORDER BY d.year_month DESC LIMIT 12;

-- V7. Scorecard perusahaan bulan berjalan
SELECT k.kpi_name, a.actual_value, a.target_value, a.achievement_pct, a.status, a.change_pct
FROM eis_kpi_actuals a JOIN eis_dim_kpi k ON k.kpi_code=a.kpi_code
WHERE a.period_type='monthly' AND a.period_start=DATE_FORMAT(CURDATE(),'%Y-%m-01')
  AND a.branch_key IS NULL AND a.category IS NULL
ORDER BY k.display_order;

-- V8. Scorecard REVENUE per cabang (status merah/kuning/hijau)
-- V9. Alert terbuka
SELECT severity, scope_label, message, detected_at FROM eis_alerts
WHERE status='open' ORDER BY FIELD(severity,'critical','warning','info'), detected_at DESC;

-- V10. Rekonsiliasi: total omset NON-sintetis di EIS = total omset order paid di overtone_store
--      (bandingkan dua angka; selisih harus 0)
```

Checklist Tahap 1:
- [ ] Database `focalpoint_eis` muncul di phpMyAdmin dengan 13 tabel.
- [ ] `overtone_store` tidak berubah (kecuali role executive di §1.8).
- [ ] V1–V9 menghasilkan data; V2 memuat cabang `ONLINE`.
- [ ] V7 memuat status hijau, kuning, dan merah.
- [ ] V10 selisih = 0.
- [ ] Menjalankan `init_eis_db.py` dua kali tidak menggandakan data.
- [ ] `python run.py` tetap jalan normal (bind EIS tidak mengganggu API lama).

## 1.8 Satu perubahan di database utama: role `executive`

EIS ditujukan untuk Owner/Direktur, jadi perlu role baru. Ini satu-satunya perubahan di `overtone_store`:

1. `backend/app/models/models.py`, enum `oas_staff_role_enum` di `OASStaff.role` (±baris 29): tambah `"executive"`.
2. Jalankan langsung di database yang sudah ada (tanpa reset):
   ```sql
   ALTER TABLE oas__staff MODIFY role
     ENUM('super_admin','manager','finance','warehouse_staff','store_staff','executive') NOT NULL;
   ```
   Buat ini sebagai fungsi `ensure_executive_role()` di `init_eis_db.py` (cek dulu apakah sudah ada).
3. Insert akun demo (jika belum ada): `owner@overtone.id` / username `owner` / password `password123` (hash dengan fungsi yang sama seperti seeder utama), role `executive`.
4. `backend/app/security.py`: tambah `ROLE_EXECUTIVE = "executive"` ke daftar role staf. **Pemakaiannya di endpoint dan UI baru di Tahap 2.**
5. Perbarui juga `init_overtone_db.py` (enum + akun owner) agar reset di masa depan tetap konsisten.

---

## MASTER PROMPT — TAHAP 1

> Salin seluruh blok ini ke AI coding agent. Pastikan file `EIS_ARAHAN.md` ada di root proyek.

```
Kamu bekerja di proyek Focalpoint.pro (folder "Ticksy V4"): backend Flask + Flask-SQLAlchemy 3.1 + PyMySQL (MySQL XAMPP), frontend React + Vite. Database utama: overtone_store.

TUGAS: Kerjakan TAHAP 1 di file EIS_ARAHAN.md, yaitu membangun DATABASE KEDUA khusus EIS (Executive Information System) bernama focalpoint_eis. Baca seluruh bagian "TAHAP 1" (§0 sampai §1.8) sebelum menulis kode. Ikuti skema tabel, nama kolom, dan rumus PERSIS seperti di dokumen.

BATASAN WAJIB:
1. JANGAN menjalankan backend/init_overtone_db.py (script itu menghapus semua tabel database utama).
2. JANGAN membuat endpoint API, scheduler, atau perubahan frontend. Itu Tahap 2.
3. Database utama overtone_store hanya boleh berubah untuk role "executive" (§1.8). Selain itu, EIS hanya MEMBACA dari overtone_store.
4. Tidak ada foreign key lintas database. Gunakan kolom source_*_id.
5. Semua model EIS memakai __bind_key__ = "eis" (Flask-SQLAlchemy SQLALCHEMY_BINDS).
6. Semua proses (init, ETL, seed) harus idempoten: dijalankan berulang tanpa menggandakan data.
7. Ikuti gaya kode yang sudah ada (pola koneksi pymysql di init_overtone_db.py, pola model di app/models/models.py, komentar berbahasa Indonesia).

LANGKAH:
1. Konfigurasi multi-database (§1.2): config.py (SQLALCHEMY_BINDS["eis"]), .env, .env.example.
2. Buat backend/app/models/eis_models.py berisi 13 tabel (§1.4) dan daftarkan di app/models/__init__.py.
3. Buat backend/app/services/eis_etl.py: sync dimensi, load fakta sales/returns, snapshot inventory & purchase, log ke eis_etl_runs (§1.5). Ingat aturan cabang virtual ONLINE dan HPP bundle dari tps__bundles.total_cogs.
4. Buat backend/app/services/eis_kpi.py: compute_kpis(period_type, period_start) untuk level perusahaan, per cabang, per kategori. Gunakan rumus capaian, status, prorata, dan change_pct (§1.5).
5. Buat fungsi scan alert sederhana (boleh di backend/app/services/eis_alerts.py) yang membaca eis_alert_rules, membandingkan dengan eis_kpi_actuals/eis_fact_purchase_snapshot, menghormati cooldown, dan menulis ke eis_alerts beserta drilldown_ref.
6. Buat backend/init_eis_db.py sesuai §1.6 (flag --reset dan --demo-history), termasuk seed dim_date, dim_kpi, alert_rules, backfill sintetis 12 bulan (random.seed(42), is_synthetic=1, ada 1 cabang underperform dan 1 kategori margin turun), target, compute KPI, scan alert, ringkasan jumlah baris.
7. Terapkan §1.8 (role executive + akun owner@overtone.id) lewat ensure_executive_role() di init_eis_db.py; perbarui models.py, security.py (konstanta saja), dan init_overtone_db.py untuk konsistensi.
8. Buat backend/verify_eis_db.py yang menjalankan query V1–V10 (§1.7) dan mencetak hasil dalam tabel yang mudah dibaca. V10 harus menunjukkan selisih rekonsiliasi.
9. Jalankan: python init_eis_db.py --demo-history, lalu python verify_eis_db.py, lalu jalankan init_eis_db.py sekali lagi dan pastikan jumlah baris tidak berubah. Pastikan python run.py tetap berjalan.
10. Laporkan: daftar file yang dibuat/diubah, jumlah baris per tabel EIS, output verifikasi, checklist §1.7 (centang yang lolos), dan asumsi yang kamu ambil (mis. status retur mana yang dihitung "approved").

Jika menemukan perbedaan antara dokumen dan kode aktual (nama kolom/status berbeda), ikuti kode aktual, catat perbedaannya di laporan, dan jangan mengubah tabel database utama untuk menyesuaikan.
```

---

# TAHAP 2 — API, Scheduler & Frontend EIS

## 2.1 Backend API (`backend/app/api/eis.py`, prefix `/api/eis`)

Semua endpoint: `@roles_required(ROLE_EXECUTIVE, ROLE_SUPER_ADMIN)`, **read-only**, kecuali kelola target & acknowledge alert.

| Method | Path | Fungsi | Fitur |
|---|---|---|---|
| GET | `/overview?period=2026-11` | Scorecard perusahaan: semua KPI aktif + status + change_pct + jumlah alert terbuka per severity + flag `has_synthetic` + waktu ETL terakhir | 1 |
| GET | `/kpi/<kpi_code>/trend?months=12&branch_key=&category=` | Deret waktu aktual vs target (untuk grafik) | 1 |
| GET | `/targets?period_type=monthly&period_start=` | Daftar target | 1 |
| POST | `/targets` · PUT `/targets/<id>` · DELETE `/targets/<id>` | Kelola target (validasi angka > 0, unik). Setelah simpan → hitung ulang KPI periode terkait | 1 |
| GET | `/drilldown` | Drill-down generik (lihat §2.2) | 2 |
| GET | `/alerts?status=open&severity=` | Daftar alert | 3 |
| POST | `/alerts/<id>/acknowledge` · POST `/alerts/<id>/resolve` | Ubah status alert, isi staff id & waktu | 3 |
| GET | `/alert-rules` · PUT `/alert-rules/<id>` | Lihat/ubah ambang & aktif-nonaktif | 3 |
| POST | `/etl/run` | Jalankan ETL + KPI + scan alert manual ("Refresh Data") | — |
| GET | `/etl/runs?limit=10` | Status ETL terakhir | — |

## 2.2 Kontrak drill-down

```
GET /api/eis/drilldown?metric=REVENUE&period=2026-11&level=branch
GET /api/eis/drilldown?metric=REVENUE&period=2026-11&level=category&branch_key=3
GET /api/eis/drilldown?metric=REVENUE&period=2026-11&level=brand&branch_key=3&category=Cinema%20Camera
GET /api/eis/drilldown?metric=REVENUE&period=2026-11&level=product&branch_key=3&category=...&brand=Sony
```

- Hierarki: `company → branch → category → brand → product`. Parameter level sebelumnya menjadi filter (`WHERE`), sedangkan `level` menjadi `GROUP BY`.
- `metric` yang didukung: `REVENUE`, `GROSS_PROFIT`, `GROSS_MARGIN`, `ORDERS`, `UNITS_SOLD`, `RMA_RATE`.
- Respons:
  ```json
  {
    "breadcrumb": [{"level":"company","label":"Semua"},{"level":"branch","key":3,"label":"Showroom Surabaya"}],
    "level": "category",
    "period": "2026-11",
    "total": 412000000,
    "rows": [
      {"key":"Cinema Camera","label":"Cinema Camera","value":250000000,"share_pct":60.7,
       "prev_value":231000000,"change_pct":8.2,"target":null,"status":"no_target","can_drill":true}
    ],
    "has_synthetic": true
  }
  ```
- Status/target per baris hanya terisi jika ada target di level tersebut (mis. REVENUE per cabang).
- Gunakan query agregat ke tabel fakta (bukan loop Python per baris).

## 2.3 Scheduler & notifikasi

- Pakai **APScheduler** (sudah ada di requirements, dipakai MIS). Daftarkan job harian pukul 01:00: `incremental ETL (H-1 dan hari ini)` → `compute_kpis(bulan berjalan & bulan lalu)` → `scan alerts`.
- Alert baru dengan `notify_channels` berisi:
  - `in_app` → buat `OASNotification` untuk semua staf role `executive` (memakai modul notifikasi yang ada).
  - `whatsapp` → masuk `oas__notification_outbox` (template baru di `services/notif_templates.py`).
  - Lalu isi `eis_alerts.notified_at`.

## 2.4 Role & navigasi

- `security.py`: `ROLE_EXECUTIVE` masuk daftar role staf yang valid untuk login internal.
- Login internal: role `executive` diarahkan ke `/executive`.
- `InternalLayout.jsx`: menu khusus executive: **Ringkasan Eksekutif**, **Drill-down**, **Peringatan**, **Target KPI**. Executive tidak melihat menu operasional (POS, gudang, dll.).
- `super_admin` juga boleh membuka menu EIS.
- Tombol **Quick Demo Login** di halaman login: tambah "Owner / Executive".

## 2.5 Halaman frontend

**`/executive`: Ringkasan Eksekutif (Fitur 1 + ringkasan 3)**
- Pemilih periode (bulan).
- Baris kartu KPI: nilai aktual, target, progress bar capaian (warna sesuai status), panah ↑↓ `change_pct` vs bulan lalu (warna mengikuti `direction`: turun itu baik untuk `RMA_RATE`).
- Klik kartu KPI → grafik tren 12 bulan aktual vs target (Recharts, sudah terpasang).
- Panel **"Butuh Perhatian"**: 5 alert terbuka teratas; klik → lompat ke drill-down sesuai `drilldown_ref`.
- Footer: "Data terakhir diperbarui: …" + tombol **Refresh Data** + label "Termasuk data simulasi" jika `has_synthetic`.

**`/executive/drilldown`: Drill-down (Fitur 2)**
- Pilih metrik + periode.
- Breadcrumb yang bisa diklik untuk naik level.
- Bar chart horizontal + tabel (label, nilai, kontribusi %, perubahan %, status target).
- Klik baris → turun satu level. Level produk tidak bisa diklik lagi.
- State drill disimpan di query string URL (bisa di-refresh & dibagikan).

**`/executive/alerts`: Peringatan (Fitur 3)**
- Tab: Terbuka / Diketahui / Selesai. Filter severity.
- Kartu alert: badge severity, pesan, scope, nilai vs ambang, waktu. Tombol **Tandai Diketahui**, **Selesaikan**, **Lihat Detail** (→ drill-down).
- Sub-bagian **Aturan Peringatan**: tabel aturan, ubah ambang & toggle aktif.

**`/executive/targets`: Target KPI (pendukung Fitur 1)**
- Grid: baris = KPI, kolom = bulan (periode berjalan ± beberapa bulan). Sel bisa diedit.
- Tab kedua: target REVENUE per cabang.
- Simpan → toast + KPI terhitung ulang.

Desain mengikuti `design-system/overtone-music-store/MASTER.md` dan `rulesdesain.md`. Gunakan komponen UI yang sudah ada (`Card`, `Badge`, `Button`, `Modal`, `Skeleton`, `EmptyState`, `ToastProvider`).

## 2.6 Bersih-bersih & dokumentasi

- Ganti subjudul `MIS/Dashboard.jsx` yang masih menyebut "Instrumen Musik".
- `README.md`: tambah subsistem **EIS** ke tabel arsitektur (jadi 7 subsistem), jelaskan arsitektur 2 database + diagram ETL (§0), akun demo `owner@overtone.id`, dan cara menjalankan `init_eis_db.py`.
- Jelaskan di README perbedaan **MIS** (laporan operasional manajer) vs **EIS** (target, exception, drill-down untuk pimpinan).

## 2.7 Checklist uji Tahap 2

- [ ] Login `owner` → langsung ke `/executive`; menu operasional tidak tampil.
- [ ] Akses `/api/eis/*` dengan token customer/store_staff → 403; tanpa token → 401.
- [ ] Kartu KPI menampilkan hijau/kuning/merah sesuai `eis_kpi_actuals`.
- [ ] Drill-down perusahaan → cabang → kategori → brand → produk berjalan; breadcrumb bisa naik level; total tiap level konsisten dengan level di atasnya.
- [ ] Ubah target REVENUE bulan ini → status kartu berubah setelah simpan.
- [ ] Turunkan ambang alert → klik Refresh Data → alert baru muncul + notifikasi lonceng + entri outbox WhatsApp.
- [ ] Acknowledge/resolve alert tersimpan dengan nama staf & waktu.
- [ ] Klik "Lihat Detail" pada alert membuka drill-down yang tepat.
- [ ] Refresh Data dua kali tidak menggandakan angka.
- [ ] Halaman lain (POS, checkout, MIS, DSS, ES) tetap berfungsi.

---

## MASTER PROMPT — TAHAP 2

```
Kamu bekerja di proyek Focalpoint.pro (folder "Ticksy V4"): backend Flask + Flask-SQLAlchemy (2 database: overtone_store dan focalpoint_eis via bind "eis"), frontend React 18 + Vite + Tailwind + Recharts.

KONTEKS: Tahap 1 di EIS_ARAHAN.md SUDAH selesai: database focalpoint_eis berisi 13 tabel (dimensi, fakta, KPI, alert, log ETL), services eis_etl.py, eis_kpi.py, eis_alerts.py, script init_eis_db.py & verify_eis_db.py, serta role "executive" dan akun owner@overtone.id. Periksa dulu file-file itu dan jalankan python verify_eis_db.py untuk memastikan datanya ada sebelum mulai.

TUGAS: Kerjakan TAHAP 2 di EIS_ARAHAN.md (§2.1 sampai §2.7): API EIS, scheduler & notifikasi, role & navigasi, 4 halaman frontend, dan dokumentasi. Fitur yang dibangun: (1) KPI Scorecard vs Target, (2) Drill-down bertingkat company→branch→category→brand→product, (3) Exception Reporting / Early Warning.

BATASAN WAJIB:
1. JANGAN mengubah skema tabel focalpoint_eis kecuali benar-benar perlu; jika perlu, jelaskan alasannya dan buat perubahan idempoten di init_eis_db.py.
2. JANGAN menjalankan init_overtone_db.py.
3. Semua endpoint /api/eis/* wajib @roles_required(ROLE_EXECUTIVE, ROLE_SUPER_ADMIN). Endpoint EIS hanya MEMBACA overtone_store; penulisan hanya ke focalpoint_eis, OASNotification, dan outbox notifikasi.
4. Query drill-down dan scorecard harus berupa query agregat SQL/SQLAlchemy ke tabel fakta/KPI, bukan loop Python per baris transaksi.
5. Gunakan kembali fungsi di services/eis_etl.py, eis_kpi.py, eis_alerts.py. Jangan menduplikasi logika rumus.
6. Ikuti design system di design-system/overtone-music-store/MASTER.md dan rulesdesain.md serta komponen UI yang sudah ada di frontend/src/components/ui. Teks UI berbahasa Indonesia.
7. Tampilkan label "Termasuk data simulasi" setiap kali data periode mengandung is_synthetic = 1.

LANGKAH:
1. Backend: buat app/api/eis.py sesuai tabel endpoint §2.1 dan kontrak drill-down §2.2, lalu daftarkan blueprint di app/__init__.py dengan prefix /api/eis.
2. Scheduler & notifikasi §2.3: job harian 01:00 (ETL incremental → compute KPI → scan alert), kirim alert baru ke OASNotification (role executive) dan oas__notification_outbox (template WhatsApp baru), isi notified_at.
3. Role & navigasi §2.4: security.py, redirect login executive ke /executive, menu khusus di InternalLayout.jsx, tombol Quick Demo Login "Owner / Executive".
4. Frontend §2.5: buat halaman /executive, /executive/drilldown, /executive/alerts, /executive/targets (folder frontend/src/pages/executive/), routing di App.jsx dengan ProtectedRoute untuk role executive & super_admin, dan file API helper frontend/src/pages/executive/eis_api.js.
5. Dokumentasi §2.6: perbaiki subjudul MIS "Instrumen Musik", perbarui README (7 subsistem, arsitektur 2 database + diagram ETL, akun owner, cara init EIS, beda MIS vs EIS).
6. Uji semua checklist §2.7 (jalankan backend & frontend, uji API dengan token tiap role), lalu perbaiki yang gagal.
7. Laporkan: daftar file dibuat/diubah, daftar endpoint, screenshot/uraian tiap halaman, hasil checklist §2.7, dan hal yang belum selesai.
```
