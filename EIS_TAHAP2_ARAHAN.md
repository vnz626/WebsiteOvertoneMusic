# Arahan Implementasi EIS Tahap 2 + Sidebar Internal per Subsistem

> Proyek: **Focalpoint.pro / Ticksy V4** · Mata kuliah: Manajemen Sistem Informasi
> Dokumen ini **melanjutkan** `EIS_ARAHAN.md`. Tahap 1 (database `focalpoint_eis`, ETL, KPI, alert, role `executive`) sudah selesai.
> Dokumen ini menggantikan bagian "TAHAP 2" di `EIS_ARAHAN.md` dan menambahkan **pengelompokan sidebar internal per subsistem**.

---

## 0. Ringkasan

| # | Pekerjaan | Hasil yang terlihat |
|---|---|---|
| A | API `/api/eis/*` | Data scorecard, tren, drill-down, target, alert, dan ETL tersedia untuk frontend |
| B | Notifikasi & scheduler | Alert baru masuk lonceng Owner + antrean WhatsApp; ETL jalan otomatis 01:00 WIB |
| C | Role & routing executive | Login `owner` langsung ke `/executive`; Super Admin juga bisa membuka EIS |
| D | 4 halaman EIS | Ringkasan Eksekutif, Drill-down, Peringatan, Target KPI |
| E | **Sidebar internal per subsistem** | Menu setiap role dikelompokkan: TPS · OAS · KMS · MIS · DSS · ES · EIS |
| F | Dokumentasi | README: 7 subsistem, arsitektur 2 database, perbedaan MIS vs EIS |

### Kondisi awal (sudah dicek di kode)

| Sudah ada | Belum ada |
|---|---|
| `backend/app/models/eis_models.py` (13 tabel, bind `eis`) | Blueprint API EIS (tidak ada `eis_bp` di `app/__init__.py`) |
| `services/eis_etl.py`: `full_load()`, `incremental()`, `etl_run()` | Scheduler EIS & pengiriman notifikasi alert (`notified_at` selalu kosong) |
| `services/eis_kpi.py`: `compute_kpis()`, `compute_range()`, `period_bounds()`, `shift_period()` | Menu & halaman frontend untuk role `executive` |
| `services/eis_alerts.py`: `scan()` (+ cooldown & dedupe) | `homeForRole("executive")` masih ke `/products` (katalog pelanggan) |
| `security.py`: `ROLE_EXECUTIVE`; akun `owner@overtone.id` | Route `/internal/notifications` belum mengizinkan `executive` |
| `init_eis_db.py`, `verify_eis_db.py` | — |

### Aturan umum (wajib)

1. **Jangan** menjalankan `init_overtone_db.py` (menghapus semua tabel database utama).
2. **Jangan** mengubah skema tabel `focalpoint_eis`. Bila terpaksa, jelaskan alasannya dan buat perubahannya idempoten di `init_eis_db.py`.
3. **Jangan menduplikasi rumus.** Status, capaian, prorata, dan `change_pct` sudah dihitung `eis_kpi.py` ke `eis_kpi_actuals`; API cukup **membaca** tabel itu. Drill-down hanya menghitung agregat dasar (SUM) dari tabel fakta.
4. Query harus **agregat SQL** (GROUP BY) ke tabel fakta/KPI, bukan loop Python per baris transaksi. Semua parameter query di-*bind* (`text(...)` + params). Kolom GROUP BY dipilih dari **whitelist**, jangan dari string input.
5. EIS hanya **membaca** `overtone_store`. Penulisan hanya ke: `focalpoint_eis`, `oas__notifications`, `oas__notification_outbox`, `oas__audit_logs`.
6. Teks UI berbahasa Indonesia. Ikuti token desain internal (`theme.css`: `ink`, `surface`, `line`, `accent`, `status-*`) dan komponen di `frontend/src/components/ui`. Jangan pakai hex mentah.
7. Setiap data periode yang memuat `is_synthetic = 1` **wajib** diberi label **"Termasuk data simulasi"**.

Sebelum mulai: jalankan `python verify_eis_db.py`. Kalau V7 (scorecard) kosong, jalankan dulu `python init_eis_db.py --demo-history`.

---

## A. Backend: API EIS

### A.1 File & registrasi

- File baru: `backend/app/api/eis.py` → `eis_bp = Blueprint("eis", __name__)`.
- `backend/app/__init__.py`: import & `app.register_blueprint(eis_bp, url_prefix="/api/eis")` (letakkan setelah `rig_bp`, ±baris 96).
- **Semua** endpoint: `@roles_required(ROLE_EXECUTIVE, ROLE_SUPER_ADMIN)`. Tanpa token → 401, role lain → 403 (sudah ditangani `roles_required`).
- Format periode di query string: `period=YYYY-MM` (bulanan). Validasi dengan regex `^\d{4}-(0[1-9]|1[0-2])$`; salah format → 400.
- Default `period` = bulan berjalan. Jika bulan berjalan belum punya baris di `eis_kpi_actuals`, pakai periode terakhir yang ada.

### A.2 Daftar endpoint

| Method | Path | Fungsi | Fitur |
|---|---|---|---|
| GET | `/meta` | Katalog KPI, cabang, kategori, brand, periode tersedia, metrik drill-down | pendukung |
| GET | `/overview?period=` | Scorecard perusahaan + ringkasan alert + status ETL | 1, 3 |
| GET | `/kpi/<kpi_code>/trend?months=12&period=&branch_key=&category=` | Deret waktu aktual vs target | 1 |
| GET | `/drilldown?metric=&period=&level=&branch_key=&category=&brand=` | Drill-down bertingkat | 2 |
| GET | `/targets?from=YYYY-MM&to=YYYY-MM&scope=company\|branch` | Daftar target | 1 |
| POST | `/targets` | Tambah target | 1 |
| PUT | `/targets/<id>` | Ubah target | 1 |
| DELETE | `/targets/<id>` | Hapus target | 1 |
| GET | `/alerts?status=&severity=&limit=50` | Daftar alert + hitungan per status | 3 |
| POST | `/alerts/<id>/acknowledge` | Tandai diketahui | 3 |
| POST | `/alerts/<id>/resolve` | Tandai selesai | 3 |
| GET | `/alert-rules` | Daftar aturan | 3 |
| PUT | `/alert-rules/<id>` | Ubah ambang / aktif / severity / cooldown / channel | 3 |
| POST | `/etl/run` | Refresh Data: ETL → KPI → scan alert → kirim notifikasi | — |
| GET | `/etl/runs?limit=10` | Riwayat job ETL | — |

### A.3 `GET /meta`

```json
{
  "kpis": [{"kpi_code":"REVENUE","kpi_name":"Omset Penjualan","unit":"IDR","direction":"higher_better",
            "perspective":"financial","description":"...","formula":"Σ gross_revenue",
            "supports_branch":true,"supports_category":true,"display_order":1}],
  "branches": [{"branch_key":1,"branch_name":"...","city":"...","branch_type":"flagship"}],
  "categories": ["Cinema & Mirrorless Cameras", "..."],
  "periods": ["2026-12","2026-11","..."],
  "drilldown_metrics": ["REVENUE","GROSS_PROFIT","GROSS_MARGIN","ORDERS","UNITS_SOLD","AOV","RMA_RATE","DEADSTOCK_VALUE"]
}
```
- `branches`: aktif, **tanpa** `branch_type = 'warehouse'`, termasuk cabang virtual `ONLINE`.
- `periods`: `DISTINCT period_start` monthly dari `eis_kpi_actuals`, urut terbaru, format `YYYY-MM`.

### A.4 `GET /overview`

```json
{
  "period": "2026-12", "period_start": "2026-12-01", "period_end": "2026-12-31",
  "is_period_to_date": true, "days_elapsed": 1, "days_total": 31,
  "kpis": [{
    "kpi_code": "REVENUE", "kpi_name": "Omset Penjualan", "unit": "IDR", "direction": "higher_better",
    "description": "...", "formula": "...",
    "actual": 41200000, "target": 980000000, "target_prorated": 31612903,
    "achievement_pct": 130.3, "status": "green",
    "prev_value": 35000000, "change_pct": 17.7, "change_basis": "like_for_like", "is_good_change": true
  }],
  "alerts": {"open": {"critical": 1, "warning": 3, "info": 1}, "top": [ /* 5 alert terbuka, format A.8 */ ]},
  "has_synthetic": true,
  "last_etl": {"run_code": "ETL-...", "job_name": "full_load", "status": "success", "finished_at": "2026-12-01T01:00:12"}
}
```
Aturan:
- Sumber: `eis_kpi_actuals` (monthly, `period_start`, `branch_key IS NULL AND category IS NULL`) JOIN `eis_dim_kpi` (aktif), urut `display_order`.
- `target_prorated` hanya diisi untuk KPI akumulatif (`eis_kpi.ACCUMULATIVE_KPIS`) pada periode berjalan: `target × days_elapsed / days_total`. KPI lain → `null`. Ini **hanya untuk tampilan**. Status tetap dari `eis_kpi_actuals`.
- `change_basis` = `"like_for_like"` bila periode berjalan & KPI akumulatif (aturan yang sama dengan `eis_kpi._compute_period`), selain itu `"full_period"`.
- `is_good_change` = `change_pct > 0` untuk `higher_better`, `change_pct < 0` untuk `lower_better`, `null` bila `change_pct` null.
- `has_synthetic`: `EXISTS` baris `is_synthetic = 1` di `eis_fact_sales_daily` pada rentang `date_key` periode.
- `last_etl`: baris `eis_etl_runs` terbaru dengan `job_name IN ('full_load','incremental')`.
- Jika tidak ada baris KPI → `kpis: []` (frontend menampilkan empty state, bukan error).

### A.5 `GET /kpi/<kpi_code>/trend`

```json
{
  "kpi": {"kpi_code":"REVENUE","kpi_name":"Omset Penjualan","unit":"IDR","direction":"higher_better"},
  "scope": {"branch_key": null, "category": null, "label": "Seluruh perusahaan"},
  "points": [{"period":"2026-01","actual":812000000,"target":800000000,"achievement_pct":101.5,
              "status":"green","is_period_to_date":false}],
  "has_synthetic": true
}
```
- `months` 3–24 (default 12), berakhir di `period`. Bulan tanpa baris → `actual: null` (jangan diisi 0).
- `kpi_code` tidak dikenal → 404. `branch_key` pada KPI yang `supports_branch = 0` → 400 (begitu pula `category`).

### A.6 `GET /drilldown` (Fitur 2)

Hierarki: `company → branch → category → brand → product`.

```
?metric=REVENUE&period=2026-12&level=branch
?metric=REVENUE&period=2026-12&level=category&branch_key=3
?metric=REVENUE&period=2026-12&level=brand&branch_key=3&category=Cinema%20%26%20Prime%20Lenses
?metric=REVENUE&period=2026-12&level=product&branch_key=3&category=...&brand=Sony
```

**Whitelist kolom per level:**

| level | GROUP BY | label |
|---|---|---|
| `company` | (tanpa group) | "Seluruh perusahaan" |
| `branch` | `f.branch_key` | `b.branch_name` |
| `category` | `p.category` | `p.category` |
| `brand` | `p.brand_name` | `p.brand_name` |
| `product` | `p.product_key` | `p.product_name` + `p.variant_name`, sertakan `sku_code` |

Filter dari level sebelumnya: `branch_key` → `f.branch_key = :bk`, `category` → `p.category = :cat`, `brand` → `p.brand_name = :brand`.

**Metrik** (agregat dasar; rasio dihitung setelah SUM, bukan rata-rata rasio):

| metric | Sumber | Rumus per baris | Aditif? (punya `share_pct`) |
|---|---|---|---|
| `REVENUE` | `eis_fact_sales_daily` | Σ `gross_revenue` | ya |
| `GROSS_PROFIT` | sales | Σ `gross_profit` | ya |
| `GROSS_MARGIN` | sales | Σ `gross_profit` / Σ `gross_revenue` × 100 | tidak |
| `ORDERS` | sales | Σ `orders_count` | ya |
| `UNITS_SOLD` | sales | Σ `units_sold` | ya |
| `AOV` | sales | Σ `gross_revenue` / Σ `orders_count` | tidak |
| `RMA_RATE` | `eis_fact_returns_daily` + sales | Σ `returns_requested` / Σ `units_sold` × 100 (2 query agregat dengan GROUP BY yang sama, lalu digabung per key) | tidak |
| `DEADSTOCK_VALUE` | `eis_fact_inventory_snapshot` | Σ `stock_value_cost` WHERE `aging_bucket='deadstock'` pada **snapshot terakhir** dalam periode | ya |

**Pembanding (`prev_value`, `change_pct`):**
- Periode lalu = bulan sebelumnya.
- Bila `period` = bulan berjalan, bandingkan **like-for-like** (rentang hari yang sama di bulan lalu). Isi `"prev_basis": "like_for_like"`.
- `DEADSTOCK_VALUE`: snapshot terakhir bulan lalu.

**Target/status per baris:** jangan hitung ulang. Ambil dari `eis_kpi_actuals` bila scope-nya cocok persis:
- `level=branch` tanpa filter lain → baris actuals `branch_key = key, category IS NULL`.
- `level=category` tanpa filter cabang → baris actuals `branch_key IS NULL, category = key`.
- Level lain → `target: null, status: "no_target"`.

Respons:
```json
{
  "metric": "REVENUE", "metric_meta": {"kpi_name":"Omset Penjualan","unit":"IDR","direction":"higher_better","additive":true},
  "period": "2026-12", "prev_basis": "like_for_like",
  "level": "category", "next_level": "brand",
  "breadcrumb": [
    {"level":"company","label":"Seluruh perusahaan","params":{}},
    {"level":"branch","label":"Senayan City","params":{"branch_key":3}}
  ],
  "total": 412000000, "prev_total": 380000000, "change_pct": 8.4,
  "rows": [{"key":"Cinema & Mirrorless Cameras","label":"Cinema & Mirrorless Cameras","sku":null,
            "value":250000000,"share_pct":60.7,"prev_value":231000000,"change_pct":8.2,
            "target":null,"achievement_pct":null,"status":"no_target","can_drill":true}],
  "has_synthetic": true
}
```
- Urutkan `rows` menurun berdasarkan `value` (untuk `RMA_RATE` juga menurun: yang terburuk di atas).
- `total` untuk metrik rasio = rasio pada scope saat ini (bukan jumlah baris).
- `level=product` → `can_drill: false`, `next_level: null`.
- Validasi: `metric`/`level` di luar whitelist → 400. `level=category` tanpa `branch_key` boleh (lintas cabang).
- **Uji konsistensi:** Σ `value` semua baris (metrik aditif) = `total` level atasnya.

### A.7 Target KPI

`GET /targets?from=2026-09&to=2027-02&scope=company`
- `scope=company` → `branch_key IS NULL AND category IS NULL`. `scope=branch` → `branch_key IS NOT NULL` (khusus REVENUE).
- Respons per baris: `id, kpi_code, period (YYYY-MM), branch_key, branch_name, category, target_value, green_threshold_pct, yellow_threshold_pct, notes, updated_at`, plus `actual` & `status` dari `eis_kpi_actuals` scope yang sama (agar grid bisa menampilkan titik status).

`POST /targets` body:
```json
{"kpi_code":"REVENUE","period":"2026-12","branch_key":null,"category":null,
 "target_value":980000000,"green_threshold_pct":100,"yellow_threshold_pct":85,"notes":"Q4 push"}
```
Validasi (400 dengan pesan jelas):
- `kpi_code` ada & aktif; `target_value` > 0; `0 < yellow ≤ green ≤ 200`.
- `branch_key` hanya bila `supports_branch` dan ada di `eis_dim_branch`. `category` hanya bila `supports_category` dan ada di `eis_dim_product`.
- Duplikat scope (cek manual karena NULL tidak unik di MySQL) → 409.
- **Periode terkunci:** periode lebih lama dari *bulan lalu* tidak boleh diubah → 423 + pesan "Target periode yang sudah ditutup tidak dapat diubah". Ini menjaga histori kinerja tetap jujur.
- `period_type` selalu `monthly`; `period_end` dari `eis_kpi.period_bounds`.
- `set_by_staff_id` = staf yang login.

Setelah POST/PUT/DELETE berhasil:
1. Bila `period_start ≤ hari ini` → `eis_kpi.compute_kpis("monthly", period_start, triggered_by="manual")`.
2. `log_action("EIS_SET_TARGET" | "EIS_DELETE_TARGET", "eis_kpi_target", id, before, after)`.
3. Kembalikan target + baris actual terbaru untuk scope tersebut.

### A.8 Alert & aturan

`GET /alerts` → `{"data":[...], "counts":{"open":5,"acknowledged":2,"resolved":9}}`. Format satu alert:
```json
{"id":12,"alert_code":"EIS-ALT-20261201-0003","severity":"critical","status":"open",
 "rule_code":"ALR-REV-BRANCH-RED","rule_name":"Omset cabang jauh di bawah target",
 "scope_level":"branch","scope_label":"Showroom Dago (Bandung)","kpi_code":"REVENUE","period":"2026-12",
 "metric_value":41.2,"threshold_value":70,"message":"...","detected_at":"...",
 "acknowledged_by_name":null,"acknowledged_at":null,"resolved_at":null,
 "drilldown_url":"/executive/drilldown?metric=REVENUE&period=2026-12&level=category&branch_key=4"}
```
`drilldown_url` dihitung di backend dari `drilldown_ref`:

| `drilldown_ref.level` | URL |
|---|---|
| `company` | `level=branch` |
| `branch` | `level=category&branch_key=<bk>` |
| `category` | `level=brand&category=<cat>` |
| `supplier` | `null` (UI menulis "Cek daftar PO di modul TPS") |
| KPI tidak ada di whitelist drill-down | `null` |

Urutan default: severity (critical → warning → info), lalu `detected_at` terbaru.

`POST /alerts/<id>/acknowledge` → hanya dari `open`; isi `acknowledged_by_staff_id`, `acknowledged_at`.
`POST /alerts/<id>/resolve` → dari `open`/`acknowledged`; isi `resolved_at` (dan `acknowledged_*` bila masih kosong). Transisi tidak valid → 409. Catat audit `EIS_ACK_ALERT` / `EIS_RESOLVE_ALERT`.
`acknowledged_by_name`: ambil nama dari `OASStaff` (database utama) dalam satu query `IN (...)`, bukan per baris.

`PUT /alert-rules/<id>`, field yang boleh diubah saja:
- `threshold_value` (angka),
- `is_active` (bool),
- `severity` ∈ {info, warning, critical},
- `cooldown_hours` 1–720,
- `notify_channels` ⊆ {"in_app","whatsapp"}.

Field lain diabaikan. Catat audit `EIS_UPDATE_ALERT_RULE` (before/after).

### A.9 ETL manual

`POST /etl/run` (tombol **Refresh Data**):
1. Tolak bila ada `eis_etl_runs.status='running'` yang dimulai < 10 menit lalu → 409 "ETL sedang berjalan".
2. `eis_etl.full_load(triggered_by="manual")`. Data operasional masih kecil, jadi full load menjamin rekonsiliasi. Catat alasannya di komentar.
3. `eis_kpi.compute_kpis("monthly", <bulan lalu>)` dan `compute_kpis("monthly", <bulan ini>)`.
4. `eis_alerts.scan(triggered_by="manual")`.
5. `eis_notify.dispatch_pending()` (B.1).
6. Respons: `{"rows_loaded":..,"kpi_rows":..,"new_alerts":n,"notified":n,"duration_ms":..}`. Error → 500 dengan pesan singkat; detail tercatat di `eis_etl_runs`.

`GET /etl/runs?limit=10` → riwayat (`run_code, job_name, triggered_by, status, rows_loaded, started_at, finished_at, error_message`).

---

## B. Notifikasi & Scheduler

### B.1 `backend/app/services/eis_notify.py` (baru)

`dispatch_pending()`: untuk setiap `EisAlert` dengan `status='open'` dan `notified_at IS NULL`:
- Channel diambil dari `alert.rule.notify_channels` (default `["in_app"]`).
- `in_app` → `notifications.notify_role("executive", type="eis_alert", title=f"EIS · {Label severity}: {rule_name}", body=message, link=f"/executive/alerts?focus={alert_code}", dedupe_key=alert_code)`.
- `whatsapp` → untuk tiap staf aktif role `executive` yang punya `phone`: `outbox_service.enqueue_notification("whatsapp", phone, "eis_alert", payload)`. Payload: `alert_code, severity, rule_name, scope_label, message, period, link`.
- Isi `notified_at = now` (commit di bind `eis`). Return jumlah alert yang dikirim.

### B.2 Template WhatsApp

`services/notif_templates.py` → `render_whatsapp_template`: tambah cabang `elif template_key == "eis_alert":` **sebelum** `else:` (±baris 85). Isi pesan singkat:
- baris 1: `⚠️ Peringatan EIS ({severity})`,
- lalu `message`, scope, periode, dan link ke `/executive/alerts`.

Brand di template: **Focalpoint.pro**, bukan Overtone.

### B.3 Scheduler (`backend/app/__init__.py`)

Tambah `_init_eis_scheduler(app)` setelah `_init_mis_scheduler(app)` (±baris 98):
- `CronTrigger(hour=1, minute=0, timezone="Asia/Jakarta")`, `id="eis_daily"`, `replace_existing=True`.
- Job (di dalam `app.app_context()`, dibungkus try/except + log):
  1. `incremental(days_back=1, triggered_by="scheduler")`,
  2. `compute_kpis` bulan berjalan **dan** bulan lalu (penting pada tanggal 1),
  3. `scan(triggered_by="scheduler")`,
  4. `dispatch_pending()`.
- **Pengaman reloader:** jangan start scheduler bila `app.debug` dan `os.environ.get("WERKZEUG_RUN_MAIN") != "true"`. Tanpa ini, `run.py` (debug=True) menjalankan job **dua kali**. Terapkan pengaman yang sama ke `_init_mis_scheduler` (masalah yang sama sudah ada di sana).
- Bisa dimatikan lewat env `EIS_SCHEDULER_ENABLED=false` (tambahkan di `.env.example`).

---

## C. Role, Routing & Login

| File | Perubahan |
|---|---|
| `frontend/src/auth/AuthContext.jsx` (`homeForRole`, ±baris 96) | `executive` → `"/executive"`. Hapus alias mati `owner`/`management` dari baris manager. |
| `frontend/src/App.jsx` (`isInternalRoute`, ±baris 79) | Tambah prefix `"/executive"`. |
| `frontend/src/App.jsx` (di dalam `<Route element={<InternalLayout />}>`) | 4 route EIS dengan `ProtectedRoute roles={["executive","super_admin"]}`: `/executive`, `/executive/drilldown`, `/executive/alerts`, `/executive/targets`. |
| `frontend/src/App.jsx` (`/internal/notifications`, ±baris 587) | Tambah `"executive"` ke `roles`. |
| `frontend/src/pages/InternalLogin.jsx` (demo, ±baris 107) | Tambah `{ label: "Owner / Executive (EIS)", username: "owner", email: "owner@overtone.id" }`. |
| `frontend/src/pages/Login.jsx` (demo, ±baris 145) | Tambah tombol "Owner". |
| `frontend/src/components/layout/InternalLayout.jsx` | Panggil `/store/shift` & `/products/venues` **hanya** bila role staf toko (sekarang dipanggil untuk semua role). |
| `frontend/src/api.js` (±baris 22) | Saat 401: bila `role` tersimpan adalah role internal → redirect ke `/internal/portal`, selain itu `/login`. |

---

## D. Halaman EIS (Frontend)

### D.1 Struktur file

```
frontend/src/pages/executive/
├── eis_api.js              # wrapper axios: getMeta, getOverview, getTrend, getDrilldown, targets CRUD, alerts, rules, runEtl, getEtlRuns
├── eisFormat.js            # formatKpiValue(value, unit, {compact}), statusMeta(status), severityMeta(severity), periodLabel("2026-12") → "Desember 2026"
├── components/
│   ├── PeriodSelect.jsx     # <select> dari meta.periods, label bulan Indonesia
│   ├── KpiScoreCard.jsx     # kartu KPI (D.2)
│   ├── AchievementBar.jsx   # progress capaian + aria-valuenow
│   ├── KpiTrendChart.jsx    # Recharts ComposedChart: Bar aktual + Line target
│   ├── AlertItem.jsx        # kartu alert (dipakai overview & halaman alert)
│   └── SyntheticNotice.jsx  # label "Termasuk data simulasi" + tooltip penjelasan
├── ExecutiveOverview.jsx    # /executive
├── ExecutiveDrilldown.jsx   # /executive/drilldown
├── ExecutiveAlerts.jsx      # /executive/alerts
└── ExecutiveTargets.jsx     # /executive/targets
```

**Format angka (`eisFormat.js`):**
- `IDR`: ringkas di kartu ("Rp 754,6 jt", "Rp 1,2 M"), penuh di tabel/tooltip (`formatRupiah`).
- `PCT`: 1 desimal + "%".
- `COUNT`: bilangan bulat dengan pemisah ribuan.
- `RATIO`: 2 desimal + "×".
- Semua angka memakai `tabular-nums`.

**Status** selalu teks + warna, jangan warna saja:

| status | Label | Token |
|---|---|---|
| `green` | Tercapai | `status-success` |
| `yellow` | Mendekati target | `status-warning` |
| `red` | Di bawah target | `status-danger` |
| `no_target` | Tanpa target | `surface-muted` |

### D.2 `/executive` — Ringkasan Eksekutif

Gunakan `DashboardLayout`. Judul "Ringkasan Eksekutif", subjudul "Capaian KPI terhadap target, perubahan, dan pengecualian yang butuh perhatian."
Kanan header: `PeriodSelect` + tombol **Refresh Data**.

1. **Baris info periode:**
   - Bila berjalan: "Periode berjalan: hari ke-{days_elapsed} dari {days_total}. Target akumulatif dibandingkan secara prorata."
   - `SyntheticNotice` bila `has_synthetic`.
2. **Grid kartu KPI** (4 kolom ≥1280px, 2 kolom tablet, 1 kolom mobile). Isi kartu:
   - nama KPI + ikon info (tooltip `description` + `formula`),
   - nilai aktual besar,
   - "Target {target}" (+ "prorata {target_prorated}" bila ada),
   - `AchievementBar` (persen capaian, warna status, batas lebar 100% tapi teks boleh >100%),
   - badge status,
   - perubahan "▲ 17,7% vs periode sama bulan lalu". Warna dari `is_good_change`, sehingga untuk `RMA_RATE` turun = hijau.
3. **Klik kartu** → panel di bawah grid berisi `KpiTrendChart` 12 bulan (bar aktual, garis target putus-putus, bulan berjalan diberi pola/label "berjalan"). Kartu aktif diberi border `accent`. Panel bisa ditutup.
4. **Panel "Butuh Perhatian"**: 5 alert teratas (`AlertItem` versi ringkas), tombol "Lihat Detail" → `drilldown_url`, link "Semua peringatan →".
5. **Footer**: "Data terakhir diperbarui: {last_etl.finished_at, format WIB}" + status job.

Refresh Data:
- tombol `loading`, lalu toast hasil ("3 alert baru"),
- muat ulang overview,
- 409 → toast "ETL sedang berjalan".

States:
- loading → `SkeletonGrid`,
- `kpis: []` → `EmptyState` "Belum ada data KPI untuk periode ini" + tombol Refresh Data,
- error → pesan + tombol coba lagi.

### D.3 `/executive/drilldown` — Drill-down

- Kontrol: pilih **metrik** (`meta.drilldown_metrics`, tampilkan nama KPI) + `PeriodSelect`.
- **Semua state di URL** (`useSearchParams`): `metric, period, level, branch_key, category, brand`. Refresh/bagikan link harus menghasilkan tampilan yang sama. Default `metric=REVENUE&level=branch`.
- **Breadcrumb** dari respons. Klik item → naik ke level itu (hapus parameter di bawahnya).
- Ringkasan: total, perubahan vs pembanding (`prev_basis` → "vs periode sama bulan lalu" / "vs bulan lalu"), `SyntheticNotice`.
- **Bar chart horizontal** (Recharts `BarChart layout="vertical"`), maksimal 12 baris. Sisanya hanya di tabel.
- **Tabel:** Label · Nilai · Kontribusi % (hanya metrik aditif) · Perubahan % · Target · Status.
- Klik baris/bar → turun satu level. Di level produk tidak bisa diklik dan menampilkan SKU.
- Tombol "Kembali ke Ringkasan".
- Dari alert, URL sudah berisi filter yang tepat (A.8).

### D.4 `/executive/alerts` — Peringatan

- Tab: **Terbuka ({counts.open})** / **Diketahui** / **Selesai**. Filter severity (chip).
- `AlertItem`:
  - badge severity (critical = danger, warning = warning, info = info),
  - `message`,
  - scope,
  - "Nilai {metric_value} · Ambang {threshold_value}",
  - waktu relatif + absolut (WIB),
  - siapa yang menandai (bila ada).
  - Tombol: **Tandai Diketahui**, **Selesaikan** (dengan `useConfirm`), **Lihat Detail** (bila `drilldown_url`).
- Parameter `?focus=<alert_code>` (dari notifikasi): scroll & sorot kartu tersebut.
- **Bagian "Aturan Peringatan"** (accordion di bawah):
  - tabel: rule_name, KPI, kondisi ("Capaian < 70%"), scope, severity, channel, cooldown, toggle aktif.
  - Tombol Ubah → `Modal` untuk ambang/severity/cooldown/channel.
  - Simpan → toast + saran "Klik Refresh Data untuk memindai ulang".

### D.5 `/executive/targets` — Target KPI

- Tab 1 **Target Perusahaan**:
  - grid baris = KPI (urut `display_order`), kolom = 6 bulan (bulan ini −3 s/d +2).
  - Sel berisi input angka (satuan sesuai unit; IDR dengan pemisah ribuan) + titik status bila sudah ada aktual.
- Tab 2 **Target Omset per Cabang**: baris = cabang (tanpa gudang), kolom = 6 bulan, KPI = `REVENUE`.
- Simpan per sel saat blur/Enter:
  - tanpa `id` → POST, ada `id` → PUT,
  - dikosongkan → konfirmasi lalu DELETE.
  - Tampilkan indikator "Menyimpan…/Tersimpan" per sel.
- Kolom periode terkunci (lebih lama dari bulan lalu) → read-only + ikon gembok + tooltip alasan.
- Info di atas grid: "Perubahan target langsung menghitung ulang status KPI periode tersebut."

### D.6 Mobile

- Kartu jadi 1 kolom. Grafik memakai `ResponsiveContainer`. Tabel dibungkus `overflow-x-auto`.
- Grid target scroll horizontal, kolom KPI sticky di kiri.

---

## E. Sidebar Internal per Subsistem

### E.1 Tujuan

Setiap menu di ruang kerja internal ditampilkan di bawah **subsistem SI-nya**. Ini memperlihatkan arsitektur sistem informasi secara langsung saat demo, dan sekaligus menghapus 9 daftar menu duplikat di `ROLE_MENUS`.

### E.2 Registry tunggal

Buat `frontend/src/components/layout/internalNav.js`:

```js
export const SUBSYSTEMS = [
  { code: "TPS", name: "Transaction Processing System", caption: "Transaksi harian" },
  { code: "OAS", name: "Office Automation System",      caption: "Administrasi & komunikasi" },
  { code: "KMS", name: "Knowledge Management System",   caption: "Pengetahuan & SOP" },
  { code: "MIS", name: "Management Information System", caption: "Laporan manajerial" },
  { code: "DSS", name: "Decision Support System",       caption: "Pendukung keputusan" },
  { code: "ES",  name: "Expert System",                 caption: "Sistem pakar" },
  { code: "EIS", name: "Executive Information System",  caption: "Informasi pimpinan" },
];

// satu entri per menu; roles = role yang melihat menu; shift = mode shift staf toko (opsional)
export const NAV_ITEMS = [
  { to: "/store/pos", label: "Kasir POS Offline Store", icon: CreditCard, subsystem: "TPS",
    roles: ["store_staff"], shift: ["offline_store"] },
  // ... (lihat tabel E.3)
];

export function getMenuForRole(role, shiftMode) { /* filter roles + shift, lalu group by SUBSYSTEMS order */ }
export function getSubsystemForPath(pathname) { /* untuk breadcrumb header */ }
```

- Normalisasi alias role sebelum filter: `admin → super_admin`, `warehouse → warehouse_staff`, `promoter/staff → store_staff`. Dengan begitu cukup satu entri per menu.
- `ROLE_MENUS` dan daftar menu khusus shift (±baris 307–325) di `InternalLayout.jsx` **dihapus** dan diganti `getMenuForRole(role, activeShift?.shift_mode)`.
- Urutan grup **tetap**: TPS → OAS → KMS → MIS → DSS → ES → EIS (piramida SI, dari operasional ke strategis). Grup tanpa item untuk role tersebut tidak ditampilkan.

### E.3 Pemetaan menu → subsistem

Dasar pemetaan: tabel database yang dilayani halaman (sesuai tabel subsistem di README).

| Subsistem | Menu (path) | Role |
|---|---|---|
| **TPS** | Kasir POS Offline Store (`/store/pos`) | store_staff · shift offline |
| | Serah-Terima Click & Collect (`/store/pickups`) | store_staff · shift offline |
| | Cek Stok Lintas Cabang & Gudang (`/store/stock-lookup`) | store_staff (semua shift) |
| | Verifikasi Klaim Retur (`/store/returns`) | store_staff · shift online_cs |
| | Kartu Stok & Inventaris (`/warehouse/inventory`) | warehouse_staff |
| | Transfer Stok ke Offline Store (`/warehouse/transfers`) | warehouse_staff |
| | Penerimaan Fisik Retur (`/warehouse/returns`) | warehouse_staff |
| | Pengajuan PO Supplier (`/warehouse/po`) | warehouse_staff |
| | Pengiriman & Resi Ekspedisi (`/warehouse/orders`) | warehouse_staff |
| | Log Mutasi Stok (`/warehouse/logs`) | warehouse_staff |
| | Master Katalog & Varian SKU (`/manager/catalog`) | manager |
| | Paket Bundling & Starter Rig (`/manager/bundles`) | manager |
| | Persetujuan Purchase Order (`/manager/po`) | manager |
| | Pembayaran PO Supplier (`/finance/po`) | finance |
| | Pencairan Dana Retur (`/finance/refunds`) | finance |
| | Buku Besar Transaksi (`/finance/transactions`) | finance |
| | Rig Builder (`/rig-builder`) ↗ | manager, store_staff |
| | Direktori Pelanggan (`/admin/users?tab=customers`) | super_admin |
| **OAS** | Ringkasan Sistem (`/admin/dashboard`) | super_admin |
| | Manajemen Staf & Hak Akses (`/admin/users`) | super_admin |
| | Rekap Shift & Absensi Staf (`/manager/shifts`) | super_admin, manager |
| | Konsol Live Chat & Helpdesk (`/store/support`) | store_staff · shift online_cs |
| | Audit Log & Keamanan (`/admin/audit-logs`) | super_admin |
| | Pusat Notifikasi (`/internal/notifications`) | semua role internal + executive |
| **KMS** | KMS & Artikel (`/admin/kms`) | super_admin |
| | SOP & Panduan Kerja (`/admin/sop`, `/manager/sop`, `/finance/sop`, `/warehouse/sop`, `/store/sop`) | masing-masing role (path sesuai role) |
| | Merek & Supplier Resmi (`/manager/suppliers`) | manager |
| **MIS** | Dashboard MIS (`/admin/mis`) | manager |
| | Laporan Laba Rugi (`/finance/dashboard`) | finance |
| | Simulator Clearance Deadstock (`/manager/clearance`, `/finance/clearance`) | manager, finance |
| **DSS** | Smart Restock DSS – AHP-TOPSIS (`/manager/dss`, `/warehouse/dss`) | manager, warehouse_staff |
| **ES** | Basis Aturan Pakar (`/admin/kms?tab=es_rules`) | super_admin |
| **EIS** | Ringkasan Eksekutif (`/executive`) | executive, super_admin |
| | Drill-down Kinerja (`/executive/drilldown`) | executive, super_admin |
| | Peringatan (`/executive/alerts`) | executive, super_admin |
| | Target KPI (`/executive/targets`) | executive, super_admin |

Catatan keputusan pemetaan:
- **Rig Builder** dimasukkan ke TPS, sesuai komentar di `app/__init__.py` ("fitur katalog TPS, bukan ES"). Hapus teks "Basis fakta untuk penarikan kesimpulan forward chaining" di `RigBuilder.jsx` (±baris 204) supaya tidak diklaim sebagai ES.
- **Simulator Clearance** masuk MIS, mengikuti README (§4 "MIS × Finance × TPS").
- **Merek & Supplier** masuk KMS karena tabelnya `kms__brands_suppliers`.
- Menu dengan ↗ membuka halaman publik. Tampilkan ikon `ExternalLink` kecil di kanan label.

### E.4 Tampilan grup

- **Header grup:** kode subsistem tebal (mis. **TPS**) + caption kecil ("Transaksi harian"). Tooltip/`title` berisi nama lengkap. Ganti teks lama "Modul Operasional".
- Grup **bisa dilipat** (button `aria-expanded`, `aria-controls`).
  - Grup yang berisi halaman aktif selalu terbuka.
  - Status lipat disimpan di `localStorage` key `fp.sidebar.collapsed` (bungkus try/catch).
- Bila role hanya punya **1 grup** (mis. executive → EIS saja), header grup tetap tampil tapi tanpa tombol lipat.
- Tidak perlu warna berbeda per subsistem; cukup tipografi dan pemisah `border-line`.
- **Menu aktif:**
  - cocokkan `pathname` **dan** query `tab` bila item punya query string (agar "Manajemen Staf" dan "Direktori Pelanggan" tidak aktif bersamaan),
  - item yang ditandai `exact: true` (mis. `/executive`) hanya aktif bila path sama persis.
  Logika `startsWith` lama (±baris 539–541) membuat `/executive` ikut aktif di `/executive/alerts`.
- **Breadcrumb header** (±baris 374–383): `FOCALPOINT.PRO / [TPS] / Kasir POS Offline Store`. `[TPS]` adalah chip kecil dari `getSubsystemForPath()`, dengan `title` nama lengkap.
- Drawer mobile memakai struktur grup yang sama.

### E.5 Perbaikan pendukung (wajib agar pemetaan berfungsi)

- `pages/admin/UserManagement.jsx` (±baris 27): `activeTab` belum membaca `?tab=customers`. Pakai `useSearchParams` untuk nilai awal dan sinkronkan saat query berubah. Saat tab diklik, perbarui URL.
- `getPageName()` di `InternalLayout.jsx`: tambahkan nama halaman EIS. Idealnya ambil `label` dari `NAV_ITEMS`, lalu pakai daftar manual hanya untuk halaman yang tidak ada di menu.

---

## F. Dokumentasi

- `MIS/Dashboard.jsx` (±baris 98): ganti subjudul "Instrumen Musik" → "Analitik kinerja penjualan, omset, dan kanal omnichannel untuk manajer."
- `README.md`:
  - judul arsitektur jadi **7 subsistem**, tambah baris **EIS** (tabel `eis_*` di database `focalpoint_eis`),
  - diagram ETL 2 database (salin dari `EIS_ARAHAN.md` §0),
  - akun demo `owner` / `password123`,
  - cara `python init_eis_db.py --demo-history` & `verify_eis_db.py`.
- Tambahkan subbab **"MIS vs EIS"** di README:

| Aspek | MIS | EIS |
|---|---|---|
| Pengguna | Manajer operasional | Owner / direktur |
| Pertanyaan | "Apa yang terjadi?" (laporan periodik) | "Apakah target tercapai? Di mana masalahnya?" |
| Data | Database operasional + tabel ringkasan MIS | Data mart terpisah (star schema) hasil ETL |
| Ciri | Laporan rinci, tabel | Scorecard vs target, drill-down, exception reporting |
| Interaksi | Membaca laporan | Menetapkan target, menindaklanjuti peringatan |

---

## G. Checklist Uji

**Akses & role**
- [ ] Login `owner` (portal internal) → langsung `/executive`; sidebar hanya grup **EIS** (+ Pusat Notifikasi di OAS).
- [ ] Login `admin` → sidebar punya grup TPS, OAS, KMS, ES, **EIS**; semua halaman EIS terbuka.
- [ ] `/api/eis/overview` tanpa token → 401; token `customer`, `manager`, `store` → 403.
- [ ] Owner membuka `/manager/po` → dialihkan ke `/executive`.

**Sidebar per subsistem**
- [ ] Setiap role: menu terkelompok sesuai tabel E.3, urutan grup TPS→EIS, grup kosong tidak tampil.
- [ ] Store staff mode Kasir vs mode Online CS menampilkan item yang benar (Retur & Live Chat hanya di Online CS).
- [ ] "Direktori Pelanggan" membuka tab pelanggan; hanya satu item aktif.
- [ ] `/executive/alerts` aktif → hanya "Peringatan" yang tersorot, bukan "Ringkasan Eksekutif".
- [ ] Status lipat grup bertahan setelah reload; header menampilkan chip subsistem.

**Fitur 1: Scorecard**
- [ ] Kartu menampilkan hijau, kuning, dan merah sesuai `eis_kpi_actuals` (bandingkan dengan output V7 `verify_eis_db.py`).
- [ ] Panah perubahan `RMA_RATE` turun = hijau.
- [ ] Klik kartu → grafik 12 bulan aktual vs target.
- [ ] Label "Termasuk data simulasi" muncul.

**Fitur 2: Drill-down**
- [ ] Perusahaan → cabang (termasuk ONLINE) → kategori → brand → produk berjalan; breadcrumb bisa naik level.
- [ ] Σ nilai baris = total level atas (REVENUE, ORDERS, UNITS_SOLD).
- [ ] Refresh browser di level brand → tampilan sama (state di URL).

**Fitur 3: Exception reporting**
- [ ] Turunkan ambang `ALR-REV-COMPANY-YELLOW` ke 200 → Refresh Data → alert baru muncul, lonceng Owner bertambah, ada entri `oas__notification_outbox` template `eis_alert` (untuk rule ber-channel whatsapp).
- [ ] Tandai Diketahui / Selesaikan tersimpan dengan nama & waktu, dan tercatat di Audit Log.
- [ ] "Lihat Detail" membuka drill-down dengan filter yang tepat.

**Target**
- [ ] Ubah target REVENUE bulan ini → status kartu berubah tanpa Refresh Data; tercatat di Audit Log.
- [ ] Kolom periode yang sudah ditutup terkunci (API mengembalikan 423 bila dipaksa).

**Integritas data**
- [ ] Refresh Data 2× → angka tidak berlipat.
- [ ] Rekonsiliasi: omset non-sintetis EIS bulan ini = omset bulan ini di halaman Finance (V10 `verify_eis_db.py` selisih 0).
- [ ] `python run.py` (debug) → job scheduler EIS hanya terdaftar **sekali** (cek log).
- [ ] Halaman lain (POS, checkout, MIS, DSS, ES, KMS) tetap berfungsi.

---

## H. Di Luar Cakupan

Temuan audit lain (keamanan order/POS, stok tidak berkurang, angka MIS hardcode, sisa brand Overtone, dsb.) **tidak** dikerjakan di sini. Hal-hal itu punya daftar perbaikan tersendiri. Jangan mengubah file selain yang disebut dokumen ini, kecuali untuk memperbaiki error yang menghalangi pengujian (catat di laporan).

---

## MASTER PROMPT — EIS TAHAP 2 + SIDEBAR SUBSISTEM

```
Kamu bekerja di proyek Focalpoint.pro (folder "Ticksy V4"): backend Flask 3 + Flask-SQLAlchemy 3.1 (2 database: overtone_store dan focalpoint_eis via bind "eis") + PyMySQL (MySQL XAMPP), frontend React 18 + Vite + Tailwind + Recharts.

KONTEKS: Tahap 1 EIS (EIS_ARAHAN.md) sudah selesai: 13 tabel focalpoint_eis, services eis_etl.py / eis_kpi.py / eis_alerts.py, init_eis_db.py, verify_eis_db.py, role "executive" + akun owner. Jalankan `python verify_eis_db.py` dulu. Jika scorecard (V7) kosong, jalankan `python init_eis_db.py --demo-history`.

TUGAS: Kerjakan SELURUH isi file EIS_TAHAP2_ARAHAN.md (bagian A sampai G):
A. API /api/eis (backend/app/api/eis.py) sesuai kontrak JSON di dokumen.
B. services/eis_notify.py, template WhatsApp "eis_alert", scheduler EIS 01:00 WIB dengan pengaman reloader (terapkan juga ke scheduler MIS).
C. Role & routing executive, demo login Owner, redirect 401 internal.
D. 4 halaman di frontend/src/pages/executive/ + komponen pendukung.
E. Sidebar internal dikelompokkan per subsistem (TPS, OAS, KMS, MIS, DSS, ES, EIS) memakai registry tunggal internalNav.js, menggantikan ROLE_MENUS. Ikuti tabel pemetaan E.3 persis. Perbaiki UserManagement ?tab=customers.
F. Dokumentasi README (7 subsistem, 2 database, MIS vs EIS) + subjudul MIS.

BATASAN WAJIB:
1. JANGAN menjalankan init_overtone_db.py. JANGAN mengubah skema tabel focalpoint_eis.
2. Semua endpoint /api/eis/* wajib @roles_required(ROLE_EXECUTIVE, ROLE_SUPER_ADMIN).
3. Jangan menduplikasi rumus KPI. Status/capaian/prorata dibaca dari eis_kpi_actuals. Drill-down hanya agregat SUM dari tabel fakta, rasio dihitung setelah SUM.
4. Query agregat SQL dengan parameter ter-bind; kolom GROUP BY dari whitelist.
5. EIS hanya MEMBACA overtone_store; menulis hanya ke focalpoint_eis, oas__notifications, oas__notification_outbox, oas__audit_logs.
6. Pakai token desain & komponen UI yang ada (Card, Badge, Button, Modal, Skeleton, EmptyState, ConfirmDialog, toast). Teks UI Bahasa Indonesia. Status ditampilkan dengan teks + warna.
7. Label "Termasuk data simulasi" wajib saat has_synthetic = true.
8. Jangan mengerjakan perbaikan di luar cakupan (bagian H).

URUTAN KERJA:
1. Baca EIS_TAHAP2_ARAHAN.md seluruhnya, lalu baca services eis_*.py, eis_models.py, security.py, notifications.py, outbox_service.py, InternalLayout.jsx, App.jsx, AuthContext.jsx.
2. Backend A → B. Uji tiap endpoint dengan token owner, admin, manager, customer (curl atau script kecil). Cocokkan angka overview dengan output verify_eis_db.py.
3. Frontend C → E → D. Pastikan `npm run build` tanpa error.
4. Dokumentasi F.
5. Jalankan seluruh checklist G dan perbaiki yang gagal.
6. Laporkan: file dibuat/diubah, daftar endpoint + contoh respons, uraian tiap halaman, hasil checklist G (centang/silang + alasan), dan perbedaan dokumen vs kode yang kamu temukan beserta keputusanmu.
```
