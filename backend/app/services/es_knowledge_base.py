"""
Basis pengetahuan Sistem Pakar (ES) Focalpoint.pro.

Dua domain:
  - gear_troubleshoot : Gear Troubleshooter untuk pelanggan (gejala G_* -> hipotesis H_* -> diagnosis D_*)
  - rma_diagnostic    : Diagnosa Kelayakan Garansi untuk teknisi (observasi O_* + administratif A_*)

Dipakai bersama oleh `init_overtone_db.py` (seed penuh) dan `migrate_es_v2.py`
(migrasi database yang sudah berjalan) lewat `seed_es_knowledge_base()`.
"""

from datetime import datetime, timedelta

DOMAIN_TS = "gear_troubleshoot"
DOMAIN_RMA = "rma_diagnostic"

# ---------------------------------------------------------------------------
# 1. FAKTA INPUT
# (kode, kategori, label singkat, pertanyaan, is_entry)
# ---------------------------------------------------------------------------
TS_FACTS = [
    # Keluhan utama (is_entry)
    ("G_MATI_SAAT_REKAM", "Daya & Suhu", "Kamera mati sendiri saat merekam", "Kamera mati sendiri saat sedang merekam?", True),
    ("G_TIDAK_MAU_NYALA", "Daya & Suhu", "Kamera tidak mau menyala", "Kamera tidak mau menyala sama sekali?", True),
    ("G_REKAM_BERHENTI_SENDIRI", "Media & File", "Rekaman berhenti sendiri", "Rekaman berhenti sendiri di tengah jalan?", True),
    ("G_FILE_KORUP", "Media & File", "File video korup", "File video tidak bisa dibuka atau korup?", True),
    ("G_GAMBAR_FLICKER", "Gambar & Sensor", "Gambar berkedip", "Gambar berkedip atau muncul garis yang bergerak?", True),
    ("G_TITIK_TERANG_DI_GAMBAR", "Gambar & Sensor", "Ada titik terang di gambar", "Ada titik terang kecil di gambar?", True),
    ("G_BERCAK_GELAP", "Gambar & Sensor", "Ada bercak gelap di gambar", "Ada bercak gelap atau buram di gambar?", True),
    ("G_AF_HUNTING", "Lensa & Autofokus", "Autofokus tidak mengunci", "Autofokus maju-mundur dan tidak mengunci?", True),
    ("G_ERROR_LENSA", "Lensa & Autofokus", "Error komunikasi lensa", "Muncul pesan error lensa / komunikasi lensa?", True),
    ("G_KABUT_DALAM_LENSA", "Lensa & Autofokus", "Kabut di dalam lensa", "Terlihat kabut atau jaring halus di dalam lensa?", True),
    ("G_AUDIO_DESIS", "Audio", "Audio berdesis", "Audio rekaman berdesis atau noise-nya tinggi?", True),
    ("G_AUDIO_PUTUS_PUTUS", "Audio", "Audio putus-putus", "Audio putus-putus / drop-out?", True),
    ("G_TIDAK_ADA_SINYAL_HDMI", "Output Video", "Tidak ada sinyal ke monitor", "Monitor eksternal tidak menerima gambar?", True),
    ("G_GIMBAL_DRIFT", "Gimbal", "Gimbal bergeser sendiri", "Gimbal bergeser sendiri walau tidak disentuh?", True),
    # Pertanyaan lanjutan
    ("G_BODY_PANAS", "Daya & Suhu", "Body sangat panas", "Body kamera terasa sangat panas atau muncul ikon suhu?", False),
    ("G_REKAM_4K_HFR", "Daya & Suhu", "Merekam 4K 60p/120p", "Merekam 4K 60p/120p atau codec bitrate tinggi?", False),
    ("G_SUHU_LINGKUNGAN_TINGGI", "Daya & Suhu", "Lingkungan panas", "Syuting di bawah matahari langsung atau di ruangan panas?", False),
    ("G_BATERAI_CEPAT_HABIS", "Daya & Suhu", "Baterai cepat habis", "Indikator baterai turun sangat cepat?", False),
    ("G_BATERAI_NON_ORI", "Daya & Suhu", "Baterai third-party", "Memakai baterai non-original / third-party?", False),
    ("G_BATERAI_ORI_LAMA", "Daya & Suhu", "Baterai original > 2 tahun", "Baterai original sudah dipakai lebih dari 2 tahun?", False),
    ("G_SUDAH_GANTI_BATERAI", "Daya & Suhu", "Sudah coba baterai lain", "Sudah dicoba dengan baterai lain yang terisi penuh?", False),
    ("G_ERROR_KARTU", "Media & File", "Error kartu memori", "Muncul pesan error kartu memori?", False),
    ("G_KARTU_BUKAN_VPG", "Media & File", "Kartu bukan V60/V90/VPG", "Kartu tidak berlabel V60 / V90 / VPG?", False),
    ("G_KARTU_DIPAKAI_ANTAR_KAMERA", "Media & File", "Kartu dipakai bergantian", "Kartu dipakai bergantian di kamera lain tanpa format ulang?", False),
    ("G_KARTU_DICABUT_SAAT_MENYALA", "Media & File", "Kartu/baterai dicabut saat menulis", "Kartu atau baterai pernah dicabut saat kamera masih merekam / menulis?", False),
    ("G_LAMPU_LED_ATAU_NEON", "Gambar & Sensor", "Di bawah lampu LED/neon", "Syuting di bawah lampu LED, neon, atau layar?", False),
    ("G_SHUTTER_TIDAK_SESUAI", "Gambar & Sensor", "Shutter bukan 1/50 atau 1/100", "Shutter tidak di 1/50 atau 1/100 (listrik 50Hz)?", False),
    ("G_TITIK_POSISI_TETAP", "Gambar & Sensor", "Titik selalu di posisi sama", "Titik selalu di posisi yang sama di setiap shot?", False),
    ("G_TITIK_HILANG_SAAT_PIXEL_MAPPING", "Gambar & Sensor", "Titik hilang setelah Pixel Mapping", "Titik hilang setelah menjalankan Pixel Mapping?", False),
    ("G_GARIS_LURUS_PIXEL", "Gambar & Sensor", "Berupa garis lurus", "Berupa garis lurus penuh, bukan titik?", False),
    ("G_POLA_PELANGI_ATAU_GORESAN", "Gambar & Sensor", "Pola pelangi / goresan", "Terlihat pola pelangi atau goresan berwarna?", False),
    ("G_BERCAK_JELAS_DI_F_TINGGI", "Gambar & Sensor", "Bercak jelas di f/11+", "Bercak makin jelas saat aperture f/11 ke atas?", False),
    ("G_LENSA_ADAPTER", "Lensa & Autofokus", "Lensa via adapter", "Memakai lensa melalui adapter mount?", False),
    ("G_FIRMWARE_ADAPTER_LAMA", "Lensa & Autofokus", "Firmware adapter belum diperbarui", "Firmware adapter / lensa belum pernah diperbarui?", False),
    ("G_CAHAYA_RENDAH", "Lensa & Autofokus", "Kondisi cahaya rendah", "Terjadi di kondisi cahaya rendah atau kontras rendah?", False),
    ("G_KONTAK_LENSA_KOTOR", "Lensa & Autofokus", "Kontak lensa kotor", "Kontak elektronik lensa / mount terlihat kotor?", False),
    ("G_DISIMPAN_LEMBAP", "Lensa & Autofokus", "Disimpan tanpa dry box", "Lensa disimpan lama tanpa dry box / dry cabinet?", False),
    ("G_GAIN_KAMERA_TINGGI", "Audio", "Gain kamera tinggi, gain mic rendah", "Level audio di kamera diset tinggi, sementara gain di mic rendah?", False),
    ("G_MIC_WIRELESS", "Audio", "Memakai mic wireless", "Memakai mic wireless?", False),
    ("G_BANYAK_PERANGKAT_WIRELESS", "Audio", "Banyak perangkat wireless di lokasi", "Banyak perangkat wireless lain di lokasi (venue / event)?", False),
    ("G_SUDAH_GANTI_KABEL", "Output Video", "Sudah coba kabel lain", "Sudah mencoba kabel HDMI / SDI lain?", False),
    ("G_SUDAH_COBA_MONITOR_LAIN", "Output Video", "Sudah coba monitor lain", "Sudah mencoba monitor lain?", False),
    ("G_RESOLUSI_OUTPUT_TIDAK_DIDUKUNG", "Output Video", "Format output mungkin tidak didukung", "Output kamera diset ke resolusi / fps yang mungkin tidak didukung monitor?", False),
    ("G_BELUM_KALIBRASI", "Gimbal", "Belum kalibrasi ulang", "Gimbal belum dikalibrasi ulang sejak masalah muncul?", False),
    ("G_SUDAH_KALIBRASI", "Gimbal", "Sudah kalibrasi, masalah tetap", "Sudah kalibrasi ulang dan masalah tetap ada?", False),
    ("G_BALANCE_SUDAH_BENAR", "Gimbal", "Balance sudah benar", "Kamera sudah di-balance dengan benar di semua axis?", False),
]

RMA_FACTS = [
    ("O_GARIS_PIXEL_LURUS", "Sensor", "Garis pixel lurus konsisten", "Terlihat garis pixel lurus vertikal/horizontal yang konsisten di semua ISO?", False),
    ("O_TITIK_TERANG_KELOMPOK", "Sensor", "Kelompok titik terang tetap", "Terdapat kelompok titik terang yang posisinya tetap?", False),
    ("O_POLA_PELANGI", "Sensor", "Pola pelangi di sensor", "Terdapat pola pelangi / goresan berwarna di permukaan sensor?", False),
    ("O_LDI_BERUBAH", "Cairan & Korosi", "Indikator LDI berubah", "Indikator LDI (Liquid Damage Indicator) berubah warna?", False),
    ("O_KOROSI_KONEKTOR", "Cairan & Korosi", "Korosi konektor/PCB", "Terlihat korosi / oksidasi pada konektor atau PCB?", False),
    ("O_FILAMEN_DALAM_LENSA", "Optik", "Filamen di elemen lensa", "Terlihat filamen / jaring halus di elemen dalam lensa?", False),
    ("O_PENYOK_BENTURAN", "Fisik", "Penyok/retak bekas benturan", "Terdapat penyok / retak bekas benturan pada body atau mount?", False),
    ("O_SEGEL_SERVIS_RUSAK", "Fisik", "Segel servis pernah dibuka", "Segel servis / sekrup terlihat pernah dibuka?", False),
    ("O_DRIFT_TANPA_KERUSAKAN_FISIK", "Elektronik", "Gimbal drift tanpa kerusakan fisik", "Gimbal drift setelah kalibrasi, tanpa kerusakan fisik?", False),
    ("O_PORT_TIDAK_ADA_SINYAL", "Elektronik", "Port output mati", "Port HDMI/SDI tidak mengeluarkan sinyal setelah ganti kabel & monitor?", False),
    ("A_MASA_GARANSI_AKTIF", "Administratif", "Masa garansi aktif", "Unit masih dalam masa garansi? (diisi otomatis dari tanggal order)", False),
    ("A_MASA_GARANSI_HABIS", "Administratif", "Masa garansi habis", "Masa garansi sudah habis? (diisi otomatis dari tanggal order)", False),
    ("A_SERIAL_COCOK_INVOICE", "Administratif", "Serial cocok dengan invoice", "Nomor seri unit cocok dengan invoice? (diisi otomatis dari log serial)", False),
]

# ---------------------------------------------------------------------------
# 2. HIPOTESIS ANTARA (label untuk explanation facility)
# ---------------------------------------------------------------------------
HYPOTHESIS_LABELS = {
    "H_THERMAL": "Proteksi suhu (thermal shutdown)",
    "H_SUPLAI_DAYA": "Masalah suplai daya",
    "H_MASALAH_MEDIA": "Masalah media penyimpanan",
    "H_FLICKER_CAHAYA": "Flicker dari sumber cahaya",
    "H_PIXEL_SENSOR": "Anomali pixel sensor",
    "H_KOMUNIKASI_LENSA": "Komunikasi lensa terganggu",
    "H_INTERFERENSI_RF": "Interferensi frekuensi radio",
    "H_CACAT_SENSOR": "Cacat sensor",
    "H_PAPARAN_LASER": "Paparan laser",
    "H_KONTAK_CAIRAN": "Kontak cairan",
    "H_JAMUR": "Jamur optik",
    "H_KERUSAKAN_FISIK": "Kerusakan fisik",
    "H_DIBONGKAR_PIHAK_LAIN": "Dibongkar pihak lain",
    "H_CACAT_IMU": "Cacat sensor IMU",
    "H_CACAT_ELEKTRONIK": "Cacat elektronik",
    "H_KELALAIAN": "Kelalaian pengguna (void garansi)",
    "H_CACAT_PRODUKSI": "Cacat produksi",
}

# ---------------------------------------------------------------------------
# 3. ATURAN
# (kode, judul, premis, kesimpulan, CF, prioritas)
# ---------------------------------------------------------------------------
TS_RULES = [
    ("TS-01", "Mati saat rekam + body panas", {"all": ["G_MATI_SAAT_REKAM", "G_BODY_PANAS"]}, "H_THERMAL", 0.80, 0),
    ("TS-02", "Thermal + mode rekam berat", {"all": ["H_THERMAL", "G_REKAM_4K_HFR"]}, "D_OVERHEAT_SETTING", 0.85, 0),
    ("TS-03", "Thermal + lingkungan panas", {"all": ["H_THERMAL", "G_SUHU_LINGKUNGAN_TINGGI"]}, "D_OVERHEAT_LINGKUNGAN", 0.80, 0),
    ("TS-04", "Mati saat rekam + baterai cepat habis", {"all": ["G_MATI_SAAT_REKAM", "G_BATERAI_CEPAT_HABIS"]}, "H_SUPLAI_DAYA", 0.75, 0),
    ("TS-05", "Suplai daya + baterai third-party", {"all": ["H_SUPLAI_DAYA", "G_BATERAI_NON_ORI"]}, "D_BATERAI_TIDAK_KOMPATIBEL", 0.85, 0),
    ("TS-06", "Suplai daya + baterai original tua", {"all": ["H_SUPLAI_DAYA", "G_BATERAI_ORI_LAMA"]}, "D_BATERAI_DEGRADASI", 0.80, 0),
    ("TS-07", "Tidak menyala walau baterai diganti", {"all": ["G_TIDAK_MAU_NYALA", "G_SUDAH_GANTI_BATERAI"]}, "D_KERUSAKAN_POWER_BOARD", 0.70, 0),
    ("TS-08", "Rekaman berhenti + error kartu", {"all": ["G_REKAM_BERHENTI_SENDIRI", "G_ERROR_KARTU"]}, "H_MASALAH_MEDIA", 0.80, 0),
    ("TS-09", "Masalah media + kartu non-VPG", {"all": ["H_MASALAH_MEDIA", "G_KARTU_BUKAN_VPG"]}, "D_KARTU_KURANG_CEPAT", 0.90, 0),
    ("TS-10", "Masalah media + kartu dipakai antar kamera", {"all": ["H_MASALAH_MEDIA", "G_KARTU_DIPAKAI_ANTAR_KAMERA"]}, "D_FORMAT_ULANG_KARTU", 0.80, 0),
    ("TS-11", "File korup + kartu dicabut saat menulis", {"all": ["G_FILE_KORUP", "G_KARTU_DICABUT_SAAT_MENYALA"]}, "D_FILE_KORUP_PENGGUNAAN", 0.85, 0),
    ("TS-12", "File korup + masalah media", {"all": ["G_FILE_KORUP", "H_MASALAH_MEDIA"]}, "D_KARTU_KURANG_CEPAT", 0.60, 0),
    ("TS-13", "Flicker + lampu LED/neon", {"all": ["G_GAMBAR_FLICKER", "G_LAMPU_LED_ATAU_NEON"]}, "H_FLICKER_CAHAYA", 0.85, 0),
    ("TS-14", "Flicker cahaya + shutter tidak sinkron", {"all": ["H_FLICKER_CAHAYA", "G_SHUTTER_TIDAK_SESUAI"]}, "D_SHUTTER_TIDAK_SINKRON", 0.90, 0),
    ("TS-15", "Titik terang di posisi tetap", {"all": ["G_TITIK_TERANG_DI_GAMBAR", "G_TITIK_POSISI_TETAP"]}, "H_PIXEL_SENSOR", 0.80, 0),
    ("TS-16", "Anomali pixel hilang saat mapping", {"all": ["H_PIXEL_SENSOR", "G_TITIK_HILANG_SAAT_PIXEL_MAPPING"]}, "D_HOT_PIXEL_NORMAL", 0.85, 0),
    ("TS-17", "Anomali pixel berupa garis lurus", {"all": ["H_PIXEL_SENSOR", "G_GARIS_LURUS_PIXEL"]}, "D_CACAT_SENSOR", 0.85, 0),
    ("TS-18", "Anomali pixel + pola pelangi", {"all": ["H_PIXEL_SENSOR", "G_POLA_PELANGI_ATAU_GORESAN"]}, "D_SENSOR_TERBAKAR_LASER", 0.80, 0),
    ("TS-19", "Bercak gelap jelas di aperture kecil", {"all": ["G_BERCAK_GELAP", "G_BERCAK_JELAS_DI_F_TINGGI"]}, "D_DEBU_SENSOR", 0.90, 0),
    ("TS-20", "AF hunting + lensa adapter", {"all": ["G_AF_HUNTING", "G_LENSA_ADAPTER"]}, "H_KOMUNIKASI_LENSA", 0.75, 0),
    ("TS-21", "Komunikasi lensa + firmware lama", {"all": ["H_KOMUNIKASI_LENSA", "G_FIRMWARE_ADAPTER_LAMA"]}, "D_UPDATE_FIRMWARE_ADAPTER", 0.85, 0),
    ("TS-22", "AF hunting di cahaya rendah", {"all": ["G_AF_HUNTING", "G_CAHAYA_RENDAH"]}, "D_BATAS_AF_LOW_LIGHT", 0.70, 0),
    ("TS-23", "Error/komunikasi lensa + kontak kotor", {"any": ["G_ERROR_LENSA", "H_KOMUNIKASI_LENSA"], "all": ["G_KONTAK_LENSA_KOTOR"]}, "D_BERSIHKAN_KONTAK", 0.85, 0),
    ("TS-24", "Kabut dalam lensa + penyimpanan lembap", {"all": ["G_KABUT_DALAM_LENSA", "G_DISIMPAN_LEMBAP"]}, "D_JAMUR_LENSA", 0.80, 0),
    ("TS-25", "Audio desis + gain kamera tinggi", {"all": ["G_AUDIO_DESIS", "G_GAIN_KAMERA_TINGGI"]}, "D_GAIN_STAGING", 0.85, 0),
    ("TS-26", "Audio putus + mic wireless", {"all": ["G_AUDIO_PUTUS_PUTUS", "G_MIC_WIRELESS"]}, "H_INTERFERENSI_RF", 0.75, 0),
    ("TS-27", "Interferensi RF + banyak perangkat wireless", {"all": ["H_INTERFERENSI_RF", "G_BANYAK_PERANGKAT_WIRELESS"]}, "D_GANTI_CHANNEL_RF", 0.85, 0),
    ("TS-28", "Tidak ada sinyal + format output", {"all": ["G_TIDAK_ADA_SINYAL_HDMI", "G_RESOLUSI_OUTPUT_TIDAK_DIDUKUNG"]}, "D_SETTING_OUTPUT", 0.85, 0),
    ("TS-29", "Tidak ada sinyal walau kabel & monitor diganti", {"all": ["G_TIDAK_ADA_SINYAL_HDMI", "G_SUDAH_GANTI_KABEL", "G_SUDAH_COBA_MONITOR_LAIN"]}, "D_PORT_OUTPUT_RUSAK", 0.80, 0),
    ("TS-30A", "Gimbal drift + belum kalibrasi", {"all": ["G_GIMBAL_DRIFT", "G_BELUM_KALIBRASI"]}, "D_KALIBRASI_GIMBAL", 0.85, 0),
    ("TS-30B", "Gimbal drift walau sudah kalibrasi & balance", {"all": ["G_GIMBAL_DRIFT", "G_SUDAH_KALIBRASI", "G_BALANCE_SUDAH_BENAR"]}, "D_IMU_GIMBAL_RUSAK", 0.75, 0),
]

RMA_RULES = [
    ("RMA-01", "Garis pixel lurus -> cacat sensor", {"all": ["O_GARIS_PIXEL_LURUS"]}, "H_CACAT_SENSOR", 0.85, 0),
    ("RMA-02", "Titik terang berkelompok + pola pelangi -> laser", {"all": ["O_TITIK_TERANG_KELOMPOK", "O_POLA_PELANGI"]}, "H_PAPARAN_LASER", 0.90, 0),
    ("RMA-03", "LDI berubah -> kontak cairan", {"all": ["O_LDI_BERUBAH"]}, "H_KONTAK_CAIRAN", 0.90, 0),
    ("RMA-04", "Korosi konektor -> kontak cairan", {"all": ["O_KOROSI_KONEKTOR"]}, "H_KONTAK_CAIRAN", 0.80, 0),
    ("RMA-05", "Filamen di lensa -> jamur", {"all": ["O_FILAMEN_DALAM_LENSA"]}, "H_JAMUR", 0.90, 0),
    ("RMA-06", "Penyok/retak -> kerusakan fisik", {"all": ["O_PENYOK_BENTURAN"]}, "H_KERUSAKAN_FISIK", 0.85, 0),
    ("RMA-07", "Segel servis rusak -> dibongkar pihak lain", {"all": ["O_SEGEL_SERVIS_RUSAK"]}, "H_DIBONGKAR_PIHAK_LAIN", 0.90, 0),
    ("RMA-08", "Drift tanpa kerusakan fisik -> cacat IMU", {"all": ["O_DRIFT_TANPA_KERUSAKAN_FISIK"]}, "H_CACAT_IMU", 0.75, 0),
    ("RMA-09", "Port mati -> cacat elektronik", {"all": ["O_PORT_TIDAK_ADA_SINYAL"]}, "H_CACAT_ELEKTRONIK", 0.70, 0),
    ("RMA-10", "Bukti kerusakan eksternal -> kelalaian", {"any": ["H_PAPARAN_LASER", "H_KONTAK_CAIRAN", "H_JAMUR", "H_KERUSAKAN_FISIK", "H_DIBONGKAR_PIHAK_LAIN"]}, "H_KELALAIAN", 0.95, 5),
    ("RMA-11", "Cacat komponen -> cacat produksi", {"any": ["H_CACAT_SENSOR", "H_CACAT_IMU", "H_CACAT_ELEKTRONIK"]}, "H_CACAT_PRODUKSI", 0.95, 0),
    ("RMA-12", "Cacat produksi + garansi aktif + serial cocok", {"all": ["H_CACAT_PRODUKSI", "A_MASA_GARANSI_AKTIF", "A_SERIAL_COCOK_INVOICE"]}, "D_RMA_APPROVE", 0.95, 0),
    ("RMA-13", "Kelalaian -> tolak garansi", {"all": ["H_KELALAIAN"]}, "D_RMA_REJECT", 0.95, 10),
    ("RMA-14", "Cacat produksi + garansi habis -> servis berbayar", {"all": ["H_CACAT_PRODUKSI", "A_MASA_GARANSI_HABIS"]}, "D_PAID_SERVICE", 0.90, 0),
    ("RMA-15", "Cacat produksi & kelalaian bersamaan -> inspeksi manual", {"all": ["H_CACAT_PRODUKSI", "H_KELALAIAN"]}, "D_RMA_MANUAL", 0.90, 20),
]

# ---------------------------------------------------------------------------
# 4. KESIMPULAN (kode, domain, judul, deskripsi, action_type, langkah, slug artikel KMS)
# ---------------------------------------------------------------------------
CONCLUSIONS = [
    ("D_OVERHEAT_SETTING", DOMAIN_TS, "Overheat karena mode rekam berat",
     "Mode rekam 4K 60p/120p atau codec bitrate tinggi membuat prosesor dan sensor bekerja maksimal sehingga proteksi suhu mematikan kamera.",
     "SETTING_CHANGE",
     ["Atur 'Auto Power OFF Temp' ke High (jika tersedia) agar batas suhu lebih longgar.",
      "Turunkan ke 4K 24/25p atau gunakan codec Long-GOP saat take panjang.",
      "Buka layar LCD menjauh dari body dan matikan IBIS bila tidak diperlukan.",
      "Pasang kipas eksternal / cooling fan untuk sesi rekam lebih dari 30 menit."],
     "ts-kamera-overheat"),
    ("D_OVERHEAT_LINGKUNGAN", DOMAIN_TS, "Overheat karena suhu lingkungan",
     "Panas dari matahari langsung atau ruangan tanpa sirkulasi menambah beban termal sehingga kamera mati untuk melindungi komponen.",
     "SELF_FIX",
     ["Lindungi kamera dengan payung, sun hood, atau rain cover berwarna terang.",
      "Matikan kamera di sela take dan simpan di tempat teduh.",
      "Gunakan daya eksternal (dummy battery) agar panas baterai tidak menumpuk di body.",
      "Biarkan kamera dingin 10-15 menit sebelum menyalakan kembali."],
     "ts-kamera-overheat"),
    ("D_BATERAI_TIDAK_KOMPATIBEL", DOMAIN_TS, "Baterai third-party tidak stabil",
     "Baterai non-original sering tidak mampu memberi arus puncak yang stabil saat kamera bekerja berat, sehingga tegangan jatuh dan kamera mati.",
     "SELF_FIX",
     ["Uji dengan baterai original yang terisi penuh.",
      "Perbarui firmware kamera; beberapa versi memblokir baterai tidak resmi.",
      "Gunakan baterai third-party bersertifikat yang mendukung komunikasi data (indikator persen tampil).",
      "Untuk take panjang, gunakan V-Mount + dummy battery."],
     "ts-kamera-overheat"),
    ("D_BATERAI_DEGRADASI", DOMAIN_TS, "Kapasitas baterai menurun",
     "Sel lithium-ion menurun kapasitasnya seiring siklus pemakaian. Setelah sekitar 2 tahun, baterai tidak lagi mampu menahan beban puncak.",
     "SELF_FIX",
     ["Cek info kesehatan baterai di menu kamera (jika ada).",
      "Kalibrasi: kosongkan penuh lalu isi 100% sekali.",
      "Ganti baterai bila kapasitas tersisa di bawah 70%.",
      "Simpan baterai di sekitar 50% saat tidak dipakai lama."],
     "ts-kamera-overheat"),
    ("D_KERUSAKAN_POWER_BOARD", DOMAIN_TS, "Dugaan kerusakan rangkaian daya",
     "Kamera tetap tidak menyala walau sudah diuji dengan baterai lain yang penuh. Ini mengarah ke kerusakan rangkaian daya internal yang perlu diperiksa teknisi.",
     "RMA_CANDIDATE",
     ["Cabut baterai dan kartu, tunggu 5 menit, lalu coba nyalakan lagi.",
      "Coba nyalakan dengan adaptor AC / dummy battery.",
      "Jika tetap mati, ajukan klaim garansi dan lampirkan hasil diagnosa ini."],
     None),
    ("D_KARTU_KURANG_CEPAT", DOMAIN_TS, "Kecepatan kartu tidak memadai",
     "Bitrate rekaman melebihi kecepatan tulis minimum kartu sehingga buffer penuh dan rekaman berhenti atau file rusak.",
     "SELF_FIX",
     ["Gunakan kartu V60/V90 (SD) atau VPG-200/400 (CFexpress) sesuai bitrate.",
      "Hindari kartu palsu: beli dari toko resmi dan uji dengan software benchmark.",
      "Format kartu di dalam kamera sebelum syuting.",
      "Turunkan bitrate sementara jika kartu yang memadai belum tersedia."],
     "ts-kartu-memori-file-korup"),
    ("D_FORMAT_ULANG_KARTU", DOMAIN_TS, "Struktur file kartu tidak cocok",
     "Kartu yang dipakai bergantian di kamera lain menyimpan struktur folder berbeda sehingga kamera gagal menulis dengan benar.",
     "SELF_FIX",
     ["Pindahkan semua file ke komputer terlebih dahulu.",
      "Format kartu di kamera yang akan dipakai (bukan di komputer).",
      "Gunakan satu kartu untuk satu kamera selama produksi."],
     "ts-kartu-memori-file-korup"),
    ("D_FILE_KORUP_PENGGUNAAN", DOMAIN_TS, "File korup karena proses tulis terputus",
     "Mencabut kartu atau baterai saat kamera masih menulis membuat header file tidak tertutup sehingga file tidak bisa dibuka.",
     "SELF_FIX",
     ["Masukkan kembali kartu ke kamera yang sama; beberapa kamera menawarkan 'Restore Image Database'.",
      "Coba aplikasi pemulihan file video (mis. untuk MP4/MXF) sebelum memformat kartu.",
      "Selalu tunggu lampu akses kartu padam sebelum mencabut kartu atau baterai."],
     "ts-kartu-memori-file-korup"),
    ("D_SHUTTER_TIDAK_SINKRON", DOMAIN_TS, "Shutter tidak sinkron dengan frekuensi lampu",
     "Lampu LED/neon berkedip mengikuti frekuensi listrik 50Hz. Shutter yang bukan kelipatannya menangkap fase terang-gelap yang berbeda di tiap frame.",
     "SETTING_CHANGE",
     ["Set shutter 1/50 untuk 25p atau 1/100 untuk 50p.",
      "Aktifkan Flicker Reduction / Anti-Flicker / Variable Shutter di kamera.",
      "Untuk lampu LED murah, naikkan frekuensi PWM atau ganti dengan lampu flicker-free."],
     "ts-flicker-lampu-shutter"),
    ("D_HOT_PIXEL_NORMAL", DOMAIN_TS, "Hot pixel normal (bisa di-mapping)",
     "Hot pixel tunggal wajar pada sensor dan biasanya muncul setelah pemakaian lama atau suhu tinggi. Bukan kerusakan.",
     "SELF_FIX",
     ["Jalankan Pixel Mapping / Black Balance / Pixel Remapping dari menu kamera.",
      "Biarkan kamera mati 1 menit setelah mapping.",
      "Ulangi mapping secara berkala, terutama setelah perjalanan udara."],
     "ts-sensor-pixel-debu"),
    ("D_CACAT_SENSOR", DOMAIN_TS, "Dugaan cacat sensor",
     "Garis pixel lurus penuh yang tidak hilang dengan Pixel Mapping mengarah ke cacat baris/kolom pembacaan sensor.",
     "RMA_CANDIDATE",
     ["Jalankan Pixel Mapping sekali untuk memastikan.",
      "Rekam frame dengan lens cap terpasang di beberapa ISO sebagai bukti.",
      "Ajukan klaim garansi dan lampirkan hasil diagnosa ini."],
     "ts-sensor-pixel-debu"),
    ("D_SENSOR_TERBAKAR_LASER", DOMAIN_TS, "Sensor terkena paparan laser",
     "Pola pelangi atau goresan berwarna di posisi tetap adalah ciri sensor terkena sinar laser panggung. Kerusakan ini tidak ditanggung garansi.",
     "SERVICE",
     ["Hentikan pemakaian di lokasi dengan laser show.",
      "Bawa ke showroom untuk inspeksi dan estimasi penggantian sensor.",
      "Ke depan, tutup lensa atau arahkan kamera menjauh saat laser aktif."],
     "ts-sensor-pixel-debu"),
    ("D_DEBU_SENSOR", DOMAIN_TS, "Debu di permukaan sensor",
     "Bercak gelap yang makin tajam di aperture kecil (f/11 ke atas) adalah bayangan partikel debu di filter depan sensor.",
     "SERVICE",
     ["Jalankan fitur Sensor Cleaning bawaan kamera.",
      "Gunakan blower (bukan kuas atau udara kaleng) dengan kamera menghadap ke bawah.",
      "Jika bercak tetap ada, lakukan wet cleaning di showroom."],
     "ts-sensor-pixel-debu"),
    ("D_UPDATE_FIRMWARE_ADAPTER", DOMAIN_TS, "Firmware adapter/lensa perlu update",
     "Adapter mount dengan firmware lama sering gagal menerjemahkan protokol AF kamera terbaru sehingga fokus terus mencari.",
     "SELF_FIX",
     ["Unduh firmware terbaru adapter/lensa dari situs resmi produsen.",
      "Perbarui menggunakan dock USB atau kamera sesuai panduan produsen.",
      "Aktifkan mode AF yang didukung adapter (mis. AF-S / Phase Detect)."],
     "ts-lensa-autofokus-jamur"),
    ("D_BATAS_AF_LOW_LIGHT", DOMAIN_TS, "Batas kemampuan AF di cahaya rendah",
     "Sistem autofokus butuh kontras dan cahaya minimum. Di bawah batasnya, fokus akan mencari-cari. Ini perilaku normal, bukan kerusakan.",
     "SETTING_CHANGE",
     ["Tambah cahaya pada subjek atau gunakan lampu bantu AF.",
      "Gunakan lensa dengan aperture lebih besar (f/1.4-f/2.8).",
      "Kurangi kecepatan transisi AF atau beralih ke fokus manual dengan focus peaking."],
     "ts-lensa-autofokus-jamur"),
    ("D_BERSIHKAN_KONTAK", DOMAIN_TS, "Kontak lensa kotor",
     "Kotoran atau oksidasi pada pin kontak mount mengganggu komunikasi data lensa-kamera.",
     "SELF_FIX",
     ["Matikan kamera, lepas lensa.",
      "Bersihkan pin kontak lensa dan mount dengan cotton bud kering atau sedikit isopropyl alcohol.",
      "Biarkan kering lalu pasang kembali hingga terkunci."],
     "ts-lensa-autofokus-jamur"),
    ("D_JAMUR_LENSA", DOMAIN_TS, "Indikasi jamur lensa",
     "Kabut atau jaring halus di elemen dalam setelah penyimpanan lembap adalah ciri jamur. Perlu pembersihan profesional sebelum mengetsa coating.",
     "SERVICE",
     ["Pisahkan lensa dari gear lain agar spora tidak menyebar.",
      "Bawa ke showroom untuk pembersihan elemen.",
      "Simpan gear di dry cabinet dengan kelembapan 35-45% RH."],
     "ts-lensa-autofokus-jamur"),
    ("D_GAIN_STAGING", DOMAIN_TS, "Gain staging audio kurang tepat",
     "Preamp kamera umumnya lebih berisik dibanding preamp mic/recorder. Gain tinggi di kamera ikut memperkuat noise.",
     "SETTING_CHANGE",
     ["Naikkan gain di transmitter/mic dan turunkan level input kamera.",
      "Targetkan puncak dialog sekitar -12 dBFS.",
      "Gunakan recorder 32-bit float bila tersedia."],
     "ts-audio-wireless"),
    ("D_GANTI_CHANNEL_RF", DOMAIN_TS, "Interferensi frekuensi wireless",
     "Banyak perangkat wireless di lokasi memakai band yang sama sehingga sinyal mic tertimpa dan audio drop-out.",
     "SETTING_CHANGE",
     ["Jalankan scan frekuensi di receiver lalu pilih channel paling bersih.",
      "Jaga line-of-sight dan jarak transmitter-receiver di bawah 30 meter.",
      "Aktifkan backup recording internal di transmitter bila ada."],
     "ts-audio-wireless"),
    ("D_SETTING_OUTPUT", DOMAIN_TS, "Format output tidak didukung monitor",
     "Monitor hanya menerima kombinasi resolusi/frame rate tertentu. Output di luar daftar itu membuat layar kosong.",
     "SETTING_CHANGE",
     ["Set output HDMI/SDI kamera ke 1080p atau Auto.",
      "Samakan frame rate output dengan yang didukung monitor (mis. 25p/50i).",
      "Matikan HDMI info display / 4K output jika monitor hanya Full HD."],
     "ts-output-hdmi-monitor"),
    ("D_PORT_OUTPUT_RUSAK", DOMAIN_TS, "Dugaan kerusakan port output",
     "Tidak ada sinyal walau kabel dan monitor sudah diganti dan setting benar. Ini mengarah ke kerusakan port HDMI/SDI kamera.",
     "RMA_CANDIDATE",
     ["Periksa apakah ada pin bengkok di port.",
      "Reset setting kamera ke default lalu uji ulang.",
      "Ajukan klaim garansi dan lampirkan hasil diagnosa ini."],
     "ts-output-hdmi-monitor"),
    ("D_KALIBRASI_GIMBAL", DOMAIN_TS, "Gimbal perlu kalibrasi ulang",
     "Sensor IMU gimbal bergeser akibat perubahan suhu atau guncangan sehingga horizon perlahan miring.",
     "SELF_FIX",
     ["Letakkan gimbal di permukaan rata, jalankan System Calibration dari aplikasi.",
      "Lakukan Auto Tune motor setelah kamera di-balance.",
      "Perbarui firmware gimbal."],
     "ts-gimbal-kalibrasi"),
    ("D_IMU_GIMBAL_RUSAK", DOMAIN_TS, "Dugaan kerusakan sensor IMU gimbal",
     "Drift tetap terjadi walau gimbal sudah dikalibrasi dan balance benar. Ini mengarah ke kerusakan sensor IMU.",
     "RMA_CANDIDATE",
     ["Reset gimbal ke setelan pabrik lalu kalibrasi sekali lagi.",
      "Rekam video singkat yang menunjukkan drift sebagai bukti.",
      "Ajukan klaim garansi dan lampirkan hasil diagnosa ini."],
     "ts-gimbal-kalibrasi"),
    # --- RMA ---
    ("D_RMA_APPROVE", DOMAIN_RMA, "Klaim garansi layak disetujui",
     "Observasi menunjukkan cacat produksi, unit masih dalam masa garansi, dan nomor seri cocok dengan invoice.",
     "RMA_APPROVE",
     ["Catat nomor seri dan foto bukti cacat.",
      "Setujui klaim dan kirim unit ke gudang untuk penggantian / servis resmi.",
      "Informasikan estimasi waktu kepada pelanggan."],
     "SOP-RMA-001"),
    ("D_RMA_REJECT", DOMAIN_RMA, "Klaim garansi ditolak (kelalaian pengguna)",
     "Ditemukan bukti kerusakan eksternal (laser, cairan, jamur, benturan, atau unit pernah dibongkar) yang membatalkan garansi.",
     "RMA_REJECT",
     ["Dokumentasikan bukti (foto LDI, korosi, retakan, segel).",
      "Jelaskan alasan penolakan kepada pelanggan dengan merujuk syarat garansi.",
      "Tawarkan opsi servis berbayar."],
     "SOP-RMA-001"),
    ("D_PAID_SERVICE", DOMAIN_RMA, "Tawarkan servis berbayar",
     "Cacat produksi terdeteksi, tetapi masa garansi unit sudah habis.",
     "PAID_SERVICE",
     ["Buat estimasi biaya servis.",
      "Minta persetujuan pelanggan sebelum pengerjaan."],
     "SOP-RMA-001"),
    ("D_RMA_MANUAL", DOMAIN_RMA, "Perlu inspeksi manual teknisi senior",
     "Bukti saling bertentangan: ada indikasi cacat produksi sekaligus kelalaian pengguna.",
     "RMA_MANUAL",
     ["Eskalasi ke teknisi senior di workshop pusat.",
      "Jangan memberi keputusan ke pelanggan sebelum inspeksi selesai."],
     "SOP-RMA-001"),
]

# ---------------------------------------------------------------------------
# 5. ARTIKEL KMS
# (slug, judul, slug kategori, ringkasan, isi)  — audience customer
# ---------------------------------------------------------------------------
TS_ARTICLES = [
    ("ts-kamera-overheat", "Kamera Mati Saat Merekam: Overheat & Masalah Baterai", "cinema_cameras",
     "Penyebab kamera mati sendiri saat merekam (proteksi suhu, baterai third-party, baterai tua) dan cara mengatasinya.",
     "### Kenapa kamera mati sendiri?\nKamera mati karena dua penyebab utama: proteksi suhu (overheat) atau suplai daya yang tidak stabil.\n\n"
     "### Overheat\n- Mode 4K 60p/120p dan codec All-Intra membuat prosesor bekerja maksimal.\n- Atur 'Auto Power OFF Temp' ke High, buka layar menjauh dari body, dan pasang cooling fan untuk take panjang.\n- Saat syuting outdoor, lindungi kamera dari matahari langsung.\n\n"
     "### Baterai\n- Baterai third-party sering gagal memberi arus puncak.\n- Baterai original di atas 2 tahun kapasitasnya menurun; ganti bila di bawah 70%.\n- Untuk take panjang gunakan V-Mount + dummy battery."),
    ("ts-kartu-memori-file-korup", "Rekaman Berhenti & File Korup: Panduan Kartu Memori", "cinema_cameras",
     "Memilih kartu sesuai bitrate, format ulang yang benar, dan mencegah file video korup.",
     "### Pilih kartu sesuai bitrate\n- SD: minimal V60 untuk 4K Long-GOP, V90 untuk All-Intra.\n- CFexpress: VPG-200/400 untuk RAW dan 4K 120p.\n\n"
     "### Format di kamera\nKartu yang dipakai bergantian di kamera lain harus diformat ulang di kamera yang akan dipakai.\n\n"
     "### Mencegah file korup\nTunggu lampu akses kartu padam sebelum mencabut kartu atau baterai. Jika file terlanjur korup, coba fitur Restore Image Database di kamera sebelum memformat."),
    ("ts-flicker-lampu-shutter", "Gambar Berkedip di Bawah Lampu LED & Neon", "cinema_cameras",
     "Menyinkronkan shutter dengan frekuensi listrik 50Hz agar gambar bebas flicker.",
     "### Penyebab\nLampu LED/neon berkedip mengikuti frekuensi listrik 50Hz di Indonesia.\n\n"
     "### Solusi\n- Shutter 1/50 untuk 25p, 1/100 untuk 50p.\n- Aktifkan Flicker Reduction / Variable Shutter.\n- Gunakan lampu flicker-free dengan PWM frekuensi tinggi."),
    ("ts-sensor-pixel-debu", "Titik Terang, Garis, dan Bercak di Gambar", "cinema_cameras",
     "Membedakan hot pixel normal, debu sensor, cacat sensor, dan kerusakan akibat laser.",
     "### Hot pixel\nTitik terang tunggal di posisi tetap yang hilang setelah Pixel Mapping adalah hal normal.\n\n"
     "### Garis pixel\nGaris lurus penuh yang tidak hilang dengan mapping mengarah ke cacat sensor — ajukan klaim garansi.\n\n"
     "### Pola pelangi\nGoresan berwarna di posisi tetap adalah ciri sensor terkena laser panggung (tidak ditanggung garansi).\n\n"
     "### Debu sensor\nBercak gelap yang makin jelas di f/11 ke atas. Gunakan Sensor Cleaning dan blower; jika tetap ada, lakukan wet cleaning di showroom."),
    ("ts-lensa-autofokus-jamur", "Autofokus Bermasalah, Error Lensa, dan Jamur", "cine_lenses",
     "Mengatasi AF hunting, error komunikasi lensa via adapter, kontak kotor, dan mencegah jamur lensa.",
     "### AF hunting\n- Lensa via adapter: perbarui firmware adapter dan lensa.\n- Cahaya rendah: tambah cahaya, gunakan aperture besar, atau fokus manual dengan peaking.\n\n"
     "### Error lensa\nBersihkan pin kontak lensa dan mount dengan cotton bud kering atau isopropyl alcohol.\n\n"
     "### Jamur\nKabut/jaring halus di elemen dalam. Simpan lensa di dry cabinet 35-45% RH dan bawa ke showroom untuk pembersihan."),
    ("ts-audio-wireless", "Audio Berdesis dan Putus-putus pada Mic Wireless", "wireless_audio",
     "Gain staging yang benar dan cara menghindari interferensi frekuensi wireless.",
     "### Audio berdesis\nNaikkan gain di transmitter/mic, turunkan level input kamera, targetkan puncak dialog -12 dBFS.\n\n"
     "### Audio putus-putus\n- Scan frekuensi di receiver dan pilih channel paling bersih.\n- Jaga line-of-sight dan jarak < 30 m.\n- Aktifkan backup recording internal di transmitter."),
    ("ts-output-hdmi-monitor", "Monitor Eksternal Tidak Menerima Gambar", "monitor_recorders",
     "Langkah memeriksa format output HDMI/SDI, kabel, dan port.",
     "### Cek format output\nSet output kamera ke 1080p atau Auto dan samakan frame rate dengan yang didukung monitor.\n\n"
     "### Cek kabel & monitor\nCoba kabel dan monitor lain. Jika tetap tidak ada sinyal, kemungkinan port output rusak — ajukan klaim garansi."),
    ("ts-gimbal-kalibrasi", "Gimbal Bergeser Sendiri (Drift)", "gimbals_stabilizers",
     "Kalibrasi IMU, balance, dan kapan drift menandakan kerusakan.",
     "### Kalibrasi\nLetakkan gimbal di permukaan rata dan jalankan System Calibration, lalu Auto Tune setelah balance.\n\n"
     "### Masih drift?\nJika drift tetap terjadi setelah kalibrasi dan balance benar, kemungkinan sensor IMU rusak — rekam bukti dan ajukan klaim garansi."),
]

RMA_SOP = {
    "slug": "sop-rma-001-diagnosa-kelayakan-garansi",
    "sop_code": "SOP-RMA-001",
    "title": "Prosedur Diagnosa Kelayakan Garansi (RMA) Berbasis Sistem Pakar",
    "excerpt": "Langkah teknisi mengisi observasi netral, membaca jejak penalaran ES, dan mengonfirmasi vonis klaim garansi.",
    "content": "### 1. Tujuan\nMenyeragamkan keputusan klaim garansi berdasarkan observasi teknis yang netral.\n\n"
               "### 2. Langkah\n1. Buka klaim retur, jalankan Diagnosa ES.\n2. Isi setiap observasi dengan tingkat keyakinan (Pasti s/d Tidak). Jangan menebak vonis.\n"
               "3. Data garansi & nomor seri diisi otomatis oleh sistem dari order dan log serial.\n4. Baca Jejak Penalaran sebelum mengonfirmasi.\n"
               "5. Klik konfirmasi untuk menerapkan vonis ke klaim. Sistem tidak pernah menyetujui otomatis tanpa konfirmasi teknisi.\n\n"
               "### 3. Vonis\n- Bukti bertentangan -> Inspeksi manual teknisi senior.\n- Kelalaian (CF >= 0.5) -> Tolak.\n- Cacat produksi + garansi aktif + serial cocok (CF >= 0.6) -> Setujui.\n- Cacat produksi + garansi habis -> Tawarkan servis berbayar.\n- Selain itu -> Inspeksi manual.",
}


def label_map(facts=None, conclusions=None):
    """Peta kode -> label manusiawi untuk explanation facility."""
    labels = dict(HYPOTHESIS_LABELS)
    for code, _cat, label, _q, _e in TS_FACTS + RMA_FACTS:
        labels[code] = label
    for c in CONCLUSIONS:
        labels[c[0]] = c[2]
    for f in facts or []:
        labels[f.fact_code] = f.label
    for c in conclusions or []:
        labels[c.code] = c.title
    return labels


def _action_type_for(conclusion_code):
    for c in CONCLUSIONS:
        if c[0] == conclusion_code:
            return c[4]
    return "INFER_HYPOTHESIS"


def seed_es_knowledge_base(db, reset_consultations=True, sample_consultations=True, verbose=True):
    """
    Hapus seluruh isi basis pengetahuan ES lama lalu isi dengan basis pengetahuan baru.
    Artikel KMS di-upsert berdasarkan slug sehingga aman dijalankan berulang.
    """
    from ..models.models import (
        ESSymptomFact,
        ESRule,
        ESConclusion,
        ESConsultation,
        KMSArticle,
        KMSCategory,
        OASStaff,
    )
    from . import es_engine

    # --- Artikel KMS publik + SOP RMA internal ---
    cats = {c.slug: c for c in KMSCategory.query.all()}
    fallback_cat = next((c for c in cats.values() if "sop" not in (c.slug or "")), None)
    author = OASStaff.query.filter_by(role="super_admin").first()
    articles = {}
    for slug, title, cat_slug, excerpt, content in TS_ARTICLES:
        art = KMSArticle.query.filter_by(slug=slug).first()
        cat = cats.get(cat_slug) or fallback_cat
        if cat is None:
            continue
        if art is None:
            art = KMSArticle(slug=slug)
            db.session.add(art)
        art.title = title
        art.category_id = cat.id
        art.audience_type = "customer"
        art.target_role = "public"
        art.priority_level = "standard"
        art.excerpt = excerpt
        art.content = content
        art.is_published = True
        art.author_staff_id = author.id if author else None
        articles[slug] = art

    sop_cat = next((c for c in cats.values() if "sop" in (c.slug or "")), fallback_cat)
    if sop_cat is not None:
        sop = KMSArticle.query.filter_by(sop_code=RMA_SOP["sop_code"]).first() or \
            KMSArticle.query.filter_by(slug=RMA_SOP["slug"]).first()
        if sop is None:
            sop = KMSArticle(slug=RMA_SOP["slug"])
            db.session.add(sop)
        sop.title = RMA_SOP["title"]
        sop.category_id = sop_cat.id
        sop.audience_type = "internal"
        sop.target_role = "store_staff"
        sop.sop_code = RMA_SOP["sop_code"]
        sop.priority_level = "mandatory"
        sop.excerpt = RMA_SOP["excerpt"]
        sop.content = RMA_SOP["content"]
        sop.is_published = True
        sop.author_staff_id = author.id if author else None
        articles[RMA_SOP["sop_code"]] = sop
    db.session.flush()

    # --- Bersihkan basis pengetahuan lama ---
    ESRule.query.delete()
    ESSymptomFact.query.delete()
    ESConclusion.query.delete()
    if reset_consultations:
        ESConsultation.query.delete()
    db.session.flush()

    # --- Fakta ---
    for domain, audience, facts in ((DOMAIN_TS, "customer", TS_FACTS), (DOMAIN_RMA, "staff", RMA_FACTS)):
        for code, category, label, question, is_entry in facts:
            db.session.add(ESSymptomFact(
                fact_code=code, domain=domain, category=category, label=label,
                question_text=question, is_entry=is_entry, audience=audience,
            ))

    # --- Kesimpulan ---
    for code, domain, title, desc, action, steps, art_key in CONCLUSIONS:
        art = articles.get(art_key) if art_key else None
        db.session.add(ESConclusion(
            code=code, domain=domain, title=title, description=desc,
            action_type=action, solution_steps=steps,
            kms_article_id=art.id if art else None,
        ))

    # --- Rule ---
    conclusion_articles = {c[0]: articles.get(c[6]) for c in CONCLUSIONS if c[6]}
    for domain, rules in ((DOMAIN_TS, TS_RULES), (DOMAIN_RMA, RMA_RULES)):
        for code, title, cond, concl, cf, prio in rules:
            art = conclusion_articles.get(concl)
            target_label = HYPOTHESIS_LABELS.get(concl) or next((c[2] for c in CONCLUSIONS if c[0] == concl), concl)
            db.session.add(ESRule(
                rule_code=code, domain=domain, title=title, conditions_json=cond,
                conclusion_verdict=concl, action_type=_action_type_for(concl),
                explanation=f"JIKA {' & '.join(es_engine.flatten(cond))} MAKA {concl} ({target_label}).",
                certainty_factor=cf, priority=prio,
                kms_article_id=art.id if art else None, is_active=True,
            ))
    db.session.flush()

    # --- Contoh konsultasi (dihitung oleh engine, bukan angka karangan) ---
    if sample_consultations:
        ts_rules = ESRule.query.filter_by(domain=DOMAIN_TS, is_active=True).all()
        rma_rules = ESRule.query.filter_by(domain=DOMAIN_RMA, is_active=True).all()
        samples = [
            (DOMAIN_TS, ts_rules, {"G_MATI_SAAT_REKAM": 1.0, "G_BODY_PANAS": 0.8, "G_REKAM_4K_HFR": 1.0}, "customer", 3),
            (DOMAIN_TS, ts_rules, {"G_GAMBAR_FLICKER": 1.0, "G_LAMPU_LED_ATAU_NEON": 1.0, "G_SHUTTER_TIDAK_SESUAI": 0.8}, "customer", 2),
            (DOMAIN_TS, ts_rules, {"G_REKAM_BERHENTI_SENDIRI": 1.0, "G_ERROR_KARTU": 0.8, "G_KARTU_BUKAN_VPG": 1.0}, "customer", 1),
            (DOMAIN_TS, ts_rules, {"G_AUDIO_DESIS": 1.0}, "customer", 1),
            (DOMAIN_RMA, rma_rules, {"O_LDI_BERUBAH": 0.8, "A_MASA_GARANSI_AKTIF": 1.0, "A_SERIAL_COCOK_INVOICE": 1.0}, "store_staff", 2),
            (DOMAIN_RMA, rma_rules, {"O_GARIS_PIXEL_LURUS": 1.0, "A_MASA_GARANSI_AKTIF": 1.0, "A_SERIAL_COCOK_INVOICE": 1.0}, "store_staff", 1),
        ]
        for i, (domain, rules, facts, role, days_ago) in enumerate(samples, start=1):
            result = es_engine.infer(rules, facts)
            top = result["diagnoses"][0] if result["diagnoses"] else None
            prefix = "ES-TS" if domain == DOMAIN_TS else "ES-RMA"
            db.session.add(ESConsultation(
                session_code=f"{prefix}-DEMO{i:04d}",
                domain=domain,
                actor_role=role,
                actor_id=None,
                reference_type=None,
                reference_id=None,
                input_facts_json=facts,
                matched_rules_json=result["trace"],
                final_verdict=top[0] if top else "INCONCLUSIVE",
                confidence_score=top[1] if top else 0.0,
                expert_advice="Contoh sesi hasil seed basis pengetahuan.",
                recommended_payload_json={"diagnoses": result["diagnoses"]},
                created_at=datetime.utcnow() - timedelta(days=days_ago),
            ))

    db.session.commit()
    if verbose:
        print(f"  • ES fakta: {ESSymptomFact.query.count()} | rule: {ESRule.query.count()} | "
              f"kesimpulan: {ESConclusion.query.count()} | konsultasi: {ESConsultation.query.count()}")


# --- Tambahan v3: fakta, rule, dan kesimpulan Gear Troubleshooter yang lebih teliti ---
from .es_knowledge_base_v3 import CONCLUSIONS_V3, TS_FACTS_V3, TS_RULES_V3  # noqa: E402

TS_FACTS.extend(TS_FACTS_V3)
TS_RULES.extend(TS_RULES_V3)
CONCLUSIONS.extend(CONCLUSIONS_V3)
