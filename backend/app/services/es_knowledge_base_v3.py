"""
Tambahan basis pengetahuan Gear Troubleshooter (v3) agar diagnosis lebih teliti.

Prinsip penambahan:
  1. Bukti ganda: satu kesimpulan didukung lebih dari satu jalur premis, sehingga CF gabungan
     (CF_lama + CF_baru x (1 - CF_lama)) naik bila beberapa gejala saling menguatkan.
  2. Pembeda: gejala mirip dipisahkan dengan pertanyaan penentu (mis. kabut lensa karena
     kondensasi vs jamur, bercak ikut lensa vs menempel di sensor).
  3. Penutup celah: keluhan utama yang sebelumnya hanya punya satu jalur kini punya beberapa.

Dimuat oleh `es_knowledge_base.py` (memperluas TS_FACTS / TS_RULES / CONCLUSIONS) sehingga ikut
terisi pada seed penuh, dan oleh `scripts/add_es_rules_v3.py` untuk database yang sudah berjalan.
"""

DOMAIN = "gear_troubleshoot"

# (kode, kategori, label, pertanyaan, is_entry)
TS_FACTS_V3 = [
    ("G_SETELAH_BENTURAN", "Daya & Suhu", "Terjadi setelah terbentur/terjatuh", "Masalah mulai muncul setelah gear terbentur atau terjatuh?", False),
    ("G_CHARGER_TIDAK_MENYALA", "Daya & Suhu", "Lampu charger tidak menyala", "Lampu indikator charger tidak menyala saat baterai dicolok?", False),
    ("G_KARTU_PENUH", "Media & File", "Kartu hampir/sudah penuh", "Kartu memori sudah hampir atau sudah penuh?", False),
    ("G_BERCAK_TETAP_GANTI_LENSA", "Gambar & Sensor", "Bercak tetap di posisi sama walau ganti lensa", "Bercak tetap di posisi yang sama walau lensa diganti?", False),
    ("G_BERCAK_BERPINDAH_GANTI_LENSA", "Gambar & Sensor", "Bercak hilang/berpindah saat ganti lensa", "Bercak hilang atau berpindah saat lensa diganti atau diputar?", False),
    ("G_PINDAH_RUANGAN_AC", "Lensa & Autofokus", "Baru pindah dari ruang AC ke luar", "Gear baru dipindah dari ruangan ber-AC ke tempat panas/lembap?", False),
    ("G_KABUT_TETAP_LAMA", "Lensa & Autofokus", "Kabut/jaring tidak hilang sendiri", "Kabut atau jaring halus tetap ada walau lensa dibiarkan beberapa jam?", False),
    ("G_BEBAN_GIMBAL_BERLEBIH", "Gimbal", "Beban kamera mendekati/melebihi batas gimbal", "Berat kamera + lensa + aksesori mendekati atau melebihi kapasitas gimbal?", False),
    ("G_KABEL_AUDIO_LONGGAR", "Audio", "Kabel/konektor audio goyang", "Suara putus bila kabel atau konektor audio digerakkan?", False),
    ("G_JARAK_MIC_JAUH", "Audio", "Mic wireless jauh/terhalang", "Mic wireless berjarak jauh dari receiver atau terhalang tubuh/dinding?", False),
    ("G_KONEKTOR_HDMI_LONGGAR", "Output Video", "Konektor HDMI terasa longgar", "Konektor HDMI terasa longgar atau gambar muncul-hilang saat kabel disentuh?", False),
]

# (kode, judul, premis, kesimpulan, CF, prioritas)
TS_RULES_V3 = [
    # --- Daya & suhu ---
    ("TS-31", "Rekaman berhenti + body panas", {"all": ["G_REKAM_BERHENTI_SENDIRI", "G_BODY_PANAS"]}, "H_THERMAL", 0.70, 0),
    ("TS-32", "Mati saat rekam + lingkungan panas", {"all": ["G_MATI_SAAT_REKAM", "G_SUHU_LINGKUNGAN_TINGGI"]}, "H_THERMAL", 0.60, 0),
    ("TS-33", "Mati saat rekam + baterai third-party", {"all": ["G_MATI_SAAT_REKAM", "G_BATERAI_NON_ORI"]}, "H_SUPLAI_DAYA", 0.70, 0),
    ("TS-34", "Mati saat rekam + baterai original tua", {"all": ["G_MATI_SAAT_REKAM", "G_BATERAI_ORI_LAMA"]}, "H_SUPLAI_DAYA", 0.70, 0),
    ("TS-35", "Tidak menyala + baterai third-party", {"all": ["G_TIDAK_MAU_NYALA", "G_BATERAI_NON_ORI"]}, "D_BATERAI_TIDAK_KOMPATIBEL", 0.60, 0),
    ("TS-36", "Tidak menyala + baterai original tua", {"all": ["G_TIDAK_MAU_NYALA", "G_BATERAI_ORI_LAMA"]}, "D_BATERAI_DEGRADASI", 0.60, 0),
    ("TS-37", "Tidak menyala + lampu charger mati", {"all": ["G_TIDAK_MAU_NYALA", "G_CHARGER_TIDAK_MENYALA"]}, "D_CHARGER_ATAU_KABEL_RUSAK", 0.80, 0),
    ("TS-38", "Tidak menyala setelah benturan", {"all": ["G_TIDAK_MAU_NYALA", "G_SETELAH_BENTURAN"]}, "D_KERUSAKAN_POWER_BOARD", 0.70, 0),
    # --- Media & file ---
    ("TS-39", "File korup + kartu non-VPG", {"all": ["G_FILE_KORUP", "G_KARTU_BUKAN_VPG"]}, "D_KARTU_KURANG_CEPAT", 0.70, 0),
    ("TS-40", "Error kartu + kartu dicabut saat menulis", {"all": ["G_ERROR_KARTU", "G_KARTU_DICABUT_SAAT_MENYALA"]}, "D_FORMAT_ULANG_KARTU", 0.70, 0),
    ("TS-41", "Rekaman berhenti + kartu penuh", {"all": ["G_REKAM_BERHENTI_SENDIRI", "G_KARTU_PENUH"]}, "D_KARTU_PENUH", 0.85, 0),
    ("TS-42", "Error kartu + kartu penuh", {"all": ["G_ERROR_KARTU", "G_KARTU_PENUH"]}, "D_KARTU_PENUH", 0.75, 0),
    # --- Gambar & sensor ---
    ("TS-43", "Flicker + shutter tidak sinkron", {"all": ["G_GAMBAR_FLICKER", "G_SHUTTER_TIDAK_SESUAI"]}, "H_FLICKER_CAHAYA", 0.60, 0),
    ("TS-44", "Titik terang hilang saat pixel mapping", {"all": ["G_TITIK_TERANG_DI_GAMBAR", "G_TITIK_HILANG_SAAT_PIXEL_MAPPING"]}, "H_PIXEL_SENSOR", 0.75, 0),
    ("TS-45", "Bercak tetap walau ganti lensa", {"all": ["G_BERCAK_GELAP", "G_BERCAK_TETAP_GANTI_LENSA"]}, "D_DEBU_SENSOR", 0.80, 0),
    ("TS-46", "Bercak ikut lensa", {"all": ["G_BERCAK_GELAP", "G_BERCAK_BERPINDAH_GANTI_LENSA"]}, "D_KOTORAN_LENSA", 0.85, 0),
    # --- Lensa & autofokus ---
    ("TS-47", "Error lensa + lensa via adapter", {"all": ["G_ERROR_LENSA", "G_LENSA_ADAPTER"]}, "H_KOMUNIKASI_LENSA", 0.70, 0),
    ("TS-48", "AF hunting + kontak lensa kotor", {"all": ["G_AF_HUNTING", "G_KONTAK_LENSA_KOTOR"]}, "H_KOMUNIKASI_LENSA", 0.60, 0),
    ("TS-49", "Error lensa + firmware lama", {"all": ["G_ERROR_LENSA", "G_FIRMWARE_ADAPTER_LAMA"]}, "D_UPDATE_FIRMWARE_ADAPTER", 0.70, 0),
    ("TS-50", "Error lensa setelah benturan", {"all": ["G_ERROR_LENSA", "G_SETELAH_BENTURAN"]}, "D_KERUSAKAN_MOUNT_LENSA", 0.75, 0),
    ("TS-51", "Kabut lensa + baru pindah ruang AC", {"all": ["G_KABUT_DALAM_LENSA", "G_PINDAH_RUANGAN_AC"]}, "D_KONDENSASI_LENSA", 0.85, 0),
    ("TS-52", "Kabut lensa tidak hilang sendiri", {"all": ["G_KABUT_DALAM_LENSA", "G_KABUT_TETAP_LAMA"]}, "D_JAMUR_LENSA", 0.80, 0),
    # --- Audio ---
    ("TS-53", "Audio putus + kabel goyang", {"all": ["G_AUDIO_PUTUS_PUTUS", "G_KABEL_AUDIO_LONGGAR"]}, "D_KABEL_AUDIO_RUSAK", 0.85, 0),
    ("TS-54", "Audio putus + mic wireless jauh", {"all": ["G_AUDIO_PUTUS_PUTUS", "G_MIC_WIRELESS", "G_JARAK_MIC_JAUH"]}, "D_JARAK_SINYAL_WIRELESS", 0.85, 0),
    ("TS-55", "Interferensi RF + mic wireless jauh", {"all": ["H_INTERFERENSI_RF", "G_JARAK_MIC_JAUH"]}, "D_JARAK_SINYAL_WIRELESS", 0.70, 0),
    # --- Output video ---
    ("TS-56", "Tidak ada sinyal + konektor longgar", {"all": ["G_TIDAK_ADA_SINYAL_HDMI", "G_KONEKTOR_HDMI_LONGGAR"]}, "D_KONEKTOR_HDMI_LONGGAR", 0.80, 0),
    ("TS-57", "Tidak ada sinyal + sudah ganti kabel", {"all": ["G_TIDAK_ADA_SINYAL_HDMI", "G_SUDAH_GANTI_KABEL", "G_KONEKTOR_HDMI_LONGGAR"]}, "D_PORT_OUTPUT_RUSAK", 0.70, 0),
    # --- Gimbal ---
    ("TS-58", "Gimbal drift + beban berlebih", {"all": ["G_GIMBAL_DRIFT", "G_BEBAN_GIMBAL_BERLEBIH"]}, "D_BEBAN_GIMBAL_BERLEBIH", 0.85, 0),
    ("TS-59", "Gimbal drift + sudah balance, belum kalibrasi", {"all": ["G_GIMBAL_DRIFT", "G_BALANCE_SUDAH_BENAR", "G_BELUM_KALIBRASI"]}, "D_KALIBRASI_GIMBAL", 0.80, 0),
    ("TS-60", "Gimbal drift setelah benturan", {"all": ["G_GIMBAL_DRIFT", "G_SETELAH_BENTURAN"]}, "D_IMU_GIMBAL_RUSAK", 0.70, 0),
]

# (kode, domain, judul, deskripsi, action_type, langkah, slug artikel KMS)
CONCLUSIONS_V3 = [
    ("D_CHARGER_ATAU_KABEL_RUSAK", DOMAIN, "Charger atau kabel daya bermasalah",
     "Lampu charger tidak menyala menandakan baterai tidak terisi, sehingga kamera tampak tidak mau menyala padahal bodinya mungkin normal.",
     "SELF_FIX",
     ["Coba charger dan kabel USB lain, serta colokan listrik yang berbeda.",
      "Periksa kontak baterai dan charger dari debu atau korosi, bersihkan dengan kain kering.",
      "Gunakan charger original; charger third-party dapat berhenti mengisi tanpa tanda.",
      "Jika charger lain tetap tidak menyala, bawa baterai dan charger ke showroom untuk diuji."],
     "ts-kamera-overheat"),
    ("D_KARTU_PENUH", DOMAIN, "Kartu memori penuh",
     "Ruang kartu habis sehingga rekaman berhenti atau kamera menolak menulis file baru.",
     "SELF_FIX",
     ["Pindahkan hasil rekaman ke penyimpanan lain lalu format kartu di dalam kamera.",
      "Pantau sisa waktu rekam di layar sebelum mulai take panjang.",
      "Siapkan kartu cadangan dengan kapasitas dan kecepatan yang sama."],
     "ts-kartu-memori-file-korup"),
    ("D_KOTORAN_LENSA", DOMAIN, "Kotoran atau debu pada elemen lensa",
     "Bercak yang berpindah atau hilang saat lensa diganti atau diputar berasal dari lensa, bukan dari sensor.",
     "SELF_FIX",
     ["Tiup debu dengan blower, lalu usap elemen depan/belakang dengan kain mikrofiber dan cairan pembersih lensa.",
      "Pasang tutup lensa belakang dan depan saat lensa tidak dipakai.",
      "Jika bercak ada di dalam lensa, jangan dibongkar sendiri; bawa ke showroom."],
     "ts-sensor-pixel-debu"),
    ("D_KERUSAKAN_MOUNT_LENSA", DOMAIN, "Dugaan kerusakan mount atau komunikasi lensa akibat benturan",
     "Error lensa yang muncul setelah benturan mengarah ke kontak, mount, atau mekanisme lensa yang bergeser dan perlu diperiksa teknisi.",
     "SERVICE",
     ["Lepas dan pasang kembali lensa dengan hati-hati, perhatikan apakah ada hambatan atau bunyi tidak wajar.",
      "Coba lensa lain di bodi yang sama untuk memastikan sumber masalah.",
      "Bawa kamera dan lensa ke showroom untuk pemeriksaan; jangan memaksa memutar mount."],
     "ts-lensa-autofokus-jamur"),
    ("D_KONDENSASI_LENSA", DOMAIN, "Kondensasi akibat perubahan suhu mendadak",
     "Perpindahan dari ruangan ber-AC ke tempat panas atau lembap membuat uap mengembun pada permukaan lensa dan biasanya hilang sendiri.",
     "SELF_FIX",
     ["Biarkan gear dalam tas tertutup 15-30 menit agar suhunya menyesuaikan sebelum dibuka.",
      "Jangan menyeka kabut dari dalam; tunggu hingga hilang sendiri.",
      "Simpan gear dengan silica gel atau dry box untuk mengurangi kelembapan.",
      "Bila kabut bertahan berjam-jam, periksa kemungkinan jamur di showroom."],
     "ts-lensa-autofokus-jamur"),
    ("D_KABEL_AUDIO_RUSAK", DOMAIN, "Kabel atau konektor audio bermasalah",
     "Suara yang putus saat kabel atau konektor digerakkan menandakan sambungan longgar atau kabel patah di dalam.",
     "SELF_FIX",
     ["Ganti dengan kabel XLR/3,5 mm lain dan uji kembali.",
      "Pastikan konektor terkunci penuh dan tidak menahan beban kabel.",
      "Gunakan kabel berkualitas dengan strain relief untuk pemakaian lapangan."],
     "ts-audio-wireless"),
    ("D_JARAK_SINYAL_WIRELESS", DOMAIN, "Sinyal mic wireless terlalu lemah",
     "Jarak yang jauh atau penghalang (tubuh, dinding) melemahkan sinyal sehingga suara putus-putus.",
     "SELF_FIX",
     ["Dekatkan receiver ke pemancar dan usahakan garis pandang terbuka.",
      "Pasang antena receiver di posisi tinggi dan hindari menutupnya dengan logam atau tubuh.",
      "Ganti channel/frekuensi jika banyak perangkat wireless lain di lokasi.",
      "Pastikan baterai pemancar dan receiver terisi cukup."],
     "ts-audio-wireless"),
    ("D_KONEKTOR_HDMI_LONGGAR", DOMAIN, "Konektor HDMI longgar atau kurang menempel",
     "Gambar yang muncul-hilang saat kabel disentuh menandakan kontak konektor tidak rapat.",
     "SELF_FIX",
     ["Cabut dan colok ulang kabel sampai rapat; gunakan kabel dengan kunci/clamp.",
      "Pasang cage atau cable clamp agar kabel tidak menarik port.",
      "Coba port lain atau kabel lain; bila port longgar, bawa ke showroom."],
     "ts-output-hdmi-monitor"),
    ("D_BEBAN_GIMBAL_BERLEBIH", DOMAIN, "Beban melebihi kapasitas gimbal",
     "Beban yang mendekati atau melebihi batas membuat motor gimbal tidak mampu menahan posisi sehingga bergeser sendiri.",
     "SELF_FIX",
     ["Cek kapasitas maksimum gimbal pada manual dan bandingkan dengan berat kamera + lensa + aksesori.",
      "Lepas aksesori yang tidak perlu atau gunakan lensa yang lebih ringan.",
      "Seimbangkan ulang di semua axis setelah mengubah susunan beban."],
     "ts-gimbal-kalibrasi"),
]
