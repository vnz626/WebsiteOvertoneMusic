# Arahan Perombakan Subsistem ES (Expert System)

> Proyek: **Focalpoint.pro / Ticksy V4**
> Tujuan: merampingkan ES menjadi sistem pakar yang **jujur secara metode** (forward chaining sungguhan + Certainty Factor yang benar), menghapus fitur yang hanya berlabel ES, dan membangun ES pengganti: **Gear Troubleshooter** (customer) + **Diagnosa Kelayakan Garansi RMA** yang dirombak (staf).

---

## 0. Ringkasan Keputusan

| Item | Keputusan | Alasan singkat |
|---|---|---|
| `POST /api/es/concierge-triage` | **HAPUS** | Tidak dipanggil frontend; isinya hanya `if "garansi" in query`. |
| `GET /api/es/dss-risk-factors` | **HAPUS** | Tidak dipanggil `SmartRestockDSS.jsx`; risiko vendor hardcode berdasarkan nama brand. |
| `GET /api/es/consultations` | **HAPUS** (opsional dipertahankan untuk admin) | Tidak dipakai UI mana pun. |
| `GET /api/es/facts` | **PERTAHANKAN & PAKAI** | Selama ini tidak dipakai, padahal seharusnya jadi sumber daftar gejala (bukan hardcode di JSX). |
| `GET /api/es/deadstock-advisor` | **HAPUS dari ES** | Umur stok disimulasikan dari ID produk. Frontend membaca `tactical_action` padahal API mengirim `action_type`, sehingga badge ES di simulator pun tidak pernah muncul. |
| `POST /api/es/recommend-gear` & `POST /api/es/check-compatibility` | **KELUARKAN dari ES** (lihat §2.4) | Hasil rekomendasi berasal dari `_optimize_rig_for_budget` (heuristik), bukan dari rule. |
| `POST /api/es/diagnose-rma` | **PERTAHANKAN, rombak basis pengetahuan** | Alurnya sudah benar (diagnosa → vonis → update retur → audit). |
| `GET/POST/PUT /api/es/rules` | **PERTAHANKAN + pasang auth** | Dibutuhkan admin (tab `es_rules` di KmsManager). |
| `GET /api/es/analytics` | **PERTAHANKAN** | Dipakai MIS Dashboard. |
| Tabel `es__symptoms_facts`, `es__rules`, `es__consultations` | **PERTAHANKAN** + tambah 1 tabel `es__conclusions` | Pondasi ES baru. |
| Rule `RULE-SHOOT-*`, `RULE-COMPAT-*`, `RULE-DEADSTOCK-001`, `RULE-VENDOR-001` + fakta pasangannya | **HAPUS dari seeder** | Tidak lagi punya konsumen. |
| **BARU:** Gear Troubleshooter (`/troubleshoot`) | **BUAT** | Domain diagnosis klasik, chaining nyata, terhubung ke KMS & RMA. |

Urutan pengerjaan: **Fase 1 (keamanan) → Fase 2 (hapus) → Fase 3 (engine) → Fase 4 (RMA) → Fase 5 (Troubleshooter) → Fase 6 (dokumentasi & uji)**.

> ⚠️ Sebelum mulai: `git add -A && git commit -m "snapshot sebelum perombakan ES"` dan backup database `overtone_store` (export via phpMyAdmin).

---

## Fase 1 — Tambal Keamanan (WAJIB, kerjakan duluan)

**Masalah:** Tidak satu pun endpoint di `backend/app/api/es.py` memakai `roles_required` (hanya di-import), dan tidak ada guard global di `app/__init__.py`. Siapa pun tanpa login bisa:
- menambah/mengubah rule pakar (`POST/PUT /api/es/rules`);
- memanggil `POST /api/es/diagnose-rma` dengan `execute_action: true` → status retur pelanggan berubah menjadi approved/rejected.

**Tindakan** (ikuti pola dekorator yang sudah dipakai di `api/returns.py` / `api/admin.py`):

| Endpoint | Akses |
|---|---|
| `GET /api/es/facts?domain=gear_troubleshoot` | Publik (hanya domain customer) |
| `POST /api/es/troubleshoot/*` (baru) | Publik / customer |
| `GET /api/es/facts?domain=rma_diagnostic` | `ROLE_STORE_STAFF`, `ROLE_WAREHOUSE_STAFF`, `ROLE_SUPER_ADMIN` |
| `POST /api/es/diagnose-rma` | `ROLE_STORE_STAFF`, `ROLE_WAREHOUSE_STAFF`, `ROLE_SUPER_ADMIN` |
| `GET/POST/PUT /api/es/rules` | `ROLE_SUPER_ADMIN` |
| `GET /api/es/analytics` | `ROLE_SUPER_ADMIN`, `ROLE_MANAGER` |

Tambahan:
- Isi `actor_id` dan `actor_role` di `ESConsultation` dari JWT (sekarang selalu `None` / `"staff"`).
- Validasi `certainty_factor` pada create/update rule: harus `0 < cf ≤ 1`.
- Validasi `conditions_json`: setiap kode fakta harus ada di `es__symptoms_facts` atau sebagai kesimpulan rule lain.

---

## Fase 2 — Penghapusan

### 2.1 Backend: `backend/app/api/es.py`

Hapus fungsi + route berikut:
- `concierge_triage()` — `POST /concierge-triage`
- `dss_risk_factors()` — `GET /dss-risk-factors`
- `deadstock_advisor()` — `GET /deadstock-advisor`
- `get_consultations()` — `GET /consultations` (opsional)
- `recommend_gear()`, `check_compatibility()` beserta helper-nya **dipindah** (lihat §2.4), bukan dihapus begitu saja:
  `_extract_mounts`, `_estimate_product_weight_grams`, `_parse_gimbal_payload_grams`, `_get_effective_variant`, `_classify_product_role`, `_score_product_for_scenario`, `_pareto_ladder`, `_optimize_rig_for_budget`.

Setelah itu bersihkan import yang tidak terpakai (`TPSBundle`, `KMSBrandSupplier`, `MisProductPerformance`, `TPSStoreBranch`, `math`, `re`, dll. — cek satu per satu).

Target: `es.py` turun dari ±1.430 baris menjadi ±400–500 baris.

### 2.2 Frontend: Deadstock Simulator

File: `frontend/src/pages/clearance/DeadstockClearanceSimulator.jsx`
- Hapus state `esAdvisorData` (±baris 32) dan pemanggilan `api.get("/es/deadstock-advisor")` (±baris 55) dari `Promise.all`.
- Hapus `esAdviceByVariant` (±baris 179–186) dan pemakaiannya (±baris 191–195).
- Hapus kartu **"Saran Taktis ES Deadstock Advisor"** (±baris 455 dst.).
- Hapus badge `ES: …` di tabel (±baris 802–805).
- Simulator tetap berjalan dengan aging bucket + margin guardrail miliknya sendiri.

### 2.3 Seeder: `backend/init_overtone_db.py`

Di blok **"M. Subsistem ke-6: ES"** (±baris 1697 dst.):
- `es_facts_spec`: hapus semua fakta domain `shoot_recommender`, `rig_compatibility`, `deadstock_strategy`, `vendor_risk`, dan ganti fakta `rma_diagnostic` lama dengan fakta netral baru (§4).
- `es_rules_spec`: hapus `RULE-SHOOT-001..005`, `RULE-COMPAT-001..005`, `RULE-RMA-001..006` (diganti), `RULE-DEADSTOCK-001`, `RULE-VENDOR-001`.
- Blok contoh `es__consultations` (±baris 1866): sesuaikan dengan domain baru (`gear_troubleshoot`, `rma_diagnostic`) atau kosongkan.
- Perbarui komentar jumlah fakta/aturan dan print ringkasan di akhir.

### 2.4 Rig Advisor — pilih salah satu

**Opsi A (disarankan): pindahkan jadi fitur katalog biasa, lepas label ES**
1. Buat `backend/app/api/rig_builder.py` (blueprint `rig_bp`, prefix `/api/rig`), pindahkan `recommend_gear` → `POST /api/rig/recommend` dan `check_compatibility` → `POST /api/rig/compatibility` beserta helper-nya.
2. Hapus semua penggunaan `ESRule`, `combine_cf`, `confidence_score`, dan penyimpanan `ESConsultation` dari kode yang dipindah. Tampilkan hasil apa adanya (kecocokan mount, payload %, total harga vs anggaran) tanpa angka "keyakinan pakar".
3. Daftarkan blueprint di `app/__init__.py`.
4. `CinemaRigAdvisor.jsx`: ganti endpoint ke `/rig/recommend` & `/rig/compatibility`; hapus teks "Expert System", "Forward Chaining", "Certainty Factor", dan badge persen keyakinan. Ganti judul menjadi **"Rig Builder"**.
5. Ubah label menu (route `/rig-advisor` boleh tetap, atau ganti ke `/rig-builder` + redirect):
   - `components/hero/HeroNavbar.jsx` ±baris 21: `"Rig Advisor"` → `"Rig Builder"`
   - `components/layout/InternalLayout.jsx` ±baris 66, 110, 120, 130: hapus `(ES)` dari label
   - `components/support/FloatingConciergeWidget.jsx` ±baris 540: `🔬 Rig Advisor (ES)` → `🧰 Rig Builder`
   - `pages/MIS/Dashboard.jsx` ±baris 329 dan `pages/customer/ProductDetail.jsx` ±baris 420: sesuaikan teks

**Opsi B: hapus total**
1. Hapus `pages/customer/CinemaRigAdvisor.jsx`, import-nya di `App.jsx` (±baris 21) dan route `/rig-advisor` + `/advisor` (±baris 112–113).
2. Hapus link di: `HeroNavbar.jsx` (±21), `InternalLayout.jsx` (±66, 110, 120, 130), `FloatingConciergeWidget.jsx` (±540), `MIS/Dashboard.jsx` (±325–333), `ProductDetail.jsx` (±415–424, termasuk kartu promosinya).
3. Hapus fungsi `recommend_gear`, `check_compatibility`, dan semua helper rig di `es.py`.

> Pada Opsi A maupun B, slot menu customer yang kosong diisi **"Troubleshooter"** (Fase 5).

---

## Fase 3 — Inference Engine Baru

Ganti logika pencocokan satu-putaran (`match_conditions` + `combine_cf` global) dengan engine forward chaining sungguhan. Simpan di file terpisah: **`backend/app/services/es_engine.py`**, dipakai bersama oleh Troubleshooter dan RMA.

### 3.1 Konsep

- **Working memory (WM):** `dict[fact_code → cf]`, berisi fakta dari jawaban user + fakta hasil inferensi.
- **Tiga jenis fakta** (dibedakan dari prefix kode):
  - `G_*` / `O_*` / `A_*` = gejala/observasi/administratif (input user)
  - `H_*` = hipotesis antara (dihasilkan rule, bisa memicu rule lain → inilah *chaining*)
  - `D_*` = diagnosis/kesimpulan akhir (punya detail solusi di `es__conclusions`)
- **Forward chaining:** ulangi siklus *match → fire → tambah ke WM* sampai tidak ada rule baru yang menyala (fixpoint). Setiap rule hanya boleh menyala sekali.
- **Certainty Factor:**
  - CF jawaban user (skala di UI):

    | Jawaban | CF_user |
    |---|---|
    | Pasti ya | 1.0 |
    | Hampir pasti | 0.8 |
    | Kemungkinan besar | 0.6 |
    | Mungkin | 0.4 |
    | Tidak tahu / Tidak | 0 (tidak masuk WM) |

  - Premis `all` (AND): `CF_premis = min(CF fakta premis)`
  - Premis `any` (OR): `CF_premis = max(CF fakta premis yang ada)`
  - CF hasil rule: `CF_hasil = CF_premis × CF_rule`
  - Jika ≥2 rule menyimpulkan **fakta yang sama**: gabungkan `CF_lama + CF_baru × (1 − CF_lama)`. **Jangan** menggabungkan CF antar-kesimpulan yang berbeda (kesalahan engine lama).
  - Ambang: fakta dianggap aktif jika `CF ≥ 0.2`.
- **Explanation facility:** simpan jejak `trace` berurutan (rule apa, premis apa dengan CF berapa, menghasilkan apa). Tampilkan di UI sebagai "Bagaimana sistem menyimpulkan ini?".
- **Tanpa angka karangan:** jika tidak ada `D_*` terbentuk, kembalikan `status: "INCONCLUSIVE"` — bukan confidence default 0.85/0.70.

### 3.2 Kerangka kode

```python
# backend/app/services/es_engine.py
THRESHOLD = 0.2

def _premise_cf(conditions, wm):
    if isinstance(conditions, list):
        conditions = {"all": conditions}
    if "all" in conditions:
        vals = [wm.get(f, 0) for f in conditions["all"]]
        return min(vals) if vals and min(vals) >= THRESHOLD else 0
    if "any" in conditions:
        vals = [wm[f] for f in conditions["any"] if wm.get(f, 0) >= THRESHOLD]
        return max(vals) if vals else 0
    return 0

def _combine(old, new):
    return old + new * (1 - old)

def infer(rules, initial_facts):
    """rules: list ESRule (aktif, domain sama). initial_facts: {fact_code: cf_user}"""
    wm = {k: v for k, v in initial_facts.items() if v >= THRESHOLD}
    fired, trace = set(), []
    changed = True
    while changed:                       # forward chaining sampai fixpoint
        changed = False
        for r in sorted(rules, key=lambda x: x.priority or 0, reverse=True):
            if r.id in fired:
                continue
            p_cf = _premise_cf(r.conditions_json, wm)
            if p_cf <= 0:
                continue
            out_cf = round(p_cf * r.certainty_factor, 4)
            target = r.conclusion_verdict          # kode H_* atau D_*
            before = wm.get(target)
            wm[target] = out_cf if before is None else round(_combine(before, out_cf), 4)
            fired.add(r.id)
            changed = True
            trace.append({
                "rule_code": r.rule_code,
                "premises": {f: wm.get(f) for f in _flatten(r.conditions_json)},
                "premise_cf": p_cf, "rule_cf": r.certainty_factor,
                "concludes": target, "cf_after": wm[target],
            })
    diagnoses = sorted(
        [(k, v) for k, v in wm.items() if k.startswith("D_")],
        key=lambda x: x[1], reverse=True)
    return {"working_memory": wm, "trace": trace, "diagnoses": diagnoses}

def next_question(rules, answered, wm, fact_catalog):
    """Pertanyaan adaptif: pilih gejala yang belum ditanya dan paling sering
    muncul di rule yang premisnya sudah sebagian terpenuhi."""
    score = {}
    for r in rules:
        prem = _flatten(r.conditions_json)
        if not any(wm.get(f, 0) >= THRESHOLD for f in prem):
            continue
        for f in prem:
            if f in answered or f.startswith(("H_", "D_")):
                continue
            score[f] = score.get(f, 0) + 1
    if not score:
        return None
    best = max(score, key=score.get)
    return fact_catalog.get(best)
```

> `_flatten(cond)` mengembalikan list kode fakta dari `{"all": [...]}` / `{"any": [...]}` / list.

### 3.3 Perubahan skema database

**`es__rules`** — tambah kolom:
- `priority INT DEFAULT 0` (resolusi konflik: rule penolakan RMA diprioritaskan)

**`es__symptoms_facts`** — tambah kolom:
- `question_text VARCHAR(255)` — kalimat pertanyaan untuk UI ("Apakah body kamera terasa panas saat disentuh?")
- `is_entry BOOLEAN DEFAULT 0` — gejala yang ditanyakan di awal (keluhan utama)
- `audience VARCHAR(20)` — `customer` / `staff`
- Kolom `weight` boleh dihapus (tidak pernah dipakai engine).

**Tabel baru `es__conclusions`:**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | INT PK | |
| `code` | VARCHAR(50) UNIQUE | `D_OVERHEAT_SETTING`, dst. |
| `domain` | VARCHAR(50) | `gear_troubleshoot` / `rma_diagnostic` |
| `title` | VARCHAR(255) | Judul diagnosis untuk user |
| `description` | TEXT | Penjelasan penyebab |
| `action_type` | VARCHAR(30) | `SELF_FIX`, `SETTING_CHANGE`, `SERVICE`, `RMA_CANDIDATE`, `RMA_APPROVE`, `RMA_REJECT`, `RMA_MANUAL`, `PAID_SERVICE` |
| `solution_steps` | JSON | Daftar langkah perbaikan |
| `kms_article_id` | INT FK NULL | Artikel KMS rujukan (audience customer untuk troubleshooter) |

Tambahkan model `ESConclusion` di `models.py`, `CREATE TABLE` di seeder, dan relasi `ESRule.conclusion_verdict → ESConclusion.code` (lunak, tanpa FK karena bisa juga kode `H_*`).

---

## Fase 4 — Rombak Diagnosa Kelayakan Garansi (RMA)

### 4.1 Masalah yang diperbaiki
Label gejala lama di `components/es/EsRmaDiagnosticModal.jsx` (baris 18–23) sudah memuat vonisnya, misal *"…(Cacat Pabrik)"*, *"…(Kelalaian)"*. Teknisi sebenarnya memilih vonis sendiri; satu gejala = satu rule = satu vonis. Tidak ada penalaran.

### 4.2 Fakta baru (observasi netral, `audience = staff`)

| Kode | Pertanyaan untuk teknisi |
|---|---|
| `O_GARIS_PIXEL_LURUS` | Terlihat garis pixel lurus vertikal/horizontal yang konsisten di semua ISO? |
| `O_TITIK_TERANG_KELOMPOK` | Terdapat kelompok titik terang yang posisinya tetap? |
| `O_POLA_PELANGI` | Terdapat pola pelangi/goresan berwarna di permukaan sensor? |
| `O_LDI_BERUBAH` | Indikator LDI berubah warna? |
| `O_KOROSI_KONEKTOR` | Terlihat korosi/oksidasi pada konektor atau PCB? |
| `O_FILAMEN_DALAM_LENSA` | Terlihat filamen/jaring halus di elemen dalam lensa? |
| `O_PENYOK_BENTURAN` | Terdapat penyok/retak bekas benturan pada body/mount? |
| `O_SEGEL_SERVIS_RUSAK` | Segel servis/sekrup terlihat pernah dibuka? |
| `O_DRIFT_TANPA_KERUSAKAN_FISIK` | Gimbal drift setelah kalibrasi, tanpa kerusakan fisik? |
| `O_PORT_TIDAK_ADA_SINYAL` | Port HDMI/SDI tidak mengeluarkan sinyal setelah ganti kabel & monitor? |
| `A_MASA_GARANSI_AKTIF` | Unit masih dalam masa garansi? *(diisi otomatis dari tanggal order)* |
| `A_MASA_GARANSI_HABIS` | Masa garansi sudah habis? *(otomatis)* |
| `A_SERIAL_COCOK_INVOICE` | Nomor seri unit cocok dengan invoice? *(otomatis dari `tps__inventory_logs`)* |

> Fakta `A_*` diisi backend dari data order/serial, bukan dipilih manual — ini menambah nilai integrasi ES × TPS.

### 4.3 Basis aturan RMA (15 rule)

| Kode | IF | THEN | CF | Prioritas |
|---|---|---|---|---|
| RMA-01 | `O_GARIS_PIXEL_LURUS` | `H_CACAT_SENSOR` | 0.85 | 0 |
| RMA-02 | `O_TITIK_TERANG_KELOMPOK` AND `O_POLA_PELANGI` | `H_PAPARAN_LASER` | 0.90 | 0 |
| RMA-03 | `O_LDI_BERUBAH` | `H_KONTAK_CAIRAN` | 0.90 | 0 |
| RMA-04 | `O_KOROSI_KONEKTOR` | `H_KONTAK_CAIRAN` | 0.80 | 0 |
| RMA-05 | `O_FILAMEN_DALAM_LENSA` | `H_JAMUR` | 0.90 | 0 |
| RMA-06 | `O_PENYOK_BENTURAN` | `H_KERUSAKAN_FISIK` | 0.85 | 0 |
| RMA-07 | `O_SEGEL_SERVIS_RUSAK` | `H_DIBONGKAR_PIHAK_LAIN` | 0.90 | 0 |
| RMA-08 | `O_DRIFT_TANPA_KERUSAKAN_FISIK` | `H_CACAT_IMU` | 0.75 | 0 |
| RMA-09 | `O_PORT_TIDAK_ADA_SINYAL` | `H_CACAT_ELEKTRONIK` | 0.70 | 0 |
| RMA-10 | ANY(`H_PAPARAN_LASER`, `H_KONTAK_CAIRAN`, `H_JAMUR`, `H_KERUSAKAN_FISIK`, `H_DIBONGKAR_PIHAK_LAIN`) | `H_KELALAIAN` | 0.95 | 5 |
| RMA-11 | ANY(`H_CACAT_SENSOR`, `H_CACAT_IMU`, `H_CACAT_ELEKTRONIK`) | `H_CACAT_PRODUKSI` | 0.95 | 0 |
| RMA-12 | `H_CACAT_PRODUKSI` AND `A_MASA_GARANSI_AKTIF` AND `A_SERIAL_COCOK_INVOICE` | `D_RMA_APPROVE` | 0.95 | 0 |
| RMA-13 | `H_KELALAIAN` | `D_RMA_REJECT` | 0.95 | 10 |
| RMA-14 | `H_CACAT_PRODUKSI` AND `A_MASA_GARANSI_HABIS` | `D_PAID_SERVICE` | 0.90 | 0 |
| RMA-15 | `H_CACAT_PRODUKSI` AND `H_KELALAIAN` | `D_RMA_MANUAL` | 0.90 | 20 |

**Kebijakan keputusan akhir** (di `diagnose_rma`, setelah `infer()`):
1. Jika `D_RMA_MANUAL` aktif → **MANUAL_INSPECTION_REQUIRED** (bukti bertentangan).
2. Else jika `CF(D_RMA_REJECT) ≥ 0.5` → **REJECTED_USER_FAULT**.
3. Else jika `CF(D_RMA_APPROVE) ≥ 0.6` → **APPROVED_WARRANTY_DEFECT**.
4. Else jika `D_PAID_SERVICE` aktif → **PAID_SERVICE_OFFER**.
5. Else → **MANUAL_INSPECTION_REQUIRED** (tanpa angka confidence karangan).

### 4.4 Perubahan kode
- `diagnose_rma()`: ganti loop `match_conditions` dengan `es_engine.infer()`. Input `symptoms` berubah format menjadi `{"O_LDI_BERUBAH": 0.8, ...}`. Isi fakta `A_*` otomatis dari `return_req.order` (tanggal order vs masa garansi produk) dan serial.
- `execute_action`: tetap ada, **wajib** role staf (Fase 1) dan **jangan pernah** auto-approve tanpa klik konfirmasi teknisi di UI.
- Simpan `trace` ke `ESConsultation.matched_rules_json`.
- `EsRmaDiagnosticModal.jsx`:
  - Ambil daftar observasi dari `GET /api/es/facts?domain=rma_diagnostic` (hapus array hardcode baris 18–23 dan pre-select berbasis alasan pelanggan baris 39–46).
  - Setiap observasi diberi pilihan skala keyakinan (Pasti/Hampir pasti/Kemungkinan besar/Mungkin/Tidak).
  - Tampilkan panel **"Jejak Penalaran"** dari `trace` (contoh: `O_LDI_BERUBAH (0.8) → RMA-03 → H_KONTAK_CAIRAN (0.72) → RMA-10 → H_KELALAIAN (0.68) → RMA-13 → D_RMA_REJECT (0.65)`).

---

## Fase 5 — ES Pengganti: Gear Troubleshooter (customer)

### 5.1 Alur pengguna
1. Halaman baru **`/troubleshoot`** (judul: *"Gear Troubleshooter — Kenapa gear saya bermasalah?"*).
2. Pilih **keluhan utama** (fakta `is_entry = 1`), misal: "Kamera mati sendiri", "Rekaman berhenti/error kartu", "Gambar berkedip", "Ada titik/bercak di gambar", "Autofokus bermasalah", "Audio berdesis/putus", "Tidak ada sinyal ke monitor", "Gimbal bergeser sendiri".
3. Sistem mengajukan **pertanyaan lanjutan adaptif** satu per satu (`next_question`), user menjawab dengan skala keyakinan. Maksimal ±8 pertanyaan.
4. Hasil: daftar diagnosis terurut CF, masing-masing dengan:
   - penjelasan penyebab + langkah solusi (`solution_steps`)
   - tautan artikel KMS publik
   - jejak penalaran ("Bagaimana sistem menyimpulkan ini?")
   - tombol aksi sesuai `action_type`:
     - `SELF_FIX` / `SETTING_CHANGE` → "Masalah teratasi?" (feedback)
     - `SERVICE` → link WhatsApp showroom / form servis
     - `RMA_CANDIDATE` → **"Ajukan Klaim Garansi"** → buka `/returns` dengan hasil diagnosa terlampir (session_code)
5. Jika `INCONCLUSIVE` → arahkan ke Live Concierge.

### 5.2 Endpoint baru (di `es.py`)

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/api/es/troubleshoot/entries` | Daftar keluhan utama (`is_entry=1`, domain `gear_troubleshoot`) |
| `POST` | `/api/es/troubleshoot/next` | Body: `{answers: {kode: cf}}` → jalankan `infer()` + `next_question()`; balas pertanyaan berikutnya atau `done: true` |
| `POST` | `/api/es/troubleshoot/result` | Body: `{answers}` → `infer()` final, simpan `ESConsultation` (domain `gear_troubleshoot`, `actor_id` jika login), balas diagnosis + trace + detail `es__conclusions` |

Integrasi RMA: `CustomerReturns.jsx` menerima query `?es_session=ES-TS-XXXX`; backend `returns.py` menyimpan session code itu ke return request supaya teknisi melihat hasil troubleshoot awal pelanggan di `EsRmaDiagnosticModal`.

### 5.3 Basis pengetahuan awal

**Fakta gejala (domain `gear_troubleshoot`, audience `customer`)** — ★ = `is_entry`

| Kode | Pertanyaan |
|---|---|
| ★ `G_MATI_SAAT_REKAM` | Kamera mati sendiri saat sedang merekam? |
| ★ `G_TIDAK_MAU_NYALA` | Kamera tidak mau menyala sama sekali? |
| ★ `G_REKAM_BERHENTI_SENDIRI` | Rekaman berhenti sendiri di tengah jalan? |
| ★ `G_FILE_KORUP` | File video tidak bisa dibuka/korup? |
| ★ `G_GAMBAR_FLICKER` | Gambar berkedip/bergaris bergerak? |
| ★ `G_TITIK_TERANG_DI_GAMBAR` | Ada titik terang kecil di gambar? |
| ★ `G_BERCAK_GELAP` | Ada bercak gelap/buram di gambar? |
| ★ `G_AF_HUNTING` | Autofokus maju-mundur tidak mengunci? |
| ★ `G_ERROR_LENSA` | Muncul pesan error lensa/komunikasi lensa? |
| ★ `G_KABUT_DALAM_LENSA` | Terlihat kabut/jaring halus di dalam lensa? |
| ★ `G_AUDIO_DESIS` | Audio rekaman berdesis/noise tinggi? |
| ★ `G_AUDIO_PUTUS_PUTUS` | Audio putus-putus/drop-out? |
| ★ `G_TIDAK_ADA_SINYAL_HDMI` | Monitor eksternal tidak menerima gambar? |
| ★ `G_GIMBAL_DRIFT` | Gimbal bergeser sendiri walau tidak disentuh? |
| `G_BODY_PANAS` | Body kamera terasa sangat panas / muncul ikon suhu? |
| `G_REKAM_4K_HFR` | Merekam 4K 60p/120p atau codec bitrate tinggi? |
| `G_SUHU_LINGKUNGAN_TINGGI` | Syuting di bawah matahari langsung / ruangan panas? |
| `G_BATERAI_CEPAT_HABIS` | Indikator baterai turun sangat cepat? |
| `G_BATERAI_NON_ORI` | Memakai baterai non-original/third-party? |
| `G_BATERAI_ORI_LAMA` | Baterai original sudah dipakai > 2 tahun? |
| `G_SUDAH_GANTI_BATERAI` | Sudah dicoba dengan baterai lain yang terisi penuh? |
| `G_ERROR_KARTU` | Muncul pesan error kartu memori? |
| `G_KARTU_BUKAN_VPG` | Kartu tidak berlabel V60/V90/VPG? |
| `G_KARTU_DIPAKAI_ANTAR_KAMERA` | Kartu dipakai bergantian di kamera lain tanpa format ulang? |
| `G_KARTU_DICABUT_SAAT_MENYALA` | Kartu/baterai pernah dicabut saat kamera masih merekam/menulis? |
| `G_LAMPU_LED_ATAU_NEON` | Syuting di bawah lampu LED/neon/layar? |
| `G_SHUTTER_TIDAK_SESUAI` | Shutter tidak di 1/50 atau 1/100 (listrik 50Hz)? |
| `G_TITIK_POSISI_TETAP` | Titik selalu di posisi yang sama di setiap shot? |
| `G_TITIK_HILANG_SAAT_PIXEL_MAPPING` | Titik hilang setelah menjalankan Pixel Mapping? |
| `G_GARIS_LURUS_PIXEL` | Berupa garis lurus penuh, bukan titik? |
| `G_POLA_PELANGI_ATAU_GORESAN` | Terlihat pola pelangi/goresan berwarna? |
| `G_BERCAK_JELAS_DI_F_TINGGI` | Bercak makin jelas saat aperture f/11 ke atas? |
| `G_LENSA_ADAPTER` | Memakai lensa via adapter mount? |
| `G_FIRMWARE_ADAPTER_LAMA` | Firmware adapter/lensa belum pernah diperbarui? |
| `G_CAHAYA_RENDAH` | Terjadi di kondisi cahaya rendah/kontras rendah? |
| `G_KONTAK_LENSA_KOTOR` | Kontak elektronik lensa/mount terlihat kotor? |
| `G_DISIMPAN_LEMBAP` | Lensa disimpan lama tanpa dry box/dry cabinet? |
| `G_GAIN_KAMERA_TINGGI` | Level audio di kamera diset tinggi, gain di mic rendah? |
| `G_MIC_WIRELESS` | Memakai mic wireless? |
| `G_BANYAK_PERANGKAT_WIRELESS` | Banyak perangkat wireless lain di lokasi (venue/event)? |
| `G_SUDAH_GANTI_KABEL` | Sudah mencoba kabel HDMI/SDI lain? |
| `G_SUDAH_COBA_MONITOR_LAIN` | Sudah mencoba monitor lain? |
| `G_RESOLUSI_OUTPUT_TIDAK_DIDUKUNG` | Output kamera diset ke resolusi/fps yang mungkin tidak didukung monitor? |
| `G_BELUM_KALIBRASI` | Gimbal belum dikalibrasi ulang sejak masalah muncul? |
| `G_SUDAH_KALIBRASI` | Sudah kalibrasi ulang dan masalah tetap ada? |
| `G_BALANCE_SUDAH_BENAR` | Kamera sudah di-balance dengan benar di semua axis? |

**Aturan (30 rule)**

| Kode | IF | THEN | CF |
|---|---|---|---|
| TS-01 | `G_MATI_SAAT_REKAM` AND `G_BODY_PANAS` | `H_THERMAL` | 0.80 |
| TS-02 | `H_THERMAL` AND `G_REKAM_4K_HFR` | `D_OVERHEAT_SETTING` | 0.85 |
| TS-03 | `H_THERMAL` AND `G_SUHU_LINGKUNGAN_TINGGI` | `D_OVERHEAT_LINGKUNGAN` | 0.80 |
| TS-04 | `G_MATI_SAAT_REKAM` AND `G_BATERAI_CEPAT_HABIS` | `H_SUPLAI_DAYA` | 0.75 |
| TS-05 | `H_SUPLAI_DAYA` AND `G_BATERAI_NON_ORI` | `D_BATERAI_TIDAK_KOMPATIBEL` | 0.85 |
| TS-06 | `H_SUPLAI_DAYA` AND `G_BATERAI_ORI_LAMA` | `D_BATERAI_DEGRADASI` | 0.80 |
| TS-07 | `G_TIDAK_MAU_NYALA` AND `G_SUDAH_GANTI_BATERAI` | `D_KERUSAKAN_POWER_BOARD` | 0.70 |
| TS-08 | `G_REKAM_BERHENTI_SENDIRI` AND `G_ERROR_KARTU` | `H_MASALAH_MEDIA` | 0.80 |
| TS-09 | `H_MASALAH_MEDIA` AND `G_KARTU_BUKAN_VPG` | `D_KARTU_KURANG_CEPAT` | 0.90 |
| TS-10 | `H_MASALAH_MEDIA` AND `G_KARTU_DIPAKAI_ANTAR_KAMERA` | `D_FORMAT_ULANG_KARTU` | 0.80 |
| TS-11 | `G_FILE_KORUP` AND `G_KARTU_DICABUT_SAAT_MENYALA` | `D_FILE_KORUP_PENGGUNAAN` | 0.85 |
| TS-12 | `G_FILE_KORUP` AND `H_MASALAH_MEDIA` | `D_KARTU_KURANG_CEPAT` | 0.60 |
| TS-13 | `G_GAMBAR_FLICKER` AND `G_LAMPU_LED_ATAU_NEON` | `H_FLICKER_CAHAYA` | 0.85 |
| TS-14 | `H_FLICKER_CAHAYA` AND `G_SHUTTER_TIDAK_SESUAI` | `D_SHUTTER_TIDAK_SINKRON` | 0.90 |
| TS-15 | `G_TITIK_TERANG_DI_GAMBAR` AND `G_TITIK_POSISI_TETAP` | `H_PIXEL_SENSOR` | 0.80 |
| TS-16 | `H_PIXEL_SENSOR` AND `G_TITIK_HILANG_SAAT_PIXEL_MAPPING` | `D_HOT_PIXEL_NORMAL` | 0.85 |
| TS-17 | `H_PIXEL_SENSOR` AND `G_GARIS_LURUS_PIXEL` | `D_CACAT_SENSOR` | 0.85 |
| TS-18 | `H_PIXEL_SENSOR` AND `G_POLA_PELANGI_ATAU_GORESAN` | `D_SENSOR_TERBAKAR_LASER` | 0.80 |
| TS-19 | `G_BERCAK_GELAP` AND `G_BERCAK_JELAS_DI_F_TINGGI` | `D_DEBU_SENSOR` | 0.90 |
| TS-20 | `G_AF_HUNTING` AND `G_LENSA_ADAPTER` | `H_KOMUNIKASI_LENSA` | 0.75 |
| TS-21 | `H_KOMUNIKASI_LENSA` AND `G_FIRMWARE_ADAPTER_LAMA` | `D_UPDATE_FIRMWARE_ADAPTER` | 0.85 |
| TS-22 | `G_AF_HUNTING` AND `G_CAHAYA_RENDAH` | `D_BATAS_AF_LOW_LIGHT` | 0.70 |
| TS-23 | ANY(`G_ERROR_LENSA`, `H_KOMUNIKASI_LENSA`) AND `G_KONTAK_LENSA_KOTOR` | `D_BERSIHKAN_KONTAK` | 0.85 |
| TS-24 | `G_KABUT_DALAM_LENSA` AND `G_DISIMPAN_LEMBAP` | `D_JAMUR_LENSA` | 0.80 |
| TS-25 | `G_AUDIO_DESIS` AND `G_GAIN_KAMERA_TINGGI` | `D_GAIN_STAGING` | 0.85 |
| TS-26 | `G_AUDIO_PUTUS_PUTUS` AND `G_MIC_WIRELESS` | `H_INTERFERENSI_RF` | 0.75 |
| TS-27 | `H_INTERFERENSI_RF` AND `G_BANYAK_PERANGKAT_WIRELESS` | `D_GANTI_CHANNEL_RF` | 0.85 |
| TS-28 | `G_TIDAK_ADA_SINYAL_HDMI` AND `G_RESOLUSI_OUTPUT_TIDAK_DIDUKUNG` | `D_SETTING_OUTPUT` | 0.85 |
| TS-29 | `G_TIDAK_ADA_SINYAL_HDMI` AND `G_SUDAH_GANTI_KABEL` AND `G_SUDAH_COBA_MONITOR_LAIN` | `D_PORT_OUTPUT_RUSAK` | 0.80 |
| TS-30a | `G_GIMBAL_DRIFT` AND `G_BELUM_KALIBRASI` | `D_KALIBRASI_GIMBAL` | 0.85 |
| TS-30b | `G_GIMBAL_DRIFT` AND `G_SUDAH_KALIBRASI` AND `G_BALANCE_SUDAH_BENAR` | `D_IMU_GIMBAL_RUSAK` | 0.75 |

**Kesimpulan (`es__conclusions`, domain `gear_troubleshoot`)**

| Kode | Judul | action_type |
|---|---|---|
| `D_OVERHEAT_SETTING` | Overheat karena mode rekam berat | SETTING_CHANGE |
| `D_OVERHEAT_LINGKUNGAN` | Overheat karena suhu lingkungan | SELF_FIX |
| `D_BATERAI_TIDAK_KOMPATIBEL` | Baterai third-party tidak stabil | SELF_FIX |
| `D_BATERAI_DEGRADASI` | Kapasitas baterai menurun | SELF_FIX |
| `D_KERUSAKAN_POWER_BOARD` | Dugaan kerusakan rangkaian daya | RMA_CANDIDATE |
| `D_KARTU_KURANG_CEPAT` | Kecepatan kartu tidak memadai | SELF_FIX |
| `D_FORMAT_ULANG_KARTU` | Struktur file kartu tidak cocok | SELF_FIX |
| `D_FILE_KORUP_PENGGUNAAN` | File korup karena proses tulis terputus | SELF_FIX |
| `D_SHUTTER_TIDAK_SINKRON` | Shutter tidak sinkron dengan frekuensi lampu | SETTING_CHANGE |
| `D_HOT_PIXEL_NORMAL` | Hot pixel normal (bisa di-mapping) | SELF_FIX |
| `D_CACAT_SENSOR` | Dugaan cacat sensor | RMA_CANDIDATE |
| `D_SENSOR_TERBAKAR_LASER` | Sensor terkena paparan laser | SERVICE |
| `D_DEBU_SENSOR` | Debu di permukaan sensor | SERVICE |
| `D_UPDATE_FIRMWARE_ADAPTER` | Firmware adapter/lensa perlu update | SELF_FIX |
| `D_BATAS_AF_LOW_LIGHT` | Batas kemampuan AF di cahaya rendah | SETTING_CHANGE |
| `D_BERSIHKAN_KONTAK` | Kontak lensa kotor | SELF_FIX |
| `D_JAMUR_LENSA` | Indikasi jamur lensa | SERVICE |
| `D_GAIN_STAGING` | Gain staging audio kurang tepat | SETTING_CHANGE |
| `D_GANTI_CHANNEL_RF` | Interferensi frekuensi wireless | SETTING_CHANGE |
| `D_SETTING_OUTPUT` | Format output tidak didukung monitor | SETTING_CHANGE |
| `D_PORT_OUTPUT_RUSAK` | Dugaan kerusakan port output | RMA_CANDIDATE |
| `D_KALIBRASI_GIMBAL` | Gimbal perlu kalibrasi ulang | SELF_FIX |
| `D_IMU_GIMBAL_RUSAK` | Dugaan kerusakan sensor IMU gimbal | RMA_CANDIDATE |

Isi `solution_steps` tiap kesimpulan 3–5 langkah konkret (contoh `D_SHUTTER_TIDAK_SINKRON`: "Set shutter 1/50 untuk 25p atau 1/100 untuk 50p", "Aktifkan Flicker Reduction / Anti-Flicker", "Jika lampu LED murah, naikkan frekuensi PWM atau ganti lampu"). Buat 5–8 artikel KMS publik baru untuk ditautkan.

### 5.4 Frontend
- `pages/customer/GearTroubleshooter.jsx` (baru): stepper keluhan → pertanyaan adaptif (kartu pertanyaan + 5 tombol skala keyakinan + progress) → hasil (kartu diagnosis + bar CF + accordion solusi + "Jejak Penalaran" + tombol aksi).
- Route `/troubleshoot` di `App.jsx`; menu "Troubleshooter" di `HeroNavbar.jsx`; quick chip di `FloatingConciergeWidget.jsx`; link "Ada masalah dengan gear ini?" di `ProductDetail.jsx`.
- `CustomerReturns.jsx`: terima `?es_session=` dan tampilkan ringkasan diagnosa yang terlampir.

---

## Fase 6 — Dokumentasi & Pengujian

### 6.1 Dokumentasi
- `README.md`:
  - Baris subsistem ES di tabel arsitektur: ganti deskripsi menjadi *"Mesin inferensi forward chaining (multi-tahap, working memory, fakta antara) + Certainty Factor: Gear Troubleshooter untuk pelanggan dan Diagnosa Kelayakan Garansi RMA untuk teknisi."*
  - Bagian **"7. Sistem Pakar"**: hapus klaim Rig Advisor-ES, Advis Deadstock, Evaluasi Risiko Vendor DSS; tambahkan Troubleshooter + RMA baru + explanation facility.
  - Banner typing-SVG: ganti baris "Forward Chaining & Certainty Factor Cinema Rig Expert System".
  - Jika Opsi A, tambah Rig Builder sebagai fitur katalog (TPS), bukan ES.
- Tambahkan diagram pohon inferensi (gejala → hipotesis → diagnosis) di README atau dokumen laporan.

### 6.2 Uji engine (buat `backend/tests/test_es_engine.py`)

| Skenario | Input | Hasil yang diharapkan |
|---|---|---|
| Chaining 2 tingkat | `G_MATI_SAAT_REKAM=1.0, G_BODY_PANAS=0.8, G_REKAM_4K_HFR=1.0` | `H_THERMAL=0.64` → `D_OVERHEAT_SETTING=0.544` |
| Kombinasi CF fakta sama | `O_LDI_BERUBAH=1.0, O_KOROSI_KONEKTOR=1.0` | `H_KONTAK_CAIRAN = 0.9 + 0.8×0.1 = 0.98` |
| Di bawah ambang | `G_GAMBAR_FLICKER=0.4, G_LAMPU_LED_ATAU_NEON=0.4` → `H=0.34`; tambah `G_SHUTTER_TIDAK_SESUAI=0.2` | `min(0.34, 0.2)=0.2 × 0.9 = 0.18` → `D_SHUTTER_*` ada di WM tapi < 0.2, tidak ditampilkan |
| RMA konflik | `O_GARIS_PIXEL_LURUS=1, O_LDI_BERUBAH=1, A_*` aktif | `D_RMA_MANUAL` → MANUAL_INSPECTION_REQUIRED |
| RMA approve | `O_GARIS_PIXEL_LURUS=1, A_MASA_GARANSI_AKTIF=1, A_SERIAL_COCOK_INVOICE=1` | APPROVED_WARRANTY_DEFECT |
| Tidak ada rule menyala | `G_AUDIO_DESIS=1` saja | `INCONCLUSIVE`, tanpa angka confidence |
| Rule tidak menyala dua kali | Jalankan `infer()` dengan WM berulang | Jumlah entri `trace` per rule = 1 |

### 6.3 Uji keamanan & regresi
- [ ] `POST /api/es/rules` tanpa token → 401; dengan token customer → 403.
- [ ] `POST /api/es/diagnose-rma` tanpa token → 401.
- [ ] `GET /api/es/facts?domain=rma_diagnostic` tanpa token → 401/403.
- [ ] Simulator deadstock tetap jalan tanpa panel ES.
- [ ] MIS Dashboard: kartu analitik ES tampil (domain baru terhitung).
- [ ] Tab `es_rules` di KmsManager bisa menambah rule dengan premis `H_*` dan kolom `priority`.
- [ ] Tidak ada lagi link ke endpoint/halaman yang dihapus (`grep -rn "deadstock-advisor\|dss-risk\|concierge-triage" frontend/src`).
- [ ] Alur penuh: Troubleshooter → `D_CACAT_SENSOR` → "Ajukan Klaim" → retur tercipta → teknisi buka modal RMA → melihat hasil troubleshoot pelanggan → diagnosa → vonis.

---

## Lampiran — Ringkasan File yang Disentuh

| File | Aksi |
|---|---|
| `backend/app/api/es.py` | Pasang auth; hapus 4–6 endpoint; ganti engine; tambah endpoint troubleshoot |
| `backend/app/services/es_engine.py` | **Baru** — engine forward chaining + CF + trace + pertanyaan adaptif |
| `backend/app/api/rig_builder.py` | **Baru** (Opsi A) — pindahan recommend/compatibility tanpa label ES |
| `backend/app/models/models.py` | Tambah kolom `priority`, `question_text`, `is_entry`, `audience`; model `ESConclusion` |
| `backend/app/__init__.py` | Daftarkan `rig_bp` (Opsi A) |
| `backend/app/api/returns.py` | Simpan `es_session` dari Troubleshooter |
| `backend/init_overtone_db.py` | Ganti seed fakta/rule/konsultasi ES; tabel `es__conclusions` |
| `backend/tests/test_es_engine.py` | **Baru** |
| `frontend/src/components/es/EsRmaDiagnosticModal.jsx` | Fakta dari API, skala keyakinan, panel jejak penalaran |
| `frontend/src/pages/customer/GearTroubleshooter.jsx` | **Baru** |
| `frontend/src/pages/customer/CinemaRigAdvisor.jsx` | Opsi A: lepas label ES & ganti endpoint · Opsi B: hapus |
| `frontend/src/pages/clearance/DeadstockClearanceSimulator.jsx` | Hapus panel & badge ES |
| `frontend/src/pages/customer/CustomerReturns.jsx` | Terima `?es_session=` |
| `frontend/src/App.jsx` | Route `/troubleshoot`; (Opsi B) hapus `/rig-advisor` |
| `frontend/src/components/hero/HeroNavbar.jsx` | Menu Troubleshooter; ubah/hapus Rig Advisor |
| `frontend/src/components/layout/InternalLayout.jsx` | Ubah/hapus label "Cinema Rig Advisor (ES)" |
| `frontend/src/components/support/FloatingConciergeWidget.jsx` | Chip Troubleshooter; ubah/hapus chip Rig Advisor |
| `frontend/src/pages/MIS/Dashboard.jsx` | Sesuaikan tombol Rig Advisor |
| `frontend/src/pages/customer/ProductDetail.jsx` | Sesuaikan kartu Rig Advisor; tambah link Troubleshooter |
| `README.md` | Perbarui deskripsi ES |
