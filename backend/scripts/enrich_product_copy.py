"""Script pengayaan deskripsi & spesifikasi terstruktur dari `backend/data_produk_toko_kamera.md` (Tahap 1 — Bagian 1.5).

Aturan:
- Membaca tabel produk di `backend/data_produk_toko_kamera.md`.
- Menstrukturkan spesifikasi ke format `Label: Nilai; ...` tanpa superlatif.
- Memperkaya deskripsi produk yang cocok menjadi 2-3 kalimat faktual.
- Produk yang tidak ada di dokumen sumber dibiarkan tidak berubah.
- Idempoten & mendukung `--dry-run`.
"""

import argparse
import os
import re
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MD_PATH = os.path.join(BACKEND_DIR, "data_produk_toko_kamera.md")

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import create_app
from app.extensions import db
from app.models.models import TPSProduct

SUPERLATIVES = re.compile(
    r"\b(terbaik|revolusioner|paling unggul|nomor 1|no\.?\s*1|sempurna|tiada tanding|luar biasa|hebat)\b",
    re.IGNORECASE,
)


def _infer_spec_label(segment: str) -> str:
    if re.match(r"^[A-Za-z][A-Za-z0-9 /&()-]{1,35}:\s+\S", segment):
        return segment
    low = segment.lower()
    if low.startswith("sensor "):
        return f"Sensor: {segment[7:].strip()}"
    if low.startswith("focal "):
        return f"Panjang Fokus: {segment[6:].strip()}"
    if low.startswith("aperture "):
        return f"Bukaan Lensa: {segment[9:].strip()}"
    if low.startswith("berat "):
        return f"Berat: {segment[6:].strip()}"
    if low.startswith("filter "):
        return f"Ukuran Filter: {segment[7:].strip()}"
    if low.startswith("mount "):
        return f"Mount: {segment[6:].strip()}"
    if low.startswith("cakupan "):
        return f"Cakupan Sensor: {segment[8:].strip()}"
    if low.startswith("payload "):
        return f"Kapasitas Beban: {segment[8:].strip()}"
    if low.startswith("daya "):
        return f"Daya: {segment[5:].strip()}"
    if low.startswith("suhu warna "):
        return f"Suhu Warna: {segment[11:].strip()}"
    if low.startswith("panjang "):
        return f"Panjang: {segment[8:].strip()}"
    if low.startswith("layar "):
        return f"Layar: {segment[6:].strip()}"
    if "nits" in low:
        return f"Kecerahan: {segment}"
    if low.startswith("video "):
        return f"Resolusi Video: {segment[6:].strip()}"
    if re.search(r"\b(4k|5,7k|6k|8k|prores|raw)\b", low) and "mount" not in low:
        return f"Perekaman: {segment}"
    if "iso" in low:
        return f"Sensitivitas ISO: {segment}"
    if "ibis" in low:
        return f"Stabilisasi: {segment}"
    if "burst" in low:
        return f"Kecepatan Burst: {segment}"
    if "axis" in low or "stabilisasi" in low:
        return f"Stabilisasi: {segment}"
    if "transmitter" in low or "tx + 1 rx" in low or "input" in low or "track" in low or "channel" in low:
        return f"Kanal Audio: {segment}"
    if "jarak" in low or "uhf" in low or "ghz" in low:
        return f"Transmisi: {segment}"
    if "output" in low or "xlr" in low or "12g-sdi" in low or "hdmi" in low or "usb" in low:
        return f"Konektivitas: {segment}"
    if "shotgun" in low or "dynamic" in low or "condenser" in low or "rf-bias" in low or "lavalier" in low:
        return f"Jenis Mikrofon: {segment}"
    if "rgb" in low:
        return f"Mode Warna: {segment}"
    if "kontrol" in low or "lut" in low or "touchscreen" in low or "sling" in low or "oled" in low:
        return f"Kontrol & Fitur: {segment}"
    return f"Spesifikasi: {segment}"


def _format_specs(raw_specs: str) -> str:
    parts = [p.strip() for p in raw_specs.split(";") if p.strip()]
    return "; ".join(_infer_spec_label(p) for p in parts)


def _build_description(base_desc: str, formatted_specs: str, warranty_months: int) -> str:
    base = SUPERLATIVES.sub("", (base_desc or "").strip()).strip()
    if base and not base.endswith("."):
        base += "."
    spec_phrases = []
    for seg in formatted_specs.split(";"):
        seg = seg.strip()
        if not seg:
            continue
        m = re.match(r"^([^:]{2,40}):\s+(.+)$", seg)
        if m:
            lbl, val = m.group(1).strip(), m.group(2).strip()
            spec_phrases.append(f"{lbl.lower()} {val}" if lbl.lower() != "spesifikasi" else val)
        else:
            spec_phrases.append(seg)
    summary_clause = ", ".join(spec_phrases[:3])
    sentences = [base] if base else []
    if summary_clause:
        sentences.append(f"Spesifikasi utama mencakup {summary_clause}.")
    sentences.append(f"Dilengkapi garansi resmi {int(warranty_months or 12)} bulan.")
    return " ".join(sentences)


def _parse_md_rows() -> dict[str, dict]:
    if not os.path.isfile(MD_PATH):
        return {}
    records: dict[str, dict] = {}
    with open(MD_PATH, encoding="utf-8") as fh:
        for line in fh:
            s = line.strip()
            if not s.startswith("|"):
                continue
            cols = [c.strip() for c in s.strip("|").split("|")]
            if len(cols) < 10 or not cols[0].isdigit():
                continue
            name = cols[3]
            sku_prefix = cols[4]
            desc = cols[7]
            specs = cols[8]
            warranty = int(cols[9]) if cols[9].isdigit() else 12
            rec = {
                "name": name,
                "sku_prefix": sku_prefix,
                "description": desc,
                "specifications": specs,
                "warranty_months": warranty,
            }
            records[name.lower()] = rec
            if sku_prefix:
                records[f"sku:{sku_prefix.lower()}"] = rec
    return records


def run_enrich(dry_run: bool = False) -> None:
    app = create_app()
    md_map = _parse_md_rows()
    updated = []

    with app.app_context():
        products = TPSProduct.query.order_by(TPSProduct.id.asc()).all()
        for p in products:
            src = md_map.get((p.name or "").strip().lower())
            if not src and p.sku_prefix:
                src = md_map.get(f"sku:{p.sku_prefix.strip().lower()}")
            if not src:
                continue

            new_specs = _format_specs(src["specifications"])
            new_desc = _build_description(src["description"], new_specs, src["warranty_months"])
            if p.description != new_desc or p.specifications != new_specs:
                updated.append((p.id, p.name, p.description, new_desc, p.specifications, new_specs))
                p.description = new_desc
                p.specifications = new_specs

        if dry_run:
            db.session.rollback()
            print("[DRY-RUN] Transaksi di-rollback.")
        else:
            db.session.commit()
            print("[COMMIT] Pengayaan deskripsi & spesifikasi berhasil disimpan.")

        print("Ringkasan Enrich Product Copy:")
        print(f"  - Referensi dari markdown : {len(md_map) // 2} produk")
        print(f"  - Produk diperkaya        : {len(updated)}")
        for pid, name, _, nd, _, ns in updated[:5]:
            print(f"      * [{pid}] {name}")
            print(f"          Desc : {nd}")
            print(f"          Specs: {ns}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Perkaya deskripsi & spesifikasi produk dari data_produk_toko_kamera.md")
    parser.add_argument("--dry-run", action="store_true", help="Pratinjau perubahan tanpa commit")
    args = parser.parse_args()
    run_enrich(dry_run=args.dry_run)
